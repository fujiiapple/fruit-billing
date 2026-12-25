-- Rename the catalog and invoice snapshot fields without changing their data.
ALTER TABLE fruit_categories RENAME TO fruit_varieties;
ALTER TABLE fruits RENAME COLUMN category_id TO variety_id;
ALTER TABLE bill_items RENAME COLUMN category_name TO variety_name;
ALTER INDEX fruit_categories_name_idx RENAME TO fruit_varieties_name_idx;
ALTER TABLE fruit_varieties RENAME CONSTRAINT fruit_categories_pkey TO fruit_varieties_pkey;
ALTER TABLE fruits RENAME CONSTRAINT fruits_category_id_fkey TO fruits_variety_id_fkey;
