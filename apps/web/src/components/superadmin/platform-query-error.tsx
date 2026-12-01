import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { RequestError } from "@/components/api/request-state";
import { refreshPlatformAccess } from "@/components/superadmin/platform-mfa-step-up";
import { Button } from "@/components/ui/button";
import { ErrorState, UnauthorizedState } from "@/components/ui/data-states";
import { ApiClientError } from "@/lib/api/client";

type PlatformQueryErrorProps = {
  error: Error | null;
  /** Short noun phrase for the protected data, e.g. "the platform user directory". */
  resource: string;
  onRetry?: () => void;
  /** Shown instead of a retryable error when the server answers 404. */
  notFoundMessage?: string;
  className?: string;
};

export type PlatformQueryErrorKind =
  | "session-expired"
  | "mfa-required"
  | "forbidden"
  | "not-found"
  | "retryable";

/**
 * Classifies a platform API failure. Authorization outcomes are never presented as
 * retryable: the server decides access, and retrying cannot change a 403.
 */
export function classifyPlatformQueryError(error: Error | null): PlatformQueryErrorKind {
  if (!(error instanceof ApiClientError)) return "retryable";
  if (error.status === 401) return "session-expired";
  if (error.status === 403 && error.code === "PLATFORM_MFA_REQUIRED") return "mfa-required";
  if (error.status === 403) return "forbidden";
  if (error.status === 404) return "not-found";
  return "retryable";
}

export function PlatformQueryError({
  error,
  resource,
  onRetry,
  notFoundMessage,
  className,
}: PlatformQueryErrorProps) {
  const kind = classifyPlatformQueryError(error);

  if (kind === "session-expired") {
    return (
      <UnauthorizedState
        action={
          <Button asChild className="mt-3" size="sm" variant="outline">
            <Link to="/login">Sign in again</Link>
          </Button>
        }
        className={className}
        description={`Your session has ended, so ${resource} cannot be shown. Sign in again to continue.`}
        title="Session ended"
      />
    );
  }

  if (kind === "mfa-required") {
    return (
      <UnauthorizedState
        action={<VerifyNowButton className="mt-3" />}
        className={className}
        description={`Your platform multi-factor verification has expired. Verify again with your authenticator to view ${resource}.`}
        title="Verification required"
      />
    );
  }

  if (kind === "forbidden") {
    return (
      <UnauthorizedState
        className={className}
        description={`The server did not authorize your platform role to view ${resource}. Platform permissions are assigned out of band, so retrying will not change this.`}
        title="Not available for your role"
      />
    );
  }

  if (kind === "not-found" && notFoundMessage) {
    return (
      <UnauthorizedState className={className} description={notFoundMessage} title="Not found" />
    );
  }

  return <ErrorState className={className} onRetry={onRetry} />;
}

const mutationAlertClass =
  "space-y-2 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive";

/**
 * Renders a failed platform write. Authorization outcomes get an explicit explanation;
 * all other failures keep the server's message (validation, conflicts, invalid transitions).
 */
export function PlatformMutationError({ error }: { error: Error | null }) {
  if (!error) return null;
  const kind = classifyPlatformQueryError(error);

  if (kind === "mfa-required") {
    return (
      <div className={mutationAlertClass} role="alert">
        <p>
          Your platform multi-factor verification has expired, so this change was not saved.
          Verifying again closes this form and discards unsaved changes.
        </p>
        <VerifyNowButton variant="outline" />
      </div>
    );
  }

  if (kind === "forbidden") {
    return (
      <p className={mutationAlertClass} role="alert">
        Your platform role is not authorized to make this change, so nothing was saved. Platform
        permissions are assigned out of band.
      </p>
    );
  }

  if (kind === "session-expired") {
    return (
      <p className={mutationAlertClass} role="alert">
        Your session has ended, so this change was not saved.{" "}
        <Link className="font-medium underline underline-offset-2" to="/login">
          Sign in again
        </Link>
        .
      </p>
    );
  }

  return <RequestError error={error} />;
}

/**
 * Sends the operator to the existing platform MFA flow while refreshing shared status.
 */
function VerifyNowButton({ className, variant }: { className?: string; variant?: "outline" }) {
  const queryClient = useQueryClient();
  const location = useLocation();
  const navigate = useNavigate();
  const [verifying, setVerifying] = useState(false);
  return (
    <Button
      className={className}
      disabled={verifying}
      onClick={() => {
        setVerifying(true);
        const returnTo = `${location.pathname}${location.search}${location.hash}`;
        void refreshPlatformAccess(queryClient);
        navigate("/superadmin/security?verify=1", { state: { returnTo } });
      }}
      size="sm"
      type="button"
      variant={variant}
    >
      {verifying ? "Opening verification..." : "Verify now"}
    </Button>
  );
}
