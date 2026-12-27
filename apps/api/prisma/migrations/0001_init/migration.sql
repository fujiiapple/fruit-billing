-- Consolidated Prisma initial migration matching the final PostgreSQL schema.
-- Includes CHECK constraints and expression/partial unique indexes not expressible in PSL.

CREATE TABLE "shop" (
  "id" INTEGER NOT NULL,
  "name" TEXT NOT NULL,
  "vendor" TEXT NOT NULL DEFAULT '',
  "address" TEXT NOT NULL DEFAULT '',
  "phone" TEXT NOT NULL DEFAULT '',
  "signature" TEXT NOT NULL DEFAULT '',

  CONSTRAINT "shop_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "shop_id_check" CHECK ("id" = 1)
);

CREATE TABLE "fruit_varieties" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "name" TEXT NOT NULL,
  "aliases" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "is_common" BOOLEAN NOT NULL DEFAULT true,

  CONSTRAINT "fruit_varieties_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "fruit_varieties_name_idx" ON "fruit_varieties" (lower(btrim("name")));

CREATE TABLE "fruits" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "name" TEXT NOT NULL,
  "unit" TEXT NOT NULL,
  "photo" TEXT NOT NULL DEFAULT '',
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "variety_id" UUID NOT NULL,
  "catalog_visible" BOOLEAN NOT NULL DEFAULT true,

  CONSTRAINT "fruits_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "fruits_unit_check" CHECK ("unit" IN ('kg', 'dozen', 'piece', 'box')),
  CONSTRAINT "fruits_variety_id_fkey" FOREIGN KEY ("variety_id") REFERENCES "fruit_varieties"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "fruits_visible_name_idx"
  ON "fruits" ("variety_id", lower(btrim("name")))
  WHERE "catalog_visible";

CREATE TABLE "bills" (
  "id" TEXT NOT NULL,
  "customer" TEXT NOT NULL,
  "total_paise" BIGINT NOT NULL,
  "shop_snapshot" JSONB NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "business_date" DATE NOT NULL,
  "request_id" UUID,
  "archived_at" TIMESTAMPTZ(6),

  CONSTRAINT "bills_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "bills_total_paise_check" CHECK ("total_paise" >= 0)
);

CREATE UNIQUE INDEX "bills_request_id_key" ON "bills"("request_id");
CREATE INDEX "bills_date_idx" ON "bills"("business_date" DESC, "created_at" DESC);
CREATE INDEX "bills_archive_date_idx" ON "bills"("archived_at", "business_date" DESC, "created_at" DESC);

CREATE TABLE "bill_items" (
  "id" BIGSERIAL NOT NULL,
  "bill_id" TEXT NOT NULL,
  "position" INTEGER NOT NULL,
  "fruit_id" UUID NOT NULL,
  "fruit_name" TEXT NOT NULL,
  "quantity" DECIMAL(12, 3) NOT NULL,
  "unit" TEXT NOT NULL,
  "rate_paise" BIGINT NOT NULL,
  "amount_paise" BIGINT NOT NULL,
  "variety_name" TEXT,

  CONSTRAINT "bill_items_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "bill_items_quantity_check" CHECK ("quantity" > 0),
  CONSTRAINT "bill_items_unit_check" CHECK ("unit" IN ('kg', 'dozen', 'piece', 'box')),
  CONSTRAINT "bill_items_rate_paise_check" CHECK ("rate_paise" > 0),
  CONSTRAINT "bill_items_amount_paise_check" CHECK ("amount_paise" >= 0),
  CONSTRAINT "bill_items_bill_id_fkey" FOREIGN KEY ("bill_id") REFERENCES "bills"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "bill_items_fruit_id_fkey" FOREIGN KEY ("fruit_id") REFERENCES "fruits"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "bill_items_bill_id_position_key" ON "bill_items"("bill_id", "position");
CREATE INDEX "bill_items_bill_idx" ON "bill_items"("bill_id");

CREATE TABLE "bill_year_counters" (
  "year" INTEGER NOT NULL,
  "last_number" INTEGER NOT NULL,

  CONSTRAINT "bill_year_counters_pkey" PRIMARY KEY ("year"),
  CONSTRAINT "bill_year_counters_year_check" CHECK ("year" BETWEEN 1 AND 9999),
  CONSTRAINT "bill_year_counters_last_number_check" CHECK ("last_number" BETWEEN 1 AND 999999)
);
