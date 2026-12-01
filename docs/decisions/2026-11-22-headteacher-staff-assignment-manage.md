# Decision Record: Grant staff.assignment.manage to Headteacher (M7 Partial)

**Date:** 2026-11-22
**Status:** Accepted (single-developer delegation; subject to Developer A review)
**Author:** System owner (delegated maintainer under TD-3)

---

## Context

The T1 decision (`2026-11-18-headteacher-permission-matrix-and-dashboard-finance.md`)
approved 12 read-only permissions for the `principal_headteacher` role and **explicitly
deferred all operational permissions to Milestone M7** of the
`automatic-school-oversight-implementation-plan`.

The system owner has requested that M7 begin with a single operational key:
`staff.assignment.manage`. This key enables the Headteacher to appoint teachers
as Class Teachers via the existing staff management UI, without requiring separate
senior management involvement for routine assignments.

---

## Decision

Grant `staff.assignment.manage` to the `principal_headteacher` role as the **first
M7 operational permission delivery**.

### Rationale

1. **Operational need:** Class Teacher assignment is a day-to-day Headteacher duty.
   The existing `staff.assignment.manage` key already controls this exclusively via
   the `POST /api/v1/schools/:schoolId/staff/:staffId/class-assignments` endpoint.
2. **Minimal scope:** Only one permission key is added. The T1 read-only baseline
   remains completely intact.
3. **Existing infrastructure:** The API endpoint, the `AssignClassDialog` UI, and the
   `canManageAssignments` permission guard in `staff-page.tsx` are already implemented.
   No schema change and no new code paths are required.
4. **Idempotency:** The SQL migration uses `ON CONFLICT DO NOTHING` and the
   `syncHeadteacherAssignmentPermission` function follows the same idempotent pattern
   as `syncFinanceOfficerAcademicReadPermission`.

---

## Scope

| Attribute | Value |
|---|---|
| Role key | `principal_headteacher` |
| Permission key | `staff.assignment.manage` |
| Effect | Headteacher can assign/unassign teachers as class teachers |
| Schema change | None |
| Other roles affected | None |
| T1 baseline modified | No — additive only |
| Requires joint approval | No for this single operational key (system owner delegated under TD-3) |

---

## What This Does NOT Include

- `staff.assignment.manage` for `deputy_headteacher` — deferred; requires separate decision.
- Any write permission over student records, grading, finance, or HR.
- Any change to the `deputy_headteacher` or `teacher` permission baselines.
- Modification of the permissions catalog (`permissions-catalog.ts`).
- Modification of the database schema.

---

## Governance

This decision is made by the system owner as delegated maintainer under TD-3.
It is **not joint developer approval**. This grant is subject to Developer A review
before the migration SQL is applied to any database environment.

Subsequent M7 operational keys (e.g. timetable scheduling, attendance oversight)
require a separate decision record and may require joint approval depending on scope.

---

## Implementation

| Artifact | Location |
|---|---|
| Migration SQL | `packages/database/prisma/migrations/20261122160000_grant_headteacher_assignment_manage/migration.sql` |
| Migration review | `packages/database/prisma/migrations/20261122160000_grant_headteacher_assignment_manage/MIGRATION_REVIEW.md` |
| Sync function | `packages/database/src/role-baselines.ts` → `syncHeadteacherAssignmentPermission` |
| Tests | `apps/api/src/modules/authorization/headteacher-rbac.test.ts` |

---

## References

- T1 decision: `docs/decisions/2026-11-18-headteacher-permission-matrix-and-dashboard-finance.md`
- Implementation plan: `docs/architecture/automatic-school-oversight-implementation-plan.md`
- TD-3 delegation: `docs/workflows/collaboration.md`
- Permissions catalog: `packages/database/src/permissions-catalog.ts`
- Role keys: `packages/database/src/contracts.ts` (`SCHOOL_LEADERSHIP_ROLE_KEYS`)
