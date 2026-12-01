// apps/web/src/pages/library/audit.test.tsx
import { render, screen, waitFor } from "@testing-library/react";
import { expect, test } from "vitest";
import LibraryAuditTrail from "./audit";
import { AuthProvider } from "@/hooks/useAuth";

test("renders audit entries when permission granted", async () => {
  render(
    <AuthProvider permissions={["library.audit.read"]}>
      <LibraryAuditTrail />
    </AuthProvider>
  );

  expect(screen.getByText(/Library Audit Trail/i)).toBeTruthy();
  await waitFor(() => {
    expect(screen.getByText(/book.created/i)).toBeTruthy();
    expect(screen.getByText(/loan.issued/i)).toBeTruthy();
  });
});

test("does not render without permission", () => {
  const { container } = render(
    <AuthProvider permissions={[]}>
      <LibraryAuditTrail />
    </AuthProvider>
  );
  expect(container.firstChild).toBeNull();
});
