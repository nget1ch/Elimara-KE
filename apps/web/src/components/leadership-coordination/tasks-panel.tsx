import { useState } from "react";
import { RequestError } from "@/components/api/request-state";
import {
  TaskEventLinkLabel,
  TaskEventLinkSelect,
  useCanReadSchoolCalendar,
} from "@/components/calendar/task-event-link";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  type Member,
  type Task,
  type TaskEntry,
  useLeadershipList,
  useLeadershipMutation,
  useLeadershipRecord,
} from "@/lib/api/leadership";
import {
  day,
  InputField,
  MutationError,
  Section,
  SelectField,
  StatusBadge,
  TextField,
  Timeline,
} from "./shared";

const entryHeadings: Record<TaskEntry["kind"], string> = {
  ASSIGNED: "Assigned",
  EDITED: "Edited",
  STARTED: "Started",
  NOTE: "Note",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

type TaskInput = {
  title: string;
  detail: string | null;
  assigneeMembershipId: string;
  dueOn: string | null;
  /** Sent only when an event is chosen, so tasks without a link keep the Stage 1 request body. */
  calendarEventId?: string;
};

function AssignTaskForm({ onAssigned }: { onAssigned: (id: string) => void }) {
  const assignees = useLeadershipRecord<Member[]>("/tasks/assignees");
  const [title, setTitle] = useState("");
  const [detail, setDetail] = useState("");
  const [assignee, setAssignee] = useState("");
  const [dueOn, setDueOn] = useState("");
  const [eventId, setEventId] = useState("");
  const canLinkEvents = useCanReadSchoolCalendar();
  const assign = useLeadershipMutation<TaskInput, Task>("POST", () => "/tasks");

  return (
    <Card className="shadow-none">
      <CardContent className="space-y-3 p-4">
        <h3 className="text-base font-semibold">Assign a task</h3>
        {assignees.isError ? (
          <RequestError error={assignees.error} />
        ) : (assignees.data ?? []).length === 0 && !assignees.isPending ? (
          <p className="text-sm text-muted-foreground">
            Nobody in this school can currently receive delegated tasks.
          </p>
        ) : (
          <>
            <SelectField
              label="Assign to"
              onChange={setAssignee}
              options={(assignees.data ?? []).map((member) => ({
                value: member.membershipId,
                label: member.name,
              }))}
              placeholder="Choose a person"
              value={assignee}
            />
            <InputField label="Task" maxLength={160} onChange={setTitle} value={title} />
            <TextField label="Details" maxLength={2000} onChange={setDetail} value={detail} />
            <InputField label="Due date" onChange={setDueOn} type="date" value={dueOn} />
            {canLinkEvents && <TaskEventLinkSelect onChange={setEventId} value={eventId} />}
            <MutationError error={assign.error} />
            <Button
              disabled={assign.isPending || !title.trim() || !assignee}
              onClick={() =>
                assign.mutate(
                  {
                    title: title.trim(),
                    detail: detail.trim() || null,
                    assigneeMembershipId: assignee,
                    dueOn: dueOn || null,
                    ...(canLinkEvents && eventId ? { calendarEventId: eventId } : {}),
                  },
                  {
                    onSuccess: (task) => {
                      setTitle("");
                      setDetail("");
                      setDueOn("");
                      setEventId("");
                      onAssigned(task.id);
                    },
                  },
                )
              }
              type="button"
            >
              Assign task
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function TaskList({
  title,
  query,
  empty,
  onOpen,
}: {
  title: string;
  query: ReturnType<typeof useLeadershipList<Task>>;
  empty: string;
  onOpen: (id: string) => void;
}) {
  const items = query.data?.data ?? [];
  return (
    <Section title={title}>
      {query.isError ? (
        <RequestError error={query.error} />
      ) : query.isPending ? (
        <p className="text-sm text-muted-foreground" role="status">
          Loading tasks...
        </p>
      ) : items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="divide-y rounded-md border">
          {items.map((task) => (
            <li className="flex flex-wrap items-center gap-3 p-3 text-sm" key={task.id}>
              <span className="font-medium">{task.title}</span>
              <span className="text-muted-foreground">
                {task.viewerIsAssignee
                  ? `from ${task.assignedBy.name}`
                  : `to ${task.assignee.name}`}
                {task.dueOn ? `, due ${day(task.dueOn)}` : ""}
              </span>
              <StatusBadge status={task.status} />
              <Button
                aria-label={`Open task ${task.title}`}
                className="ml-auto"
                onClick={() => onOpen(task.id)}
                size="sm"
                type="button"
                variant="outline"
              >
                Open
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function TaskDetail({
  taskId,
  canAssign,
  canWork,
  onClose,
}: {
  taskId: string;
  canAssign: boolean;
  canWork: boolean;
  onClose: () => void;
}) {
  const task = useLeadershipRecord<Task>(`/tasks/${taskId}`);
  const [note, setNote] = useState("");
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState("");
  const [dueOn, setDueOn] = useState("");
  const [eventId, setEventId] = useState("");
  const canLinkEvents = useCanReadSchoolCalendar();
  const act = useLeadershipMutation<
    { action: "START" | "NOTE" | "COMPLETE" | "CANCEL"; note: string | null },
    Task
  >("POST", () => `/tasks/${taskId}/entries`);
  const edit = useLeadershipMutation<
    { title: string; dueOn: string | null; calendarEventId?: string | null },
    Task
  >("PATCH", () => `/tasks/${taskId}`);

  if (task.isError) return <RequestError error={task.error} />;
  if (task.isPending) {
    return (
      <p className="text-sm text-muted-foreground" role="status">
        Loading task...
      </p>
    );
  }
  const data = task.data;
  const open = data.status === "OPEN" || data.status === "IN_PROGRESS";
  const worker = data.viewerIsAssignee && canWork;
  const run = (action: "START" | "NOTE" | "COMPLETE" | "CANCEL") =>
    act.mutate({ action, note: note.trim() || null }, { onSuccess: () => setNote("") });

  return (
    <Card className="shadow-none">
      <CardContent className="space-y-4 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-base font-semibold">{data.title}</h3>
          <StatusBadge status={data.status} />
          <Button className="ml-auto" onClick={onClose} size="sm" type="button" variant="ghost">
            Back to tasks
          </Button>
        </div>
        <p className="text-sm text-muted-foreground">
          Assigned by {data.assignedBy.name} to {data.assignee.name}
          {data.dueOn ? `, due ${day(data.dueOn)}` : ""}
        </p>
        {data.detail && <p className="whitespace-pre-wrap text-sm">{data.detail}</p>}
        {data.calendarEventId && <TaskEventLinkLabel eventId={data.calendarEventId} />}
        <Timeline
          items={(data.entries ?? []).map((entry) => ({
            id: entry.id,
            heading: `${entryHeadings[entry.kind]} by ${entry.author.name}`,
            body: entry.note,
            at: entry.createdAt,
          }))}
          label="Task history"
        />
        {open && (worker || canAssign) && (
          <div className="space-y-2">
            <TextField label="Note" maxLength={1000} onChange={setNote} value={note} />
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={act.isPending || !note.trim()}
                onClick={() => run("NOTE")}
                type="button"
                variant="outline"
              >
                Add note
              </Button>
              {worker && data.status === "OPEN" && (
                <Button disabled={act.isPending} onClick={() => run("START")} type="button">
                  Start task
                </Button>
              )}
              {worker && (
                <Button disabled={act.isPending} onClick={() => run("COMPLETE")} type="button">
                  Mark complete
                </Button>
              )}
              {canAssign && (
                <Button
                  disabled={act.isPending}
                  onClick={() => run("CANCEL")}
                  type="button"
                  variant="outline"
                >
                  Cancel task
                </Button>
              )}
              {canAssign && !editing && (
                <Button
                  onClick={() => {
                    setTitle(data.title);
                    setDueOn(data.dueOn ?? "");
                    setEventId(data.calendarEventId ?? "");
                    setEditing(true);
                  }}
                  type="button"
                  variant="ghost"
                >
                  Edit task
                </Button>
              )}
            </div>
          </div>
        )}
        {editing && (
          <div className="space-y-2 rounded-md border p-3">
            <InputField label="Task" maxLength={160} onChange={setTitle} value={title} />
            <InputField label="Due date" onChange={setDueOn} type="date" value={dueOn} />
            {canLinkEvents && <TaskEventLinkSelect onChange={setEventId} value={eventId} />}
            <div className="flex gap-2">
              <Button
                disabled={edit.isPending || !title.trim()}
                onClick={() =>
                  edit.mutate(
                    {
                      title: title.trim(),
                      dueOn: dueOn || null,
                      // Only a changed link is sent: "" unlinks; without calendar.read the
                      // existing link is left untouched.
                      ...(canLinkEvents && eventId !== (data.calendarEventId ?? "")
                        ? { calendarEventId: eventId || null }
                        : {}),
                    },
                    { onSuccess: () => setEditing(false) },
                  )
                }
                type="button"
              >
                Save changes
              </Button>
              <Button onClick={() => setEditing(false)} type="button" variant="ghost">
                Discard
              </Button>
            </div>
            <MutationError error={edit.error} />
          </div>
        )}
        <MutationError error={act.error} />
      </CardContent>
    </Card>
  );
}

export function TasksPanel({ canAssign, canWork }: { canAssign: boolean; canWork: boolean }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const mine = useLeadershipList<Task>("/tasks", { scope: "mine" }, canWork);
  const all = useLeadershipList<Task>("/tasks", { scope: "all" }, canAssign);

  if (openId) {
    return (
      <TaskDetail
        canAssign={canAssign}
        canWork={canWork}
        onClose={() => setOpenId(null)}
        taskId={openId}
      />
    );
  }
  return (
    <div className="space-y-6">
      {canWork && (
        <TaskList
          empty="No task has been delegated to you."
          onOpen={setOpenId}
          query={mine}
          title="Tasks delegated to you"
        />
      )}
      {canAssign && (
        <>
          <AssignTaskForm onAssigned={setOpenId} />
          <TaskList
            empty="No task has been delegated yet."
            onOpen={setOpenId}
            query={all}
            title="Delegated tasks"
          />
        </>
      )}
    </div>
  );
}
