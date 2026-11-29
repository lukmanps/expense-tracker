-- AlterTable: accounts
ALTER TABLE "accounts" ADD COLUMN "last4" TEXT;

-- CreateTable: device_tokens
CREATE TABLE "device_tokens" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "device_id" TEXT,
    "token_hash" TEXT NOT NULL,
    "token_prefix" TEXT NOT NULL,
    "last_used_at" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "device_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable: sms_events
CREATE TABLE "sms_events" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "device_token_id" TEXT,
    "device_id" TEXT,
    "sender" TEXT,
    "source" TEXT NOT NULL DEFAULT 'iphone_shortcut',
    "message_fingerprint" TEXT NOT NULL,
    "dedupe_key" TEXT NOT NULL,
    "encrypted_raw_message" TEXT,
    "received_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "bank" TEXT,
    "account_last4" TEXT,
    "transaction_type" TEXT,
    "amount" DOUBLE PRECISION,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "payment_method" TEXT,
    "merchant" TEXT,
    "recipient" TEXT,
    "reference" TEXT,
    "available_balance" DOUBLE PRECISION,
    "transaction_date" TIMESTAMP(3),
    "processing_status" TEXT NOT NULL DEFAULT 'pending_review',
    "parsing_error" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sms_events_pkey" PRIMARY KEY ("id")
);

-- AlterTable: incomes
ALTER TABLE "incomes"
    ADD COLUMN "source_channel" TEXT NOT NULL DEFAULT 'manual',
    ADD COLUMN "payment_method" TEXT,
    ADD COLUMN "bank" TEXT,
    ADD COLUMN "account_last4" TEXT,
    ADD COLUMN "reference" TEXT,
    ADD COLUMN "available_balance" DOUBLE PRECISION,
    ADD COLUMN "sms_event_id" TEXT;

-- AlterTable: expenses
ALTER TABLE "expenses"
    ADD COLUMN "source" TEXT NOT NULL DEFAULT 'manual',
    ADD COLUMN "payment_method" TEXT,
    ADD COLUMN "bank" TEXT,
    ADD COLUMN "account_last4" TEXT,
    ADD COLUMN "recipient" TEXT,
    ADD COLUMN "merchant" TEXT,
    ADD COLUMN "reference" TEXT,
    ADD COLUMN "available_balance" DOUBLE PRECISION,
    ADD COLUMN "sms_event_id" TEXT;

-- CreateIndex
CREATE INDEX "accounts_user_id_last4_idx" ON "accounts"("user_id", "last4");
CREATE UNIQUE INDEX "device_tokens_token_hash_key" ON "device_tokens"("token_hash");
CREATE INDEX "device_tokens_user_id_idx" ON "device_tokens"("user_id");
CREATE INDEX "device_tokens_user_id_device_id_idx" ON "device_tokens"("user_id", "device_id");
CREATE UNIQUE INDEX "sms_events_user_id_dedupe_key_key" ON "sms_events"("user_id", "dedupe_key");
CREATE INDEX "sms_events_user_id_processing_status_idx" ON "sms_events"("user_id", "processing_status");
CREATE INDEX "sms_events_user_id_message_fingerprint_idx" ON "sms_events"("user_id", "message_fingerprint");
CREATE INDEX "sms_events_user_id_bank_account_last4_reference_idx" ON "sms_events"("user_id", "bank", "account_last4", "reference");
CREATE UNIQUE INDEX "incomes_sms_event_id_key" ON "incomes"("sms_event_id");
CREATE UNIQUE INDEX "expenses_sms_event_id_key" ON "expenses"("sms_event_id");

-- AddForeignKey
ALTER TABLE "device_tokens" ADD CONSTRAINT "device_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "sms_events" ADD CONSTRAINT "sms_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "sms_events" ADD CONSTRAINT "sms_events_device_token_id_fkey" FOREIGN KEY ("device_token_id") REFERENCES "device_tokens"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "incomes" ADD CONSTRAINT "incomes_sms_event_id_fkey" FOREIGN KEY ("sms_event_id") REFERENCES "sms_events"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_sms_event_id_fkey" FOREIGN KEY ("sms_event_id") REFERENCES "sms_events"("id") ON DELETE SET NULL ON UPDATE CASCADE;
