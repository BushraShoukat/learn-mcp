CREATE TABLE staging.order_headers AS
SELECT DISTINCT org_id,order_id,sold_on,customer_id,customer_name,email,city
FROM staging.atomic_sales;
ALTER TABLE staging.order_headers ADD PRIMARY KEY(org_id,order_id);
CREATE TABLE staging.catalog AS
SELECT DISTINCT ON(org_id,product_id) org_id,product_id,product_name,
  dense_rank() OVER (PARTITION BY org_id ORDER BY category_name)::int AS category_id,
  category_name,unit_price AS price
FROM staging.atomic_sales ORDER BY org_id,product_id,sold_on DESC,order_id DESC;
ALTER TABLE staging.catalog ADD PRIMARY KEY(org_id,product_id);
CREATE TABLE staging.lines AS
SELECT org_id,order_id,product_id,quantity,unit_price FROM staging.atomic_sales;
ALTER TABLE staging.lines ADD PRIMARY KEY(org_id,order_id,product_id);
