import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import { onBranch } from "./target.ts";
import { questions, schemaSql, compare } from "../src/sales.ts";

const org = "demo";
const scratch = randomUUID();
await onBranch(process.argv[2] === "step-05" ? "step-05" : "dev", async db => {
  await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
  try {
    const history = await db.query("SELECT filename FROM schema_migrations ORDER BY filename");
    assert.deepEqual(history.rows.map(row => row.filename), [
      "001_flat.sql","002_atomic.sql","003_whole_key.sql","004_normalized.sql",
    ]);
    console.log("All four migrations recorded.");
    const schema = await db.query(schemaSql);
    const expected = { categories: 2, customers: 5, order_items: 552, orders: 365, products: 6 };
    assert.deepEqual(schema.rows.map(t => t.table_name),Object.keys(expected));
    for (const [name,count] of Object.entries(expected)) {
      const result = await db.query("SELECT count(*)::int AS n FROM " + name + " WHERE org_id=$1",[org]);
      assert.equal(result.rows[0].n,count);
      console.log(name,count);
    }
    // Recompute independent reference totals from the raw spreadsheet.
    const raw = await db.query(`SELECT order_id, customer_name, city, category_name, product_names,
      to_char(sold_on,'YYYY-MM') AS month, quantity, unit_price FROM staging.flat_sales
      WHERE org_id=$1 ORDER BY sold_on,order_id,line`,[org]);
    assert.equal(raw.rowCount,547);
    const cities = new Map<string,string>();
    const orders = new Map<number,number>();
    const reports: Record<string, Map<string,number>> = {};
    function add(report:string,key:string,value:number) {
      const sums = reports[report] ??= new Map();
      sums.set(key, (sums.get(key) ?? 0) + value);
    }
    for (const row of raw.rows) cities.set(row.customer_name,row.city);
    for (const row of raw.rows) {
      const items = row.product_names.split("|");
      const units = items.length * row.quantity;
      const revenue = units * Number(row.unit_price);
      if (!orders.has(row.order_id)) add("repeat_customers",row.customer_name,1);
      orders.set(row.order_id,(orders.get(row.order_id) ?? 0) + revenue);
      for (const item of items) add("top_products",item,row.quantity);
      add("monthly_revenue",row.month,revenue);
      add("city_revenue",cities.get(row.customer_name)!,revenue);
      add("category_revenue",row.category_name,revenue);
      add("best_customers",row.customer_name,revenue);
      add("quarterly_units",row.month.slice(0,5)+Math.ceil(Number(row.month.slice(5))/3),units);
    }
    const total = [...orders.values()].reduce((a,b)=>a+b,0);
    assert.equal(total,440550);
    const largest = [...orders].sort(([a,x],[b,y])=>y-x || a-b).slice(0,10);
    const fields: Record<string,[string,string]> = {
      monthly_revenue:["month","revenue"],top_products:["name","units"],
      best_customers:["name","revenue"],city_revenue:["city","revenue"],
      category_revenue:["name","revenue"],repeat_customers:["name","orders"],
      quarterly_units:["quarter","units"],
    };
    const design = await compare(db,org);
    assert.equal(design.conflicts.length,1);
    assert.notDeepEqual(design.flat,design.normalized);
    for (const rows of [design.flat,design.normalized]) {
      assert.equal(rows.reduce((n,r)=>n+Number(r.revenue),0),total);
    }
    assert.deepEqual(await compare(db,scratch),{flat:[],normalized:[],conflicts:[]});
    console.log("Both designs reconcile to",total);
    for (const [name,sql] of Object.entries(questions)) {
      const { rows } = await db.query(sql,[org]);
      if (name === "order_count") assert.equal(Number(rows[0].orders),orders.size);
      else if (name === "average_order_value") assert.equal(Number(rows[0].average),Number((total/orders.size).toFixed(2)));
      else if (name === "largest_orders") assert.deepEqual(rows.map(r=>[r.order_id,Number(r.total)]),largest);
      else {
        const [key,value] = fields[name];
        assert.deepEqual(new Map(rows.map(r=>[r[key],Number(r[value])])),reports[name]);
      }
      const empty: import('pg').QueryResult = await db.query(sql,[scratch]);
      if (name === "order_count") assert.equal(empty.rows[0].orders,"0");
      else if (name === "average_order_value") assert.equal(empty.rows[0].average,null);
      else assert.equal(empty.rowCount,0);
      console.log(name,"passed for demo and empty tenant");
    }
    async function rejects(sql: string, code:string) {
      await db.query("SAVEPOINT constraint_probe");
      await assert.rejects(db.query(sql,[scratch]),{code});
      await db.query("ROLLBACK TO constraint_probe");
    }
    await rejects("INSERT INTO orders VALUES ($1,1,current_date,1)","23503");
    await rejects("INSERT INTO products VALUES ($1,1,'Test',1,1)","23503");
    await rejects("INSERT INTO order_items VALUES ($1,1,1,1,10)","23503");
    await rejects("INSERT INTO order_items VALUES ($1,1,1,0,10)","23514");
    await rejects("INSERT INTO customers VALUES ($1,1,'Test','test@example.test',NULL)","23502");
    await db.query("INSERT INTO customers VALUES ($1,1,'Test','test@example.test','Lahore')",[scratch]);
    await rejects("INSERT INTO customers VALUES ($1,1,'Test','other@example.test','Lahore')","23505");
    await rejects("INSERT INTO customers VALUES ($1,2,'Test','test@example.test','Lahore')","23505");
    await db.query("INSERT INTO orders VALUES ($1,1,current_date,1)",[scratch]);
    await rejects("INSERT INTO order_items VALUES ($1,1,1,1,10)","23503");
    assert.equal((await db.query(questions.order_count,[scratch])).rows[0].orders,"1");
    assert.equal((await db.query(questions.order_count,[org])).rows[0].orders,"365");
    console.log("Overlapping IDs, foreign keys, primary key, unique, check and not-null passed.");
  } finally { await db.query("ROLLBACK"); }
  assert.equal((await db.query(questions.order_count,[scratch])).rows[0].orders,"0");
  console.log("Scratch transaction rolled back and verified.");
});
