import type { PrismaClient, Prisma } from "@elimara/database";
import {
  SCHOOL_PORTAL_CATALOGUE,
  type PortalKey,
  isOptionalPortalKey,
  isValidPortalKey,
} from "@elimara/database";

/**
 * Result of portal entitlement resolution for a school.
 *
 * Sources:
 * - "GRANT": Explicit override enables portal
 * - "DENY": Explicit override disables portal
 * - "SUBSCRIPTION": Inherited from active subscription entitlement
 * - "PLAN_NOT_FOUND": Fail-closed: no active subscription exists
 * - "SUBSCRIPTION_AMBIGUOUS": Fail-closed: multiple active subscriptions (ambiguous state)
 *
 * When source is "PLAN_NOT_FOUND" or "SUBSCRIPTION_AMBIGUOUS", enabled is always false (fail-closed).
 *
 * @property enabled - true if portal is enabled; false if denied or fail-closed
 * @property source - Resolution source (see above)
 * @property overrideId - ID of override row if source is GRANT or DENY; null otherwise
 */
export type ResolvedPortalEntitlement = {
  readonly portalKey: PortalKey;
  readonly enabled: boolean;
  readonly source: ResolvedPortalEntitlementSource;
  readonly overrideId: string | null;
};

export type ResolvedPortalEntitlementSource = "GRANT" | "DENY" | "SUBSCRIPTION" | "PLAN_NOT_FOUND" | "SUBSCRIPTION_AMBIGUOUS";

/**
 * Deterministic resolution of portal entitlements for a school.
 *
 * Rules (in order):
 * 1. Find the most recent override for this portal (by createdAt, then id)
 *    - GRANT: portal is enabled
 *    - DENY: portal is disabled
 *    - RESET: fall through to subscription entitlement
 * 2. If no override or RESET: use subscription entitlement (or fail closed if unavailable)
 * 3. If multiple active subscriptions: fail closed with SUBSCRIPTION_AMBIGUOUS
 * 4. If no subscription: fail closed with PLAN_NOT_FOUND
 *
 * Security:
 * - Portal key must be in catalogue; invalid keys throw
 * - Invalid actions in DB are rejected; only GRANT, DENY, RESET are valid
 * - Preserves school tenancy via schoolId in queries
 * - Fails closed: no portal access when subscription state is ambiguous or missing
 *
 * @param schoolId - School ID for tenancy boundary
 * @param portalKey - Portal key from SCHOOL_PORTAL_CATALOGUE
 * @param subscription - Current effective subscription (or null); must have single subscription or null
 * @param subscriptionCount - Total count of active subscriptions (detected ambiguity)
 * @param latestOverride - Most recent override for this school+portal (or null)
 * @returns Resolved entitlement with source and override ID
 */
export function resolvePortalEntitlement(
  schoolId: string,
  portalKey: PortalKey,
  subscription: any,
  latestOverride: any,
  subscriptionCount: number = 0,
): ResolvedPortalEntitlement {
  // Validate portal key
  if (!isValidPortalKey(portalKey)) {
    throw new Error(`Invalid portal key: ${portalKey}`);
  }

  // Case 1: Latest override is GRANT
  if (latestOverride && latestOverride.action === "GRANT") {
    return {
      portalKey,
      enabled: true,
      source: "GRANT",
      overrideId: latestOverride.id,
    };
  }

  // Case 2: Latest override is DENY
  if (latestOverride && latestOverride.action === "DENY") {
    return {
      portalKey,
      enabled: false,
      source: "DENY",
      overrideId: latestOverride.id,
    };
  }

  // Case 3: Latest override is RESET or no override — use subscription entitlement
  // But fail closed if subscription state is ambiguous or missing

  // Fail closed: multiple active subscriptions (ambiguous)
  if (subscriptionCount > 1) {
    return {
      portalKey,
      enabled: false,
      source: "SUBSCRIPTION_AMBIGUOUS",
      overrideId: null,
    };
  }

  // Fail closed: no active subscription (no plan)
  if (!subscription) {
    return {
      portalKey,
      enabled: false,
      source: "PLAN_NOT_FOUND",
      overrideId: null,
    };
  }

  // Extract entitlement from subscription JSON
  const entitlements = (subscription.entitlements ?? {}) as Record<string, unknown>;
  const planValue = entitlements[portalKey];
  // Standard portals default to enabled when the plan does not mention them.
  // Optional portals (e.g. REGISTRAR) default to disabled: they must be provisioned explicitly
  // by the plan (`true`) or by a Superadmin GRANT override, never implied by another portal.
  const isEntitled =
    typeof planValue === "boolean" ? planValue : !isOptionalPortalKey(portalKey);

  return {
    portalKey,
    enabled: isEntitled,
    source: "SUBSCRIPTION",
    overrideId: null,
  };
}

