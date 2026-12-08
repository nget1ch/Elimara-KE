import { describe, expect, it } from "vitest";
import { getVisibleSchoolNavigationItems } from "./navigation";

const studentsItem = (permissions: string[], enabledOptionalPortals = ["registrar" as const]) =>
  getVisibleSchoolNavigationItems({ permissions }, [], enabledOptionalPortals).find(
    (item) => item.href === "/students",
  );

describe("school navigation read-only labels", () => {
  it("names the student list plainly for viewers who cannot change student records", () => {
    const item = studentsItem(["students.profile.read", "admissions.application.read"]);

    expect(item?.label).toBe("Students");
    expect(item?.description).toBe("View enrolled student records and academic placements.");
  });

  it.each([
    "students.profile.update",
    "students.profile.status",
    "students.guardian.manage",
    "guardians.profile.manage",
    "admissions.application.admit",
  ])("keeps the registrar label for viewers holding %s", (permission) => {
    const item = studentsItem(["students.profile.read", permission]);

    expect(item?.label).toBe("Registrar / Student Records");
    expect(item?.description).toBe("Manage enrolled student profiles and linked guardian records.");
  });

  it("does not present the Students list as the Registrar portal when Registrar is not enabled", () => {
    const item = studentsItem(["students.profile.read", "students.profile.update"], []);

    expect(item?.label).toBe("Students");
    expect(item?.href).toBe("/students");
  });

  it("does not change which items are visible", () => {
    expect(studentsItem([])).toBeUndefined();
    expect(
      getVisibleSchoolNavigationItems({ permissions: ["students.profile.read"] }).map(
        (item) => item.href,
      ),
    ).toEqual(["/dashboard", "/students"]);
  });

  it("does not expose the read-only presentation config to consumers", () => {
    for (const item of getVisibleSchoolNavigationItems({
      permissions: ["students.profile.read"],
    })) {
      expect("readOnly" in item).toBe(false);
    }
  });
});
