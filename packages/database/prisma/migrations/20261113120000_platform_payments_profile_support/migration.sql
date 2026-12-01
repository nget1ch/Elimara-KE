-- TD-5: platform payment ledger (the authoritative revenue source), platform account phone and
-- theme preference, and platform-wide support contacts.
-- Additive only: new nullable columns and new tables; no existing row is changed.
-- Not applied to any database: requires separate explicit approval.

-- CreateEnum
CREATE TYPE "PlatformThemePreference" AS ENUM ('LIGHT', 'DARK', 'SYSTEM');

-- AlterTable
ALTER TABLE "platform_admin_assignments" ADD COLUMN     "contact_phone" VARCHAR(40),
ADD COLUMN     "theme_preference" "PlatformThemePreference";

-- CreateTable
CREATE TABLE "platform_support_contacts" (
    "id" SMALLINT NOT NULL DEFAULT 1,
    "support_email" VARCHAR(320),
    "support_phone" VARCHAR(40),
    "support_url" VARCHAR(500),
    "support_hours" VARCHAR(200),
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by_user_id" UUID,

    CONSTRAINT "platform_support_contacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "platform_payment_records" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "subscription_id" UUID,
    "amount_minor" INTEGER NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "received_on" DATE NOT NULL,
    "reference" VARCHAR(120) NOT NULL,
    "recorded_by_user_id" UUID NOT NULL,
    "recorded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voided_at" TIMESTAMPTZ(6),
    "voided_by_user_id" UUID,
    "void_reason" VARCHAR(500),

    CONSTRAINT "platform_payment_records_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "platform_payment_records_received_idx" ON "platform_payment_records"("received_on", "id");

-- CreateIndex
CREATE INDEX "platform_payment_records_school_received_idx" ON "platform_payment_records"("school_id", "received_on");

-- AddForeignKey
ALTER TABLE "platform_support_contacts" ADD CONSTRAINT "platform_support_contacts_editor_fkey" FOREIGN KEY ("updated_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "platform_payment_records" ADD CONSTRAINT "platform_payment_records_school_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "platform_payment_records" ADD CONSTRAINT "platform_payment_records_subscription_fkey" FOREIGN KEY ("subscription_id") REFERENCES "school_subscriptions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "platform_payment_records" ADD CONSTRAINT "platform_payment_records_recorder_fkey" FOREIGN KEY ("recorded_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "platform_payment_records" ADD CONSTRAINT "platform_payment_records_voider_fkey" FOREIGN KEY ("voided_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Integrity rules the Prisma schema cannot express.
ALTER TABLE "platform_payment_records" ADD CONSTRAINT "platform_payment_records_amount_check"
    CHECK ("amount_minor" > 0);
ALTER TABLE "platform_payment_records" ADD CONSTRAINT "platform_payment_records_currency_check"
    CHECK ("currency" ~ '^[A-Z]{3}$');
ALTER TABLE "platform_payment_records" ADD CONSTRAINT "platform_payment_records_reference_check"
    CHECK (length(btrim("reference")) > 0);
ALTER TABLE "platform_payment_records" ADD CONSTRAINT "platform_payment_records_void_check"
    CHECK (
        ("voided_at" IS NULL AND "voided_by_user_id" IS NULL AND "void_reason" IS NULL)
        OR ("voided_at" IS NOT NULL AND "voided_by_user_id" IS NOT NULL
            AND "void_reason" IS NOT NULL AND length(btrim("void_reason")) > 0)
    );
ALTER TABLE "platform_support_contacts" ADD CONSTRAINT "platform_support_contacts_singleton_check"
    CHECK ("id" = 1);
