import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { TeacherTimetableSection } from "./teacher-timetable-section";

afterEach(cleanup);

describe("TeacherTimetableSection", () => {
  it("explains that teacher-scoped timetable data is unavailable without showing school lessons", () => {
    render(<TeacherTimetableSection lessons={null} />);

    expect(screen.getByRole("heading", { name: "Timetable" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Teacher timetable unavailable" })).toBeTruthy();
    expect(screen.getByText(/Teacher-scoped timetable data is pending/i)).toBeTruthy();
    expect(
      screen.getByText(/school-wide timetable is not shown as a personal schedule/i),
    ).toBeTruthy();
    expect(screen.queryByText(/Monday|Tuesday|Wednesday|Thursday|Friday/)).toBeNull();
    expect(screen.queryByText(/student|learner|count/i)).toBeNull();
  });

  it("shows a clear empty state when an authorized teacher-scoped schedule has no lessons", () => {
    render(<TeacherTimetableSection lessons={[]} />);

    expect(
      screen.getByRole("heading", { name: "No teacher-scoped lessons available" }),
    ).toBeTruthy();
    expect(screen.queryByRole("article")).toBeNull();
  });

  it("presents only the typed teacher lesson entries it receives", () => {
    render(
      <TeacherTimetableSection
        lessons={[
          {
            id: "lesson-1",
            weekday: "MONDAY",
            startsAt: "09:00",
            endsAt: "09:40",
            className: "Example class",
            subjectName: "Example subject",
            streamName: "Example group",
            roomName: "Example room",
          },
        ]}
      />,
    );

    expect(screen.getByRole("heading", { name: "Monday" })).toBeTruthy();
    const lesson = screen.getByRole("article");
    expect(within(lesson).getByText("09:00–09:40")).toBeTruthy();
    const subjectHeading = within(lesson).getByRole("heading", {
      name: "Example subject",
      level: 4,
    });
    expect(subjectHeading.className).toContain("break-words");
    expect(within(lesson).getByText("Example class · Example group")).toBeTruthy();
    expect(within(lesson).getByText("Example room")).toBeTruthy();
    expect(screen.queryByText(/student|learner|count/i)).toBeNull();
  });
});
