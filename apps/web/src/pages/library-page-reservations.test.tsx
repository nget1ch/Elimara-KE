import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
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
const allLibraryPermissions = [
  "library.catalog.read",
  "library.catalog.manage",
  "library.loans.read",
  "library.loans.manage",
  "library.reservations.read",
  "library.reservations.manage",
  "library.policy.manage",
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

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation((input) =>
    Promise.resolve(
      String(input).includes("/library/reservations?")
        ? jsonResponse(200, { data: [], meta: { limit: 25, offset: 0, total: 0 } })
        : jsonResponse(404, { error: { code: "UNEXPECTED", message: String(input) } }),
    ),
  );
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Library portal reservations and navigation", () => {
  it("opens the Library page for a reservations-only permission set", async () => {
    withPermissions(["library.reservations.read"]);
    renderPage();
    expect(await screen.findByText("No reservations")).toBeTruthy();
    expect(screen.queryByText("Library access unavailable")).toBeNull();
    expect(screen.queryByText("Book catalog")).toBeNull();
    expect(screen.queryByRole("button", { name: "Reserve a book" })).toBeNull();
    const requested = fetchMock.mock.calls.map(([input]) => String(input));
    expect(requested.every((url) => url.includes("/library/reservations"))).toBe(true);
  });

  it("hides reservations without a reservation permission", async () => {
    withPermissions(["library.catalog.read"]);
    fetchMock.mockImplementation(() =>
      Promise.resolve(jsonResponse(200, { data: [], meta: { limit: 25, offset: 0, total: 0 } })),
    );
    renderPage();
    expect(await screen.findByText("Book catalog")).toBeTruthy();
    expect(screen.queryByText("Reservations")).toBeNull();
    expect(
      fetchMock.mock.calls.some(([input]) => String(input).includes("/library/reservations")),
    ).toBe(false);
  });

  it("shows the Library navigation entry for reservation permissions", () => {
    for (const permission of ["library.reservations.read", "library.reservations.manage"]) {
      const hrefs = getVisibleSchoolNavigationItems({ permissions: [permission] }).map(
        (item) => item.href,
      );
      expect(hrefs).toContain("/library");
    }
  });

  it("exposes no Finance, HR, admissions or other school modules to Library-only permissions", () => {
    const hrefs = getVisibleSchoolNavigationItems({ permissions: allLibraryPermissions }).map(
      (item) => item.href,
    );
    expect(hrefs).toEqual(["/dashboard", "/library"]);
  });
});
