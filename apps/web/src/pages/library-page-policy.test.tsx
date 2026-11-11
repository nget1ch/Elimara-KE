import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getVisibleSchoolNavigationItems } from "@/config/navigation";
import { jsonResponse } from "@/test-utils/mock-response";
import { LibraryPage } from "./library-page";

const { useAuthMock } = vi.hoisted(() => ({
  useAuthMock: vi.fn(() => ({
    school: { id: "school-1", name: "Authorized School", permissions: [] as string[] },
  })),
}));
vi.mock("@/app/auth-provider", () => ({ useAuth: useAuthMock }));

const fetchMock = vi.fn<typeof fetch>();
const everyLibraryPermissionExceptPolicy = [
  "library.catalog.read",
  "library.catalog.manage",
  "library.loans.read",
  "library.loans.manage",
  "library.reservations.read",
  "library.reservations.manage",
  "library.reports.read",
];

function withPermissions(permissions: string[]) {
  useAuthMock.mockReturnValue({
    school: { id: "school-1", name: "Authorized School", permissions },
  });
}

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <LibraryPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function policyRequests() {
  return fetchMock.mock.calls.filter(([input]) => String(input).includes("/library/policy"));
}

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation((input) => {
    const url = String(input);
    if (url.endsWith("/library/policy")) {
      return Promise.resolve(
        jsonResponse(200, {
          data: {
            loanPeriodDays: 14,
            maxActiveLoans: 3,
            maxRenewals: 1,
            reservationHoldDays: 2,
            updatedAt: "2026-10-20T10:00:00.000Z",
          },
        }),
      );
    }
    if (url.includes("/library/reports/loans")) {
      return Promise.resolve(
        jsonResponse(200, { data: { checkedOut: 0, active: 0, returned: 0, overdue: 0 } }),
      );
    }
    return Promise.resolve(
      jsonResponse(200, { data: [], meta: { limit: 25, offset: 0, total: 0 } }),
    );
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Library page circulation-policy gating", () => {
  it("hides the policy panel and never requests the policy without library.policy.manage", async () => {
    withPermissions(everyLibraryPermissionExceptPolicy);
    renderPage();
    expect(await screen.findByText("Book catalog")).toBeTruthy();
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(screen.queryByText("Circulation policy")).toBeNull();
    expect(screen.queryByRole("button", { name: /policy/i })).toBeNull();
    expect(policyRequests()).toHaveLength(0);
  });

  it("shows the policy panel and its controls with library.policy.manage", async () => {
    withPermissions([...everyLibraryPermissionExceptPolicy, "library.policy.manage"]);
    renderPage();
    expect(await screen.findByRole("button", { name: "Edit policy" })).toBeTruthy();
    expect(screen.getByText("Circulation policy")).toBeTruthy();
    expect(policyRequests().length).toBeGreaterThan(0);
  });

  it("opens the Library page and navigation entry for a policy-only permission set", async () => {
    withPermissions(["library.policy.manage"]);
    renderPage();
    expect(await screen.findByRole("button", { name: "Edit policy" })).toBeTruthy();
    expect(screen.queryByText("Library access unavailable")).toBeNull();
    expect(screen.queryByText("Book catalog")).toBeNull();
    expect(
      getVisibleSchoolNavigationItems({ permissions: ["library.policy.manage"] }).map(
        (item) => item.href,
      ),
    ).toEqual(["/dashboard", "/library"]);
  });
});
