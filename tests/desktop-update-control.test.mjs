import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign, verify } from "node:crypto";
import {
  assertDeviceProgress,
  assertDeviceTransition,
  assertWorkOperationAllowed,
  canApproveRelease,
  manifestSigningPayload,
  requireSystemOwner,
  summarizeDeviceUpdates,
  UpdatePolicyError,
  validateReleaseManifest,
  verifyReleaseManifestSignature
} from "../desktop/server/src/update-policy.mjs";

const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const baseManifest = {
  schemaVersion: 1,
  version: "1.2.0",
  channel: "stable",
  publishedAt: "2026-12-21T08:00:00.000Z",
  notes: ["تحسينات وإصلاحات"],
  components: [
    {
      id: "desktop_client",
      version: "1.2.0",
      fileName: "Tools-Center-Setup.exe",
      downloadUrl: "https://github.com/example/tools/releases/download/v1.2.0/Tools-Center-Setup.exe",
      sha256: "a".repeat(64),
      sizeBytes: 1024
    },
    {
      id: "server_bundle",
      version: "1.2.0",
      fileName: "server-bundle.zip",
      downloadUrl: "https://github.com/example/tools/releases/download/v1.2.0/server-bundle.zip",
      sha256: "b".repeat(64),
      sizeBytes: 2048
    }
  ]
};
function signedManifest(source = baseManifest) {
  const manifest = structuredClone(source);
  manifest.signature = sign(null, Buffer.from(manifestSigningPayload(manifest)), privateKey).toString("base64");
  return manifest;
}
function throwsCode(fn, code) {
  assert.throws(fn, error => error instanceof UpdatePolicyError && error.code === code);
}

test("valid signed-release manifest shape is accepted", () => {
  const manifest = signedManifest();
  assert.equal(validateReleaseManifest(manifest), true);
  assert.equal(verifyReleaseManifestSignature(manifest, publicKey), true);
  const tampered = structuredClone(manifest);
  tampered.notes[0] = "نص تم تغييره بعد التوقيع";
  assert.throws(() => verifyReleaseManifestSignature(tampered, publicKey), error => error.code === "INVALID_SIGNATURE");
});

test("manifest rejects non-HTTPS, untrusted and malformed packages", () => {
  const badUrl = structuredClone(baseManifest);
  badUrl.components[0].downloadUrl = "http://github.com/a.exe";
  throwsCode(() => validateReleaseManifest(signedManifest(badUrl)), "UNTRUSTED_DOWNLOAD_URL");

  const badHost = structuredClone(baseManifest);
  badHost.components[0].downloadUrl = "https://evil.example/a.exe";
  throwsCode(() => validateReleaseManifest(signedManifest(badHost)), "UNTRUSTED_DOWNLOAD_URL");

  const badHash = structuredClone(baseManifest);
  badHash.components[0].sha256 = "not-a-hash";
  throwsCode(() => validateReleaseManifest(signedManifest(badHash)), "INVALID_SHA256");
});

test("owner approval and verified backup are mandatory for release approval", () => {
  assert.doesNotThrow(() => requireSystemOwner({ userId: "1", role: "system_owner", status: "active" }));
  throwsCode(() => requireSystemOwner({ userId: "2", role: "admin", status: "active" }), "OWNER_REQUIRED");
  throwsCode(() => requireSystemOwner({ userId: "3", role: "system_owner", status: "suspended" }), "OWNER_REQUIRED");
  assert.equal(canApproveRelease({ systemMode: "normal", backupVerified: true, backupAgeSeconds: 10 }), false);
  assert.equal(canApproveRelease({ systemMode: "maintenance", backupVerified: false, backupAgeSeconds: 10 }), false);
  assert.equal(canApproveRelease({ systemMode: "maintenance", backupVerified: true, backupAgeSeconds: 3601 }), false);
  assert.equal(canApproveRelease({ systemMode: "maintenance", backupVerified: true, backupAgeSeconds: 300 }), true);
});

test("client update transitions cannot skip verification stages", () => {
  assert.doesNotThrow(() => assertDeviceTransition("offered", "downloading"));
  assert.doesNotThrow(() => assertDeviceTransition("downloading", "downloading"));
  assert.doesNotThrow(() => assertDeviceTransition("downloaded", "installing"));
  assert.doesNotThrow(() => assertDeviceTransition("installing", "installing"));
  assert.doesNotThrow(() => assertDeviceTransition("installing", "installed"));
  assert.doesNotThrow(() => assertDeviceProgress("downloading", "downloading", 30, 45));
  assert.doesNotThrow(() => assertDeviceProgress("installing", "installed", 95, 100));
  throwsCode(() => assertDeviceProgress("downloading", "downloading", 50, 20), "PROGRESS_REGRESSION");
  throwsCode(() => assertDeviceProgress("downloading", "downloaded", 50, 90), "PROGRESS_INCOMPLETE");
  throwsCode(() => assertDeviceTransition("offered", "installed"), "INVALID_DEVICE_TRANSITION");
  throwsCode(() => assertDeviceTransition("installed", "downloading"), "INVALID_DEVICE_TRANSITION");
});

test("device update dashboard counts all clients and outstanding states", () => {
  const summary = summarizeDeviceUpdates([
    { status: "installed" },
    { status: "installed" },
    { status: "offered" },
    { status: "failed" },
    { status: "deferred" }
  ]);
  assert.deepEqual(summary, {
    total: 5, offered: 1, downloading: 0, downloaded: 0, installing: 0,
    installed: 2, failed: 1, deferred: 1, pending: 2, complete: false
  });
  assert.equal(summarizeDeviceUpdates([{status:"installed"}]).complete, true);
  assert.equal(summarizeDeviceUpdates([]).complete, false);
});

test("release signature is mandatory and cannot be replaced by an unsigned manifest", () => {
  const manifest = signedManifest();
  assert.equal(verifyReleaseManifestSignature(manifest, publicKey), true);
  assert.throws(
    () => verifyReleaseManifestSignature(manifest, null),
    error => error.code === "UPDATE_PUBLIC_KEY_MISSING"
  );
});


test("system operation guard enforces emergency stop, maintenance and read-only modes", () => {
  assert.doesNotThrow(() => assertWorkOperationAllowed("normal", "write"));
  assert.doesNotThrow(() => assertWorkOperationAllowed("read_only", "read"));
  for (const mode of ["read_only", "maintenance", "updating", "emergency_stop"]) {
    assert.throws(() => assertWorkOperationAllowed(mode, "write"), error =>
      error instanceof UpdatePolicyError &&
      ["SYSTEM_READ_ONLY", "SYSTEM_NOT_AVAILABLE"].includes(error.code)
    );
  }
  assert.throws(() => assertWorkOperationAllowed("unknown", "read"), error => error.code === "SYSTEM_STATE_UNKNOWN");
});
