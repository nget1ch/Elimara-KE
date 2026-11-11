import type { RoleDashboardModule } from "@/components/dashboard/role-dashboard-layout";

/**
 * School Owner/Director dashboard content.
 *
 * This is presentation configuration only. It does not identify a user as the Owner/Director,
 * grant access, or select a dashboard: the server returns permissions, not a school role (see
 * docs/architecture/school-leadership-roles-proposal.md). Each module link is shown only when the
 * existing permission-filtered school navigation already exposes it, and every page continues to
 * enforce its own server authorization.
 *
 * Modules follow the blueprint responsibilities recorded for the role (finance, staff, reports
 * and settings), not every module a permission set might open.
 */
export const ownerDirectorDashboardModules: readonly RoleDashboardModule[] = [
  { href: "/finance", name: "Finance" },
  { href: "/staff", name: "Staff" },
  { href: "/reports", name: "Reports" },
  { href: "/settings", name: "School settings" },
];

export const ownerDirectorUnavailableCapabilities: readonly string[] = [
  "Approvals: no Elimara operation has a separate approval step. Finance, results, timetable, and admissions actions are performed directly by users who hold the matching permission, so nothing on this dashboard is presented as an approval.",
  "Academic performance outcomes: the current composite report exposes assessment completeness counts, not school-wide marks, grades, or performance averages.",
  "Staff invitations and school role administration: no API exists to invite staff or assign school roles.",
];
