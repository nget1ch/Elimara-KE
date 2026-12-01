import {
  computeSubscriptionTerm,
  DEFAULT_SUBSCRIPTION_POLICY,
  dueSubscriptionReminders,
  NotificationStoreError,
  type PlatformSubscriptionPolicyInput,
  type QueueNotificationInput,
  type SubscriptionProcessingRecord,
  subscriptionTermState,
} from "@elimara/database";
import { describe, expect, it, vi } from "vitest";
import { SubscriptionProcessor } from "./subscription-processor.js";

const day = 86_400_000;
const termEndsAt = new Date("2026-12-31T10:00:00.000Z");
const graceEndsAt = new Date(termEndsAt.getTime() + 14 * day);
const policy: PlatformSubscriptionPolicyInput = {
  gracePeriodDays: 14,
  reminderDaysBeforeExpiry: [30, 7, 1],
  remindOnExpiryDay: true,
  graceReminderIntervalDays: 5,
  reminderDaysBeforeGraceEnd: [3],
};
const subscription = { id: "sub-1", termEndsAt, graceEndsAt, endedAt: null };

function remindersOn(date: string, overrides: Partial<PlatformSubscriptionPolicyInput> = {}) {
  return dueSubscriptionReminders(subscription, { ...policy, ...overrides }, new Date(date)).map(
    (reminder) => `${reminder.kind}:${reminder.value}`,
  );
}

describe("subscription terms", () => {
  it("computes term and grace ends, and leaves open-ended plans without dates", () => {
    const start = new Date("2026-01-01T00:00:00.000Z");
    expect(computeSubscriptionTerm(start, 30, 7)).toEqual({
      termEndsAt: new Date("2026-01-31T00:00:00.000Z"),
      graceEndsAt: new Date("2026-02-07T00:00:00.000Z"),
    });
    expect(computeSubscriptionTerm(start, null, 7)).toEqual({
      termEndsAt: null,
      graceEndsAt: null,
    });
  });

  it("derives active, grace, expired, open-ended and ended states", () => {
    expect(subscriptionTermState(subscription, new Date(termEndsAt.getTime() - 1))).toBe("ACTIVE");
    expect(subscriptionTermState(subscription, termEndsAt)).toBe("GRACE");
    expect(subscriptionTermState(subscription, graceEndsAt)).toBe("EXPIRED");
    expect(
      subscriptionTermState({ termEndsAt: null, graceEndsAt: null, endedAt: null }, new Date()),
    ).toBe("OPEN_ENDED");
    expect(subscriptionTermState({ ...subscription, endedAt: new Date() }, termEndsAt)).toBe(
      "ENDED",
    );
  });

  it("schedules reminders before expiry, picking the nearest configured offset", () => {
    expect(remindersOn("2026-11-20T00:00:00Z")).toEqual([]);
    expect(remindersOn("2026-12-01T00:00:00Z")).toEqual(["BEFORE_EXPIRY:30"]);
    expect(remindersOn("2026-12-24T23:00:00Z")).toEqual(["BEFORE_EXPIRY:7"]);
    expect(remindersOn("2026-12-30T00:00:00Z")).toEqual(["BEFORE_EXPIRY:1"]);
  });

  it("schedules the expiry-day, grace-interval and before-grace-end reminders", () => {
    expect(remindersOn("2026-12-31T12:00:00Z")).toEqual(["EXPIRY_DAY:0"]);
    expect(remindersOn("2027-01-05T00:00:00Z")).toEqual(["EXPIRY_DAY:0", "GRACE_INTERVAL:1"]);
    expect(remindersOn("2027-01-11T00:00:00Z")).toEqual([
      "EXPIRY_DAY:0",
      "GRACE_INTERVAL:2",
      "BEFORE_GRACE_END:3",
    ]);
    expect(remindersOn("2027-01-14T00:00:00Z")).toEqual([]);
  });

  it("sends nothing with the default policy, after ending, or without a term", () => {
    expect(dueSubscriptionReminders(subscription, DEFAULT_SUBSCRIPTION_POLICY, termEndsAt)).toEqual(
      [],
    );
    expect(
      dueSubscriptionReminders({ ...subscription, endedAt: new Date() }, policy, termEndsAt),
    ).toEqual([]);
    expect(
      dueSubscriptionReminders(
        { id: "x", termEndsAt: null, graceEndsAt: null, endedAt: null },
        policy,
        termEndsAt,
      ),
    ).toEqual([]);
  });

  it("uses stable event keys so repeated runs are idempotent", () => {
    const first = dueSubscriptionReminders(subscription, policy, new Date("2026-12-01T00:00:00Z"));
    const later = dueSubscriptionReminders(subscription, policy, new Date("2026-12-02T09:00:00Z"));
    expect(first[0]?.eventKey).toBe("platform-subscription:sub-1:BEFORE_EXPIRY:30");
    expect(later[0]?.eventKey).toBe(first[0]?.eventKey);
  });
});

