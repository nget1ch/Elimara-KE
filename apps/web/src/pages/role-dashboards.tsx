import type { LucideIcon } from "lucide-react";
import {
  BookOpen,
  Building2,
  CalendarDays,
  ClipboardList,
  GraduationCap,
  Layers,
  LibraryBig,
  ShieldCheck,
  UserRound,
  UserRoundPlus,
  UsersRound,
  WalletCards,
} from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { useAuth } from "@/app/auth-provider";
import { UpcomingEventsCard } from "@/components/calendar/upcoming-events-card";
import { AdmissionsPipeline } from "@/components/dashboard/admissions-pipeline";
import { AssessmentStagesPanel } from "@/components/dashboard/assessment-stages-panel";
import { DeputyAcademicSupervision } from "@/components/dashboard/deputy-academic-supervision";
import {
  DeputyAttentionSummary,
  DeputyCoordinationSections,
} from "@/components/dashboard/deputy-headteacher-coordination";
import { DeputyScheduleCoordination } from "@/components/dashboard/deputy-schedule-coordination";
import { DeputyStaffCoordination } from "@/components/dashboard/deputy-staff-coordination";
import { DeputyStudentWelfare } from "@/components/dashboard/deputy-student-welfare";
import { ParentChildAcademicOverviewSection } from "@/components/dashboard/parent-child-academic-overview-section";
import { ParentChildAttendanceSection } from "@/components/dashboard/parent-child-attendance-section";
import { ParentChildFeesSection } from "@/components/dashboard/parent-child-fees-section";
import { ParentChildResultsSection } from "@/components/dashboard/parent-child-results-section";
import { ParentChildTimetableSection } from "@/components/dashboard/parent-child-timetable-section";
import { ParentCommunicationsSection } from "@/components/dashboard/parent-communications-section";
import {
  RoleDashboardLayout,
  type RoleDashboardModule,
} from "@/components/dashboard/role-dashboard-layout";
import { StudentAttendanceSection } from "@/components/dashboard/student-attendance-section";
import { StudentClassesSubjectsSection } from "@/components/dashboard/student-classes-subjects-section";
import { StudentFeesSection } from "@/components/dashboard/student-fees-section";
import { StudentNotificationsSection } from "@/components/dashboard/student-notifications-section";
import { StudentProfileSection } from "@/components/dashboard/student-profile-section";
import { StudentResultsSection } from "@/components/dashboard/student-results-section";
import { StudentTimetableSection } from "@/components/dashboard/student-timetable-section";
import { TeacherAssessmentsSection } from "@/components/dashboard/teacher-assessments-section";
import { TeacherAssignmentsSection } from "@/components/dashboard/teacher-assignments-section";
import { TeacherAttendanceSection } from "@/components/dashboard/teacher-attendance-section";
import { TeacherTimetableSection } from "@/components/dashboard/teacher-timetable-section";
import {
  type AcademicPeriodSelection,
  useAcademicPeriodSelection,
} from "@/components/dashboard/use-academic-period-selection";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ownerDirectorDashboardModules,
  ownerDirectorUnavailableCapabilities,
} from "@/config/owner-director-dashboard";
import { useSchoolList } from "@/lib/api/school-data";
import { DashboardPage } from "@/pages/dashboard-page";
import { FinancePage } from "@/pages/finance-page";
import { LibraryPage } from "@/pages/library-page";
import { RegistrarDashboardPage } from "@/pages/registrar-dashboard";
import { StaffPage } from "@/pages/staff-page";
import { OwnerDirectorPortal } from "@/pages/owner-director-portal";
import { AcademicPortal } from "@/pages/academic-portal";

const schoolOverviewModules: readonly RoleDashboardModule[] = [
  { href: "/dashboard", name: "School overview" },
  { href: "/admissions", name: "Admissions" },
  { href: "/students", name: "Students and guardians" },
  { href: "/academics", name: "Academic configuration" },
  { href: "/attendance", name: "Attendance" },
  { href: "/examinations", name: "Assessments" },
  { href: "/finance", name: "Finance" },
  { href: "/staff", name: "Staff" },
  { href: "/timetable", name: "School timetable" },
  { href: "/reports", name: "Reports" },
];

