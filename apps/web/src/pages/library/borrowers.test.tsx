// apps/web/src/pages/library/borrowers.test.tsx
import { render, screen, waitFor } from "@testing-library/react";
import { expect, test } from "vitest";
import LibraryBorrowers from "./borrowers";
import { AuthProvider } from "@/hooks/useAuth";

test("renders borrower list with permission", async () => {
  render(
    <AuthProvider permissions={["library.borrowers.read", "library.borrowers.manage"]}>
      <LibraryBorrowers />
    </AuthProvider>
  );

  // loading skeleton appears first
  expect(screen.getByText(/Borrower Management/i)).toBeTruthy();
  await waitFor(() => {
    expect(screen.getByText(/John Doe/)).toBeTruthy();
    expect(screen.getByText(/Active Loans: 2/)).toBeTruthy();
  });
});

test("does not render without permission", () => {
  const { container } = render(
    <AuthProvider permissions={[]}>
      <LibraryBorrowers />
    </AuthProvider>
  );
  expect(container.firstChild).toBeNull();
});
