-- AlterTable
ALTER TABLE "sms_events" ADD COLUMN     "statement_id" TEXT;

-- CreateTable
CREATE TABLE "statements" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "external_prefix" TEXT NOT NULL,
    "file_name" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "bank" TEXT,
    "account_last4" TEXT,
    "statement_type" TEXT NOT NULL,
    "period_start" TIMESTAMP(3),
    "period_end" TIMESTAMP(3),
    "row_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "statements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "statements_user_id_created_at_idx" ON "statements"("user_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "statements_user_id_external_prefix_key" ON "statements"("user_id", "external_prefix");

-- CreateIndex
CREATE INDEX "sms_events_statement_id_idx" ON "sms_events"("statement_id");

-- AddForeignKey
ALTER TABLE "sms_events" ADD CONSTRAINT "sms_events_statement_id_fkey" FOREIGN KEY ("statement_id") REFERENCES "statements"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "statements" ADD CONSTRAINT "statements_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

