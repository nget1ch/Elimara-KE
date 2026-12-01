import { apiRequest } from "@/lib/api/client";

export type TeacherClassDto = {
  id: string;
  name: string;
  academicYearId: string;
  academicYearName: string;
  classCode: string;
  studentCount: number;
  subjects: { id: string; name: string }[];
};

export type TeacherStudentDto = {
  id: string;
  admissionNumber: string;
  givenName: string;
  familyName: string;
  status: string;
  classId: string;
  className: string;
};

export type TeacherTimetableLessonDto = {
  id: string;
  weekday: string;
  startsAt: string;
  endsAt: string;
  className: string;
  subjectName: string;
  streamName?: string | null;
  roomName?: string | null;
};

export type TeacherAttendanceRegisterDto = {
  id: string;
  classId: string;
  className: string;
  date: string;
  status: "OPEN" | "FINALIZED";
};

export type TeacherAssessmentDto = {
  id: string;
  title: string;
  classId: string;
  className: string;
  subjectId: string;
  subjectName: string;
  status: string;
};

/**
 * Fetch the list of classes assigned to the authenticated teacher.
 */
export async function getTeacherClasses(schoolId: string): Promise<TeacherClassDto[]> {
  const response = await apiRequest<{ data: TeacherClassDto[] }>(
    `/schools/${schoolId}/teaching/my-classes`,
    { method: "GET" },
  );
  return response?.data ?? [];
}

/**
 * Fetch all students in classes taught by the authenticated teacher.
 */
export async function getTeacherStudents(schoolId: string): Promise<TeacherStudentDto[]> {
  const response = await apiRequest<{ data: TeacherStudentDto[] }>(
    `/schools/${schoolId}/teaching/my-students`,
    { method: "GET" },
  );
  return response?.data ?? [];
}

/**
 * Fetch timetable lessons scheduled for the authenticated teacher.
 */
export async function getTeacherTimetable(schoolId: string): Promise<TeacherTimetableLessonDto[]> {
  const response = await apiRequest<{ data: TeacherTimetableLessonDto[] }>(
    `/schools/${schoolId}/teaching/my-timetable`,
    { method: "GET" },
  );
  return response?.data ?? [];
}

/**
 * Fetch attendance registers for classes taught by the authenticated teacher.
 */
export async function getTeacherAttendance(schoolId: string): Promise<TeacherAttendanceRegisterDto[]> {
  const response = await apiRequest<{ data: TeacherAttendanceRegisterDto[] }>(
    `/schools/${schoolId}/teaching/my-attendance`,
    { method: "GET" },
  );
  return response?.data ?? [];
}

/**
 * Fetch assessments for classes taught by the authenticated teacher.
 */
export async function getTeacherAssessments(schoolId: string): Promise<TeacherAssessmentDto[]> {
  const response = await apiRequest<{ data: TeacherAssessmentDto[] }>(
    `/schools/${schoolId}/teaching/my-assessments`,
    { method: "GET" },
  );
  return response?.data ?? [];
}

const NON_TEACHER_ADMIN_KEYS = [
  "school.accounts.manage",
  "school.profile.manage",
  "admissions.application.review",
  "admissions.application.admit",
  "finance.fees.manage",
  "finance.fees.read",
  "finance.reports.read",
  "library.catalog.manage",
  "library.catalog.read",
  "staff.employment.manage",
  "staff.assignment.manage",
  "staff.assignment.read",
  "staff.profile.manage",
  "academics.configuration.manage",
  "guardians.profile.manage",
  "students.transfer.read",
  "reports.dashboard.read",
  "reports.students.read",
  "reports.attendance.read",
  "reports.academics.read",
  "reports.staff.read",
  "portal.self.read",
  "portal.children.read",
];

/**
 * Determines whether a user's permissions correspond exclusively to the teacher portal,
 * ensuring they land on /teacher and see only their teaching workspace.
 */
export function isTeacherOnlyAccess(permissions: readonly string[] | undefined): boolean {
  if (!permissions?.includes("staff.teaching.read")) return false;
  return !permissions.some((perm) =>
    NON_TEACHER_ADMIN_KEYS.some((adminKey) => perm === adminKey || perm.startsWith(adminKey)),
  );
}

