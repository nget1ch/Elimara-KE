import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  PlatformAccessProvider,
  PlatformRoleRoute,
} from "@/components/superadmin/superadmin-access-gate";
import type { PlatformRole } from "@/lib/api/platform-types";
import { jsonResponse } from "@/test-utils/mock-response";
import { SuperadminShell } from "./superadmin-shell";

vi.mock("@/app/auth-provider", () => ({
  useAuth: () => ({
    logout: vi.fn(),
    user: { id: "operator-1", email: "operator@example.test" },
  }),
}));

function renderShellAt(
  path: string,
  role: PlatformRole,
  page = <p>Workspace content</p>,
  mfaStatus: Response = jsonResponse(200, {
    data: { enrolled: true, sessionVerified: true },
  }),
) {
  const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(mfaStatus);
  vi.stubGlobal("fetch", fetchMock);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter initialEntries={[path]}>
      <QueryClientProvider client={client}>
        <PlatformAccessProvider access={{ access: "platform", role }}>
          <Routes>
            <Route element={<SuperadminShell />} path="/superadmin">
              <Route element={page} index />
              <Route element={page} path="*" />
            </Route>
          </Routes>
        </PlatformAccessProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("SuperadminShell page title", () => {
  it.each([
    ["/superadmin", "Overview"],
    ["/superadmin/schools", "Schools"],
    ["/superadmin/schools/school-1", "Schools"],
    ["/superadmin/subscriptions", "Plans & subscriptions"],
    ["/superadmin/platform-users", "Platform Users"],
    ["/superadmin/audit-logs", "Audit logs"],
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

  it("shows verification required when the server says the session step-up expired", async () => {
    renderShellAt(
      "/superadmin",
      "PLATFORM_ADMINISTRATOR",
      <p>Workspace content</p>,
      jsonResponse(200, { data: { enrolled: true, sessionVerified: false } }),
    );

    expect(await screen.findByText("Verification required")).toBeTruthy();
    expect(screen.queryByText("MFA verified")).toBeNull();
  });

  it("shows verified only when the server reports a verified session", async () => {
    renderShellAt("/superadmin", "PLATFORM_ADMINISTRATOR");

    expect(await screen.findByText("MFA verified")).toBeTruthy();
  });

  it("does not claim MFA verification when status cannot be fetched", async () => {
    renderShellAt(
      "/superadmin",
      "PLATFORM_ADMINISTRATOR",
      <p>Workspace content</p>,
      jsonResponse(503, {
        error: { code: "SERVICE_UNAVAILABLE", message: "Unavailable" },
      }),
    );

    expect(await screen.findByText("MFA status unavailable")).toBeTruthy();
    expect(screen.queryByText("MFA verified")).toBeNull();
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
