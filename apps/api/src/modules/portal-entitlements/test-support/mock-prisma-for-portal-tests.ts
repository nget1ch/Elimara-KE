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
    schoolPortalEntitlementOverride: {
      findFirst: async () => null,
    } as any,
    school: {
      findUnique: async () => ({
        id: "school-id",
        name: "Test School",
        subscriptions: [
          {
            id: "sub-id",
            planId: "plan-id",
            status: "ACTIVE",
            startedOn: new Date().toISOString().split("T")[0],
          },
        ],
      }),
    } as any,
    subscriptionPlan: {
      findUnique: async () => ({
        id: "plan-id",
        name: "Test Plan",
        portalEntitlements: {
          FINANCE: true,
          TEACHER: true,
          HEADTEACHER: true,
          DEPUTY_HEADTEACHER: true,
          SCHOOL_ADMIN: true,
          LIBRARIAN: true,
          PARENT: true,
          DIRECTOR: true,
          ACADEMICS: false,
          REGISTRAR: false,
          HR: false,
        },
      }),
    } as any,
  } as any as PrismaClient;
}
