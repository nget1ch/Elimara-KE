import { useQuery } from "@tanstack/react-query";
import { PlatformQueryError } from "@/components/superadmin/platform-query-error";
import { EmptyState, LoadingState } from "@/components/ui/data-states";
import { apiRequest } from "@/lib/api/client";
import type { PlatformRevenue } from "@/lib/api/platform-types";

/** Where revenue comes from (TD-5). Stated with every figure so nothing is overclaimed. */
export const revenueSourceMessage =
  "Revenue is the total of payments recorded as received from schools, excluding voided records. Plan prices and subscription assignments are never counted.";

const monthLabel = new Intl.DateTimeFormat("en-GB", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** Formats an amount held in minor units using the currency's own decimal places. */
export function formatMinorAmount(amountMinor: number, currency: string): string {
  const format = new Intl.NumberFormat("en-GB", { style: "currency", currency });
  const digits = format.resolvedOptions().maximumFractionDigits ?? 2;
  return format.format(amountMinor / 10 ** digits);
}

/** Recorded revenue for the last 12 months, per currency. Currencies are never added together. */
export function PlatformRevenueSummary({ canReadRevenue }: { canReadRevenue: boolean }) {
  const revenue = useQuery({
    queryKey: ["platform-revenue", 12],
    queryFn: ({ signal }) =>
      apiRequest<{ data: PlatformRevenue }>("/platform/revenue?months=12", { signal }),
    enabled: canReadRevenue,
    retry: false,
  });

  if (!canReadRevenue) {
    return (
      <EmptyState
        description="Revenue needs Payments access, which your platform role does not have."
        title="Revenue unavailable for your role"
      />
    );
  }
  if (revenue.isPending) return <LoadingState message="Loading recorded revenue..." />;
  if (revenue.isError) {
    return (
      <PlatformQueryError
        error={revenue.error}
        onRetry={() => void revenue.refetch()}
        resource="recorded revenue"
      />
    );
  }
  const months = revenue.data.data.months;
  const totals = new Map<string, { amountMinor: number; payments: number }>();
  for (const row of months) {
    const total = totals.get(row.currency) ?? { amountMinor: 0, payments: 0 };
    total.amountMinor += row.amountMinor;
    total.payments += row.payments;
    totals.set(row.currency, total);
  }

  return (
    <section aria-labelledby="platform-revenue-heading" className="space-y-3">
      <div>
        <h3 className="text-sm font-semibold" id="platform-revenue-heading">
          Recorded revenue, last 12 months
        </h3>
        <p className="mt-1 text-xs text-muted-foreground">{revenueSourceMessage}</p>
      </div>
      {months.length === 0 ? (
        <EmptyState
          description="No payments have been recorded as received in the last 12 months."
          title="No recorded revenue"
        />
      ) : (
        <>
          <ul aria-label="Revenue totals by currency" className="grid gap-3 sm:grid-cols-2">
            {[...totals.entries()].map(([currency, total]) => (
              <li className="rounded-lg border p-3" key={currency}>
                <p className="text-xs text-muted-foreground">{currency}</p>
                <p className="mt-1 text-lg font-semibold tabular-nums">
                  {formatMinorAmount(total.amountMinor, currency)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {total.payments} {total.payments === 1 ? "payment" : "payments"}
                </p>
              </li>
            ))}
          </ul>
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Recorded revenue by month and currency</caption>
              <thead className="bg-muted/50 text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium" scope="col">
                    Month
                  </th>
                  <th className="px-3 py-2 font-medium" scope="col">
                    Currency
                  </th>
                  <th className="px-3 py-2 text-right font-medium" scope="col">
                    Received
                  </th>
                  <th className="px-3 py-2 text-right font-medium" scope="col">
                    Payments
                  </th>
                </tr>
              </thead>
              <tbody>
                {months.map((row) => (
                  <tr className="border-t" key={`${row.month}-${row.currency}`}>
                    <th className="px-3 py-2 font-medium" scope="row">
                      {monthLabel.format(new Date(`${row.month}-01T00:00:00.000Z`))}
                    </th>
                    <td className="px-3 py-2">{row.currency}</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatMinorAmount(row.amountMinor, row.currency)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{row.payments}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
