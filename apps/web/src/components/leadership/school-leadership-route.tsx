import { createContext, lazy, type ReactNode, Suspense, useContext, useMemo } from "react";
import { useAuth } from "@/app/auth-provider";
import {
  schoolLeadershipRoleLabels,
  VerifiedLeadershipRoleContext,
} from "@/components/leadership/verified-leadership-role";
import { UnauthorizedState } from "@/components/ui/data-states";
import { useSchoolData } from "@/lib/api/school-data";
import {
  heldSchoolLeadershipRoles,
  holdsSchoolLeadershipRole,
  parseSchoolRoleContext,
  type SchoolLeadershipRoleKey,
  type SchoolRoleContext,
  unavailableSchoolRoleContext,
} from "@/lib/auth/school-role-context";

export { schoolLeadershipRoleLabels } from "@/components/leadership/verified-leadership-role";

const SchoolOwnerDirectorDashboardPage = lazy(() =>
  import("@/pages/role-dashboards").then((module) => ({
    default: module.SchoolOwnerDirectorDashboardPage,
  })),
);
const PrincipalHeadteacherDashboardPage = lazy(() =>
  import("@/pages/role-dashboards").then((module) => ({
    default: module.PrincipalHeadteacherDashboardPage,
  })),
);
const DeputyHeadteacherDashboardPage = lazy(() =>
  import("@/pages/role-dashboards").then((module) => ({
    default: module.DeputyHeadteacherDashboardPage,
  })),
);

function LeadershipPage({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <p className="p-8 text-center text-sm text-muted-foreground" role="status">
          Loading dashboard...
        </p>
      }
    >
      {children}
    </Suspense>
  );
}

/**
 * Leadership dashboard routing, gated on server-issued school role context from the approved
 * `GET /api/v1/schools/{schoolId}/access` response (proposal §4.2, approved under TD-1).
 *
 * Without a provider the context is `unavailable`, so every leadership route stays closed.
 * Role context is presentation only: each page and API request still enforces permissions.
 */
const SchoolRoleContextValue = createContext<SchoolRoleContext>(unavailableSchoolRoleContext);

/**
 * The payload is always validated by `parseSchoolRoleContext` against the selected school;
 * callers cannot inject a pre-built role. `pending` reports a request still in flight.
 */
export function SchoolRoleContextProvider({
  payload,
  pending = false,
  children,
}: {
  payload: unknown;
  pending?: boolean;
  children: ReactNode;
}) {
  const { school } = useAuth();
  const context = useMemo<SchoolRoleContext>(
    () => (pending ? { status: "loading" } : parseSchoolRoleContext(payload, school?.id)),
    [payload, pending, school?.id],
  );
  return (
    <SchoolRoleContextValue.Provider value={context}>{children}</SchoolRoleContextValue.Provider>
  );
}

/**
 * Fetches the selected school's access response and provides the role context derived from it.
 * A failed or malformed response is passed to the parser as-is, so it fails closed as `invalid`.
 */
export function SchoolRoleContextLoader({ children }: { children: ReactNode }) {
  const { school } = useAuth();
  const access = useSchoolData<unknown>("/access", {}, { enabled: Boolean(school) });
  return (
    <SchoolRoleContextProvider
      payload={access.isSuccess ? access.data : undefined}
      pending={Boolean(school) && access.isPending}
    >
      {children}
    </SchoolRoleContextProvider>
  );
}

export function useSchoolRoleContext(): SchoolRoleContext {
  return useContext(SchoolRoleContextValue);
}

export const leadershipDashboardRoutes: readonly {
  role: SchoolLeadershipRoleKey;
  path: string;
  render: () => ReactNode;
}[] = [
  {
    role: "school_owner_director",
    path: "/leadership/owner-director",
    render: () => (
      <LeadershipPage>
        <SchoolOwnerDirectorDashboardPage />
      </LeadershipPage>
    ),
  },
  {
    role: "principal_headteacher",
    path: "/leadership/principal-headteacher",
    render: () => (
      <LeadershipPage>
        <PrincipalHeadteacherDashboardPage />
      </LeadershipPage>
    ),
  },
  {
    role: "deputy_headteacher",
    path: "/leadership/deputy-headteacher",
    render: () => (
      <LeadershipPage>
        <DeputyHeadteacherDashboardPage />
      </LeadershipPage>
    ),
  },
];

/**
 * The dashboard to open first: the server's landing role, or the only leadership role held.
 * Returns null when there is no verified leadership role or the choice is ambiguous.
 * Presentation and navigation only; it never grants access.
 */
export function getLeadershipLandingPath(context: SchoolRoleContext): string | null {
  const held = heldSchoolLeadershipRoles(context);
  const role =
    context.status === "resolved" && context.landingRoleKey
      ? context.landingRoleKey
      : held.length === 1
        ? held[0]
        : null;
  return leadershipDashboardRoutes.find((route) => route.role === role)?.path ?? null;
}

/**
 * Navigation links for the leadership dashboards the user verifiably holds, with the landing
 * dashboard first. Empty unless role context is resolved.
 */
export function getLeadershipDashboardLinks(
  context: SchoolRoleContext,
): readonly { role: SchoolLeadershipRoleKey; path: string; label: string }[] {
  const landing = getLeadershipLandingPath(context);
  return heldSchoolLeadershipRoles(context)
    .map((role) => ({
      role,
      path: leadershipDashboardRoutes.find((route) => route.role === role)?.path ?? "",
      label: `${schoolLeadershipRoleLabels[role]} dashboard`,
    }))
    .filter((link) => link.path)
    .sort((left, right) => Number(right.path === landing) - Number(left.path === landing));
}

export function SchoolLeadershipRoute({
  role,
  children,
}: {
  role: SchoolLeadershipRoleKey;
  children: ReactNode;
}) {
  const context = useSchoolRoleContext();
  if (holdsSchoolLeadershipRole(context, role)) {
    return (
      <VerifiedLeadershipRoleContext.Provider value={role}>
        {children}
      </VerifiedLeadershipRoleContext.Provider>
    );
  }

  const label = schoolLeadershipRoleLabels[role];
  if (context.status === "loading") {
    return (
      <p className="p-8 text-center text-sm text-muted-foreground" role="status">
        Checking your school role...
      </p>
    );
  }
  const description =
    context.status === "unavailable"
      ? `Your school role could not be confirmed by the server, so the ${label} dashboard is not shown. Your other school pages remain available according to your permissions.`
      : context.status === "invalid"
        ? `Your school role could not be verified, so the ${label} dashboard is not shown. Reload the page or select your school again.`
        : `The ${label} role is not assigned to you for this school.`;

  return (
    <UnauthorizedState
      className="rounded-xl border border-dashed p-8"
      description={description}
      title={`${label} dashboard unavailable`}
    />
  );
}

export function LeadershipDashboardRouteElement({ role }: { role: SchoolLeadershipRoleKey }) {
  const route = leadershipDashboardRoutes.find((entry) => entry.role === role);
  if (!route) return null;
  return <SchoolLeadershipRoute role={role}>{route.render()}</SchoolLeadershipRoute>;
}
