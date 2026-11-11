import { PrismaAdmissionsStore, type PrismaClient } from "@elimara/database";
import { describe, expect, it, vi } from "vitest";

describe("student transfer store queries", () => {
  it("uses the same school-, branch-, and search-scoped filter for pagination and totals", async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const count = vi.fn().mockResolvedValue(4);
    const transaction = vi.fn(async (operations: Promise<unknown>[]) => Promise.all(operations));
    const prisma = {
      studentTransfer: { findMany, count },
      $transaction: transaction,
    } as unknown as PrismaClient;
    const store = new PrismaAdmissionsStore(prisma);

    const result = await store.listStudentTransfers("school-a", {
      limit: 2,
      offset: 4,
      type: "INTER_SCHOOL",
      status: "APPROVED",
      search: "AMIN",
      branchId: "branch-a",
    });

    expect(result).toEqual({ items: [], total: 4 });
    const findQuery = findMany.mock.calls[0]?.[0];
    const countQuery = count.mock.calls[0]?.[0];
    expect(findQuery?.where).toEqual(countQuery?.where);
    expect(findQuery?.where).toMatchObject({
      AND: expect.arrayContaining([
        { OR: [{ sourceSchoolId: "school-a" }, { destinationSchoolId: "school-a" }] },
        {
          OR: [
            { sourcePlacement: { is: { branchId: "branch-a" } } },
            { destinationBranchId: "branch-a" },
          ],
        },
        { type: "INTER_SCHOOL" },
        { status: "APPROVED" },
        {
          OR: expect.arrayContaining([
            { givenName: { contains: "AMIN", mode: "insensitive" } },
            { familyName: { contains: "AMIN", mode: "insensitive" } },
          ]),
        },
      ]),
    });
    expect(findQuery).toMatchObject({ skip: 4, take: 2 });
    expect(findQuery?.select).toMatchObject({
      sourcePlacement: { select: { branchId: true } },
      events: { select: { side: true } },
    });
    expect(findQuery?.select).not.toHaveProperty("sourceBranchId");
  });

  it("scopes empty-search results to the requested school before pagination", async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const count = vi.fn().mockResolvedValue(0);
    const prisma = {
      studentTransfer: { findMany, count },
      $transaction: vi.fn(async (operations: Promise<unknown>[]) => Promise.all(operations)),
    } as unknown as PrismaClient;

    await new PrismaAdmissionsStore(prisma).listStudentTransfers("school-b", {
      limit: 10,
      offset: 0,
    });

    const where = findMany.mock.calls[0]?.[0]?.where;
    expect(where).toEqual({
      AND: [{ OR: [{ sourceSchoolId: "school-b" }, { destinationSchoolId: "school-b" }] }],
    });
    expect(count.mock.calls[0]?.[0]?.where).toEqual(where);
  });

  it("includes approved unassigned incoming transfers only for an authorized destination branch query", async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const count = vi.fn().mockResolvedValue(0);
    const prisma = {
      studentTransfer: { findMany, count },
      $transaction: vi.fn(async (operations: Promise<unknown>[]) => Promise.all(operations)),
    } as unknown as PrismaClient;

    await new PrismaAdmissionsStore(prisma).listStudentTransfers("school-b", {
      limit: 10,
      offset: 0,
      branchId: "branch-b",
      includeUnassignedIncoming: true,
    });

    const where = findMany.mock.calls[0]?.[0]?.where;
    expect(where).toMatchObject({
      AND: [
        { OR: [{ sourceSchoolId: "school-b" }, { destinationSchoolId: "school-b" }] },
        {
          OR: expect.arrayContaining([
            { sourcePlacement: { is: { branchId: "branch-b" } } },
            { destinationBranchId: "branch-b" },
            {
              type: "INTER_SCHOOL",
              status: "APPROVED",
              destinationSchoolId: "school-b",
              destinationBranchId: null,
            },
          ]),
        },
      ],
    });
    expect(count.mock.calls[0]?.[0]?.where).toEqual(where);
  });
});
