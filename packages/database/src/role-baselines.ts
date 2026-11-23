import type { Prisma, PrismaClient } from "@prisma/client";
import type { SystemPermissionKey } from "./permissions-catalog.js";

/**
 * Reserved role key for the Finance Officer.
 * Approved in the nine-role RBAC redesign (docs/architecture/rbac-redesign-design.md §1).
 */
export const FINANCE_OFFICER_ROLE_KEY = "finance_officer";

/**
 * Authoritative permission baseline for the Finance Officer role (`finance_officer`).
 * Defined under TD-3 in docs/architecture/rbac-redesign-design.md §2 (amended 2026-11-20).
 *
 * Requirements:
 * - Contains exactly 11 permissions:
 *   1. finance.fees.read
 *   2. finance.fees.manage
 *   3. finance.accounts.read
 *   4. finance.charges.post
 *   5. finance.payments.read
 *   6. finance.payments.record
 *   7. finance.payments.reconcile
 *   8. finance.receipts.read
 *   9. finance.reports.read
 *   10. reports.finance.read
 *   11. academics.configuration.read (allows selecting active academic years, terms, and classes)
 *
 * Denied & strictly unapproved:
 * - finance.refunds.manage
 * - finance.waivers.apply
 * - finance.configurations.manage
 * - finance.invoices.manage
 * - finance.adjustments.manage
 * - academics.configuration.manage
 * - Any grading, attendance, admissions, or other academic keys
 */
export const FINANCE_OFFICER_BASELINE_PERMISSIONS = [
  "finance.fees.read",
  "finance.fees.manage",
  "finance.accounts.read",
  "finance.charges.post",
  "finance.payments.read",
  "finance.payments.record",
  "finance.payments.reconcile",
  "finance.receipts.read",
  "finance.reports.read",
  "reports.finance.read",
  "academics.configuration.read",
] as const satisfies readonly SystemPermissionKey[];

export type FinanceOfficerBaselinePermission =
  (typeof FINANCE_OFFICER_BASELINE_PERMISSIONS)[number];

/**
 * Reserved role key for Teacher.
 */
export const TEACHER_ROLE_KEY = "teacher";

/**
 * Authoritative permission baseline for the Teacher role (`teacher`).
 * Defined under TD-3 in docs/architecture/rbac-redesign-design.md §2.
 * Provided here to ensure separation of duties and prove other roles are unaffected.
 */
export const TEACHER_BASELINE_PERMISSIONS = [
  "academics.configuration.read",
  "timetable.read",
  "results.enter",
  "assessments.read",
] as const satisfies readonly SystemPermissionKey[];

export type TeacherBaselinePermission = (typeof TEACHER_BASELINE_PERMISSIONS)[number];

// ─── Headteacher Operational Permissions ─────────────────────────────────────

/**
 * Reserved role key for the Principal / Headteacher.
 * Defined in SCHOOL_LEADERSHIP_ROLE_KEYS (packages/database/src/contracts.ts § 1).
 */
export const HEADTEACHER_ROLE_KEY = "principal_headteacher";

/**
 * First operational permission for the Headteacher role, introduced in
 * Milestone M7 (partial) per the automatic-school-oversight-implementation-plan.
 *
 * Decision: docs/decisions/2026-11-22-headteacher-staff-assignment-manage.md
 *
 * Strictly scoped to class-teacher assignment; all other Headteacher
 * permissions remain read-only as per the T1 decision
 * (docs/decisions/2026-11-18-headteacher-permission-matrix-and-dashboard-finance.md).
 */
export const HEADTEACHER_OPERATIONAL_PERMISSIONS = [
  "staff.assignment.manage",
] as const satisfies readonly SystemPermissionKey[];

export type HeadteacherOperationalPermission =
  (typeof HEADTEACHER_OPERATIONAL_PERMISSIONS)[number];

export type HeadteacherAssignmentSyncResult = {
  readonly roleKey: typeof HEADTEACHER_ROLE_KEY;
  readonly permissionKey: "staff.assignment.manage";
  readonly matchedRoleCount: number;
  readonly addedPermissionCount: number;
  readonly alreadyPresentCount: number;
};

/**
 * Idempotently synchronizes the approved `staff.assignment.manage` permission
 * to all existing `principal_headteacher` roles across schools.
 *
 * Invariants & Security Boundaries:
 * - Strictly scoped to `key = "principal_headteacher"`.
 * - Never touches deputy_headteacher, teacher, school_admin, or any other role.
 * - Never deletes or replaces existing permissions.
 * - Preserves school tenancy by copying `role.schoolId` into `school_role_permissions.schoolId`.
 * - Idempotent: checks for existing `school_role_permissions` row before inserting; safe for repeated calls.
 * - Throws if `staff.assignment.manage` is not present in the permission catalog.
 *
 * Authorization: M7 partial implementation, authorized by system owner as
 * delegated maintainer under TD-3; not joint approval; subject to Developer A review.
 */
