import type { SchoolAccessContextRecord, SchoolLeadershipRoleKey } from "@elimara/database";

/**
 * `GET /api/v1/schools/{schoolId}/access` response body (`data`), as approved in
 * docs/architecture/school-leadership-roles-proposal.md §4.2 under delegation TD-1.
 *
 * - `school` is unchanged from the earlier contract and is built field by field so nothing else
 *   is disclosed.
 * - `roles` lists only reserved leadership keys held through active school-wide grants, without
 *   duplicates, in Owner-first order. Branch-limited grants are never emitted.
 * - `presentation.primaryRoleKey` is the first held role in that order, or null. It is
 *   presentation only: no authorization check reads it.
 */
export type SchoolAccessResponseData = {
  school: { id: string; name: string; permissions: string[] };
  roles: Array<{ key: SchoolLeadershipRoleKey; scope: { type: "school" } }>;
  presentation: { primaryRoleKey: SchoolLeadershipRoleKey | null };
};

export function toSchoolAccessResponse(
  context: SchoolAccessContextRecord,
): SchoolAccessResponseData {
  const roles = context.leadershipRoleKeys.map((key) => ({
    key,
    scope: { type: "school" as const },
  }));
  return {
    school: {
      id: context.access.id,
      name: context.access.name,
      permissions: [...context.access.permissions],
    },
    roles,
    presentation: { primaryRoleKey: roles[0]?.key ?? null },
  };
}
