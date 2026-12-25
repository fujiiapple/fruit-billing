CREATE SEQUENCE bill_number_seq START 1;
CREATE TABLE shop (
  id integer PRIMARY KEY CHECK (id = 1),
  name text NOT NULL,
  vendor text NOT NULL DEFAULT '',
  address text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  signature text NOT NULL DEFAULT ''
);
INSERT INTO shop (id, name, vendor) VALUES (1, 'Gupta Fruit Center', 'RS Fruits');
CREATE TABLE fruits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  unit text NOT NULL CHECK (unit IN ('kg','dozen','piece','box')),
  photo text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE bills (
  id text PRIMARY KEY,
  customer text NOT NULL,
  total_paise bigint NOT NULL CHECK (total_paise >= 0),
  shop_snapshot jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  business_date date NOT NULL,
  request_id uuid UNIQUE
);
CREATE TABLE bill_items (
  id bigserial PRIMARY KEY,
  bill_id text NOT NULL REFERENCES bills(id),
  position integer NOT NULL,
  fruit_id uuid NOT NULL REFERENCES fruits(id),
  fruit_name text NOT NULL,
  quantity numeric(12,3) NOT NULL CHECK (quantity > 0),
  unit text NOT NULL CHECK (unit IN ('kg','dozen','piece','box')),
  rate_paise bigint NOT NULL CHECK (rate_paise > 0),
  amount_paise bigint NOT NULL CHECK (amount_paise >= 0),
  UNIQUE (bill_id, position)
);
CREATE INDEX bills_date_idx ON bills (business_date DESC, created_at DESC);
CREATE INDEX bill_items_bill_idx ON bill_items (bill_id);
INSERT INTO fruits (name, unit) VALUES
 ('Apple','kg'),('Banana','dozen'),('Orange','kg'),('Watermelon','kg'),
 ('Cherry','kg'),('Mango','kg'),('Kiwi','piece'),('Grapes','kg'),('Pineapple','piece');
