-- Cherry is part of the original shop catalog.
UPDATE fruit_categories SET is_common=true WHERE lower(btrim(name))='cherry';
