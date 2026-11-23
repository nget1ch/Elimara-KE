import {
  amountToMinorUnits,
  calculateAccountBalance,
  calculateCollectionRate,
  ensureNotExceeding,
  FinanceRuleError,
  formatMinorUnits,
  getSchoolTodayRange,
} from "@elimara/database";
import { describe, expect, it } from "vitest";

describe("financial amount rules", () => {
  it("converts and formats decimal amounts without floating-point arithmetic", () => {
    expect(amountToMinorUnits("123456789012.34")).toBe(12_345_678_901_234n);
    expect(formatMinorUnits(-12_345n)).toBe("-123.45");
    expect(amountToMinorUnits("0.00", true)).toBe(0n);
  });

  it.each(["-1.00", "1.001", "01.00", "1000000000000.00", "1e2", ""])(
    "rejects invalid monetary amount %s",
    (value) => {
      expect(() => amountToMinorUnits(value)).toThrow(FinanceRuleError);
    },
  );

  it("requires strictly positive transaction amounts unless zero is explicitly allowed", () => {
    expect(() => amountToMinorUnits("0.00")).toThrow("greater than zero");
    expect(() => amountToMinorUnits("0.01")).not.toThrow();
    expect(() => amountToMinorUnits("0.00", true)).not.toThrow();
  });

  it("derives balances consistently with partial allocations, refunds, reversals, and adjustments", () => {
    expect(
      calculateAccountBalance({
        charges: ["100.00", "50.00"],
        chargeReversals: ["20.00"],
        payments: ["120.00"],
        refunds: ["10.00"],
        debits: ["5.00"],
        credits: ["15.00"],
        allocated: ["70.00"],
        allocationReversals: ["10.00"],
      }),
    ).toEqual({
      totalCharges: "150.00",
      totalChargeReversals: "20.00",
      totalPayments: "120.00",
      totalRefunds: "10.00",
      totalDebits: "5.00",
      totalCredits: "15.00",
      totalAllocated: "70.00",
      totalAllocationReversals: "10.00",
      outstandingCharges: "70.00",
      unappliedCredit: "50.00",
      balanceDue: "10.00",
      netBalance: "10.00",
    });
  });

  it("rejects allocations and refunds that exceed the remaining amount", () => {
    expect(() => ensureNotExceeding("12.50", "12.51", "Payment allocation")).toThrow(
      "exceeds the available amount",
    );
    expect(() => ensureNotExceeding("12.50", "12.50", "Payment allocation")).not.toThrow();
  });

  describe("calculateCollectionRate", () => {
    it("calculates exact percentage for normal collections", () => {
      // 85,500 collected vs 100,000 billed -> 85.5%
      expect(calculateCollectionRate(85_500_00n, 100_000_00n)).toBe("85.5%");
    });

    it("returns rate exceeding 100% when collections exceed period billing", () => {
      // 125,000 collected vs 100,000 billed -> 125.0%
      expect(calculateCollectionRate(125_000_00n, 100_000_00n)).toBe("125.0%");
    });

    it("returns N/A when billed amount is zero or negative", () => {
      expect(calculateCollectionRate(10_000_00n, 0n)).toBe("N/A");
      expect(calculateCollectionRate(10_000_00n, -500_00n)).toBe("N/A");
    });

    it("returns 0.0% when collections are zero and billing is positive", () => {
      expect(calculateCollectionRate(0n, 50_000_00n)).toBe("0.0%");
    });

    it("handles negative collections correctly when refunds exceed collections", () => {
      expect(calculateCollectionRate(-5_000_00n, 100_000_00n)).toBe("-5.0%");
    });
  });

  describe("getSchoolTodayRange", () => {
    it("computes UTC boundaries aligned with Africa/Nairobi midnight (UTC+3)", () => {
      // 2026-10-20 at 10:00:00 UTC is 13:00:00 EAT (same day)
      const instant = new Date("2026-10-20T10:00:00.000Z");
      const { gte, lt, dateString } = getSchoolTodayRange(instant);

      expect(dateString).toBe("2026-10-20");
      // Midnight EAT on 2026-10-20 is 2026-10-19T21:00:00.000Z
      expect(gte.toISOString()).toBe("2026-10-19T21:00:00.000Z");
      expect(lt.toISOString()).toBe("2026-10-20T21:00:00.000Z");
    });

    it("handles night boundary after 21:00 UTC advancing to the next local day in EAT", () => {
      // 2026-10-19 at 22:30:00 UTC is 2026-10-20 at 01:30:00 EAT
      const instant = new Date("2026-10-19T22:30:00.000Z");
      const { gte, lt, dateString } = getSchoolTodayRange(instant);

      expect(dateString).toBe("2026-10-20");
      expect(gte.toISOString()).toBe("2026-10-19T21:00:00.000Z");
      expect(lt.toISOString()).toBe("2026-10-20T21:00:00.000Z");
    });
  });
});
