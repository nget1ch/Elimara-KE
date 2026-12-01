import type { ReactNode } from "react";

/**
 * The six oversight data states from the School Owner decision record
 * (docs/decisions/2026-11-17-school-owner-role-and-summary-oversight.md §4).
 *
 * A state is shown only when the server response establishes it. `stale` needs a server-supplied
 * last-recorded timestamp, which no current summary returns, so no caller uses it yet: freshness is
 * never inferred from the time a page was opened.
 */
export type OversightDataState =
  | "zero"
  | "no-records"
  | "incomplete"
  | "stale"
  | "unavailable"
  | "unauthorized";

export const oversightStateLabels: Record<OversightDataState, string> = {
  zero: "Confirmed zero",
  "no-records": "No records entered",
  incomplete: "Incomplete records",
  stale: "Stale information",
  unavailable: "Unavailable",
  unauthorized: "Not authorized",
};

const decimalAmountPattern = /^-?\d+(?:\.\d{1,2})?$/;

/** A decimal amount exactly as returned by the server, or `null` when it is missing or malformed. */
export function returnedAmount(value: unknown): string | null {
  return typeof value === "string" && decimalAmountPattern.test(value) ? value : null;
}

/** A non-negative integer count exactly as returned by the server, or `null` when it is not one. */
export function returnedCount(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

export function OversightStateNotice({
  state,
  children,
}: {
  state: OversightDataState;
  children: ReactNode;
}) {
  const muted = state === "unavailable" || state === "unauthorized";
  return (
    <div
      className={
        muted
          ? "space-y-1 rounded-lg border border-dashed p-4 text-sm leading-6 text-muted-foreground"
          : "space-y-1 text-sm leading-6"
      }
      data-oversight-state={state}
    >
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {oversightStateLabels[state]}
      </p>
      <p className={muted ? undefined : "text-muted-foreground"}>{children}</p>
    </div>
  );
}
