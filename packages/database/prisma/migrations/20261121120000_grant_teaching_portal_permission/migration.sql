-- Migration: Grant Teacher Portal Permission to Authorized Roles
-- Date: 2026-11-21
-- Revision: 2 (Corrected role keys after audit)
-- Purpose: Enable staff.teaching.read permission for teachers and leadership
--
-- This migration:
-- 1. Ensures the staff.teaching.read permission exists in catalog
-- 2. Grants permission to all active TEACHER roles
-- 3. Grants permission to all active PRINCIPAL_HEADTEACHER roles
-- 4. Grants permission to all active DEPUTY_HEADTEACHER roles
-- 5. Is idempotent - safe to run multiple times
--
-- Verified role keys (from packages/database/src/contracts.ts):
-- - 'teacher' (defined in role-baselines.ts)
-- - 'principal_headteacher' (reserved leadership role)
-- - 'deputy_headteacher' (reserved leadership role)
--
-- Impact:
-- - Affected table: school_role_permissions
-- - Affected users: Teachers and school leadership with teaching responsibilities
-- - Schools: All schools with active subscriptions

-- Step 1: Ensure permission exists in catalog (insert if not present)
INSERT INTO permissions (key, description, created_at)
VALUES (
  'staff.teaching.read',
  'Access the Teacher Portal for teaching and classroom management',
  now()
)
ON CONFLICT (key) DO NOTHING;

-- Step 2: Grant permission to all TEACHER roles
-- Verified role key: 'teacher' (from TEACHER_ROLE_KEY in role-baselines.ts)
INSERT INTO school_role_permissions (school_id, role_id, permission_key)
SELECT
  sr.school_id,
  sr.id,
  'staff.teaching.read'
FROM school_roles sr
WHERE sr.key = 'teacher'
AND sr.active = true
ON CONFLICT (school_id, role_id, permission_key) DO NOTHING;

-- Step 3: Grant permission to PRINCIPAL_HEADTEACHER and DEPUTY_HEADTEACHER roles
-- Verified role keys from SCHOOL_LEADERSHIP_ROLE_KEYS in contracts.ts
-- These roles manage teachers and need access to teaching portal features
INSERT INTO school_role_permissions (school_id, role_id, permission_key)
SELECT
  sr.school_id,
  sr.id,
  'staff.teaching.read'
FROM school_roles sr
FROM school_roles sr
WHERE sr.key IN ('principal_headteacher', 'deputy_headteacher')
AND sr.active = true
ON CONFLICT (school_id, role_id, permission_key) DO NOTHING;

-- Verification query (run after migration to confirm):
-- SELECT sr.key, COUNT(*) as permission_count
-- FROM school_role_permissions srp
-- JOIN school_roles sr ON srp.school_id = sr.school_id AND srp.role_id = sr.id
-- WHERE srp.permission_key = 'staff.teaching.read'
-- GROUP BY sr.key;
