ALTER TABLE bills ADD COLUMN archived_at timestamptz;
CREATE INDEX bills_archive_date_idx ON bills (archived_at, business_date DESC, created_at DESC);
