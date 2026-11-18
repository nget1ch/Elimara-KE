import { BarChart3, FileBarChart, LayoutDashboard, ShieldAlert, WalletCards } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Link } from "react-router";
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
const ownerSections = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "performance", label: "School Performance", icon: BarChart3 },
  { id: "finance", label: "Financial Overview", icon: WalletCards },
  { id: "reports", label: "Management Reports", icon: FileBarChart },
  { id: "matters", label: "Important Matters", icon: ShieldAlert },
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
  const [section, setSection] = useState<OwnerSection>("dashboard");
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
      <nav aria-label="School Owner portal sections" className="overflow-x-auto">
        <div className="flex min-w-max gap-2 border-b" role="tablist">
          {ownerSections.map(({ id, label, icon: Icon }) => (
            <button
              aria-controls={`owner-panel-${id}`}
              aria-selected={section === id}
              className={`inline-flex items-center gap-2 border-b-2 px-3 py-3 text-sm font-medium ${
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
      >
        {section === "dashboard" && (
          <div className="space-y-5">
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
