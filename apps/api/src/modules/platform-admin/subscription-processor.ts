import { createHash } from "node:crypto";
import {
  dueSubscriptionReminders,
  type NotificationStore,
  NotificationStoreError,
  type PlatformAdminStore,
  subscriptionReminderMessage,
} from "@elimara/database";

export type SubscriptionProcessorOptions = {
  /** How often to run; defaults to 15 minutes. */
  intervalMilliseconds?: number;
  /** Subscriptions read per run, nearest term end first. */
  batchSize?: number;
  now?: () => Date;
  onError?: (errorName: string) => void;
};

export type SubscriptionProcessingResult = {
  remindersQueued: number;
  remindersSkipped: number;
  expiriesRecorded: number;
};

/**
 * TD-5 subscription processing. For current subscriptions with a term it queues the in-app
 * reminders set by the platform subscription policy and records each expiry once in the audit
 * log. Recipients are the school's active School administrators. It never changes a school's
 * lifecycle status, never sends through external providers, and never reports a payment.
 * Reminders are queued only for ACTIVE schools; paused, suspended and closed schools get none.
 */
export class SubscriptionProcessor {
  private timer: ReturnType<typeof setInterval> | undefined;
  private activeRun: Promise<unknown> | undefined;
  private readonly intervalMilliseconds: number;
  private readonly batchSize: number;
  private readonly now: () => Date;
  private readonly onError: (errorName: string) => void;

  constructor(
    private readonly platformStore: Pick<
      PlatformAdminStore,
      "getSubscriptionPolicy" | "listSubscriptionsForProcessing" | "recordSubscriptionExpiry"
    >,
    private readonly notificationStore: Pick<NotificationStore, "enqueue">,
    options: SubscriptionProcessorOptions = {},
  ) {
    this.intervalMilliseconds = options.intervalMilliseconds ?? 15 * 60 * 1000;
    this.batchSize = options.batchSize ?? 500;
    if (!Number.isInteger(this.intervalMilliseconds) || this.intervalMilliseconds < 1) {
      throw new RangeError("Subscription processor interval must be a positive integer.");
    }
    if (!Number.isInteger(this.batchSize) || this.batchSize < 1) {
      throw new RangeError("Subscription processor batchSize must be a positive integer.");
    }
    this.now = options.now ?? (() => new Date());
    this.onError =
      options.onError ??
      ((errorName) =>
        console.error(
          JSON.stringify({ level: "error", errorName, message: "Subscription processor failure" }),
        ));
  }

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => this.tick(), this.intervalMilliseconds);
    this.timer.unref();
    this.tick();
  }

  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    await this.activeRun;
  }

  async runOnce(): Promise<SubscriptionProcessingResult> {
    const now = this.now();
    const result: SubscriptionProcessingResult = {
      remindersQueued: 0,
      remindersSkipped: 0,
      expiriesRecorded: 0,
    };
    const policy = await this.platformStore.getSubscriptionPolicy();
    const subscriptions = await this.platformStore.listSubscriptionsForProcessing(this.batchSize);
    for (const subscription of subscriptions) {
      if (subscription.schoolStatus === "ACTIVE") {
        const reminders = dueSubscriptionReminders({ ...subscription, endedAt: null }, policy, now);
        for (const reminder of reminders) {
          const message = subscriptionReminderMessage(reminder, subscription);
          for (const recipientUserId of subscription.recipientUserIds) {
            try {
              await this.notificationStore.enqueue({
                schoolId: subscription.schoolId,
                recipientUserId,
                eventKey: reminder.eventKey,
                channel: "IN_APP",
                title: message.title,
                body: message.body,
                requestFingerprint: createHash("sha256").update(reminder.eventKey).digest("hex"),
              });
              result.remindersQueued += 1;
            } catch (error) {
              if (error instanceof NotificationStoreError) {
                result.remindersSkipped += 1;
                continue;
              }
              throw error;
            }
          }
        }
      }
      if (now >= subscription.graceEndsAt) {
        if (await this.platformStore.recordSubscriptionExpiry(subscription.id, now)) {
          result.expiriesRecorded += 1;
        }
      }
    }
    return result;
  }

  private tick(): void {
    if (this.activeRun) return;
    this.activeRun = this.runOnce()
      .catch((error: unknown) => {
        this.onError(error instanceof Error ? error.name : "UnknownError");
      })
      .finally(() => {
        this.activeRun = undefined;
      });
  }
}
