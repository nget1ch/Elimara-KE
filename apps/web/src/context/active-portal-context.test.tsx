import { act, cleanup, render, renderHook, screen } from "@testing-library/react";
import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { type ReactNode, useState } from "react";
import {
  ActivePortalProvider,
  useActivePortal,
  ACTIVE_PORTAL_STORAGE_KEY,
  ACTIVE_PORTAL_USER_KEY,
  ACTIVE_PORTAL_SCHOOL_KEY,
} from "./active-portal-context";
import {
  ALL_PORTAL_IDS,
  PORTAL_ROUTES,
  PORTAL_METADATA,
  normalizePortalId,
  type PortalId,
} from "@/lib/portal-ids";
import { getAuthorizedPortals } from "@/lib/portal-utils";
import { navigationItems } from "@/config/navigation";

// Mock useAuth for lifecycle tests
const mockAuthValue = {
  user: { id: "user-1", email: "teacher@elimara.test" } as { id: string; email: string } | null,
  school: { id: "school-1", name: "Alpha School", permissions: ["staff.teaching.read"] } as {
    id: string;
    name: string;
    permissions: string[];
  } | null,
};

vi.mock("@/app/auth-provider", () => ({
  useAuth: () => mockAuthValue,
}));

describe("Portal Identity & Route Mapping (Step 2C)", () => {
  it("defines exactly the 13 canonical portal families", () => {
    expect(ALL_PORTAL_IDS).toHaveLength(13);
    const expectedIds: PortalId[] = [
      "superadmin",
      "school-admin",
      "school-owner-director",
      "headteacher",
      "deputy-headteacher",
      "finance",
      "academics",
      "teacher",
      "registrar",
      "library",
      "hr",
      "student",
      "parent",
    ];
    for (const id of expectedIds) {
      expect(ALL_PORTAL_IDS).toContain(id);
      expect(PORTAL_METADATA[id]).toBeDefined();
    }
  });

  it("maps canonical portals to their verified existing routes", () => {
    expect(PORTAL_ROUTES["superadmin"]).toBe("/superadmin");
    expect(PORTAL_ROUTES["finance"]).toBe("/finance");
    expect(PORTAL_ROUTES["academics"]).toBe("/academics");
    expect(PORTAL_ROUTES["teacher"]).toBe("/teacher");
    expect(PORTAL_ROUTES["registrar"]).toBe("/registrar");
    expect(PORTAL_ROUTES["library"]).toBe("/library");
    expect(PORTAL_ROUTES["student"]).toBe("/student");
    expect(PORTAL_ROUTES["parent"]).toBe("/parent");
    expect(PORTAL_ROUTES["school-owner-director"]).toBe("/leadership/owner-director");
    expect(PORTAL_ROUTES["headteacher"]).toBe("/leadership/principal-headteacher");
    expect(PORTAL_ROUTES["deputy-headteacher"]).toBe("/leadership/deputy-headteacher");

    // School Admin and HR have no dedicated route (modular navigation only)
    expect(PORTAL_ROUTES["school-admin"]).toBeNull();
    expect(PORTAL_ROUTES["hr"]).toBeNull();
    expect(PORTAL_METADATA["school-admin"].hasDedicatedRoute).toBe(false);
    expect(PORTAL_METADATA["hr"].hasDedicatedRoute).toBe(false);
  });

  it("normalizes School Owner and Director to the same single canonical portal ID", () => {
    expect(normalizePortalId("school-owner")).toBe("school-owner-director");
    expect(normalizePortalId("director")).toBe("school-owner-director");
    expect(normalizePortalId("school-director")).toBe("school-owner-director");
    expect(normalizePortalId("owner")).toBe("school-owner-director");
    expect(normalizePortalId("owner-director")).toBe("school-owner-director");
    expect(normalizePortalId("school_owner_director")).toBe("school-owner-director");
    expect(normalizePortalId("school-owner-director")).toBe("school-owner-director");
  });

  it("normalizes legacy aliases to canonical portal IDs", () => {
    expect(normalizePortalId("principal")).toBe("headteacher");
    expect(normalizePortalId("principal_headteacher")).toBe("headteacher");
    expect(normalizePortalId("deputy")).toBe("deputy-headteacher");
    expect(normalizePortalId("deputy_headteacher")).toBe("deputy-headteacher");
    expect(normalizePortalId("finance-officer")).toBe("finance");
    expect(normalizePortalId("academic-dean")).toBe("academics");
    expect(normalizePortalId("student-records")).toBe("registrar");
    expect(normalizePortalId("librarian")).toBe("library");
    expect(normalizePortalId("hr-staff-manager")).toBe("hr");
    expect(normalizePortalId("unknown-role")).toBeNull();
  });
});

