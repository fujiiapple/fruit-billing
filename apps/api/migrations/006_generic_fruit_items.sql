-- Ensure every fruit has a selectable Regular item.
-- Existing varieties and historical invoice references remain unchanged.
INSERT INTO fruits (category_id, name, unit)
SELECT c.id, c.name, COALESCE((
  SELECT f.unit FROM fruits f WHERE f.category_id=c.id AND f.catalog_visible
  ORDER BY f.created_at, f.id LIMIT 1
), 'kg')
FROM fruit_categories c
WHERE NOT EXISTS (
  SELECT 1 FROM fruits f WHERE f.category_id=c.id AND f.catalog_visible
    AND (lower(btrim(f.name))=lower(btrim(c.name))
      OR EXISTS (SELECT 1 FROM unnest(c.aliases) a WHERE lower(btrim(a))=lower(btrim(f.name))))
);
