import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { TeacherAttendanceSection } from "./teacher-attendance-section";

afterEach(cleanup);

describe("TeacherAttendanceSection", () => {
  it("explains that teacher-scoped attendance is unavailable without exposing school rosters", () => {
    render(<TeacherAttendanceSection attendance={{ state: "unavailable" }} />);

    expect(screen.getByRole("heading", { name: "Attendance" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Teacher attendance unavailable" })).toBeTruthy();
    expect(
      screen.getByText(/Teacher-scoped attendance access and roster data are pending/i),
    ).toBeTruthy();
    expect(
      screen.getByText(/School-wide registers and student rosters are not used here/i),
    ).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("listitem")).toBeNull();
  });

  it("distinguishes a successfully empty teacher-scoped register result from unavailable access", () => {
    render(<TeacherAttendanceSection attendance={{ state: "available", registers: [] }} />);

    expect(
      screen.getByRole("heading", { name: "No teacher-scoped attendance registers" }),
    ).toBeTruthy();
    expect(
      screen.getByText(/query completed successfully and returned no registers/i),
    ).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Teacher attendance unavailable" })).toBeNull();
  });

  it("renders only the teacher-scoped register summaries it receives", () => {
    render(
      <TeacherAttendanceSection
        attendance={{
          state: "available",
          registers: [
            {
              id: "register-1",
              title: "Assigned class attendance",
              date: "2026-10-28",
              status: "OPEN",
            },
          ],
        }}
      />,
    );

    expect(screen.getByRole("heading", { name: "Assigned class attendance" }).className).toContain(
      "break-words",
    );
    expect(screen.getByText("2026-10-28")).toBeTruthy();
    expect(screen.getByText("Open")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByText(/student|learner|count/i)).toBeNull();
  });
});
