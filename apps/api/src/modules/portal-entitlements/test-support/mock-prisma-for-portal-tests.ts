import type { PrismaClient } from "@elimara/database";

/**
 * Mock Prisma client for router unit tests.
 * Returns minimal data that allows all portal access checks to pass.
 * Used when testing routers with fake stores instead of real databases.
 */
export function createMockPrismaForPortalTests(): PrismaClient {
  return {
    schoolMembership: {
      findFirst: async () => ({
        id: "mock-membership-id",
        schoolId: "school-id",
        userId: "user-id",
        status: "ACTIVE",
        createdAt: new Date(),
      }),
    } as any,
    membershipRoleGrant: {
      findMany: async () => [
        {
          id: "mock-grant-id",
          membershipId: "mock-membership-id",
          roleKey: "teacher",
          createdAt: new Date(),
          createdBy: "system",
        },
      ],
    } as any,
  } as any as PrismaClient;
}
