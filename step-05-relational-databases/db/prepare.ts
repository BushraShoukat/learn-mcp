import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { URL } from "node:url";
import { parseEnv } from "node:util";
import { Client } from "pg";
import { onBranch, settings } from "./target.ts";
import { compare, questions, schemaSql } from "../src/sales.ts";

const file = ".dev.vars.deploy";
const role = "stockroom_step05_reader";

async function provision(owner: Client) {
  const password = randomBytes(40).toString("hex");
  const connection = new URL(settings("step-05"));
  connection.username = role;
  connection.password = password;
  await owner.query("BEGIN");
  try {
    // No existing login is altered. Keep the generated password out of SQL text.
    await owner.query("SET LOCAL password_encryption = 'scram-sha-256'");
    await owner.query("SELECT set_config('stockroom.reader_password',$1,true)", [password]);
    await owner.query(`DO $provision$
      BEGIN
        EXECUTE format('CREATE ROLE stockroom_step05_reader LOGIN PASSWORD %L',
          current_setting('stockroom.reader_password'));
      END
    $provision$`);
    await owner.query("GRANT USAGE ON SCHEMA public, staging TO stockroom_step05_reader");
    await owner.query(`GRANT SELECT ON public.customers, public.categories, public.products,
      public.orders, public.order_items, staging.flat_sales TO stockroom_step05_reader`);
    await owner.query("ALTER ROLE stockroom_step05_reader SET default_transaction_read_only = on");
    const secret = randomBytes(48).toString("hex");
    writeFileSync(file, "DATABASE_URL="+connection.href+"\nBETTER_AUTH_SECRET="+secret+"\n",
      { flag: "wx", mode: 0o600 });
    await owner.query("COMMIT");
  } catch (error) {
    await owner.query("ROLLBACK");
    throw error;
  }
}

await onBranch("step-05", async owner => {
  execFileSync("git", ["check-ignore", "-q", file], { stdio: "ignore" });
  if (!existsSync(file)) {
    if (!process.argv.includes("--provision")) throw Error("Missing deployment file");
    await provision(owner);
  }
  const config = parseEnv(readFileSync(file, "utf8"));
  const target = new URL(settings("step-05"));
  const runtime = new URL(config.DATABASE_URL ?? "");
  if (runtime.host !== target.host || runtime.pathname !== target.pathname ||
      runtime.username !== role || runtime.search !== target.search ||
      !config.BETTER_AUTH_SECRET || config.BETTER_AUTH_SECRET.length < 32 ||
      Object.keys(config).length !== 2) throw Error("Deployment settings mismatch");
  const reader = new Client({connectionString:runtime.href,enableChannelBinding:true,connectionTimeoutMillis:15000});
  reader.on("error",()=>console.error("Reader connection interrupted"));
  try {
    await reader.connect();
    const id = "SELECT current_setting('neon.branch_id') AS branch";
    if ((await reader.query(id)).rows[0].branch !== (await owner.query(id)).rows[0].branch)
      throw Error("Reader on wrong branch");
    const checked = await reader.query(`SELECT current_setting('transaction_read_only') = 'on'
      AND NOT has_schema_privilege('public','CREATE')
      AND NOT has_schema_privilege('staging','CREATE')
      AND bool_and(has_table_privilege(t,'SELECT') AND
        NOT has_table_privilege(t,'INSERT, UPDATE, DELETE, TRUNCATE')) AS ok
      FROM unnest(ARRAY['public.customers','public.categories','public.products',
        'public.orders','public.order_items','staging.flat_sales']) AS t`);
    if (!checked.rows[0].ok) throw Error("Unexpected reader privileges");
    if ((await reader.query(schemaSql)).rowCount !== 5) throw Error("Missing sales schema");
    for (const sql of Object.values(questions)) {
      if (!(await reader.query(sql, ["demo"])).rowCount) throw Error("Missing sales report");
    }
    await compare(reader,"demo");
    console.log("Step 05 reader verified: separate branch, read-only access, schema, 10 reports and comparison.");
  } finally {
    await reader.end().catch(()=>{});
  }
});
