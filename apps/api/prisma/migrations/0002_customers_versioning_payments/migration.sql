-- Customer master, bill versioning, unpaid carry-forward, and payment tracking.

CREATE TABLE "customers" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "name" TEXT NOT NULL,
  "address" TEXT NOT NULL DEFAULT '',
  "phone" TEXT NOT NULL DEFAULT '',
  "primary_bill_id" TEXT,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "customers_primary_bill_id_key" ON "customers"("primary_bill_id");
CREATE INDEX "customers_active_name_idx" ON "customers"("active", "name");

ALTER TABLE "bills"
  ADD COLUMN "customer_id" UUID,
  ADD COLUMN "customer_snapshot" JSONB,
  ADD COLUMN "base_bill_id" TEXT,
  ADD COLUMN "previous_bill_id" TEXT,
  ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "is_latest" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "items_total_paise" BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN "previous_balance_paise" BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN "paid_paise" BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN "carried_unpaid" JSONB;

-- Existing bills had no carry-forward balance; their full total represents items sold.
UPDATE "bills" SET "items_total_paise" = "total_paise";

ALTER TABLE "bills"
  ADD CONSTRAINT "bills_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "bills_version_check" CHECK ("version" >= 1),
  ADD CONSTRAINT "bills_items_total_paise_check" CHECK ("items_total_paise" >= 0),
  ADD CONSTRAINT "bills_previous_balance_paise_check" CHECK ("previous_balance_paise" >= 0),
  ADD CONSTRAINT "bills_paid_paise_check" CHECK ("paid_paise" >= 0 AND "paid_paise" <= "total_paise");

CREATE UNIQUE INDEX "bills_base_version_key" ON "bills"("base_bill_id", "version");
CREATE INDEX "bills_customer_version_idx" ON "bills"("customer_id", "version" DESC);
-- Guarantee at most one effective (latest) version per bill chain.
CREATE UNIQUE INDEX "bills_base_latest_idx" ON "bills"("base_bill_id") WHERE "base_bill_id" IS NOT NULL AND "is_latest";

CREATE TABLE "payments" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "bill_id" TEXT NOT NULL,
  "amount_paise" BIGINT NOT NULL,
  "method" TEXT NOT NULL DEFAULT 'cash',
  "note" TEXT NOT NULL DEFAULT '',
  "paid_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "request_id" UUID,

  CONSTRAINT "payments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "payments_amount_paise_check" CHECK ("amount_paise" > 0),
  CONSTRAINT "payments_method_check" CHECK ("method" IN ('cash', 'upi', 'card', 'bank', 'other')),
  CONSTRAINT "payments_bill_id_fkey" FOREIGN KEY ("bill_id") REFERENCES "bills"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "payments_request_id_key" ON "payments"("request_id");
CREATE INDEX "payments_bill_idx" ON "payments"("bill_id", "paid_at" DESC);
