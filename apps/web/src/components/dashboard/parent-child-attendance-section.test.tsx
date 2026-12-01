import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ParentChildAttendanceSection } from "./parent-child-attendance-section";

afterEach(cleanup);

describe("ParentChildAttendanceSection", () => {
  it("keeps attendance unavailable without guardian-scoped data and exposes no actions", () => {
    render(<ParentChildAttendanceSection linkedChildren={null} />);

    expect(screen.getByRole("heading", { name: "Child attendance", level: 2 })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Child attendance unavailable" })).toBeTruthy();
    expect(
      screen.getByText(
        /guardian identity, child relationships, and guardian-scoped attendance access/i,
      ),
    ).toBeTruthy();
    expect(screen.getByText(/school-wide registers are not shown/i)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("associates supplied attendance with its child and separates unavailable from empty data", () => {
    render(
      <ParentChildAttendanceSection
        linkedChildren={[
          {
            childKey: "child-example",
            childName: "Example Child",
            attendance: { state: "unavailable" },
          },
          {
            childKey: "child-with-history",
            childName: "Another Child",
            attendance: {
              state: "available",
              summary: null,
              records: [
                {
                  key: "record-example",
                  date: "2026-10-28",
                  status: "PRESENT",
                },
              ],
            },
          },
        ]}
      />,
    );

    const unavailable = screen.getByRole("article", { name: "Example Child attendance" });
    expect(within(unavailable).getByText(/not an empty attendance history/i)).toBeTruthy();
    expect(within(unavailable).queryByText("2026-10-28")).toBeNull();

    const withHistory = screen.getByRole("article", { name: "Another Child attendance" });
    expect(within(withHistory).getByText("2026-10-28")).toBeTruthy();
    expect(within(withHistory).getByText("PRESENT")).toBeTruthy();
    expect(
      within(withHistory).getByText(/no authorized summary values were supplied/i),
    ).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("distinguishes an authorized empty child list and empty attendance history", () => {
    const { rerender } = render(<ParentChildAttendanceSection linkedChildren={[]} />);

    expect(screen.getByText(/authorized guardian-linked query returned no children/i)).toBeTruthy();

    rerender(
      <ParentChildAttendanceSection
        linkedChildren={[
          {
            childKey: "child-empty-history",
            childName: "Example Child",
            attendance: { state: "available", summary: [], records: [] },
          },
        ]}
      />,
    );

    const child = screen.getByRole("article", { name: "Example Child attendance" });
    expect(
      within(child).getByText(/authorized response contained no summary values/i),
    ).toBeTruthy();
    expect(
      within(child).getByText(/authorized attendance response contains no history records/i),
    ).toBeTruthy();
  });
});
