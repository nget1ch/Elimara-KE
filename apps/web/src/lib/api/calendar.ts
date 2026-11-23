import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/app/auth-provider";
import { apiRequest } from "@/lib/api/client";

/**
 * Client for the TD-9 Stage 4 school calendar API (docs/api/calendar.md). Shapes follow
 * `apps/api/src/modules/calendar/calendar-router.ts` exactly.
 *
 * Every route exists in two exact scopes: school scope (school-wide grants, events with no branch)
 * and branch scope (grants on that exact branch, that branch's events). A school-wide grant never
 * opens a branch, so branch scopes come only from `GET /calendar/branches`. The permission checks
 * here decide which controls to show; the server authorizes every request again.
 */

export const calendarPermissions = {
  read: "calendar.read",
  manage: "calendar.manage",
  confirm: "calendar.confirm",
} as const;

export const calendarCategories = [
  "ACADEMIC",
  "EXAMINATION",
  "SPORTS",
  "CULTURAL",
  "MEETING",
  "HOLIDAY",
  "OTHER",
] as const;
export type CalendarCategory = (typeof calendarCategories)[number];
export const calendarStatuses = ["DRAFT", "CONFIRMED", "CANCELLED"] as const;
export type CalendarStatus = (typeof calendarStatuses)[number];

export const categoryLabels: Record<CalendarCategory, string> = {
  ACADEMIC: "Academic",
  EXAMINATION: "Examination",
  SPORTS: "Sports",
  CULTURAL: "Cultural",
  MEETING: "Meeting",
  HOLIDAY: "Holiday",
  OTHER: "Other",
};
export const calendarStatusLabels: Record<CalendarStatus, string> = {
  DRAFT: "Draft",
  CONFIRMED: "Confirmed",
  CANCELLED: "Cancelled",
};

/** `serializeEvent`: dates are `YYYY-MM-DD`, times local `HH:mm`, timestamps ISO. */
export type CalendarEvent = {
  id: string;
  branchId: string | null;
  category: CalendarCategory;
  title: string;
  startsOn: string;
  endsOn: string;
  startsAt: string | null;
  endsAt: string | null;
  location: string | null;
  status: CalendarStatus;
  createdAt: string;
  updatedAt: string;
};

/** `serializeItem`. */
export type CalendarChecklistItem = {
  id: string;
  eventId: string;
  title: string;
  dueOn: string;
  completed: boolean;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

/** `GET /calendar/branches`: `permissions` holds only the calendar keys on that branch. */
export type CalendarBranch = { id: string; name: string; permissions: string[] };

export type CalendarEventFields = {
  category: CalendarCategory;
  title: string;
  startsOn: string;
  endsOn: string;
  startsAt: string | null;
  endsAt: string | null;
  location: string | null;
};

export type CalendarEventQuery = {
  from?: string;
  to?: string;
  category?: CalendarCategory;
  status?: CalendarStatus;
  limit?: number;
  offset?: number;
};

export type CalendarScope = { kind: "school" } | { kind: "branch"; branchId: string };
export const schoolScope: CalendarScope = { kind: "school" };

type ListResponse<T> = { data: T[]; meta: { limit: number; offset: number; total: number } };

export function scopeKey(scope: CalendarScope): string {
  return scope.kind === "school" ? "school" : `branch:${scope.branchId}`;
}

/** The cache root for one school, optionally narrowed to one exact scope. */
export function calendarKey(
  schoolId: string | undefined,
  scope?: CalendarScope,
  ...parts: unknown[]
) {
  const root = ["school-data", schoolId, "calendar"];
  return scope ? [...root, scopeKey(scope), ...parts] : root;
}

/** `/schools/{schoolId}[/branches/{branchId}]/calendar{path}`. */
export function calendarPath(schoolId: string, scope: CalendarScope, path: string): string {
  const school = `/schools/${encodeURIComponent(schoolId)}`;
  const prefix =
    scope.kind === "school" ? school : `${school}/branches/${encodeURIComponent(scope.branchId)}`;
  return `${prefix}/calendar${path}`;
}

export function eventListPath(schoolId: string, scope: CalendarScope, query: CalendarEventQuery) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries({ limit: 100, offset: 0, ...query })) {
    if (value !== undefined && value !== "") search.set(key, String(value));
  }
  return `${calendarPath(schoolId, scope, "/events")}?${search.toString()}`;
}

