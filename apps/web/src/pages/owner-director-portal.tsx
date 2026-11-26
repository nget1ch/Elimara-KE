import {
  ArrowRight,
  Banknote,
  BarChart3,
  Building2,
  CalendarDays,
  CheckCircle2,
  FileBarChart,
  GraduationCap,
  LayoutDashboard,
  ReceiptText,
  Settings,
  ShieldAlert,
  Users,
  WalletCards,
} from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { useAuth } from "@/app/auth-provider";
import { RequestError } from "@/components/api/request-state";
import {
  type OversightDataState,
  OversightStateNotice,
  oversightStateLabels,
  returnedAmount,
  returnedCount,
} from "@/components/dashboard/oversight-data-state";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { canViewReport } from "@/config/report-permissions";
import { ApiClientError } from "@/lib/api/client";
import { useSchoolData, useSchoolList } from "@/lib/api/school-data";
import { formatKes } from "@/lib/finance-format";

type AcademicYear = { id: string; name: string; status: "ACTIVE" | "INACTIVE" };
type Term = { id: string; name: string; status: "ACTIVE" | "INACTIVE" };
type AttendanceRow = { date: string; status: string; total: number };
type AcademicSummary = {
  assessmentCount: number;
  eligibleCount: number;
  enteredCount: number;
  missingCount: number;
  publishedCount: number;
};
type FinanceSummary = {
  from: string;
  to: string;
  paymentsReceived: string;
  paymentCount: number;
  chargeCount: number;
  outstandingCharges: string;
  unappliedCredit: string;
  reconciliationExceptionCount: number;
};

/**
 * Director portal section definitions.
 * Exported so app-shell can build sidebar navigation items from them.
 */
export const ownerSections = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard, path: "/leadership/owner-director" },
  { id: "performance", label: "School Performance", icon: BarChart3, path: "/leadership/owner-director/performance" },
  { id: "finance", label: "Financial Overview", icon: WalletCards, path: "/leadership/owner-director/finance" },
  { id: "reports", label: "Management Reports", icon: FileBarChart, path: "/leadership/owner-director/reports" },
  { id: "matters", label: "Important Matters", icon: ShieldAlert, path: "/leadership/owner-director/matters" },
] as const;

type OwnerSection = (typeof ownerSections)[number]["id"];

function localDate(value: Date) {
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
}

function datePeriods() {
  const to = new Date();
  const from = new Date(to);
  from.setDate(from.getDate() - 29);
  return { from: localDate(from), to: localDate(to) };
}

