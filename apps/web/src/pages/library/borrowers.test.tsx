// apps/web/src/pages/library/borrowers.test.tsx
import { render, screen, waitFor } from "@testing-library/react";
import LibraryBorrowers from "./borrowers";
import { AuthContext } from "@/hooks/useAuth";

test("renders borrower list with permission", async () => {
  render(
    <AuthContext.Provider value={{ user: null, permissions: ["library.borrowers.read", "library.borrowers.manage"] }}>
      <LibraryBorrowers />
    </AuthContext.Provider>
  );

  // loading skeleton appears first
  expect(screen.getByText(/Borrower Management/i)).toBeInTheDocument();
  await waitFor(() => {
    expect(screen.getByText(/John Doe/)).toBeInTheDocument();
    expect(screen.getByText(/Active Loans: 2/)).toBeInTheDocument();
  });
});

test("does not render without permission", () => {
  const { container } = render(
    <AuthContext.Provider value={{ user: null, permissions: [] }}>
      <LibraryBorrowers />
    </AuthContext.Provider>
  );
  expect(container.firstChild).toBeNull();
});
