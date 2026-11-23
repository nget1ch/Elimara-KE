// apps/web/src/pages/library/dashboard.test.tsx
import { render, screen, waitFor } from "@testing-library/react";
import LibraryDashboard from "./dashboard";
import { AuthContext } from "@/hooks/useAuth";

test("renders library dashboard cards when permission granted", async () => {
  render(
    <AuthContext.Provider value={{ user: null, permissions: ["library.dashboard.read"] }}>
      <LibraryDashboard />
    </AuthContext.Provider>
  );

  // loading skeleton first
  expect(screen.getByText(/Library Dashboard/i)).toBeInTheDocument();
  await waitFor(() => {
    expect(screen.getByText("Total Books")).toBeInTheDocument();
    expect(screen.getByText("120")).toBeInTheDocument(); // from mock data
  });
});

test("does not render when permission missing", () => {
  const { container } = render(
    <AuthContext.Provider value={{ user: null, permissions: [] }}>
      <LibraryDashboard />
    </AuthContext.Provider>
  );
  expect(container.firstChild).toBeNull();
});
