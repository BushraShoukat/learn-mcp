import { URL } from "node:url";
import { readdir, readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { Client } from "pg";

export async function migrate(client: Client) {
  const dir = new URL("./migrations/",import.meta.url);
  await client.query("BEGIN");
  try {
    await client.query("SELECT pg_advisory_xact_lock(582305)");
    await client.query("CREATE TABLE IF NOT EXISTS schema_migrations (filename text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz DEFAULT now())");
    for (const file of (await readdir(dir)).filter(f=>/^\d{3}_\w+\.sql$/.test(f)).sort()) {
      const sql = (await readFile(new URL(file,dir),"utf8")).replaceAll("\r\n","\n");
      const hash = createHash("sha256").update(sql).digest("hex");
      const previous = await client.query("SELECT checksum FROM schema_migrations WHERE filename=$1",[file]);
      if (previous.rowCount) {
        if (previous.rows[0].checksum !== hash) throw Error("Changed migration " + file);
        continue;
      }
      await client.query(sql);
      await client.query("INSERT INTO schema_migrations(filename,checksum) VALUES ($1,$2)",[file,hash]);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

export async function seed(client: Client, org: string) {
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(org) || org==="demo") throw Error("Choose a valid empty demo company");
  await client.query("BEGIN");
  try {
    for (const [table, columns] of [
      ["staging.flat_sales","order_id,line,sold_on,customer_id,customer_name,email,city,product_names,category_name,unit_price,quantity"],
      ["customers","customer_id,name,email,city"],["categories","category_id,name"],
      ["products","product_id,name,category_id,price"],["orders","order_id,sold_on,customer_id"],
      ["order_items","order_id,product_id,quantity,unit_price"],
    ]) {
      await client.query("INSERT INTO "+table+" (org_id,"+columns+") SELECT $1,"+columns+" FROM "+table+" WHERE org_id='demo'",[org]);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}
