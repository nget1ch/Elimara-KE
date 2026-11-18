import { z } from "zod";
import type { ManagementReportStatus, ManagementReportType } from "./management-reports-policy.js";

/**
 * Management Reports v1 request schemas and response DTO mapping (TD6-5, TD6-8, TD6-12, TD6-14,
 * TD6-15). Every object is strict, so identity and scope fields such as `schoolId`, `branchId`,
 * `actorUserId`, `createdBy`, `submittedBy`, `acknowledgedBy`, timestamps and status are rejected
 * rather than ignored. The actor always comes from the authenticated session.
 *
 * Period keys are checked for shape only. No calendar, boundary, current-period or timezone
 * validation runs: that stays blocked until an approved school-local calendar source exists.
 */

export const schoolParamsSchema = z.object({ schoolId: z.uuid() }).strict();
export const reportParamsSchema = schoolParamsSchema.extend({ reportId: z.uuid() }).strict();

export const reportTypeSchema = z.enum(["WEEKLY", "MONTHLY"]);

/** Shape only: `YYYY-Www` (weeks 01–53) for weekly reports, `YYYY-MM` for monthly reports. */
const weeklyPeriodKey = z.string().regex(/^\d{4}-W(0[1-9]|[1-4]\d|5[0-3])$/);
const monthlyPeriodKey = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

/** Interim content bounds (TD6-14); the privacy/governance approver may tighten them. */
export const MANAGEMENT_REPORT_FIELD_MAX_LENGTH = 4000;

export const WEEKLY_CONTENT_FIELDS = [
  "overallProgress",
  "academicDevelopments",
  "operationalDevelopments",
  "mattersForOwner",
  "actionsTaken",
  "supportRequested",
] as const;

export const MONTHLY_CONTENT_FIELDS = [
  "academicSummary",
  "staffingOverview",
  "majorAchievements",
  "significantChallenges",
  "correctiveActions",
  "outstandingRisks",
  "nextMonthPriorities",
  "mattersForOwner",
  "supportRequested",
] as const;

// Control characters other than tab (\u0009) and line feed (\u000a) are rejected; a carriage
// return is accepted only as part of a CRLF line break.
// biome-ignore lint/suspicious/noControlCharactersInRegex: the pattern exists to reject them.
const disallowedControlCharacters = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]|\r(?!\n)/;

const narrativeField = z
  .string()
  .trim()
  .max(MANAGEMENT_REPORT_FIELD_MAX_LENGTH)
  .refine((value) => !disallowedControlCharacters.test(value), {
    message: "Use plain text without control characters.",
  });

function contentSchema<const Field extends string>(fields: readonly Field[]) {
  const shape = Object.fromEntries(fields.map((field) => [field, narrativeField.optional()]));
  return z.object(shape as Record<Field, z.ZodOptional<typeof narrativeField>>).strict();
}

export const weeklyContentSchema = contentSchema(WEEKLY_CONTENT_FIELDS);
export const monthlyContentSchema = contentSchema(MONTHLY_CONTENT_FIELDS);

export type WeeklyContent = z.infer<typeof weeklyContentSchema>;
export type MonthlyContent = z.infer<typeof monthlyContentSchema>;
export type ManagementReportContent = WeeklyContent | MonthlyContent;

/** Drafts may be partial: every field is optional and may be empty. */
export function contentSchemaFor(reportType: ManagementReportType) {
  return reportType === "WEEKLY" ? weeklyContentSchema : monthlyContentSchema;
}

/** Fields that must be non-empty before submission (interim bound, TD6-14). */
export function missingSubmissionFields(
  reportType: ManagementReportType,
  content: ManagementReportContent,
): string[] {
  const fields: readonly string[] =
    reportType === "WEEKLY" ? WEEKLY_CONTENT_FIELDS : MONTHLY_CONTENT_FIELDS;
  const values = content as Record<string, string | undefined>;
  return fields.filter((field) => !values[field]?.trim());
}

export const createDraftBodySchema = z.discriminatedUnion("reportType", [
  z
    .object({
      reportType: z.literal("WEEKLY"),
      periodKey: weeklyPeriodKey,
      content: weeklyContentSchema,
    })
    .strict(),
  z
    .object({
      reportType: z.literal("MONTHLY"),
      periodKey: monthlyPeriodKey,
      content: monthlyContentSchema,
    })
    .strict(),
]);

