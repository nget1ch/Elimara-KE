// apps/web/src/pages/library/dashboard.test.tsx
import { render, screen, waitFor } from "@testing-library/react";
import { expect, test } from "vitest";
import LibraryDashboard from "./dashboard";
import { AuthProvider } from "@/hooks/useAuth";

test("renders library dashboard cards when permission granted", async () => {
  render(
    <AuthProvider permissions={["library.dashboard.read"]}>
      <LibraryDashboard />
    </AuthProvider>
  );

  // loading skeleton first
  expect(screen.getByText(/Library Dashboard/i)).toBeTruthy();
  await waitFor(() => {
    expect(screen.getByText("Total Books")).toBeTruthy();
    expect(screen.getByText("120")).toBeTruthy(); // from mock data
  });
});

test("does not render when permission missing", () => {
  const { container } = render(
    <AuthProvider permissions={[]}>
      <LibraryDashboard />
    </AuthProvider>
  );
  expect(container.firstChild).toBeNull();
});
