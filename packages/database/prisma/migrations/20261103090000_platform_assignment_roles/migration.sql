-- Existing assignments remain unmapped until explicitly reviewed and assigned.
ALTER TABLE "platform_admin_assignments"
    ADD COLUMN "platform_role" VARCHAR(50);
