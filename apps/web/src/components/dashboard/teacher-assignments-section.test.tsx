import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { TeacherAssignmentsSection } from "./teacher-assignments-section";

afterEach(cleanup);

describe("TeacherAssignmentsSection", () => {
  it("shows unavailable states without inventing assignments or student counts", () => {
    render(<TeacherAssignmentsSection classes={null} subjects={null} />);

    expect(screen.getByRole("heading", { name: "Classes and subjects" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Classes" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Subjects" })).toBeTruthy();
    expect(screen.getByText(/Class assignments are unavailable/i)).toBeTruthy();
    expect(screen.getByText(/Subject assignments are unavailable/i)).toBeTruthy();
    expect(screen.queryByText(/student|learner|count/i)).toBeNull();
    expect(screen.queryByRole("listitem")).toBeNull();
  });

  it("presents only the typed class and subject assignment details it receives", () => {
    render(
      <TeacherAssignmentsSection
        classes={[{ id: "class-assignment-1", className: "Test Class", streamName: "Test Group" }]}
        subjects={[
          {
            id: "subject-assignment-1",
            className: "Subject Test Class",
            subjectName: "Test Subject",
          },
        ]}
      />,
    );

    expect(screen.getByText("Test Class").className).toContain("break-words");
    expect(screen.getByText("Subject Test Class")).toBeTruthy();
    expect(screen.getByText("Teaching group: Test Group")).toBeTruthy();
    expect(screen.getByText("Test Subject").className).toContain("break-words");
    expect(screen.queryByText(/student|learner|count/i)).toBeNull();
  });
});
