import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { StudentProfileSection } from "./student-profile-section";

afterEach(cleanup);

describe("StudentProfileSection", () => {
  it("distinguishes unavailable profile and placement data from an empty result", () => {
    render(<StudentProfileSection student={null} placements={null} />);

    expect(screen.getByRole("heading", { name: "Profile", level: 2 })).toBeTruthy();
    for (const group of [
      "Personal information",
      "Enrollment information",
      "Class or stream placement",
      "Guardian and contact information",
    ]) {
      expect(screen.getByRole("region", { name: group })).toBeTruthy();
    }
    expect(screen.getByText(/This is not an empty profile/i)).toBeTruthy();
    expect(screen.getByText(/no student-scoped placement data is provided/i)).toBeTruthy();
    expect(
      screen.getByText(/guardian relationship and contact details are not shown/i),
    ).toBeTruthy();
    expect(screen.queryByText(/No student (?:name|class|record)/i)).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("presents only defined profile and placement fields it receives", () => {
    render(
      <StudentProfileSection
        student={{
          givenName: "Example",
          middleName: null,
          familyName: "Student",
          dateOfBirth: "2010-03-14",
          admissionNumber: "2026/001",
          admissionYearId: "year-record-1",
          status: "ACTIVE",
          createdAt: "2026-01-03T10:00:00.000Z",
        }}
        placements={[
          {
            academicYearId: "year-record-1",
            classId: "class-record-1",
            streamId: "stream-record-1",
            startedAt: "2026-01-05T00:00:00.000Z",
            endedAt: null,
          },
        ]}
      />,
    );

    const personal = screen.getByRole("region", { name: "Personal information" });
    expect(within(personal).getByText("Example Student")).toBeTruthy();
    expect(within(personal).getByText("2010-03-14")).toBeTruthy();

    const enrollment = screen.getByRole("region", { name: "Enrollment information" });
    expect(within(enrollment).getByText("2026/001")).toBeTruthy();
    expect(
      within(enrollment).getByText(/Admission year name unavailable.*only a record identifier/i),
    ).toBeTruthy();
    expect(within(enrollment).getByText("Active")).toBeTruthy();
    expect(within(enrollment).queryByText("year-record-1")).toBeNull();

    const placement = screen.getByRole("region", { name: "Class or stream placement" });
    expect(
      within(placement).getByText(/Class and stream names are unavailable.*record identifiers/i),
    ).toBeTruthy();
    expect(within(placement).getByText("2026-01-05T00:00:00.000Z")).toBeTruthy();
    expect(within(placement).queryByText("class-record-1")).toBeNull();
    expect(within(placement).queryByText("stream-record-1")).toBeNull();
    expect(screen.queryByText("Guardian name")).toBeNull();
  });

  it("shows a successful empty placement result distinctly", () => {
    render(<StudentProfileSection student={null} placements={[]} />);

    expect(
      screen.getByText("The authorized student placement query returned no records."),
    ).toBeTruthy();
    expect(screen.queryByText(/no student-scoped placement data is provided/i)).toBeNull();
  });
});
