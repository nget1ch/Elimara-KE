import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/**
 * Confirmation step for irreversible Library actions (archive, cancel). The caller owns the
 * request; this dialog only collects confirmation and shows its pending and error states.
 */
export function LibraryConfirmDialog({
  title,
  description,
  details,
  confirmLabel,
  keepLabel = "Keep record",
  pendingLabel,
  pending,
  error,
  onConfirm,
  onClose,
}: {
  title: string;
  description: string;
  details?: ReactNode;
  confirmLabel: string;
  keepLabel?: string;
  pendingLabel: string;
  pending: boolean;
  error: string;
  onConfirm(): void;
  onClose(): void;
}) {
  return (
    <Dialog onOpenChange={(open) => !open && !pending && onClose()} open>
      <DialogContent className="w-[calc(100%-2rem)] sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {details}
        {error && (
          <p
            className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive"
            role="alert"
          >
            {error}
          </p>
        )}
        <DialogFooter className="gap-2 sm:gap-0">
          <Button disabled={pending} onClick={onClose} type="button" variant="outline">
            {keepLabel}
          </Button>
          <Button disabled={pending} onClick={onConfirm} type="button">
            {pending ? pendingLabel : confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
