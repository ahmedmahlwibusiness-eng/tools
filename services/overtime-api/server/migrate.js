import {readdir,readFile} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {pool} from "./db.js";
const here=path.dirname(fileURLToPath(import.meta.url));
const migrationsDir=path.resolve(here,"../db/migrations");
try {
  await pool.query("CREATE TABLE IF NOT EXISTS overtime_schema_migrations (migration_id TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())");
  const names=(await readdir(migrationsDir)).filter(name=>name.endsWith(".sql")).sort();
  for(const name of names) {
    const existing=await pool.query("SELECT 1 FROM overtime_schema_migrations WHERE migration_id=$1",[name]);
    if(existing.rowCount){console.log("Already applied:",name);continue;}
    const sql=await readFile(path.join(migrationsDir,name),"utf8");
    const client=await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(sql);
      await client.query("INSERT INTO overtime_schema_migrations(migration_id) VALUES($1)",[name]);
      await client.query("COMMIT");
      console.log("Applied:",name);
    } catch(error) { await client.query("ROLLBACK"); throw error; }
    finally { client.release(); }
  }
} finally { await pool.end(); }