// apps/web/src/pages/library/policies.test.tsx
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import LibraryPolicies from "./policies";
import { AuthContext } from "@/hooks/useAuth";

test("renders policy form with permission and allows edit", async () => {
  render(
    <AuthContext.Provider
      value={{ user: null, permissions: ["library.policies.read", "library.policies.manage"] }}
    >
      <LibraryPolicies />
    </AuthContext.Provider>
  );

  // Header appears immediately
  expect(screen.getByText(/Library Policies/i)).toBeInTheDocument();

  // Wait for mock data to load
  await waitFor(() => {
    expect(screen.getByLabelText(/Borrowing Limit/i)).toBeInTheDocument();
  });

  const limitInput = screen.getByLabelText(/Borrowing Limit/i) as HTMLInputElement;
  expect(limitInput.value).toBe("5");
  fireEvent.change(limitInput, { target: { value: "7" } });
  expect(limitInput.value).toBe("7");
});

test("does not render without read permission", () => {
  const { container } = render(
    <AuthContext.Provider value={{ user: null, permissions: [] }}>
      <LibraryPolicies />
    </AuthContext.Provider>
  );
  expect(container.firstChild).toBeNull();
});
