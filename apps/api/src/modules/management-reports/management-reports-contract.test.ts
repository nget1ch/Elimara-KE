import { describe, expect, it } from "vitest";
import { ApiError } from "../../http/errors/api-error.js";
import {
  MANAGEMENT_REPORT_AUDIT_EVENTS,
  redactManagementReportAuditMetadata,
} from "./management-reports-audit.js";
import {
  assertManagementReportAllowed,
  MANAGEMENT_REPORT_ERRORS,
  managementReportError,
} from "./management-reports-errors.js";
import type { ManagementReportDenial } from "./management-reports-policy.js";
import {
  acknowledgeBodySchema,
  contentSchemaFor,
  createDraftBodySchema,
  idempotencyKeySchema,
  type ManagementReportView,
  missingSubmissionFields,
  reportListQuerySchema,
  reportParamsSchema,
  reviseDraftBodySchema,
  revisionListQuerySchema,
  submitDraftBodySchema,
  toDraftSummaryDto,
  toReportSummaryDto,
  toSubmittedReportDto,
  WEEKLY_CONTENT_FIELDS,
} from "./management-reports-schemas.js";

const uuid = "00000000-0000-4000-8000-000000000001";

describe("request schemas", () => {
  it("accepts a weekly draft with partial content and a well-formed period key", () => {
    const result = createDraftBodySchema.safeParse({
      reportType: "WEEKLY",
      periodKey: "2026-W46",
      content: { overallProgress: "  Steady.  " },
    });
    expect(result.success && result.data.content).toEqual({ overallProgress: "Steady." });
  });

  it.each([["2026-W00"], ["2026-W54"], ["2026-11"], ["26-W01"]])(
    "rejects weekly period key %s",
    (periodKey) => {
      expect(
        createDraftBodySchema.safeParse({ reportType: "WEEKLY", periodKey, content: {} }).success,
      ).toBe(false);
    },
  );

  it.each([["2026-00"], ["2026-13"], ["2026-W46"]])(
    "rejects monthly period key %s",
    (periodKey) => {
      expect(
        createDraftBodySchema.safeParse({ reportType: "MONTHLY", periodKey, content: {} }).success,
      ).toBe(false);
    },
  );

  it.each([
    "schoolId",
    "branchId",
    "actorUserId",
    "createdBy",
    "submittedBy",
    "acknowledgedBy",
    "createdAt",
    "status",
  ])("rejects the identity or state field %s", (field) => {
    const body = { reportType: "WEEKLY", periodKey: "2026-W46", content: {}, [field]: uuid };
    expect(createDraftBodySchema.safeParse(body).success).toBe(false);
    expect(submitDraftBodySchema.safeParse({ expectedRevision: 1, [field]: uuid }).success).toBe(
      false,
    );
    expect(
      acknowledgeBodySchema.safeParse({ expectedStateVersion: 1, [field]: uuid }).success,
    ).toBe(false);
  });

  it("rejects content fields from the other report type, including weekly staffingOverview", () => {
    const body = {
      reportType: "WEEKLY",
      periodKey: "2026-W46",
      content: { staffingOverview: "x" },
    };
    expect(createDraftBodySchema.safeParse(body).success).toBe(false);
    expect(contentSchemaFor("MONTHLY").safeParse({ staffingOverview: "x" }).success).toBe(true);
  });

  it("enforces the length bound after trimming and rejects control characters", () => {
    const schema = contentSchemaFor("WEEKLY");
    expect(schema.safeParse({ overallProgress: "a".repeat(4000) }).success).toBe(true);
    expect(schema.safeParse({ overallProgress: ` ${"a".repeat(4000)} ` }).success).toBe(true);
    expect(schema.safeParse({ overallProgress: "a".repeat(4001) }).success).toBe(false);
    expect(schema.safeParse({ overallProgress: "line\nline\ttab\r\nend" }).success).toBe(true);
    expect(schema.safeParse({ overallProgress: "bell\u0007" }).success).toBe(false);
    expect(schema.safeParse({ overallProgress: "nul\u0000x" }).success).toBe(false);
    expect(schema.safeParse({ overallProgress: "bare\rreturn" }).success).toBe(false);
    expect(schema.safeParse({ overallProgress: 5 }).success).toBe(false);
  });

  it("lists every empty or missing field before submission", () => {
    expect(
      missingSubmissionFields("WEEKLY", { overallProgress: "Done", actionsTaken: "   " }),
    ).toEqual(WEEKLY_CONTENT_FIELDS.filter((field) => field !== "overallProgress"));
    const complete = Object.fromEntries(WEEKLY_CONTENT_FIELDS.map((field) => [field, "x"]));
    expect(missingSubmissionFields("WEEKLY", complete)).toEqual([]);
  });

  it("requires positive integer concurrency tokens", () => {
    expect(reviseDraftBodySchema.safeParse({ expectedRevision: 1, content: {} }).success).toBe(
      true,
    );
    for (const value of [0, -1, 1.5, "1"]) {
      expect(submitDraftBodySchema.safeParse({ expectedRevision: value }).success).toBe(false);
      expect(acknowledgeBodySchema.safeParse({ expectedStateVersion: value }).success).toBe(false);
    }
    expect(submitDraftBodySchema.safeParse({}).success).toBe(false);
  });

  it("parses list queries with defaults and bounds, rejecting unknown filters", () => {
    expect(reportListQuerySchema.parse({})).toEqual({ limit: 25, offset: 0 });
    expect(
      reportListQuerySchema.parse({ limit: "100", offset: "50", reportType: "MONTHLY" }),
    ).toEqual({
      limit: 100,
      offset: 50,
      reportType: "MONTHLY",
    });
    for (const query of [
      { limit: "0" },
      { limit: "101" },
      { offset: "-1" },
      { periodKey: "2026-11" },
      { status: "DRAFT" },
    ]) {
      expect(reportListQuerySchema.safeParse(query).success).toBe(false);
    }
    expect(revisionListQuerySchema.safeParse({ reportType: "WEEKLY" }).success).toBe(false);
  });

  it("validates path parameters as UUIDs", () => {
    expect(reportParamsSchema.safeParse({ schoolId: uuid, reportId: uuid }).success).toBe(true);
    expect(reportParamsSchema.safeParse({ schoolId: uuid, reportId: "drafts" }).success).toBe(
      false,
    );
  });

  it("accepts 1–128 printable idempotency keys only", () => {
    expect(idempotencyKeySchema.safeParse("a".repeat(128)).success).toBe(true);
    for (const key of ["", "a".repeat(129), "has space", "tab\t", "é"]) {
      expect(idempotencyKeySchema.safeParse(key).success).toBe(false);
    }
  });
});

