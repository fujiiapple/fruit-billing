-- Use the generic fruit's unit for every variety in its group.
WITH defaults AS (
  SELECT DISTINCT ON (f.category_id) f.category_id, f.unit
  FROM fruits f JOIN fruit_categories c ON c.id=f.category_id
  WHERE f.catalog_visible
  ORDER BY f.category_id,
    CASE WHEN lower(btrim(f.name))=lower(btrim(c.name)) THEN 0
      WHEN EXISTS (SELECT 1 FROM unnest(c.aliases) a WHERE lower(btrim(a))=lower(btrim(f.name))) THEN 1 ELSE 2 END,
    f.created_at, f.id
)
UPDATE fruits f SET unit=d.unit FROM defaults d
WHERE f.category_id=d.category_id AND f.unit<>d.unit;
