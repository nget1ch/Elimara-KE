import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LibrarianDashboardPage } from "./role-dashboards";

vi.mock("@/app/auth-provider", () => ({
  useAuth: () => ({
    school: { id: "school-1", name: "Authorized School", permissions: ["library.catalog.read"] },
  }),
}));
vi.mock("@/pages/library-page", () => ({
  LibraryPage: () => <p>Live library capability</p>,
}));

afterEach(() => cleanup());

function renderDashboard() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <LibrarianDashboardPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("Librarian dashboard", () => {
  it("describes the implemented library operations and links only to the Library page", () => {
    renderDashboard();
    expect(
      screen.getByText(
        /catalog, categories, physical copies, issuing, renewals, returns, reservations/,
      ),
    ).toBeTruthy();
    expect(screen.getByText("Live library capability")).toBeTruthy();
    const links = screen.getAllByRole("link").map((link) => link.getAttribute("href"));
    expect(links).toContain("/library");
    expect(links.filter((href) => href !== "/library")).toEqual([]);
  });

  it("no longer claims circulation is read-only and lists the real remaining gaps", () => {
    renderDashboard();
    expect(screen.queryByText(/read-only and has no circulation actions/)).toBeNull();
    expect(screen.queryByText(/circulation policy cannot be set from this portal/)).toBeNull();
    expect(screen.getByText(/reservations, circulation policy, and the loan summary/)).toBeTruthy();
    expect(screen.getByText(/no borrower name search/)).toBeTruthy();
    expect(screen.getByText(/no overdue-loan list/)).toBeTruthy();
    expect(screen.getByText(/No approved permission grant maps Library permissions/)).toBeTruthy();
  });
});
