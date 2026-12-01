/**
 * Subscription terms, grace periods and reminder schedules (TD-5, project-owner delegated
 * decision, not jointly approved). Pure functions shared by the store, the API processor and
 * tests. All day arithmetic is in whole UTC days. Nothing here changes a school's lifecycle
 * status, and nothing here represents a payment.
 */

const dayInMilliseconds = 86_400_000;

export const SUBSCRIPTION_TERM_LIMITS = { minDays: 1, maxDays: 1095 } as const;
export const SUBSCRIPTION_POLICY_LIMITS = {
  maxGracePeriodDays: 90,
  maxReminderOffsets: 5,
  maxDaysBeforeExpiry: 365,
  maxGraceReminderIntervalDays: 90,
  maxDaysBeforeGraceEnd: 90,
} as const;

export type PlatformSubscriptionPolicyRecord = {
  gracePeriodDays: number;
  reminderDaysBeforeExpiry: number[];
  remindOnExpiryDay: boolean;
  graceReminderIntervalDays: number | null;
  reminderDaysBeforeGraceEnd: number[];
  /** Null until the policy is first saved; the defaults below then apply. */
  updatedAt: Date | null;
  updatedByUserId: string | null;
};

export type PlatformSubscriptionPolicyInput = Omit<
  PlatformSubscriptionPolicyRecord,
  "updatedAt" | "updatedByUserId"
>;

export const DEFAULT_SUBSCRIPTION_POLICY: PlatformSubscriptionPolicyRecord = {
  gracePeriodDays: 0,
  reminderDaysBeforeExpiry: [],
  remindOnExpiryDay: false,
  graceReminderIntervalDays: null,
  reminderDaysBeforeGraceEnd: [],
  updatedAt: null,
  updatedByUserId: null,
};

export type SubscriptionTermState = "OPEN_ENDED" | "ACTIVE" | "GRACE" | "EXPIRED" | "ENDED";

export type SubscriptionTermDates = {
  termEndsAt: Date | null;
  graceEndsAt: Date | null;
  endedAt: Date | null;
};

/** Term and grace end for a term starting at `start`; open-ended plans have neither. */
export function computeSubscriptionTerm(
  start: Date,
  termLengthDays: number | null,
  gracePeriodDays: number,
): { termEndsAt: Date | null; graceEndsAt: Date | null } {
  if (termLengthDays === null) return { termEndsAt: null, graceEndsAt: null };
  const termEndsAt = new Date(start.getTime() + termLengthDays * dayInMilliseconds);
  return {
    termEndsAt,
    graceEndsAt: new Date(termEndsAt.getTime() + gracePeriodDays * dayInMilliseconds),
  };
}

/**
 * Server-authoritative state. An ended assignment is ENDED whatever its dates. Grace and expiry
 * describe the subscription only; school access is governed by the school's lifecycle status.
 */
export function subscriptionTermState(
  subscription: SubscriptionTermDates,
  now: Date,
): SubscriptionTermState {
  if (subscription.endedAt) return "ENDED";
  if (!subscription.termEndsAt || !subscription.graceEndsAt) return "OPEN_ENDED";
  if (now < subscription.termEndsAt) return "ACTIVE";
  if (now < subscription.graceEndsAt) return "GRACE";
  return "EXPIRED";
}

function utcDay(date: Date): number {
  return Math.floor(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) / dayInMilliseconds,
  );
}

export type SubscriptionReminderKind =
  | "BEFORE_EXPIRY"
  | "EXPIRY_DAY"
  | "GRACE_INTERVAL"
  | "BEFORE_GRACE_END";

export type DueSubscriptionReminder = {
  kind: SubscriptionReminderKind;
  /** Days before expiry or grace end, or the interval number during grace. */
  value: number;
  /** Stable idempotency key: one reminder per subscription, kind and value. */
  eventKey: string;
};

/**
 * Reminders due on `now`'s UTC day for a current subscription with a term. A reminder stays due
 * until the milestone it announces has passed, so a missed run catches up once; the event key
 * makes repeated runs idempotent. Within each kind only the most specific reminder is returned.
 */
export function dueSubscriptionReminders(
  subscription: { id: string } & SubscriptionTermDates,
  policy: PlatformSubscriptionPolicyInput,
  now: Date,
): DueSubscriptionReminder[] {
  if (subscription.endedAt || !subscription.termEndsAt || !subscription.graceEndsAt) return [];
  const today = utcDay(now);
  const end = utcDay(subscription.termEndsAt);
  const graceEnd = utcDay(subscription.graceEndsAt);
  const key = (kind: SubscriptionReminderKind, value: number) =>
    `platform-subscription:${subscription.id}:${kind}:${value}`;
  const due: DueSubscriptionReminder[] = [];

  if (today < end) {
    const daysLeft = end - today;
    const offset = [...policy.reminderDaysBeforeExpiry]
      .filter((days) => days >= daysLeft)
      .sort((left, right) => left - right)[0];
    if (offset !== undefined) {
      due.push({ kind: "BEFORE_EXPIRY", value: offset, eventKey: key("BEFORE_EXPIRY", offset) });
    }
    return due;
  }

  if (policy.remindOnExpiryDay && (today === end || today < graceEnd)) {
    due.push({ kind: "EXPIRY_DAY", value: 0, eventKey: key("EXPIRY_DAY", 0) });
  }
  if (today >= graceEnd) return due;

  const interval = policy.graceReminderIntervalDays;
  if (interval) {
    const index = Math.floor((today - end) / interval);
    if (index >= 1 && end + index * interval < graceEnd) {
      due.push({ kind: "GRACE_INTERVAL", value: index, eventKey: key("GRACE_INTERVAL", index) });
    }
  }
  const daysToGraceEnd = graceEnd - today;
  const offset = [...policy.reminderDaysBeforeGraceEnd]
    .filter((days) => days >= daysToGraceEnd)
    .sort((left, right) => left - right)[0];
  if (offset !== undefined) {
    due.push({
      kind: "BEFORE_GRACE_END",
      value: offset,
      eventKey: key("BEFORE_GRACE_END", offset),
    });
  }
  return due;
}

/** Plain-language reminder text. It describes the subscription only and claims no payment. */
export function subscriptionReminderMessage(
  reminder: DueSubscriptionReminder,
  subscription: { planName: string; termEndsAt: Date; graceEndsAt: Date },
): { title: string; body: string } {
  const date = (value: Date) => value.toISOString().slice(0, 10);
  switch (reminder.kind) {
    case "BEFORE_EXPIRY":
      return {
        title: "Elimara subscription ending soon",
        body: `Your ${subscription.planName} subscription ends on ${date(subscription.termEndsAt)} (UTC). Contact Elimara support to renew.`,
      };
    case "EXPIRY_DAY":
      return {
        title: "Elimara subscription has ended",
        body: `Your ${subscription.planName} subscription term ended on ${date(subscription.termEndsAt)} (UTC). Contact Elimara support to renew.`,
      };
    case "GRACE_INTERVAL":
    case "BEFORE_GRACE_END":
      return {
        title: "Elimara subscription grace period",
        body: `Your ${subscription.planName} subscription is in its grace period, which ends on ${date(subscription.graceEndsAt)} (UTC). Contact Elimara support to renew.`,
      };
  }
}
