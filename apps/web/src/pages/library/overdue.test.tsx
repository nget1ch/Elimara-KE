// apps/web/src/pages/library/overdue.test.tsx
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import LibraryOverdue from "./overdue";
import { AuthContext } from "@/hooks/useAuth";

test("renders overdue list and allows mark contacted", async () => {
  render(
    <AuthContext.Provider
      value={{ user: null, permissions: ["library.overdue.read", "library.overdue.manage"] }}
    >
      <LibraryOverdue />
    </AuthContext.Provider>
  );

  // Header appears
  expect(screen.getByText(/Overdue Management/i)).toBeInTheDocument();

  // Wait for mock items to load
  await waitFor(() => {
    expect(screen.getByText(/1984 – John Doe/i)).toBeInTheDocument();
  });

  const btn = screen.getByRole("button", { name: /Mark Contacted/i });
  fireEvent.click(btn);
  // After marking, the item should disappear
  await waitFor(() => {
    expect(screen.queryByText(/1984 – John Doe/i)).toBeNull();
  });
});

test("does not render without read permission", () => {
  const { container } = render(
    <AuthContext.Provider value={{ user: null, permissions: [] }}>
      <LibraryOverdue />
    </AuthContext.Provider>
  );
  expect(container.firstChild).toBeNull();
});
