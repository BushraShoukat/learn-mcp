import { onBranch } from "./target.ts";

await onBranch("step-05", async db => {
  const result = await db.query(`
    SELECT to_regclass('public.schema_migrations') IS NOT NULL AS history,
           to_regnamespace('staging') IS NOT NULL AS staging,
           (SELECT count(*)::int FROM pg_tables WHERE schemaname='public') AS tables,
           has_database_privilege(current_database(),'CREATE') AS can_create_schema
  `);
  console.log("Step 05 database state", result.rows[0]);
});