export async function syncHeadteacherAssignmentPermission(
  client: PrismaClient | Prisma.TransactionClient,
): Promise<HeadteacherAssignmentSyncResult> {
  const permissionKey = "staff.assignment.manage";

  // 1. Verify that the permission exists in the database permissions catalog
  const permissionExists = await client.permission.findUnique({
    where: { key: permissionKey },
  });
  if (!permissionExists) {
    throw new Error(
      `Cannot synchronize missing catalog permission: "${permissionKey}". Ensure permissions catalog is seeded.`,
    );
  }

  // 2. Query only roles matching key = "principal_headteacher"
  const headteacherRoles = await client.schoolRole.findMany({
    where: { key: HEADTEACHER_ROLE_KEY },
    select: { id: true, schoolId: true },
  });

  let addedPermissionCount = 0;
  let alreadyPresentCount = 0;

  // 3. For each headteacher role, insert the permission if not already present
  for (const role of headteacherRoles) {
    const existing = await client.schoolRolePermission.findUnique({
      where: {
        schoolId_roleId_permissionKey: {
          schoolId: role.schoolId,
          roleId: role.id,
          permissionKey,
        },
      },
    });

    if (existing) {
      alreadyPresentCount += 1;
    } else {
      await client.schoolRolePermission.create({
        data: {
          schoolId: role.schoolId,
          roleId: role.id,
          permissionKey,
        },
      });
      addedPermissionCount += 1;
    }
  }

  return {
    roleKey: HEADTEACHER_ROLE_KEY,
    permissionKey,
    matchedRoleCount: headteacherRoles.length,
    addedPermissionCount,
    alreadyPresentCount,
  };
}

// ─── Finance Officer Sync Result ──────────────────────────────────────────────

export type FinanceOfficerSyncResult = {
  readonly roleKey: typeof FINANCE_OFFICER_ROLE_KEY;
  readonly permissionKey: "academics.configuration.read";
  readonly matchedRoleCount: number;
  readonly addedPermissionCount: number;
  readonly alreadyPresentCount: number;
};

/**
 * Idempotently synchronizes the approved `academics.configuration.read` permission to
 * all existing `finance_officer` roles across schools.
 *
 * Invariants & Security Boundaries:
 * - Strictly scoped to `key = "finance_officer"`.
 * - Never touches any other role key.
 * - Never deletes or replaces existing permissions.
 * - Preserves school tenancy by copying `role.schoolId` into `school_role_permissions.schoolId`.
 * - Idempotent: checks for existing `school_role_permissions` row before inserting; safe for repeated calls.
 */
export async function syncFinanceOfficerAcademicReadPermission(
  client: PrismaClient | Prisma.TransactionClient,
): Promise<FinanceOfficerSyncResult> {
  const permissionKey = "academics.configuration.read";

  // 1. Verify that the permission exists in the database permissions catalog
  const permissionExists = await client.permission.findUnique({
    where: { key: permissionKey },
  });
  if (!permissionExists) {
    throw new Error(
      `Cannot synchronize missing catalog permission: "${permissionKey}". Ensure permissions catalog is seeded.`,
    );
  }

  // 2. Query only roles matching key = "finance_officer"
  const financeRoles = await client.schoolRole.findMany({
    where: { key: FINANCE_OFFICER_ROLE_KEY },
    select: { id: true, schoolId: true },
  });

  let addedPermissionCount = 0;
  let alreadyPresentCount = 0;

  // 3. For each finance role, insert the permission if not already present
  for (const role of financeRoles) {
    const existing = await client.schoolRolePermission.findUnique({
      where: {
        schoolId_roleId_permissionKey: {
          schoolId: role.schoolId,
          roleId: role.id,
          permissionKey,
        },
      },
    });

    if (existing) {
      alreadyPresentCount += 1;
    } else {
      await client.schoolRolePermission.create({
        data: {
          schoolId: role.schoolId,
          roleId: role.id,
          permissionKey,
        },
      });
      addedPermissionCount += 1;
    }
  }

  return {
    roleKey: FINANCE_OFFICER_ROLE_KEY,
    permissionKey,
    matchedRoleCount: financeRoles.length,
    addedPermissionCount,
    alreadyPresentCount,
  };
}

