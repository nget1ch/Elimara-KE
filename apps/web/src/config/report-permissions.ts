export type ReportType = "students" | "attendance" | "academics" | "finance" | "staff";

/**
 * Permissions needed to view each report on screen.
 *
 * Each JSON report route requires its report permission plus its source-domain permission
 * (docs/api/reports.md). The academic report also needs `academics.configuration.read` on the
 * client, because its required academic year and term are chosen from the configuration lists.
 * The server re-checks every request; these sets only decide what the UI offers.
 */
export const reportViewPermissions: Record<ReportType, readonly string[]> = {
  students: ["reports.students.read", "students.profile.read"],
  attendance: ["reports.attendance.read", "attendance.register.read"],
  academics: ["reports.academics.read", "assessments.read", "academics.configuration.read"],
  finance: ["reports.finance.read", "finance.reports.read"],
  staff: ["reports.staff.read", "staff.profile.read"],
};

/** CSV export additionally requires this permission, on top of the report's view permissions. */
export const reportExportPermission = "reports.exports.generate";

export function canViewReport(report: ReportType, permissions: ReadonlySet<string>): boolean {
  return reportViewPermissions[report].every((permission) => permissions.has(permission));
}

export function canExportReport(report: ReportType, permissions: ReadonlySet<string>): boolean {
  return canViewReport(report, permissions) && permissions.has(reportExportPermission);
}
