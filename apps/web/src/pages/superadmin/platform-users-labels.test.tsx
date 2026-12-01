import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SuperadminShell } from "@/components/layout/superadmin-shell";
import { PlatformAccessProvider } from "@/components/superadmin/superadmin-access-gate";
import type { PlatformRole } from "@/lib/api/platform-types";
import { jsonResponse } from "@/test-utils/mock-response";
import { PlatformUsersPage } from "./platform-users-page";

vi.mock("@/app/auth-provider", () => ({
  useAuth: () => ({
    logout: vi.fn(),
    user: { id: "operator-1", email: "operator@example.test" },
  }),
}));

const fetchMock = vi.fn<typeof fetch>();

function directoryRow(
  userId: string,
  role: PlatformRole | null,
  assignmentStatus: "ACTIVE" | "INACTIVE" | "REVOKED" | "UNMAPPED",
  accountStatus = "ACTIVE",
) {
  return {
    userId,
    role,
    assignmentStatus,
    accountStatus,
    grantedAt: "2026-10-24T10:00:00.000Z",
    revokedAt: assignmentStatus === "REVOKED" ? "2026-10-25T10:00:00.000Z" : null,
    email: `${userId}@example.test`,
    mfaEnrolled: true,
  };
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Platform Users readable labels", () => {
  it("shows role display names with identifiers, readable statuses, and a status legend", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, {
        data: [
          directoryRow("owner-1", "PLATFORM_OWNER", "ACTIVE"),
          directoryRow("legacy-1", null, "UNMAPPED"),
          directoryRow("revoked-1", "PLATFORM_ANALYST", "REVOKED", "SUSPENDED"),
        ],
        meta: { limit: 25, offset: 0, total: 3 },
      }),
    );
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <MemoryRouter>
        <QueryClientProvider client={client}>
          <PlatformAccessProvider access={{ access: "platform", role: "PLATFORM_OWNER" }}>
            <PlatformUsersPage />
          </PlatformAccessProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    );

    const table = await screen.findByRole("table", {
      name: "Server-filtered platform assignment directory",
    });
    const ownerRow = within(table).getByText("owner-1").closest("tr");
    const legacyRow = within(table).getByText("legacy-1").closest("tr");
    const revokedRow = within(table).getByText("revoked-1").closest("tr");
    if (!ownerRow || !legacyRow || !revokedRow) throw new Error("Expected directory rows.");

    expect(within(ownerRow).getByText("Platform Owner")).toBeTruthy();
    expect(within(ownerRow).getByText("PLATFORM_OWNER")).toBeTruthy();
    expect(within(ownerRow).getAllByText("Active")).toHaveLength(2);
    expect(within(legacyRow).getByText("Unmapped role")).toBeTruthy();
    expect(within(legacyRow).getByText("Unmapped")).toBeTruthy();
    expect(within(revokedRow).getByText("Revoked")).toBeTruthy();
    expect(within(revokedRow).getByText("Suspended")).toBeTruthy();

    const legendToggle = screen.getByText("What the statuses mean");
    fireEvent.click(legendToggle);
    const legend = legendToggle.closest("details");
    if (!legend) throw new Error("Expected the status legend.");
    expect(legend.textContent).toContain("active but has no recognized fixed role");
    expect(legend.textContent).toContain("Account status is the user's global account state");
  });

  it("omits the legend when there are no visible rows", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, { data: [], meta: { limit: 25, offset: 0, total: 0 } }),
    );
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <MemoryRouter>
        <QueryClientProvider client={client}>
          <PlatformAccessProvider access={{ access: "platform", role: "PLATFORM_OWNER" }}>
            <PlatformUsersPage />
          </PlatformAccessProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText("No platform users")).toBeTruthy();
    expect(screen.queryByText("What the statuses mean")).toBeNull();
  });

  it.each([
    ["PLATFORM_OWNER", "including email and MFA enrollment"],
    ["PLATFORM_ADMINISTRATOR", "Only Analyst assignments are returned"],
    [
      "PLATFORM_SECURITY_ADMINISTRATOR",
      "minimized fields: MFA enrollment is included and email is not",
    ],
  ] as const)("explains the server-applied directory scope for %s", async (role, scope) => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, { data: [], meta: { limit: 25, offset: 0, total: 0 } }),
    );
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <MemoryRouter>
        <QueryClientProvider client={client}>
          <PlatformAccessProvider access={{ access: "platform", role }}>
            <PlatformUsersPage />
          </PlatformAccessProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    );

    await screen.findByText("No platform users");
    expect(screen.getByText(new RegExp(scope))).toBeTruthy();
  });
});

describe("Superadmin shell role indicator", () => {
  it.each([
    ["PLATFORM_OWNER", "Platform Owner"],
    ["PLATFORM_SECURITY_ADMINISTRATOR", "Platform Security Administrator"],
    ["PLATFORM_ANALYST", "Platform Analyst"],
  ] as const)("shows the signed-in operator's %s role by display name", (role, label) => {
    // The shell reads platform MFA status through TanStack Query.
    fetchMock.mockResolvedValue(
      jsonResponse(200, { data: { enrolled: true, sessionVerified: true } }),
    );
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <MemoryRouter initialEntries={["/superadmin"]}>
        <QueryClientProvider client={client}>
          <PlatformAccessProvider access={{ access: "platform", role }}>
            <Routes>
              <Route element={<SuperadminShell />} path="/superadmin">
                <Route element={<p>Workspace content</p>} index />
              </Route>
            </Routes>
          </PlatformAccessProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    );

    const indicators = screen.getAllByText(label);
    expect(indicators.length).toBeGreaterThan(0);
    expect(indicators[0]?.textContent).toBe(`Signed in as ${label}`);
  });
});