const positiveRevision = z.number().int().positive();

/**
 * Revisions carry a complete new snapshot. The content is validated against the stored report
 * type with `contentSchemaFor`, because the type cannot change after creation.
 */
export const reviseDraftBodySchema = z
  .object({ expectedRevision: positiveRevision, content: z.record(z.string(), z.unknown()) })
  .strict();

export const submitDraftBodySchema = z.object({ expectedRevision: positiveRevision }).strict();

export const acknowledgeBodySchema = z.object({ expectedStateVersion: positiveRevision }).strict();

/** Offset pagination with totals (TD6-1, TD6-15). */
const pagination = {
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
};

export const reportListQuerySchema = z
  .object({ ...pagination, reportType: reportTypeSchema.optional() })
  .strict();

export const revisionListQuerySchema = z.object(pagination).strict();

/** `Idempotency-Key`: 1–128 printable ASCII characters, the Finance convention (TD6-5). */
export const idempotencyKeySchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[\x21-\x7e]+$/);

/** The stored report a DTO is built from. */
export type ManagementReportView = {
  id: string;
  reportType: ManagementReportType;
  periodKey: string;
  status: ManagementReportStatus;
  revision: number;
  stateVersion: number;
  createdByUserId: string;
  createdAt: Date;
  updatedAt: Date;
  submittedRevision: number | null;
  submittedByUserId: string | null;
  submittedAt: Date | null;
  acknowledgedByUserId: string | null;
  acknowledgedAt: Date | null;
};

export type ManagementReportRevisionView = {
  revision: number;
  createdByUserId: string;
  createdAt: Date;
  content: ManagementReportContent;
};

const userRef = (userId: string) => ({ userId });

function acknowledgement(view: ManagementReportView) {
  return view.acknowledgedByUserId && view.acknowledgedAt
    ? {
        acknowledgedBy: userRef(view.acknowledgedByUserId),
        acknowledgedAt: view.acknowledgedAt.toISOString(),
      }
    : null;
}

/** Draft list item: no content. */
export function toDraftSummaryDto(view: ManagementReportView) {
  return {
    id: view.id,
    reportType: view.reportType,
    periodKey: view.periodKey,
    status: view.status,
    revision: view.revision,
    createdAt: view.createdAt.toISOString(),
    updatedAt: view.updatedAt.toISOString(),
  };
}

/** Draft detail: the author's current revision content. */
export function toDraftDetailDto(view: ManagementReportView, content: ManagementReportContent) {
  return {
    ...toDraftSummaryDto(view),
    stateVersion: view.stateVersion,
    createdBy: userRef(view.createdByUserId),
    submittedRevision: null,
    submittedBy: null,
    submittedAt: null,
    content,
  };
}

/** Submitted-report list item: no content. */
export function toReportSummaryDto(view: ManagementReportView) {
  return {
    id: view.id,
    reportType: view.reportType,
    periodKey: view.periodKey,
    status: view.status,
    revision: view.revision,
    submittedRevision: view.submittedRevision,
    submittedBy: view.submittedByUserId ? userRef(view.submittedByUserId) : null,
    submittedAt: view.submittedAt?.toISOString() ?? null,
    updatedAt: view.updatedAt.toISOString(),
    acknowledgement: acknowledgement(view),
  };
}

/** Submitted report detail: only the frozen submitted revision's content. */
export function toSubmittedReportDto(
  view: ManagementReportView,
  frozenContent: ManagementReportContent,
) {
  return {
    ...toReportSummaryDto(view),
    stateVersion: view.stateVersion,
    createdBy: userRef(view.createdByUserId),
    createdAt: view.createdAt.toISOString(),
    content: frozenContent,
  };
}

export function toRevisionDto(revision: ManagementReportRevisionView) {
  return {
    revision: revision.revision,
    createdBy: userRef(revision.createdByUserId),
    createdAt: revision.createdAt.toISOString(),
    content: revision.content,
  };
}

/** Collection envelope with offset pagination and a visibility-filtered total. */
export function toPageMeta(query: { limit: number; offset: number }, total: number) {
  return { limit: query.limit, offset: query.offset, total };
}
