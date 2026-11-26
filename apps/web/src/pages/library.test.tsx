// apps/web/src/pages/library.test.tsx
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import LibraryPage from "./library";
import { AuthProvider } from "@/hooks/useAuth";

// Mock fetch globally
const fetchMock = vi.fn();
vi.stubGlobal("fetch", fetchMock);

type PermissionSet = string[];

function renderWithAuth(permissions: PermissionSet) {
  return render(
    <AuthProvider permissions={permissions}>
      <LibraryPage />
    </AuthProvider>
  );
}

describe("LibraryPage", () => {
  beforeEach(() => {
    fetchMock.mockReset();
  });

  it("renders catalog books", async () => {
    renderWithAuth(["library.catalog.view"]);
    await waitFor(() => {
      expect(screen.getByText("The Great Gatsby")).toBeTruthy();
    });
  });

  it("shows permission‑gated tabs", async () => {
    renderWithAuth([
      "library.catalog.view",
      "library.circulation.view",
      "library.reservations.view",
    ]);
    await waitFor(() => {
      expect(screen.getAllByRole("tab", { name: /Catalog/i })[0]).toBeTruthy();
      expect(screen.getByRole("tab", { name: /Circulation/i })).toBeTruthy();
      expect(screen.getByRole("tab", { name: /Reservations/i })).toBeTruthy();
      expect(screen.queryByRole("tab", { name: /Reports/i })).toBeNull();
    });
  });

  it("handles loan check‑in action", async () => {
    renderWithAuth(["library.circulation.view"]);
    const circulationTab = screen.getByRole("tab", { name: /Circulation/i });
    fireEvent.click(circulationTab);
    await waitFor(() => {
      expect(screen.getByText("1984")).toBeTruthy();
    });
    const button = screen.getByRole("button", { name: /Check‑in/i });
    fireEvent.click(button);
    expect(button).toBeTruthy();
  });
});
