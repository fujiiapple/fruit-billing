CREATE TABLE fruit_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  aliases text[] NOT NULL DEFAULT '{}'
);
CREATE UNIQUE INDEX fruit_categories_name_idx ON fruit_categories (lower(btrim(name)));

ALTER TABLE fruits ADD COLUMN category_id uuid REFERENCES fruit_categories(id);
ALTER TABLE fruits ADD COLUMN catalog_visible boolean NOT NULL DEFAULT true;

-- Preserve every existing fruit and invoice reference.
INSERT INTO fruit_categories (name)
SELECT DISTINCT ON (lower(btrim(name))) btrim(name)
FROM fruits
ORDER BY lower(btrim(name)), created_at, id
ON CONFLICT DO NOTHING;
UPDATE fruits f SET category_id = c.id
FROM fruit_categories c WHERE lower(btrim(f.name)) = lower(btrim(c.name));
ALTER TABLE fruits ALTER COLUMN category_id SET NOT NULL;

-- Older duplicate rows remain available to historical invoices.
WITH ranked AS (
  SELECT id, row_number() OVER (
    PARTITION BY category_id, lower(btrim(name)) ORDER BY created_at, id
  ) AS n FROM fruits
)
UPDATE fruits f SET catalog_visible = false FROM ranked r WHERE f.id = r.id AND r.n > 1;
CREATE UNIQUE INDEX fruits_visible_name_idx
  ON fruits (category_id, lower(btrim(name))) WHERE catalog_visible;

CREATE TEMP TABLE generic_fruit_seed (
  name text PRIMARY KEY, unit text NOT NULL, aliases text[] NOT NULL
);

