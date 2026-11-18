import type { ManagementReportStatus, ManagementReportType } from "./management-reports-policy.js";

/** Management Reports v1 audit event names (TD6-13). */
export const MANAGEMENT_REPORT_AUDIT_EVENTS = {
  draftCreated: "MANAGEMENT_REPORT_DRAFT_CREATED",
  draftRevisionCreated: "MANAGEMENT_REPORT_DRAFT_REVISION_CREATED",
  draftSuperseded: "MANAGEMENT_REPORT_DRAFT_SUPERSEDED",
  submitted: "MANAGEMENT_REPORT_SUBMITTED",
  acknowledged: "MANAGEMENT_REPORT_ACKNOWLEDGED",
  draftListViewed: "MANAGEMENT_REPORT_DRAFT_LIST_VIEWED",
  draftViewed: "MANAGEMENT_REPORT_DRAFT_VIEWED",
  listViewed: "MANAGEMENT_REPORT_LIST_VIEWED",
  viewed: "MANAGEMENT_REPORT_VIEWED",
  revisionsViewed: "MANAGEMENT_REPORT_REVISIONS_VIEWED",
} as const;

export type ManagementReportAuditEvent =
  (typeof MANAGEMENT_REPORT_AUDIT_EVENTS)[keyof typeof MANAGEMENT_REPORT_AUDIT_EVENTS];

/**
 * The only metadata an event may carry: identifiers, report type, revision numbers and status
 * transitions. Report content, revision text, period keys, filters and narrative text are never
 * allowed. Actor, school, request ID and timestamp are recorded by the existing audit fields.
 */
export type ManagementReportAuditMetadata = {
  reportId?: string;
  reportType?: ManagementReportType;
  revision?: number;
  frozenRevision?: number;
  fromStatus?: ManagementReportStatus;
  toStatus?: ManagementReportStatus;
  returnedRevisions?: number[];
};

const reportTypes: readonly string[] = ["WEEKLY", "MONTHLY"];
const statuses: readonly string[] = ["DRAFT", "SUPERSEDED", "SUBMITTED", "ACKNOWLEDGED"];

function positiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

/**
 * Builds audit metadata from an allow-list. Any other key, and any value of the wrong type, is
 * dropped rather than recorded, so content can never reach an audit event by accident.
 */
export function redactManagementReportAuditMetadata(input: Record<string, unknown>) {
  const metadata: ManagementReportAuditMetadata = {};
  if (typeof input["reportId"] === "string") metadata.reportId = input["reportId"];
  const reportType = input["reportType"];
  if (typeof reportType === "string" && reportTypes.includes(reportType)) {
    metadata.reportType = reportType as ManagementReportType;
  }
  if (positiveInteger(input["revision"])) metadata.revision = input["revision"];
  if (positiveInteger(input["frozenRevision"])) metadata.frozenRevision = input["frozenRevision"];
  for (const key of ["fromStatus", "toStatus"] as const) {
    const value = input[key];
    if (typeof value === "string" && statuses.includes(value)) {
      metadata[key] = value as ManagementReportStatus;
    }
  }
  const returned = input["returnedRevisions"];
  if (Array.isArray(returned) && returned.every(positiveInteger)) {
    metadata.returnedRevisions = [...returned];
  }
  return metadata;
}