export type CalendarScopeOption = {
  scope: CalendarScope;
  label: string;
  /** Calendar permissions in this exact scope. */
  permissions: readonly string[];
};

/**
 * The scopes the viewer may use: the school scope only with a school-wide `calendar.read`, and a
 * branch only as returned by branch discovery (exact branch grants). School-wide permissions are
 * never applied to a branch, nor branch permissions to the school.
 */
export function availableCalendarScopes(
  schoolPermissions: readonly string[],
  branches: readonly CalendarBranch[],
): CalendarScopeOption[] {
  const options: CalendarScopeOption[] = [];
  if (schoolPermissions.includes(calendarPermissions.read)) {
    options.push({
      scope: schoolScope,
      label: "Whole school",
      permissions: schoolPermissions.filter((key) => key.startsWith("calendar.")),
    });
  }
  for (const branch of branches) {
    if (!branch.permissions.includes(calendarPermissions.read)) continue;
    options.push({
      scope: { kind: "branch", branchId: branch.id },
      label: `Branch: ${branch.name}`,
      permissions: branch.permissions,
    });
  }
  return options;
}

export function branchDiscoveryPath(schoolId: string) {
  return `/schools/${encodeURIComponent(schoolId)}/calendar/branches`;
}

/** Branches on which the caller holds an exact branch-level `calendar.read` grant. */
export function useCalendarBranches(enabled = true) {
  const { school } = useAuth();
  return useQuery({
    queryKey: calendarKey(school?.id, undefined, "branches"),
    queryFn: ({ signal }) =>
      apiRequest<{ data: CalendarBranch[] }>(branchDiscoveryPath(school?.id ?? ""), {
        signal,
      }).then((body) => body.data),
    enabled: enabled && Boolean(school),
  });
}

export function useCalendarEvents(scope: CalendarScope, query: CalendarEventQuery, enabled = true) {
  const { school } = useAuth();
  const path = eventListPath(school?.id ?? "", scope, query);
  return useQuery({
    queryKey: calendarKey(school?.id, scope, "events", path),
    queryFn: ({ signal }) => apiRequest<ListResponse<CalendarEvent>>(path, { signal }),
    enabled: enabled && Boolean(school),
  });
}

export function useCalendarChecklist(scope: CalendarScope, eventId: string | null, enabled = true) {
  const { school } = useAuth();
  return useQuery({
    queryKey: calendarKey(school?.id, scope, "checklist", eventId),
    queryFn: ({ signal }) =>
      apiRequest<{ data: CalendarChecklistItem[] }>(
        calendarPath(
          school?.id ?? "",
          scope,
          `/events/${encodeURIComponent(eventId ?? "")}/checklist`,
        ),
        { signal },
      ).then((body) => body.data),
    enabled: enabled && Boolean(school) && Boolean(eventId),
  });
}

/**
 * Sends one calendar mutation in the given scope. Whatever the outcome, the scope's cached events
 * and checklists are refetched: after a 409 or 404 the view then shows the server's current state.
 */
function useCalendarMutation<TVariables, TResult>(
  scope: CalendarScope,
  method: "POST" | "PATCH",
  path: (variables: TVariables) => string,
  body: (variables: TVariables) => unknown = () => undefined,
) {
  const { school } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (variables: TVariables) =>
      apiRequest<{ data: TResult }>(calendarPath(school?.id ?? "", scope, path(variables)), {
        method,
        body: body(variables),
      }).then((response) => response.data),
    onSettled: () => queryClient.invalidateQueries({ queryKey: calendarKey(school?.id, scope) }),
  });
}

const eventPath = (eventId: string) => `/events/${encodeURIComponent(eventId)}`;

export function useCreateCalendarEvent(scope: CalendarScope) {
  return useCalendarMutation<CalendarEventFields, CalendarEvent>(
    scope,
    "POST",
    () => "/events",
    (fields) => fields,
  );
}

