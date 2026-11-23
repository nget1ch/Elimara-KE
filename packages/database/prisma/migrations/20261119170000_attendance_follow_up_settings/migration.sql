-- TD-9 Stage 3a: school-configurable repeated-absence follow-up (system-owner decision,
-- 2026-11-19; delegated work under TD-9, not joint approval).
-- Additive only: one table holding an optional per-school setting. Without a row the approved
-- default applies in code (3 absent school days within the last 20 school days). No existing
-- table or row is changed, no permission is added, and nothing is granted.
-- Apply only to the designated disposable database.

-- CreateTable
CREATE TABLE "attendance_follow_up_settings" (
    "school_id" UUID NOT NULL,
    "absent_days_threshold" SMALLINT NOT NULL,
    "window_school_days" SMALLINT NOT NULL,
    "updated_by_user_id" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "attendance_follow_up_settings_pkey" PRIMARY KEY ("school_id")
);

-- AddForeignKey
ALTER TABLE "attendance_follow_up_settings" ADD CONSTRAINT "attendance_follow_up_settings_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_follow_up_settings" ADD CONSTRAINT "attendance_follow_up_settings_updated_by_user_id_fkey" FOREIGN KEY ("updated_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- A window of 5 to 60 school days; a threshold of at least 1 and no more than the window.
ALTER TABLE "attendance_follow_up_settings"
  ADD CONSTRAINT "attendance_follow_up_settings_window_check" CHECK ("window_school_days" BETWEEN 5 AND 60),
  ADD CONSTRAINT "attendance_follow_up_settings_threshold_check" CHECK ("absent_days_threshold" BETWEEN 1 AND "window_school_days");
