CREATE SCHEMA staging;
CREATE TABLE staging.flat_sales (
  org_id text NOT NULL, order_id int NOT NULL, line int NOT NULL,
  sold_on date NOT NULL, customer_id int NOT NULL, customer_name text NOT NULL,
  email text NOT NULL, city text NOT NULL, product_names text NOT NULL,
  category_name text NOT NULL, unit_price numeric(12,2) NOT NULL CHECK(unit_price>0),
  quantity int NOT NULL CHECK(quantity>0), PRIMARY KEY(org_id,order_id,line)
);
-- A pipe means two equally priced items, each with the stated quantity.
INSERT INTO staging.flat_sales
SELECT 'demo', d+1, l, date '2025-01-01'+d, c,
  (ARRAY['Atlas Mart','Cedar Supply','Kite Stores','Sunrise Depot','Lake Retail'])[c],
  'buyer'||c||'@example.test',
  CASE WHEN c=1 AND d<75 THEN 'Lahore' ELSE
    (ARRAY['Karachi','Multan','Lahore','Islamabad','Karachi'])[c] END,
  CASE WHEN d%90=0 AND l=1 THEN 'Blue pen|Black pen' ELSE
    (ARRAY['Blue pen','Black pen','Notebook','Pencil','Packing tape','Small carton'])[p] END,
  CASE WHEN p<=4 THEN 'Stationery' ELSE 'Packaging' END,
  (ARRAY[35,35,220,25,170,100])[p], 1+(d*3+l)%12
FROM generate_series(0,364) d
CROSS JOIN LATERAL generate_series(1,1+d%2) l
CROSS JOIN LATERAL (SELECT 1+d%5 AS c, 1+(d+l-1)%6 AS p) choices;