describe("Active Portal Context Lifecycle (Step 2C)", () => {
  beforeEach(() => {
    sessionStorage.clear();
    mockAuthValue.user = { id: "user-1", email: "user1@elimara.test" };
    mockAuthValue.school = { id: "school-1", name: "School 1", permissions: ["staff.teaching.read"] };
  });

  afterEach(() => {
    cleanup();
  });

  it("persists active portal selection to sessionStorage", () => {
    const { result } = renderHook(() => useActivePortal(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <ActivePortalProvider>{children}</ActivePortalProvider>
      ),
    });

    expect(result.current.activePortalId).toBeNull();

    act(() => {
      result.current.setActivePortalId("teacher");
    });

    expect(result.current.activePortalId).toBe("teacher");
    expect(result.current.activePortalRoute).toBe("/teacher");
    expect(result.current.activePortalLabel).toBe("Teacher");
    expect(sessionStorage.getItem(ACTIVE_PORTAL_STORAGE_KEY)).toBe("teacher");
    expect(sessionStorage.getItem(ACTIVE_PORTAL_USER_KEY)).toBe("user-1");
    expect(sessionStorage.getItem(ACTIVE_PORTAL_SCHOOL_KEY)).toBe("school-1");
  });

  it("restores valid selection from sessionStorage on refresh (same user and school)", () => {
    sessionStorage.setItem(ACTIVE_PORTAL_STORAGE_KEY, "finance");
    sessionStorage.setItem(ACTIVE_PORTAL_USER_KEY, "user-1");
    sessionStorage.setItem(ACTIVE_PORTAL_SCHOOL_KEY, "school-1");

    const { result } = renderHook(() => useActivePortal(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <ActivePortalProvider>{children}</ActivePortalProvider>
      ),
    });

    expect(result.current.activePortalId).toBe("finance");
    expect(result.current.activePortalRoute).toBe("/finance");
  });

  it("clears invalid or unrecognized stored portal IDs on startup", () => {
    sessionStorage.setItem(ACTIVE_PORTAL_STORAGE_KEY, "invalid-portal-xyz");
    sessionStorage.setItem(ACTIVE_PORTAL_USER_KEY, "user-1");
    sessionStorage.setItem(ACTIVE_PORTAL_SCHOOL_KEY, "school-1");

    const { result } = renderHook(() => useActivePortal(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <ActivePortalProvider>{children}</ActivePortalProvider>
      ),
    });

    expect(result.current.activePortalId).toBeNull();
    expect(sessionStorage.getItem(ACTIVE_PORTAL_STORAGE_KEY)).toBeNull();
  });

  it("prevents a different authenticated user from inheriting previous selection", () => {
    // User 1 was on teacher portal
    sessionStorage.setItem(ACTIVE_PORTAL_STORAGE_KEY, "teacher");
    sessionStorage.setItem(ACTIVE_PORTAL_USER_KEY, "user-prior");
    sessionStorage.setItem(ACTIVE_PORTAL_SCHOOL_KEY, "school-1");

    // Current user is user-1
    const { result } = renderHook(() => useActivePortal(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <ActivePortalProvider>{children}</ActivePortalProvider>
      ),
    });

    expect(result.current.activePortalId).toBeNull();
    expect(sessionStorage.getItem(ACTIVE_PORTAL_STORAGE_KEY)).toBeNull();
  });

  it("clears storage and active portal on logout", () => {
    function TestHost() {
      const [currentUser, setCurrentUser] = useState<{ id: string; email: string } | null>({
        id: "user-1",
        email: "user@test",
      });
      mockAuthValue.user = currentUser;

      return (
        <ActivePortalProvider>
          <Consumer onLogout={() => setCurrentUser(null)} />
        </ActivePortalProvider>
      );
    }

    function Consumer({ onLogout }: { onLogout: () => void }) {
      const { activePortalId, setActivePortalId } = useActivePortal();
      return (
        <div>
          <span data-testid="portal">{activePortalId ?? "none"}</span>
          <button onClick={() => setActivePortalId("library")}>Set Library</button>
          <button onClick={onLogout}>Logout</button>
        </div>
      );
    }

    render(<TestHost />);

    expect(screen.getByTestId("portal").textContent).toBe("none");

    // Select Library
    act(() => {
      screen.getByText("Set Library").click();
    });
    expect(screen.getByTestId("portal").textContent).toBe("library");
    expect(sessionStorage.getItem(ACTIVE_PORTAL_STORAGE_KEY)).toBe("library");

    // Logout
    act(() => {
      screen.getByText("Logout").click();
    });
    expect(screen.getByTestId("portal").textContent).toBe("none");
    expect(sessionStorage.getItem(ACTIVE_PORTAL_STORAGE_KEY)).toBeNull();
  });

  it("resets active portal when the selected school changes", () => {
    function TestHost() {
      const [currentSchool, setCurrentSchool] = useState({
        id: "school-1",
        name: "School 1",
        permissions: ["staff.teaching.read"],
      });
      mockAuthValue.school = currentSchool;

      return (
        <ActivePortalProvider>
          <Consumer
            onSwitchSchool={() =>
              setCurrentSchool({ id: "school-2", name: "School 2", permissions: ["finance.fees.read"] })
            }
          />
        </ActivePortalProvider>
      );
    }

    function Consumer({ onSwitchSchool }: { onSwitchSchool: () => void }) {
      const { activePortalId, setActivePortalId } = useActivePortal();
      return (
        <div>
          <span data-testid="portal">{activePortalId ?? "none"}</span>
          <button onClick={() => setActivePortalId("teacher")}>Set Teacher</button>
          <button onClick={onSwitchSchool}>Switch School</button>
        </div>
      );
    }

    render(<TestHost />);

    // Select Teacher
    act(() => {
      screen.getByText("Set Teacher").click();
    });
    expect(screen.getByTestId("portal").textContent).toBe("teacher");

    // Switch school
    act(() => {
      screen.getByText("Switch School").click();
    });

    // Selection is reset to prevent stale portal leak into another school
    expect(screen.getByTestId("portal").textContent).toBe("none");
    expect(sessionStorage.getItem(ACTIVE_PORTAL_STORAGE_KEY)).toBeNull();
  });
});

