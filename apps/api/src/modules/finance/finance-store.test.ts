import { Prisma, type PrismaClient } from "@elimara/database";
import { PrismaFinanceStore } from "@elimara/database";
import { describe, expect, it, vi } from "vitest";

type AccountRow = {
  id: string;
  schoolId: string;
  studentId: string;
  createdAt: Date;
  student: {
    admissionNumber: string;
    givenName: string;
    familyName: string;
  };
};

const accounts: AccountRow[] = [
  {
    id: "account-1",
    schoolId: "school-a",
    studentId: "student-1",
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    student: {
      admissionNumber: "ADM-ami-01",
      givenName: "Lena",
      familyName: "Adams",
    },
  },
  {
    id: "account-2",
    schoolId: "school-a",
    studentId: "student-2",
    createdAt: new Date("2026-01-02T00:00:00.000Z"),
    student: {
      admissionNumber: "ADM-002",
      givenName: "Amina",
      familyName: "Baker",
    },
  },
  {
    id: "account-3",
    schoolId: "school-a",
    studentId: "student-3",
    createdAt: new Date("2026-01-03T00:00:00.000Z"),
    student: {
      admissionNumber: "ADM-003",
      givenName: "Leo",
      familyName: "SmithAMI",
    },
  },
  {
    id: "account-4",
    schoolId: "school-b",
    studentId: "student-4",
    createdAt: new Date("2026-01-04T00:00:00.000Z"),
    student: {
      admissionNumber: "ADM-ami-04",
      givenName: "Ami",
      familyName: "Other",
    },
  },
];

function matchesWhere(account: AccountRow, where: Prisma.StudentFinancialAccountWhereInput) {
  if (where.schoolId !== account.schoolId) return false;
  const studentWhere = where.student;
  if (!studentWhere || !("OR" in studentWhere)) return true;

  return (
    studentWhere.OR?.some((condition) =>
      (["admissionNumber", "givenName", "familyName"] as const).some((field) => {
        const filter = condition[field];
        if (typeof filter !== "object" || !filter || !("contains" in filter)) return false;
        const value = filter.contains;
        if (typeof value !== "string") return false;
        const candidate = account.student[field];
        return filter.mode === "insensitive"
          ? candidate.toLocaleLowerCase().includes(value.toLocaleLowerCase())
          : candidate.includes(value);
      }),
    ) ?? false
  );
}

function createStore() {
  const findMany = vi.fn(async (args: Prisma.StudentFinancialAccountFindManyArgs) =>
    accounts
      .filter((account) => matchesWhere(account, args.where ?? {}))
      .sort((left, right) => {
        const familyOrder = left.student.familyName.localeCompare(right.student.familyName);
        const givenOrder = left.student.givenName.localeCompare(right.student.givenName);
        return familyOrder || givenOrder || left.studentId.localeCompare(right.studentId);
      })
      .slice(args.skip, args.skip + args.take),
  );
  const count = vi.fn(
    async (args: Prisma.StudentFinancialAccountCountArgs) =>
      accounts.filter((account) => matchesWhere(account, args.where ?? {})).length,
  );
  const tx = {
    studentFinancialAccount: { findMany, count },
    studentFeeCharge: { findMany: vi.fn().mockResolvedValue([]) },
    financialPayment: { findMany: vi.fn().mockResolvedValue([]) },
    financialAdjustment: { findMany: vi.fn().mockResolvedValue([]) },
  };
  const prisma = {
    $transaction: (operation: (transaction: typeof tx) => Promise<unknown>) => operation(tx),
  } as unknown as PrismaClient;
  return { store: new PrismaFinanceStore(prisma), findMany, count };
}

describe("PrismaFinanceStore.listAccounts", () => {
  it("partially matches admission number and names case-insensitively with filtered totals and pagination", async () => {
    const { store, findMany, count } = createStore();
    const result = await store.listAccounts("school-a", {
      limit: 1,
      offset: 1,
      search: "aMi",
    });

    expect(result.items.map(({ accountId }) => accountId)).toEqual(["account-2"]);
    expect(result.total).toBe(3);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          schoolId: "school-a",
          student: {
            OR: [
              { admissionNumber: { contains: "aMi", mode: "insensitive" } },
              { givenName: { contains: "aMi", mode: "insensitive" } },
              { familyName: { contains: "aMi", mode: "insensitive" } },
            ],
          },
        },
        skip: 1,
        take: 1,
      }),
    );
    expect(count).toHaveBeenCalledWith({
      where: findMany.mock.calls[0]?.[0].where,
    });
  });

  it("treats an empty search as unfiltered while keeping the result school-scoped", async () => {
    const { store, findMany, count } = createStore();
    const result = await store.listAccounts("school-a", {
      limit: 10,
      offset: 0,
      search: "",
    });

    expect(result.items.map(({ accountId }) => accountId)).toEqual([
      "account-1",
      "account-2",
      "account-3",
    ]);
    expect(result.total).toBe(3);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { schoolId: "school-a" } }),
    );
    expect(count).toHaveBeenCalledWith({ where: { schoolId: "school-a" } });
  });
});

