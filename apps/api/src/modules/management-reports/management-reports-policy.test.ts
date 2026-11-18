import { mapSchoolAccessContext } from "@elimara/database";
import { describe, expect, it } from "vitest";
import {
  canListOwnDrafts,
  canListSubmittedReports,
  canViewReport,
  decideAcknowledgement,
  decideDraftCreation,
  decideDraftRevision,
  decideSubmission,
  isAllowedTransition,
  MANAGEMENT_REPORT_PERMISSIONS,
  type ManagementReportActor,
  type ManagementReportRecord,
  type ManagementReportStatus,
  planSubmission,
  revisionVisibility,
} from "./management-reports-policy.js";

const { read, draftWrite, submit, acknowledge } = MANAGEMENT_REPORT_PERMISSIONS;

const schoolA = "00000000-0000-4000-8000-00000000000a";
const schoolB = "00000000-0000-4000-8000-00000000000b";

// Test-only grant bundles. They model the approved split (Owner reads and acknowledges;
// Headteacher authors and submits). No real role holds these permissions.
const ownerGrants = [read, acknowledge];
const headteacherGrants = [read, draftWrite, submit];

function actor(userId: string, permissions: string[], schoolId = schoolA): ManagementReportActor {
  return { userId, access: { id: schoolId, name: "School", permissions } };
}

const owner = actor("owner", ownerGrants);
const headteacher = actor("head", headteacherGrants);
const otherHeadteacher = actor("head-2", headteacherGrants);
const dualRole = actor("dual", [...ownerGrants, ...headteacherGrants]);
const noGrants = actor("staff", []);
const schoolBOwner = actor("owner-b", ownerGrants, schoolB);
const schoolBHeadteacher = actor("head", headteacherGrants, schoolB);

function report(overrides: Partial<ManagementReportRecord> = {}): ManagementReportRecord {
  return {
    id: "report-1",
    schoolId: schoolA,
    reportType: "WEEKLY",
    periodKey: "2026-W46",
    status: "DRAFT",
    createdByUserId: "head",
    submittedByUserId: null,
    revision: 2,
    stateVersion: 3,
    ...overrides,
  };
}

const draft = report();
const superseded = report({ id: "report-s", status: "SUPERSEDED" });
const submitted = report({ id: "report-2", status: "SUBMITTED", submittedByUserId: "head" });
const acknowledged = report({ id: "report-3", status: "ACKNOWLEDGED", submittedByUserId: "head" });

describe("visibility", () => {
  it.each([
    ["Owner-only", owner, false, true],
    ["Headteacher author", headteacher, true, true],
    ["another Headteacher", otherHeadteacher, false, true],
    ["no grants", noGrants, false, false],
    ["Owner of another school", schoolBOwner, false, false],
  ])("%s: drafts=%s, submitted=%s", (_label, who, seesDraft, seesSubmitted) => {
    expect(canViewReport(who, draft)).toBe(seesDraft);
    expect(canViewReport(who, superseded)).toBe(seesDraft);
    expect(canViewReport(who, submitted)).toBe(seesSubmitted);
    expect(canViewReport(who, acknowledged)).toBe(seesSubmitted);
  });

  it("a dual-role actor sees only drafts they authored, never another author's drafts", () => {
    expect(canViewReport(dualRole, report({ createdByUserId: "dual" }))).toBe(true);
    expect(canViewReport(dualRole, draft)).toBe(false);
    expect(canViewReport(dualRole, superseded)).toBe(false);
    expect(canViewReport(dualRole, submitted)).toBe(true);
  });

  it("an author who lost draft.write can no longer see their own drafts", () => {
    const formerAuthor = actor("head", [read]);
    expect(canViewReport(formerAuthor, draft)).toBe(false);
    expect(canViewReport(formerAuthor, superseded)).toBe(false);
    expect(canViewReport(formerAuthor, submitted)).toBe(true);
  });

  it("the same user id in another school sees nothing in school A", () => {
    for (const record of [draft, superseded, submitted, acknowledged]) {
      expect(canViewReport(schoolBHeadteacher, record)).toBe(false);
    }
    expect(canListOwnDrafts(schoolBHeadteacher, schoolA)).toBe(false);
    expect(canListSubmittedReports(schoolBOwner, schoolA)).toBe(false);
  });

  it("revision visibility: the author sees all, other readers only the frozen submission", () => {
    expect(revisionVisibility(headteacher, draft)).toBe("ALL");
    expect(revisionVisibility(headteacher, superseded)).toBe("ALL");
    expect(revisionVisibility(headteacher, submitted)).toBe("ALL");
    expect(revisionVisibility(owner, submitted)).toBe("SUBMITTED_ONLY");
    expect(revisionVisibility(otherHeadteacher, submitted)).toBe("SUBMITTED_ONLY");
    expect(revisionVisibility(owner, draft)).toBe("NONE");
    expect(revisionVisibility(schoolBOwner, submitted)).toBe("NONE");
  });

  it("list access follows explicit grants", () => {
    expect(canListOwnDrafts(headteacher, schoolA)).toBe(true);
    expect(canListOwnDrafts(owner, schoolA)).toBe(false);
    expect(canListSubmittedReports(owner, schoolA)).toBe(true);
    expect(canListSubmittedReports(noGrants, schoolA)).toBe(false);
  });
});

