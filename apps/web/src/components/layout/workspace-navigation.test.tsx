import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ClipboardCheck, LayoutDashboard, UsersRound } from "lucide-react";
import { useState } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import {
  getLeadershipDashboardLinks,
  schoolLeadershipRoleLabels,
} from "@/components/leadership/school-leadership-route";
import { getVisibleSchoolNavigationItems } from "@/config/navigation";
import { parseSchoolRoleContext } from "@/lib/auth/school-role-context";
import { MobileNavigationDrawer, WorkspaceNavigationLinks } from "./workspace-navigation";

afterEach(cleanup);

function MobileNavigationHarness() {
  const [open, setOpen] = useState(false);

  return (
    <MobileNavigationDrawer label="school navigation" onOpenChange={setOpen} open={open}>
      <WorkspaceNavigationLinks
        ariaLabel="School navigation"
        items={[
          { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
          { label: "Students", href: "/students", icon: UsersRound },
        ]}
        onNavigate={() => setOpen(false)}
      />
    </MobileNavigationDrawer>
  );
}

describe("getVisibleSchoolNavigationItems", () => {
  it("keeps the dashboard and only shows sections represented by server permissions", () => {
    const visible = getVisibleSchoolNavigationItems({
      permissions: ["students.profile.read", "finance.fees.read"],
    });

    expect(visible.map((item) => item.href)).toEqual(["/dashboard", "/students", "/finance"]);
  });

  it("opens the Students list, not the registrar dashboard, for Headteacher oversight permissions", () => {
    const hrefs = getVisibleSchoolNavigationItems({
      permissions: [
        "academics.configuration.read",
        "students.profile.read",
        "staff.profile.read",
        "staff.assignment.read",
        "attendance.register.read",
        "timetable.read",
        "assessments.read",
        "reports.dashboard.read",
        "reports.students.read",
        "reports.attendance.read",
        "reports.academics.read",
        "reports.staff.read",
      ],
    }).map((item) => item.href);

    expect(hrefs).toContain("/students");
    expect(hrefs).not.toContain("/registrar");
  });

  it.each([
    ["guardian records", ["students.profile.read", "guardians.profile.read"]],
    ["transfer records", ["students.profile.read", "students.transfer.read"]],
  ])("keeps the registrar dashboard for registrar %s", (_label, permissions) => {
    const hrefs = getVisibleSchoolNavigationItems({ permissions }, [], ["registrar"]).map(
      (item) => item.href,
    );

    expect(hrefs).toContain("/registrar");
    expect(hrefs).toContain("/students");
  });

  it.each([
    ["guardian records", ["students.profile.read", "guardians.profile.read"]],
    ["transfer records", ["students.profile.read", "students.transfer.read"]],
  ])(
    "hides the registrar dashboard for %s when the school does not have Registrar enabled",
    (_label, permissions) => {
      const hrefs = getVisibleSchoolNavigationItems({ permissions }).map((item) => item.href);

      expect(hrefs).not.toContain("/registrar");
      expect(hrefs).toContain("/students");
    },
  );

  it("never shows the registrar dashboard to a Finance user holding guardian reads", () => {
    const hrefs = getVisibleSchoolNavigationItems(
      { permissions: ["finance.fees.read", "finance.payments.read", "guardians.profile.read"] },
      [],
      ["registrar"],
    ).map((item) => item.href);

    expect(hrefs).toContain("/finance");
    expect(hrefs).not.toContain("/registrar");
  });

  it("keeps Finance navigation identical whether Registrar is enabled or not", () => {
    const permissions = ["finance.fees.read", "finance.payments.read", "finance.reports.read"];
    const disabled = getVisibleSchoolNavigationItems({ permissions });
    const enabled = getVisibleSchoolNavigationItems({ permissions }, [], ["registrar"]);

    expect(enabled).toEqual(disabled);
  });

  it("does not expose Students without the student profile read permission", () => {
    const hrefs = getVisibleSchoolNavigationItems({
      permissions: ["assessments.read", "attendance.register.read", "guardians.profile.read"],
    }).map((item) => item.href);

    expect(hrefs).not.toContain("/students");
  });

  it("does not infer access when the server returns no permissions", () => {
    const visible = getVisibleSchoolNavigationItems({ permissions: [] });

    expect(visible.map((item) => item.href)).toEqual(["/dashboard"]);
  });

  it("shows Student Transfers only for the server-granted transfer read permission", () => {
    expect(
      getVisibleSchoolNavigationItems({ permissions: ["students.transfer.read"] }).map(
        (item) => item.href,
      ),
    ).toContain("/student-transfers");
    expect(
      getVisibleSchoolNavigationItems({ permissions: ["students.transfer.complete"] }).map(
        (item) => item.href,
      ),
    ).not.toContain("/student-transfers");
  });

  it("shows Student Transfers for a server-granted branch read permission", () => {
    expect(
      getVisibleSchoolNavigationItems(
        { permissions: [] },
        ["students.transfer.read"],
        ["registrar"],
      ).map((item) => item.href),
    ).toEqual(["/dashboard", "/registrar", "/student-transfers"]);
    // Without Registrar provisioned, the shared transfers module stays; the portal does not.
    expect(
      getVisibleSchoolNavigationItems({ permissions: [] }, ["students.transfer.read"]).map(
        (item) => item.href,
      ),
    ).toEqual(["/dashboard", "/student-transfers"]);
  });

  it("does not expose feature navigation for unknown permission keys", () => {
    const visible = getVisibleSchoolNavigationItems({
      permissions: ["future.role.permission"],
    });

    expect(visible.map((item) => item.href)).toEqual(["/dashboard"]);
  });

  it.each([
    ["students", ["reports.exports.generate", "reports.students.read", "students.profile.read"]],
    [
      "attendance",
      ["reports.exports.generate", "reports.attendance.read", "attendance.register.read"],
    ],
    [
      "academics",
      [
        "reports.exports.generate",
        "reports.academics.read",
        "assessments.read",
        "academics.configuration.read",
      ],
    ],
    ["finance", ["reports.exports.generate", "reports.finance.read", "finance.reports.read"]],
    ["staff", ["reports.exports.generate", "reports.staff.read", "staff.profile.read"]],
  ])("shows Reports for the complete %s export permission set", (_report, permissions) => {
    expect(getVisibleSchoolNavigationItems({ permissions }).map((item) => item.href)).toContain(
      "/reports",
    );
  });

  it.each([
    ["students", ["reports.students.read", "students.profile.read"]],
    ["attendance", ["reports.attendance.read", "attendance.register.read"]],
    ["academics", ["reports.academics.read", "assessments.read", "academics.configuration.read"]],
    ["finance", ["reports.finance.read", "finance.reports.read"]],
    ["staff", ["reports.staff.read", "staff.profile.read"]],
  ])(
    "shows Reports for the complete %s view permission set without export",
    (_report, permissions) => {
      expect(getVisibleSchoolNavigationItems({ permissions }).map((item) => item.href)).toContain(
        "/reports",
      );
    },
  );

  it("hides Reports for partial report permissions", () => {
    expect(
      getVisibleSchoolNavigationItems({
        permissions: ["reports.exports.generate", "reports.students.read"],
      }).map((item) => item.href),
    ).not.toContain("/reports");
    expect(
      getVisibleSchoolNavigationItems({
        permissions: ["reports.finance.read"],
      }).map((item) => item.href),
    ).not.toContain("/reports");
    expect(
      getVisibleSchoolNavigationItems({
        permissions: ["reports.exports.generate", "reports.academics.read", "assessments.read"],
      }).map((item) => item.href),
    ).not.toContain("/reports");
    expect(
      getVisibleSchoolNavigationItems({ permissions: ["reports.dashboard.read"] }).map(
        (item) => item.href,
      ),
    ).not.toContain("/reports");
  });

  it("fails closed to the dashboard when no authorized school context exists", () => {
    const visible = getVisibleSchoolNavigationItems(null);

    expect(visible.map((item) => item.href)).toEqual(["/dashboard"]);
  });

  it("shows the Library module only for a server-returned library permission", () => {
    expect(
      getVisibleSchoolNavigationItems({ permissions: ["library.loans.read"] }).map(
        (item) => item.href,
      ),
    ).toContain("/library");
    expect(
      getVisibleSchoolNavigationItems({ permissions: ["library.catalog.manage"] }).map(
        (item) => item.href,
      ),
    ).toContain("/library");
    expect(
      getVisibleSchoolNavigationItems({ permissions: ["library.loans.manage"] }).map(
        (item) => item.href,
      ),
    ).toContain("/library");
    expect(
      getVisibleSchoolNavigationItems({ permissions: ["future.library.read"] }).map(
        (item) => item.href,
      ),
    ).not.toContain("/library");
  });

  it("shows Finance for a server-returned finance report permission", () => {
    expect(
      getVisibleSchoolNavigationItems({ permissions: ["finance.reports.read"] }).map(
        (item) => item.href,
      ),
    ).toContain("/finance");
  });

  it("shows Finance for fee management without fee-list access", () => {
    expect(
      getVisibleSchoolNavigationItems({ permissions: ["finance.fees.manage"] }).map(
        (item) => item.href,
      ),
    ).toContain("/finance");
  });

  it("shows Finance for server-returned payment permissions", () => {
    expect(
      getVisibleSchoolNavigationItems({ permissions: ["finance.payments.record"] }).map(
        (item) => item.href,
      ),
    ).toContain("/finance");
  });

  it.each(["finance.adjustments.manage", "finance.refunds.manage", "finance.payments.reconcile"])(
    "shows Finance for the server-returned %s capability",
    (permission) => {
      expect(
        getVisibleSchoolNavigationItems({ permissions: [permission] }).map((item) => item.href),
      ).toContain("/finance");
    },
  );
});

describe("WorkspaceNavigationLinks", () => {
  it("marks only the current nested route as the active page", () => {
    render(
      <MemoryRouter initialEntries={["/students/123"]}>
        <WorkspaceNavigationLinks
          ariaLabel="School navigation"
          items={[
            { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
            { label: "Students", href: "/students", icon: UsersRound },
          ]}
        />
      </MemoryRouter>,
    );

    expect(screen.getByRole("link", { name: "Students" }).getAttribute("aria-current")).toBe(
      "page",
    );
    expect(screen.getByRole("link", { name: "Dashboard" }).getAttribute("aria-current")).toBeNull();
  });
});

describe("MobileNavigationDrawer", () => {
  it("opens the mobile menu and closes it after navigation", async () => {
    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <MobileNavigationHarness />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Open school navigation" }));
    const studentsLink = await screen.findByRole("link", { name: "Students" });
    expect(studentsLink).toBeTruthy();
    fireEvent.click(studentsLink);

    await waitFor(() => {
      expect(screen.queryByRole("navigation", { name: "School navigation" })).toBeNull();
    });
  });
});

describe("Headteacher navigation with the planned permission set", () => {
  // The planned 12-key Principal/Headteacher baseline (school-leadership-roles-proposal.md §2.3).
  const headteacherPermissions = [
    "academics.configuration.read",
    "students.profile.read",
    "staff.profile.read",
    "staff.assignment.read",
    "attendance.register.read",
    "timetable.read",
    "assessments.read",
    "reports.dashboard.read",
    "reports.students.read",
    "reports.attendance.read",
    "reports.academics.read",
    "reports.staff.read",
  ];

  it("shows exactly the oversight sections and none of the operational ones", () => {
    const hrefs = getVisibleSchoolNavigationItems({ permissions: headteacherPermissions }).map(
      (item) => item.href,
    );

    expect(hrefs).toEqual([
      "/dashboard",
      "/students",
      "/academics",
      "/attendance",
      "/examinations",
      "/staff",
      "/timetable",
      "/reports",
    ]);
    for (const hidden of [
      "/registrar",
      "/finance",
      "/library",
      "/settings",
      "/student-transfers",
      "/admissions",
      "/student",
      "/parent",
    ]) {
      expect(hrefs).not.toContain(hidden);
    }
  });

  it("adds the Principal / Headteacher leadership link only for a resolved role context", () => {
    const context = parseSchoolRoleContext(
      {
        data: {
          school: {
            id: "school-1",
            name: "Authorized School",
            permissions: headteacherPermissions,
          },
          roles: [{ key: "principal_headteacher", scope: { type: "school" } }],
        },
      },
      "school-1",
    );

    expect(getLeadershipDashboardLinks(context)).toEqual([
      {
        role: "principal_headteacher",
        path: "/leadership/principal-headteacher",
        label: `${schoolLeadershipRoleLabels.principal_headteacher} dashboard`,
      },
    ]);
    expect(getLeadershipDashboardLinks({ status: "unavailable" })).toEqual([]);
    expect(getLeadershipDashboardLinks({ status: "loading" })).toEqual([]);
  });
});

describe("Teacher navigation scoping", () => {
  const teacherPermissions = [
    "staff.teaching.read",
    "academics.configuration.read",
    "timetable.read",
    "results.enter",
    "assessments.read",
    "attendance.register.read",
    "attendance.register.manage",
    "results.correct",
    "communication.notifications.read",
    "students.profile.read",
    "staff.profile.read",
    "school.profile.read",
  ];

  it("scopes navigation to only dashboard and teacher portal for pure teacher accounts", () => {
    const items = getVisibleSchoolNavigationItems({ permissions: teacherPermissions });
    const hrefs = items.map((item) => item.href);

    expect(hrefs).toEqual(["/dashboard", "/teacher"]);
    expect(hrefs).not.toContain("/academics");
    expect(hrefs).not.toContain("/examinations");
    expect(hrefs).not.toContain("/attendance");
    expect(hrefs).not.toContain("/students");
    expect(hrefs).not.toContain("/staff");
    expect(hrefs).not.toContain("/reports");
  });

  it("marks the active query section in WorkspaceNavigationLinks", () => {
    render(
      <MemoryRouter initialEntries={["/teacher?section=attendance"]}>
        <WorkspaceNavigationLinks
          ariaLabel="Teacher navigation"
          items={[
            { label: "Dashboard", href: "/teacher?section=dashboard", icon: LayoutDashboard },
            { label: "Attendance", href: "/teacher?section=attendance", icon: ClipboardCheck },
          ]}
        />
      </MemoryRouter>,
    );

    const attendanceLink = screen.getByRole("link", { name: "Attendance" });
    const dashboardLink = screen.getByRole("link", { name: "Dashboard" });

    expect(attendanceLink.className).toContain("bg-accent");
    expect(dashboardLink.className).not.toContain("bg-accent");
  });
});
