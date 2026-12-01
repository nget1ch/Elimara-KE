import type { PrismaClient } from "@elimara/database";
import { PortalAwareRoleAssignmentEnforcer, RoleAssignmentEnforcementError } from "../portal-entitlements/index.js";
import { ApiError } from "../../http/errors/api-error.js";

/**
 * Service for assigning roles to school staff members.
 *
 * Integrates Phase 2 portal entitlement enforcement:
 * - Validates role-to-portal mappings
 * - Rejects assignments to disabled portals
 * - Fails closed on ambiguous subscription state
 * - Preserves existing assignments when portals are disabled
 *
 * This is the CENTRAL assignment boundary — all role grant creation must flow through this service.
 */
export class RoleAssignmentService {
  private enforcer: PortalAwareRoleAssignmentEnforcer;

  constructor(private readonly prisma: PrismaClient) {
    this.enforcer = new PortalAwareRoleAssignmentEnforcer(prisma);
  }

  /**
   * Assign a role to a staff member (via membership).
   *
   * @param input - Assignment parameters (schoolId, membershipId, roleId, optional branchId)
   * @returns Created MembershipRoleGrant record
   * @throws RoleAssignmentEnforcementError if portal is not entitled
   * @throws ApiError if role or membership not found
   */
  async assignRole(input: {
    schoolId: string;
    membershipId: string;
    roleId: string;
    branchId?: string;
    actorUserId: string;
  }): Promise<any> {
    // Step 1: Look up the SchoolRole to get its key
    const role = await this.prisma.schoolRole.findFirst({
      where: { id: input.roleId, schoolId: input.schoolId },
      select: { id: true, key: true, active: true },
    });

    if (!role) {
      throw new ApiError(404, "ROLE_NOT_FOUND", "Role not found in this school");
    }

    if (!role.active) {
      throw new ApiError(400, "ROLE_INACTIVE", "Cannot assign inactive role");
    }

    // Step 2: Verify membership exists
    const membership = await this.prisma.schoolMembership.findFirst({
      where: { id: input.membershipId, schoolId: input.schoolId },
      select: { id: true },
    });

    if (!membership) {
      throw new ApiError(404, "MEMBERSHIP_NOT_FOUND", "Membership not found");
    }

    // Step 3: If branch is specified, verify it exists
    if (input.branchId) {
      const branch = await this.prisma.branch.findFirst({
        where: { id: input.branchId, schoolId: input.schoolId },
        select: { id: true },
      });

      if (!branch) {
        throw new ApiError(404, "BRANCH_NOT_FOUND", "Branch not found in this school");
      }
    }

    // Step 4: PHASE 2B — Enforce portal entitlement
    try {
      await this.enforcer.validateRoleAssignment(input.schoolId, role.key);
    } catch (error) {
      if (error instanceof RoleAssignmentEnforcementError) {
        // Convert enforcement error to API error
        const statusCode = error.code === "UNKNOWN_ROLE" ? 400 : 403;
        throw new ApiError(statusCode, error.code, error.message);
      }
      throw error;
    }

    // Step 5: Check for existing grant (prevent duplicates)
    const existing = await this.prisma.membershipRoleGrant.findFirst({
      where: {
        schoolId: input.schoolId,
        membershipId: input.membershipId,
        roleId: input.roleId,
        branchId: input.branchId ?? null,
      },
    });

    if (existing) {
      throw new ApiError(
        409,
        "GRANT_ALREADY_EXISTS",
        "This role is already assigned to this member"
      );
    }

    // Step 6: Create the grant (enforcement passed)
    const grant = await this.prisma.membershipRoleGrant.create({
      data: {
        schoolId: input.schoolId,
        membershipId: input.membershipId,
        roleId: input.roleId,
        branchId: input.branchId,
      },
      include: {
        role: { select: { key: true, displayName: true } },
        branch: { select: { id: true, name: true } },
      },
    });

    // Step 7: Record audit event
    await this.recordRoleAuditEvent({
      schoolId: input.schoolId,
      eventType: "ROLE_ASSIGNED",
      actorUserId: input.actorUserId,
      roleKey: role.key,
      membershipId: input.membershipId,
      branchId: input.branchId,
    });

    return grant;
  }

  /**
   * Revoke a role from a staff member.
   *
   * Note: This does NOT check entitlements (revocation is always allowed).
   * Portal-entry enforcement (denying access to disabled portals) is a separate phase.
   *
   * @param input - Revocation parameters
   * @returns true if revoked, false if grant not found
   */
  async revokeRole(input: {
    schoolId: string;
    grantId: string;
    actorUserId: string;
  }): Promise<boolean> {
    const grant = await this.prisma.membershipRoleGrant.findFirst({
      where: { id: input.grantId, schoolId: input.schoolId },
      include: { role: { select: { key: true } } },
    });

    if (!grant) {
      return false;
    }

    await this.prisma.membershipRoleGrant.delete({
      where: { id: input.grantId },
    });

    // Record audit event
    await this.recordRoleAuditEvent({
      schoolId: input.schoolId,
      eventType: "ROLE_REVOKED",
      actorUserId: input.actorUserId,
      roleKey: grant.role.key,
      membershipId: grant.membershipId,
      branchId: grant.branchId ?? undefined,
    });

    return true;
  }

  /**
   * List all roles assigned to a staff member in a school.
   */
  async listMembershipRoles(schoolId: string, membershipId: string): Promise<any[]> {
    return this.prisma.membershipRoleGrant.findMany({
      where: { schoolId, membershipId },
      include: {
        role: { select: { key: true, displayName: true, active: true } },
        branch: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: "desc" },
    });
  }

  /**
   * Record a role assignment/revocation audit event.
   * (Placeholder: integrate with actual audit system)
   */
  private async recordRoleAuditEvent(input: {
    schoolId: string;
    eventType: "ROLE_ASSIGNED" | "ROLE_REVOKED";
    actorUserId: string;
    roleKey: string;
    membershipId: string;
    branchId?: string;
  }): Promise<void> {
    // TODO: Integrate with security audit event system
    // For now, this is a no-op placeholder
  }
}
