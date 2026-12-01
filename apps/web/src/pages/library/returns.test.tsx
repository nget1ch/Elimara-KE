// apps/web/src/pages/library/returns.test.tsx
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { expect, test } from "vitest";
import LibraryReturns from "./returns";
import { AuthProvider } from "@/hooks/useAuth";

test("renders returns list and processes a return", async () => {
  render(
    <AuthProvider permissions={["library.returns.read", "library.returns.manage"]}>
      <LibraryReturns />
    </AuthProvider>
  );

  // Loading skeleton appears first
  expect(screen.getByText(/Returns Management/i)).toBeTruthy();
  await waitFor(() => {
    expect(screen.getByText(/The Great Gatsby/)).toBeTruthy();
  });

  const confirmBtn = screen.getAllByRole("button", { name: /Confirm/i })[0];
  fireEvent.click(confirmBtn);
  // After processing, item should disappear
  await waitFor(() => {
    expect(screen.queryByText(/The Great Gatsby/)).toBeNull();
  });
});

test("does not render without permission", () => {
  const { container } = render(
    <AuthProvider permissions={[]}>
      <LibraryReturns />
    </AuthProvider>
  );
  expect(container.firstChild).toBeNull();
});
