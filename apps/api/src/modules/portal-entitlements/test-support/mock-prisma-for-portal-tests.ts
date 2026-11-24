import type { PrismaClient } from "@elimara/database";

/**
 * Mock Prisma client for router unit tests.
 * Handles all queries required by PortalAccessEnforcer to allow authenticated users
 * portal access in test environments. Used when testing routers with fake stores.
 */
export function createMockPrismaForPortalTests(): PrismaClient {
  // Capture request params to handle dynamic queries
  return {
    schoolMembership: {
      findFirst: async (query: any) => {
        const { where } = query || {};
        const userId = where?.userId;
        const schoolId = where?.schoolId;

        if (!userId || !schoolId) return null;

        return {
          id: `membership-${schoolId}-${userId}`,
          schoolId,
          userId,
          status: "ACTIVE",
          createdAt: new Date(),
        };
      },
    } as any,
    membershipRoleGrant: {
      findMany: async (query: any) => {
        const { where } = query || {};
        const membershipId = where?.membershipId;

        if (!membershipId) return [];

        // Return a role grant that makes portal access check pass
        return [
          {
            id: `grant-${membershipId}`,
            membershipId,
            roleKey: "teacher",
            createdAt: new Date(),
            createdBy: "system",
          },
        ];
      },
    } as any,
    schoolPortalEntitlementOverride: {
      findFirst: async () => null,
    } as any,
    school: {
      findUnique: async (query: any) => {
        const { where } = query || {};
        const schoolId = where?.id;

        if (!schoolId) return null;

        return {
          id: schoolId,
          name: "Test School",
          subscriptions: [
            {
              id: "sub-id",
              planId: "plan-id",
              status: "ACTIVE",
              startedOn: new Date().toISOString().split("T")[0],
            },
          ],
        };
      },
    } as any,
    subscriptionPlan: {
      findUnique: async (query: any) => {
        const { where } = query || {};
        const planId = where?.id;

        if (!planId) return null;

        return {
          id: planId,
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
        };
      },
    } as any,
  } as any as PrismaClient;
}
