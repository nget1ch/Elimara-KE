import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  PlatformAccessProvider,
  PlatformRoleRoute,
} from "@/components/superadmin/superadmin-access-gate";
import type { PlatformRole } from "@/lib/api/platform-types";
import { SuperadminShell } from "./superadmin-shell";

vi.mock("@/app/auth-provider", () => ({
  useAuth: () => ({
    logout: vi.fn(),
    user: { id: "operator-1", email: "operator@example.test" },
  }),
}));

function renderShellAt(path: string, role: PlatformRole, page = <p>Workspace content</p>) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <PlatformAccessProvider access={{ access: "platform", role }}>
        <Routes>
          <Route element={<SuperadminShell />} path="/superadmin">
            <Route element={page} index />
            <Route element={page} path="*" />
          </Route>
        </Routes>
      </PlatformAccessProvider>
    </MemoryRouter>,
  );
}

afterEach(cleanup);

describe("SuperadminShell page title", () => {
  it.each([
    ["/superadmin", "Overview"],
    ["/superadmin/schools", "Schools"],
    ["/superadmin/schools/school-1", "Schools"],
    ["/superadmin/subscriptions", "Plans & subscriptions"],
    ["/superadmin/platform-users", "Platform Users"],
    ["/superadmin/audit-logs", "Audit Logs"],
    ["/superadmin/security", "Security"],
  ])("titles %s as %s rather than always Overview", (path, title) => {
    renderShellAt(path, "PLATFORM_OWNER");

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(title);
  });

  it("titles an area the role cannot open by its own name", () => {
    renderShellAt("/superadmin/analytics", "PLATFORM_OWNER");

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Analytics");
  });

  it("does not crash for a role with no visible navigation", () => {
    renderShellAt("/superadmin", "PLATFORM_SUPPORT");

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Overview");
    expect(screen.getByText("Workspace content")).toBeTruthy();
  });

  it("falls back to a neutral title for an unknown platform path", () => {
    renderShellAt("/superadmin/unknown-area", "PLATFORM_OWNER");

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Platform console");
  });
});

describe("PlatformRoleRoute denial wording", () => {
  it("says an area with no supported roles is unavailable to everyone", () => {
    renderShellAt(
      "/superadmin/settings",
      "PLATFORM_OWNER",
      <PlatformRoleRoute allowedRoles={[]}>
        <p>Should not render</p>
      </PlatformRoleRoute>,
    );

    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("not available yet");
    expect(alert.textContent).not.toContain("your assigned role");
    expect(screen.queryByText("Should not render")).toBeNull();
  });

  it("keeps role wording when another role could open the area", () => {
    renderShellAt(
      "/superadmin/platform-users",
      "PLATFORM_ANALYST",
      <PlatformRoleRoute allowedRoles={["PLATFORM_OWNER"]}>
        <p>Should not render</p>
      </PlatformRoleRoute>,
    );

    expect(screen.getByRole("alert").textContent).toContain(
      "This platform area is not available for your assigned role.",
    );
  });
});
