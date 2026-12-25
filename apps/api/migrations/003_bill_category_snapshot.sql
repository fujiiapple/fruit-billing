-- Keep the category used at issue time, even if the catalog is edited later.
-- Older invoices retain their original fruit names.
ALTER TABLE bill_items ADD COLUMN category_name text;
