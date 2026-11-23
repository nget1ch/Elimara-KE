// apps/web/src/pages/library/audit.test.tsx
import { render, screen, waitFor } from "@testing-library/react";
import LibraryAuditTrail from "./audit";
import { AuthContext } from "@/hooks/useAuth";

test("renders audit entries when permission granted", async () => {
  render(
    <AuthContext.Provider
      value={{ user: null, permissions: ["library.audit.read"] }}
    >
      <LibraryAuditTrail />
    </AuthContext.Provider>
  );

  expect(screen.getByText(/Library Audit Trail/i)).toBeInTheDocument();
  await waitFor(() => {
    expect(screen.getByText(/book.created/i)).toBeInTheDocument();
    expect(screen.getByText(/loan.issued/i)).toBeInTheDocument();
  });
});

test("does not render without permission", () => {
  const { container } = render(
    <AuthContext.Provider value={{ user: null, permissions: [] }}>
      <LibraryAuditTrail />
    </AuthContext.Provider>
  );
  expect(container.firstChild).toBeNull();
});
