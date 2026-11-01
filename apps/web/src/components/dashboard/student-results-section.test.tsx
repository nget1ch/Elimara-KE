import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { StudentResultsSection } from "./student-results-section";

afterEach(cleanup);

describe("StudentResultsSection", () => {
  it("explains unavailable student results and exposes no assessment actions", () => {
    render(<StudentResultsSection results={{ state: "unavailable" }} />);

    expect(screen.getByRole("heading", { name: "Results", level: 2 })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Personal results unavailable" })).toBeTruthy();
    expect(
      screen.getByText(/authenticated-student identity and personal result-viewing authorization/i),
    ).toBeTruthy();
    expect(
      screen.getByText(/unpublished marks and school-wide results are not exposed/i),
    ).toBeTruthy();
    expect(screen.getByText(/not an empty result history/i)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("distinguishes an authorized empty published-report result from unavailable access", () => {
    render(<StudentResultsSection results={{ state: "available", reportCards: [] }} />);

    expect(
      screen.getByRole("heading", { name: "No published report cards available" }),
    ).toBeTruthy();
    expect(
      screen.getByText(/authorized student result query returned no published report cards/i),
    ).toBeTruthy();
    expect(
      screen.getByText(/does not indicate whether any assessments remain unpublished/i),
    ).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Personal results unavailable" })).toBeNull();
  });

  it("presents only supplied published report-card values", () => {
    render(
      <StudentResultsSection
        results={{
          state: "available",
          reportCards: [
            {
              id: "report-card-example-1",
              academicYear: "Example year",
              term: "Example term",
              results: [
                {
                  assessmentId: "assessment-example-1",
                  assessmentName: "Example assessment",
                  subjectName: "Example subject",
                  date: "2026-10-28",
                  score: "72.5000",
                  maximumScore: "100.0000",
                  percentage: "72.5000",
                  gradeCode: "EX",
                  gradeLabel: "Example grade",
                },
              ],
            },
          ],
        }}
      />,
    );

    const reportCard = screen.getByRole("article", {
      name: "Published results, Example year, Example term",
    });
    expect(within(reportCard).getByText("Example subject")).toBeTruthy();
    expect(within(reportCard).getByText("Example assessment")).toBeTruthy();
    expect(within(reportCard).getByText("72.5000 / 100.0000")).toBeTruthy();
    expect(within(reportCard).getByText("72.5000%")).toBeTruthy();
    expect(within(reportCard).getByText("EX — Example grade")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("does not imply unpublished assessments are visible when a returned report card has no rows", () => {
    render(
      <StudentResultsSection
        results={{
          state: "available",
          reportCards: [
            {
              id: "report-card-example-empty",
              academicYear: "Example year",
              term: "Example term",
              results: [],
            },
          ],
        }}
      />,
    );

    expect(
      screen.getByText(/No published result rows were returned for this report card/i),
    ).toBeTruthy();
    expect(
      screen.getByText(/does not show whether other assessments remain unpublished/i),
    ).toBeTruthy();
  });
});
