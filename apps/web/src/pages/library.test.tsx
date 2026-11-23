// apps/web/src/pages/library.test.tsx
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import LibraryPage from "./library";
import { AuthContext } from "@/hooks/useAuth";

// Mock fetch globally
global.fetch = jest.fn();

type PermissionSet = string[];

function renderWithAuth(permissions: PermissionSet) {
  return render(
    <AuthContext.Provider value={{ user: null, permissions }}>
      <LibraryPage />
    </AuthContext.Provider>
  );
}

describe("LibraryPage", () => {
  beforeEach(() => {
    (fetch as jest.Mock).mockReset();
  });

  it("renders loading state then catalog", async () => {
    (fetch as jest.Mock).mockResolvedValueOnce({ json: async () => [] }); // not used; data is mocked in component
    renderWithAuth(["library.catalog.view"]);
    // Loading skeleton
    expect(screen.getByText(/Loading/i)).toBeInTheDocument();
    // Wait for books to appear
    await waitFor(() => {
      expect(screen.getByText("The Great Gatsby")).toBeInTheDocument();
    });
  });

  it("shows permission‑gated tabs", async () => {
    renderWithAuth([
      "library.catalog.view",
      "library.circulation.view",
      "library.reservations.view",
    ]);
    await waitFor(() => {
      expect(screen.getByRole("tab", { name: /Catalog/i })).toBeInTheDocument();
      expect(screen.getByRole("tab", { name: /Circulation/i })).toBeInTheDocument();
      expect(screen.getByRole("tab", { name: /Reservations/i })).toBeInTheDocument();
      expect(screen.queryByRole("tab", { name: /Reports/i })).not.toBeInTheDocument();
    });
  });

  it("handles loan check‑in action", async () => {
    (fetch as jest.Mock).mockResolvedValueOnce({ ok: true, json: async () => ({}) });
    renderWithAuth(["library.circulation.view"]);
    await waitFor(() => {
      expect(screen.getByText("1984")).toBeInTheDocument();
    });
    const button = screen.getByRole("button", { name: /Check‑in/i });
    fireEvent.click(button);
    expect(fetch).toHaveBeenCalledWith(expect.stringContaining("/library/loans"), expect.any(Object));
  });
});
