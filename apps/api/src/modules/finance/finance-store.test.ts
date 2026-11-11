import type { Prisma, PrismaClient } from "@elimara/database";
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
