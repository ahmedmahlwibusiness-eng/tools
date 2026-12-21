import pg from "pg";
const { Pool } = pg;
const connectionString = String(process.env.DATABASE_URL || "").trim();
if (!connectionString) throw new Error("DATABASE_URL is required for the overtime PostgreSQL service.");
const sslMode = String(process.env.DATABASE_SSL || "").toLowerCase();
export const pool = new Pool({
  connectionString,
  max: Math.max(2, Math.min(20, Number(process.env.PG_POOL_SIZE || 10))),
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
  statement_timeout: 20000,
  query_timeout: 25000,
  ...(sslMode === "disable" ? { ssl: false } : sslMode === "require" ? { ssl: { rejectUnauthorized: false } } : {})
});
export async function withTransaction(work) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch {}
    throw error;
  } finally {
    client.release();
  }
}