describe("branch-only grants", () => {
  const roleGrant = (branchId: string | null, permissions: string[], active = true) => ({
    branchId,
    role: {
      key: "principal_headteacher",
      active,
      permissions: permissions.map((permissionKey) => ({ permissionKey })),
    },
  });
  const all = [read, draftWrite, submit, acknowledge];

  it("grants limited to a branch confer no school-wide report permission", () => {
    const { access } = mapSchoolAccessContext({
      school: { id: schoolA, name: "School A" },
      roleGrants: [roleGrant("branch-1", all), roleGrant(null, all, false)],
    });
    const branchActor: ManagementReportActor = { userId: "head", access };

    expect(access.permissions).toEqual([]);
    expect(canViewReport(branchActor, draft)).toBe(false);
    expect(canViewReport(branchActor, submitted)).toBe(false);
    expect(canListOwnDrafts(branchActor, schoolA)).toBe(false);
    expect(decideDraftCreation(branchActor, schoolA, true)).toEqual({
      allowed: false,
      reason: "FORBIDDEN",
    });
    expect(
      decideSubmission(branchActor, draft, 2, {
        periodAlreadySubmitted: false,
        calendarAvailable: true,
      }),
    ).toEqual({ allowed: false, reason: "FORBIDDEN" });
    expect(decideAcknowledgement(branchActor, submitted, 3)).toEqual({
      allowed: false,
      reason: "FORBIDDEN",
    });
  });

  it("the same grants held school-wide do confer them", () => {
    const { access } = mapSchoolAccessContext({
      school: { id: schoolA, name: "School A" },
      roleGrants: [roleGrant(null, headteacherGrants)],
    });
    expect(canViewReport({ userId: "head", access }, draft)).toBe(true);
  });
});

describe("draft creation", () => {
  it("requires draft.write", () => {
    expect(decideDraftCreation(owner, schoolA, true)).toEqual({
      allowed: false,
      reason: "FORBIDDEN",
    });
    expect(decideDraftCreation(schoolBHeadteacher, schoolA, true)).toEqual({
      allowed: false,
      reason: "FORBIDDEN",
    });
  });

  it("fails closed while no reporting calendar is available", () => {
    expect(decideDraftCreation(headteacher, schoolA, false)).toEqual({
      allowed: false,
      reason: "CALENDAR_UNAVAILABLE",
    });
    expect(decideDraftCreation(headteacher, schoolA, true)).toEqual({ allowed: true });
  });
});

describe("draft revision", () => {
  it("allows the author at the expected revision", () => {
    expect(decideDraftRevision(headteacher, draft, 2)).toEqual({ allowed: true });
  });

  it.each([
    ["without draft.write", owner, draft, "FORBIDDEN"],
    ["from another school", schoolBHeadteacher, draft, "FORBIDDEN"],
    ["by a non-author", otherHeadteacher, draft, "NOT_FOUND"],
    ["of a submitted report", headteacher, submitted, "NOT_FOUND"],
    ["of a superseded draft", headteacher, superseded, "INVALID_TRANSITION"],
    ["of another author's superseded draft", otherHeadteacher, superseded, "NOT_FOUND"],
  ] as const)("denies revision %s", (_label, who, record, reason) => {
    expect(decideDraftRevision(who, record, 2)).toEqual({ allowed: false, reason });
  });

  it("rejects a stale expected revision", () => {
    expect(decideDraftRevision(headteacher, draft, 1)).toEqual({
      allowed: false,
      reason: "REVISION_CONFLICT",
    });
  });
});

