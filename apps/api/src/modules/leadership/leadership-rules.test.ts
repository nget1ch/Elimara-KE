import { leadershipRules as rules } from "@elimara/database";
import { describe, expect, it } from "vitest";

/** Unit tests for the shared record-level rules used by both the Prisma and the fake store. */
const me = "member-me";
const other = "member-other";
const submit = ["leadership.reports.submit"];
const review = ["leadership.reports.review"];

describe("leadership rules: reports", () => {
  it("shows drafts only to their author and submitted reports to reviewers", () => {
    const draft = { status: "DRAFT" as const, authorMembershipId: me };
    const submitted = { status: "SUBMITTED" as const, authorMembershipId: other };

    expect(rules.canSeeReport(draft, me, submit)).toBe(true);
    expect(rules.canSeeReport(draft, other, review)).toBe(false);
    expect(rules.canSeeReport(submitted, me, review)).toBe(true);
    expect(rules.canSeeReport(submitted, me, submit)).toBe(false);
    expect(rules.canSeeReport(submitted, me, [])).toBe(false);
  });

  it("allows only the documented report transitions", () => {
    const report = (status: "DRAFT" | "SUBMITTED" | "FOLLOW_UP_REQUESTED" | "CLOSED") => ({
      status,
      authorMembershipId: other,
    });

    expect(rules.nextReportStatus(report("SUBMITTED"), "RESPONSE", me, review)).toBe("SUBMITTED");
    expect(rules.nextReportStatus(report("SUBMITTED"), "FOLLOW_UP_REQUESTED", me, review)).toBe(
      "FOLLOW_UP_REQUESTED",
    );
    expect(rules.nextReportStatus(report("FOLLOW_UP_REQUESTED"), "CLOSED", me, review)).toBe(
      "CLOSED",
    );
    expect(
      rules.nextReportStatus(
        { status: "FOLLOW_UP_REQUESTED", authorMembershipId: me },
        "FOLLOW_UP_PROVIDED",
        me,
        submit,
      ),
    ).toBe("SUBMITTED");
    for (const [status, kind] of [
      ["CLOSED", "RESPONSE"],
      ["DRAFT", "RESPONSE"],
      ["FOLLOW_UP_REQUESTED", "FOLLOW_UP_REQUESTED"],
    ] as const) {
      expect(() => rules.nextReportStatus(report(status), kind, me, review)).toThrow(
        expect.objectContaining({ code: "INVALID_STATE" }),
      );
    }
    expect(() =>
      rules.nextReportStatus({ status: "SUBMITTED", authorMembershipId: me }, "CLOSED", me, [
        ...submit,
        ...review,
      ]),
    ).toThrow(expect.objectContaining({ code: "FORBIDDEN" }));
  });

  it("keeps submitted reports immutable", () => {
    expect(() =>
      rules.assertCanEditDraft({ status: "SUBMITTED", authorMembershipId: me }, me, submit),
    ).toThrow(expect.objectContaining({ code: "INVALID_STATE" }));
    expect(() =>
      rules.assertCanEditDraft({ status: "DRAFT", authorMembershipId: other }, me, submit),
    ).toThrow(expect.objectContaining({ code: "FORBIDDEN" }));
  });
});

describe("leadership rules: tasks and matters", () => {
  const work = ["leadership.tasks.work"];
  const assign = ["leadership.tasks.assign"];

  it("lets only the assignee start or complete, and only assigners cancel", () => {
    const task = { status: "OPEN" as const, assigneeMembershipId: me };

    expect(rules.nextTaskState(task, "START", me, work)).toEqual({
      kind: "STARTED",
      status: "IN_PROGRESS",
    });
    expect(() => rules.nextTaskState(task, "START", other, assign)).toThrow(
      expect.objectContaining({ code: "FORBIDDEN" }),
    );
    expect(() => rules.nextTaskState(task, "CANCEL", me, work)).toThrow(
      expect.objectContaining({ code: "FORBIDDEN" }),
    );
    expect(rules.nextTaskState(task, "CANCEL", other, assign).status).toBe("CANCELLED");
    expect(() =>
      rules.nextTaskState({ status: "DONE", assigneeMembershipId: me }, "NOTE", me, work),
    ).toThrow(expect.objectContaining({ code: "INVALID_STATE" }));
  });

  it("lets the addressee close a matter but not the raiser", () => {
    const matter = {
      status: "OPEN" as const,
      raisedByMembershipId: me,
      addressedToMembershipId: other,
    };

    expect(rules.nextMatterStatus(matter, false, me, ["leadership.matters.raise"])).toBe("OPEN");
    expect(() => rules.nextMatterStatus(matter, true, me, ["leadership.matters.raise"])).toThrow(
      expect.objectContaining({ code: "FORBIDDEN" }),
    );
    expect(rules.nextMatterStatus(matter, true, other, ["leadership.matters.respond"])).toBe(
      "CLOSED",
    );
    expect(rules.canSeeMatter(matter, "member-third", ["leadership.matters.respond"])).toBe(false);
  });
});
