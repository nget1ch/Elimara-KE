import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { TeacherAssessmentsSection } from "./teacher-assessments-section";

afterEach(cleanup);

describe("TeacherAssessmentsSection", () => {
  it("distinguishes assessment viewing, entry, correction, moderation, and publication", () => {
    render(<TeacherAssessmentsSection />);

    expect(screen.getByRole("heading", { name: "Assessments and marks" })).toBeTruthy();
    for (const name of [
      "Assessment viewing",
      "Marks entry",
      "Corrections",
      "Moderation",
      "Finalization",
      "Publication",
    ]) {
      expect(screen.getByRole("heading", { name })).toBeTruthy();
    }
    expect(screen.getAllByText("Unavailable — approval required")).toHaveLength(6);
  });

  it("does not expose marks, student rosters, or unsupported assessment actions", () => {
    render(<TeacherAssessmentsSection />);

    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByText(/student roster|students|marks entered/i)).toBeNull();
    expect(
      screen.getByText(/School assessment records are not shown as teacher-assigned work/i),
    ).toBeTruthy();
    expect(screen.getByText(/active assignment to the exact class-subject/i)).toBeTruthy();
  });
});
