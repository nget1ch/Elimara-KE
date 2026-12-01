import { WalletCards } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useAuth } from "@/app/auth-provider";
import {
  DashboardDataTable,
  DashboardPageHeading,
} from "@/components/dashboard/dashboard-primitives";
import { SummaryCard } from "@/components/dashboard/summary-card";
import { FinancePortalLayout, type FinancePortalTabId } from "@/components/layout/finance-portal-layout";
import { FeeStructureDeactivateButton } from "@/components/finance/fee-structure-deactivate";
import { FeeStructureEditor } from "@/components/finance/fee-structure-editor";
import { PaymentWorkspace, type StudentChoice } from "@/components/finance/payment-workspace";
import { ReceiptBrowser } from "@/components/finance/receipt-browser";
import { ReceiptView } from "@/components/finance/receipt-view";
import { BulkChargeWorkflow } from "@/components/finance/bulk-charge-workflow";
import { FinanceOfficerDashboard } from "@/components/finance/finance-officer-dashboard";
import { Button } from "@/components/ui/button";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  UnauthorizedState,
} from "@/components/ui/data-states";
import { ApiClientError, downloadReport } from "@/lib/api/client";
import { useSchoolData, useSchoolList } from "@/lib/api/school-data";
import { formatKes } from "@/lib/finance-format";

const pageSize = 25;

type FeeStructure = {
  id: string;
  name: string;
  academicYearId: string;
  termId: string;
  classId: string;
  status: "ACTIVE" | "INACTIVE";
  editable?: boolean;
  postedChargeCount?: number;
  items: Array<{ id: string; name: string; amount: string }>;
};

type FinancialAccount = {
  accountId: string;
  studentId: string;
  admissionNumber: string;
  studentGivenName: string;
  studentFamilyName: string;
  totalPayments: string;
  outstandingCharges: string;
  unappliedCredit: string;
  balanceDue: string;
  netBalance: string;
};

type FinanceSection = "dashboard" | "structures" | "accounts" | "payments" | "receipts" | "bulk-charges";

type ReceiptRecord = {
  id: string;
  paymentId: string;
  admissionNumber: string;
  studentGivenName: string;
  studentFamilyName: string;
  amount: string;
  method: string;
  reference: string | null;
  receivedAt: string;
  issuedAt: string;
};

type FinanceReport = {
  from: string;
  to: string;
  paymentsReceived: string;
  paymentCount: number;
  chargeCount: number;
  outstandingCharges: string;
  unappliedCredit: string;
  reconciliationExceptionCount: number;
  feesBilled?: string;
  feesCollected?: string;
  collectionRate?: string;
  todayCollections?: string;
  todayPaymentCount?: number;
  studentsWithBalanceCount?: number;
  activeExceptionCount?: number;
};

function localDate(value: Date) {
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
}

