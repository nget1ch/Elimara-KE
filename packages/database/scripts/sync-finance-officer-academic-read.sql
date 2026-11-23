-- Authoritative, idempotent synchronization of academics.configuration.read
-- to all existing finance_officer roles.
--
-- Verification against Prisma schema (packages/database/prisma/schema.prisma):
-- Table: school_roles (id UUID, school_id UUID, key VARCHAR(80))
-- Table: school_role_permissions (school_id UUID, role_id UUID, permission_key VARCHAR(120))
-- Primary key on school_role_permissions: (school_id, role_id, permission_key)
-- Conflict target: (school_id, role_id, permission_key)
--
-- Safety guarantees:
-- 1. Strictly scoped to key = 'finance_officer'
-- 2. Preserves existing permission rows (ON CONFLICT DO NOTHING)
-- 3. Never deletes or replaces existing permissions
-- 4. Never touches other role keys
-- 5. Preserves school tenancy (r.school_id matches school_id on permissions)

INSERT INTO school_role_permissions (school_id, role_id, permission_key)
SELECT r.school_id, r.id, 'academics.configuration.read'
FROM school_roles r
WHERE r.key = 'finance_officer'
ON CONFLICT (school_id, role_id, permission_key) DO NOTHING;

