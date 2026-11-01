import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ParentChildResultsSection } from "./parent-child-results-section";

afterEach(cleanup);

describe("ParentChildResultsSection", () => {
  it("keeps child results unavailable without guardian authorization and exposes no actions", () => {
    render(<ParentChildResultsSection linkedChildren={null} />);

    expect(
      screen.getByRole("heading", { name: "Child examinations and results", level: 2 }),
    ).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Child results unavailable" })).toBeTruthy();
    expect(screen.getByText(/no school-wide marks or unpublished results are shown/i)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("shows only supplied published results within the associated child's section", () => {
    render(
      <ParentChildResultsSection
        linkedChildren={[
          {
            childKey: "child-one",
            childName: "Example Child",
            results: {
              state: "available",
              reportCards: [
                {
                  id: "report-card-example",
                  academicYear: "Example Year",
                  term: "Example Term",
                  results: [
                    {
                      assessmentId: "assessment-example",
                      assessmentName: "Example Assessment",
                      subjectName: "Example Subject",
                      date: "2026-10-28",
                      score: "72",
                      maximumScore: "100",
                      percentage: "72",
                      gradeCode: "EX",
                      gradeLabel: "Example Grade",
                    },
                  ],
                },
              ],
            },
          },
        ]}
      />,
    );

    const child = screen.getByRole("article", { name: "Example Child results" });
    expect(within(child).getByText("Example Year · Example Term")).toBeTruthy();
    expect(within(child).getByText("Example Subject")).toBeTruthy();
    expect(within(child).getByText("72 / 100")).toBeTruthy();
    expect(within(child).getByText("EX — Example Grade")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("does not infer unpublished assessment state from an empty published result", () => {
    render(
      <ParentChildResultsSection
        linkedChildren={[
          {
            childKey: "child-empty-results",
            childName: "Example Child",
            results: { state: "available", reportCards: [] },
          },
        ]}
      />,
    );

    const child = screen.getByRole("article", { name: "Example Child results" });
    expect(
      within(child).getByRole("heading", { name: "No published report cards available" }),
    ).toBeTruthy();
    expect(
      within(child).getByText(/does not establish whether assessments remain unpublished/i),
    ).toBeTruthy();
  });

  it("clears prior child results when the authorized child context changes", () => {
    const { rerender } = render(
      <ParentChildResultsSection
        linkedChildren={[
          {
            childKey: "child-before",
            childName: "Previous Child",
            results: {
              state: "available",
              reportCards: [
                {
                  id: "prior-card",
                  academicYear: "Prior Year",
                  term: "Prior Term",
                  results: [],
                },
              ],
            },
          },
        ]}
      />,
    );

    rerender(<ParentChildResultsSection linkedChildren={[]} />);

    expect(screen.queryByText("Previous Child")).toBeNull();
    expect(screen.queryByText("Prior Year · Prior Term")).toBeNull();
    expect(screen.getByText(/authorized guardian-linked query returned no children/i)).toBeTruthy();
  });
});
