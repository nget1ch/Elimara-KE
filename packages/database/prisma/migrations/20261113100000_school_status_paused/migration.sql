-- TD-5: PAUSED school lifecycle status. Additive enum value only; no rows are changed.
-- Tenant access checks require status = 'ACTIVE', so PAUSED schools are denied school access
-- exactly like SUSPENDED schools. Not applied to any database: requires separate approval.
ALTER TYPE "SchoolStatus" ADD VALUE 'PAUSED';
