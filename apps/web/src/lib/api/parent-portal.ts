import { type ApiPage, useSchoolData } from "@/lib/api/school-data";

/**
 * Parent self-service reads (TD-3 backend contract, docs/api/accounts-and-portal.md).
 *
 * The server derives the guardian from the signed-in session and returns only children explicitly
 * linked with authorized access. A child ID in a path only selects one of those linked children;
 * the server re-checks the link on every request and returns 404 for anything else. Callers must
 * only pass IDs that came from `useLinkedChildren`.
 */
export const PARENT_PORTAL_PERMISSION = "portal.children.read";

export type LinkedChild = {
  id: string;
  admissionNumber: string;
  givenName: string;
  middleName: string | null;
  familyName: string;
  status: string;
};

export type ChildAttendanceItem = {
  date: string;
  type: "STUDENT_DAILY" | "STUDENT_LESSON" | "STAFF_DAILY";
  status: "PRESENT" | "ABSENT" | "LATE" | "EARLY_DEPARTURE";
  reasonName: string | null;
};

export type ChildFeeBalance = {
  totalCharges: string;
  totalPayments: string;
  outstandingCharges: string;
  unappliedCredit: string;
};

export function hasParentPortalAccess(permissions: readonly string[] | undefined): boolean {
  return Boolean(permissions?.includes(PARENT_PORTAL_PERMISSION));
}

const PARENT_PERMITTED_KEYS = new Set([
  PARENT_PORTAL_PERMISSION,
  "guardians.profile.read",
  "communication.notifications.read",
]);

/** A parent account holds the linked-children permission and no staff permissions. */
export function isParentOnlyAccess(permissions: readonly string[] | undefined): boolean {
  if (!permissions?.length) return false;
  if (!permissions.includes(PARENT_PORTAL_PERMISSION)) return false;
  return permissions.every((permission) => PARENT_PERMITTED_KEYS.has(permission));
}

const childPath = (childId: string) => `/me/children/${encodeURIComponent(childId)}`;

export function useLinkedChildren(enabled: boolean) {
  return useSchoolData<{ data: LinkedChild[] }>("/me/children", {}, { enabled });
}

export function useChildAttendance(
  childId: string,
  query: { limit: number; offset: number; from?: string; to?: string },
) {
  return useSchoolData<ApiPage<ChildAttendanceItem>>(`${childPath(childId)}/attendance`, {
    limit: query.limit,
    offset: query.offset,
    from: query.from,
    to: query.to,
  });
}

export function useChildFeeBalance(childId: string) {
  return useSchoolData<{ data: ChildFeeBalance }>(`${childPath(childId)}/fee-balance`);
}
