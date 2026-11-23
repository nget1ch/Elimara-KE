// apps/web/src/pages/library/reservations.test.tsx
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import LibraryReservations from "./reservations";
import { AuthContext } from "@/hooks/useAuth";

test("renders reservations and allows approve/reject", async () => {
  render(
    <AuthContext.Provider value={{ user: null, permissions: ["library.reservations.read", "library.reservations.manage"] }}>
      <LibraryReservations />
    </AuthContext.Provider>
  );

  // Loading skeleton first
  expect(screen.getByText(/Reservations/i)).toBeInTheDocument();
  await waitFor(() => {
    expect(screen.getByText(/Alice/)).toBeInTheDocument();
  });

  const approveBtn = screen.getByRole("button", { name: /Approve/i });
  fireEvent.click(approveBtn);
  await waitFor(() => {
    expect(screen.getByText(/approved/i)).toBeInTheDocument();
  });
});

test("does not render without permission", () => {
  const { container } = render(
    <AuthContext.Provider value={{ user: null, permissions: [] }}>
      <LibraryReservations />
    </AuthContext.Provider>
  );
  expect(container.firstChild).toBeNull();
});
