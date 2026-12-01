import { type ApiPage, useSchoolData } from "@/lib/api/school-data";

/**
 * Student self-service reads (TD-3 backend contract, docs/api/accounts-and-portal.md).
 *
 * Every path is under `/schools/{schoolId}/me/student` and never carries a student ID: the server
 * derives the student from the signed-in session. The school ID only selects the membership, and
 * the server re-checks it on every request.
 */
export const STUDENT_PORTAL_PERMISSION = "portal.self.read";

export type StudentSelfSummary = {
  id: string;
  admissionNumber: string;
  givenName: string;
  middleName: string | null;
  familyName: string;
  status: string;
};

export type StudentAttendanceItem = {
  date: string;
  type: "STUDENT_DAILY" | "STUDENT_LESSON" | "STAFF_DAILY";
  status: "PRESENT" | "ABSENT" | "LATE" | "EARLY_DEPARTURE";
  reasonName: string | null;
};

export type StudentAttendanceQuery = {
  limit: number;
  offset: number;
  from?: string;
  to?: string;
};

export function hasStudentPortalAccess(permissions: readonly string[] | undefined): boolean {
  return Boolean(permissions?.includes(STUDENT_PORTAL_PERMISSION));
}

/** A student account holds only the self-service permission. */
export function isStudentOnlyAccess(permissions: readonly string[] | undefined): boolean {
  return (
    Boolean(permissions?.length) &&
    (permissions ?? []).every((permission) => permission === STUDENT_PORTAL_PERMISSION)
  );
}

export function useStudentSelf(enabled: boolean) {
  return useSchoolData<{ data: StudentSelfSummary }>("/me/student", {}, { enabled });
}

export function useStudentAttendance(query: StudentAttendanceQuery, enabled: boolean) {
  return useSchoolData<ApiPage<StudentAttendanceItem>>(
    "/me/student/attendance",
    { limit: query.limit, offset: query.offset, from: query.from, to: query.to },
    { enabled },
  );
}
