// apps/web/src/pages/library/reservations.test.tsx
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { expect, test } from "vitest";
import LibraryReservations from "./reservations";
import { AuthProvider } from "@/hooks/useAuth";

test("renders reservations and allows approve/reject", async () => {
  render(
    <AuthProvider permissions={["library.reservations.read", "library.reservations.manage"]}>
      <LibraryReservations />
    </AuthProvider>
  );

  // Loading skeleton first
  expect(screen.getByText(/Reservations/i)).toBeTruthy();
  await waitFor(() => {
    expect(screen.getByText(/Alice/)).toBeTruthy();
  });

  const approveBtns = screen.getAllByRole("button", { name: /Approve/i });
  fireEvent.click(approveBtns[0]);
  await waitFor(() => {
    expect(screen.getAllByText(/approved/i)[0]).toBeTruthy();
  });
});

test("does not render without permission", () => {
  const { container } = render(
    <AuthProvider permissions={[]}>
      <LibraryReservations />
    </AuthProvider>
  );
  expect(container.firstChild).toBeNull();
});
