import { useQuery } from "@tanstack/react-query";
import { ShieldCheck } from "lucide-react";
import { useLocation, useNavigate } from "react-router";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PlatformMfaStepUp } from "@/components/superadmin/platform-mfa-step-up";
import { PlatformQueryError } from "@/components/superadmin/platform-query-error";
import { LoadingState } from "@/components/ui/data-states";
import { apiRequest } from "@/lib/api/client";
import type { PlatformMfaStatus } from "@/lib/api/platform-types";

function getReturnTo(state: unknown): string {
  if (!state || typeof state !== "object" || !("returnTo" in state)) {
    return "/superadmin/security";
  }
  const returnTo = state.returnTo;
  return typeof returnTo === "string" && returnTo.startsWith("/") && !returnTo.startsWith("//")
    ? returnTo
    : "/superadmin/security";
}

export function PlatformSecurityPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const verifyRequested = new URLSearchParams(location.search).get("verify") === "1";
  const returnTo = getReturnTo(location.state);
  const status = useQuery({
    queryKey: ["platform-mfa-status"],
    queryFn: ({ signal }) =>
      apiRequest<{ data: PlatformMfaStatus }>("/platform/mfa/status", { signal }),
    retry: false,
  });

  return (
    <div className="mx-auto max-w-4xl space-y-6 sm:space-y-8">
      <PageHeader
        description="Platform access requires an out-of-band platform assignment and session-bound TOTP step-up. Enrollment and verification are handled through the protected access flow."
        eyebrow={<Badge variant="secondary">Platform security</Badge>}
        title="Multi-factor authentication"
      />

      <nav aria-label="Security sections" className="border-b">
        <ul className="flex flex-wrap gap-2 pb-3">
          <li>
            <a
              className="inline-flex min-h-10 items-center rounded-md px-3 text-sm font-medium text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              href="#security-status"
            >
              Current status
            </a>
          </li>
          <li>
            <a
              className="inline-flex min-h-10 items-center rounded-md px-3 text-sm font-medium text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              href="#access-boundary"
            >
              Access boundary
            </a>
          </li>
          <li>
            <a
              className="inline-flex min-h-10 items-center rounded-md px-3 text-sm font-medium text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              href="#operator-procedures"
            >
              Operator procedures
            </a>
          </li>
        </ul>
      </nav>

      <Card className="scroll-mt-20 shadow-none" id="security-status">
        <CardHeader>
          <CardTitle aria-level={3} className="flex items-center gap-2 text-base" role="heading">
            <ShieldCheck aria-hidden="true" className="size-4 text-primary" />
            Current factor and session
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {status.isPending ? (
            <LoadingState className="min-h-32" message="Checking platform MFA status..." />
          ) : status.isError ? (
            <PlatformQueryError
              error={status.error}
              onRetry={() => void status.refetch()}
              resource="your platform MFA status"
            />
          ) : (
            <dl className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-lg border p-4">
                <dt className="text-xs font-medium text-muted-foreground">
                  Authenticator enrollment
                </dt>
                <dd className="mt-2">
                  <Badge variant={status.data.data.enrolled ? "secondary" : "outline"}>
                    {status.data.data.enrolled ? "Enrolled" : "Not enrolled"}
                  </Badge>
                </dd>
              </div>
              <div className="rounded-lg border p-4">
                <dt className="text-xs font-medium text-muted-foreground">
                  Current session step-up
                </dt>
                <dd className="mt-2">
                  <Badge variant={status.data.data.sessionVerified ? "secondary" : "outline"}>
                    {status.data.data.sessionVerified ? "Verified" : "Verification required"}
                  </Badge>
                </dd>
              </div>
            </dl>
          )}
          {verifyRequested && status.isSuccess && (
            status.data.data.sessionVerified ? (
              <p
                className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-4 text-sm"
                role="status"
              >
                This session is already verified by the platform MFA service.
              </p>
            ) : (
              <section aria-label="Verify platform session" className="rounded-lg border p-4">
                <PlatformMfaStepUp
                  embedded
                  onVerified={() => navigate(returnTo, { replace: true })}
                  status={status.data.data}
                />
              </section>
            )
          )}
          <p
            className="scroll-mt-20 rounded-lg border border-dashed p-4 text-xs leading-5 text-muted-foreground"
            id="access-boundary"
          >
            Status is read from the protected platform MFA status endpoint. It describes the current
            factor and session only; it does not verify broader security posture or guarantee
            controls outside this endpoint.
          </p>
          <p
            className="scroll-mt-20 rounded-lg border border-dashed p-4 text-xs leading-5 text-muted-foreground"
            id="operator-procedures"
          >
            Factor reset, platform-admin assignment changes, and account recovery are out-of-band
            operator procedures. Enrollment and verification use the protected platform MFA flow;
            this page does not modify platform privileges or display secrets, tokens, or credentials.
          </p>
          <Button
            disabled={status.isFetching}
            onClick={() => void status.refetch()}
            size="sm"
            variant="outline"
          >
            {status.isFetching ? "Refreshing status..." : "Refresh status"}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
