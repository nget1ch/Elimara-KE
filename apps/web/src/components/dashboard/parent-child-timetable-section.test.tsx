import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ParentChildTimetableSection } from "./parent-child-timetable-section";

afterEach(cleanup);

describe("ParentChildTimetableSection", () => {
  it("does not substitute the school timetable when parent-scoped data is unavailable", () => {
    render(<ParentChildTimetableSection linkedChildren={null} />);

    expect(screen.getByRole("heading", { name: "Child timetable", level: 2 })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Child timetable unavailable" })).toBeTruthy();
    expect(
      screen.getByText(/no school-wide lessons are presented as a personal schedule/i),
    ).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("distinguishes an authorized empty timetable and groups supplied lessons by child", () => {
    const { rerender } = render(
      <ParentChildTimetableSection
        linkedChildren={[
          {
            childKey: "child-empty",
            childName: "Empty Schedule Child",
            timetable: { state: "available", lessons: [] },
          },
        ]}
      />,
    );

    const emptyChild = screen.getByRole("article", { name: "Empty Schedule Child timetable" });
    expect(within(emptyChild).getByRole("heading", { name: "No scheduled lessons" })).toBeTruthy();
    expect(within(emptyChild).queryByRole("list")).toBeNull();

    rerender(
      <ParentChildTimetableSection
        linkedChildren={[
          {
            childKey: "child-one",
            childName: "First Child",
            timetable: {
              state: "available",
              lessons: [
                {
                  id: "first-lesson",
                  weekday: "MONDAY",
                  startsAt: "09:00",
                  endsAt: "09:40",
                  subjectName: "First Child Subject",
                  className: "First Child Class",
                },
              ],
            },
          },
          {
            childKey: "child-two",
            childName: "Second Child",
            timetable: { state: "unavailable" },
          },
        ]}
      />,
    );

    const firstChild = screen.getByRole("article", { name: "First Child timetable" });
    const secondChild = screen.getByRole("article", { name: "Second Child timetable" });
    expect(within(firstChild).getByText("First Child Subject")).toBeTruthy();
    expect(within(firstChild).getByRole("region", { name: "First Child Monday" })).toBeTruthy();
    expect(
      within(secondChild).getByRole("heading", { name: "Timetable unavailable" }),
    ).toBeTruthy();
    expect(within(secondChild).queryByText("First Child Subject")).toBeNull();
  });

  it("removes the previous child schedule when the supplied child context changes", () => {
    const { rerender } = render(
      <ParentChildTimetableSection
        linkedChildren={[
          {
            childKey: "child-before",
            childName: "Previous Child",
            timetable: {
              state: "available",
              lessons: [
                {
                  id: "lesson-before",
                  weekday: "TUESDAY",
                  startsAt: "10:00",
                  endsAt: "10:40",
                  subjectName: "Previous Subject",
                  className: "Previous Class",
                },
              ],
            },
          },
        ]}
      />,
    );

    rerender(<ParentChildTimetableSection linkedChildren={[]} />);

    expect(screen.queryByText("Previous Child")).toBeNull();
    expect(screen.queryByText("Previous Subject")).toBeNull();
    expect(screen.getByText(/authorized guardian-linked query returned no children/i)).toBeTruthy();
  });
});