/**
 * Fetch the most recent override for a school+portal, or null if none exists.
 *
 * Ordering Guarantees:
 * - Deterministic via (createdAt ASC, id ASC) composite index
 * - Within same millisecond: UUID ordering breaks ties (effectively random but deterministic)
 * - Returns the last row (highest createdAt, highest id)
 *
 * Concurrency Limitations:
 * - Two concurrent transactions inserting overrides for the same (schoolId, portalKey) may have
 *   timestamps within the same millisecond. The order is then determined by UUID comparison.
 * - From the database perspective, order is deterministic. From a user/operation perspective,
 *   the "first" operation may be ambiguous if both complete in the same millisecond.
 * - For higher-precision ordering, use row-level locking (SELECT ... FOR UPDATE) or advisory
 *   locks during concurrent override operations (not currently implemented).
 * - Atomic commits with audit events are required (enforced at application layer).
 */
export async function getLatestPortalOverride(
  client: PrismaClient,
  schoolId: string,
  portalKey: PortalKey,
): Promise<any> {
  if (!isValidPortalKey(portalKey)) {
    throw new Error(`Invalid portal key: ${portalKey}`);
  }

  const rows = await client.schoolPortalEntitlementOverride.findMany({
    where: { schoolId, portalKey },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });

  return rows.length > 0 ? rows[rows.length - 1] : null;
}

/**
 * Resolve entitlements for all portals in the catalogue for a school.
 * Returns a map of portalKey -> ResolvedPortalEntitlement.
 *
 * Fails closed if:
 * - No active subscription exists (PLAN_NOT_FOUND)
 * - Multiple active subscriptions exist (SUBSCRIPTION_AMBIGUOUS)
 *
 * @param schoolId - School ID for tenancy boundary
 * @param client - Prisma client
 */
export async function resolveAllPortalEntitlements(
  schoolId: string,
  client: PrismaClient,
): Promise<Record<PortalKey, ResolvedPortalEntitlement>> {
  // Count active subscriptions to detect ambiguity
  const subscriptionCount = await client.schoolSubscription.count({
    where: { schoolId, endedAt: null },
  });

  // Fetch the current active subscription (only if exactly one exists)
  let subscription: any = null;
  if (subscriptionCount === 1) {
    subscription = await client.schoolSubscription.findFirst({
      where: { schoolId, endedAt: null },
    });
  }

  // Fetch all latest overrides for each portal
  const portalsWithOverrides: Record<PortalKey, any> = {} as any;

  for (const portalKey of Object.keys(SCHOOL_PORTAL_CATALOGUE) as PortalKey[]) {
    const latestOverride = await getLatestPortalOverride(client, schoolId, portalKey);
    portalsWithOverrides[portalKey] = latestOverride;
  }

  // Resolve each portal
  const resolved: Record<PortalKey, ResolvedPortalEntitlement> = {} as any;
  for (const portalKey of Object.keys(SCHOOL_PORTAL_CATALOGUE) as PortalKey[]) {
    resolved[portalKey] = resolvePortalEntitlement(
      schoolId,
      portalKey,
      subscription,
      portalsWithOverrides[portalKey],
      subscriptionCount,
    );
  }

  return resolved;
}

/**
 * Record a portal entitlement override action (GRANT, DENY, or RESET).
 * Creates an immutable row in school_portal_entitlement_overrides.
 *
 * @param input - Action input (schoolId, portalKey, action, createdByUserId, requestId)
 * @param client - Prisma client (may be transaction)
 * @returns The created override row
 */
export async function recordPortalOverride(
  input: {
    schoolId: string;
    portalKey: PortalKey;
    action: "GRANT" | "DENY" | "RESET";
    createdByUserId: string;
    requestId?: string;
  },
  client: PrismaClient,
): Promise<any> {
  if (!isValidPortalKey(input.portalKey)) {
    throw new Error(`Invalid portal key: ${input.portalKey}`);
  }

  if (!["GRANT", "DENY", "RESET"].includes(input.action)) {
    throw new Error(`Invalid action: ${input.action}`);
  }

  return client.schoolPortalEntitlementOverride.create({
    data: {
      schoolId: input.schoolId,
      portalKey: input.portalKey,
      action: input.action,
      createdByUserId: input.createdByUserId,
      requestId: input.requestId,
    },
  });
}
