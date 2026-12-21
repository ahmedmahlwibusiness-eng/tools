import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { Pool } from "pg";

const requiredConfirmation = "TOOLS_CENTER_LOCAL_OVERTIME_ONLY";
if (process.env.TC_ALLOW_OVERTIME_MIGRATION !== "true") {
  throw new Error("Overtime migration is disabled. Set TC_ALLOW_OVERTIME_MIGRATION=true explicitly.");
}
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
const databaseUrl = new URL(process.env.DATABASE_URL);
const databaseName = decodeURIComponent(databaseUrl.pathname.replace(/^\\//, ""));
if (databaseName !== "tools_center" || process.env.TC_CONFIRM_OVERTIME_DATABASE !== requiredConfirmation) {
  throw new Error("Refusing overtime migration: only the dedicated local Tools Center database is allowed.");
}

const here = dirname(fileURLToPath(import.meta.url));
const migrationId = "0001_overtime_local";
const migration = await readFile(resolve(here, "../migrations/0001_overtime_local.sql"), "utf8");
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });

try {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const base = await client.query("SELECT to_regclass('public.tc_users') AS users_table");
    if (!base.rows[0]?.users_table) throw new Error("Tools Center local schema is not initialized. Apply the base schema first.");
    await client.query(
      "CREATE TABLE IF NOT EXISTS public.tc_overtime_migrations (migration_id TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())"
    );
    const applied = await client.query("SELECT 1 FROM public.tc_overtime_migrations WHERE migration_id=$1", [migrationId]);
    if (applied.rowCount) {
      await client.query("ROLLBACK");
      console.log("Overtime migration already applied:", migrationId);
    } else {
      await client.query(migration);
      await client.query("INSERT INTO public.tc_overtime_migrations(migration_id) VALUES($1)", [migrationId]);
      await client.query("COMMIT");
      console.log("Applied local overtime migration:", migrationId);
    }
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
} finally {
  await pool.end();
}