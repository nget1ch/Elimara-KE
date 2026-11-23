import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import {
  type CalendarEvent,
  type CalendarScope,
  calendarControls,
  categoryLabels,
  useCalendarTransition,
} from "@/lib/api/calendar";
import { CalendarError, CalendarStatusBadge, eventWhen } from "./calendar-shared";
import { ChecklistPanel } from "./checklist-panel";
import { EventForm } from "./event-form";

const transitionCopy = {
  confirm: {
    button: "Confirm event",
    title: "Confirm this event?",
    body: "Confirmed events are shown as scheduled. A later edit by someone without calendar.confirm returns the event to Draft.",
  },
  cancel: {
    button: "Cancel event",
    title: "Cancel this event?",
    body: "Cancellation is final. A cancelled event and its checklist can no longer change, and it cannot be restored.",
  },
} as const;

function TransitionButton({
  scope,
  event,
  action,
  onResult,
}: {
  scope: CalendarScope;
  event: CalendarEvent;
  action: "confirm" | "cancel";
  /** Reports the outcome to the sheet, which keeps a refusal visible after the refetch. */
  onResult: (error: Error | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const transition = useCalendarTransition(scope, action);
  const copy = transitionCopy[action];
  return (
    <>
      <Button
        onClick={() => {
          onResult(null);
          setOpen(true);
        }}
        type="button"
        variant={action === "cancel" ? "outline" : "default"}
      >
        {copy.button}
      </Button>
      <Dialog onOpenChange={setOpen} open={open}>
        <DialogContent>
          <DialogTitle>{copy.title}</DialogTitle>
          <DialogDescription>
            {event.title}: {copy.body}
          </DialogDescription>
          <DialogFooter>
            <Button onClick={() => setOpen(false)} type="button" variant="ghost">
              Keep as is
            </Button>
            <Button
              disabled={transition.isPending}
              onClick={() =>
                transition.mutate(
                  { eventId: event.id },
                  {
                    onSettled: (_data, error) => {
                      setOpen(false);
                      onResult(error ?? null);
                    },
                  },
                )
              }
              type="button"
            >
              {action === "confirm" ? "Yes, confirm" : "Yes, cancel event"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/**
 * Event details in a sheet. Controls follow the scope's permissions (presentation only); the
 * server authorizes each action again, and its 403, 404 or 409 answer is shown. After any action
 * the scope's events are refetched, so the status shown is the server's latest.
 */
export function EventDetailsSheet({
  scope,
  event,
  missing,
  permissions,
  today,
  onClose,
}: {
  scope: CalendarScope;
  event: CalendarEvent | null;
  /** An event was selected but is no longer in the loaded list. */
  missing: boolean;
  permissions: readonly string[];
  today: string;
  onClose: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [actionError, setActionError] = useState<Error | null>(null);
  const controls = event ? calendarControls(event.status, permissions) : null;

  return (
    <Sheet
      onOpenChange={(next) => {
        if (!next) {
          setEditing(false);
          setActionError(null);
          onClose();
        }
      }}
      open={Boolean(event) || missing}
    >
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl" side="right">
        {!event ? (
          <div className="space-y-2 pr-8">
            <SheetTitle>Event not available</SheetTitle>
            <SheetDescription>
              This event is no longer in the current list. It may have changed status, or the
              filters or scope may have changed.
            </SheetDescription>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="space-y-2 pr-8">
              <SheetTitle>{event.title}</SheetTitle>
              <SheetDescription>
                {categoryLabels[event.category]} · {eventWhen(event)}
                {event.location ? ` · ${event.location}` : ""}
              </SheetDescription>
              <CalendarStatusBadge status={event.status} />
            </div>
            {event.status === "CANCELLED" && (
              <p className="text-sm text-muted-foreground" data-testid="cancelled-final">
                This event is cancelled. Cancelled events are final and cannot be changed.
              </p>
            )}
            {editing ? (
              <EventForm
                event={event}
                onDiscard={() => setEditing(false)}
                onSaved={() => setEditing(false)}
                permissions={permissions}
                scope={scope}
                today={today}
              />
            ) : (
              <div className="flex flex-wrap gap-2">
                {controls?.canEdit && (
                  <Button onClick={() => setEditing(true)} type="button" variant="outline">
                    Edit event
                  </Button>
                )}
                {controls?.canConfirm && (
                  <TransitionButton
                    action="confirm"
                    event={event}
                    onResult={setActionError}
                    scope={scope}
                  />
                )}
                {controls?.canCancel && (
                  <TransitionButton
                    action="cancel"
                    event={event}
                    onResult={setActionError}
                    scope={scope}
                  />
                )}
              </div>
            )}
            <CalendarError error={actionError} />
            <ChecklistPanel event={event} permissions={permissions} scope={scope} />
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
