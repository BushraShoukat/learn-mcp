import { execFileSync } from "node:child_process";
import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:net";
import { Client } from "pg";
import EmbeddedPostgres from "embedded-postgres";
import { migrate, seed } from "./manage.ts";
import { compare, questions, schemaSql } from "../src/sales.ts";

const listener = createServer();
await new Promise<void>((resolve,reject)=>listener.once("error",reject).listen(0,"127.0.0.1",resolve));
const address = listener.address();
if (!address || typeof address==="string") throw Error("No port");
const port = address.port;
await new Promise<void>(resolve=>listener.close(()=>resolve()));
const password = randomUUID();
const instance = new EmbeddedPostgres({
  databaseDir:await mkdtemp(join(tmpdir(),"stockroom-")), user:"postgres", password,
  port, persistent:false, authMethod:"scram-sha-256", postgresFlags:["-h","127.0.0.1"],
  onLog:()=>{},onError:()=>{},
});
await instance.initialise();
await instance.start();
const client = new Client({host:"127.0.0.1",port,user:"postgres",database:"postgres",password});
client.on("error",()=>console.error("Test connection interrupted"));
try {
  await client.connect();
  await migrate(client);
  await migrate(client);
  assert.equal((await client.query("SELECT * FROM schema_migrations")).rowCount,4);
  await seed(client,"tenantA");
  assert.equal((await client.query(schemaSql)).rowCount,5);
  const total=(rows:{revenue:string}[])=>rows.reduce((n,row)=>n+Number(row.revenue),0);
  const data=await compare(client,"tenantA");
  assert.equal(data.conflicts.length,1);
  assert.notDeepEqual(data.normalized,data.flat);
  assert.equal(total(data.flat),total(data.normalized));
  assert.deepEqual(await compare(client,"empty"),{flat:[],normalized:[],conflicts:[]});
  for (const [name,sql] of Object.entries(questions)) {
    const {rows}=await client.query(sql,["tenantA"]);
    assert.ok(rows.length,name);
    if(name==="order_count") assert.equal(rows[0].orders,"365");
    if(name==="monthly_revenue") assert.equal(rows.length,12);
    if(name.endsWith("revenue")) assert.equal(total(rows),total(data.flat));
    const empty=await client.query(sql,["' OR true --"]);
    if(name==="order_count") assert.equal(empty.rows[0].orders,"0");
    else if(name==="average_order_value") assert.equal(empty.rows[0].average,null);
    else assert.equal(empty.rowCount,0);
  }
  await assert.rejects(client.query("INSERT INTO orders VALUES ('empty',1,current_date,1)"),{code:"23503"});
  await assert.rejects(client.query("UPDATE order_items SET quantity=0 WHERE org_id='tenantA'"),{code:"23514"});
  await assert.rejects(seed(client,"tenantA"),{code:"23505"});
  if (process.argv.includes("--worker")) {
    await seed(client,"company1");
    execFileSync(process.execPath,["node_modules/vitest/vitest.mjs","run"], {
      stdio:"inherit",env:{...process.env,STOCKROOM_LOCAL_TEST:"postgres://postgres:"+password+"@127.0.0.1:"+port+"/postgres"}
    });
  }
  console.log("PostgreSQL passed: 4 migrations twice, seed, schema, 10 queries, isolation, constraints, revenue",total(data.flat));
} finally {
  await client.end();
  await instance.stop();
}