INSERT INTO generic_fruit_seed (name,unit,aliases) VALUES
  ('Apple','kg',ARRAY['Seb']::text[]),
  ('Banana','dozen',ARRAY['Kela']::text[]),
  ('Orange','kg',ARRAY['Santra']::text[]),
  ('Watermelon','kg',ARRAY['Tarbooz']::text[]),
  ('Cherry','kg',ARRAY[]::text[]),
  ('Mango','kg',ARRAY['Aam']::text[]),
  ('Kiwi','piece',ARRAY[]::text[]),
  ('Grapes','kg',ARRAY['Angoor']::text[]),
  ('Pineapple','piece',ARRAY['Ananas']::text[]),
  ('Guava','kg',ARRAY['Amrood']::text[]),
  ('Papaya','piece',ARRAY['Papita']::text[]),
  ('Pomegranate','kg',ARRAY['Anar']::text[]),
  ('Pear','kg',ARRAY['Nashpati']::text[]),
  ('Peach','kg',ARRAY[]::text[]),
  ('Plum','kg',ARRAY['Aloo bukhara']::text[]),
  ('Apricot','kg',ARRAY['Khubani']::text[]),
  ('Strawberry','kg',ARRAY[]::text[]),
  ('Blueberry','kg',ARRAY[]::text[]),
  ('Raspberry','kg',ARRAY[]::text[]),
  ('Blackberry','kg',ARRAY[]::text[]),
  ('Cranberry','kg',ARRAY[]::text[]),
  ('Gooseberry','kg',ARRAY[]::text[]),
  ('Blackcurrant','kg',ARRAY[]::text[]),
  ('Redcurrant','kg',ARRAY[]::text[]),
  ('Mulberry','kg',ARRAY['Shahtoot']::text[]),
  ('Fig','kg',ARRAY['Anjeer']::text[]),
  ('Date','kg',ARRAY['Khajoor']::text[]),
  ('Persimmon','kg',ARRAY[]::text[]),
  ('Quince','kg',ARRAY[]::text[]),
  ('Loquat','kg',ARRAY[]::text[]),
  ('Medlar','kg',ARRAY[]::text[]),
  ('Lemon','kg',ARRAY['Nimbu']::text[]),
  ('Lime','kg',ARRAY[]::text[]),
  ('Sweet lime','kg',ARRAY['Mosambi','Mausambi']::text[]),
  ('Mandarin','kg',ARRAY[]::text[]),
  ('Grapefruit','kg',ARRAY[]::text[]),
  ('Pomelo','kg',ARRAY[]::text[]),
  ('Kumquat','kg',ARRAY[]::text[]),
  ('Citron','kg',ARRAY[]::text[]),
  ('Yuzu','kg',ARRAY[]::text[]),
  ('Calamansi','kg',ARRAY[]::text[]),
  ('Bergamot','kg',ARRAY[]::text[]),
  ('Finger lime','kg',ARRAY[]::text[]),
  ('Muskmelon','piece',ARRAY['Kharbuja','Cantaloupe']::text[]),
  ('Avocado','piece',ARRAY[]::text[]),
  ('Coconut','piece',ARRAY['Nariyal']::text[]),
  ('Jackfruit','piece',ARRAY['Kathal']::text[]),
  ('Breadfruit','piece',ARRAY[]::text[]),
  ('Custard apple','kg',ARRAY['Sitaphal','Sharifa']::text[]),
  ('Sapodilla','kg',ARRAY['Chikoo','Sapota']::text[]),
  ('Bael','piece',ARRAY['Bel']::text[]),
  ('Wood apple','piece',ARRAY['Kaitha']::text[]),
  ('Amla','kg',ARRAY['Indian gooseberry']::text[]),
  ('Jamun','kg',ARRAY['Java plum','Indian blackberry']::text[]),
  ('Ber','kg',ARRAY['Indian jujube']::text[]),
  ('Karonda','kg',ARRAY['Karonda berry']::text[]),
  ('Phalsa','kg',ARRAY['Falsa']::text[]),
  ('Tamarind','kg',ARRAY['Imli']::text[]),
  ('Kokum','kg',ARRAY[]::text[]),
  ('Lasora','kg',ARRAY['Gunda']::text[]),
  ('Khirni','kg',ARRAY[]::text[]),
  ('Litchi','kg',ARRAY['Lychee']::text[]),
  ('Longan','kg',ARRAY[]::text[]),
  ('Rambutan','kg',ARRAY[]::text[]),
  ('Mangosteen','kg',ARRAY[]::text[]),
  ('Durian','piece',ARRAY[]::text[]),
  ('Dragon fruit','piece',ARRAY['Pitaya']::text[]),
  ('Passion fruit','piece',ARRAY[]::text[]),
  ('Star fruit','kg',ARRAY['Carambola']::text[]),
  ('Salak','kg',ARRAY['Snake fruit']::text[]),
  ('Langsat','kg',ARRAY[]::text[]),
  ('Santol','kg',ARRAY[]::text[]),
  ('Pulasan','kg',ARRAY[]::text[]),
  ('Abiu','kg',ARRAY[]::text[]),
  ('Canistel','kg',ARRAY[]::text[]),
  ('Mamey sapote','kg',ARRAY[]::text[]),
  ('Black sapote','kg',ARRAY[]::text[]),
  ('Soursop','piece',ARRAY[]::text[]),
  ('Cherimoya','kg',ARRAY[]::text[]),
  ('Feijoa','kg',ARRAY['Pineapple guava']::text[]),
  ('Plantain','dozen',ARRAY[]::text[]),
  ('Cape gooseberry','kg',ARRAY[]::text[]),
  ('Ground cherry','kg',ARRAY[]::text[]),
  ('Acai berry','kg',ARRAY[]::text[]),
  ('Aronia berry','kg',ARRAY['Chokeberry']::text[]),
  ('Elderberry','kg',ARRAY[]::text[]),
  ('Huckleberry','kg',ARRAY[]::text[]),
  ('Cloudberry','kg',ARRAY[]::text[]),
  ('Lingonberry','kg',ARRAY[]::text[]),
  ('Salmonberry','kg',ARRAY[]::text[]),
  ('Serviceberry','kg',ARRAY['Saskatoon berry']::text[]),
  ('Boysenberry','kg',ARRAY[]::text[]),
  ('Goji berry','kg',ARRAY[]::text[]),
  ('Sea buckthorn','kg',ARRAY[]::text[]),
  ('Barberry','kg',ARRAY[]::text[]),
  ('Olive','kg',ARRAY[]::text[]),
  ('North American pawpaw','kg',ARRAY['Asimina']::text[]),
  ('Tropical almond fruit','kg',ARRAY[]::text[]),
  ('Jabuticaba','kg',ARRAY[]::text[]),
  ('Surinam cherry','kg',ARRAY['Pitanga']::text[]),
  ('Grumichama','kg',ARRAY[]::text[]),
  ('Cocona','kg',ARRAY[]::text[]),
  ('Lucuma','kg',ARRAY[]::text[]),
  ('Cupuaçu','piece',ARRAY[]::text[]),
  ('Ackee','kg',ARRAY[]::text[]),
  ('Tamarillo','kg',ARRAY['Tree tomato']::text[]),
  ('Horned melon','piece',ARRAY['Kiwano']::text[]),
  ('Prickly pear','kg',ARRAY[]::text[]),
  ('Miracle fruit','kg',ARRAY[]::text[]),
  ('Governor''s plum','kg',ARRAY[]::text[]),
  ('Ambarella','kg',ARRAY['June plum']::text[]),
  ('African star apple','kg',ARRAY[]::text[]),
  ('White star apple','kg',ARRAY[]::text[]),
  ('Velvet tamarind','kg',ARRAY[]::text[]),
  ('Bignay','kg',ARRAY[]::text[]),
  ('Whamp','kg',ARRAY['Wampee']::text[]),
  ('Nance','kg',ARRAY[]::text[]),
  ('Acerola','kg',ARRAY['Barbados cherry']::text[]),
  ('Hog plum','kg',ARRAY[]::text[]),
  ('Marang','piece',ARRAY[]::text[]),
  ('Peach palm fruit','kg',ARRAY[]::text[]),
  ('Velvet apple','kg',ARRAY[]::text[]),
  ('Lakoocha','kg',ARRAY['Monkey jack']::text[]);