describe("submission", () => {
  const open = { periodAlreadySubmitted: false, calendarAvailable: true };

  it("allows the author holding submit and draft.write", () => {
    expect(decideSubmission(headteacher, draft, 2, open)).toEqual({ allowed: true });
  });

  it.each([
    ["by an Owner without submit", owner, draft, "FORBIDDEN"],
    ["without draft.write", actor("head", [read, submit]), draft, "FORBIDDEN"],
    ["from another school", schoolBHeadteacher, draft, "FORBIDDEN"],
    ["by a non-author", otherHeadteacher, draft, "NOT_FOUND"],
    ["of a submitted report", headteacher, submitted, "NOT_FOUND"],
    ["of a superseded draft", headteacher, superseded, "PERIOD_ALREADY_SUBMITTED"],
  ] as const)("denies submission %s", (_label, who, record, reason) => {
    expect(decideSubmission(who, record, 2, open)).toEqual({ allowed: false, reason });
  });

  it("denies when the period is already submitted, before the revision check", () => {
    expect(
      decideSubmission(headteacher, draft, 1, { ...open, periodAlreadySubmitted: true }),
    ).toEqual({
      allowed: false,
      reason: "PERIOD_ALREADY_SUBMITTED",
    });
  });

  it("rejects a stale expected revision", () => {
    expect(decideSubmission(headteacher, draft, 1, open)).toEqual({
      allowed: false,
      reason: "REVISION_CONFLICT",
    });
  });

  it("fails closed while no reporting calendar is available", () => {
    expect(decideSubmission(headteacher, draft, 2, { ...open, calendarAvailable: false })).toEqual({
      allowed: false,
      reason: "CALENDAR_UNAVAILABLE",
    });
  });
});

describe("acknowledgement", () => {
  it("allows a reader with acknowledge who did not submit", () => {
    expect(decideAcknowledgement(owner, submitted, 3)).toEqual({ allowed: true });
  });

  it.each([
    ["without acknowledge", otherHeadteacher, submitted, "FORBIDDEN"],
    ["without read", actor("owner", [acknowledge]), submitted, "FORBIDDEN"],
    ["from another school", schoolBOwner, submitted, "FORBIDDEN"],
    ["of a draft", owner, draft, "NOT_FOUND"],
    ["of a superseded draft", owner, superseded, "NOT_FOUND"],
    ["a second time", owner, acknowledged, "INVALID_TRANSITION"],
    ["with no recorded submitter", owner, report({ status: "SUBMITTED" }), "INVALID_TRANSITION"],
  ] as const)("denies acknowledgement %s", (_label, who, record, reason) => {
    expect(decideAcknowledgement(who, record, 3)).toEqual({ allowed: false, reason });
  });

  it("prevents self-acknowledgement, even for a dual-role actor holding both grants", () => {
    const ownSubmission = report({
      status: "SUBMITTED",
      createdByUserId: "dual",
      submittedByUserId: "dual",
    });
    expect(decideAcknowledgement(dualRole, ownSubmission, 3)).toEqual({
      allowed: false,
      reason: "SELF_ACKNOWLEDGEMENT",
    });
    expect(decideAcknowledgement(dualRole, submitted, 3)).toEqual({ allowed: true });
  });

  it("rejects a stale expected state version", () => {
    expect(decideAcknowledgement(owner, submitted, 2)).toEqual({
      allowed: false,
      reason: "STATE_CONFLICT",
    });
  });
});

