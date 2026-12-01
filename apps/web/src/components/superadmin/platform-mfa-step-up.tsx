import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { RequestError } from "@/components/api/request-state";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { apiRequest } from "@/lib/api/client";
import type { PlatformMfaStatus } from "@/lib/api/platform-types";

type EnrollmentResponse = { secret: string; provisioningUri: string };

type Props = {
  status: PlatformMfaStatus;
  selfMfaOnly?: boolean;
  embedded?: boolean;
  onVerified?(): void;
};

export function PlatformMfaStepUp({
  status,
  selfMfaOnly = false,
  embedded = false,
  onVerified,
}: Props) {
  const queryClient = useQueryClient();
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [enrollment, setEnrollment] = useState<EnrollmentResponse | null>(null);

  const startEnrollment = useMutation({
    mutationFn: (currentPassword: string) =>
      apiRequest<{ data: EnrollmentResponse }>("/platform/mfa/enrollment", {
        method: "POST",
        body: { password: currentPassword },
      }),
    onSuccess: (response) => {
      setEnrollment(response.data);
      setPassword("");
    },
  });
  const stepUp = useMutation({
    mutationFn: (mfaCode: string) =>
      apiRequest<void>("/platform/mfa/verify", {
        method: "POST",
        body: { code: mfaCode },
      }),
    onSuccess: async () => {
      setCode("");
      await (selfMfaOnly ? refreshSelfMfaStatus(queryClient) : refreshPlatformAccess(queryClient));
      onVerified?.();
    },
  });
  const completeEnrollment = useMutation({
    mutationFn: (mfaCode: string) =>
      apiRequest<void>("/platform/mfa/enrollment/confirm", {
        method: "POST",
        body: { code: mfaCode },
      }),
    onSuccess: async () => {
      setCode("");
      setEnrollment(null);
      await (selfMfaOnly ? refreshSelfMfaStatus(queryClient) : refreshPlatformAccess(queryClient));
      onVerified?.();
    },
  });
  const mutationError = startEnrollment.error ?? completeEnrollment.error ?? stepUp.error;

  const Container = embedded ? "section" : "main";
  return (
    <Container className={embedded ? "w-full" : "flex min-h-screen items-center justify-center bg-muted/30 p-4 sm:p-6"}>
      <Card className="w-full max-w-lg shadow-sm">
        <CardHeader className="items-center text-center">
          <Badge variant="outline">Platform multi-factor authentication</Badge>
          <CardTitle className="pt-3 text-xl">
            {status.enrolled ? "Verify your authenticator" : "Set up your authenticator"}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm leading-6">
          <p className="text-center text-muted-foreground">
            {status.enrolled
              ? "Enter the current six-digit code to step up this session. Verification expires after 12 hours."
              : "Platform access requires an authenticator. Enrollment uses your current password."}
          </p>

          {!status.enrolled && !enrollment && (
            <form
              className="space-y-3"
              onSubmit={(event) => {
                event.preventDefault();
                startEnrollment.mutate(password);
              }}
            >
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-muted-foreground">Current password</span>
                <input
                  autoComplete="current-password"
                  className="h-10 w-full rounded-md border border-input bg-background px-3"
                  onChange={(event) => setPassword(event.target.value)}
                  required
                  type="password"
                  value={password}
                />
              </label>
              <Button className="w-full" disabled={startEnrollment.isPending} type="submit">
                {startEnrollment.isPending ? "Starting enrollment..." : "Begin enrollment"}
              </Button>
            </form>
          )}

          {!status.enrolled && enrollment && (
            <section className="space-y-3 rounded-lg border bg-muted/30 p-4">
              <h2 className="font-medium">Add this account to your authenticator</h2>
              <p className="text-xs text-muted-foreground">
                The setup secret is displayed only in this page session. Enter it manually in an
                authenticator app; do not share or save it here.
              </p>
              <p className="break-all rounded bg-background p-3 font-mono text-xs">
                {enrollment.secret}
              </p>
              <a
                className="block break-all text-xs text-primary underline"
                href={enrollment.provisioningUri}
              >
                Open authenticator setup link
              </a>
              <form
                className="space-y-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  completeEnrollment.mutate(code);
                }}
              >
                <MfaCodeField code={code} onChange={setCode} />
                <Button className="w-full" disabled={completeEnrollment.isPending} type="submit">
                  {completeEnrollment.isPending ? "Verifying..." : "Confirm enrollment"}
                </Button>
              </form>
            </section>
          )}

          {status.enrolled && (
            <form
              className="space-y-3"
              onSubmit={(event) => {
                event.preventDefault();
                stepUp.mutate(code);
              }}
            >
              <MfaCodeField code={code} onChange={setCode} />
              <Button className="w-full" disabled={stepUp.isPending} type="submit">
                {stepUp.isPending ? "Verifying..." : "Verify and continue"}
              </Button>
            </form>
          )}
          {mutationError && <RequestError error={mutationError} />}
          <div className="text-center">
            <Button asChild size="sm" variant="ghost">
              <Link to="/dashboard">Return to school workspace</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </Container>
  );
}

function MfaCodeField({ code, onChange }: { code: string; onChange(value: string): void }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs font-medium text-muted-foreground">
        Six-digit authenticator code
      </span>
      <input
        autoComplete="one-time-code"
        className="h-10 w-full rounded-md border border-input bg-background px-3 font-mono tracking-[0.3em]"
        inputMode="numeric"
        maxLength={6}
        onChange={(event) => onChange(event.target.value.replace(/\D/g, "").slice(0, 6))}
        pattern="[0-9]{6}"
        required
        value={code}
      />
    </label>
  );
}

export async function refreshSelfMfaStatus(queryClient: ReturnType<typeof useQueryClient>) {
  await queryClient.invalidateQueries({ queryKey: ["platform-mfa-status"] });
}

export async function refreshPlatformAccess(queryClient: ReturnType<typeof useQueryClient>) {
  await queryClient.invalidateQueries({ queryKey: ["platform-mfa-status"] });
  await queryClient.invalidateQueries({ queryKey: ["platform-access"] });
}
