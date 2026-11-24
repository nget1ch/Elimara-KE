import { useQuery } from "@tanstack/react-query";
import { type ComponentType, lazy, Suspense, useEffect } from "react";
import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router";
import { useAuth } from "@/app/auth-provider";
import { RequestError } from "@/components/api/request-state";
import { AppShell } from "@/components/layout/app-shell";
import { SuperadminShell } from "@/components/layout/superadmin-shell";
import {
  getLeadershipLandingPath,
  LeadershipDashboardRouteElement,
  leadershipDashboardRoutes,
  SchoolRoleContextLoader,
  useSchoolRoleContext,
} from "@/components/leadership/school-leadership-route";
import {
  PlatformRoleRoute,
  SuperadminAccessGate,
} from "@/components/superadmin/superadmin-access-gate";
import { Button } from "@/components/ui/button";
import { ActivePortalProvider, useActivePortal } from "@/context/active-portal-context";
import { PORTAL_ROUTES } from "@/lib/portal-ids";
import { UnauthorizedState } from "@/components/ui/data-states";
import { getVisibleSchoolNavigationItems } from "@/config/navigation";
import { platformCapabilityRoles } from "@/config/platform-capabilities";
import {
  superadminNavigationItems,
  superadminOverviewNavigationItem,
} from "@/config/superadmin-navigation";
import { ApiClientError, apiRequest } from "@/lib/api/client";
import { hasParentPortalAccess, isParentOnlyAccess } from "@/lib/api/parent-portal";
import type { PlatformAccess } from "@/lib/api/platform-types";
import { isStudentOnlyAccess } from "@/lib/api/student-portal";
import { isTeacherOnlyAccess } from "@/lib/api/teaching";
import { isAcademicDeanOnlyAccess } from "@/lib/api/academic-dean";
import { ProtectedRoute, PublicOnlyRoute } from "@/lib/auth/protected-route";
import { PlaceholderPage } from "@/pages/placeholder-page";

