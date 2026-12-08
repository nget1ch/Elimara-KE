import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { PlatformQueryError } from "@/components/superadmin/platform-query-error";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LoadingState } from "@/components/ui/data-states";
import { apiRequest } from "@/lib/api/client";

type OptionalPortal = {
  key: string;
  displayName: string;
  enabled: boolean;
  source: string;
};
type OptionalPortalsResponse = { data: { schoolId: string; optionalPortals: OptionalPortal[] } };

/**
 * Optional portals provisioned per school (e.g. Registrar / Student Records).
 * Changes are recorded as audited GRANT/DENY entitlement overrides. Standard portals such as
 * Finance are not affected by these changes.
 */
export function PlatformSchoolOptionalPortals({
  schoolId,
  canManage,
}: {
  schoolId: string;
  canManage: boolean;
}) {
  const queryClient = useQueryClient();
  const queryKey = ["platform-school-optional-portals", schoolId];
  const [reason, setReason] = useState("");
  const [notice, setNotice] = useState("");
  const portalsQuery = useQuery({
    queryKey,
    queryFn: ({ signal }) =>
      apiRequest<OptionalPortalsResponse>(
        `/platform/schools/${encodeURIComponent(schoolId)}/portal-entitlements`,
        { signal },
      ),
    retry: false,
  });
  const change = useMutation({
    mutationFn: (input: { key: string; enabled: boolean }) =>
      apiRequest<OptionalPortalsResponse>(
        `/platform/schools/${encodeURIComponent(schoolId)}/portal-entitlements/${encodeURIComponent(input.key)}`,
        { method: "PUT", body: { enabled: input.enabled, reason: reason.trim() } },
      ),
    onSuccess: (response, input) => {
      queryClient.setQueryData(queryKey, response);
      setReason("");
      const portal = response.data.optionalPortals.find((entry) => entry.key === input.key);
      setNotice(`${portal?.displayName ?? input.key} ${input.enabled ? "enabled" : "disabled"}.`);
    },
  });

  return (
    <Card className="scroll-mt-20" id="optional-portals">
      <CardHeader>
        <CardTitle aria-level={3} className="text-base" role="heading">
          Optional portals
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="max-w-3xl text-sm leading-6 text-muted-foreground">
          Optional portals are off unless enabled for this school. Changes are audited with a
          reason and do not affect any other portal, including Finance.
        </p>
        {notice && (
          <p className="rounded-md border border-emerald-500/30 bg-emerald-500/5 p-3 text-sm" role="status">
            {notice}
          </p>
        )}
        {portalsQuery.isPending ? (
          <LoadingState message="Loading optional portals..." />
        ) : portalsQuery.isError ? (
          <PlatformQueryError
            error={portalsQuery.error}
            onRetry={() => void portalsQuery.refetch()}
            resource="this school's optional portals"
          />
        ) : (
          <>
            {canManage && (
              <label className="grid max-w-xl gap-1 text-sm">
                <span className="text-xs font-medium">Reason for change</span>
                <input
                  className="h-9 rounded-md border bg-background px-3 text-sm"
                  maxLength={500}
                  onChange={(event) => setReason(event.target.value)}
                  value={reason}
                />
              </label>
            )}
            <ul className="divide-y rounded-lg border">
              {portalsQuery.data.data.optionalPortals.map((portal) => (
                <li
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                  key={portal.key}
                >
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-medium">{portal.displayName}</span>
                    <Badge variant={portal.enabled ? "secondary" : "outline"}>
                      {portal.enabled ? "Enabled" : "Disabled"}
                    </Badge>
                  </div>
                  {canManage && (
                    <Button
                      disabled={change.isPending || reason.trim().length === 0}
                      onClick={() => {
                        setNotice("");
                        change.mutate({ key: portal.key, enabled: !portal.enabled });
                      }}
                      size="sm"
                      variant="outline"
                    >
                      {portal.enabled ? "Disable" : "Enable"}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
            {change.isError && (
              <PlatformQueryError
                error={change.error}
                onRetry={() => change.reset()}
                resource="the portal change"
              />
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
