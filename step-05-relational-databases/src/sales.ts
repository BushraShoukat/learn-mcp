import type { Client } from "pg";

const lines = " FROM order_items i JOIN orders o USING(org_id,order_id) ";
const buyers = lines+"JOIN customers c USING(org_id,customer_id) ";
const goods = lines+"JOIN products p USING(org_id,product_id) ";
const sum = "sum(i.quantity*i.unit_price)";
export const questions = {
  monthly_revenue: "SELECT to_char(sold_on,'YYYY-MM') AS month,"+sum+" AS revenue"+lines+"WHERE i.org_id=$1 GROUP BY 1 ORDER BY 1",
  top_products: "SELECT p.name,sum(quantity) AS units"+goods+"WHERE i.org_id=$1 GROUP BY p.product_id,p.name ORDER BY units DESC,p.product_id LIMIT 10",
  best_customers: "SELECT c.name,"+sum+" AS revenue"+buyers+"WHERE i.org_id=$1 GROUP BY c.customer_id,c.name ORDER BY revenue DESC,c.customer_id LIMIT 10",
  city_revenue: "SELECT city,"+sum+" AS revenue"+buyers+"WHERE i.org_id=$1 GROUP BY city ORDER BY city",
  category_revenue: "SELECT k.name,"+sum+" AS revenue"+goods+"JOIN categories k USING(org_id,category_id) WHERE i.org_id=$1 GROUP BY k.name ORDER BY k.name",
  order_count: "SELECT count(*) AS orders FROM orders WHERE org_id=$1",
  average_order_value: "SELECT round(avg(total),2) AS average FROM (SELECT order_id,sum(quantity*unit_price) total FROM order_items WHERE org_id=$1 GROUP BY order_id) t",
  repeat_customers: "SELECT c.name,count(*) AS orders FROM orders JOIN customers c USING(org_id,customer_id) WHERE org_id=$1 GROUP BY customer_id,c.name HAVING count(*)>1 ORDER BY orders DESC,customer_id LIMIT 50",
  quarterly_units: "SELECT to_char(sold_on,'YYYY-Q') AS quarter,sum(quantity) AS units"+lines+"WHERE i.org_id=$1 GROUP BY 1 ORDER BY 1",
  largest_orders: "SELECT order_id,sum(quantity*unit_price) AS total FROM order_items WHERE org_id=$1 GROUP BY order_id ORDER BY total DESC,order_id LIMIT 10",
} as const;

export const schemaSql = `SELECT c.relname AS table_name,
  ARRAY(SELECT a.attname::text || ' ' || format_type(a.atttypid,a.atttypmod)
    FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped ORDER BY a.attnum) AS columns,
  ARRAY(SELECT pg_get_constraintdef(k.oid) FROM pg_constraint k
    WHERE k.conrelid=c.oid AND k.contype IN ('p','f','u') ORDER BY k.conname) AS keys
  FROM pg_class c WHERE c.relnamespace='public'::regnamespace AND c.relkind='r'
    AND c.relname IN ('customers','categories','products','orders','order_items') ORDER BY 1`;

export async function compare(client: Client, org: string) {
  const flat = await client.query(`SELECT city,sum(quantity*unit_price*cardinality(string_to_array(product_names,'|'))) AS revenue
    FROM staging.flat_sales WHERE org_id=$1 GROUP BY city ORDER BY city`,[org]);
  const normalized = await client.query(questions.city_revenue,[org]);
  const issues = await client.query(`SELECT customer_name, array_agg(DISTINCT city ORDER BY city) AS cities
    FROM staging.flat_sales WHERE org_id=$1 GROUP BY customer_id,customer_name HAVING count(DISTINCT city)>1 ORDER BY customer_id LIMIT 50`,[org]);
  return {flat:flat.rows,normalized:normalized.rows,conflicts:issues.rows};
}
