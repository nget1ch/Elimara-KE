import type { RoleDashboardModule } from "@/components/dashboard/role-dashboard-layout";

/**
 * Secondary school information linked from the School Owner/Director portal.
 *
 * This is presentation configuration only. It does not identify a user as the Owner/Director,
 * grant access, or select a dashboard: the server returns permissions, not a school role (see
 * docs/architecture/school-leadership-roles-proposal.md). Each module link is shown only when the
 * existing permission-filtered school navigation already exposes it, and every page continues to
 * enforce its own server authorization.
 *
 * The finance and staff transaction/workspace routes are intentionally not exposed here.
 */
export const ownerDirectorDashboardModules: readonly RoleDashboardModule[] = [
  { href: "/settings", name: "School profile and contacts" },
];

export const ownerDirectorUnavailableCapabilities: readonly string[] = [
  "Enrollment totals, enrollment trends, and retention summaries: no Owner-authorized aggregate endpoint is available.",
  "Owner decision recording: no supported, server-owned decision workflow exists.",
  "Serious financial, safeguarding, disciplinary, staffing, academic-decline, or institutional-risk alerts: no Owner matters feed exists.",
  "Academic marks/grade outcomes, department comparisons, and previous-period performance comparisons: the existing academic report exposes assessment-completeness counts only.",
  "Expenditure summaries, budgets, campus directories, institutional documents, and a named leadership directory are not exposed by the current API.",
];
