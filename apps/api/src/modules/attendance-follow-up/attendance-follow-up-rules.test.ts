import { attendanceFollowUpRules as rules } from "@elimara/database";
import { describe, expect, it } from "vitest";

describe("repeated-absence rules: school days", () => {
  it("never counts weekends, even when a register was taken", () => {
    // 2026-11-14 is a Saturday and 2026-11-15 a Sunday.
    expect(rules.isWeekday("2026-11-13")).toBe(true);
    expect(rules.isWeekday("2026-11-14")).toBe(false);
    expect(rules.isWeekday("2026-11-15")).toBe(false);
    expect(
      rules.selectSchoolDays(
        ["2026-11-13", "2026-11-14", "2026-11-15", "2026-11-16"],
        [],
        "2026-11-16",
        20,
      ),
    ).toEqual(["2026-11-13", "2026-11-16"]);
  });

  it("treats dates without a daily register as non-school days, such as holidays", () => {
    // No register on Wednesday 2026-11-11.
    expect(rules.selectSchoolDays(["2026-11-10", "2026-11-12"], [], "2026-11-12", 20)).toEqual([
      "2026-11-10",
      "2026-11-12",
    ]);
  });

  it("keeps only dates inside an active term when the school has active terms", () => {
    const terms = [{ startsOn: "2026-11-09", endsOn: "2026-11-27" }];
    expect(
      rules.selectSchoolDays(
        ["2026-11-05", "2026-11-06", "2026-11-09", "2026-11-10"],
        terms,
        "2026-11-30",
        20,
      ),
    ).toEqual(["2026-11-09", "2026-11-10"]);
  });

  it("takes the most recent school days up to the report date, oldest first, without duplicates", () => {
    const dates = [
      "2026-11-02",
      "2026-11-03",
      "2026-11-03",
      "2026-11-04",
      "2026-11-05",
      "2026-11-06",
    ];
    expect(rules.selectSchoolDays(dates, [], "2026-11-05", 3)).toEqual([
      "2026-11-03",
      "2026-11-04",
      "2026-11-05",
    ]);
    // Fewer school days than the window: all of them are returned.
    expect(rules.selectSchoolDays(["2026-11-02"], [], "2026-11-05", 20)).toEqual(["2026-11-02"]);
  });
});

describe("repeated-absence rules: counting", () => {
  it("counts distinct ABSENT school days only", () => {
    const days = new Set(["2026-11-02", "2026-11-03", "2026-11-04"]);
    const tallies = rules.tallyAbsentDays(
      [
        { studentId: "a", date: "2026-11-02", status: "ABSENT" },
        { studentId: "a", date: "2026-11-02", status: "ABSENT" },
        { studentId: "a", date: "2026-11-03", status: "LATE" },
        { studentId: "a", date: "2026-11-04", status: "EARLY_DEPARTURE" },
        { studentId: "a", date: "2026-11-05", status: "ABSENT" },
        { studentId: "b", date: "2026-11-04", status: "PRESENT" },
      ],
      days,
    );
    expect(tallies.get("a")).toEqual(["2026-11-02"]);
    expect(tallies.has("b")).toBe(false);
  });

  it("accepts only settings within the documented bounds", () => {
    expect(() => rules.assertValidSetting(3, 20)).not.toThrow();
    expect(() => rules.assertValidSetting(1, 5)).not.toThrow();
    expect(() => rules.assertValidSetting(60, 60)).not.toThrow();
    for (const [threshold, window] of [
      [0, 20],
      [21, 20],
      [3, 4],
      [3, 61],
      [2.5, 20],
    ]) {
      expect(() => rules.assertValidSetting(threshold as number, window as number)).toThrow(
        expect.objectContaining({ code: "INVALID_SETTING" }),
      );
    }
  });
});
