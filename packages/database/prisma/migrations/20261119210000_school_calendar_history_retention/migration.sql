-- TD-9 Stage 4c: event history retention (system-owner decision, 2026-11-19: Option B; delegated
-- work under TD-9, not joint approval).
-- Event history must never be deleted, including when its event is deleted. This replaces the
-- Stage 4a ON DELETE CASCADE from events to history with ON DELETE RESTRICT, and removes the
-- trigger's cascade exception, so every UPDATE, DELETE and TRUNCATE of history is rejected.
-- Consequence: an event that has history cannot be deleted. No application route deletes events;
-- cancellation retires them. No data, permission or grant is changed.
-- Apply only to the designated disposable database.

-- DropForeignKey
ALTER TABLE "school_calendar_event_history" DROP CONSTRAINT "school_calendar_event_history_school_id_event_id_fkey";

-- AddForeignKey
ALTER TABLE "school_calendar_event_history" ADD CONSTRAINT "school_calendar_event_history_school_id_event_id_fkey" FOREIGN KEY ("school_id", "event_id") REFERENCES "school_calendar_events"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Append-only without exceptions.
CREATE OR REPLACE FUNCTION "prevent_school_calendar_event_history_change"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'school_calendar_event_history is append-only (% rejected)', TG_OP
    USING ERRCODE = 'restrict_violation';
END;
$$;
