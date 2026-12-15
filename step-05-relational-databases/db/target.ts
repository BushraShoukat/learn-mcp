import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { URL } from "node:url";
import { Client } from "pg";

export type Branch = "dev" | "step-05";

export function settings(branch: Branch) {
  const path = branch === "dev" ? ".dev.vars" : ".dev.vars.step-05";
  const config = parseEnv(readFileSync(path, "utf8"));
  const url = new URL(config.DATABASE_URL ?? '');
  if (!["postgresql:", "postgres:"].includes(url.protocol) ||
      !url.hostname.endsWith(".neon.tech") || !url.password || !url.username ||
      !url.pathname.slice(1) || url.hostname.includes("-pooler.") ||
      [...url.searchParams.keys()].some(k => !["sslmode", "channel_binding", "application_name"].includes(k))) {
    throw Error("Expected a direct Neon connection.");
  }
  url.searchParams.set("sslmode","verify-full");
  return url.href;
}

async function connect(branch: Branch) {
  const db = new Client({
    connectionString: settings(branch), enableChannelBinding: true,
    connectionTimeoutMillis: 15000, statement_timeout: 20000,
  });
  db.on("error", () => console.error("Neon connection interrupted."));
  try {
    await db.connect();
    return db;
  } catch (err) {
    await db.end().catch(() => {});
    throw err;
  }
}

async function identity(db: Client) {
  const {rows} = await db.query("SELECT current_setting('neon.branch_id',true) AS branch, current_setting('neon.project_id',true) AS project");
  if (!rows[0]?.branch) throw Error("Missing branch identifier.");
  return rows[0] as {branch:string; project:string|null};
}

// The user selects branch names in Neon. Compare server-side IDs, not URL strings.
export async function onBranch(branch: Branch, action: (db: Client) => Promise<void>) {
  let stage = "dev connection";
  try {
    if (branch === "step-05") {
      stage = "separate branch configuration in .dev.vars.step-05";
      settings("step-05");
    }
    const dev = await connect("dev");
    try {
      if (branch === "dev") {
        stage = "dev operation";
        await action(dev);
        return;
      }
      stage = "step-05 connection";
      const target = await connect("step-05");
      try {
        stage = "distinct branch check";
        const a = await identity(dev), b = await identity(target);
        if (a.branch === b.branch || (a.project && b.project && a.project !== b.project))
          throw Error("Unexpected target.");
        console.log("Confirmed different Neon branch IDs.");
        stage = "step-05 operation";
        await action(target);
      } finally { await target.end(); }
    } finally { await dev.end(); }
  } catch (err) {
    const code = (err as {code?:string}).code;
    console.error("Failed during " + stage, code && /^[A-Z0-9_]{3,32}$/.test(code) ? code : "");
    process.exitCode = 1;
  }
}