function ReportCard({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <Card className="shadow-none">
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
        {description && <p className="text-sm leading-6 text-muted-foreground">{description}</p>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function DataState({
  pending,
  error,
  retry,
  children,
}: {
  pending: boolean;
  error: Error | null;
  retry: () => unknown;
  children: ReactNode;
}) {
  if (pending) {
    return (
      <p className="text-sm text-muted-foreground" role="status">
        Loading authorized summary...
      </p>
    );
  }
  if (error) {
    if (error instanceof ApiClientError && error.status === 403) {
      return (
        <div role="status">
          <OversightStateNotice state="unauthorized">
            Unavailable: the server did not authorize this summary for the current school.
          </OversightStateNotice>
        </div>
      );
    }
    return (
      <div className="space-y-3">
        <RequestError error={error} />
        <button
          className="text-sm font-medium text-primary underline-offset-4 hover:underline"
          onClick={() => void retry()}
          type="button"
        >
          Retry
        </button>
      </div>
    );
  }
  return children;
}

function Metric({
  label,
  value,
  note,
  state,
}: {
  label: string;
  value: string | number;
  note: string;
  state?: OversightDataState;
}) {
  return (
    <div className="rounded-lg border p-4" data-oversight-state={state}>
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd
        className={
          state
            ? "mt-1 text-sm font-medium text-muted-foreground"
            : "mt-1 text-xl font-semibold tabular-nums"
        }
      >
        {value}
      </dd>
      <dd className="mt-1 text-xs leading-5 text-muted-foreground">{note}</dd>
    </div>
  );
}

/** A metric whose server value is missing or malformed: never shown as zero. */
function NotReturnedMetric({ label }: { label: string }) {
  return (
    <Metric
      label={label}
      note="The server did not return this value."
      state="unavailable"
      value={oversightStateLabels.unavailable}
    />
  );
}

function AmountMetric({ label, amount, note }: { label: string; amount: unknown; note: string }) {
  const value = returnedAmount(amount);
  return value === null ? (
    <NotReturnedMetric label={label} />
  ) : (
    <Metric label={label} note={note} value={formatKes(value)} />
  );
}

/** Payments received: a zero payment count means no payments were recorded, not a zero figure. */
function PaymentsMetric({ label, summary }: { label: string; summary: FinanceSummary }) {
  const count = returnedCount(summary.paymentCount);
  const amount = returnedAmount(summary.paymentsReceived);
  if (count === 0) {
    return (
      <Metric
        label={label}
        note="No payments were recorded in this reporting period."
        state="no-records"
        value={oversightStateLabels["no-records"]}
      />
    );
  }
  if (count === null || amount === null) return <NotReturnedMetric label={label} />;
  return <Metric label={label} note={`${count} recorded payments`} value={formatKes(amount)} />;
}

function ChargesMetric({ summary }: { summary: FinanceSummary }) {
  const count = returnedCount(summary.chargeCount);
  if (count === null) return <NotReturnedMetric label="Charges posted" />;
  if (count === 0) {
    return (
      <Metric
        label="Charges posted"
        note="No charges were posted in this reporting period."
        state="no-records"
        value={oversightStateLabels["no-records"]}
      />
    );
  }
  return <Metric label="Charges posted" note="In the selected reporting period" value={count} />;
}

function ReconciliationExceptionsMetric({ summary }: { summary: FinanceSummary }) {
  const count = returnedCount(summary.reconciliationExceptionCount);
  return count === null ? (
    <NotReturnedMetric label="Reconciliation exceptions" />
  ) : (
    <Metric
      label="Reconciliation exceptions"
      note="Count recorded for this reporting period; individual payments are not shown."
      value={count}
    />
  );
}

function ReportingWindow({ summary }: { summary: FinanceSummary }) {
  const isDate = (value: unknown) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
  if (!isDate(summary.from) || !isDate(summary.to)) return null;
  return (
    <p className="mt-3 text-xs leading-5 text-muted-foreground">
      Reporting window returned by the server: {summary.from} through {summary.to}.
    </p>
  );
}

function MissingCapability({ children }: { children: ReactNode }) {
  return <OversightStateNotice state="unavailable">{children}</OversightStateNotice>;
}

function NotAuthorized({ children }: { children: ReactNode }) {
  return <OversightStateNotice state="unauthorized">{children}</OversightStateNotice>;
}

/** Staff directory total: zero staff records is "no records entered", not a measured zero. */
function StaffTotal({ total }: { total: unknown }) {
  const count = returnedCount(total);
  if (count === null) {
    return (
      <OversightStateNotice state="unavailable">No staff summary returned.</OversightStateNotice>
    );
  }
  if (count === 0) {
    return (
      <OversightStateNotice state="no-records">
        No staff records have been entered.
      </OversightStateNotice>
    );
  }
  return <p className="text-2xl font-semibold tabular-nums">{count}</p>;
}

/** Sum of recorded attendance marks; an empty result means no marks were recorded. */
function attendanceMarkTotal(rows: unknown): number | "no-records" | null {
  if (!Array.isArray(rows)) return null;
  if (rows.length === 0) return "no-records";
  let total = 0;
  for (const row of rows as Array<{ total?: unknown }>) {
    const count = returnedCount(row?.total);
    if (count === null) return null;
    total += count;
  }
  return total;
}

/** Completeness notes established only from the counts in the academic summary. */
function AcademicCompleteness({ summary }: { summary: AcademicSummary }) {
  const assessments = returnedCount(summary.assessmentCount);
  const eligible = returnedCount(summary.eligibleCount);
  const missing = returnedCount(summary.missingCount);
  if (assessments === 0) {
    return (
      <OversightStateNotice state="no-records">
        No assessments have been recorded for this term.
      </OversightStateNotice>
    );
  }
  if (missing !== null && missing > 0) {
    return (
      <OversightStateNotice state="incomplete">
        {missing} eligible {missing === 1 ? "result has" : "results have"} not been entered yet.
      </OversightStateNotice>
    );
  }
  if (missing === 0 && eligible !== null && eligible > 0) {
    return (
      <OversightStateNotice state="zero">No eligible results are missing.</OversightStateNotice>
    );
  }
  return null;
}

function isAcademicSummary(value: unknown): value is AcademicSummary {
  if (!value || typeof value !== "object") return false;
  const summary = value as Record<string, unknown>;
  return [
    "assessmentCount",
    "eligibleCount",
    "enteredCount",
    "missingCount",
    "publishedCount",
  ].every((key) => returnedCount(summary[key]) !== null);
}

export function OwnerDirectorPortal() {
  const { school } = useAuth();
  const permissions = new Set(school?.permissions ?? []);
  const { section: sectionParam } = useParams<{ section?: string }>();
  const [section, setSection] = useState<OwnerSection>(
    () => ownerSections.find((s) => s.id === sectionParam)?.id ?? "dashboard",
  );

  useEffect(() => {
    if (sectionParam) {
      const match = ownerSections.find((s) => s.id === sectionParam);
      if (match) setSection(match.id);
    }
  }, [sectionParam]);

  const [academicYearId, setAcademicYearId] = useState("");
  const [termId, setTermId] = useState("");
  const { from, to } = datePeriods();

  const canReadAttendance = canViewReport("attendance", permissions);
  const canReadAcademics =
    canViewReport("academics", permissions) && permissions.has("academics.configuration.read");
  const canReadFinance = canViewReport("finance", permissions);
  const canReadStaff = canViewReport("staff", permissions);
  const canReadAnyReport = (["attendance", "academics", "finance", "staff"] as const).some(
    (report) => canViewReport(report, permissions),
  );

  const years = useSchoolList<AcademicYear>(
    "/academic-years",
    { limit: 100, offset: 0, status: "ACTIVE" },
    { enabled: canReadAcademics, retry: false },
  );
  const selectedYearId = academicYearId || years.data?.data[0]?.id || "";
  const terms = useSchoolList<Term>(
    "/terms",
    { academicYearId: selectedYearId || undefined, limit: 100, offset: 0, status: "ACTIVE" },
    { enabled: canReadAcademics && Boolean(selectedYearId), retry: false },
  );
  const selectedTermId = termId || terms.data?.data[0]?.id || "";

  const attendance = useSchoolData<{ data: AttendanceRow[] }>(
    "/reports/attendance",
    { from, to },
    { enabled: canReadAttendance, retry: false },
  );
  const academics = useSchoolData<{ data: AcademicSummary }>(
    "/reports/academics",
    { academicYearId: selectedYearId, termId: selectedTermId },
    { enabled: canReadAcademics && Boolean(selectedYearId && selectedTermId), retry: false },
  );
  const finance = useSchoolData<{ data: FinanceSummary }>(
    "/reports/finance",
    { from, to },
    { enabled: canReadFinance, retry: false },
  );
  const staff = useSchoolList<unknown>(
    "/reports/staff",
    { limit: 1, offset: 0 },
    { enabled: canReadStaff, retry: false },
  );

  const attendanceTotal = attendance.data ? attendanceMarkTotal(attendance.data.data) : undefined;
  const academicSummary = isAcademicSummary(academics.data?.data) ? academics.data.data : undefined;
  const financeSummary = finance.data?.data;
  const staffTotal = staff.data?.meta.total;
  const hasExistingReports = canReadAnyReport;

  return (
    <div className="space-y-6">
      <nav aria-label="School Owner portal sections" className="overflow-x-auto pb-1">
        <div className="flex min-w-max gap-2 border-b" role="tablist">
          {ownerSections.map(({ id, label, icon: Icon }) => (
            <button
              aria-controls={`owner-panel-${id}`}
              aria-selected={section === id}
              className={`inline-flex items-center gap-2 border-b-2 px-3 py-3 text-sm font-medium transition-colors ${
                section === id
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
              id={`owner-tab-${id}`}
              key={id}
              onClick={() => setSection(id)}
              role="tab"
              type="button"
            >
              <Icon aria-hidden="true" className="size-4" />
              {label}
            </button>
          ))}
        </div>
      </nav>

      <section
        aria-labelledby={`owner-tab-${section}`}
        id={`owner-panel-${section}`}
        role="tabpanel"
        tabIndex={0}
      >
        {section === "dashboard" && (
          <div className="space-y-6">
            {/* Executive Director Overview */}
            <div className="space-y-6">
              {/* Header banner */}
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                    Director's Portal
                  </h2>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    Welcome back. Live operational condition for {school?.name ? `${school.name} Campus` : "your institution"}.
                  </p>
                </div>
                <div className="flex items-center gap-2 self-start sm:self-auto">
                  <div className="inline-flex items-center gap-1.5 rounded-lg border bg-background/80 px-3 py-1.5 text-xs font-medium shadow-xs">
                    <CalendarDays className="size-3.5 text-muted-foreground" />
                    <span>Last 30 Days</span>
                  </div>
                </div>
              </div>

              {/* 4 Connected Live KPI Cards */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {/* KPI 1: Active Staff */}
                <div className="flex items-center justify-between rounded-xl border bg-card p-4 shadow-xs">
                  <div>
                    <div className="text-xs font-medium text-muted-foreground">Active Staff</div>
                    <div className="mt-1 text-2xl font-bold tracking-tight">
                      {typeof staffTotal === "number" ? (
                        <span>{staffTotal} active</span>
                      ) : (
                        <span className="text-sm font-normal text-muted-foreground">Not loaded</span>
                      )}
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {staffTotal === 0 ? "0 staff recorded" : "Authorized staff records"}
                    </div>
                  </div>
                  <div className="flex size-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-400">
                    <Users className="size-5" />
                  </div>
                </div>

                {/* KPI 2: Attendance Activity */}
                <div className="flex items-center justify-between rounded-xl border bg-card p-4 shadow-xs">
                  <div>
                    <div className="text-xs font-medium text-muted-foreground">Attendance Marks</div>
                    <div className="mt-1 text-2xl font-bold tracking-tight">
                      {attendance.isError || attendanceTotal === null ? (
                        <span className="text-sm font-normal text-muted-foreground">Unavailable</span>
                      ) : attendanceTotal === "no-records" ? (
                        <span>0 marks</span>
                      ) : typeof attendanceTotal === "number" ? (
                        <span>{attendanceTotal} marks</span>
                      ) : (
                        <span className="text-sm font-normal text-muted-foreground">—</span>
                      )}
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {attendanceTotal === "no-records" ? "No marks in 30 days" : "Recorded sessions"}
                    </div>
                  </div>
                  <div className="flex size-11 items-center justify-center rounded-xl bg-purple-50 text-purple-600 dark:bg-purple-950/50 dark:text-purple-400">
                    <GraduationCap className="size-5" />
                  </div>
                </div>

                {/* KPI 3: Fee Collections */}
                <div className="flex items-center justify-between rounded-xl border bg-card p-4 shadow-xs">
                  <div>
                    <div className="text-xs font-medium text-muted-foreground">Fee Collections</div>
                    <div className="mt-1 text-2xl font-bold tracking-tight">
                      {financeSummary && returnedCount(financeSummary.paymentCount) !== 0 && returnedAmount(financeSummary.paymentsReceived) && returnedAmount(financeSummary.paymentsReceived) !== "0.00" ? (
                        <span>KES {Math.round(parseFloat(returnedAmount(financeSummary.paymentsReceived)!))}</span>
                      ) : (
                        <span>KES 0</span>
                      )}
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {financeSummary?.paymentCount ? `${financeSummary.paymentCount} payments recorded` : "0 transactions recorded"}
                    </div>
                  </div>
                  <div className="flex size-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400">
                    <Banknote className="size-5" />
                  </div>
                </div>

                {/* KPI 4: Outstanding Balance */}
                <div className="flex items-center justify-between rounded-xl border bg-card p-4 shadow-xs">
                  <div>
                    <div className="text-xs font-medium text-muted-foreground">Outstanding Balance</div>
                    <div className="mt-1 text-2xl font-bold tracking-tight">
                      {financeSummary && returnedAmount(financeSummary.outstandingCharges) && returnedAmount(financeSummary.outstandingCharges) !== "0.00" ? (
                        <span>KES {Math.round(parseFloat(returnedAmount(financeSummary.outstandingCharges)!))}</span>
                      ) : (
                        <span>KES 0</span>
                      )}
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      Current student fee balance
                    </div>
                  </div>
                  <div className="flex size-11 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400">
                    <ReceiptText className="size-5" />
                  </div>
                </div>
              </div>

              {/* Middle Section: School Performance & Quick Actions */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                {/* School Performance visual section */}
                <div className="flex flex-col justify-between rounded-xl border bg-card p-5 shadow-xs lg:col-span-2">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-base font-semibold text-foreground">School Performance</h3>
                      <p className="text-xs text-muted-foreground">Attendance and activity trajectory</p>
                    </div>
                    <div className="flex items-center gap-4 text-xs">
                      <div className="flex items-center gap-1.5">
                        <span className="size-2 rounded-full bg-blue-600 dark:bg-blue-400" />
                        <span className="text-muted-foreground">This Period</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="size-2 rounded-full bg-slate-300 dark:bg-slate-700" />
                        <span className="text-muted-foreground">Previous Period</span>
                      </div>
                    </div>
                  </div>

                  {/* Dynamic or truthful empty state */}
                  <div className="mt-6 flex min-h-48 flex-col items-center justify-center rounded-lg border border-dashed p-6 text-center">
                    <BarChart3 className="size-8 text-muted-foreground/60" />
                    <div className="mt-2 text-sm font-medium text-foreground">
                      No performance timeline entries recorded
                    </div>
                    <div className="mt-1 max-w-sm text-xs leading-5 text-muted-foreground">
                      Attendance marks, assessment submissions, and financial receipts will generate period trend graphs once operational data is entered.
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t pt-3 text-xs text-muted-foreground">
                    <span>30-day reporting window: {from} through {to}</span>
                    <button
                      className="font-medium text-primary hover:underline"
                      onClick={() => setSection("performance")}
                      type="button"
                    >
                      View detailed performance →
                    </button>
                  </div>
                </div>

                {/* Quick Actions */}
                <div className="flex flex-col justify-between rounded-xl border bg-card p-5 shadow-xs">
                  <div>
                    <h3 className="text-base font-semibold text-foreground">Quick Actions</h3>
                    <p className="text-xs text-muted-foreground">Essential management workflows</p>

                    <div className="mt-4 space-y-2">
                      <button
                        className="flex w-full items-center justify-between rounded-lg border p-3 text-left transition-colors hover:bg-accent/50"
                        onClick={() => setSection("reports")}
                        type="button"
                      >
                        <div className="flex items-center gap-2.5">
                          <FileBarChart className="size-4 text-blue-600 dark:text-blue-400" />
                          <span className="text-sm font-medium">View Reports</span>
                        </div>
                        <ArrowRight className="size-4 text-muted-foreground" />
                      </button>

                      <button
                        className="flex w-full items-center justify-between rounded-lg border p-3 text-left transition-colors hover:bg-accent/50"
                        onClick={() => setSection("performance")}
                        type="button"
                      >
                        <div className="flex items-center gap-2.5">
                          <GraduationCap className="size-4 text-purple-600 dark:text-purple-400" />
                          <span className="text-sm font-medium">Review Academic Results</span>
                        </div>
                        <ArrowRight className="size-4 text-muted-foreground" />
                      </button>

                      <button
                        className="flex w-full items-center justify-between rounded-lg border p-3 text-left transition-colors hover:bg-accent/50"
                        onClick={() => setSection("finance")}
                        type="button"
                      >
                        <div className="flex items-center gap-2.5">
                          <WalletCards className="size-4 text-emerald-600 dark:text-emerald-400" />
                          <span className="text-sm font-medium">Check Finance Overview</span>
                        </div>
                        <ArrowRight className="size-4 text-muted-foreground" />
                      </button>

                      <Link
                        className="flex w-full items-center justify-between rounded-lg border p-3 text-left transition-colors hover:bg-accent/50"
                        to="/settings"
                      >
                        <div className="flex items-center gap-2.5">
                          <Settings className="size-4 text-slate-600 dark:text-slate-400" />
                          <span className="text-sm font-medium">Manage School Settings</span>
                        </div>
                        <ArrowRight className="size-4 text-muted-foreground" />
                      </Link>
                    </div>
                  </div>

                  <div className="mt-4 border-t pt-3 text-xs text-muted-foreground">
                    Direct access to authorized school modules
                  </div>
                </div>
              </div>

              {/* Bottom Row: Recent Activity & School Profile Information */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                {/* Recent Activity */}
                <div className="rounded-xl border bg-card p-5 shadow-xs">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-base font-semibold text-foreground">Recent Activity</h3>
                      <p className="text-xs text-muted-foreground">Latest events across modules</p>
                    </div>
                  </div>

                  <div className="mt-4 flex min-h-32 flex-col items-center justify-center rounded-lg border border-dashed p-6 text-center">
                    <CheckCircle2 className="size-6 text-muted-foreground/50" />
                    <div className="mt-2 text-sm font-medium text-foreground">No recent activity recorded</div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      Payments, academic submissions, and student transfers will be listed here.
                    </div>
                  </div>
                </div>

                {/* School Information */}
                <div className="rounded-xl border bg-card p-5 shadow-xs">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-base font-semibold text-foreground">School Information</h3>
                      <p className="text-xs text-muted-foreground">Institution configuration status</p>
                    </div>
                    <span className="inline-flex items-center rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                      Active
                    </span>
                  </div>

                  <div className="mt-4 flex items-start gap-3 rounded-lg border bg-muted/30 p-3.5">
                    <Building2 className="mt-0.5 size-5 text-muted-foreground" />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-foreground">
                        {school?.name ? `${school.name} Campus` : "School Campus"}
                      </div>
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        School ID: {school?.id ?? "Not assigned"}
                      </div>
                      <div className="mt-2 text-xs font-medium text-primary">
                        Director &amp; School Owner Oversight Scope
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Pristine Oversight Areas for Audit & Verification */}
            <div className="space-y-4 pt-4">
              <div className="border-b pb-2">
                <h2 className="text-base font-semibold text-foreground">Oversight Areas</h2>
                <p className="text-xs text-muted-foreground">
                  Read-only operational verifications authorized for director oversight.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <ReportCard title="Overall school health">
                  <MissingCapability>
                    Not assessed. No school-health or risk indicator is available from the current
                    API.
                  </MissingCapability>
                </ReportCard>
                <ReportCard title="Student enrollment">
                  <MissingCapability>
                    The Owner permission baseline does not grant student-record reporting, and no
                    separate enrollment aggregate is available. Student data is not requested.
                  </MissingCapability>
                </ReportCard>
                <ReportCard title="Total staff">
                  <DataState
                    error={canReadStaff ? staff.error : null}
                    pending={canReadStaff && staff.isPending}
                    retry={() => staff.refetch()}
                  >
                    {canReadStaff ? (
                      <StaffTotal total={staffTotal} />
                    ) : (
                      <NotAuthorized>Not available for this school permission context.</NotAuthorized>
                    )}
                  </DataState>
                </ReportCard>
                <ReportCard title="Attendance · 30 days">
                  <DataState
                    error={canReadAttendance ? attendance.error : null}
                    pending={canReadAttendance && attendance.isPending}
                    retry={() => attendance.refetch()}
                  >
                    {canReadAttendance ? (
                      attendanceTotal === "no-records" ? (
                        <OversightStateNotice state="no-records">
                          No attendance marks were recorded in this window.
                        </OversightStateNotice>
                      ) : typeof attendanceTotal === "number" ? (
                        <p className="text-2xl font-semibold tabular-nums">{attendanceTotal}</p>
                      ) : (
                        <OversightStateNotice state="unavailable">
                          No attendance summary returned.
                        </OversightStateNotice>
                      )
                    ) : (
                      <NotAuthorized>Not available for this school permission context.</NotAuthorized>
                    )}
                  </DataState>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    Recorded attendance marks, not an attendance-rate estimate.
                  </p>
                </ReportCard>
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <ReportCard title="Academic progress">
                  <DataState
                    error={canReadAcademics ? academics.error : null}
                    pending={canReadAcademics && academics.isPending}
                    retry={() => academics.refetch()}
                  >
                    {canReadAcademics ? (
                      academicSummary ? (
                        <div className="space-y-3">
                          <p className="text-sm">
                            {academicSummary.enteredCount} of {academicSummary.eligibleCount} eligible
                            results entered; {academicSummary.publishedCount} assessments published.
                          </p>
                          <AcademicCompleteness summary={academicSummary} />
                        </div>
                      ) : (
                        <p className="text-sm text-muted-foreground">
                          No active academic year, term, or report summary is available.
                        </p>
                      )
                    ) : (
                      <NotAuthorized>Not available for this school permission context.</NotAuthorized>
                    )}
                  </DataState>
                  <p className="mt-2 text-xs leading-5 text-muted-foreground">
                    The existing report measures assessment completeness, not marks or grades.
                  </p>
                </ReportCard>

                <ReportCard title="Fee collections and balances">
                  <DataState
                    error={canReadFinance ? finance.error : null}
                    pending={canReadFinance && finance.isPending}
                    retry={() => finance.refetch()}
                  >
                    {canReadFinance && financeSummary ? (
                      <>
                        <dl className="grid gap-3 sm:grid-cols-2">
                          <PaymentsMetric label="Collected · 30 days" summary={financeSummary} />
                          <AmountMetric
                            amount={financeSummary.outstandingCharges}
                            label="Outstanding charges"
                            note="Current balance at report time"
                          />
                          <AmountMetric
                            amount={financeSummary.unappliedCredit}
                            label="Unapplied credit"
                            note="Current balance at report time"
                          />
                          <ReconciliationExceptionsMetric summary={financeSummary} />
                        </dl>
                        <ReportingWindow summary={financeSummary} />
                      </>
                    ) : canReadFinance ? (
                      <OversightStateNotice state="unavailable">
                        No financial summary returned.
                      </OversightStateNotice>
                    ) : (
                      <NotAuthorized>Not available for this school permission context.</NotAuthorized>
                    )}
                  </DataState>
                </ReportCard>
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <ReportCard title="Important developments">
                  <MissingCapability>
                    The current API has no school-wide developments or serious-incident feed. No alert
                    state is inferred from routine operational data.
                  </MissingCapability>
                </ReportCard>
              </div>
            </div>
          </div>
        )}

        {section === "performance" && (
          <div className="space-y-4">
            <div className="grid gap-4 lg:grid-cols-2">
              <ReportCard
                description="Existing school-wide summaries only; no student-level records are requested here."
                title="Academic progress"
              >
                {canReadAcademics ? (
                  <div className="space-y-4">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="space-y-1 text-sm">
                        <span className="text-xs font-medium text-muted-foreground">
                          Academic year
                        </span>
                        <select
                          className="h-10 w-full rounded-md border border-input bg-background px-3"
                          onChange={(event) => {
                            setAcademicYearId(event.target.value);
                            setTermId("");
                          }}
                          value={selectedYearId}
                        >
                          <option value="">Choose a year</option>
                          {years.data?.data.map((year) => (
                            <option key={year.id} value={year.id}>
                              {year.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="space-y-1 text-sm">
                        <span className="text-xs font-medium text-muted-foreground">Term</span>
                        <select
                          className="h-10 w-full rounded-md border border-input bg-background px-3"
                          disabled={!selectedYearId || terms.isPending}
                          onChange={(event) => setTermId(event.target.value)}
                          value={selectedTermId}
                        >
                          <option value="">Choose a term</option>
                          {terms.data?.data.map((term) => (
                            <option key={term.id} value={term.id}>
                              {term.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    {years.isPending && <p role="status">Loading academic years...</p>}
                    {years.isError && (
                      <DataState error={years.error} pending={false} retry={() => years.refetch()}>
                        {null}
                      </DataState>
                    )}
                    {terms.isError && (
                      <DataState error={terms.error} pending={false} retry={() => terms.refetch()}>
                        {null}
                      </DataState>
                    )}
                    <DataState
                      error={academics.error}
                      pending={academics.isPending}
                      retry={() => academics.refetch()}
                    >
                      {academicSummary ? (
                        <div className="space-y-3">
                          <dl className="grid gap-3 sm:grid-cols-2">
                            <Metric
                              label="Eligible results entered"
                              value={`${academicSummary.enteredCount} / ${academicSummary.eligibleCount}`}
                              note={`${academicSummary.missingCount} still missing`}
                            />
                            <Metric
                              label="Published assessments"
                              value={academicSummary.publishedCount}
                              note={`${academicSummary.assessmentCount} assessments in this summary`}
                            />
                          </dl>
                          <AcademicCompleteness summary={academicSummary} />
                        </div>
                      ) : (
                        <p className="text-sm text-muted-foreground">
                          Choose an active academic year and term with a report summary.
                        </p>
                      )}
                    </DataState>
                  </div>
                ) : (
                  <NotAuthorized>
                    Academic reporting is not available for this school permission context.
                  </NotAuthorized>
                )}
              </ReportCard>

              <ReportCard
                description={`Current reporting window: ${from} through ${to}.`}
                title="Attendance summary"
              >
                {canReadAttendance ? (
                  <DataState
                    error={attendance.error}
                    pending={attendance.isPending}
                    retry={() => attendance.refetch()}
                  >
                    {attendance.data?.data.length ? (
                      <div className="space-y-2">
                        {attendance.data.data.slice(0, 8).map((row) => (
                          <div
                            className="flex items-center justify-between gap-3 border-b py-2 text-sm last:border-0"
                            key={`${row.date}-${row.status}`}
                          >
                            <span>{row.date}</span>
                            <span className="text-muted-foreground">{row.status}</span>
                            <span className="font-medium tabular-nums">{row.total}</span>
                          </div>
                        ))}
                        <p className="text-xs leading-5 text-muted-foreground">
                          Showing at most eight daily status rows. The API does not provide a
                          previous-period comparison or attendance rate.
                        </p>
                      </div>
                    ) : attendanceTotal === "no-records" ? (
                      <OversightStateNotice state="no-records">
                        No attendance records in this reporting window.
                      </OversightStateNotice>
                    ) : (
                      <OversightStateNotice state="unavailable">
                        No attendance summary returned.
                      </OversightStateNotice>
                    )}
                  </DataState>
                ) : (
                  <NotAuthorized>
                    Attendance reporting is not available for this school permission context.
                  </NotAuthorized>
                )}
              </ReportCard>

              <ReportCard title="Staff and departments">
                {canReadStaff ? (
                  <DataState
                    error={staff.error}
                    pending={staff.isPending}
                    retry={() => staff.refetch()}
                  >
                    <StaffTotal total={staffTotal} />
                    <p className="mt-1 text-xs text-muted-foreground">
                      Staff directory total. No workload or performance rating is available.
                    </p>
                  </DataState>
                ) : (
                  <NotAuthorized>
                    Staff reporting is not available for this school permission context.
                  </NotAuthorized>
                )}
                <p className="mt-3 text-sm text-muted-foreground">
                  Department comparisons and staff performance summaries are not exposed by the
                  current API.
                </p>
              </ReportCard>

              <ReportCard title="Enrollment and retention">
                <MissingCapability>
                  The Owner permission baseline denies student-record reporting, and the API has no
                  separate enrollment/retention aggregate. No student endpoint is requested.
                </MissingCapability>
              </ReportCard>
            </div>
          </div>
        )}

        {section === "finance" && (
          <ReportCard
            description={`Read-only finance report for ${from} through ${to}. Outstanding and unapplied balances are current at report time.`}
            title="Financial overview"
          >
            {canReadFinance ? (
              <DataState
                error={finance.error}
                pending={finance.isPending}
                retry={() => finance.refetch()}
              >
                {financeSummary ? (
                  <>
                    <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                      <PaymentsMetric label="Payments received" summary={financeSummary} />
                      <AmountMetric
                        amount={financeSummary.outstandingCharges}
                        label="Outstanding charges"
                        note="Current balance at report time"
                      />
                      <AmountMetric
                        amount={financeSummary.unappliedCredit}
                        label="Unapplied credit"
                        note="Current balance at report time"
                      />
                      <ChargesMetric summary={financeSummary} />
                      <ReconciliationExceptionsMetric summary={financeSummary} />
                    </dl>
                    <ReportingWindow summary={financeSummary} />
                  </>
                ) : (
                  <OversightStateNotice state="unavailable">
                    No finance summary returned.
                  </OversightStateNotice>
                )}
              </DataState>
            ) : (
              <NotAuthorized>
                Financial reporting is not available for this school permission context.
              </NotAuthorized>
            )}
            <p className="mt-4 text-sm leading-6 text-muted-foreground">
              Expenditure, budget performance, and previous-period financial comparisons are not
              exposed by the current API. This view does not offer transaction management.
            </p>
          </ReportCard>
        )}

        {section === "reports" && (
          <ReportCard
            description="Use existing permission-gated source reports. Owner oversight comes from school records; Owner decision actions are not currently supported."
            title="Management reports"
          >
            {hasExistingReports ? (
              <Link
                className="inline-flex min-h-10 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
                to="/reports"
              >
                Open available school reports
              </Link>
            ) : (
              <p className="text-sm text-muted-foreground">
                No source reports are available for this school permission context.
              </p>
            )}
            <ul className="mt-4 list-disc space-y-2 pl-5 text-sm leading-6 text-muted-foreground">
              <li>Owner decision recording is not available.</li>
              <li>Current reports do not provide academic outcomes or period comparisons.</li>
            </ul>
          </ReportCard>
        )}

        {section === "matters" && (
          <ReportCard
            description="Exceptional issues should be escalated only through a supported, server-owned workflow."
            title="Important matters"
          >
            <MissingCapability>
              No important-matters or serious-alert feed is available. The portal cannot show school
              incidents, financial risks, staffing escalations, or decisions awaiting the Owner; it
              does not create placeholder alerts from routine reports.
            </MissingCapability>
          </ReportCard>
        )}
      </section>

      <p className="sr-only" aria-live="polite">
        {ownerSections.find((item) => item.id === section)?.label} section selected.
      </p>
    </div>
  );
}
