-- AlterTable
ALTER TABLE "sms_events" ADD COLUMN     "category_source" TEXT,
ADD COLUMN     "merchant_key" TEXT;

-- CreateTable
CREATE TABLE "merchant_category_rules" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "merchant_key" TEXT NOT NULL,
    "category_id" TEXT NOT NULL,
    "hits" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "merchant_category_rules_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "merchant_category_rules_user_id_merchant_key_key" ON "merchant_category_rules"("user_id", "merchant_key");

-- CreateIndex
CREATE INDEX "sms_events_user_id_merchant_key_idx" ON "sms_events"("user_id", "merchant_key");

-- AddForeignKey
ALTER TABLE "merchant_category_rules" ADD CONSTRAINT "merchant_category_rules_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "merchant_category_rules" ADD CONSTRAINT "merchant_category_rules_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

