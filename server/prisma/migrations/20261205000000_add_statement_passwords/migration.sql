-- AlterTable
ALTER TABLE "accounts" ADD COLUMN     "statement_password_encrypted" TEXT;

-- AlterTable
ALTER TABLE "statements" ADD COLUMN     "account_id" TEXT;

-- CreateIndex
CREATE INDEX "statements_account_id_idx" ON "statements"("account_id");

-- AddForeignKey
ALTER TABLE "statements" ADD CONSTRAINT "statements_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

