import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("desktop LAN schema defines all ten required tables exactly once", async () => {
  const sql = await readFile(new URL("../desktop/server/schema.sql", import.meta.url), "utf8");
  const tables = [
    "tc_users", "tc_system_state", "tc_sessions", "tc_devices", "tc_releases",
    "tc_release_artifacts", "tc_update_campaigns", "tc_device_updates", "tc_backups", "tc_audit_events"
  ];
  for (const table of tables) {
    const marker = "CREATE TABLE IF NOT EXISTS " + table + " (";
    assert.equal(sql.split(marker).length - 1, 1, table + " must be declared exactly once");
  }
  const artifactsStart = sql.indexOf("CREATE TABLE IF NOT EXISTS tc_release_artifacts (");
  const campaignsStart = sql.indexOf("CREATE TABLE IF NOT EXISTS tc_update_campaigns (");
  const artifactDefinition = sql.slice(artifactsStart, campaignsStart);
  assert.ok(artifactsStart >= 0 && campaignsStart > artifactsStart);
  assert.ok(artifactDefinition.includes("PRIMARY KEY(release_id, component_id)"));
  assert.ok(artifactDefinition.trimEnd().endsWith(");"));
  assert.ok(sql.includes("PRIMARY KEY(campaign_id, device_id, component_id)"));
  assert.ok(sql.includes("sha256 TEXT NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$')"));
  assert.equal(sql.includes("sha256 ~ '^[a-f0-9]{64}\n"), false);
});

test("desktop schema preserves a single active owner and independent backup/audit records", async () => {
  const sql = await readFile(new URL("../desktop/server/schema.sql", import.meta.url), "utf8");
  assert.ok(sql.includes("CREATE UNIQUE INDEX IF NOT EXISTS tc_one_active_owner"));
  assert.ok(sql.includes("role='system_owner' AND status='active'"));
  assert.ok(sql.includes("CREATE TABLE IF NOT EXISTS tc_backups"));
  assert.ok(sql.includes("CREATE TABLE IF NOT EXISTS tc_audit_events"));
});
