import { useState } from "react";
import { useAuth } from "@/app/auth-provider";
import { LibraryConfirmDialog as ConfirmDialog } from "@/components/library/library-confirm-dialog";
import { Button } from "@/components/ui/button";
import { ApiClientError, apiRequest } from "@/lib/api/client";

/**
 * Deactivates one fee structure through `POST /finance/fee-structures/{id}/deactivate`
 * (`finance.fees.manage`). The server decides whether deactivation is allowed; its refusal message
 * is shown as returned.
 */
export function FeeStructureDeactivateButton({
  structure,
  onDeactivated,
}: {
  structure: { id: string; name: string };
  onDeactivated(name: string): void;
}) {
  const { school } = useAuth();
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function deactivate() {
    if (!school) return;
    setPending(true);
    setError("");
    try {
      await apiRequest(
        `/schools/${encodeURIComponent(school.id)}/finance/fee-structures/${encodeURIComponent(structure.id)}/deactivate`,
        { method: "POST" },
      );
      setConfirming(false);
      onDeactivated(structure.name);
    } catch (caught) {
      setError(
        caught instanceof ApiClientError && caught.status === 403
          ? "The server denied deactivating this fee structure."
          : caught instanceof ApiClientError && caught.status === 404
            ? "This fee structure was not found. It may already be inactive."
            : caught instanceof ApiClientError && caught.status === 409
              ? caught.message
              : "The fee structure could not be deactivated. Try again.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Button
        aria-label={`Deactivate ${structure.name}`}
        onClick={() => {
          setError("");
          setConfirming(true);
        }}
        size="sm"
        variant="outline"
      >
        Deactivate
      </Button>
      {confirming ? (
        <ConfirmDialog
          confirmLabel="Deactivate fee structure"
          description={`"${structure.name}" will no longer be available for new charges. Existing charges and payments are not changed.`}
          error={error}
          keepLabel="Keep active"
          onClose={() => setConfirming(false)}
          onConfirm={() => void deactivate()}
          pending={pending}
          pendingLabel="Deactivating..."
          title="Deactivate fee structure?"
        />
      ) : null}
    </>
  );
}
