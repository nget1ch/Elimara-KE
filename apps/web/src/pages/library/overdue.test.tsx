// apps/web/src/pages/library/overdue.test.tsx
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { expect, test } from "vitest";
import LibraryOverdue from "./overdue";
import { AuthProvider } from "@/hooks/useAuth";

test("renders overdue list and allows mark contacted", async () => {
  render(
    <AuthProvider permissions={["library.overdue.read", "library.overdue.manage"]}>
      <LibraryOverdue />
    </AuthProvider>
  );

  // Header appears
  expect(screen.getByText(/Overdue Management/i)).toBeTruthy();

  // Wait for mock items to load
  await waitFor(() => {
    expect(screen.getByText(/1984 – John Doe/i)).toBeTruthy();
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
    <AuthProvider permissions={[]}>
      <LibraryOverdue />
    </AuthProvider>
  );
  expect(container.firstChild).toBeNull();
});