export function FinancePage() {
  const { school } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState<FinancePortalTabId>("dashboard");
  const permissions = new Set(school?.permissions ?? []);
  const canReadStructures = permissions.has("finance.fees.read");
  const canManageStructures = permissions.has("finance.fees.manage");
  const canReadAccounts = permissions.has("finance.accounts.read");
  const canReadPayments = permissions.has("finance.payments.read");
  const canPostCharges = permissions.has("finance.charges.post");
  const canRecordPayments = permissions.has("finance.payments.record");
  const canReadReceipts = permissions.has("finance.receipts.read");
  const canManageAllocations = permissions.has("finance.adjustments.manage");
  const canManageRefunds = permissions.has("finance.refunds.manage");
  const canManageAdjustments = permissions.has("finance.adjustments.manage");
  const canReconcilePayments = permissions.has("finance.payments.reconcile");
  const canReadStudents = permissions.has("students.profile.read");
  const canOpenPayments =
    canReadPayments ||
    canPostCharges ||
    canRecordPayments ||
    canManageRefunds ||
    canManageAdjustments ||
    canReconcilePayments;
  const canReadReport = permissions.has("finance.reports.read");
  const canExportFinanceReport =
    canReadReport &&
    permissions.has("reports.finance.read") &&
    permissions.has("reports.exports.generate");

  const urlSection = (searchParams.get("section") ?? "") as FinanceSection;
  const activeSection: FinanceSection =
    urlSection === "dashboard" && canReadReport
      ? "dashboard"
      : urlSection === "bulk-charges" && canPostCharges
        ? "bulk-charges"
        : urlSection === "payments" && canOpenPayments
          ? "payments"
          : urlSection === "receipts" && canReadReceipts
            ? "receipts"
            : urlSection === "accounts" && canReadAccounts
              ? "accounts"
              : urlSection === "structures" && (canReadStructures || canManageStructures)
                ? "structures"
                : canReadReport
                  ? "dashboard"
                  : canReadStructures || canManageStructures
                    ? "structures"
                    : canReadAccounts
                      ? "accounts"
                      : "payments";

  useEffect(() => {
    setActiveTab(activeSection as FinancePortalTabId);
  }, [activeSection]);
  const [to, setTo] = useState(() => localDate(new Date()));
  const [structureOffset, setStructureOffset] = useState(0);
  const [accountOffset, setAccountOffset] = useState(0);
  const [accountSearchInput, setAccountSearchInput] = useState("");
  const [accountSearch, setAccountSearch] = useState("");
  const [selectedStudentForPayment, setSelectedStudentForPayment] =
    useState<StudentChoice | null>(null);
  const [selectedReceipt, setSelectedReceipt] = useState<ReceiptRecord | null>(null);

  useEffect(() => {
    const nextSearch = accountSearchInput.trim();
    if (nextSearch === accountSearch) return;
    const timer = setTimeout(() => {
      setAccountSearch(nextSearch);
      setAccountOffset(0);
    }, 300);
    return () => clearTimeout(timer);
  }, [accountSearchInput, accountSearch]);

  const [feeStructureMessage, setFeeStructureMessage] = useState("");
  const [exportingReport, setExportingReport] = useState(false);
  const [reportExportError, setReportExportError] = useState<Error | null>(null);
  const [from, setFrom] = useState(() => {
    const date = new Date();
    date.setDate(date.getDate() - 29);
    return localDate(date);
  });
  const periodError = financePeriodError(from, to);
  const invalidPeriod = periodError !== null;
  const report = useSchoolData<{ data: FinanceReport }>(
    "/finance/reports/summary",
    { from, to },
    { enabled: canReadReport && !invalidPeriod },
  );

  async function exportFinanceReport() {
    if (!school || !canExportFinanceReport || invalidPeriod || exportingReport) return;
    const query = new URLSearchParams({ from, to });
    setReportExportError(null);
    setExportingReport(true);
    try {
      await downloadReport(
        `/schools/${encodeURIComponent(school.id)}/reports/finance/export.csv?${query.toString()}`,
        "finance.csv",
      );
    } catch (error) {
      setReportExportError(
        error instanceof Error ? error : new Error("The finance report could not be exported."),
      );
    } finally {
      setExportingReport(false);
    }
  }
  const structures = useSchoolList<FeeStructure>(
    "/finance/fee-structures",
    {
      limit: pageSize,
      offset: structureOffset,
    },
    { enabled: canReadStructures && activeSection === "structures" },
  );
  const accounts = useSchoolList<FinancialAccount>(
    "/finance/accounts",
    {
      limit: pageSize,
      offset: accountOffset,
      search: accountSearch || undefined,
    },
    { enabled: canReadAccounts && activeSection === "accounts" },
  );

  if (
    !canReadStructures &&
    !canManageStructures &&
    !canReadAccounts &&
    !canOpenPayments &&
    !canReadReceipts &&
    !canReadReport
  ) {
    return (
      <div className="mx-auto max-w-3xl rounded-xl border p-8">
        <UnauthorizedState
          description="The server returned no finance read permissions for this school context."
          title="Finance access unavailable"
        />
      </div>
    );
  }

  return (
    <FinancePortalLayout
      activeTab={activeTab as FinancePortalTabId}
      onTabChange={(tab) => {
        const newParams = new URLSearchParams(searchParams);
        newParams.set("section", tab);
        setSearchParams(newParams);
      }}
    >
      <div className="space-y-6">
        <DashboardPageHeading
          eyebrow="School finance"
          title="Finance"
          description="Review permitted fee structures, student balances, payment records, and finance summaries. Payment entries are staff-reported manual records, not gateway confirmations."
        />

      {canReadReport && (
        <section aria-label="Finance summary" className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h3 className="text-base font-semibold">Financial summary</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                API-reported collections and current balances. The period uses inclusive UTC dates;
                current balances reflect report execution.
              </p>
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <label className="space-y-1 text-xs text-muted-foreground">
                <span className="block">From</span>
                <input
                  aria-label="Finance summary from"
                  className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground"
                  onChange={(event) => setFrom(event.target.value)}
                  type="date"
                  value={from}
                />
              </label>
              <label className="space-y-1 text-xs text-muted-foreground">
                <span className="block">To</span>
                <input
                  aria-label="Finance summary to"
                  className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground"
                  onChange={(event) => setTo(event.target.value)}
                  type="date"
                  value={to}
                />
              </label>
              <Button
                disabled={invalidPeriod}
                onClick={() => void report.refetch()}
                size="sm"
                variant="outline"
              >
                Refresh
              </Button>
              {canExportFinanceReport && (
                <Button
                  disabled={invalidPeriod || exportingReport}
                  onClick={() => void exportFinanceReport()}
                  size="sm"
                  variant="outline"
                >
                  {exportingReport ? "Generating CSV..." : "Download finance CSV"}
                </Button>
              )}
            </div>
          </div>
          {report.data && !report.isError && !invalidPeriod && (
            <p className="text-xs text-muted-foreground" role="note">
              Report period: {report.data.data.from} through {report.data.data.to} (inclusive UTC).
              CSV export uses the same dates and authoritative finance report source.
            </p>
          )}
          {invalidPeriod && (
            <p className="text-sm text-destructive" role="alert">
              {periodError}
            </p>
          )}
          {reportExportError instanceof ApiClientError && reportExportError.status === 403 ? (
            <UnauthorizedState
              description="The server denied finance report export access. Export requires reports.exports.generate, reports.finance.read, and finance.reports.read."
              title="Finance report export access denied"
            />
          ) : reportExportError ? (
            <ErrorState
              message={`The finance report could not be exported. ${reportExportError.message}`}
              onRetry={() => void exportFinanceReport()}
            />
          ) : null}
          {invalidPeriod ? null : report.isPending ? (
            <LoadingState className="min-h-32" message="Loading financial summary..." />
          ) : report.isError && isPermissionDenied(report.error) ? (
            <UnauthorizedState
              description="The server denied access to the financial summary for this school."
              title="Financial summary access denied"
            />
          ) : report.isError ? (
            <ErrorState
              message="The financial summary could not be loaded."
              onRetry={() => void report.refetch()}
            />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <SummaryCard
                item={{
                  title: "Fees billed",
                  description: "Charges posted",
                  icon: WalletCards,
                  value: formatKes(report.data.data.feesBilled ?? "0.00"),
                  subtext: `${report.data.data.chargeCount} charges posted`,
                }}
              />
              <SummaryCard
                item={{
                  title: "Fees collected",
                  description: "Payments received",
                  icon: WalletCards,
                  value: formatKes(
                    report.data.data.feesCollected ?? report.data.data.paymentsReceived,
                  ),
                  subtext: `${report.data.data.paymentCount} payments in the period`,
                }}
              />
              <SummaryCard
                item={{
                  title: "Outstanding fees",
                  description: "Current unsatisfied balance",
                  icon: WalletCards,
                  value: formatKes(report.data.data.outstandingCharges),
                  subtext: "Current balance at report time",
                }}
              />
              <SummaryCard
                item={{
                  title: "Collection rate",
                  description: "Fee collection realization rate",
                  icon: WalletCards,
                  value: report.data.data.collectionRate ?? "N/A",
                  subtext: "Net collections vs fees billed",
                }}
              />
              <SummaryCard
                item={{
                  title: "Today's collections",
                  description: "School-local collections today",
                  icon: WalletCards,
                  value: formatKes(report.data.data.todayCollections ?? "0.00"),
                  subtext: `${report.data.data.todayPaymentCount ?? 0} payments today`,
                }}
              />
              <SummaryCard
                item={{
                  title: "Students with balance",
                  description: "Active accounts with balance due",
                  icon: WalletCards,
                  value: report.data.data.studentsWithBalanceCount ?? 0,
                  subtext: "Students with balance > KES 0",
                }}
              />
              <SummaryCard
                item={{
                  title: "Reconciliation exceptions",
                  description: "Unresolved reconciliation exceptions",
                  icon: WalletCards,
                  value:
                    report.data.data.activeExceptionCount ??
                    report.data.data.reconciliationExceptionCount,
                  subtext: `${report.data.data.reconciliationExceptionCount} exceptions in period`,
                }}
              />
              <SummaryCard
                item={{
                  title: "Unapplied payments",
                  description: "Current unallocated payment amount",
                  icon: WalletCards,
                  value: formatKes(report.data.data.unappliedCredit),
                  subtext: "Current balance at report time",
                }}
              />
            </div>
          )}
          <p className="text-xs text-muted-foreground">
            <Link className="text-primary underline-offset-4 hover:underline" to="/reports">
              Open authorized reports
            </Link>
          </p>
        </section>
      )}

      {(canReadAccounts || canReadStructures || canManageStructures || canOpenPayments || canReadReceipts || canPostCharges || canReadReport) && (
        <section className="space-y-4">
          {activeSection === "dashboard" ? (
            <FinanceOfficerDashboard onNavigateTo={(section) => {
              const newParams = new URLSearchParams(searchParams);
              newParams.set("section", section);
              setSearchParams(newParams);
            }} />
            ) : activeSection === "bulk-charges" ? (
              <BulkChargeWorkflow />
            ) : activeSection === "receipts" ? (
              <ReceiptBrowser
                canReadReceipts={canReadReceipts}
                onSelectReceipt={(receipt) => setSelectedReceipt(receipt)}
              />
            ) : activeSection === "payments" ? (
              <PaymentWorkspace
                key={school?.id ?? "no-school"}
                canManageAdjustments={canManageAdjustments}
                canManageAllocations={canManageAllocations}
                canManageRefunds={canManageRefunds}
                canReconcilePayments={canReconcilePayments}
                canReadAccounts={canReadAccounts}
                canReadPayments={canReadPayments}
                canReadReceipts={canReadReceipts}
                canPostCharges={canPostCharges}
                canReadStudents={canReadStudents}
                canRecordPayments={canRecordPayments}
                initialStudent={selectedStudentForPayment}
              />
            ) : (
              activeSection === "structures" &&
              canManageStructures && (
                <div className="flex flex-col gap-3 border-b pb-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h3 className="font-semibold">Manage fee structures</h3>
                    <p className="text-sm text-muted-foreground">
                      Create class-specific structures from active academic configuration.
                    </p>
                    {feeStructureMessage && (
                      <p className="mt-1 text-sm text-green-700" role="status">
                        {feeStructureMessage}
                      </p>
                    )}
                  </div>
                  <FeeStructureEditor
                    key={school?.id ?? "no-school"}
                    onSaved={() => {
                      setStructureOffset(0);
                      setFeeStructureMessage("Fee structure created successfully.");
                    }}
                  />
                </div>
              )
            )}
            {activeSection === "accounts" && (
              <label className="block space-y-1 text-sm">
                <span className="font-medium">Search student accounts</span>
                <input
                  aria-label="Search student accounts"
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-foreground sm:max-w-md"
                  maxLength={100}
                  onChange={(event) => setAccountSearchInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      const next = accountSearchInput.trim();
                      if (next !== accountSearch) {
                        setAccountSearch(next);
                        setAccountOffset(0);
                      }
                    }
                  }}
                  placeholder="Admission number or student name"
                  type="search"
                  value={accountSearchInput}
                />
              </label>
            )}
            {activeSection === "structures" ? (
              !canReadStructures ? (
                <UnauthorizedState
                  description="You can create fee structures, but listing them requires the separate finance.fees.read permission."
                  title="Fee structure list access unavailable"
                />
              ) : structures.isPending ? (
                <LoadingState className="min-h-32" message="Loading fee structures..." />
              ) : structures.isError ? (
                <FinanceRequestError
                  error={structures.error}
                  message="Fee structures could not be loaded."
                  onRetry={() => void structures.refetch()}
                />
              ) : structures.data.data.length === 0 ? (
                <EmptyState
                  className="min-h-36 justify-center"
                  description="No fee structures were returned for this school."
                  title="No fee structures"
                />
              ) : (
                <>
                  <DashboardDataTable
                    caption="School fee structures"
                    headers={[
                      "Fee structure",
                      "Academic year",
                      "Term",
                      "Class",
                      "Items",
                      "Status",
                      ...(canManageStructures ? ["Actions"] : []),
                    ]}
                  >
                    {structures.data.data.map((item) => (
                      <tr className="border-t" key={item.id}>
                        <th className="px-4 py-3 text-left font-medium" scope="row">
                          {item.name}
                        </th>
                        <td className="px-4 py-3">{item.academicYearId}</td>
                        <td className="px-4 py-3">{item.termId}</td>
                        <td className="px-4 py-3">{item.classId}</td>
                        <td className="px-4 py-3">
                          <ul className="space-y-1">
                            {item.items.map((feeItem) => (
                              <li
                                className="flex flex-wrap justify-between gap-x-3"
                                key={feeItem.id}
                              >
                                <span>{feeItem.name}</span>
                                <span className="font-medium tabular-nums">
                                  {formatKes(feeItem.amount)}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </td>
                        <td className="px-4 py-3">{item.status.toLowerCase()}</td>
                        {canManageStructures && (
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap gap-2">
                              {item.status === "ACTIVE" && item.editable !== false ? (
                                <FeeStructureEditor
                                  onSaved={() => {
                                    setFeeStructureMessage(`"${item.name}" was updated.`);
                                    void structures.refetch();
                                  }}
                                  structure={{ ...item, editable: item.editable ?? true, postedChargeCount: item.postedChargeCount ?? 0 }}
                                />
                              ) : null}
                              {item.status === "ACTIVE" ? (
                                <FeeStructureDeactivateButton
                                  onDeactivated={(name) => {
                                    setFeeStructureMessage(`"${name}" was deactivated.`);
                                    void structures.refetch();
                                  }}
                                  structure={item}
                                />
                              ) : null}
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </DashboardDataTable>
                  <p className="text-xs text-muted-foreground">
                    Showing {pageRange(structureOffset, structures.data.data.length)} of{" "}
                    {structures.data.meta.total} fee structures.
                  </p>
                  <FinancePagination
                    count={structures.data.data.length}
                    offset={structureOffset}
                    onNext={() => setStructureOffset((offset) => offset + pageSize)}
                    onPrevious={() =>
                      setStructureOffset((offset) => Math.max(0, offset - pageSize))
                    }
                    total={structures.data.meta.total}
                  />
                </>
              )
            ) : accounts.isPending ? (
              <LoadingState className="min-h-32" message="Loading student accounts..." />
            ) : accounts.isError ? (
              <FinanceRequestError
                error={accounts.error}
                message="Student accounts could not be loaded."
                onRetry={() => void accounts.refetch()}
              />
            ) : accounts.data.data.length === 0 ? (
              <EmptyState
                className="min-h-36 justify-center"
                description="No financial accounts were returned for this school."
                title="No financial accounts"
              />
            ) : (
              <>
                <DashboardDataTable
                  caption="School student financial accounts"
                  headers={[
                    "Admission number",
                    "Student",
                    "Payments recorded",
                    "Outstanding charges",
                    "Unapplied credit",
                    "Balance due",
                    ...(canOpenPayments ? ["Actions"] : []),
                  ]}
                >
                  {accounts.data.data.map((account) => (
                    <tr className="border-t" key={account.accountId}>
                      <th className="px-4 py-3 text-left font-medium" scope="row">
                        {account.admissionNumber}
                      </th>
                      <td className="px-4 py-3">
                        {account.studentGivenName} {account.studentFamilyName}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                        {formatKes(account.totalPayments)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                        {formatKes(account.outstandingCharges)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                        {formatKes(account.unappliedCredit)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                        {formatKes(account.balanceDue)}
                      </td>
                      {canOpenPayments && (
                        <td className="px-4 py-3">
                          <Button
                            onClick={() => {
                              setSelectedStudentForPayment({
                                id: account.studentId,
                                admissionNumber: account.admissionNumber,
                                givenName: account.studentGivenName,
                                familyName: account.studentFamilyName,
                              });
                              const newParams = new URLSearchParams(searchParams);
                              newParams.set("section", "payments");
                              setSearchParams(newParams);
                            }}
                            size="sm"
                            type="button"
                            variant="outline"
                          >
                            View ledger
                          </Button>
                        </td>
                      )}
                    </tr>
                  ))}
                </DashboardDataTable>
                <p className="text-xs text-muted-foreground">
                  Showing {pageRange(accountOffset, accounts.data.data.length)} of{" "}
                  {accounts.data.meta.total} student accounts.
                </p>
                <FinancePagination
                  count={accounts.data.data.length}
                  offset={accountOffset}
                  onNext={() => setAccountOffset((offset) => offset + pageSize)}
                  onPrevious={() => setAccountOffset((offset) => Math.max(0, offset - pageSize))}
                  total={accounts.data.meta.total}
                />
              </>
            )}
        </section>
      )}

      {selectedReceipt && (
        <ReceiptView
          receipt={selectedReceipt}
          onClose={() => setSelectedReceipt(null)}
        />
      )}
      </div>
    </FinancePortalLayout>
  );
}

function FinanceRequestError({
  error,
  message,
  onRetry,
}: {
  error: Error | null;
  message: string;
  onRetry: () => void;
}) {
  if (isPermissionDenied(error)) {
    return (
      <UnauthorizedState
        className="py-6"
        description="The server denied access to this financial data for the current school context."
        title="Finance data access denied"
      />
    );
  }

  return <ErrorState message={message} onRetry={onRetry} />;
}

function FinancePagination({
  count,
  offset,
  onNext,
  onPrevious,
  total,
}: {
  count: number;
  offset: number;
  onNext: () => void;
  onPrevious: () => void;
  total: number;
}) {
  if (total <= pageSize) return null;

  return (
    <nav aria-label="Finance records pagination" className="flex flex-wrap justify-end gap-2">
      <Button
        disabled={offset === 0}
        onClick={onPrevious}
        size="sm"
        type="button"
        variant="outline"
      >
        Previous
      </Button>
      <Button
        disabled={offset + count >= total}
        onClick={onNext}
        size="sm"
        type="button"
        variant="outline"
      >
        Next
      </Button>
    </nav>
  );
}

function pageRange(offset: number, count: number) {
  return count === 0 ? "0" : `${offset + 1}–${offset + count}`;
}

function isPermissionDenied(error: Error | null): boolean {
  return error instanceof ApiClientError && error.status === 403;
}

function financePeriodError(from: string, to: string): string | null {
  if (!from || !to) return "Select both a start date and an end date.";
  if (from > to) return "The start date must be on or before the end date.";
  const fromTime = Date.parse(`${from}T00:00:00Z`);
  const toTime = Date.parse(`${to}T00:00:00Z`);
  if (!Number.isFinite(fromTime) || !Number.isFinite(toTime)) {
    return "Enter a valid start date and end date.";
  }
  if ((toTime - fromTime) / 86_400_000 + 1 > 367) {
    return "The selected period cannot exceed 367 calendar days.";
  }
  return null;
}