INSERT INTO fruit_categories (name, aliases)
SELECT name, aliases FROM generic_fruit_seed
ON CONFLICT DO NOTHING;
UPDATE fruit_categories c SET aliases = s.aliases
FROM generic_fruit_seed s
WHERE lower(btrim(c.name)) = lower(s.name) AND cardinality(c.aliases) = 0;

-- Place recognizable existing varieties and alternate names in their generic category.
WITH candidates AS (
  SELECT f.id, c.id AS category_id,
    row_number() OVER (PARTITION BY f.id ORDER BY
      CASE WHEN EXISTS (SELECT 1 FROM unnest(s.aliases) a WHERE lower(a)=lower(btrim(f.name))) THEN 0 ELSE 1 END,
      length(s.name) DESC) AS rank
  FROM fruits f
  JOIN generic_fruit_seed s ON
    EXISTS (SELECT 1 FROM unnest(s.aliases) a WHERE lower(a)=lower(btrim(f.name)))
    OR right(lower(btrim(f.name)),length(s.name)+1) = ' ' || lower(s.name)
  JOIN fruit_categories c ON lower(btrim(c.name))=lower(s.name)
  WHERE NOT EXISTS (SELECT 1 FROM generic_fruit_seed exact WHERE lower(exact.name)=lower(btrim(f.name)))
)
UPDATE fruits f SET category_id = m.category_id
FROM candidates m WHERE f.id=m.id AND m.rank=1;


-- Alternate names for the same generic fruit share one catalog button.
WITH generic_items AS (
  SELECT f.id, row_number() OVER (
    PARTITION BY f.category_id
    ORDER BY (lower(btrim(f.name))=lower(btrim(c.name))) DESC, f.created_at, f.id
  ) AS n
  FROM fruits f JOIN fruit_categories c ON c.id=f.category_id
  WHERE f.catalog_visible AND (
    lower(btrim(f.name))=lower(btrim(c.name))
    OR EXISTS (SELECT 1 FROM unnest(c.aliases) a WHERE lower(btrim(a))=lower(btrim(f.name)))
  )
)
UPDATE fruits f SET catalog_visible=false
FROM generic_items g WHERE f.id=g.id AND g.n>1;

INSERT INTO fruits (name, unit, category_id)
SELECT s.name, s.unit, c.id FROM generic_fruit_seed s
JOIN fruit_categories c ON lower(btrim(c.name)) = lower(s.name)
WHERE NOT EXISTS (
  SELECT 1 FROM fruits f WHERE f.category_id = c.id
    AND (lower(btrim(f.name)) = lower(s.name)
      OR EXISTS (SELECT 1 FROM unnest(s.aliases) a WHERE lower(a)=lower(btrim(f.name))))
    AND f.catalog_visible
);
DELETE FROM fruit_categories c WHERE NOT EXISTS (SELECT 1 FROM fruits f WHERE f.category_id=c.id);
DROP TABLE generic_fruit_seed;
