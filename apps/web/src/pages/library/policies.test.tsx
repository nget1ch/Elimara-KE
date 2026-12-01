// apps/web/src/pages/library/policies.test.tsx
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { expect, test } from "vitest";
import LibraryPolicies from "./policies";
import { AuthProvider } from "@/hooks/useAuth";

test("renders policy form with permission and allows edit", async () => {
  render(
    <AuthProvider permissions={["library.policies.read", "library.policies.manage"]}>
      <LibraryPolicies />
    </AuthProvider>
  );

  // Header appears immediately
  expect(screen.getByText(/Library Policies/i)).toBeTruthy();

  // Wait for mock data to load
  await waitFor(() => {
    expect(screen.getByLabelText(/Borrowing Limit/i)).toBeTruthy();
  });

  const limitInput = screen.getByLabelText(/Borrowing Limit/i) as HTMLInputElement;
  expect(limitInput.value).toBe("5");
  fireEvent.change(limitInput, { target: { value: "7" } });
  expect(limitInput.value).toBe("7");
});

test("does not render without read permission", () => {
  const { container } = render(
    <AuthProvider permissions={[]}>
      <LibraryPolicies />
    </AuthProvider>
  );
  expect(container.firstChild).toBeNull();
});
