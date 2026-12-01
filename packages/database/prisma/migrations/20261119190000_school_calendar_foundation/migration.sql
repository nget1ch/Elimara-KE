-- TD-9 Stage 4a: school calendar database foundation (system-owner approved scope, 2026-11-19;
-- delegated work under TD-9, not joint approval).
-- Additive only: three enums, three tables, a nullable calendar_event_id on leadership_tasks
-- (existing rows keep NULL), composite foreign keys, CHECK constraints, an append-only trigger
-- on the history table, and three permission catalog rows. No permission is granted to any role.
-- Apply only to the designated disposable database.

-- CreateEnum
CREATE TYPE "SchoolCalendarEventCategory" AS ENUM ('ACADEMIC', 'EXAMINATION', 'SPORTS', 'CULTURAL', 'MEETING', 'HOLIDAY', 'OTHER');

-- CreateEnum
CREATE TYPE "SchoolCalendarEventStatus" AS ENUM ('DRAFT', 'CONFIRMED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "SchoolCalendarEventHistoryAction" AS ENUM ('CREATED', 'UPDATED', 'RETURNED_TO_DRAFT', 'CONFIRMED', 'CANCELLED', 'CHECKLIST_ITEM_ADDED', 'CHECKLIST_ITEM_UPDATED', 'CHECKLIST_ITEM_COMPLETED', 'CHECKLIST_ITEM_REOPENED');

-- AlterTable
ALTER TABLE "leadership_tasks" ADD COLUMN     "calendar_event_id" UUID;

-- CreateTable
CREATE TABLE "school_calendar_events" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "branch_id" UUID,
    "category" "SchoolCalendarEventCategory" NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "starts_on" DATE NOT NULL,
    "ends_on" DATE NOT NULL,
    "starts_at" VARCHAR(5),
    "ends_at" VARCHAR(5),
    "location" VARCHAR(120),
    "status" "SchoolCalendarEventStatus" NOT NULL DEFAULT 'DRAFT',
    "created_by_membership_id" UUID NOT NULL,
    "updated_by_membership_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "school_calendar_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "school_calendar_event_history" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "event_id" UUID NOT NULL,
    "action" "SchoolCalendarEventHistoryAction" NOT NULL,
    "from_status" "SchoolCalendarEventStatus",
    "to_status" "SchoolCalendarEventStatus",
    "checklist_item_id" UUID,
    "actor_membership_id" UUID NOT NULL,
    "occurred_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "school_calendar_event_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "school_calendar_checklist_items" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "event_id" UUID NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "due_on" DATE NOT NULL,
    "completed_at" TIMESTAMPTZ(6),
    "completed_by_membership_id" UUID,
    "created_by_membership_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "school_calendar_checklist_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "school_calendar_events_school_dates_idx" ON "school_calendar_events"("school_id", "starts_on", "ends_on");

-- CreateIndex
CREATE INDEX "school_calendar_events_school_branch_start_idx" ON "school_calendar_events"("school_id", "branch_id", "starts_on");

-- CreateIndex
CREATE INDEX "school_calendar_events_school_status_start_idx" ON "school_calendar_events"("school_id", "status", "starts_on");

-- CreateIndex
CREATE UNIQUE INDEX "school_calendar_events_school_id_id_key" ON "school_calendar_events"("school_id", "id");

-- CreateIndex
CREATE INDEX "school_calendar_event_history_school_event_time_idx" ON "school_calendar_event_history"("school_id", "event_id", "occurred_at");

-- CreateIndex
CREATE INDEX "school_calendar_checklist_items_school_due_idx" ON "school_calendar_checklist_items"("school_id", "due_on", "completed_at");

-- CreateIndex
CREATE UNIQUE INDEX "school_calendar_checklist_items_school_id_id_key" ON "school_calendar_checklist_items"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "school_calendar_checklist_items_school_event_id_key" ON "school_calendar_checklist_items"("school_id", "event_id", "id");

-- CreateIndex
CREATE INDEX "leadership_tasks_school_calendar_event_idx" ON "leadership_tasks"("school_id", "calendar_event_id");

-- AddForeignKey
ALTER TABLE "leadership_tasks" ADD CONSTRAINT "leadership_tasks_school_id_calendar_event_id_fkey" FOREIGN KEY ("school_id", "calendar_event_id") REFERENCES "school_calendar_events"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "school_calendar_events" ADD CONSTRAINT "school_calendar_events_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "school_calendar_events" ADD CONSTRAINT "school_calendar_events_school_id_branch_id_fkey" FOREIGN KEY ("school_id", "branch_id") REFERENCES "branches"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "school_calendar_events" ADD CONSTRAINT "school_calendar_events_school_id_created_by_membership_id_fkey" FOREIGN KEY ("school_id", "created_by_membership_id") REFERENCES "school_memberships"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "school_calendar_events" ADD CONSTRAINT "school_calendar_events_school_id_updated_by_membership_id_fkey" FOREIGN KEY ("school_id", "updated_by_membership_id") REFERENCES "school_memberships"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "school_calendar_event_history" ADD CONSTRAINT "school_calendar_event_history_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "school_calendar_event_history" ADD CONSTRAINT "school_calendar_event_history_school_id_event_id_fkey" FOREIGN KEY ("school_id", "event_id") REFERENCES "school_calendar_events"("school_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "school_calendar_event_history" ADD CONSTRAINT "school_calendar_event_history_school_id_event_id_checklist_fkey" FOREIGN KEY ("school_id", "event_id", "checklist_item_id") REFERENCES "school_calendar_checklist_items"("school_id", "event_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "school_calendar_event_history" ADD CONSTRAINT "school_calendar_event_history_school_id_actor_membership_i_fkey" FOREIGN KEY ("school_id", "actor_membership_id") REFERENCES "school_memberships"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "school_calendar_checklist_items" ADD CONSTRAINT "school_calendar_checklist_items_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "school_calendar_checklist_items" ADD CONSTRAINT "school_calendar_checklist_items_school_id_event_id_fkey" FOREIGN KEY ("school_id", "event_id") REFERENCES "school_calendar_events"("school_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "school_calendar_checklist_items" ADD CONSTRAINT "school_calendar_checklist_items_school_id_created_by_membe_fkey" FOREIGN KEY ("school_id", "created_by_membership_id") REFERENCES "school_memberships"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "school_calendar_checklist_items" ADD CONSTRAINT "school_calendar_checklist_items_school_id_completed_by_mem_fkey" FOREIGN KEY ("school_id", "completed_by_membership_id") REFERENCES "school_memberships"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Event integrity: non-blank short text, date order, local "HH:mm" times, and time order.
ALTER TABLE "school_calendar_events"
  ADD CONSTRAINT "school_calendar_events_title_check" CHECK (length(btrim("title")) > 0),
  ADD CONSTRAINT "school_calendar_events_location_check" CHECK ("location" IS NULL OR length(btrim("location")) > 0),
  ADD CONSTRAINT "school_calendar_events_dates_check" CHECK ("ends_on" >= "starts_on"),
  ADD CONSTRAINT "school_calendar_events_starts_at_format_check" CHECK ("starts_at" IS NULL OR "starts_at" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  ADD CONSTRAINT "school_calendar_events_ends_at_format_check" CHECK ("ends_at" IS NULL OR "ends_at" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  ADD CONSTRAINT "school_calendar_events_ends_at_requires_start_check" CHECK ("ends_at" IS NULL OR "starts_at" IS NOT NULL),
  ADD CONSTRAINT "school_calendar_events_same_day_times_check" CHECK (
    "starts_on" <> "ends_on" OR "starts_at" IS NULL OR "ends_at" IS NULL OR "ends_at" > "starts_at"
  );

-- Checklist integrity: non-blank title; completion time and completer recorded together.
ALTER TABLE "school_calendar_checklist_items"
  ADD CONSTRAINT "school_calendar_checklist_items_title_check" CHECK (length(btrim("title")) > 0),
  ADD CONSTRAINT "school_calendar_checklist_items_completion_check" CHECK (
    ("completed_at" IS NULL) = ("completed_by_membership_id" IS NULL)
  );

-- History integrity: each action carries exactly the status and checklist references it needs.
-- History rows hold identifiers and statuses only; there is no free-text column.
-- COALESCE(..., false): comparisons with NULL statuses would otherwise yield NULL, which a CHECK
-- constraint treats as passing.
ALTER TABLE "school_calendar_event_history"
  ADD CONSTRAINT "school_calendar_event_history_action_check" CHECK (COALESCE(
    ("action" = 'CREATED' AND "from_status" IS NULL AND "to_status" = 'DRAFT' AND "checklist_item_id" IS NULL)
    OR ("action" = 'UPDATED' AND "from_status" IS NULL AND "to_status" IS NULL AND "checklist_item_id" IS NULL)
    OR ("action" = 'RETURNED_TO_DRAFT' AND "from_status" = 'CONFIRMED' AND "to_status" = 'DRAFT' AND "checklist_item_id" IS NULL)
    OR ("action" = 'CONFIRMED' AND "from_status" = 'DRAFT' AND "to_status" = 'CONFIRMED' AND "checklist_item_id" IS NULL)
    OR ("action" = 'CANCELLED' AND "from_status" IN ('DRAFT', 'CONFIRMED') AND "to_status" = 'CANCELLED' AND "checklist_item_id" IS NULL)
    OR ("action" IN ('CHECKLIST_ITEM_ADDED', 'CHECKLIST_ITEM_UPDATED', 'CHECKLIST_ITEM_COMPLETED', 'CHECKLIST_ITEM_REOPENED')
        AND "from_status" IS NULL AND "to_status" IS NULL AND "checklist_item_id" IS NOT NULL),
    false
  ));

-- Append-only history: UPDATE, DELETE and TRUNCATE are rejected. The only exception is a DELETE
-- cascaded from deleting the parent event (pg_trigger_depth() > 1), which no API route performs.
CREATE FUNCTION "prevent_school_calendar_event_history_change"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND pg_trigger_depth() > 1 THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'school_calendar_event_history is append-only (% rejected)', TG_OP
    USING ERRCODE = 'restrict_violation';
END;
$$;

CREATE TRIGGER "school_calendar_event_history_append_only"
  BEFORE UPDATE OR DELETE ON "school_calendar_event_history"
  FOR EACH ROW EXECUTE FUNCTION "prevent_school_calendar_event_history_change"();

CREATE TRIGGER "school_calendar_event_history_no_truncate"
  BEFORE TRUNCATE ON "school_calendar_event_history"
  FOR EACH STATEMENT EXECUTE FUNCTION "prevent_school_calendar_event_history_change"();

-- Permission catalog rows (definitions only; no role is granted any of them).
INSERT INTO "permissions" ("key", "description") VALUES
  ('calendar.read', 'Read calendar events, history and checklists within authorized scope'),
  ('calendar.manage', 'Create and edit draft events and manage event preparation checklists'),
  ('calendar.confirm', 'Confirm or cancel events and edit confirmed events without returning them to draft')
ON CONFLICT ("key") DO UPDATE SET "description" = EXCLUDED."description";
