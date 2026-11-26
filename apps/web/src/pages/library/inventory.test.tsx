// apps/web/src/pages/library/inventory.test.tsx
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { expect, test } from "vitest";
import LibraryInventory from "./inventory";
import { AuthProvider } from "@/hooks/useAuth";

test("renders inventory list with permission", async () => {
  render(
    <AuthProvider permissions={["library.inventory.read", "library.inventory.manage"]}>
      <LibraryInventory />
    </AuthProvider>
  );

  // loading skeleton first
  expect(screen.getByText(/Book Inventory/i)).toBeTruthy();
  await waitFor(() => {
    expect(screen.getByText(/The Great Gatsby/)).toBeTruthy();
  });

  // click mark lost button
  const markLost = screen.getAllByRole("button", { name: /Mark Lost/i })[0];
  fireEvent.click(markLost);
  expect(screen.getAllByText(/lost/i)[0]).toBeTruthy();
});

test("does not render without permission", () => {
  const { container } = render(
    <AuthProvider permissions={[]}>
      <LibraryInventory />
    </AuthProvider>
  );
  expect(container.firstChild).toBeNull();
});
