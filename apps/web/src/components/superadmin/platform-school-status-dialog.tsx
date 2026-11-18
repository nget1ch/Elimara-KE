import { type FormEvent, useId, useState } from "react";
import { PlatformMutationError } from "@/components/superadmin/platform-query-error";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { PlatformSchool } from "@/lib/api/platform-types";
import { type SchoolStatusAction, schoolStatusLabels } from "@/lib/school-subscription-term";

const pendingLabels: Record<SchoolStatusAction["label"], string> = {
  Activate: "Activating...",
  Pause: "Pausing...",
  Resume: "Resuming...",
  Suspend: "Suspending...",
};

const maximumReasonLength = 500;

/**
 * Confirms one supported lifecycle transition. The server checks the permission, validates the
 * transition and records the change with its reason in the platform audit log.
 */
export function PlatformSchoolStatusDialog({
  school,
  action,
  pending,
  error,
  onConfirm,
  onClose,
}: {
  school: PlatformSchool;
  action: SchoolStatusAction;
  pending: boolean;
  error: Error | null;
  onConfirm(reason: string): void;
  onClose(): void;
}) {
  const [reason, setReason] = useState("");
  const [validation, setValidation] = useState("");
  const reasonId = useId();
  const target = action.target;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = reason.trim();
    if (!trimmed) {
      setValidation("Enter a reason for this change.");
      return;
    }
    setValidation("");
    onConfirm(trimmed);
  }

  return (
    <Dialog onOpenChange={(open) => !open && !pending && onClose()} open>
      <DialogContent className="w-[calc(100%-2rem)] sm:max-w-md">
        <form className="space-y-4" noValidate onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>
              {action.label} {school.name}?
            </DialogTitle>
            <DialogDescription>
              The status will change from {schoolStatusLabels[school.status]} to{" "}
              {schoolStatusLabels[target]}. The server checks your permission and records this
              change and your reason in the platform audit log. Subscriptions are not changed.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <label className="text-sm font-medium" htmlFor={reasonId}>
              Reason
            </label>
            <textarea
              aria-describedby={validation ? `${reasonId}-error` : undefined}
              aria-invalid={validation ? true : undefined}
              className="min-h-24 w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              disabled={pending}
              id={reasonId}
              maxLength={maximumReasonLength}
              onChange={(event) => setReason(event.target.value)}
              value={reason}
            />
            {validation && (
              <p className="text-sm text-destructive" id={`${reasonId}-error`} role="alert">
                {validation}
              </p>
            )}
          </div>
          <PlatformMutationError error={error} />
          <DialogFooter className="gap-2 sm:gap-0">
            <Button disabled={pending} onClick={onClose} type="button" variant="outline">
              Cancel
            </Button>
            <Button
              className={target === "SUSPENDED" ? "bg-destructive text-white" : undefined}
              disabled={pending}
              type="submit"
            >
              {pending ? pendingLabels[action.label] : action.label}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
