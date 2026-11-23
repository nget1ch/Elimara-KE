const amountPattern = /^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/;

export class FinanceRuleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FinanceRuleError";
  }
}

export function amountToMinorUnits(value: string, allowZero = false): bigint {
  if (!amountPattern.test(value)) {
    throw new FinanceRuleError("Amounts must be non-negative KES decimals with at most two places.");
  }
  const [whole = "0", fraction = ""] = value.split(".");
  const minor = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
  if (!allowZero && minor <= 0n) throw new FinanceRuleError("Amounts must be greater than zero.");
  return minor;
}

export function formatMinorUnits(amount: bigint): string {
  const absolute = amount < 0n ? -amount : amount;
  const formatted = `${absolute / 100n}.${(absolute % 100n).toString().padStart(2, "0")}`;
  return amount < 0n ? `-${formatted}` : formatted;
}

export function calculateAccountBalance(input: {
  charges: string[];
  chargeReversals: string[];
  payments: string[];
  refunds: string[];
  debits: string[];
  credits: string[];
  allocated: string[];
  allocationReversals: string[];
}) {
  const sum = (values: string[]) => values.reduce((total, value) => total + amountToMinorUnits(value, true), 0n);
  const chargeTotal = sum(input.charges);
  const chargeReversalTotal = sum(input.chargeReversals);
  const paymentTotal = sum(input.payments);
  const refundTotal = sum(input.refunds);
  const debitTotal = sum(input.debits);
  const creditTotal = sum(input.credits);
  const allocatedTotal = sum(input.allocated);
  const allocationReversalTotal = sum(input.allocationReversals);
  const outstanding = chargeTotal - chargeReversalTotal - allocatedTotal + allocationReversalTotal;
  const net = chargeTotal - chargeReversalTotal + debitTotal - creditTotal - paymentTotal + refundTotal;
  const unapplied = paymentTotal - refundTotal - allocatedTotal + allocationReversalTotal;
  return {
    totalCharges: formatMinorUnits(chargeTotal),
    totalChargeReversals: formatMinorUnits(chargeReversalTotal),
    totalPayments: formatMinorUnits(paymentTotal),
    totalRefunds: formatMinorUnits(refundTotal),
    totalDebits: formatMinorUnits(debitTotal),
    totalCredits: formatMinorUnits(creditTotal),
    totalAllocated: formatMinorUnits(allocatedTotal),
    totalAllocationReversals: formatMinorUnits(allocationReversalTotal),
    outstandingCharges: formatMinorUnits(outstanding),
    unappliedCredit: formatMinorUnits(unapplied),
    balanceDue: formatMinorUnits(net > 0n ? net : 0n),
    netBalance: formatMinorUnits(net),
  };
}

export function ensureNotExceeding(available: string, requested: string, label: string): void {
  if (amountToMinorUnits(requested) > amountToMinorUnits(available, true)) {
    throw new FinanceRuleError(`${label} exceeds the available amount.`);
  }
}

/**
 * Calculates the period fee collection rate as:
 * (net collections in period / net fees billed in period) * 100
 *
 * If net fees billed <= 0, returns "N/A" (or "0.0%" if collected is 0).
 * If collections exceed billing (e.g. paying historical arrears),
 * rate can exceed 100.0%, reflecting the actual operating cash ratio.
 */
export function calculateCollectionRate(netCollectedMinor: bigint, netBilledMinor: bigint): string {
  if (netBilledMinor <= 0n) {
    return "N/A";
  }
  const rateTimesTen = (netCollectedMinor * 1000n) / netBilledMinor;
  const isNegative = rateTimesTen < 0n;
  const absVal = isNegative ? -rateTimesTen : rateTimesTen;
  const whole = absVal / 10n;
  const fraction = absVal % 10n;
  const sign = isNegative ? "-" : "";
  return `${sign}${whole}.${fraction}%`;
}

/**
 * Computes the UTC start and end boundaries for "Today" in the school's operational timezone.
 * Defaults to Africa/Nairobi (UTC+3, no daylight saving time) where Elimara is deployed.
 * Avoids client/browser-timezone drift.
 */
export function getSchoolTodayRange(
  now: Date = new Date(),
  timeZone = "Africa/Nairobi",
): { gte: Date; lt: Date; dateString: string } {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const dateString = formatter.format(now);
  const parts = dateString.split("-");
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  // In Africa/Nairobi (fixed UTC+3 offset): 00:00:00 EAT is 21:00:00 UTC on day - 1
  const gte = new Date(Date.UTC(year, month - 1, day, 0, 0, 0) - 3 * 3600 * 1000);
  const lt = new Date(Date.UTC(year, month - 1, day + 1, 0, 0, 0) - 3 * 3600 * 1000);
  return { gte, lt, dateString };
}
