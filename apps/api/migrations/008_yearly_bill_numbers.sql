CREATE TABLE bill_year_counters (
  year integer PRIMARY KEY CHECK (year BETWEEN 1 AND 9999),
  last_number integer NOT NULL CHECK (last_number BETWEEN 1 AND 999999)
);

-- Preserve any existing bills already using the year-based format.
INSERT INTO bill_year_counters (year, last_number)
SELECT EXTRACT(YEAR FROM business_date)::integer, MAX(substring(id FROM 5)::integer)
FROM bills
WHERE id ~ '^RS[0-9]{8}$'
  AND substring(id FROM 3 FOR 2)=to_char(business_date,'YY')
  AND substring(id FROM 5)<>'000000'
GROUP BY EXTRACT(YEAR FROM business_date)::integer;
