-- TD-9 Stage 2: grading configuration belongs to the Headteacher (system-owner decision,
-- 2026-11-19; delegated work under TD-9, not joint approval).
-- Adds the catalog row for `assessments.grading.manage`, which now guards creating and retiring
-- grading scales, and narrows the description of `assessments.manage` to scheduling.
-- No role is granted the new key and no existing grant is changed or copied: a role that held
-- `assessments.manage` no longer manages grading scales until the new key is explicitly granted.
-- Apply only to the designated disposable database.

INSERT INTO "permissions" ("key", "description") VALUES
  ('assessments.grading.manage', 'Create and retire school grading scales')
ON CONFLICT ("key") DO UPDATE SET "description" = EXCLUDED."description";

UPDATE "permissions"
SET "description" = 'Create, schedule, and open draft assessments, tests, and exams'
WHERE "key" = 'assessments.manage';
