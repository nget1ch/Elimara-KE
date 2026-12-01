import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { StudentAttendanceSection } from "./student-attendance-section";

afterEach(cleanup);

describe("StudentAttendanceSection", () => {
  it("distinguishes unavailable personal attendance and exposes no attendance actions", () => {
    render(<StudentAttendanceSection attendance={{ state: "unavailable" }} />);

    expect(screen.getByRole("heading", { name: "Attendance", level: 2 })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Personal attendance unavailable" })).toBeTruthy();
    expect(
      screen.getByText(/authenticated-student identity and personal attendance authorization/i),
    ).toBeTruthy();
    expect(screen.getByText(/school-wide registers are not shown/i)).toBeTruthy();
    expect(screen.getByText(/not an empty attendance history/i)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("shows a genuine empty history separately from unavailable summary data", () => {
    render(
      <StudentAttendanceSection attendance={{ state: "available", summary: null, records: [] }} />,
    );

    expect(screen.getByRole("region", { name: "Personal attendance summary" })).toBeTruthy();
    expect(
      screen.getByText(
        /Personal summary information is unavailable until an approved student-scoped summary contract/i,
      ),
    ).toBeTruthy();
    expect(
      screen.getByText("The authorized student attendance query returned no records."),
    ).toBeTruthy();
    expect(screen.queryByText(/not an empty attendance history/i)).toBeNull();
  });

  it("renders only supplied personal summary values and attendance history", () => {
    render(
      <StudentAttendanceSection
        attendance={{
          state: "available",
          summary: [{ label: "Supplied summary", value: "Supplied value" }],
          records: [
            {
              id: "attendance-example-1",
              date: "2026-10-28",
              status: "LATE",
              arrivalAt: "08:12",
              departureAt: null,
            },
          ],
        }}
      />,
    );

    const summary = screen.getByRole("region", { name: "Personal attendance summary" });
    expect(within(summary).getByText("Supplied summary")).toBeTruthy();
    expect(within(summary).getByText("Supplied value")).toBeTruthy();

    const history = screen.getByRole("region", { name: "Personal attendance history" });
    expect(within(history).getByText("2026-10-28")).toBeTruthy();
    expect(within(history).getByText("LATE")).toBeTruthy();
    expect(within(history).getByText("08:12")).toBeTruthy();
    expect(within(history).queryByRole("button")).toBeNull();
    expect(within(history).queryByRole("link")).toBeNull();
  });
});
