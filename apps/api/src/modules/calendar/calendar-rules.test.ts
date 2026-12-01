import { calendarRules as rules } from "@elimara/database";
import { describe, expect, it } from "vitest";

const valid = {
  category: "SPORTS" as const,
  title: "Inter-house athletics",
  startsOn: "2026-12-01",
  endsOn: "2026-12-01",
  startsAt: "08:00",
  endsAt: "12:30",
  location: "Main field",
};
const manage = ["calendar.read", "calendar.manage"];
const confirm = [...manage, "calendar.confirm"];
const code = (value: string) => expect.objectContaining({ code: value });

describe("calendar rules: event fields", () => {
  it("accepts a valid event and refuses invalid fields", () => {
    expect(() => rules.validateEventFields(valid)).not.toThrow();
    for (const bad of [
      { ...valid, title: "   " },
      { ...valid, title: "x".repeat(121) },
      { ...valid, location: " " },
      { ...valid, endsOn: "2026-11-30" },
      { ...valid, startsAt: "8:00" },
      { ...valid, startsAt: "24:00" },
      { ...valid, endsAt: "12:60" },
      { ...valid, startsAt: null },
      { ...valid, endsAt: "07:00" },
      { ...valid, category: "PICNIC" as never },
      { ...valid, startsOn: "01/12/2026" },
    ]) {
      expect(() => rules.validateEventFields(bad)).toThrow(code("INVALID_EVENT"));
    }
    // Across days, an earlier end time is allowed.
    expect(() =>
      rules.validateEventFields({
        ...valid,
        endsOn: "2026-12-02",
        startsAt: "15:00",
        endsAt: "09:00",
      }),
    ).not.toThrow();
  });

  it("validates checklist titles and due dates", () => {
    expect(() => rules.validateChecklistTitle("Book the hall")).not.toThrow();
    expect(() => rules.validateChecklistTitle("  ")).toThrow(code("INVALID_EVENT"));
    expect(() => rules.validateDueOn("2026-11-30")).not.toThrow();
    expect(() => rules.validateDueOn("tomorrow")).toThrow(code("INVALID_EVENT"));
  });
});

describe("calendar rules: lifecycle and authority", () => {
  it("returns a confirmed event to draft when edited without calendar.confirm", () => {
    expect(rules.editOutcome("DRAFT", manage)).toEqual({ status: "DRAFT", returnedToDraft: false });
    expect(rules.editOutcome("CONFIRMED", manage)).toEqual({
      status: "DRAFT",
      returnedToDraft: true,
    });
    expect(rules.editOutcome("CONFIRMED", confirm)).toEqual({
      status: "CONFIRMED",
      returnedToDraft: false,
    });
    expect(() => rules.editOutcome("DRAFT", ["calendar.read"])).toThrow(code("FORBIDDEN"));
  });

  it("treats cancelled events as final", () => {
    expect(() => rules.editOutcome("CANCELLED", confirm)).toThrow(code("INVALID_STATE"));
    expect(() => rules.assertCanConfirm("CANCELLED", confirm)).toThrow(code("INVALID_STATE"));
    expect(() => rules.assertCanCancel("CANCELLED", confirm)).toThrow(code("INVALID_STATE"));
    expect(() => rules.assertCanChangeChecklist("CANCELLED", confirm)).toThrow(
      code("INVALID_STATE"),
    );
  });

  it("keeps confirming and cancelling for calendar.confirm holders", () => {
    expect(() => rules.assertCanConfirm("DRAFT", manage)).toThrow(code("FORBIDDEN"));
    expect(() => rules.assertCanCancel("DRAFT", manage)).toThrow(code("FORBIDDEN"));
    expect(() => rules.assertCanConfirm("DRAFT", confirm)).not.toThrow();
    expect(() => rules.assertCanConfirm("CONFIRMED", confirm)).toThrow(code("INVALID_STATE"));
    expect(() => rules.assertCanCancel("CONFIRMED", confirm)).not.toThrow();
    expect(() => rules.assertCanCreate(["calendar.read"])).toThrow(code("FORBIDDEN"));
  });

  it("matches scope exactly: no branch for school scope, the same branch for branch scope", () => {
    expect(rules.inScope({ branchId: null }, { branchId: null })).toBe(true);
    expect(rules.inScope({ branchId: "north" }, { branchId: null })).toBe(false);
    expect(rules.inScope({ branchId: null }, { branchId: "north" })).toBe(false);
    expect(rules.inScope({ branchId: "north" }, { branchId: "south" })).toBe(false);
    expect(rules.inScope({ branchId: "north" }, { branchId: "north" })).toBe(true);
  });
});
