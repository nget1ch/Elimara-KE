const DEAN_ALLOWED_MODULE_PERMISSIONS = new Set([
  // Reporting permissions granted to academic leadership/deans
  "reports.academics.read",
  "reports.attendance.read",
  "reports.dashboard.read",
  "reports.exports.generate",
  "reports.students.read",
  // Shared academic/school oversight modules (not standalone portals)
  "assessments.manage",
  "assessments.read",
  "attendance.register.manage",
  "attendance.register.read",
  "communication.notifications.read",
  "results.correct",
  "results.enter",
  "results.finalize",
  "results.moderate",
  "results.publish",
  "results.read",
  "timetable.manage",
  "timetable.publish",
  "timetable.read",
  "students.placement.manage",
  "students.profile.read",
  "staff.assignment.manage",
  "staff.assignment.read",
  "staff.profile.read",
  "school.profile.read",
  "calendar.read",
]);

export function isAcademicDeanOnlyAccess(permissions: readonly string[] | undefined): boolean {
  if (!permissions?.length) return false;
  // Academic Dean should have at least one academic configuration permission.
  const hasAcademicPermission = permissions.some((p) => p.startsWith("academics."));
  if (!hasAcademicPermission) return false;
  // Exclude classroom teaching portal accounts.
  if (permissions.includes("staff.teaching.read")) {
    return false;
  }
  // Read-only academics.configuration.read + results.enter without academics.configuration.manage
  // is a teacher/academic-read combination, not an Academic Dean.
  if (
    !permissions.includes("academics.configuration.manage") &&
    permissions.includes("results.enter")
  ) {
    return false;
  }
  return permissions.every(
    (p) => p.startsWith("academics.") || DEAN_ALLOWED_MODULE_PERMISSIONS.has(p),
  );
}
