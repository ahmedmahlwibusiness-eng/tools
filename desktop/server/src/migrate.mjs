import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { Pool } from "pg";

if (process.env.TC_ALLOW_SCHEMA_MIGRATION !== "true") {
  throw new Error("Set TC_ALLOW_SCHEMA_MIGRATION=true after verifying DATABASE_URL points to the dedicated Tools Center LAN database.");
}
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");

const here = dirname(fileURLToPath(import.meta.url));
const schema = await readFile(resolve(here, "../schema.sql"), "utf8");
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
try {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(schema);
    await client.query("COMMIT");
    process.stdout.write("Tools Center LAN schema applied successfully.\n");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
} finally {
  await pool.end();
}
