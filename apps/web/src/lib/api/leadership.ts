import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/app/auth-provider";
import { apiRequest } from "@/lib/api/client";

/**
 * Client for the TD-9 Stage 1 leadership coordination API (docs/api/leadership-coordination.md):
 * Deputy-to-Headteacher reports, delegated tasks and matters. The server enforces every rule;
 * the `viewer*` flags it returns only decide which controls to show.
 */

export const leadershipPermissions = {
  reportsSubmit: "leadership.reports.submit",
  reportsReview: "leadership.reports.review",
  tasksAssign: "leadership.tasks.assign",
  tasksWork: "leadership.tasks.work",
  mattersRaise: "leadership.matters.raise",
  mattersRespond: "leadership.matters.respond",
} as const;

export const allLeadershipPermissions: readonly string[] = Object.values(leadershipPermissions);

export const reportSections = [
  {
    key: "ACADEMIC",
    label: "Academic progress",
    hint: "Assessment progress, results entry and academic follow-up.",
  },
  {
    key: "STAFF",
    label: "Teacher coordination",
    hint: "Staffing, cover and teaching assignments.",
  },
  {
    key: "ATTENDANCE_WELFARE",
    label: "Attendance and student welfare",
    hint: "Patterns and actions only. Do not name students or describe welfare cases.",
  },
  {
    key: "DISCIPLINE",
    label: "Discipline matters",
    hint: "General observations only. Do not name students or describe individual incidents.",
  },
  {
    key: "TIMETABLE_ACTIVITIES",
    label: "Timetable and school activities",
    hint: "Timetable drafts, examination schedule and activities.",
  },
  {
    key: "DELEGATED_TASKS",
    label: "Outstanding delegated tasks",
    hint: "Your open delegated tasks are attached automatically; add any comment here.",
  },
  {
    key: "CONCERNS_RECOMMENDATIONS",
    label: "Operational concerns and recommendations",
    hint: "Concerns to raise and what you recommend.",
  },
] as const;

export type ReportSectionKey = (typeof reportSections)[number]["key"];
export type ReportStatus = "DRAFT" | "SUBMITTED" | "FOLLOW_UP_REQUESTED" | "CLOSED";
export type TaskStatus = "OPEN" | "IN_PROGRESS" | "DONE" | "CANCELLED";
export type MatterStatus = "OPEN" | "RESPONDED" | "CLOSED";

export type Member = { membershipId: string; name: string };

export type ReportSummary = {
  id: string;
  status: ReportStatus;
  academicYearId: string | null;
  termId: string | null;
  periodFrom: string;
  periodTo: string;
  author: Member;
  viewerIsAuthor: boolean;
  supersedesReportId: string | null;
  submittedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ReportEntry = {
  id: string;
  kind: "RESPONSE" | "FOLLOW_UP_REQUESTED" | "FOLLOW_UP_PROVIDED" | "CLOSED";
  body: string | null;
  author: Member;
  createdAt: string;
};

export type Report = ReportSummary & {
  sections: Array<{ section: ReportSectionKey; body: string }>;
  entries: ReportEntry[];
  figures: unknown;
  outstandingTasks: Array<{ id: string; title: string; status: TaskStatus; dueOn: string | null }>;
};

export type ReportInput = {
  academicYearId: string | null;
  termId: string | null;
  periodFrom: string;
  periodTo: string;
  supersedesReportId: string | null;
  sections: Partial<Record<ReportSectionKey, string>>;
};

export type TaskEntry = {
  id: string;
  kind: "ASSIGNED" | "EDITED" | "STARTED" | "NOTE" | "COMPLETED" | "CANCELLED";
  note: string | null;
  author: Member;
  createdAt: string;
};

export type Task = {
  id: string;
  title: string;
  detail: string | null;
  status: TaskStatus;
  dueOn: string | null;
  assignedBy: Member;
  assignee: Member;
  viewerIsAssignee: boolean;
  /**
   * TD-9 Stage 4d: the linked calendar event's id, or null. Only the id is returned; a title is
   * shown only when the viewer can read the event. Optional for responses without the field.
   */
  calendarEventId?: string | null;
  createdAt: string;
  updatedAt: string;
  entries?: TaskEntry[];
};

export type MatterEntry = {
  id: string;
  body: string;
  closesMatter: boolean;
  author: Member;
  createdAt: string;
};

export type Matter = {
  id: string;
  subject: string;
  status: MatterStatus;
  raisedBy: Member;
  addressedTo: Member;
  viewerIsRaiser: boolean;
  viewerIsAddressee: boolean;
  createdAt: string;
  updatedAt: string;
  entries?: MatterEntry[];
};

type ListResponse<T> = { data: T[]; meta: { limit: number; offset: number; total: number } };

/** One cache root per school, so a mutation refreshes every leadership view of that school. */
function leadershipKey(schoolId: string | undefined, ...parts: unknown[]) {
  return ["school-data", schoolId, "leadership", ...parts];
}

function schoolPath(schoolId: string, path: string) {
  return `/schools/${encodeURIComponent(schoolId)}/leadership${path}`;
}

export function useLeadershipList<T>(
  path: string,
  params: Record<string, string>,
  enabled: boolean,
) {
  const { school } = useAuth();
  const search = new URLSearchParams({ limit: "50", offset: "0", ...params }).toString();
  return useQuery({
    queryKey: leadershipKey(school?.id, path, search),
    queryFn: ({ signal }) =>
      apiRequest<ListResponse<T>>(`${schoolPath(school?.id ?? "", path)}?${search}`, { signal }),
    enabled: enabled && Boolean(school),
  });
}

export function useLeadershipRecord<T>(path: string | null, enabled = true) {
  const { school } = useAuth();
  return useQuery({
    queryKey: leadershipKey(school?.id, "record", path),
    queryFn: ({ signal }) =>
      apiRequest<{ data: T }>(schoolPath(school?.id ?? "", path ?? ""), { signal }).then(
        (body) => body.data,
      ),
    enabled: enabled && Boolean(school) && Boolean(path),
  });
}

/** Sends a leadership mutation for the selected school and refreshes its leadership views. */
export function useLeadershipMutation<TBody, TResult>(
  method: "POST" | "PATCH",
  path: (variables: TBody) => string,
  body: (variables: TBody) => unknown = (variables) => variables,
) {
  const { school } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (variables: TBody) =>
      apiRequest<{ data: TResult }>(schoolPath(school?.id ?? "", path(variables)), {
        method,
        body: body(variables),
      }).then((response) => response.data),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: leadershipKey(school?.id) });
    },
  });
}

export const statusLabels: Record<ReportStatus | TaskStatus | MatterStatus, string> = {
  DRAFT: "Draft",
  SUBMITTED: "Submitted",
  FOLLOW_UP_REQUESTED: "Follow-up requested",
  CLOSED: "Closed",
  OPEN: "Open",
  IN_PROGRESS: "In progress",
  DONE: "Done",
  CANCELLED: "Cancelled",
  RESPONDED: "Responded",
};
