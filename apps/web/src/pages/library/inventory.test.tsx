// apps/web/src/pages/library/inventory.test.tsx
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import LibraryInventory from "./inventory";
import { AuthContext } from "@/hooks/useAuth";

test("renders inventory list with permission", async () => {
  render(
    <AuthContext.Provider value={{ user: null, permissions: ["library.inventory.read", "library.inventory.manage"] }}>
      <LibraryInventory />
    </AuthContext.Provider>
  );

  // loading skeleton first
  expect(screen.getByText(/Book Inventory/i)).toBeInTheDocument();
  await waitFor(() => {
    expect(screen.getByText(/The Great Gatsby/)).toBeInTheDocument();
  });

  // click mark lost button
  const markLost = screen.getAllByRole("button", { name: /Mark Lost/i })[0];
  fireEvent.click(markLost);
  expect(screen.getAllByText(/lost/i)[0]).toBeInTheDocument();
});

test("does not render without permission", () => {
  const { container } = render(
    <AuthContext.Provider value={{ user: null, permissions: [] }}>
      <LibraryInventory />
    </AuthContext.Provider>
  );
  expect(container.firstChild).toBeNull();
});
