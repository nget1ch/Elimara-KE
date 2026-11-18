import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Info } from "lucide-react";
import { type FormEvent, useEffect, useId, useState } from "react";
import {
  PlatformMutationError,
  PlatformQueryError,
} from "@/components/superadmin/platform-query-error";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LoadingState } from "@/components/ui/data-states";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { apiRequest } from "@/lib/api/client";
import type { PlatformSubscriptionPolicy as SubscriptionPolicyRecord } from "@/lib/api/platform-types";

type PolicyInput = Omit<SubscriptionPolicyRecord, "updatedAt" | "updatedByUserId">;

/** How reminders are actually delivered (TD-5): stated plainly so nothing is overclaimed. */
export const subscriptionReminderDeliveryMessage =
  "Reminders are in-app notifications to each school's active School administrators, for active schools only. No email or SMS is sent, and Elimara records no payments: reminders describe the subscription term only.";

const inputClassName =
  "h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60";

function formatDays(values: number[]) {
  return values.length === 0 ? "None" : values.map((value) => `${value}`).join(", ");
}

function parseDayList(value: string, maximum: number, label: string): number[] | string {
  const trimmed = value.trim();
  if (!trimmed) return [];
  const parts = trimmed.split(/[\s,]+/).filter(Boolean);
  if (parts.some((part) => !/^\d+$/.test(part))) return `${label}: use whole numbers.`;
  const days = parts.map(Number);
  if (days.some((day) => day < 1 || day > maximum)) {
    return `${label}: each value must be 1 to ${maximum}.`;
  }
  if (new Set(days).size !== days.length) return `${label}: remove repeated values.`;
  if (days.length > 5) return `${label}: use at most 5 values.`;
  return days.sort((left, right) => right - left);
}

/** Mirrors the server's validation so mistakes are caught before a request is sent. */
export function validateSubscriptionPolicy(form: {
  gracePeriodDays: string;
  reminderDaysBeforeExpiry: string;
  remindOnExpiryDay: boolean;
  graceReminderIntervalDays: string;
  reminderDaysBeforeGraceEnd: string;
}): PolicyInput | string {
  if (!/^\d+$/.test(form.gracePeriodDays.trim()) || Number(form.gracePeriodDays) > 90) {
    return "Grace period: enter 0 to 90 whole days.";
  }
  const gracePeriodDays = Number(form.gracePeriodDays);
  const beforeExpiry = parseDayList(form.reminderDaysBeforeExpiry, 365, "Reminders before expiry");
  if (typeof beforeExpiry === "string") return beforeExpiry;
  const intervalText = form.graceReminderIntervalDays.trim();
  if (
    intervalText &&
    (!/^\d+$/.test(intervalText) || Number(intervalText) < 1 || Number(intervalText) > 90)
  ) {
    return "Grace reminder interval: enter 1 to 90 days, or leave it empty.";
  }
  const graceReminderIntervalDays = intervalText ? Number(intervalText) : null;
  const beforeGraceEnd = parseDayList(
    form.reminderDaysBeforeGraceEnd,
    90,
    "Reminders before the grace period ends",
  );
  if (typeof beforeGraceEnd === "string") return beforeGraceEnd;
  if (gracePeriodDays === 0 && (graceReminderIntervalDays !== null || beforeGraceEnd.length > 0)) {
    return "Grace reminders need a grace period of at least 1 day.";
  }
  if (beforeGraceEnd.some((days) => days >= gracePeriodDays)) {
    return "Reminders before the grace period ends must fall within the grace period.";
  }
  return {
    gracePeriodDays,
    reminderDaysBeforeExpiry: beforeExpiry,
    remindOnExpiryDay: form.remindOnExpiryDay,
    graceReminderIntervalDays,
    reminderDaysBeforeGraceEnd: beforeGraceEnd,
  };
}

