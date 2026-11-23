import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  type CalendarChecklistItem,
  type CalendarEvent,
  type CalendarScope,
  calendarControls,
  checklistItemProblem,
  useAddChecklistItem,
  useCalendarChecklist,
  useUpdateChecklistItem,
} from "@/lib/api/calendar";
import { CalendarError, Field } from "./calendar-shared";

function ChecklistRow({
  scope,
  item,
  canChange,
}: {
  scope: CalendarScope;
  item: CalendarChecklistItem;
  canChange: boolean;
}) {
  const update = useUpdateChecklistItem(scope);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(item.title);
  const [dueOn, setDueOn] = useState(item.dueOn);
  const [problem, setProblem] = useState<string | null>(null);

  const save = () => {
    const found = checklistItemProblem(title, dueOn);
    setProblem(found);
    if (found) return;
    const patch = {
      ...(title.trim() !== item.title ? { title: title.trim() } : {}),
      ...(dueOn !== item.dueOn ? { dueOn } : {}),
    };
    if (Object.keys(patch).length === 0) {
      setEditing(false);
      return;
    }
    update.mutate(
      { eventId: item.eventId, itemId: item.id, patch },
      { onSuccess: () => setEditing(false) },
    );
  };

  return (
    <li className="space-y-2 p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className={item.completed ? "line-through text-muted-foreground" : "font-medium"}>
          {item.title}
        </span>
        <span className="text-muted-foreground">due {item.dueOn}</span>
        <span className="text-xs text-muted-foreground">{item.completed ? "Done" : "Open"}</span>
        {canChange && !editing && (
          <span className="ml-auto flex gap-2">
            <Button
              aria-label={`${item.completed ? "Reopen" : "Complete"} ${item.title}`}
              disabled={update.isPending}
              onClick={() =>
                update.mutate({
                  eventId: item.eventId,
                  itemId: item.id,
                  patch: { completed: !item.completed },
                })
              }
              size="sm"
              type="button"
              variant="outline"
            >
              {item.completed ? "Reopen" : "Complete"}
            </Button>
            <Button
              aria-label={`Edit ${item.title}`}
              onClick={() => {
                setTitle(item.title);
                setDueOn(item.dueOn);
                setEditing(true);
              }}
              size="sm"
              type="button"
              variant="ghost"
            >
              Edit
            </Button>
          </span>
        )}
      </div>
      {editing && (
        <div className="space-y-2 rounded-md border p-2">
          <Field label="Item" maxLength={120} onChange={setTitle} value={title} />
          <Field label="Due date" onChange={setDueOn} type="date" value={dueOn} />
          {problem && (
            <p className="text-destructive" role="alert">
              {problem}
            </p>
          )}
          <div className="flex gap-2">
            <Button disabled={update.isPending} onClick={save} size="sm" type="button">
              Save item
            </Button>
            <Button onClick={() => setEditing(false)} size="sm" type="button" variant="ghost">
              Discard
            </Button>
          </div>
        </div>
      )}
      <CalendarError error={update.error} />
    </li>
  );
}

/**
 * The event's preparation checklist. Changing it needs `calendar.manage` in this scope, and a
 * cancelled event's checklist is read-only. The server applies both rules again.
 */
export function ChecklistPanel({
  scope,
  event,
  permissions,
}: {
  scope: CalendarScope;
  event: CalendarEvent;
  permissions: readonly string[];
}) {
  const checklist = useCalendarChecklist(scope, event.id);
  const add = useAddChecklistItem(scope);
  const [title, setTitle] = useState("");
  const [dueOn, setDueOn] = useState(event.startsOn);
  const [problem, setProblem] = useState<string | null>(null);
  const canChange = calendarControls(event.status, permissions).canManageChecklist;
  const items = checklist.data ?? [];

  return (
    <section aria-label="Preparation checklist" className="space-y-3">
      <h4 className="text-sm font-semibold">Preparation checklist</h4>
      {checklist.isError ? (
        <div className="space-y-2">
          <CalendarError error={checklist.error} />
          <Button
            onClick={() => void checklist.refetch()}
            size="sm"
            type="button"
            variant="outline"
          >
            Retry checklist
          </Button>
        </div>
      ) : checklist.isPending ? (
        <p className="text-sm text-muted-foreground" role="status">
          Loading checklist...
        </p>
      ) : items.length === 0 ? (
        <p className="text-sm text-muted-foreground">No preparation items yet.</p>
      ) : (
        <ul className="divide-y rounded-md border">
          {items.map((item) => (
            <ChecklistRow canChange={canChange} item={item} key={item.id} scope={scope} />
          ))}
        </ul>
      )}
      {event.status === "CANCELLED" && (
        <p className="text-sm text-muted-foreground">
          A cancelled event's checklist cannot change.
        </p>
      )}
      {canChange && (
        <form
          aria-label="Add checklist item"
          className="space-y-2 rounded-md border p-3"
          onSubmit={(formEvent) => {
            formEvent.preventDefault();
            const found = checklistItemProblem(title, dueOn);
            setProblem(found);
            if (found) return;
            add.mutate(
              { eventId: event.id, title: title.trim(), dueOn },
              { onSuccess: () => setTitle("") },
            );
          }}
        >
          <Field label="New item" maxLength={120} onChange={setTitle} value={title} />
          <Field label="Item due date" onChange={setDueOn} type="date" value={dueOn} />
          {problem && (
            <p className="text-sm text-destructive" role="alert">
              {problem}
            </p>
          )}
          <CalendarError error={add.error} />
          <Button disabled={add.isPending} size="sm" type="submit">
            Add item
          </Button>
        </form>
      )}
    </section>
  );
}
