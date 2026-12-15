CREATE TABLE staging.atomic_sales AS
SELECT org_id,order_id,sold_on,customer_id,customer_name,email,city,
  dense_rank() OVER (PARTITION BY org_id ORDER BY product_name)::int AS product_id,
  product_name,category_name,unit_price,quantity
FROM staging.flat_sales
CROSS JOIN LATERAL unnest(string_to_array(product_names,'|')) AS product_name;
ALTER TABLE staging.atomic_sales ADD PRIMARY KEY(org_id,order_id,product_id);
