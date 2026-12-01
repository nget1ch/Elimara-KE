import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { StudentTimetableSection } from "./student-timetable-section";

afterEach(cleanup);

describe("StudentTimetableSection", () => {
  it("explains personal timetable unavailability without using school-wide lessons", () => {
    render(<StudentTimetableSection lessons={null} />);

    expect(screen.getByRole("heading", { name: "Timetable", level: 2 })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Personal timetable unavailable" })).toBeTruthy();
    expect(screen.getByText(/student identity and personal timetable authorization/i)).toBeTruthy();
    expect(
      screen.getByText(/school-wide timetable is not shown as a personal schedule/i),
    ).toBeTruthy();
    expect(screen.getByText(/this is not an empty timetable/i)).toBeTruthy();
    expect(screen.queryByRole("article")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows a distinct empty state for an available student timetable with no lessons", () => {
    render(<StudentTimetableSection lessons={[]} />);

    expect(screen.getByRole("heading", { name: "No scheduled lessons" })).toBeTruthy();
    expect(
      screen.getByText(/authorized student timetable contains no scheduled lessons/i),
    ).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Personal timetable unavailable" })).toBeNull();
    expect(screen.queryByRole("article")).toBeNull();
  });

  it("renders only supplied student-scoped lesson details in weekday groups", () => {
    render(
      <StudentTimetableSection
        lessons={[
          {
            id: "lesson-example-1",
            weekday: "MONDAY",
            startsAt: "10:00",
            endsAt: "10:40",
            subjectName: "Example subject",
            className: "Example class",
            teacherName: "Example teacher",
            roomName: "Example room",
          },
          {
            id: "lesson-example-2",
            weekday: "MONDAY",
            startsAt: "09:00",
            endsAt: "09:40",
            subjectName: "Earlier subject",
            className: "Example class",
          },
        ]}
      />,
    );

    const monday = screen.getByRole("region", { name: "Monday" });
    const lessonCards = within(monday).getAllByRole("article");
    expect(lessonCards).toHaveLength(2);
    expect(within(lessonCards[0]).getByText("09:00–09:40")).toBeTruthy();
    expect(within(lessonCards[1]).getByText("10:00–10:40")).toBeTruthy();
    expect(within(lessonCards[1]).getByText("Example subject")).toBeTruthy();
    expect(within(lessonCards[1]).getByText("Example teacher")).toBeTruthy();
    expect(within(lessonCards[1]).getByText("Example room")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Tuesday" })).toBeNull();
  });
});
