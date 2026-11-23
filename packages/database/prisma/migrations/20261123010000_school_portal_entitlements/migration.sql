-- Migration: Create School Portal Entitlement Override History
-- Date: 2026-11-23
-- Purpose: Implement Phase 1 of School Portal Entitlement System with append-only
--          override history supporting GRANT, DENY, RESET actions.
--
-- Architecture:
--   - Append-only history model preserving full audit trail
--   - Each row is immutable; updates create new rows
--   - RESET action restores inheritance from currently-effective subscription entitlement
--   - Deterministic ordering: (schoolId, createdAt ASC, id ASC)
--   - Atomic commits: override row + audit event in same transaction
--
-- Security Boundaries:
--   - Strictly scoped to schools (via schoolId foreign key)
--   - Portal key validation enforced in application layer
--   - Action validation: only GRANT, DENY, RESET allowed
--   - Never delete or update historical rows
--   - Preserves full audit trail for compliance
--
-- Affected modules:
--   - apps/api/src/modules/portal-entitlements: Resolution logic, service layer
--   - packages/database/src/portal-catalog.ts: Portal key catalogue

-- Step 1: Create school_portal_entitlement_overrides table (append-only history)
CREATE TABLE IF NOT EXISTS school_portal_entitlement_overrides (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  portal_key VARCHAR(50) NOT NULL,
  action VARCHAR(10) NOT NULL CHECK (action IN ('GRANT', 'DENY', 'RESET')),
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  created_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  request_id UUID,

  -- Immutable: no UPDATE, no DELETE, only INSERT and SELECT
  -- Composite index for deterministic ordering and efficient queries
  CONSTRAINT unique_history_per_school_portal UNIQUE (school_id, portal_key, id)
);

-- Step 2: Create indices for efficient querying
CREATE INDEX idx_school_portal_entitlement_overrides_school_id
  ON school_portal_entitlement_overrides(school_id);

CREATE INDEX idx_school_portal_entitlement_overrides_school_portal_created
  ON school_portal_entitlement_overrides(school_id, portal_key, created_at ASC, id ASC);

-- Step 3: Enforce immutability via trigger (prevent UPDATE and DELETE)
CREATE FUNCTION prevent_override_mutation()
  RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'school_portal_entitlement_overrides: UPDATE is not allowed (immutable append-only table)';
  ELSIF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'school_portal_entitlement_overrides: DELETE is not allowed (immutable append-only table)';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER immutable_override_trigger
  BEFORE UPDATE OR DELETE ON school_portal_entitlement_overrides
  FOR EACH ROW
  EXECUTE FUNCTION prevent_override_mutation();

-- Step 4: Set table permissions (audit-only, append-only)
-- Note: RLS policies should be enforced at application layer via authorization middleware
COMMENT ON TABLE school_portal_entitlement_overrides IS
  'Append-only audit trail of portal entitlement overrides. Each row is immutable; '
  'updates create new rows. Resolution uses most-recent override or falls back to subscription.';

COMMENT ON COLUMN school_portal_entitlement_overrides.action IS
  'GRANT: Enable portal for school. DENY: Disable portal for school. '
  'RESET: Revert to subscription entitlement (restore inheritance).';

-- Step 5: Validation query (run after migration to confirm)
-- SELECT COUNT(*) FROM school_portal_entitlement_overrides;
-- SELECT schema_name, table_name FROM information_schema.tables
--   WHERE table_name = 'school_portal_entitlement_overrides';
