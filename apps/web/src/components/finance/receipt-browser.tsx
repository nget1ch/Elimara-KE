import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  UnauthorizedState,
} from "@/components/ui/data-states";
import { ApiClientError } from "@/lib/api/client";
import { useSchoolList } from "@/lib/api/school-data";
import { formatKes } from "@/lib/finance-format";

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

const pageSize = 25;

function localDate(value: Date) {
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
}

export function ReceiptBrowser({
  canReadReceipts,
  onSelectReceipt,
}: {
  canReadReceipts: boolean;
  onSelectReceipt: (receipt: ReceiptRecord) => void;
}) {
  const [offset, setOffset] = useState(0);
  const [from, setFrom] = useState(() => {
    const date = new Date();
    date.setDate(date.getDate() - 29);
    return localDate(date);
  });
  const [to, setTo] = useState(() => localDate(new Date()));
  const [filterApplied, setFilterApplied] = useState(false);

  const receipts = useSchoolList<ReceiptRecord>(
    "/finance/receipts",
    {
      limit: pageSize,
      offset,
      ...(filterApplied ? { from, to } : {}),
    },
    { enabled: canReadReceipts },
  );

  if (!canReadReceipts) {
    return (
      <UnauthorizedState
        description="You do not have the finance.receipts.read permission."
        title="Receipt access unavailable"
      />
    );
  }

  function handleFilterSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setOffset(0);
    setFilterApplied(true);
    void receipts.refetch();
  }

  const recordCount = receipts.data?.data.length ?? 0;
  const totalCount = receipts.data?.meta.total ?? 0;

  return (
    <div className="space-y-4">
      <div className="space-y-3">
        <h3 className="text-base font-semibold">Filter receipts</h3>
        <form className="flex flex-wrap items-end gap-3" onSubmit={handleFilterSubmit}>
          <label className="space-y-1 text-xs text-muted-foreground">
            <span className="block">From</span>
            <input
              className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground"
              type="date"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
            />
          </label>
          <label className="space-y-1 text-xs text-muted-foreground">
            <span className="block">To</span>
            <input
              className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground"
              type="date"
              value={to}
              onChange={(event) => setTo(event.target.value)}
            />
          </label>
          <Button size="sm" type="submit" variant="outline">
            Filter
          </Button>
        </form>
      </div>

      {receipts.isPending ? (
        <LoadingState className="min-h-32" message="Loading receipts..." />
      ) : receipts.isError ? (
        <FinanceRequestError
          error={receipts.error}
          message="Receipts could not be loaded."
          onRetry={() => void receipts.refetch()}
        />
      ) : recordCount === 0 ? (
        <EmptyState
          className="min-h-36 justify-center"
          description="No receipts were found for the selected period."
          title="No receipts"
        />
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/50">
                  <th className="px-4 py-3 text-left font-medium">Admission number</th>
                  <th className="px-4 py-3 text-left font-medium">Student</th>
                  <th className="px-4 py-3 text-right font-medium">Amount</th>
                  <th className="px-4 py-3 text-left font-medium">Method</th>
                  <th className="px-4 py-3 text-left font-medium">Issued</th>
                  <th className="px-4 py-3 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody>
                {receipts.data?.data.map((receipt) => (
                  <tr className="border-t" key={receipt.id}>
                    <td className="px-4 py-3 font-medium">{receipt.admissionNumber}</td>
                    <td className="px-4 py-3">
                      {receipt.studentGivenName} {receipt.studentFamilyName}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                      {formatKes(receipt.amount)}
                    </td>
                    <td className="px-4 py-3">{receipt.method}</td>
                    <td className="px-4 py-3 text-sm text-muted-foreground">
                      {new Date(receipt.issuedAt).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        onClick={() => onSelectReceipt(receipt)}
                        size="sm"
                        type="button"
                        variant="outline"
                      >
                        View
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <p>
              Showing {pageRange(offset, recordCount)} of {totalCount} receipt
              {totalCount !== 1 ? "s" : ""}.
            </p>
            <nav className="flex gap-2">
              <Button
                disabled={offset === 0}
                onClick={() => setOffset((o) => Math.max(0, o - pageSize))}
                size="sm"
                type="button"
                variant="outline"
              >
                Previous
              </Button>
              <Button
                disabled={offset + recordCount >= totalCount}
                onClick={() => setOffset((o) => o + pageSize)}
                size="sm"
                type="button"
                variant="outline"
              >
                Next
              </Button>
            </nav>
          </div>
        </>
      )}
    </div>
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
  if (error instanceof ApiClientError && error.status === 403) {
    return (
      <UnauthorizedState
        className="py-6"
        description="The server denied access to receipts for this school."
        title="Receipt access denied"
      />
    );
  }

  return <ErrorState message={message} onRetry={onRetry} />;
}

function pageRange(offset: number, count: number) {
  return count === 0 ? "0" : `${offset + 1}–${offset + count}`;
}
