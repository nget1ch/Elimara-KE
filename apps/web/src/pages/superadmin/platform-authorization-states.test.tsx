import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/app/auth-provider";
import {
  PlatformAccessProvider,
  SuperadminAccessGate,
} from "@/components/superadmin/superadmin-access-gate";
import type { PlatformRole } from "@/lib/api/platform-types";
import { jsonResponse, noContentResponse } from "@/test-utils/mock-response";
import { PlatformAuditPage } from "./platform-audit-page";
import { PlatformPlansPage } from "./platform-plans-page";
import { PlatformSecurityPage } from "./platform-security-page";
import { PlatformUsersPage } from "./platform-users-page";
import { SuperadminOverviewPage } from "./superadmin-overview-page";
import { SuperadminSchoolsPage } from "./superadmin-schools-page";

const fetchMock = vi.fn<typeof fetch>();

function forbidden(code = "FORBIDDEN") {
  return jsonResponse(403, {
    error: { code, message: "You are not authorized to perform this action." },
  });
}

function renderPage(page: ReactNode, role: PlatformRole = "PLATFORM_OWNER") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <PlatformAccessProvider access={{ access: "platform", role }}>
          {page}
        </PlatformAccessProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Superadmin pages under server-side authorization denial", () => {
  it.each([
    ["Overview", <SuperadminOverviewPage key="overview" />],
    ["Schools", <SuperadminSchoolsPage key="schools" />],
    ["Plans & subscriptions", <PlatformPlansPage key="plans" />],
    ["Audit Logs", <PlatformAuditPage key="audit" />],
    ["Platform Users", <PlatformUsersPage key="users" />],
    ["Security", <PlatformSecurityPage key="security" />],
  ])("%s explains a 403 role denial without offering a retry", async (_name, page) => {
    fetchMock.mockImplementation(async () => forbidden());

    renderPage(page);

    expect((await screen.findAllByText("Not available for your role")).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
    expect(
      screen.queryByText("This information could not be loaded. Please try again."),
    ).toBeNull();
    for (const call of fetchMock.mock.calls) {
      expect(call[1]?.method ?? "GET").toBe("GET");
    }
  });

  it("still offers a retry when the failure is not an authorization decision", async () => {
    fetchMock.mockImplementation(async () =>
      jsonResponse(500, { error: { code: "INTERNAL", message: "Unexpected failure" } }),
    );

    renderPage(<PlatformUsersPage />);

    expect(await screen.findByRole("button", { name: "Retry" })).toBeTruthy();
    expect(screen.queryByText("Not available for your role")).toBeNull();
  });
});

describe("expired MFA step-up while using a Superadmin page", () => {
  it("opens the MFA flow, verifies with the existing endpoint, and returns to the page", async () => {
    let mfaVerified = false;
    let protectedPageLoadedAfterVerification = false;
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/auth/me")) {
        return jsonResponse(200, {
          data: { user: { id: "operator-1", email: "operator@example.test" } },
        });
      }
      if (url.endsWith("/auth/schools")) return jsonResponse(200, { data: [] });
      if (url.endsWith("/platform/access")) {
        return jsonResponse(200, { data: { access: "platform", role: "PLATFORM_OWNER" } });
      }
      if (url.includes("/platform/admins")) {
        if (mfaVerified) {
          protectedPageLoadedAfterVerification = true;
          return jsonResponse(200, { data: [], meta: { limit: 25, offset: 0, total: 0 } });
        }
        return forbidden("PLATFORM_MFA_REQUIRED");
      }
      if (url.endsWith("/platform/mfa/status")) {
        return jsonResponse(200, { data: { enrolled: true, sessionVerified: mfaVerified } });
      }
      if (url.endsWith("/platform/mfa/verify") && init?.method === "POST") {
        expect(JSON.parse(String(init.body))).toEqual({ code: "654321" });
        mfaVerified = true;
        return noContentResponse();
      }
      throw new Error(`Unexpected endpoint: ${url}`);
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <MemoryRouter initialEntries={["/superadmin"]}>
        <QueryClientProvider client={client}>
          <AuthProvider>
            <Routes>
              <Route element={<SuperadminAccessGate />} path="/superadmin">
                <Route element={<PlatformUsersPage />} index />
                <Route element={<PlatformSecurityPage />} path="security" />
              </Route>
            </Routes>
          </AuthProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText("Verification required")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Verify now" }));

    expect(await screen.findByText("Verify your authenticator")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Six-digit authenticator code"), {
      target: { value: "654321" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Verify and continue" }));

    expect(await screen.findByText("Platform Users")).toBeTruthy();
    await waitFor(() => {
      expect(protectedPageLoadedAfterVerification).toBe(true);
      expect(
        fetchMock.mock.calls.some(([input]) => String(input).endsWith("/platform/mfa/verify")),
      ).toBe(true);
    });
  });
});

describe("account without any platform assignment", () => {
  it("explains missing platform access instead of an MFA problem, without a retry", async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/auth/me")) {
        return jsonResponse(200, {
          data: { user: { id: "school-admin-1", email: "admin@school.test" } },
        });
      }
      if (url.endsWith("/auth/schools")) return jsonResponse(200, { data: [] });
      if (url.endsWith("/platform/access") || url.endsWith("/platform/mfa/status")) {
        return forbidden();
      }
      throw new Error(`Unexpected endpoint: ${url}`);
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <MemoryRouter initialEntries={["/superadmin"]}>
        <QueryClientProvider client={client}>
          <AuthProvider>
            <Routes>
              <Route element={<SuperadminAccessGate />} path="/superadmin">
                <Route element={<p>Protected platform page</p>} index />
              </Route>
            </Routes>
          </AuthProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    );

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("This account does not have platform access.");
    expect(alert.textContent).toContain("school membership does not grant it");
    expect(screen.queryByText(/Self-service platform MFA is unavailable/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Retry access check" })).toBeNull();
    expect(screen.getByRole("link", { name: "Return to school workspace" })).toBeTruthy();
    expect(screen.queryByText("Protected platform page")).toBeNull();
  });

  it("keeps a retry when the MFA status check fails for a non-authorization reason", async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/auth/me")) {
        return jsonResponse(200, {
          data: { user: { id: "operator-1", email: "operator@example.test" } },
        });
      }
      if (url.endsWith("/auth/schools")) return jsonResponse(200, { data: [] });
      if (url.endsWith("/platform/access")) return forbidden();
      if (url.endsWith("/platform/mfa/status")) {
        return jsonResponse(503, { error: { code: "UNAVAILABLE", message: "Unavailable." } });
      }
      throw new Error(`Unexpected endpoint: ${url}`);
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <MemoryRouter initialEntries={["/superadmin"]}>
        <QueryClientProvider client={client}>
          <AuthProvider>
            <Routes>
              <Route element={<SuperadminAccessGate />} path="/superadmin">
                <Route element={<p>Protected platform page</p>} index />
              </Route>
            </Routes>
          </AuthProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText(/Self-service platform MFA is unavailable/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Retry access check" })).toBeTruthy();
  });
});
