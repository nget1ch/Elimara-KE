import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { StudentClassesSubjectsSection } from "./student-classes-subjects-section";

afterEach(cleanup);

describe("StudentClassesSubjectsSection", () => {
  it("distinguishes unavailable enrollment from an empty enrollment result", () => {
    render(<StudentClassesSubjectsSection enrollments={null} />);

    expect(screen.getByRole("heading", { name: "Classes and subjects", level: 2 })).toBeTruthy();
    expect(
      screen.getByText(/no server-authorized student enrollment data is provided/i),
    ).toBeTruthy();
    expect(screen.getByText(/not used as personal enrollment/i)).toBeTruthy();
    expect(screen.queryByText(/no enrollment records/i)).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("distinguishes no supplied enrollment records from an enrolled student with no subjects", () => {
    const { rerender } = render(<StudentClassesSubjectsSection enrollments={[]} />);

    expect(
      screen.getByText("The supplied verified student data contains no enrollment records."),
    ).toBeTruthy();

    rerender(
      <StudentClassesSubjectsSection
        enrollments={[
          {
            placement: {
              id: "placement-test-1",
              academicYearId: "year-test-1",
              classId: "class-test-1",
              streamId: null,
              startedAt: "2026-01-05T00:00:00.000Z",
              endedAt: null,
            },
            academicYear: { id: "year-test-1", name: "Example year" },
            classRecord: { id: "class-test-1", name: "Example class" },
            stream: null,
            subjects: [],
          },
        ]}
      />,
    );

    const enrollment = screen.getByRole("article", {
      name: "Example class, Example year",
    });
    expect(
      within(enrollment).getByText(
        "The supplied verified enrollment data has no subjects assigned to this class.",
      ),
    ).toBeTruthy();
    expect(within(enrollment).queryByRole("list")).toBeNull();
  });

  it("presents only supplied class, stream, and subject information", () => {
    render(
      <StudentClassesSubjectsSection
        enrollments={[
          {
            placement: {
              id: "placement-test-2",
              academicYearId: "year-test-2",
              classId: "class-test-2",
              streamId: "stream-test-2",
              startedAt: "2026-01-05T00:00:00.000Z",
              endedAt: null,
            },
            academicYear: { id: "year-test-2", name: "Example year" },
            classRecord: { id: "class-test-2", name: "Example class" },
            stream: { id: "stream-test-2", name: "Example stream" },
            subjects: [{ id: "subject-test-1", name: "Example subject" }],
          },
        ]}
      />,
    );

    expect(screen.getByRole("heading", { name: "Example class", level: 3 })).toBeTruthy();
    expect(screen.getByText("Academic year: Example year")).toBeTruthy();
    expect(screen.getByText("Example stream")).toBeTruthy();
    expect(screen.getByText("Example subject")).toBeTruthy();
    expect(screen.queryByText(/No subjects are assigned/i)).toBeNull();
  });
});
