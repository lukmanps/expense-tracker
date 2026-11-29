-- CreateTable: accounts
CREATE TABLE "accounts" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'cash',
    "initial_balance" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "color" TEXT NOT NULL DEFAULT '#6366f1',
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "user_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable: transfers
CREATE TABLE "transfers" (
    "id" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "notes" TEXT,
    "from_account_id" TEXT NOT NULL,
    "to_account_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "transfers_pkey" PRIMARY KEY ("id")
);

-- AlterTable: add nullable account_id columns first so existing rows are preserved
ALTER TABLE "incomes" ADD COLUMN "account_id" TEXT;
ALTER TABLE "expenses" ADD COLUMN "account_id" TEXT;
ALTER TABLE "transactions" ADD COLUMN "account_id" TEXT;

-- Seed one default account for every existing user
INSERT INTO "accounts" ("id", "name", "type", "initial_balance", "color", "is_default", "user_id", "created_at", "updated_at")
SELECT
    gen_random_uuid()::text,
    'Main Account',
    'cash',
    0,
    '#6366f1',
    true,
    u."id",
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM "users" u
WHERE NOT EXISTS (
    SELECT 1 FROM "accounts" a WHERE a."user_id" = u."id"
);

-- Backfill existing incomes, expenses, and transactions to each user's default account
UPDATE "incomes" i
SET "account_id" = a."id"
FROM "accounts" a
WHERE a."user_id" = i."user_id" AND a."is_default" = true AND i."account_id" IS NULL;

UPDATE "expenses" e
SET "account_id" = a."id"
FROM "accounts" a
WHERE a."user_id" = e."user_id" AND a."is_default" = true AND e."account_id" IS NULL;

UPDATE "transactions" t
SET "account_id" = a."id"
FROM "accounts" a
WHERE a."user_id" = t."user_id" AND a."is_default" = true AND t."account_id" IS NULL;

-- Now enforce NOT NULL on incomes and expenses
ALTER TABLE "incomes" ALTER COLUMN "account_id" SET NOT NULL;
ALTER TABLE "expenses" ALTER COLUMN "account_id" SET NOT NULL;

-- CreateIndex
CREATE INDEX "accounts_user_id_idx" ON "accounts"("user_id");
CREATE INDEX "incomes_user_id_account_id_date_idx" ON "incomes"("user_id", "account_id", "date");
CREATE INDEX "expenses_user_id_account_id_date_idx" ON "expenses"("user_id", "account_id", "date");
CREATE INDEX "transactions_user_id_account_id_status_idx" ON "transactions"("user_id", "account_id", "status");
CREATE INDEX "transfers_user_id_date_idx" ON "transfers"("user_id", "date");
CREATE INDEX "transfers_from_account_id_idx" ON "transfers"("from_account_id");
CREATE INDEX "transfers_to_account_id_idx" ON "transfers"("to_account_id");

-- AddForeignKey
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "incomes" ADD CONSTRAINT "incomes_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_from_account_id_fkey" FOREIGN KEY ("from_account_id") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_to_account_id_fkey" FOREIGN KEY ("to_account_id") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
