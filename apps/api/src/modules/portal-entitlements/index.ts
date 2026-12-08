export {
  resolvePortalEntitlement,
  getLatestPortalOverride,
  resolveAllPortalEntitlements,
  recordPortalOverride,
  type ResolvedPortalEntitlement,
  type ResolvedPortalEntitlementSource,
} from "./portal-entitlements-service.js";

export {
  ROLE_TO_PORTAL_MAPPING,
  SHARED_MODULE_ROLES,
  PortalAwareRoleAssignmentEnforcer,
  RoleAssignmentEnforcementError,
} from "./role-assignment-enforcement.js";

export {
  PortalAccessEnforcer,
  type PortalAccessResult,
} from "./portal-access-enforcer.js";

export { requirePortalAccess } from "./portal-access-middleware.js";

export { createPortalEntitlementsRouter } from "./portal-entitlements-router.js";
