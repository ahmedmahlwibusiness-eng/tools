import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const contractPath = resolve(here, "../contracts/desktop-lan-platform.v1.schema.json");
const schema = JSON.parse(readFileSync(contractPath, "utf8"));

test("desktop LAN contract is versioned and has the required top-level sections", () => {
  assert.equal(schema.contractVersion, undefined, "contract file is a JSON Schema, not a runtime instance");
  assert.equal(schema.properties.contractVersion.const, "1.0.0");
  for (const key of ["deployment", "roles", "systemModes", "releasePolicy", "dataPolicy", "networkPolicy"]) {
    assert.ok(schema.required.includes(key), `missing required contract section: ${key}`);
  }
});

test("desktop clients must use the central server and never connect directly to the database", () => {
  const deployment = schema.properties.deployment.properties;
  assert.equal(deployment.topology.const, "central_server_lan_clients");
  assert.equal(deployment.serverIsSourceOfTruth.const, true);
  assert.equal(deployment.clientConnectsDirectlyToDatabase.const, false);
  assert.equal(deployment.database.const, "postgresql_central_server");
});

test("system-wide stop and read-only modes are part of the contract", () => {
  const modes = schema.properties.systemModes.items.enum;
  assert.ok(modes.includes("read_only"));
  assert.ok(modes.includes("maintenance"));
  assert.ok(modes.includes("emergency_stop"));
  assert.ok(modes.includes("health_check"));
  assert.equal(schema.properties.networkPolicy.properties.serverEnforcesMaintenance.const, true);
});

test("only the owner may approve releases; clients cannot auto-install", () => {
  const release = schema.properties.releasePolicy.properties;
  assert.equal(release.managerApprovalRequired.const, true);
  assert.equal(release.automaticInstallDisabled.const, true);
  assert.equal(release.verifySignature.const, true);
  assert.equal(release.verifySha256.const, true);
  assert.equal(release.backupBeforeDatabaseMigration.const, true);
});

test("existing user data and the independent ERP boundary are protected", () => {
  const data = schema.properties.dataPolicy.properties;
  assert.equal(data.noSilentMigration.const, true);
  assert.equal(data.preserveExistingBrowserData.const, true);
  assert.equal(data.programFilesSeparateFromData.const, true);
  assert.equal(data.erpIndependent.const, true);
  assert.equal(data.sqliteOnSharedNetworkFile.const, false);
});
