// apps/web/src/pages/library/returns.test.tsx
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import LibraryReturns from "./returns";
import { AuthContext } from "@/hooks/useAuth";

test("renders returns list and processes a return", async () => {
  render(
    <AuthContext.Provider value={{ user: null, permissions: ["library.returns.read", "library.returns.manage"] }}>
      <LibraryReturns />
    </AuthContext.Provider>
  );

  // Loading skeleton appears first
  expect(screen.getByText(/Returns Management/i)).toBeInTheDocument();
  await waitFor(() => {
    expect(screen.getByText(/The Great Gatsby/)).toBeInTheDocument();
  });

  const confirmBtn = screen.getAllByRole("button", { name: /Confirm/i })[0];
  fireEvent.click(confirmBtn);
  // After processing, item should disappear
  await waitFor(() => {
    expect(screen.queryByText(/The Great Gatsby/)).not.toBeInTheDocument();
  });
});

test("does not render without permission", () => {
  const { container } = render(
    <AuthContext.Provider value={{ user: null, permissions: [] }}>
      <LibraryReturns />
    </AuthContext.Provider>
  );
  expect(container.firstChild).toBeNull();
});
