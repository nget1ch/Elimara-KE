-- Migration: Add user_id to guardians table (parent portal TD-3)
-- Date: 2026-11-23
-- Purpose: Link a Guardian record to a SchoolMembership user so the parent
--          portal backend can derive a guardian from the authenticated session.
--
-- Authorization:
--   System owner delegated under TD-3 (parent portal backend contract).
--   Additive only — no row deletions.
--   Nullable column so existing guardian records are unaffected.
--   Subject to Developer A review before database application.
--
-- Affected table: guardians
-- Affected API: GET /api/v1/schools/:schoolId/me/children (new)

-- Step 1: Add nullable user_id column to guardians
ALTER TABLE guardians
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES users(id) ON DELETE SET NULL;

-- Step 2: Index for fast lookup of guardian by school + user
CREATE INDEX IF NOT EXISTS guardians_school_user_id_idx
  ON guardians (school_id, user_id)
  WHERE user_id IS NOT NULL;