describe("response DTOs", () => {
  const view: ManagementReportView = {
    id: uuid,
    reportType: "WEEKLY",
    periodKey: "2026-W46",
    status: "SUBMITTED",
    revision: 3,
    stateVersion: 4,
    createdByUserId: "head",
    createdAt: new Date("2026-11-10T08:00:00.000Z"),
    updatedAt: new Date("2026-11-14T08:00:00.000Z"),
    submittedRevision: 3,
    submittedByUserId: "head",
    submittedAt: new Date("2026-11-14T08:00:00.000Z"),
    acknowledgedByUserId: null,
    acknowledgedAt: null,
  };

  it("summaries carry no content", () => {
    expect(toDraftSummaryDto(view)).not.toHaveProperty("content");
    expect(toReportSummaryDto(view)).not.toHaveProperty("content");
    expect(toReportSummaryDto(view).acknowledgement).toBeNull();
  });

  it("submitted detail carries only the frozen content and user references", () => {
    const dto = toSubmittedReportDto(view, { overallProgress: "Frozen" });
    expect(dto.content).toEqual({ overallProgress: "Frozen" });
    expect(dto.submittedBy).toEqual({ userId: "head" });
    expect(dto).not.toHaveProperty("schoolId");
  });
});

describe("error mapping", () => {
  const reasons = Object.keys(MANAGEMENT_REPORT_ERRORS) as ManagementReportDenial[];

  it.each(reasons)("maps %s to a fixed ApiError", (reason) => {
    const error = managementReportError(reason);
    expect(error).toBeInstanceOf(ApiError);
    expect(error.statusCode).toBe(MANAGEMENT_REPORT_ERRORS[reason].status);
    expect(error.code).toBe(MANAGEMENT_REPORT_ERRORS[reason].code);
  });

  it("uses the approved codes for the conflict cases", () => {
    expect(managementReportError("SELF_ACKNOWLEDGEMENT").code).toBe("REPORT_SELF_ACKNOWLEDGEMENT");
    expect(managementReportError("PERIOD_ALREADY_SUBMITTED").code).toBe(
      "REPORT_PERIOD_ALREADY_SUBMITTED",
    );
    expect(managementReportError("INVALID_TRANSITION").code).toBe("REPORT_INVALID_TRANSITION");
    expect(managementReportError("CALENDAR_UNAVAILABLE").statusCode).toBe(503);
  });

  it("a hidden record and a missing record produce identical errors", () => {
    const hidden = managementReportError("NOT_FOUND");
    const missing = managementReportError("NOT_FOUND");
    expect([hidden.statusCode, hidden.code, hidden.message]).toEqual([
      missing.statusCode,
      missing.code,
      missing.message,
    ]);
    expect(hidden.message).not.toMatch(/draft|author|owner|headteacher/i);
  });

  it("throws only on denial", () => {
    expect(() => assertManagementReportAllowed({ allowed: true })).not.toThrow();
    expect(() => assertManagementReportAllowed({ allowed: false, reason: "FORBIDDEN" })).toThrow(
      ApiError,
    );
  });
});

describe("audit events and redaction", () => {
  it("defines the ten approved events", () => {
    expect(Object.values(MANAGEMENT_REPORT_AUDIT_EVENTS)).toHaveLength(10);
    expect(MANAGEMENT_REPORT_AUDIT_EVENTS.draftSuperseded).toBe(
      "MANAGEMENT_REPORT_DRAFT_SUPERSEDED",
    );
  });

  it("keeps allow-listed metadata and drops content and everything else", () => {
    const metadata = redactManagementReportAuditMetadata({
      reportId: uuid,
      reportType: "WEEKLY",
      revision: 2,
      frozenRevision: 2,
      fromStatus: "DRAFT",
      toStatus: "SUBMITTED",
      returnedRevisions: [1, 2],
      content: { overallProgress: "Secret narrative" },
      overallProgress: "Secret narrative",
      periodKey: "2026-W46",
      filters: { reportType: "WEEKLY" },
    });
    expect(metadata).toEqual({
      reportId: uuid,
      reportType: "WEEKLY",
      revision: 2,
      frozenRevision: 2,
      fromStatus: "DRAFT",
      toStatus: "SUBMITTED",
      returnedRevisions: [1, 2],
    });
    expect(JSON.stringify(metadata)).not.toContain("Secret");
  });

  it("drops allow-listed keys whose values have the wrong type", () => {
    expect(
      redactManagementReportAuditMetadata({
        reportId: { text: "Secret" },
        reportType: "Secret",
        revision: "2",
        fromStatus: "Secret",
        returnedRevisions: [1, "Secret"],
      }),
    ).toEqual({});
  });
});