function PolicySummary({ policy }: { policy: PolicyInput }) {
  return (
    <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
      {[
        ["Grace period", `${policy.gracePeriodDays} days`],
        ["Reminders before expiry (days)", formatDays(policy.reminderDaysBeforeExpiry)],
        ["Reminder on the expiry date", policy.remindOnExpiryDay ? "Yes" : "No"],
        [
          "Reminder during grace",
          policy.graceReminderIntervalDays
            ? `Every ${policy.graceReminderIntervalDays} days`
            : "None",
        ],
        ["Reminders before grace ends (days)", formatDays(policy.reminderDaysBeforeGraceEnd)],
      ].map(([label, value]) => (
        <div className="rounded-lg border p-3" key={label}>
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="mt-1 font-medium">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * The platform subscription policy (TD-5): grace period and reminder timelines, read from and
 * saved to the server. Subscription duration is set per plan in the plan catalog.
 */
export function PlatformSubscriptionPolicy({ canEdit }: { canEdit: boolean }) {
  const queryClient = useQueryClient();
  const id = useId();
  const policy = useQuery({
    queryKey: ["platform-subscription-policy"],
    queryFn: ({ signal }) =>
      apiRequest<{ data: SubscriptionPolicyRecord }>("/platform/subscription-policy", { signal }),
    retry: false,
  });
  const [form, setForm] = useState({
    gracePeriodDays: "0",
    reminderDaysBeforeExpiry: "",
    remindOnExpiryDay: false,
    graceReminderIntervalDays: "",
    reminderDaysBeforeGraceEnd: "",
  });
  const [validation, setValidation] = useState("");
  const [pending, setPending] = useState<PolicyInput | null>(null);
  const [notice, setNotice] = useState("");
  const saved = policy.data?.data;

  useEffect(() => {
    if (!saved) return;
    setForm({
      gracePeriodDays: String(saved.gracePeriodDays),
      reminderDaysBeforeExpiry: saved.reminderDaysBeforeExpiry.join(", "),
      remindOnExpiryDay: saved.remindOnExpiryDay,
      graceReminderIntervalDays: saved.graceReminderIntervalDays
        ? String(saved.graceReminderIntervalDays)
        : "",
      reminderDaysBeforeGraceEnd: saved.reminderDaysBeforeGraceEnd.join(", "),
    });
  }, [saved]);

  const save = useMutation({
    mutationFn: (input: PolicyInput) =>
      apiRequest<{ data: SubscriptionPolicyRecord }>("/platform/subscription-policy", {
        method: "PUT",
        body: input,
      }),
    onSuccess: (response) => {
      queryClient.setQueryData(["platform-subscription-policy"], response);
      setPending(null);
      setNotice(
        "Subscription policy saved. It applies to new assignments and renewals; existing grace end dates are kept.",
      );
    },
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = validateSubscriptionPolicy(form);
    if (typeof result === "string") {
      setValidation(result);
      return;
    }
    setValidation("");
    setNotice("");
    save.reset();
    setPending(result);
  }

  return (
    <section aria-labelledby="subscription-policy-heading">
      <Card className="shadow-none">
        <CardHeader className="space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent text-primary">
              <CalendarClock aria-hidden="true" className="size-[18px]" />
            </span>
            <CardTitle
              aria-level={3}
              className="text-base"
              id="subscription-policy-heading"
              role="heading"
            >
              Subscription policy
            </CardTitle>
            {!canEdit && <Badge variant="outline">Read only</Badge>}
          </div>
          <p className="text-sm text-muted-foreground">
            The grace period after a subscription term ends, and when reminders are sent. Each
            plan's subscription term is set in the plan catalog below.
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          {policy.isPending ? (
            <LoadingState message="Loading the subscription policy..." />
          ) : policy.isError ? (
            <PlatformQueryError
              error={policy.error}
              onRetry={() => void policy.refetch()}
              resource="the subscription policy"
            />
          ) : (
            <>
              {notice && (
                <p
                  className="rounded-md border border-emerald-500/30 bg-emerald-500/5 p-3 text-sm"
                  role="status"
                >
                  {notice}
                </p>
              )}
              {!saved?.updatedAt && (
                <p className="text-xs text-muted-foreground">
                  No policy has been saved yet, so the defaults apply: no grace period and no
                  reminders.
                </p>
              )}
              {canEdit ? (
                <form className="space-y-4" noValidate onSubmit={handleSubmit}>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="block space-y-1.5" htmlFor={`${id}-grace`}>
                      <span className="text-xs font-medium">Grace period (days)</span>
                      <input
                        className={inputClassName}
                        id={`${id}-grace`}
                        inputMode="numeric"
                        onChange={(event) =>
                          setForm({ ...form, gracePeriodDays: event.target.value })
                        }
                        value={form.gracePeriodDays}
                      />
                    </label>
                    <label className="block space-y-1.5" htmlFor={`${id}-before`}>
                      <span className="text-xs font-medium">Reminders before expiry (days)</span>
                      <input
                        className={inputClassName}
                        id={`${id}-before`}
                        onChange={(event) =>
                          setForm({ ...form, reminderDaysBeforeExpiry: event.target.value })
                        }
                        placeholder="For example 30, 7, 1"
                        value={form.reminderDaysBeforeExpiry}
                      />
                    </label>
                    <label className="block space-y-1.5" htmlFor={`${id}-interval`}>
                      <span className="text-xs font-medium">
                        Reminder during grace, every (days)
                      </span>
                      <input
                        className={inputClassName}
                        id={`${id}-interval`}
                        inputMode="numeric"
                        onChange={(event) =>
                          setForm({ ...form, graceReminderIntervalDays: event.target.value })
                        }
                        placeholder="None"
                        value={form.graceReminderIntervalDays}
                      />
                    </label>
                    <label className="block space-y-1.5" htmlFor={`${id}-grace-end`}>
                      <span className="text-xs font-medium">
                        Reminders before grace ends (days)
                      </span>
                      <input
                        className={inputClassName}
                        id={`${id}-grace-end`}
                        onChange={(event) =>
                          setForm({ ...form, reminderDaysBeforeGraceEnd: event.target.value })
                        }
                        placeholder="For example 3"
                        value={form.reminderDaysBeforeGraceEnd}
                      />
                    </label>
                  </div>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      checked={form.remindOnExpiryDay}
                      onChange={(event) =>
                        setForm({ ...form, remindOnExpiryDay: event.target.checked })
                      }
                      type="checkbox"
                    />
                    Send a reminder on the expiry date
                  </label>
                  {validation && (
                    <p className="text-sm text-destructive" role="alert">
                      {validation}
                    </p>
                  )}
                  <Button type="submit">Review policy changes</Button>
                </form>
              ) : (
                saved && <PolicySummary policy={saved} />
              )}
              <div className="flex gap-2 rounded-lg border border-dashed bg-muted/30 px-3 py-2 text-xs leading-5 text-muted-foreground">
                <Info aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
                <p>
                  {subscriptionReminderDeliveryMessage} A subscription in its grace period or
                  expired never changes a school's status: pausing, suspending or closing a school
                  is a separate action.
                </p>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Dialog
        onOpenChange={(open) => {
          if (!open && !save.isPending) setPending(null);
        }}
        open={pending !== null}
      >
        <DialogContent className="w-[calc(100%-2rem)] sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Save subscription policy?</DialogTitle>
            <DialogDescription>
              The new policy applies to new assignments and renewals. Existing term and grace end
              dates are kept. The change is recorded in the platform audit log.
            </DialogDescription>
          </DialogHeader>
          {pending && <PolicySummary policy={pending} />}
          <PlatformMutationError error={save.error} />
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              disabled={save.isPending}
              onClick={() => setPending(null)}
              type="button"
              variant="outline"
            >
              Cancel
            </Button>
            <Button
              disabled={save.isPending}
              onClick={() => {
                if (pending) save.mutate(pending);
              }}
              type="button"
            >
              {save.isPending ? "Saving..." : "Save policy"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
