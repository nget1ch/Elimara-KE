# Migration Review: Grant staff.assignment.manage to Headteacher

**Migration ID:** `20261122160000_grant_headteacher_assignment_manage`
**Date:** 2026-11-22
**Author:** System (AI-assisted, delegated maintainer under TD-3)
**Review required from:** Developer A (before applying to database)

---

## Summary

Grants the `staff.assignment.manage` permission to all active `principal_headteacher`
school roles. This is the first operational key delivered under Milestone M7 of the
automatic-school-oversight-implementation-plan.

---

## Authorization

| Item | Detail |
|---|---|
| Decision record | `docs/decisions/2026-11-22-headteacher-staff-assignment-manage.md` |
| Parent decision | `docs/decisions/2026-11-18-headteacher-permission-matrix-and-dashboard-finance.md` (T1) — M7 explicitly deferred operational keys |
| Delegation | TD-3 (system owner as delegated maintainer) — single developer context |
| Joint approval | ❌ Not joint approval — subject to Developer A review |
| Scope | Single permission key, single role key, additive SQL only |

---

## Impact Analysis

| Dimension | Detail |
|---|---|
| Schema change | ❌ None — no DDL, no new tables or columns |
| Row type | INSERT into `school_role_permissions` only |
| Idempotency | ✅ `ON CONFLICT (school_id, role_id, permission_key) DO NOTHING` |
| Affected table | `school_role_permissions` |
| Role scoping | Strictly `key = 'principal_headteacher'` only |
| Permission scoping | Strictly `staff.assignment.manage` only |
| Affected users | All Headteachers across all schools with active subscriptions |
| Unaffected roles | deputy_headteacher, teacher, school_admin, finance_officer, registrar, all others |
| Affected API | `POST /api/v1/schools/:schoolId/staff/:staffId/class-assignments` |
| Affected UI | `AssignClassDialog` in `apps/web/src/pages/staff-page.tsx` (already gated on this key) |

---

## Reversibility

```sql
-- Reversal: Remove the grant (only if operationally safe)
DELETE FROM school_role_permissions
WHERE permission_key = 'staff.assignment.manage'
  AND role_id IN (
    SELECT id FROM school_roles WHERE key = 'principal_headteacher'
  );
```

Reversal does not affect any other role or permission. No cascade required.

---

## Pre-Apply Checklist (for Developer A)

- [ ] Confirm `staff.assignment.manage` exists in `permissions` table (or seeded at startup)
- [ ] Confirm `principal_headteacher` roles exist and `active = true` for target schools
- [ ] Run migration on a staging database first; verify via the included verification query
- [ ] Review `docs/decisions/2026-11-22-headteacher-staff-assignment-manage.md`
- [ ] Apply with `prisma migrate deploy` (never `migrate dev` on production/staging)

---

## Post-Apply Verification

```sql
SELECT sr.school_id, sr.key, COUNT(*) AS permission_count
FROM school_role_permissions srp
JOIN school_roles sr ON srp.school_id = sr.school_id AND srp.role_id = sr.id
WHERE srp.permission_key = 'staff.assignment.manage'
GROUP BY sr.school_id, sr.key
ORDER BY sr.key;
```

Expected: One row per school with `key = 'principal_headteacher'` and `permission_count = 1`.

---

## Related Code Changes

| File | Change |
|---|---|
| `packages/database/src/role-baselines.ts` | Added `HEADTEACHER_ROLE_KEY`, `HEADTEACHER_OPERATIONAL_PERMISSIONS`, `HeadteacherOperationalPermission`, `HeadteacherAssignmentSyncResult`, `syncHeadteacherAssignmentPermission` |
| `packages/database/src/index.ts` | Exported the above symbols |
| `apps/api/src/modules/authorization/headteacher-rbac.test.ts` | New RBAC sync function tests |
| `docs/decisions/2026-11-22-headteacher-staff-assignment-manage.md` | Decision record |
