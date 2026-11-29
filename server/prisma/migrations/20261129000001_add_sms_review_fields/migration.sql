-- AlterTable: sms_events review & override fields
ALTER TABLE "sms_events"
    ADD COLUMN "account_id" TEXT,
    ADD COLUMN "category_id" TEXT,
    ADD COLUMN "notes" TEXT;