/**
 * Headteacher oversight modules. "Students" opens the existing student list; it is not the
 * registrar's Student Records Dashboard. Each link still appears only when the server-returned
 * permissions expose its navigation item.
 */
const headteacherModules: readonly RoleDashboardModule[] = [
  {
    href: "/dashboard",
    name: "School overview",
    description: "School-wide figures and reports available to your permissions.",
  },
  {
    href: "/students",
    name: "Students",
    description: "View enrolled student records and academic placements.",
  },
  {
    href: "/academics",
    name: "Academic configuration",
    description: "View academic years, terms, classes, streams, and subjects.",
  },
  {
    href: "/attendance",
    name: "Attendance",
    description: "Review attendance registers, records, and summaries.",
  },
  {
    href: "/examinations",
    name: "Assessments",
    description: "Review assessments, result completion, and report cards.",
  },
  {
    href: "/staff",
    name: "Staff",
    description: "View staff profiles, departments, and teaching assignments.",
  },
  {
    href: "/timetable",
    name: "School timetable",
    description: "View the school timetable and lesson schedule.",
  },
  {
    href: "/reports",
    name: "Reports",
    description: "Review school reports available to your permissions.",
  },
  {
    href: "/leadership-coordination",
    name: "Leadership coordination",
    description: "Review the Deputy's reports, delegate tasks and answer matters.",
  },
  {
    href: "/calendar",
    name: "School calendar",
    description: "School events and preparation checklists; confirm or cancel events.",
  },
];

function SchoolOverviewRoleDashboard({
  title,
  description,
  modules,
  unavailableCapabilities = [],
  icon,
  welcomeMessage,
  moduleSectionTitle,
  before,
  after,
  academicPeriod,
}: {
  title: string;
  description: string;
  modules: readonly RoleDashboardModule[];
  unavailableCapabilities?: readonly string[];
  icon: LucideIcon;
  welcomeMessage?: string;
  moduleSectionTitle?: string;
  /** Role-specific content shown above the shared school overview. */
  before?: ReactNode;
  /** Role-specific content shown below the shared school overview. */
  after?: ReactNode;
  /** A shared academic year and term for the overview; when absent it keeps its own. */
  academicPeriod?: AcademicPeriodSelection;
}) {
  return (
    <RoleDashboardLayout
      description={description}
      modules={modules}
      title={title}
      unavailableCapabilities={unavailableCapabilities}
      icon={icon}
      welcomeMessage={welcomeMessage}
      moduleSectionTitle={moduleSectionTitle}
    >
      {before}
      <DashboardPage academicPeriod={academicPeriod} showHeading={false} />
      {after}
    </RoleDashboardLayout>
  );
}

// -----------------------------------------------------------------------------
// 1. Platform Superadmin
// -----------------------------------------------------------------------------

