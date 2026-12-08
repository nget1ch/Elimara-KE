/**
 * Optional (per-school provisioned) portals, e.g. Registrar / Student Records.
 *
 * Source: `GET /api/v1/schools/{schoolId}/portal-entitlements`, resolved by the server from the
 * school portal entitlement architecture (plan + Superadmin GRANT/DENY overrides).
 *
 * Rules:
 * - Fails closed: loading, errors, malformed payloads or another school's payload mean no
 *   optional portal is enabled.
 * - Presentation only: portal routes and API requests are still authorized by the server.
 * - Independent of every other portal: Finance access never implies Registrar.
 */
import { createContext, type ReactNode, useContext, useMemo } from "react";
import { useAuth } from "@/app/auth-provider";
import { useSchoolData } from "@/lib/api/school-data";
import type { PortalId } from "@/lib/portal-ids";

/** Server catalogue key → web portal id, for the portals that are optional. */
const OPTIONAL_PORTAL_IDS: Record<string, PortalId> = {
  REGISTRAR: "registrar",
};

export type OptionalPortalState =
  | { status: "loading" }
  | { status: "resolved"; enabled: readonly PortalId[] };

const noneEnabled: OptionalPortalState = { status: "resolved", enabled: [] };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseOptionalPortals(
  payload: unknown,
  selectedSchoolId: string | null | undefined,
): readonly PortalId[] {
  if (!selectedSchoolId || !isRecord(payload) || !isRecord(payload.data)) return [];
  const { data } = payload;
  if (data.schoolId !== selectedSchoolId || !Array.isArray(data.optionalPortals)) return [];
  const enabled: PortalId[] = [];
  for (const entry of data.optionalPortals) {
    if (!isRecord(entry) || entry.enabled !== true || typeof entry.key !== "string") continue;
    const portalId = OPTIONAL_PORTAL_IDS[entry.key];
    if (portalId && !enabled.includes(portalId)) enabled.push(portalId);
  }
  return enabled;
}

const OptionalPortalContext = createContext<OptionalPortalState>(noneEnabled);

export function OptionalPortalProvider({
  payload,
  pending = false,
  children,
}: {
  payload: unknown;
  pending?: boolean;
  children: ReactNode;
}) {
  const { school } = useAuth();
  const state = useMemo<OptionalPortalState>(
    () =>
      pending
        ? { status: "loading" }
        : { status: "resolved", enabled: parseOptionalPortals(payload, school?.id) },
    [payload, pending, school?.id],
  );
  return <OptionalPortalContext.Provider value={state}>{children}</OptionalPortalContext.Provider>;
}

export function OptionalPortalLoader({ children }: { children: ReactNode }) {
  const { school } = useAuth();
  const query = useSchoolData<unknown>("/portal-entitlements", {}, { enabled: Boolean(school) });
  return (
    <OptionalPortalProvider
      payload={query.isSuccess ? query.data : undefined}
      pending={Boolean(school) && query.isPending}
    >
      {children}
    </OptionalPortalProvider>
  );
}

export function useOptionalPortals(): OptionalPortalState {
  return useContext(OptionalPortalContext);
}

/** Enabled optional portal ids; empty while loading (fail closed). */
export function useEnabledOptionalPortals(): readonly PortalId[] {
  const state = useOptionalPortals();
  return state.status === "resolved" ? state.enabled : [];
}
