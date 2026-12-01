import type { PlatformSchoolStatus, PlatformSubscription } from "@/lib/api/platform-types";

const dayInMilliseconds = 86_400_000;

const utcDate = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function utcDayNumber(date: Date): number {
  return Math.floor(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) / dayInMilliseconds,
  );
}

/**
 * Whole UTC calendar days between now and a server-issued expiry timestamp, so every viewer sees
 * the same wording whatever their local time zone. Returns null for an unreadable date.
 *
 * Not displayed yet: subscriptions record no expiry date (only `assignedAt` and `endedAt`), so the
 * Schools table cannot show a countdown until the backend provides one.
 */
export function subscriptionTimeRemaining(
  expiresAt: string,
  now: Date = new Date(),
): string | null {
  const expiry = new Date(expiresAt);
  if (Number.isNaN(expiry.getTime())) return null;
  const days = utcDayNumber(expiry) - utcDayNumber(now);
  if (days === 0) return "Expires today";
  if (days > 0) return `${days} ${days === 1 ? "day" : "days"} remaining`;
  const ago = -days;
  return `Expired ${ago} ${ago === 1 ? "day" : "days"} ago`;
}

export type SubscriptionSummary = {
  /** Main wording for the table cell. */
  label: string;
  /** Supporting detail, always from recorded dates. */
  detail: string;
  active: boolean;
};

/** Describes a school's most recent subscription record without inventing an expiry. */
export function describeLatestSubscription(
  latest: PlatformSubscription | undefined,
): SubscriptionSummary {
  if (!latest) {
    return { label: "No active subscription", detail: "No plan has been assigned.", active: false };
  }
  if (!latest.endedAt && latest.termEndsAt && latest.graceEndsAt) {
    const termEnd = new Date(latest.termEndsAt);
    const graceEnd = new Date(latest.graceEndsAt);
    if (latest.state === "GRACE") {
      return {
        label: `${latest.planName} · Grace period`,
        detail: `Term ended ${utcDate.format(termEnd)}; grace ends ${utcDate.format(graceEnd)} (UTC).`,
        active: true,
      };
    }
    if (latest.state === "EXPIRED") {
      return {
        label: `${latest.planName} · Expired`,
        detail: subscriptionTimeRemaining(latest.graceEndsAt) ?? "Expired.",
        active: false,
      };
    }
    return {
      label: latest.planName,
      detail: `${subscriptionTimeRemaining(latest.termEndsAt) ?? "Term end unreadable"} · ends ${utcDate.format(termEnd)} (UTC)`,
      active: true,
    };
  }
  if (latest.endedAt) {
    const ended = new Date(latest.endedAt);
    return {
      label: "No active subscription",
      detail: Number.isNaN(ended.getTime())
        ? `${latest.planName} ended.`
        : `${latest.planName} ended ${utcDate.format(ended)} (UTC).`,
      active: false,
    };
  }
  return {
    label: latest.planName,
    detail: "Open-ended plan: no end date.",
    active: true,
  };
}

export const schoolStatusLabels: Record<PlatformSchoolStatus, string> = {
  ACTIVE: "Active",
  PAUSED: "Paused",
  SUSPENDED: "Suspended",
  CLOSED: "Closed",
};

export type SchoolStatusTarget = Exclude<PlatformSchoolStatus, "CLOSED">;
export type SchoolStatusAction = {
  target: SchoolStatusTarget;
  label: "Activate" | "Pause" | "Resume" | "Suspend";
};

/**
 * The lifecycle transitions the server accepts (TD-5): pause and resume, suspend and activate,
 * and escalating a pause to a suspension. A suspension is never softened to a pause, and closed
 * schools have no actions. The server enforces the same rules.
 */
export function availableStatusActions(status: PlatformSchoolStatus): SchoolStatusAction[] {
  if (status === "ACTIVE") {
    return [
      { target: "PAUSED", label: "Pause" },
      { target: "SUSPENDED", label: "Suspend" },
    ];
  }
  if (status === "PAUSED") {
    return [
      { target: "ACTIVE", label: "Resume" },
      { target: "SUSPENDED", label: "Suspend" },
    ];
  }
  if (status === "SUSPENDED") return [{ target: "ACTIVE", label: "Activate" }];
  return [];
}
