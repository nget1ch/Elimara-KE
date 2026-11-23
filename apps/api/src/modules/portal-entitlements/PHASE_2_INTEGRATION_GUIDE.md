# Phase 2: Role Assignment Enforcement Integration Guide

## Overview

Phase 2 implements portal-aware role assignment enforcement. The `PortalAwareRoleAssignmentEnforcer` service validates role assignments against school portal entitlements before allowing the assignment.

## Integration Points

The enforcer must be integrated at every point where `MembershipRoleGrant` records are created or modified. This prevents bypassing enforcement through alternative code paths.

### Central Integration Pattern

```typescript
// In any service that assigns roles to staff members:
import { PortalAwareRoleAssignmentEnforcer } from "./portal-entitlements/index.js";

class StaffAssignmentService {
  private enforcer: PortalAwareRoleAssignmentEnforcer;

  constructor(private prisma: PrismaClient) {
    this.enforcer = new PortalAwareRoleAssignmentEnforcer(prisma);
  }

  async assignRoleToStaff(input: {
    schoolId: string;
    staffId: string;
    roleId: string; // SchoolRole.id (need to look up roleKey)
    branchId?: string;
    actorUserId: string;
  }) {
    // 1. Look up the SchoolRole to get its key
    const role = await this.prisma.schoolRole.findFirst({
      where: { id: input.roleId, schoolId: input.schoolId },
      select: { key: true },
    });

    if (!role) throw new Error("Role not found");

    // 2. Validate portal entitlement (may throw RoleAssignmentEnforcementError)
    await this.enforcer.validateRoleAssignment(input.schoolId, role.key);

    // 3. If validation passes, proceed with assignment
    const grant = await this.prisma.membershipRoleGrant.create({
      data: {
        schoolId: input.schoolId,
        membershipId: input.staffId,
        roleId: input.roleId,
        branchId: input.branchId,
      },
    });

    // 4. Record audit event (existing pattern)
    await this.recordAuditEvent({
      schoolId: input.schoolId,
      eventType: "STAFF_ROLE_ASSIGNED",
      actorUserId: input.actorUserId,
      metadata: { roleKey: role.key, branchId: input.branchId },
    });

    return grant;
  }
}
```

## Role-to-Portal Mappings (Phase 2)

| Role Key | Portal | Status |
|----------|--------|--------|
| `school_admin` | SCHOOL_ADMIN | ✅ Enforced |
| `school_owner_director` | DIRECTOR | ✅ Enforced |
| `principal_headteacher` | HEADTEACHER | ✅ Enforced |
| `deputy_headteacher` | DEPUTY_HEADTEACHER | ✅ Enforced |
| `finance_officer` | FINANCE | ✅ Enforced |
| `teacher` | TEACHER | ✅ Enforced |

## Enforcement Behavior

### Allowed Assignments

- Role maps to a portal, portal is **enabled** (source: GRANT, SUBSCRIPTION, or SUBSCRIPTION with positive flag)
- Role has no portal mapping (shared/non-portal role, if any exist)

### Rejected Assignments

- **UNKNOWN_ROLE:** Role key not recognized (not in mapping, not shared)
- **PLAN_NOT_FOUND:** No active subscription (fail closed)
- **SUBSCRIPTION_AMBIGUOUS:** Multiple active subscriptions (fail closed)
- **PORTAL_NOT_ENTITLED:** Portal is disabled (source: DENY or negative subscription flag)

### Non-Revocation Guarantee

When a portal entitlement is disabled via DENY or subscription change:
- Existing `MembershipRoleGrant` records are **NOT** deleted or revoked
- Existing assignments remain intact in the database
- Portal-entry enforcement is a separate phase (not implemented in Phase 2)

## Alternative Assignment Paths

Identify all code paths that create `MembershipRoleGrant` records. Common patterns:

1. **Staff Management API:** POST `/schools/{schoolId}/staff/{staffId}/roles`
2. **Bulk Import:** CSV or bulk API that creates multiple role grants
3. **Onboarding Flows:** Automated role assignment during staff creation
4. **Admin Dashboard:** UI for assigning roles to users

**All paths must enforce** via `PortalAwareRoleAssignmentEnforcer.validateRoleAssignment()` before creating the grant.

## Shared Module Roles

If roles exist that are **not** portal-specific (e.g., generic "staff" or "librarian" roles that only provide shared-module permissions), add them to `SHARED_MODULE_ROLES`:

```typescript
// In role-assignment-enforcement.ts
export const SHARED_MODULE_ROLES = new Set<string>([
  "generic_staff",  // Example: shared-module access only
  // Add others as identified
]);
```

**Note:** Current implementation has no shared-module-only roles. All 6 known roles map to portals.

## Testing Integration

After integrating enforcement into a service:

1. **Unit Test:** Mock `PortalAwareRoleAssignmentEnforcer` and verify calls
2. **Integration Test:** Use real Prisma and test database with actual portal entitlements
3. **End-to-End:** Test assignment APIs with various entitlement states

Example test pattern:

```typescript
it("rejects assignment when portal is disabled", async () => {
  // Set up: disable FINANCE portal for school
  await recordPortalOverride({
    schoolId,
    portalKey: "FINANCE",
    action: "DENY",
    createdByUserId: adminId,
  });

  // Attempt: assign finance_officer role
  const response = await api.post(`/schools/${schoolId}/staff/${staffId}/roles`, {
    roleId: financeRoleId,
  });

  // Verify: rejected with appropriate error
  expect(response.status).toBe(400);
  expect(response.body.code).toBe("PORTAL_NOT_ENTITLED");
});
```

## Error Handling

`RoleAssignmentEnforcementError` has four distinct error codes:

```typescript
throw new RoleAssignmentEnforcementError(
  "UNKNOWN_ROLE",           // Role not recognized
  "PLAN_NOT_FOUND",         // No subscription (fail closed)
  "SUBSCRIPTION_AMBIGUOUS", // Multiple subscriptions (fail closed)
  "PORTAL_NOT_ENTITLED",    // Portal is disabled
  errorMessage
);
```

Handle in API routes:

```typescript
try {
  await service.assignRole(input);
  res.status(201).json({ success: true });
} catch (error) {
  if (error instanceof RoleAssignmentEnforcementError) {
    return res.status(400).json({
      code: error.code,
      message: error.message,
    });
  }
  throw error; // Other errors (database, auth, etc.)
}
```

## Migration / Rollout

1. **Phase 2 (Current):** Implement enforcement service, wire into ONE assignment path
2. **Phase 2b:** Identify and secure all alternative assignment paths
3. **Phase 3:** Activate enforcement globally (all paths use enforcer)
4. **Phase 4:** Implement portal-entry access gates (read-only now)

## Future Considerations

- **Unmapped planned roles:** When ACADEMICS, REGISTRAR, HR roles are released, add their mappings
- **Dynamic role creation:** If schools can create custom roles, enforce mappings at role-creation time
- **Bulk revocation:** Future phase may revoke assignments when portal is disabled (Phase 4+)