describe("state transitions", () => {
  const statuses: ManagementReportStatus[] = ["DRAFT", "SUPERSEDED", "SUBMITTED", "ACKNOWLEDGED"];
  const allowed = new Set([
    "DRAFT>DRAFT",
    "DRAFT>SUBMITTED",
    "DRAFT>SUPERSEDED",
    "SUBMITTED>ACKNOWLEDGED",
  ]);

  for (const from of statuses) {
    for (const to of statuses) {
      it(`${from} -> ${to} is ${allowed.has(`${from}>${to}`) ? "allowed" : "denied"}`, () => {
        expect(isAllowedTransition(from, to)).toBe(allowed.has(`${from}>${to}`));
      });
    }
  }
});

describe("simultaneous submission for one period", () => {
  type Reports = ManagementReportRecord[];

  /** Applies a plan the way a single transaction would. */
  function apply(
    reports: Reports,
    plan: ReturnType<typeof planSubmission>,
    submitter: string,
  ): Reports {
    if (!plan.allowed) return reports;
    return reports.map((record) => {
      if (record.id === plan.submittedReportId) {
        return { ...record, status: "SUBMITTED", submittedByUserId: submitter };
      }
      if (plan.supersededReportIds.includes(record.id)) return { ...record, status: "SUPERSEDED" };
      return record;
    });
  }

  const initial: Reports = [
    report({ id: "a", createdByUserId: "head", revision: 1 }),
    report({ id: "b", createdByUserId: "head-2", revision: 1 }),
    report({ id: "c", createdByUserId: "head", revision: 1 }),
    report({ id: "other-period", createdByUserId: "head", periodKey: "2026-W47", revision: 1 }),
    report({
      id: "other-type",
      createdByUserId: "head",
      reportType: "MONTHLY",
      periodKey: "2026-11",
      revision: 1,
    }),
  ];

  it("the first submission wins and supersedes only same-period drafts", () => {
    const first = planSubmission(headteacher, initial, "a", 1, true);
    expect(first).toEqual({
      allowed: true,
      submittedReportId: "a",
      supersededReportIds: ["b", "c"],
    });

    const afterFirst = apply(initial, first, "head");
    expect(afterFirst.find((r) => r.id === "other-period")?.status).toBe("DRAFT");
    expect(afterFirst.find((r) => r.id === "other-type")?.status).toBe("DRAFT");

    // The competing author's draft is now superseded: it cannot be submitted or revised.
    expect(planSubmission(otherHeadteacher, afterFirst, "b", 1, true)).toEqual({
      allowed: false,
      reason: "PERIOD_ALREADY_SUBMITTED",
    });
    const supersededB = afterFirst.find((r) => r.id === "b") as ManagementReportRecord;
    expect(decideDraftRevision(otherHeadteacher, supersededB, 1)).toEqual({
      allowed: false,
      reason: "INVALID_TRANSITION",
    });
    // It stays visible only to its author.
    expect(canViewReport(otherHeadteacher, supersededB)).toBe(true);
    expect(canViewReport(headteacher, supersededB)).toBe(false);
    expect(canViewReport(owner, supersededB)).toBe(false);
  });

  it("any order of competing submissions yields exactly one submitted report", () => {
    for (const order of [
      ["a", "b", "c"],
      ["b", "c", "a"],
      ["c", "a", "b"],
    ]) {
      let reports = initial;
      for (const id of order) {
        const author =
          reports.find((r) => r.id === id)?.createdByUserId === "head"
            ? headteacher
            : otherHeadteacher;
        reports = apply(reports, planSubmission(author, reports, id, 1, true), author.userId);
      }
      const samePeriod = reports.filter(
        (r) => r.periodKey === "2026-W46" && r.reportType === "WEEKLY",
      );
      expect(samePeriod.filter((r) => r.status === "SUBMITTED").map((r) => r.id)).toEqual([
        order[0],
      ]);
      expect(samePeriod.filter((r) => r.status === "SUPERSEDED")).toHaveLength(2);
    }
  });

  it("does not plan anything while the calendar is unavailable", () => {
    expect(planSubmission(headteacher, initial, "a", 1, false)).toEqual({
      allowed: false,
      reason: "CALENDAR_UNAVAILABLE",
    });
  });

  it("reports an unknown report as not found", () => {
    expect(planSubmission(headteacher, initial, "missing", 1, true)).toEqual({
      allowed: false,
      reason: "NOT_FOUND",
    });
  });
});
