import { useQuery } from "@tanstack/react-query";
import { ShieldAlert } from "lucide-react";
import { createContext, lazy, type ReactNode, Suspense, useContext } from "react";
import { Link, Outlet } from "react-router";
import { RequestError, RequestLoading } from "@/components/api/request-state";
import { PlatformMfaStepUp } from "@/components/superadmin/platform-mfa-step-up";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ApiClientError, apiRequest } from "@/lib/api/client";
import type { PlatformAccess, PlatformMfaStatus, PlatformRole } from "@/lib/api/platform-types";

const PlatformSecurityPage = lazy(() =>
  import("@/pages/superadmin/platform-security-page").then((module) => ({
    default: module.PlatformSecurityPage,
  })),
);
const PlatformAccessContext = createContext<PlatformAccess | null>(null);

export function usePlatformAccess(): PlatformAccess {
  const access = useContext(PlatformAccessContext);
  if (!access) throw new Error("Platform access context is unavailable.");
  return access;
}

export function PlatformAccessProvider({
  access,
  children,
}: {
  access: PlatformAccess;
  children: ReactNode;
}) {
  return <PlatformAccessContext.Provider value={access}>{children}</PlatformAccessContext.Provider>;
}

export function PlatformRoleRoute({
  allowedRoles,
  children,
}: {
  allowedRoles: readonly PlatformRole[];
  children: ReactNode;
}) {
  const access = usePlatformAccess();
  if (allowedRoles.includes(access.role)) return children;
  // An area with no allowed roles is unavailable to everyone; do not imply a role could open it.
  const unavailableToAll = allowedRoles.length === 0;
  return (
    <main className="mx-auto flex min-h-48 max-w-xl flex-col items-center justify-center gap-3 p-6 text-center">
      <p className="text-sm text-destructive" role="alert">
        {unavailableToAll
          ? "This platform area is not available yet. No platform API supports it, so no role can open it."
          : "This platform area is not available for your assigned role."}
      </p>
      <Button asChild size="sm" variant="outline">
        <Link to="/superadmin">Return to platform overview</Link>
      </Button>
    </main>
  );
}

export function SuperadminAccessGate() {
  const access = useQuery({
    queryKey: ["platform-access"],
    queryFn: ({ signal }) => apiRequest<{ data: PlatformAccess }>("/platform/access", { signal }),
    retry: false,
  });
  const requiresMfa =
    access.error instanceof ApiClientError && access.error.code === "PLATFORM_MFA_REQUIRED";
  const selfMfaOnly = access.error instanceof ApiClientError && access.error.code === "FORBIDDEN";
  const mfa = useQuery({
    queryKey: ["platform-mfa-status"],
    queryFn: ({ signal }) =>
      apiRequest<{ data: PlatformMfaStatus }>("/platform/mfa/status", { signal }),
    enabled: requiresMfa || selfMfaOnly,
    retry: false,
  });

  if (access.isPending) return <RequestLoading />;
  if (access.isSuccess) {
    return (
      <PlatformAccessProvider access={access.data.data}>
        <Outlet />
      </PlatformAccessProvider>
    );
  }
  if (requiresMfa) {
    if (mfa.isPending) return <RequestLoading />;
    if (mfa.isError) {
      return (
        <AccessMessage
          description="Platform MFA status could not be verified. Try again or contact your platform operator."
          error={mfa.error}
          onRetry={() => void mfa.refetch()}
        />
      );
    }
    if (mfa.data.data.sessionVerified) {
      return (
        <AccessMessage
          description="The platform access check did not complete even though the current session reports a valid MFA step-up."
          error={access.error}
          onRetry={() => void access.refetch()}
        />
      );
    }
    return <PlatformMfaStepUp status={mfa.data.data} />;
  }
  if (selfMfaOnly) {
    if (mfa.isPending) return <RequestLoading />;
    if (mfa.isError) {
      // Both checks denied: the account has no usable platform assignment, which retrying
      // cannot change. Other failures (network, server) remain retryable.
      const noPlatformAccess = mfa.error instanceof ApiClientError && mfa.error.status === 403;
      return noPlatformAccess ? (
        <AccessMessage
          description="This account does not have platform access. Platform access requires an out-of-band platform assignment; school membership does not grant it."
          error={null}
        />
      ) : (
        <AccessMessage
          description="Self-service platform MFA is unavailable for this account."
          error={mfa.error}
          onRetry={() => void mfa.refetch()}
        />
      );
    }
    if (!mfa.data.data.enrolled || !mfa.data.data.sessionVerified) {
      return <PlatformMfaStepUp selfMfaOnly status={mfa.data.data} />;
    }
    return (
      <Suspense fallback={<RequestLoading />}>
        <PlatformSecurityPage />
      </Suspense>
    );
  }

  return (
    <AccessMessage
      description="Access requires a server-verified platform administrator assignment. School membership does not grant platform access."
      error={access.error}
      onRetry={() => void access.refetch()}
    />
  );
}

function AccessMessage({
  description,
  error,
  onRetry,
}: {
  description: string;
  error: Error | null;
  onRetry?: () => void;
}) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/30 p-4 sm:p-6">
      <Card className="w-full max-w-lg shadow-sm">
        <CardHeader className="items-center text-center">
          <div className="mb-2 flex size-12 items-center justify-center rounded-2xl bg-amber-500/10 text-amber-700 dark:text-amber-400">
            <ShieldAlert aria-hidden="true" className="size-6" />
          </div>
          <Badge variant="outline">Platform access required</Badge>
          <CardTitle className="pt-3 text-xl">Platform access is unavailable</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-center text-sm leading-6 text-muted-foreground">
          {/* Announce the denial itself when there is no separate error alert. */}
          <p role={error ? undefined : "alert"}>{description}</p>
          {error && <RequestError error={error} />}
          <div className="flex flex-wrap justify-center gap-2">
            {onRetry && (
              <Button onClick={onRetry} variant="outline">
                Retry access check
              </Button>
            )}
            <Button asChild variant="ghost">
              <Link to="/dashboard">Return to school workspace</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
