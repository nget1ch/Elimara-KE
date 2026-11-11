import { useQuery } from "@tanstack/react-query";
import { AlarmClock, History } from "lucide-react";
import { useState } from "react";
import { useAuth } from "@/app/auth-provider";
import { LibraryBookReference } from "@/components/library/library-loan-workspace";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/data-states";
import { apiRequest } from "@/lib/api/client";
import { type ApiPage, useSchoolList } from "@/lib/api/school-data";

type LibraryLoan = {
  id: string;
  itemId: string;
  copyId: string;
  studentId: string | null;
  staffId: string | null;
  checkedOutAt: string;
  dueOn: string;
  returnedAt: string | null;
  renewalCount: number;
};

type Borrower = { kind: "student" | "staff"; id: string };

/** The API caps a page at 100 loans. Above this many active loans the list is not attempted. */
const fetchPageSize = 100;
const maximumActiveLoans = 2000;
const historyPageSize = 25;

export class IncompleteLoanListError extends Error {
  constructor(readonly reason: "too-many" | "changed") {
    super(reason);
  }
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

function formatDate(value: string) {
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function borrowerOf(loan: LibraryLoan): Borrower | null {
  if (loan.studentId) return { kind: "student", id: loan.studentId };
  if (loan.staffId) return { kind: "staff", id: loan.staffId };
  return null;
}

/**
 * Every active loan, read page by page. The result is used only when the number of loans read
 * matches the server's total; otherwise the caller shows an error instead of a partial list.
 */
async function fetchAllActiveLoans(schoolId: string, signal: AbortSignal): Promise<LibraryLoan[]> {
  const loans: LibraryLoan[] = [];
  let total = Number.POSITIVE_INFINITY;
  for (let offset = 0; offset < total; offset += fetchPageSize) {
    const page = await apiRequest<ApiPage<LibraryLoan>>(
      `/schools/${encodeURIComponent(schoolId)}/library/loans?limit=${fetchPageSize}&offset=${offset}&status=ACTIVE`,
      { signal },
    );
    if (offset === 0) {
      total = page.meta.total;
      if (total > maximumActiveLoans) throw new IncompleteLoanListError("too-many");
    } else if (page.meta.total !== total) {
      throw new IncompleteLoanListError("changed");
    }
    loans.push(...page.data);
    if (page.data.length === 0) break;
  }
  if (loans.length !== total) throw new IncompleteLoanListError("changed");
  return loans;
}

export function LibraryOverdueLoans({ canReadCatalog }: { canReadCatalog: boolean }) {
  const { school } = useAuth();
  const [borrower, setBorrower] = useState<Borrower | null>(null);
  // Reading every active loan can take several requests, so it runs only when asked for.
  const [open, setOpen] = useState(false);
  const activeLoans = useQuery({
    // Shares the "/library/loans" prefix so circulation changes and Refresh also update it.
    queryKey: ["school-data", school?.id, "/library/loans", "all-active"],
    queryFn: ({ signal }) => fetchAllActiveLoans(school?.id ?? "", signal),
    enabled: Boolean(school) && open,
  });

  const asOf = today();
  const overdue = (activeLoans.data ?? [])
    .filter((loan) => loan.returnedAt === null && loan.dueOn < asOf)
    .sort((a, b) => a.dueOn.localeCompare(b.dueOn) || a.id.localeCompare(b.id));

  return (
    <section aria-labelledby="library-overdue-heading" className="space-y-4">
      <Card className="shadow-none">
        <CardHeader className="pb-3">
          <h2
            className="flex items-center gap-2 text-lg font-semibold tracking-tight"
            id="library-overdue-heading"
          >
            <AlarmClock aria-hidden="true" className="size-5 text-muted-foreground" />
            Overdue loans
          </h2>
          <p className="text-sm leading-6 text-muted-foreground">
            Every active loan whose due date was before today ({formatDate(asOf)}), from the
            complete list of active loans.
          </p>
        </CardHeader>
        <CardContent>
          {!open ? (
            <Button onClick={() => setOpen(true)} size="sm" variant="outline">
              Check overdue loans
            </Button>
          ) : activeLoans.isPending ? (
            <LoadingState message="Loading active loans..." />
          ) : activeLoans.error instanceof IncompleteLoanListError ? (
            activeLoans.error.reason === "too-many" ? (
              <EmptyState
                description={`There are more than ${maximumActiveLoans} active loans, so a complete overdue list cannot be shown here. Filter active loans by book or borrower instead.`}
                title="Too many active loans to list"
              />
            ) : (
              <ErrorState
                message="Loans changed while the list was loading, so it would be incomplete. Try again."
                onRetry={() => void activeLoans.refetch()}
              />
            )
          ) : activeLoans.error ? (
            <ErrorState
              message="Overdue loans could not be loaded."
              onRetry={() => void activeLoans.refetch()}
            />
          ) : overdue.length === 0 ? (
            <EmptyState
              description={`None of the ${activeLoans.data.length} active loans is past its due date.`}
              title="No overdue loans"
            />
          ) : (
            <div className="space-y-3">
              <p className="text-sm font-medium">
                {overdue.length} of {activeLoans.data.length} active loans overdue
              </p>
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full min-w-[40rem] text-left text-sm">
                  <caption className="sr-only">Overdue loans, oldest due date first</caption>
                  <thead className="bg-muted/50 text-xs text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3 font-medium" scope="col">
                        Book
                      </th>
                      <th className="px-4 py-3 font-medium" scope="col">
                        Borrower
                      </th>
                      <th className="px-4 py-3 font-medium" scope="col">
                        Due
                      </th>
                      <th className="px-4 py-3 font-medium" scope="col">
                        Overdue by
                      </th>
                      <th className="px-4 py-3 font-medium" scope="col">
                        <span className="sr-only">History</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {overdue.map((loan) => {
                      const loanBorrower = borrowerOf(loan);
                      const days = daysBetween(loan.dueOn, asOf);
                      return (
                        <tr className="border-t" key={loan.id}>
                          <td className="px-4 py-3">
                            <LibraryBookReference
                              canReadCatalog={canReadCatalog}
                              itemId={loan.itemId}
                            />
                          </td>
                          <td className="px-4 py-3">
                            <span className="block">
                              {loanBorrower?.kind === "staff" ? "Staff" : "Student"}
                            </span>
                            <span className="block break-all font-mono text-xs text-muted-foreground">
                              {loanBorrower?.id ?? "Unknown"}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3">{formatDate(loan.dueOn)}</td>
                          <td className="whitespace-nowrap px-4 py-3">
                            <Badge>
                              {days} {days === 1 ? "day" : "days"}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-right">
                            {loanBorrower ? (
                              <Button
                                aria-label={`Borrowing history for ${loanBorrower.kind} ${loanBorrower.id}`}
                                onClick={() => setBorrower(loanBorrower)}
                                size="sm"
                                variant="outline"
                              >
                                <History aria-hidden="true" className="size-4" />
                                History
                              </Button>
                            ) : null}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
      {borrower ? (
        <BorrowerHistory
          borrower={borrower}
          canReadCatalog={canReadCatalog}
          key={`${borrower.kind}-${borrower.id}`}
          onClose={() => setBorrower(null)}
        />
      ) : null}
    </section>
  );
}

function BorrowerHistory({
  borrower,
  canReadCatalog,
  onClose,
}: {
  borrower: Borrower;
  canReadCatalog: boolean;
  onClose: () => void;
}) {
  const [offset, setOffset] = useState(0);
  const history = useSchoolList<LibraryLoan>("/library/loans", {
    limit: historyPageSize,
    offset,
    status: "ALL",
    ...(borrower.kind === "student" ? { studentId: borrower.id } : { staffId: borrower.id }),
  });
  const total = history.data?.meta.total ?? 0;
  const rows = history.data?.data ?? [];
  const asOf = today();

  return (
    <Card aria-labelledby="borrower-history-heading" className="shadow-none" role="region">
      <CardHeader className="flex flex-row items-start justify-between gap-3 pb-3">
        <div className="min-w-0">
          <h3 className="text-base font-semibold" id="borrower-history-heading">
            Borrowing history
          </h3>
          <p className="break-all text-sm text-muted-foreground">
            {borrower.kind === "student" ? "Student" : "Staff"} {borrower.id}
          </p>
        </div>
        <Button onClick={onClose} size="sm" variant="ghost">
          Close
        </Button>
      </CardHeader>
      <CardContent>
        {history.isPending ? (
          <LoadingState message="Loading borrowing history..." />
        ) : history.error ? (
          <ErrorState
            message="Borrowing history could not be loaded."
            onRetry={() => void history.refetch()}
          />
        ) : rows.length === 0 ? (
          <EmptyState description="This borrower has no loans." title="No borrowing history" />
        ) : (
          <div className="space-y-3">
            <ul className="divide-y rounded-lg border">
              {rows.map((loan) => {
                const status = loan.returnedAt
                  ? `Returned ${formatDate(loan.returnedAt)}`
                  : loan.dueOn < asOf
                    ? "Overdue"
                    : "On loan";
                return (
                  <li
                    className="grid gap-1 p-3 text-sm sm:grid-cols-[1fr_auto_auto] sm:items-center sm:gap-4"
                    key={loan.id}
                  >
                    <LibraryBookReference canReadCatalog={canReadCatalog} itemId={loan.itemId} />
                    <span className="text-muted-foreground">
                      Borrowed {formatDate(loan.checkedOutAt)}, due {formatDate(loan.dueOn)}
                    </span>
                    <Badge variant={loan.returnedAt ? "secondary" : "default"}>{status}</Badge>
                  </li>
                );
              })}
            </ul>
            <nav
              aria-label="Borrowing history pages"
              className="flex flex-wrap items-center justify-between gap-2 text-sm"
            >
              <p className="text-muted-foreground">
                Showing {offset + 1}–{offset + rows.length} of {total}
              </p>
              <div className="flex gap-2">
                <Button
                  disabled={offset === 0}
                  onClick={() => setOffset((value) => Math.max(0, value - historyPageSize))}
                  size="sm"
                  variant="outline"
                >
                  Previous
                </Button>
                <Button
                  disabled={offset + rows.length >= total}
                  onClick={() => setOffset((value) => value + historyPageSize)}
                  size="sm"
                  variant="outline"
                >
                  Next
                </Button>
              </div>
            </nav>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
