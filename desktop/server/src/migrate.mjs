import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { Pool } from "pg";

const requiredFlag = "true";
const requiredConfirmation = "TOOLS_CENTER_NEW_DATABASE_ONLY";
if (process.env.TC_ALLOW_SCHEMA_MIGRATION !== requiredFlag) {
  throw new Error("Schema initialization is disabled. Set TC_ALLOW_SCHEMA_MIGRATION=true only for the new desktop database.");
}
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
const databaseUrl = new URL(process.env.DATABASE_URL);
const databaseName = decodeURIComponent(databaseUrl.pathname.replace(/^\//, ""));
if (databaseName !== "tools_center" || process.env.TC_CONFIRM_DATABASE !== requiredConfirmation) {
  throw new Error("Refusing schema initialization: DATABASE_URL must target a dedicated tools_center database and TC_CONFIRM_DATABASE must equal TOOLS_CENTER_NEW_DATABASE_ONLY.");
}

const here = dirname(fileURLToPath(import.meta.url));
const schema = await readFile(resolve(here, "../schema.sql"), "utf8");
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
try {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const existing = await client.query(
      "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename"
    );
    if (existing.rowCount > 0) {
      throw new Error("Refusing to initialize a non-empty public schema. No existing tables have been changed.");
    }
    await client.query(schema);
    await client.query("COMMIT");
    process.stdout.write("Tools Center LAN schema initialized in the dedicated empty tools_center database.\n");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
} finally {
  await pool.end();
}
