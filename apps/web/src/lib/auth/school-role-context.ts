/**
 * School leadership role context.
 *
 * Parses the School Leadership Role Context contract in
 * docs/architecture/school-leadership-roles-proposal.md §4.2: the `roles` and
 * `presentation.primaryRoleKey` fields of `GET /api/v1/schools/{schoolId}/access`. The contract was
 * approved under temporary delegation TD-1 (not joint approval). A server without those fields
 * yields `unavailable`.
 *
 * Security rules this module enforces:
 * - Role identity comes only from a server response passed through `parseSchoolRoleContext`.
 *   It is never inferred from permissions, URLs, or browser storage.
 * - Anything malformed, for another school, or ambiguous fails closed.
 * - Leadership roles count only at school-wide scope; a branch-limited grant never opens a
 *   leadership dashboard (school-wide authorization is not extended to branches, nor the reverse).
 * - Role context is presentation only. It never grants access: every API request is still
 *   authorized by the server against the user's permissions.
 */

export const schoolLeadershipRoleKeys = [
  "school_owner_director",
  "principal_headteacher",
  "deputy_headteacher",
] as const;
export type SchoolLeadershipRoleKey = (typeof schoolLeadershipRoleKeys)[number];

export type SchoolRoleScope = { type: "school" } | { type: "branch"; branchId: string };

export type SchoolRoleGrant = {
  /** Server role key. Keys other than the reserved leadership keys are kept but never interpreted. */
  key: string;
  scope: SchoolRoleScope;
};

export type SchoolRoleContext =
  | { status: "loading" }
  | { status: "unavailable" }
  | { status: "invalid" }
  | {
      status: "resolved";
      schoolId: string;
      roles: readonly SchoolRoleGrant[];
      /** Server-chosen landing role. Presentation and navigation only; never authorization. */
      landingRoleKey: SchoolLeadershipRoleKey | null;
      /**
       * Raw `presentation.primaryRoleKey` from the server for non-leadership roles
       * (e.g. "finance.officer", "registrar", "librarian").
       * Presentation and portal-routing only; never used for authorization decisions.
       * Null when the server omits the field or the key is a leadership role (those are
       * already represented in `landingRoleKey`).
       */
      rawPrimaryRoleKey: string | null;
    };

export const unavailableSchoolRoleContext: SchoolRoleContext = { status: "unavailable" };
const invalid: SchoolRoleContext = { status: "invalid" };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export function isSchoolLeadershipRoleKey(value: unknown): value is SchoolLeadershipRoleKey {
  return schoolLeadershipRoleKeys.some((key) => key === value);
}

function parseScope(value: unknown): SchoolRoleScope | null {
  if (!isRecord(value)) return null;
  if (value.type === "school") return { type: "school" };
  if (value.type === "branch" && isNonEmptyString(value.branchId)) {
    return { type: "branch", branchId: value.branchId };
  }
  return null;
}

/**
 * Validate a `/schools/{schoolId}/access` response body for the selected school.
 *
 * Returns `unavailable` when the server supplies no role context (today's behaviour), `invalid`
 * when the payload is malformed or belongs to another school, and `resolved` only for a fully
 * valid payload.
 */
export function parseSchoolRoleContext(
  payload: unknown,
  selectedSchoolId: string | null | undefined,
): SchoolRoleContext {
  if (!isNonEmptyString(selectedSchoolId)) return unavailableSchoolRoleContext;
  if (!isRecord(payload) || !isRecord(payload.data)) return invalid;
  const { data } = payload;
  if (!isRecord(data.school) || data.school.id !== selectedSchoolId) return invalid;
  if (data.roles === undefined) return unavailableSchoolRoleContext;
  if (!Array.isArray(data.roles)) return invalid;

  const roles: SchoolRoleGrant[] = [];
  const seen = new Set<string>();
  for (const entry of data.roles) {
    if (!isRecord(entry) || !isNonEmptyString(entry.key)) return invalid;
    const scope = parseScope(entry.scope);
    if (!scope) return invalid;
    const identity = `${entry.key}|${scope.type === "branch" ? scope.branchId : ""}`;
    if (seen.has(identity)) continue;
    seen.add(identity);
    roles.push({ key: entry.key, scope });
  }

  let landingRoleKey: SchoolLeadershipRoleKey | null = null;
  let rawPrimaryRoleKey: string | null = null;
  if (data.presentation !== undefined) {
    if (!isRecord(data.presentation)) return invalid;
    const primary = data.presentation.primaryRoleKey;
    // A landing role is honoured only if it is a leadership role the user holds school-wide.
    if (
      isSchoolLeadershipRoleKey(primary) &&
      roles.some((role) => role.key === primary && role.scope.type === "school")
    ) {
      landingRoleKey = primary;
    } else if (typeof primary === "string" && primary.trim().length > 0) {
      // Non-leadership primary role key – preserved for portal routing only, never authorization.
      rawPrimaryRoleKey = primary.trim();
    }
  }

  return { status: "resolved", schoolId: selectedSchoolId, roles, landingRoleKey, rawPrimaryRoleKey };
}

/** True only for a resolved context holding the leadership role at school-wide scope. */
export function holdsSchoolLeadershipRole(
  context: SchoolRoleContext,
  role: SchoolLeadershipRoleKey,
): boolean {
  return (
    context.status === "resolved" &&
    context.roles.some((grant) => grant.key === role && grant.scope.type === "school")
  );
}

/** Leadership roles the user holds school-wide, in reserved-key order. */
export function heldSchoolLeadershipRoles(
  context: SchoolRoleContext,
): readonly SchoolLeadershipRoleKey[] {
  return schoolLeadershipRoleKeys.filter((role) => holdsSchoolLeadershipRole(context, role));
}