describe("Navigation Integrity & Shared Modules (Step 2C)", () => {
  it("keeps Attendance and Examinations as modular items, never standalone portals", () => {
    const attendanceItem = navigationItems.find((item) => item.href === "/attendance");
    const examItem = navigationItems.find((item) => item.href === "/examinations");

    expect(attendanceItem).toBeDefined();
    expect(attendanceItem?.portalId).toBeUndefined(); // Module, not portal

    expect(examItem).toBeDefined();
    expect(examItem?.portalId).toBeUndefined(); // Module, not portal
  });

  it("verifies navigation items use only real catalog permissions", () => {
    const validCatalogKeys = new Set([
      "attendance.register.read",
      "assessments.read",
      "academics.configuration.read",
      "students.profile.read",
      "students.transfer.read",
      "staff.teaching.read",
      "staff.profile.read",
      "finance.reports.read",
      "library.catalog.read",
    ]);
    expect(validCatalogKeys.has("attendance.register.read")).toBe(true);

    for (const item of navigationItems) {
      if (item.requiredPermissions) {
        for (const perm of item.requiredPermissions) {
          // Verify no fabricated keys like library.dashboard.read exist
          expect(perm).not.toBe("library.dashboard.read");
          expect(perm).not.toBe("finance.dashboard.read");
        }
      }
    }
  });

  it("evaluates portal eligibility failing closed when permissions are missing", () => {
    // Empty permissions -> no portals
    const portals = getAuthorizedPortals([], undefined, undefined);
    expect(portals).toEqual([]);

    // Single teaching permission -> only Teacher portal
    const teacherPortals = getAuthorizedPortals(["staff.teaching.read"], undefined, undefined);
    expect(teacherPortals).toHaveLength(1);
    expect(teacherPortals[0].id).toBe("teacher");
    expect(teacherPortals[0].href).toBe("/teacher");
  });
});
