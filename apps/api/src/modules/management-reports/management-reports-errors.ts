import { ApiError } from "../../http/errors/api-error.js";
import type { ManagementReportDenial } from "./management-reports-policy.js";

/**
 * Management Reports v1 error definitions (TD6-12). Common codes (`VALIDATION_FAILED`,
 * `INVALID_JSON`, `UNAUTHENTICATED`, `CSRF_VALIDATION_FAILED`, `SCHOOL_NOT_FOUND`,
 * `PAYLOAD_TOO_LARGE`, `INTERNAL_ERROR`) stay with the existing middleware and error handler.
 *
 * Messages are fixed and never name another record, author, or its content, so a hidden record
 * and a missing one produce identical responses.
 */
export const MANAGEMENT_REPORT_ERRORS = {
  FORBIDDEN: {
    status: 403,
    code: "FORBIDDEN",
    message: "You are not authorized to perform this action.",
  },
  NOT_FOUND: {
    status: 404,
    code: "MANAGEMENT_REPORT_NOT_FOUND",
    message: "The management report was not found.",
  },
  INVALID_TRANSITION: {
    status: 409,
    code: "REPORT_INVALID_TRANSITION",
    message: "This action is not available for the report in its current state.",
  },
  REVISION_CONFLICT: {
    status: 409,
    code: "REPORT_REVISION_CONFLICT",
    message: "The draft has changed since it was read. Reload it and try again.",
  },
  STATE_CONFLICT: {
    status: 409,
    code: "REPORT_STATE_CONFLICT",
    message: "The report has changed since it was read. Reload it and try again.",
  },
  PERIOD_ALREADY_SUBMITTED: {
    status: 409,
    code: "REPORT_PERIOD_ALREADY_SUBMITTED",
    message: "A report has already been submitted for this reporting period.",
  },
  SELF_ACKNOWLEDGEMENT: {
    status: 409,
    code: "REPORT_SELF_ACKNOWLEDGEMENT",
    message: "You cannot acknowledge a report you submitted.",
  },
  CALENDAR_UNAVAILABLE: {
    status: 503,
    code: "REPORT_CALENDAR_UNAVAILABLE",
    message:
      "Reporting periods cannot be validated until the school's reporting calendar is configured.",
  },
} as const satisfies Record<
  ManagementReportDenial,
  { status: number; code: string; message: string }
>;

/** Maps a policy denial to the API error the shared error handler renders. */
export function managementReportError(reason: ManagementReportDenial): ApiError {
  const definition = MANAGEMENT_REPORT_ERRORS[reason];
  return new ApiError(definition.status, definition.code, definition.message);
}

/** Throws the mapped error when a rule denies the action. */
export function assertManagementReportAllowed(
  decision: { allowed: true } | { allowed: false; reason: ManagementReportDenial },
): void {
  if (!decision.allowed) throw managementReportError(decision.reason);
}