const AcademicsPage = lazy(() =>
  import("@/pages/academics-page").then((module) => ({ default: module.AcademicsPage })),
);
const AcademicPortalPage = lazy(() =>
  import("@/pages/academic-portal").then((module) => ({ default: module.AcademicPortal })),
);
const AdmissionsPage = lazy(() =>
  import("@/pages/admissions-page").then((module) => ({ default: module.AdmissionsPage })),
);
const AttendancePage = lazy(() =>
  import("@/pages/attendance-page").then((module) => ({ default: module.AttendancePage })),
);
const DashboardPage = lazy(() =>
  import("@/pages/dashboard-page").then((module) => ({ default: module.DashboardPage })),
);
const ExaminationsPage = lazy(() =>
  import("@/pages/examinations-page").then((module) => ({ default: module.ExaminationsPage })),
);
const FinancePage = lazy(() =>
  import("@/pages/finance-page").then((module) => ({ default: module.FinancePage })),
);
const LibraryPage = lazy(() =>
  import("@/pages/library-page").then((module) => ({ default: module.LibraryPage })),
);
const LoginPage = lazy(() =>
  import("@/pages/login-page").then((module) => ({ default: module.LoginPage })),
);
const CalendarPage = lazy(() =>
  import("@/pages/calendar-page").then((module) => ({ default: module.CalendarPage })),
);
const LeadershipCoordinationPage = lazy(() =>
  import("@/pages/leadership-coordination-page").then((module) => ({
    default: module.LeadershipCoordinationPage,
)),
);
const ReportsPage = lazy(() =>
  import("@/pages/reports-page").then((module) => ({ default: module.ReportsPage })),
);
const SettingsPage = lazy(() =>
  import("@/pages/settings-page").then((module) => ({ default: module.SettingsPage })),
);
const StaffPage = lazy(() =>
  import("@/pages/staff-page").then((module) => ({ default: module.StaffPage })),
);
const TeacherPortalPage = lazy(() =>
  import("@/pages/teacher-portal-page").then((module) => ({ default: module.TeacherPortalPage })),
);

function TeacherRoute() {
  const { school } = useAuth();
  if (!school?.permissions.includes("staff.teaching.read")) {
    return <Navigate to="/dashboard" replace />;

  return <TeacherPortalPage />;
}
const StudentsPage = lazy(() =>
  import("@/pages/students-page").then((module) => ({ default: module.StudentsPage })),
);
const RegistrarDashboardPage = lazy(() =>
  import("@/pages/registrar-dashboard").then((module) => ({
    default: module.RegistrarDashboardPage,
)),
);
const StudentTransfersPage = lazy(() =>
  import("@/pages/student-transfers-page").then((module) => ({
    default: module.StudentTransfersPage,
)),
);
const StudentPortalPage = lazy(() =>
  import("@/pages/student-portal-page").then((module) => ({
    default: module.StudentPortalPage,
)),
);

const ParentPortalPage = lazy(() =>
  import("@/pages/parent-portal-page").then((module) => ({
    default: module.ParentPortalPage,
)),
);

/** An account whose permissions are all Library permissions works only in the Library. */
export function isLibraryOnlyAccess(permissions: readonly string[] | undefined): boolean {
  return (
    Boolean(permissions?.length) &&
    (permissions ?? []).every((permission) => permission.startsWith("library."))
  );
}

/**
 * An account whose permissions are all Finance permissions (with the finance report and
 * read-only academic configuration for fee structures) works only in Finance.
 */
export function isFinanceOnlyAccess(permissions: readonly string[] | undefined): boolean {
  const granted = permissions ?? [];
  return (
    granted.some((permission) => permission.startsWith("finance.")) &&
    granted.every(
      (permission) =>
        permission.startsWith("finance.") ||
        permission === "reports.finance.read" ||
        permission === "academics.configuration.read",
    )
  );
}

/**
 * Checks if the authenticated user holds a leadership role and redirects them to their
 * dedicated executive dashboard. For all other school users, renders the standard dashboard.
 * This is kept as a separate component so the hook call is unconditional (Rules of Hooks).
 *
 * Renders DashboardPage immediately (non-blocking) and performs an imperative redirect once
 * the role context resolves — so regular staff see the dashboard without waiting for /access.
 */
function LeadershipAwareDashboard() {

  const roleContext = useSchoolRoleContext();
  const navigate = useNavigate();

  useEffect(() => {
    if (roleContext.status === "loading") return;
    const leadershipLanding = getLeadershipLandingPath(roleContext);
    if (leadershipLanding) {
      void navigate(leadershipLanding, { replace: true });
    }
  }, [roleContext, navigate]);

  // Render the standard dashboard immediately; leadership users will be redirected once
  // the role context resolves. This avoids a blocking loading state for regular staff.
  return <DashboardPage />;
}

  const navigate = useNavigate();

  useEffect(() => {
    if (roleContext.status === "loading") return;
    const leadershipLanding = getLeadershipLandingPath(roleContext);
    if (leadershipLanding) {
      void navigate(leadershipLanding, { replace: true });
  
, [roleContext, navigate]);

  // Render the standard dashboard immediately; leadership users will be redirected once
  // the role context resolves. This avoids a blocking loading state for regular staff.
  return <DashboardPage />;
}

/** Portal-only accounts land on their workspace instead of the school dashboard. */
function DashboardEntry() {
  const { school } = useAuth();
  const { activePortalId } = useActivePortal();
  const permissions = school?.permissions ?? [];

  // Existing special cases for pure portal-only accounts
  if (isStudentOnlyAccess(permissions)) {
    return <Navigate to="/student" replace />;
  }
  if (hasParentPortalAccess(permissions) || isParentOnlyAccess(permissions)) {
    return <Navigate to="/parent" replace />;
  }
  if (isLibraryOnlyAccess(permissions)) {
    return <Navigate to="/library" replace />;
  }
  if (isFinanceOnlyAccess(permissions)) {
    return <Navigate to="/finance" replace />;
  }
  if (isTeacherOnlyAccess(permissions)) {
    return <Navigate to="/teacher" replace />;
  }
  if (isAcademicDeanOnlyAccess(permissions)) {
    return <Navigate to="/academics" replace />;
  }
  // fallback for unrecognized portal-only access
  return <Navigate to="/teacher" replace />;
}

  // Active portal already established for this school context
  if (activePortalId) {
    const route = PORTAL_ROUTES[activePortalId];
    if (route && route !== "/dashboard") {
      return <Navigate to={route} replace />;
  


  return <LeadershipAwareDashboard />;
}
const TimetablePage = lazy(() =>
  import("@/pages/timetable-page").then((module) => ({ default: module.TimetablePage })),
);
const PlatformAnalyticsPage = lazy(() =>
  import("@/pages/superadmin/platform-analytics-page").then((module) => ({
    default: module.PlatformAnalyticsPage,
)),
);
const PlatformAuditPage = lazy(() =>
  import("@/pages/superadmin/platform-audit-page").then((module) => ({
    default: module.PlatformAuditPage,
)),
);
const PlatformPlansPage = lazy(() =>
  import("@/pages/superadmin/platform-plans-page").then((module) => ({
    default: module.PlatformPlansPage,
)),
);
const PlatformSchoolDetailsPage = lazy(() =>
  import("@/pages/superadmin/platform-school-details-page").then((module) => ({
    default: module.PlatformSchoolDetailsPage,
)),
);
const PlatformSecurityPage = lazy(() =>
  import("@/pages/superadmin/platform-security-page").then((module) => ({
    default: module.PlatformSecurityPage,
)),
);
const PlatformSettingsPage = lazy(() =>
  import("@/pages/superadmin/platform-settings-page").then((module) => ({
    default: module.PlatformSettingsPage,
)),
);
const PlatformUsersPage = lazy(() =>
  import("@/pages/superadmin/platform-users-page").then((module) => ({
    default: module.PlatformUsersPage,
)),
);
const SuperadminOverviewPage = lazy(() =>
  import("@/pages/superadmin/superadmin-overview-page").then((module) => ({
    default: module.SuperadminOverviewPage,
)),
);
const SuperadminSchoolsPage = lazy(() =>
  import("@/pages/superadmin/superadmin-schools-page").then((module) => ({
    default: module.SuperadminSchoolsPage,
)),
);

function LazyRoute({ component: Page }: { component: ComponentType }) {
  return (
    <Suspense
      fallback={
        <div
          aria-busy="true"
          aria-live="polite"
          className="flex min-h-48 items-center justify-center p-8 text-sm text-muted-foreground"
          role="status"
        >
          Loading page...
        </div>
    
    >
      <Page />
    </Suspense>
  );
}

const pageRoutes = [
  { href: "/dashboard", component: DashboardEntry },
  { href: "/student", component: StudentPortalPage },
  { href: "/parent", component: ParentPortalPage },
  { href: "/admissions", component: AdmissionsPage },
  { href: "/registrar", component: RegistrarDashboardPage },
  { href: "/students", component: StudentsPage },
  { href: "/student-transfers", component: StudentTransfersPage },
  { href: "/academics", component: AcademicsPage },
  { href: "/academics/portal", component: AcademicPortalPage },
  { href: "/academic-portal", component: AcademicPortalPage },
  { href: "/attendance", component: AttendancePage },
  { href: "/examinations", component: ExaminationsPage },
  { href: "/finance", component: FinancePage },
  { href: "/library", component: LibraryPage },
  { href: "/staff", component: StaffPage },
  { href: "/teacher", component: TeacherRoute },
  { href: "/timetable", component: TimetablePage },
  { href: "/reports", component: ReportsPage },
  { href: "/leadership-coordination", component: LeadershipCoordinationPage },
  { href: "/calendar", component: CalendarPage },
  { href: "/settings", component: SettingsPage },
];

function WorkspaceSelection() {
  const { schools, selectSchool, user } = useAuth();

  if (schools.length === 0) {
    return (
      <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center gap-4 p-6 text-center">
        <UnauthorizedState
          description={`${user?.email ?? "This account"} is signed in, but the server returned no active school memberships. Ask your school administrator to grant access.`}
          title="No active school access"
        />
      </main>
    );


  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-4 p-6">
      <h1 className="text-2xl font-semibold">Choose a school</h1>
      {schools.map((school) => (
        <Button
          className="h-auto justify-start py-4"
          key={school.id}
          onClick={() => selectSchool(school.id)}
          variant="outline"
        >
          {school.name}
        </Button>
      ))}
    </main>
  );
}

function NoSchoolWorkspaceEntry() {
  const platformAccess = useQuery({
    queryKey: ["platform-access"],
    queryFn: ({ signal }) => apiRequest<{ data: PlatformAccess }>("/platform/access", { signal }),
    retry: false,
);
  const requiresMfa =
    platformAccess.error instanceof ApiClientError &&
    platformAccess.error.code === "PLATFORM_MFA_REQUIRED";

  if (platformAccess.isPending) {
    return (
      <main aria-live="polite" className="p-6 text-center text-sm text-muted-foreground">
        Checking platform access...
      </main>
    );

  if (platformAccess.isSuccess || requiresMfa) return <Navigate to="/superadmin" replace />;
  if (
    platformAccess.error instanceof ApiClientError &&
    platformAccess.error.status === 403 &&
    platformAccess.error.code === "FORBIDDEN"
  ) {
    return <WorkspaceSelection />;


  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center gap-4 p-6 text-center">
      <p className="text-sm text-muted-foreground">
        Platform access could not be verified. Retry the check before continuing.
      </p>
      <RequestError error={platformAccess.error} />
      <Button onClick={() => void platformAccess.refetch()} variant="outline">
        Retry access check
      </Button>
    </main>
  );
}

export function AppRouter() {
  const { user, schools, school, loading } = useAuth();
  const { pathname } = useLocation();

  if (loading) {
    return <main className="p-8 text-sm text-muted-foreground">Checking your session...</main>;

  if (!user && pathname !== "/login") return <Navigate to="/login" replace />;
  if (user && !school && !pathname.startsWith("/superadmin") && pathname !== "/platform") {
    return schools.length === 0 ? <NoSchoolWorkspaceEntry /> : <WorkspaceSelection />;


  return (
    <ActivePortalProvider>
      <Routes>
        <Route path="/platform" element={<Navigate to="/superadmin" replace />} />
        <Route element={<PublicOnlyRoute />}>
          <Route path="/login" element={<LazyRoute component={LoginPage} />} />
        </Route>

        <Route element={<ProtectedRoute />}>
          <Route path="/superadmin" element={<SuperadminAccessGate />}>
            <Route element={<SuperadminShell />}>
              <Route
                index
                element={
                  <PlatformRoleRoute allowedRoles={superadminOverviewNavigationItem.allowedRoles}>
                    <LazyRoute component={SuperadminOverviewPage} />
                  </PlatformRoleRoute>
              
              />
              {superadminNavigationItems
                .filter((item) => item.href !== superadminOverviewNavigationItem.href)
                .map((item) => (
                  <Route
                    key={item.href}
                    path={item.href.slice("/superadmin/".length)}
                    element={
                      <PlatformRoleRoute allowedRoles={item.allowedRoles}>
                        {item.href === "/superadmin/schools" ? (
                          <LazyRoute component={SuperadminSchoolsPage} />
                        ) : item.href === "/superadmin/platform-users" ? (
                          <LazyRoute component={PlatformUsersPage} />
                        ) : item.href === "/superadmin/subscriptions" ? (
                          <LazyRoute component={PlatformPlansPage} />
                        ) : item.href === "/superadmin/audit-logs" ? (
                          <LazyRoute component={PlatformAuditPage} />
                        ) : item.href === "/superadmin/security" ? (
                          <LazyRoute component={PlatformSecurityPage} />
                        ) : item.href === "/superadmin/analytics" ? (
                          <LazyRoute component={PlatformAnalyticsPage} />
                        ) : item.href === "/superadmin/settings" ? (
                          <LazyRoute component={PlatformSettingsPage} />
                        ) : (
                          <PlaceholderPage item={item} />
                        )}
                      </PlatformRoleRoute>
                  
                  />
                ))}
              <Route
                path="schools/:schoolId"
                element={
                  <PlatformRoleRoute allowedRoles={platformCapabilityRoles.readSchools}>
                    <LazyRoute component={PlatformSchoolDetailsPage} />
                  </PlatformRoleRoute>
              
              />
            </Route>
            <Route path="*" element={<Navigate to="/superadmin" replace />} />
          </Route>

          <Route
            element={
              <SchoolRoleContextLoader>
                <AppShell />
              </SchoolRoleContextLoader>
          
          >
            <Route index element={<Navigate to="/dashboard" replace />} />
            {pageRoutes.map(({ href, component }) => (
              <Route key={href} path={href} element={<LazyRoute component={component} />} />
            ))}
            {leadershipDashboardRoutes.map((route) => (
              <Route
                key={route.path}
                path={route.path}
                element={<LeadershipDashboardRouteElement role={route.role} />}
              />
            ))}
            <Route
              path="/leadership/owner-director/:section"
              element={<LeadershipDashboardRouteElement role="school_owner_director" />}
            />
            {getVisibleSchoolNavigationItems(school)
              .filter((item) => !pageRoutes.some((route) => route.href === item.href))
              .map((item) => (
                <Route key={item.href} path={item.href} element={<PlaceholderPage item={item} />} />
              ))}
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Route>
        </Route>
      </Routes>
    </ActivePortalProvider>
  );
}