function PlatformSuperadminWorkspace() {
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="shadow-none">
          <CardHeader className="flex-row items-center justify-between pb-2">
            <span className="text-sm font-medium text-muted-foreground">Tenants</span>
            <Building2 className="size-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">Schools</div>
            <p className="mt-1 text-xs text-muted-foreground">Tenant onboarding & status</p>
            <Link
              to="/superadmin/schools"
              className="mt-3 block text-xs font-medium text-primary hover:underline"
            >
              Manage schools &rarr;
            </Link>
          </CardContent>
        </Card>

        <Card className="shadow-none">
          <CardHeader className="flex-row items-center justify-between pb-2">
            <span className="text-sm font-medium text-muted-foreground">Platform Access</span>
            <UsersRound className="size-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">Admins</div>
            <p className="mt-1 text-xs text-muted-foreground">Superadmin users & MFA</p>
            <Link
              to="/superadmin/platform-users"
              className="mt-3 block text-xs font-medium text-primary hover:underline"
            >
              Manage users &rarr;
            </Link>
          </CardContent>
        </Card>

        <Card className="shadow-none">
          <CardHeader className="flex-row items-center justify-between pb-2">
            <span className="text-sm font-medium text-muted-foreground">Catalog</span>
            <WalletCards className="size-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">Plans</div>
            <p className="mt-1 text-xs text-muted-foreground">Subscription plan tiers</p>
            <Link
              to="/superadmin/subscriptions"
              className="mt-3 block text-xs font-medium text-primary hover:underline"
            >
              View plans &rarr;
            </Link>
          </CardContent>
        </Card>

        <Card className="shadow-none">
          <CardHeader className="flex-row items-center justify-between pb-2">
            <span className="text-sm font-medium text-muted-foreground">Observability</span>
            <ShieldCheck className="size-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">Security</div>
            <p className="mt-1 text-xs text-muted-foreground">Audit logs & session security</p>
            <Link
              to="/superadmin/security"
              className="mt-3 block text-xs font-medium text-primary hover:underline"
            >
              Audit & security &rarr;
            </Link>
          </CardContent>
        </Card>
      </div>

      <Card className="border-dashed bg-muted/10 shadow-none">
        <CardContent className="flex items-start gap-4 p-5">
          <ShieldCheck className="mt-0.5 size-6 shrink-0 text-primary" />
          <div>
            <h3 className="text-sm font-semibold">Central Platform Control Plane</h3>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              The Platform Superadmin portal manages global multi-tenant schools, subscription plan
              tiers, and audit trails. This control plane is segregated from individual tenant
              academic or financial records.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button asChild size="sm" variant="default">
                <Link to="/superadmin">Open Superadmin Overview</Link>
              </Button>
              <Button asChild size="sm" variant="outline">
                <Link to="/superadmin/schools">Onboard New School</Link>
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export function PlatformSuperadminDashboardPage() {
  return (
    <RoleDashboardLayout
      description="Central control plane for multi-tenant school onboarding, tenant lifecycle management, platform user administration, plan catalog metadata, and system security/audit observability."
      icon={ShieldCheck}
      modules={[
        { href: "/superadmin", name: "Platform overview" },
        { href: "/superadmin/schools", name: "Schools management" },
        { href: "/superadmin/platform-users", name: "Platform users" },
        { href: "/superadmin/subscriptions", name: "Subscription plans" },
        { href: "/superadmin/audit-logs", name: "Audit logs" },
        { href: "/superadmin/security", name: "Security overview" },
        { href: "/superadmin/analytics", name: "Platform analytics" },
        { href: "/superadmin/settings", name: "Platform settings" },
      ]}
      title="Platform Superadmin"
      welcomeMessage="Platform Superadmin Control Plane"
      moduleSectionTitle="Control plane modules"
      unavailableCapabilities={[
        "Direct school tenant record access or impersonation: platform access does not grant tenant data access.",
        "Live payment gateway auto-settlement: plan subscriptions operate at platform metadata level.",
      ]}
    >
      <PlatformSuperadminWorkspace />
    </RoleDashboardLayout>
  );
}

// -----------------------------------------------------------------------------
// 2. School Administrator
// -----------------------------------------------------------------------------

export function SchoolAdministratorDashboardPage() {
  return (
    <SchoolOverviewRoleDashboard
      description="An institutional operations overview reusing live school admissions, attendance, academic, staffing, and financial data."
      icon={Building2}
      modules={schoolOverviewModules}
      title="School Administrator"
      welcomeMessage="Welcome to your school workspace"
      moduleSectionTitle="School operations"
      unavailableCapabilities={[
        "Academic performance outcomes: the current composite report exposes assessment completeness counts, not school-wide marks, grades, or performance averages.",
        "Direct bank-file clearing and reconciliation sessions: requires dedicated finance officer credentials and banking workflows.",
      ]}
    />
  );
}

export function SchoolOwnerDirectorDashboardPage() {
  return (
    <RoleDashboardLayout
      description="A concise, read-only view of the institution's condition and permission-authorized school reports."
      modules={ownerDirectorDashboardModules}
      title="School Owner / Director"
      icon={Building2}
      welcomeMessage="School-wide oversight"
      moduleSectionTitle="Secondary school information"
      unavailableCapabilities={ownerDirectorUnavailableCapabilities}
    >
      <OwnerDirectorPortal />
    </RoleDashboardLayout>
  );
}

export function PrincipalHeadteacherDashboardPage() {
  const { school } = useAuth();
  // One academic year and term for both the Assessments by Stage panel and the School report.
  const academicPeriod = useAcademicPeriodSelection(
    Boolean(school?.permissions.includes("academics.configuration.read")),
  );
  return (
    <SchoolOverviewRoleDashboard
      academicPeriod={academicPeriod}
      description="An operational entry point reusing school attendance, enrolment, staffing, and assessment-completeness summaries where the current permission context permits them."
      modules={headteacherModules}
      title="Principal / Headteacher"
      icon={GraduationCap}
      before={
        <>
          <AssessmentStagesPanel academicPeriod={academicPeriod} />
          <UpcomingEventsCard />
        </>
      }
      unavailableCapabilities={[
        "Academic performance outcomes: the current composite report exposes assessment completeness counts, not school-wide marks, grades, or performance averages.",
      ]}
    />
  );
}

/**
 * Deputy Headteacher modules. Each link still appears only when the server-returned permissions
 * expose its navigation item; whether a module is read-only is shown on the coordination cards.
 */
const deputyHeadteacherModules: readonly RoleDashboardModule[] = [
  { href: "/dashboard", name: "School overview" },
  { href: "/academics", name: "Academic configuration" },
  { href: "/examinations", name: "Assessments" },
  { href: "/timetable", name: "School timetable" },
  { href: "/attendance", name: "Attendance" },
  { href: "/students", name: "Students" },
  { href: "/staff", name: "Staff" },
  { href: "/reports", name: "Reports" },
  { href: "/leadership-coordination", name: "Leadership coordination" },
  { href: "/calendar", name: "School calendar" },
];

export function DeputyHeadteacherDashboardPage() {
  // The backend must issue the reserved `deputy_headteacher` role in the school access response;
  // without that server-side role context the dashboard stays closed. This frontend reuses only
  // the existing school overview and permission-gated pages already returned by the API.
  const { school } = useAuth();
  // One academic year and term for the attention list, coordination cards, stage counts and the
  // School report.
  const academicPeriod = useAcademicPeriodSelection(
    Boolean(school?.permissions.includes("academics.configuration.read")),
  );
  return (
    <SchoolOverviewRoleDashboard
      academicPeriod={academicPeriod}
      before={<DeputyAttentionSummary academicPeriod={academicPeriod} />}
      after={
        <>
          <DeputyCoordinationSections academicPeriod={academicPeriod} />
          <AssessmentStagesPanel academicPeriod={academicPeriod} />
          <DeputyAcademicSupervision academicPeriod={academicPeriod} />
          <DeputyStaffCoordination academicPeriod={academicPeriod} />
          <UpcomingEventsCard />
          <DeputyScheduleCoordination academicPeriod={academicPeriod} />
          <DeputyStudentWelfare academicPeriod={academicPeriod} />
        </>
      }
      description="Coordinate and supervise school operations with the Headteacher: what needs attention, academic and staff coordination, attendance, the timetable, and matters to raise."
      modules={deputyHeadteacherModules}
      title="Deputy Headteacher"
      icon={GraduationCap}
      unavailableCapabilities={[
        "Academic performance outcomes: the current composite report exposes assessment completeness counts, not school-wide marks, grades, or performance averages.",
        "Timetable publication, grading configuration, and results finalization and publication belong to the Headteacher. This dashboard offers none of them, and the server refuses them without the Headteacher's permissions.",
      ]}
    />
  );
}

// -----------------------------------------------------------------------------
// 3. Academic Dean
// -----------------------------------------------------------------------------

function AcademicDeanWorkspace() {
  const { school } = useAuth();
  const canReadAcademics = school?.permissions.includes("academics.configuration.read") ?? false;
  const canReadAssessments = school?.permissions.includes("assessments.read") ?? false;
  const canReadTimetable = school?.permissions.includes("timetable.read") ?? false;
  const canReadAttendance = school?.permissions.includes("attendance.register.read") ?? false;

  const yearsQuery = useSchoolList<{ id: string; name: string; status: string }>(
    "/academic-years",
    { limit: 10, offset: 0 },
    { enabled: canReadAcademics && Boolean(school?.id) },
  );

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="shadow-none">
          <CardHeader className="flex-row items-center justify-between pb-2">
            <span className="text-sm font-medium text-muted-foreground">Academic Structure</span>
            <BookOpen className="size-4 text-primary" />
          </CardHeader>
          <CardContent>
            {!canReadAcademics ? (
              <p className="text-xs text-muted-foreground">Permission required</p>
            ) : yearsQuery.isLoading ? (
              <p className="text-xs text-muted-foreground">Loading calendar...</p>
            ) : yearsQuery.isError ? (
              <p className="text-xs text-destructive">Failed to load structure</p>
            ) : (
              <div>
                <div className="text-2xl font-bold">
                  {yearsQuery.data?.meta.total ?? yearsQuery.data?.data.length ?? 0}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">Configured academic years</p>
              </div>
            )}
            <Link
              to="/academics"
              className="mt-3 block text-xs font-medium text-primary hover:underline"
            >
              Manage structure &rarr;
            </Link>
          </CardContent>
        </Card>

        <Card className="shadow-none">
          <CardHeader className="flex-row items-center justify-between pb-2">
            <span className="text-sm font-medium text-muted-foreground">Master Timetable</span>
            <CalendarDays className="size-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{canReadTimetable ? "Active" : "Protected"}</div>
            <p className="mt-1 text-xs text-muted-foreground">Lesson schedules & rooms</p>
            <Link
              to="/timetable"
              className="mt-3 block text-xs font-medium text-primary hover:underline"
            >
              View timetable &rarr;
            </Link>
          </CardContent>
        </Card>

        <Card className="shadow-none">
          <CardHeader className="flex-row items-center justify-between pb-2">
            <span className="text-sm font-medium text-muted-foreground">Assessments Framework</span>
            <GraduationCap className="size-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{canReadAssessments ? "Ready" : "Restricted"}</div>
            <p className="mt-1 text-xs text-muted-foreground">Grading cycles & report cards</p>
            <Link
              to="/examinations"
              className="mt-3 block text-xs font-medium text-primary hover:underline"
            >
              Review assessments &rarr;
            </Link>
          </CardContent>
        </Card>

        <Card className="shadow-none">
          <CardHeader className="flex-row items-center justify-between pb-2">
            <span className="text-sm font-medium text-muted-foreground">Class Attendance</span>
            <ClipboardList className="size-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {canReadAttendance ? "Enforced" : "Restricted"}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">Registers & student tracking</p>
            <Link
              to="/attendance"
              className="mt-3 block text-xs font-medium text-primary hover:underline"
            >
              Inspect registers &rarr;
            </Link>
          </CardContent>
        </Card>
      </div>

      <Card className="border-dashed bg-muted/10 shadow-none">
        <CardContent className="p-5">
          <div className="flex items-start gap-4">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Layers className="size-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold">Academic Dean Governance Overview</h3>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">
                Curriculum governance coordinates class and stream allocations with teacher subject
                assignments. Use the modules below to verify academic terms, monitor assessment
                completeness, and review school examination reports.
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export function AcademicDeanDashboardPage() {
  return (
    <RoleDashboardLayout
      description="Academic governance oversight managing academic calendar configuration, timetable structures, assessment cycles, and examination reporting."
      icon={GraduationCap}
      modules={[
        { href: "/academics", name: "Academic configuration" },
        { href: "/timetable", name: "School timetable" },
        { href: "/examinations", name: "Assessments" },
        { href: "/attendance", name: "Attendance" },
        { href: "/reports", name: "Reports" },
      ]}
      title="Academic Dean"
      welcomeMessage="Academic Dean Governance Workspace"
      moduleSectionTitle="Academic operations"
      unavailableCapabilities={[
        "Automated CBC/KNEC report-card bulk export: single-student generation is supported; bulk batch export is pending backend implementation.",
        "Teacher lesson plan submission and approval workflow: curriculum lesson approval APIs are scheduled for Phase 11.",
      ]}
    >
      <AcademicPortal />
    </RoleDashboardLayout>
  );
}

// -----------------------------------------------------------------------------
// 4. Teacher
// -----------------------------------------------------------------------------

export function TeacherDashboardPage() {
  return (
    <RoleDashboardLayout
      description="A future teacher workspace must be limited to assignments and records the server authorizes for the authenticated teacher."
      modules={[]}
      title="Teacher"
      icon={BookOpen}
      welcomeMessage="Teacher dashboard"
      moduleSectionTitle="Teacher module access"
      emptyModulesMessage="No teacher-specific module links are shown until the server supplies a verified teacher identity, approved assignment scope, and authorized dashboard context."
      unavailableCapabilities={[]}
    >
      <div className="space-y-6">
        <TeacherAssignmentsSection classes={null} subjects={null} />

        <div className="grid gap-6 lg:grid-cols-2">
          <TeacherTimetableSection lessons={null} />

          <TeacherAttendanceSection attendance={{ state: "unavailable" }} />

          <div className="lg:col-span-2">
            <TeacherAssessmentsSection />
          </div>
        </div>
      </div>
    </RoleDashboardLayout>
  );
}

// -----------------------------------------------------------------------------
// 5. Finance Officer
// -----------------------------------------------------------------------------

export function FinanceOfficerDashboardPage() {
  return (
    <RoleDashboardLayout
      description="A finance entry point reusing the existing API-backed summary, fee-structure, and account capabilities."
      modules={schoolOverviewModules.filter(({ href }) => ["/finance", "/reports"].includes(href))}
      title="Finance Officer"
      welcomeMessage="Finance and Bursar Workspace"
      icon={WalletCards}
      unavailableCapabilities={[
        "Payment and receipt records: backend lists are scoped to a student account, but the frontend overview has no payment/receipt list or account-detail workflow.",
        "External bank-file matching, reconciliation sessions, completion, reopening, and transaction-wide current status: no backend APIs define these workflows.",
      ]}
    >
      <FinancePage />
    </RoleDashboardLayout>
  );
}

export function AccountantBursarDashboardPage() {
  return (
    <RoleDashboardLayout
      description="A finance entry point reusing the existing API-backed summary, fee-structure, and account capabilities."
      modules={schoolOverviewModules.filter(({ href }) => ["/finance", "/reports"].includes(href))}
      title="Accountant / Bursar"
      icon={WalletCards}
      unavailableCapabilities={[
        "Payment and receipt records: backend lists are scoped to a student account, but the frontend overview has no payment/receipt list or account-detail workflow.",
        "External bank-file matching, reconciliation sessions, completion, reopening, and transaction-wide current status: no backend APIs define these workflows.",
      ]}
    >
      <FinancePage />
    </RoleDashboardLayout>
  );
}

// -----------------------------------------------------------------------------
// 6. Admissions Officer
// -----------------------------------------------------------------------------

function AdmissionsOfficerWorkspace() {
  const { school } = useAuth();
  const canReadAdmissions = school?.permissions.includes("admissions.application.read") ?? false;

  const applicationsQuery = useSchoolList<{
    id: string;
    givenName: string;
    familyName: string;
    status: string;
    createdAt: string;
  }>(
    "/admission-applications",
    { limit: 5, offset: 0 },
    { enabled: canReadAdmissions && Boolean(school?.id) },
  );

  return (
    <div className="space-y-6">
      <AdmissionsPipeline />

      <Card className="shadow-none">
        <CardHeader className="flex-row items-center justify-between pb-3">
          <div>
            <CardTitle className="text-base">Recent Application Intake</CardTitle>
            <p className="mt-1 text-xs text-muted-foreground">
              Latest candidate records awaiting review or placement.
            </p>
          </div>
          <Link to="/admissions" className="text-xs font-medium text-primary hover:underline">
            All applications &rarr;
          </Link>
        </CardHeader>
        <CardContent>
          {!canReadAdmissions ? (
            <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
              Admissions records are unavailable without admissions.application.read permission.
            </p>
          ) : applicationsQuery.isLoading ? (
            <div className="p-4 text-center text-sm text-muted-foreground">
              Loading recent applications...
            </div>
          ) : applicationsQuery.isError ? (
            <p className="rounded-lg border border-dashed p-4 text-center text-sm text-destructive">
              Unable to load admission applications.
            </p>
          ) : (applicationsQuery.data?.data?.length ?? 0) === 0 ? (
            <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
              No admission applications recorded for this school yet.
            </p>
          ) : (
            <ul className="divide-y text-sm">
              {applicationsQuery.data?.data.map((app) => (
                <li key={app.id} className="flex items-center justify-between py-2.5">
                  <div>
                    <p className="font-medium">
                      {app.givenName} {app.familyName}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Applied {new Date(app.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  <Badge variant="outline" className="text-xs capitalize">
                    {app.status.toLowerCase().replaceAll("_", " ")}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export function AdmissionsOfficerDashboardPage() {
  return (
    <RoleDashboardLayout
      description="Admissions workflow oversight for applicant intake, review stages, fee clearance, and student enrollment verification."
      icon={UserRoundPlus}
      modules={schoolOverviewModules.filter(({ href }) =>
        ["/admissions", "/students", "/reports"].includes(href),
      )}
      title="Admissions Officer"
      welcomeMessage="Admissions & Enrolment Workspace"
      moduleSectionTitle="Admissions modules"
      unavailableCapabilities={[
        "Applicant self-service portal: public registration and document upload APIs are pending Phase 04 joint review.",
        "Automated guardian document OCR verification: document verification currently requires manual staff review.",
      ]}
    >
      <AdmissionsOfficerWorkspace />
    </RoleDashboardLayout>
  );
}

export function RegistrarAdministratorDashboardPage() {
  return (
    <RoleDashboardLayout
      description="Student-record entry point reusing the existing school overview and student directory."
      modules={schoolOverviewModules.filter(({ href }) =>
        ["/dashboard", "/students"].includes(href),
      )}
      title="Registrar / Student Records"
      icon={ClipboardList}
      unavailableCapabilities={[]}
    >
      <RegistrarDashboardPage />
    </RoleDashboardLayout>
  );
}

// -----------------------------------------------------------------------------
// 7. Librarian
// -----------------------------------------------------------------------------

export function LibrarianDashboardPage() {
  return (
    <RoleDashboardLayout
      description="Library operations for the active school: catalog, categories, physical copies, issuing, renewals, returns, reservations, circulation policy, and the loan summary. Each capability appears only when the server grants the matching Library permission."
      modules={[{ href: "/library", name: "Library" }]}
      title="Librarian"
      icon={LibraryBig}
      unavailableCapabilities={[
        "No approved permission grant maps Library permissions to a Librarian role; access depends on the Library permissions the server returns.",
        "Borrowers are identified by Student or Staff profile ID; there is no borrower name search.",
        "The API reports an overdue count but provides no overdue-loan list; only loans on the current page are marked overdue.",
        "Copy records do not show whether a copy is on loan or held for a reservation.",
        "Borrower self-service, fines, and Library-to-Finance integration are not implemented by the Library API.",
      ]}
    >
      <LibraryPage />
    </RoleDashboardLayout>
  );
}

// -----------------------------------------------------------------------------
// 8. HR & Staff Manager
// -----------------------------------------------------------------------------

export function HrStaffManagerDashboardPage() {
  return (
    <RoleDashboardLayout
      description="Personnel management workspace for staff employment records, department structures, and teaching assignments."
      icon={UsersRound}
      modules={schoolOverviewModules.filter(({ href }) => ["/staff", "/reports"].includes(href))}
      title="HR & Staff Manager"
      welcomeMessage="Human Resources & Staff Administration"
      moduleSectionTitle="Personnel modules"
      unavailableCapabilities={[
        "Automated staff payroll computation and direct bank deposit export: payroll module is planned for Phase 12.",
        "Staff self-service leave requests: leave tracking currently requires administrative entry.",
      ]}
    >
      <StaffPage />
    </RoleDashboardLayout>
  );
}

// -----------------------------------------------------------------------------
// 9. Student
// -----------------------------------------------------------------------------

const studentPortalSections = [
  {
    id: "student-academic-overview",
    title: "Academic overview",
    description:
      "A personal academic summary is unavailable until a server-authorized student identity and self-service data scope are defined. No school-wide metrics are shown, and this does not mean the student has no academic records.",
  },
] as const;

function StudentPortalSection({ id, title, description }: (typeof studentPortalSections)[number]) {
  return (
    <section aria-labelledby={`${id}-heading`} className="min-w-0">
      <Card className="h-full shadow-none">
        <CardHeader className="pb-3">
          <h2 className="text-base font-semibold leading-6 tracking-tight" id={`${id}-heading`}>
            {title}
          </h2>
        </CardHeader>
        <CardContent>
          <p className="text-sm leading-6 text-muted-foreground">{description}</p>
        </CardContent>
      </Card>
    </section>
  );
}

export function StudentDashboardPage() {
  return (
    <RoleDashboardLayout
      description="A student portal integration point for personal information authorized by the server. No school-wide records are used as a substitute."
      modules={[]}
      title="Student"
      icon={UserRound}
      welcomeMessage="Student portal"
      moduleSectionTitle="Student access"
      emptyModulesMessage="No school-wide module links are used to infer personal student access."
      unavailableCapabilities={[]}
    >
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {studentPortalSections.map((section) => (
          <StudentPortalSection key={section.id} {...section} />
        ))}
        <StudentClassesSubjectsSection enrollments={null} />
        <StudentTimetableSection lessons={null} />
        <StudentAttendanceSection attendance={{ state: "unavailable" }} />
        <StudentResultsSection results={{ state: "unavailable" }} />
        <StudentFeesSection fees={{ state: "unavailable" }} />
        <StudentNotificationsSection />
        <StudentProfileSection student={null} placements={null} />
      </div>
    </RoleDashboardLayout>
  );
}

// -----------------------------------------------------------------------------
// 10. Parent
// -----------------------------------------------------------------------------

export function ParentDashboardPage() {
  return (
    <RoleDashboardLayout
      description="A future guardian workspace for children linked to the authenticated guardian by server-authorized relationships."
      modules={[]}
      title="Parent"
      welcomeMessage="Parent / Guardian portal"
      icon={UsersRound}
      unavailableCapabilities={[]}
    >
      <ParentChildAcademicOverviewSection linkedChildren={null} />
      <ParentChildAttendanceSection linkedChildren={null} />
      <ParentChildTimetableSection linkedChildren={null} />
      <ParentChildResultsSection linkedChildren={null} />
      <ParentChildFeesSection linkedChildren={null} />
      <ParentCommunicationsSection />
    </RoleDashboardLayout>
  );
}

export function ParentGuardianDashboardPage() {
  return (
    <RoleDashboardLayout
      description="A future guardian workspace for children linked to the authenticated guardian by server-authorized relationships."
      modules={[]}
      title="Parent / Guardian"
      icon={UsersRound}
      unavailableCapabilities={[]}
    >
      <ParentChildAcademicOverviewSection linkedChildren={null} />
      <ParentChildAttendanceSection linkedChildren={null} />
      <ParentChildTimetableSection linkedChildren={null} />
      <ParentChildResultsSection linkedChildren={null} />
      <ParentChildFeesSection linkedChildren={null} />
      <ParentCommunicationsSection />
    </RoleDashboardLayout>
  );
}