export function useUpdateCalendarEvent(scope: CalendarScope) {
  return useCalendarMutation<
    { eventId: string; patch: Partial<CalendarEventFields> },
    CalendarEvent
  >(
    scope,
    "PATCH",
    ({ eventId }) => eventPath(eventId),
    ({ patch }) => patch,
  );
}

export function useCalendarTransition(scope: CalendarScope, action: "confirm" | "cancel") {
  return useCalendarMutation<{ eventId: string }, CalendarEvent>(
    scope,
    "POST",
    ({ eventId }) => `${eventPath(eventId)}/${action}`,
  );
}

export function useAddChecklistItem(scope: CalendarScope) {
  return useCalendarMutation<
    { eventId: string; title: string; dueOn: string },
    CalendarChecklistItem
  >(
    scope,
    "POST",
    ({ eventId }) => `${eventPath(eventId)}/checklist`,
    ({ title, dueOn }) => ({ title, dueOn }),
  );
}

export function useUpdateChecklistItem(scope: CalendarScope) {
  return useCalendarMutation<
    {
      eventId: string;
      itemId: string;
      patch: { title?: string; dueOn?: string; completed?: boolean };
    },
    CalendarChecklistItem
  >(
    scope,
    "PATCH",
    ({ eventId, itemId }) => `${eventPath(eventId)}/checklist/${encodeURIComponent(itemId)}`,
    ({ patch }) => patch,
  );
}

export type CalendarControls = {
  canView: boolean;
  canCreate: boolean;
  canEdit: boolean;
  /** A `calendar.manage` edit of a confirmed event, without `calendar.confirm`, returns it to draft. */
  editReturnsToDraft: boolean;
  canConfirm: boolean;
  canCancel: boolean;
  canManageChecklist: boolean;
};

/**
 * Which controls to show for an event (or, with `null`, for the scope). Presentation only: it
 * mirrors the backend rules in `packages/database/src/calendar-rules.ts`, and the server decides.
 */
export function calendarControls(
  status: CalendarStatus | null,
  permissions: readonly string[],
): CalendarControls {
  const read = permissions.includes(calendarPermissions.read);
  const manage = permissions.includes(calendarPermissions.manage);
  const confirm = permissions.includes(calendarPermissions.confirm);
  const live = status !== null && status !== "CANCELLED";
  return {
    canView: read,
    canCreate: manage,
    canEdit: live && (manage || confirm),
    editReturnsToDraft: status === "CONFIRMED" && manage && !confirm,
    canConfirm: confirm && status === "DRAFT",
    canCancel: confirm && live,
    canManageChecklist: manage && live,
  };
}

const HH_MM = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** The server's event rules (router schema and `validateEventFields`), checked before sending. */
export function eventFieldsProblem(fields: CalendarEventFields): string | null {
  const title = fields.title.trim();
  if (title.length === 0 || title.length > 120) return "Enter a title of 1 to 120 characters.";
  if (fields.location !== null && fields.location.trim().length > 120) {
    return "The location can have at most 120 characters.";
  }
  if (!DATE.test(fields.startsOn) || !DATE.test(fields.endsOn))
    return "Choose a start and end date.";
  if (fields.endsOn < fields.startsOn) return "The end date cannot be before the start date.";
  for (const time of [fields.startsAt, fields.endsAt]) {
    if (time !== null && !HH_MM.test(time)) return "Times must be HH:mm (00:00 to 23:59).";
  }
  if (fields.endsAt !== null && fields.startsAt === null) return "An end time needs a start time.";
  if (
    fields.startsOn === fields.endsOn &&
    fields.startsAt !== null &&
    fields.endsAt !== null &&
    fields.endsAt <= fields.startsAt
  ) {
    return "On a single-day event the end time must be after the start time.";
  }
  return null;
}

export function checklistItemProblem(title: string, dueOn: string): string | null {
  const trimmed = title.trim();
  if (trimmed.length === 0 || trimmed.length > 120) return "Enter an item of 1 to 120 characters.";
  if (!DATE.test(dueOn)) return "Choose a due date.";
  return null;
}
