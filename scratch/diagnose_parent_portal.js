import { PrismaClient } from '@elimara/database';

async function main() {
  const prisma = new PrismaClient();
  const email = 'parent@elimara.dev';

  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true },
  });
  if (!user) {
    console.log('User not found');
    return;
  }

  const membership = await prisma.schoolMembership.findFirst({
    where: { userId: user.id, status: 'ACTIVE' },
    select: { id: true, schoolId: true },
  });
  if (!membership) {
    console.log('No active membership');
    return;
  }

  const roleGrants = await prisma.membershipRoleGrant.findMany({
    where: { schoolId: membership.schoolId, membershipId: membership.id },
    include: { role: { select: { key: true } } },
  });
  const roleKeys = roleGrants.map(g => g.role.key);
  console.log('User ID:', user.id);
  console.log('School ID:', membership.schoolId);
  console.log('Role keys:', roleKeys);

  // Determine if any role maps to PARENT portal (fallback for "parent" role)
  const mapsToParent = roleKeys.some(k => k === 'parent');
  console.log('Has role mapping to PARENT portal?', mapsToParent);

  // Subscription info
  const subscriptionCount = await prisma.schoolSubscription.count({
    where: { schoolId: membership.schoolId, endedAt: null },
  });
  const subscriptions = await prisma.schoolSubscription.findMany({
    where: { schoolId: membership.schoolId, endedAt: null },
    select: { id: true, planId: true, entitlements: true },
  });
  console.log('Active subscription count:', subscriptionCount);
  console.log('Subscriptions:', subscriptions);

  // Latest override for PARENT portal
  const overrides = await prisma.schoolPortalEntitlementOverride.findMany({
    where: { schoolId: membership.schoolId, portalKey: 'PARENT' },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true, action: true, createdAt: true },
  });
  const latestOverride = overrides.length ? overrides[overrides.length - 1] : null;
  console.log('PARENT overrides (chronological):', overrides);
  console.log('Latest override:', latestOverride);

  // Resolve effective entitlement per logic in resolvePortalEntitlement
  let effectiveEnabled = false;
  let source = 'UNKNOWN';
  if (latestOverride && latestOverride.action === 'GRANT') {
    effectiveEnabled = true;
    source = 'GRANT';
  } else if (latestOverride && latestOverride.action === 'DENY') {
    effectiveEnabled = false;
    source = 'DENY';
  } else {
    // use subscription
    if (subscriptionCount !== 1) {
      effectiveEnabled = false;
      source = subscriptionCount === 0 ? 'PLAN_NOT_FOUND' : 'SUBSCRIPTION_AMBIGUOUS';
    } else if (subscriptions.length === 1) {
      const ent = subscriptions[0].entitlements;
      const enabled = ent['PARENT'];
      effectiveEnabled = enabled !== undefined ? enabled : true; // default true per code
      source = 'SUBSCRIPTION';
    }
  }
  console.log('Effective PARENT entitlement:', { enabled: effectiveEnabled, source, overrideId: latestOverride?.id ?? null });
}

main()
  .catch(e => console.error('Error:', e))
  .finally(() => process.exit());
