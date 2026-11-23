-- Migration: Grant staff.assignment.manage to Principal / Headteacher roles
-- Date: 2026-11-22
-- Purpose: Enable Headteacher to assign teachers as Class Teachers (M7 partial).
--
-- Authorization:
--   System owner approved this as first M7 operational key under TD-3
--   delegation (see docs/decisions/2026-11-22-headteacher-staff-assignment-manage.md).
--   This was explicitly deferred from the T1 decision
--   (docs/decisions/2026-11-18-headteacher-permission-matrix-and-dashboard-finance.md).
--   This grant does NOT constitute joint developer approval.
--   Subject to Developer A review before database application.
--
-- Scope:
--   - Additive only — no schema change, no row deletions.
--   - Idempotent — ON CONFLICT DO NOTHING, safe to re-run.
--   - Strictly scoped to key = 'principal_headteacher'.
--   - Strictly scoped to permission_key = 'staff.assignment.manage'.
--   - Never touches deputy_headteacher, teacher, school_admin, or any other role.
--
-- Affected table: school_role_permissions
-- Affected API endpoint: POST /api/v1/schools/:schoolId/staff/:staffId/class-assignments
-- Affected UI: AssignClassDialog in apps/web/src/pages/staff-page.tsx

-- Step 1: Ensure the permission exists in the catalog (insert if not present).
-- staff.assignment.manage is seeded during platform setup; this is a safety guard.
INSERT INTO permissions (key, description, created_at)
VALUES (
  'staff.assignment.manage',
  'Assign and unassign teachers to classes and subject offerings',
  now()
)
ON CONFLICT (key) DO NOTHING;

-- Step 2: Grant staff.assignment.manage to all active principal_headteacher roles.
-- Verified role key: 'principal_headteacher' (from SCHOOL_LEADERSHIP_ROLE_KEYS in contracts.ts).
INSERT INTO school_role_permissions (school_id, role_id, permission_key, created_at)
SELECT
  sr.school_id,
  sr.id,
  'staff.assignment.manage',
  now()
FROM school_roles sr
WHERE sr.key = 'principal_headteacher'
  AND sr.active = true
ON CONFLICT (school_id, role_id, permission_key) DO NOTHING;

-- Verification query (run after migration to confirm):
-- SELECT sr.school_id, sr.key, COUNT(*) AS permission_count
-- FROM school_role_permissions srp
-- JOIN school_roles sr ON srp.school_id = sr.school_id AND srp.role_id = sr.id
-- WHERE srp.permission_key = 'staff.assignment.manage'
-- GROUP BY sr.school_id, sr.key
-- ORDER BY sr.key;