describe("SubscriptionProcessor", () => {
  function record(overrides: Partial<SubscriptionProcessingRecord> = {}) {
    return {
      id: "sub-1",
      schoolId: "school-1",
      schoolStatus: "ACTIVE" as const,
      planName: "Standard",
      termEndsAt,
      graceEndsAt,
      expiryRecordedAt: null,
      recipientUserIds: ["admin-1", "admin-2"],
      ...overrides,
    };
  }

  function setup(records: SubscriptionProcessingRecord[], now: string) {
    const queued: QueueNotificationInput[] = [];
    const platformStore = {
      getSubscriptionPolicy: vi.fn(async () => ({
        ...policy,
        updatedAt: null,
        updatedByUserId: null,
      })),
      listSubscriptionsForProcessing: vi.fn(async () => records),
      recordSubscriptionExpiry: vi.fn(async () => true),
    };
    const notificationStore = {
      enqueue: vi.fn(async (input: QueueNotificationInput) => {
        queued.push(input);
        return {} as never;
      }),
    };
    const processor = new SubscriptionProcessor(platformStore, notificationStore, {
      now: () => new Date(now),
    });
    return { processor, platformStore, notificationStore, queued };
  }

  it("queues in-app reminders for each school administrator with stable keys", async () => {
    const state = setup([record()], "2026-12-01T00:00:00Z");
    const result = await state.processor.runOnce();
    expect(result).toEqual({ remindersQueued: 2, remindersSkipped: 0, expiriesRecorded: 0 });
    expect(state.queued.map((item) => [item.recipientUserId, item.channel, item.eventKey])).toEqual(
      [
        ["admin-1", "IN_APP", "platform-subscription:sub-1:BEFORE_EXPIRY:30"],
        ["admin-2", "IN_APP", "platform-subscription:sub-1:BEFORE_EXPIRY:30"],
      ],
    );
    expect(state.queued[0]?.body).toContain("ends on 2026-12-31 (UTC)");
    expect(state.queued[0]?.body).not.toMatch(/payment|paid|amount|KES|\$/i);
    expect(state.queued[0]?.requestFingerprint).toBe(state.queued[1]?.requestFingerprint);
  });

  it("sends nothing to paused, suspended or closed schools", async () => {
    for (const schoolStatus of ["PAUSED", "SUSPENDED", "CLOSED"] as const) {
      const state = setup([record({ schoolStatus })], "2026-12-01T00:00:00Z");
      expect((await state.processor.runOnce()).remindersQueued).toBe(0);
      expect(state.notificationStore.enqueue).not.toHaveBeenCalled();
    }
  });

  it("records expiry once the grace period has passed, without touching school status", async () => {
    const state = setup([record({ schoolStatus: "SUSPENDED" })], "2027-01-20T00:00:00Z");
    const result = await state.processor.runOnce();
    expect(result.expiriesRecorded).toBe(1);
    expect(state.platformStore.recordSubscriptionExpiry).toHaveBeenCalledWith(
      "sub-1",
      new Date("2027-01-20T00:00:00Z"),
    );
    expect(Object.keys(state.platformStore)).not.toContain("changeSchoolStatus");
  });

  it("skips recipients the notification store rejects and keeps going", async () => {
    const state = setup([record()], "2026-12-01T00:00:00Z");
    state.notificationStore.enqueue.mockRejectedValueOnce(
      new NotificationStoreError("RECIPIENT_NOT_FOUND", "Not an active member."),
    );
    const result = await state.processor.runOnce();
    expect(result).toMatchObject({ remindersQueued: 1, remindersSkipped: 1 });
  });

  it("reports unexpected failures through onError without throwing from the timer", async () => {
    const onError = vi.fn();
    const processor = new SubscriptionProcessor(
      {
        getSubscriptionPolicy: vi.fn(async () => {
          throw new TypeError("database unavailable");
        }),
        listSubscriptionsForProcessing: vi.fn(),
        recordSubscriptionExpiry: vi.fn(),
      },
      { enqueue: vi.fn() },
      { onError, intervalMilliseconds: 60_000 },
    );
    processor.start();
    await processor.stop();
    expect(onError).toHaveBeenCalledWith("TypeError");
  });
});