describe("PrismaFinanceStore.getReport", () => {
  it("calculates all eight KPIs including adjustments, refunds, reversals, and resolved exceptions", async () => {
    const prisma = {
      financialPayment: {
        aggregate: vi.fn(async (args: { where: { receivedAt?: { gte: Date } } }) => {
          // If query has date range, return period payments; if all-time, return all-time payments
          if (args.where?.receivedAt) {
            return {
              _sum: { amount: new Prisma.Decimal("10000.00") },
              _count: { _all: 4 },
            };
          }
          return {
            _sum: { amount: new Prisma.Decimal("50000.00") },
            _count: { _all: 20 },
          };
        }),
        findMany: vi.fn(async () => [
          // Account 1: 5,000 payment (no refund)
          { accountId: "account-1", amount: new Prisma.Decimal("5000.00"), refunds: [] },
          // Account 2: 1,000 payment with 200 refund
          {
            accountId: "account-2",
            amount: new Prisma.Decimal("1000.00"),
            refunds: [{ amount: new Prisma.Decimal("200.00") }],
          },
        ]),
      },
      paymentRefund: {
        aggregate: vi.fn(async (args: { where: { createdAt?: { gte: Date } } }) => {
          if (args.where?.createdAt) {
            // Period refunds: 500.00
            return { _sum: { amount: new Prisma.Decimal("500.00") } };
          }
          return { _sum: { amount: new Prisma.Decimal("1000.00") } };
        }),
      },
      studentFeeCharge: {
        aggregate: vi.fn(async (args: { where: { createdAt?: { gte: Date } } }) => {
          if (args.where?.createdAt) {
            // Period charges: 12,000.00, count: 6
            return {
              _sum: { totalAmount: new Prisma.Decimal("12000.00") },
              _count: { _all: 6 },
            };
          }
          return { _sum: { totalAmount: new Prisma.Decimal("60000.00") } };
        }),
        findMany: vi.fn(async () => [
          // Account 1: 4,000 charge (no reversal) -> Net balance: 4000 - 5000 = -1000 (credit, balanceDue = 0)
          { accountId: "account-1", totalAmount: new Prisma.Decimal("4000.00"), reversal: null },
          // Account 2: 3,000 charge with 500 reversal -> Net charge: 2500.
          // Net payment: 1000 - 200 = 800. Net balance: 2500 - 800 = 1700 (balanceDue > 0)
          {
            accountId: "account-2",
            totalAmount: new Prisma.Decimal("3000.00"),
            reversal: { amount: new Prisma.Decimal("500.00") },
          },
        ]),
      },
      chargeReversal: {
        aggregate: vi.fn(async (args: { where: { createdAt?: { gte: Date } } }) => {
          if (args.where?.createdAt) {
            // Period charge reversals: 1000.00 -> Net billed = 12000 - 1000 = 11000.00
            return { _sum: { amount: new Prisma.Decimal("1000.00") } };
          }
          return { _sum: { amount: new Prisma.Decimal("2000.00") } };
        }),
      },
      paymentReconciliation: {
        count: vi.fn(async () => 3), // 3 exception events logged in period
        findMany: vi.fn(async () => [
          // Payment A: Latest is MATCHED (supersedes prior EXCEPTION) -> RESOLVED
          { paymentId: "pay-a", outcome: "MATCHED" as const, createdAt: new Date("2026-10-10") },
          { paymentId: "pay-a", outcome: "EXCEPTION" as const, createdAt: new Date("2026-10-05") },
          // Payment B: Latest is EXCEPTION -> ACTIVE UNRESOLVED EXCEPTION
          { paymentId: "pay-b", outcome: "EXCEPTION" as const, createdAt: new Date("2026-10-08") },
        ]),
      },
      paymentAllocation: {
        aggregate: vi.fn(async () => ({
          _sum: { amount: new Prisma.Decimal("40000.00") },
        })),
      },
      paymentAllocationReversal: {
        aggregate: vi.fn(async () => ({
          _sum: { amount: new Prisma.Decimal("2000.00") },
        })),
      },
      financialAdjustment: {
        findMany: vi.fn(async () => [
          // All-time adjustment: 1 Debit of 500.00, 1 Credit of 100.00 -> Net adjustment = +400.00
          { accountId: "account-2", direction: "DEBIT" as const, amount: new Prisma.Decimal("500.00") },
          { accountId: "account-1", direction: "CREDIT" as const, amount: new Prisma.Decimal("100.00") },
        ]),
      },
    } as unknown as PrismaClient;

    const store = new PrismaFinanceStore(prisma);
    const report = await store.getReport("school-a", "2026-10-01", "2026-10-31");

    // 1. Preserved gross paymentsReceived and chargeCount
    expect(report.paymentsReceived).toBe("10000.00");
    expect(report.paymentCount).toBe(4);
    expect(report.chargeCount).toBe(6);

    // 2. Fees billed: 12,000 - 1,000 = 11,000.00
    expect(report.feesBilled).toBe("11000.00");

    // 3. Fees collected (net collections in period): 10,000 - 500 = 9,500.00
    expect(report.feesCollected).toBe("9500.00");

    // 4. Collection rate: 9,500 / 11,000 = 86.3%
    expect(report.collectionRate).toBe("86.3%");

    // 5. Active exceptions: Payment A is resolved, only Payment B remains
    expect(report.activeExceptionCount).toBe(1);
    expect(report.reconciliationExceptionCount).toBe(3); // period events count preserved

    // 6. Outstanding charges includes FinancialAdjustment debits/credits:
    // Total charges (60,000) - reversals (2,000) + debits (500) - credits (100) - allocated (40,000) + allocReversals (2,000)
    // = 58,400 - 38,000 = 20,400.00
    expect(report.outstandingCharges).toBe("20400.00");

    // 7. Students with balance:
    // Account 1: net -1100 (credit, balanceDue = 0)
    // Account 2: net +2200 (balanceDue > 0)
    // Total accounts with balance > 0 = 1
    expect(report.studentsWithBalanceCount).toBe(1);

    // 8. Today's collections uses school date and subtracts today's refunds
    expect(report.todayCollections).toBe("9500.00");
    expect(report.todayPaymentCount).toBe(4);
  });
});
