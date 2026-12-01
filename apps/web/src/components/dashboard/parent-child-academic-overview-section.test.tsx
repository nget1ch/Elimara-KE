import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ParentChildAcademicOverviewSection } from "./parent-child-academic-overview-section";

afterEach(cleanup);

describe("ParentChildAcademicOverviewSection", () => {
  it("distinguishes unavailable guardian-linked data from an empty child list", () => {
    const { rerender } = render(<ParentChildAcademicOverviewSection linkedChildren={null} />);

    expect(
      screen.getByRole("heading", { name: "Child profiles and academic overview", level: 2 }),
    ).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Linked children unavailable", level: 3 }),
    ).toBeTruthy();
    expect(
      screen.getByText(
        /authenticated guardian identity and server-authorized child relationships are not available/i,
      ),
    ).toBeTruthy();
    expect(screen.getByText(/not an empty linked-child list/i)).toBeTruthy();
    expect(screen.queryByRole("article")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();

    rerender(<ParentChildAcademicOverviewSection linkedChildren={[]} />);

    expect(
      screen.getByText("The authorized guardian-linked query returned no children."),
    ).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Linked children unavailable" })).toBeNull();
  });

  it("presents only supplied display values without showing record identifiers or actions", () => {
    render(
      <ParentChildAcademicOverviewSection
        linkedChildren={[
          {
            key: "opaque-child-key",
            displayName: "Example Child",
            className: "Example Class",
            streamName: "Example Stream",
            academicYearName: "Example Academic Year",
            enrollmentStatus: "Current",
            subjects: ["Example Subject"],
          },
        ]}
      />,
    );

    const child = screen.getByRole("article", { name: "Child profile: Example Child" });
    expect(within(child).getByText("Example Class")).toBeTruthy();
    expect(within(child).getByText("Example Stream")).toBeTruthy();
    expect(within(child).getByText("Example Academic Year")).toBeTruthy();
    expect(within(child).getByText("Current")).toBeTruthy();
    expect(within(child).getByText("Example Subject")).toBeTruthy();
    expect(screen.queryByText("opaque-child-key")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("does not imply missing placement or subject details are empty assignments", () => {
    render(
      <ParentChildAcademicOverviewSection
        linkedChildren={[
          {
            key: "child-example",
            displayName: "Example Child",
            subjects: null,
          },
        ]}
      />,
    );

    const child = screen.getByRole("article", { name: "Child profile: Example Child" });
    expect(within(child).getAllByText("Not provided in the authorized overview")).toHaveLength(4);
    expect(
      within(child).getByText("Subject information was not provided in the authorized overview."),
    ).toBeTruthy();
  });
});
