import { createPublicKey, verify as verifySignature } from "node:crypto";

const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const SHA256 = /^[a-f0-9]{64}$/i;
const ALLOWED_HOSTS = new Set(["github.com", "objects.githubusercontent.com", "release-assets.githubusercontent.com"]);

export const SYSTEM_MODES = Object.freeze([
  "normal", "notice", "read_only", "maintenance", "emergency_stop", "updating", "health_check"
]);
export const DEVICE_UPDATE_STATES = Object.freeze([
  "offered", "downloading", "downloaded", "installing", "installed", "failed", "deferred"
]);

const DEVICE_TRANSITIONS = Object.freeze({
  offered: new Set(["downloading", "deferred", "failed"]),
  downloading: new Set(["downloaded", "failed", "deferred"]),
  downloaded: new Set(["installing", "failed", "deferred"]),
  installing: new Set(["installed", "failed"]),
  installed: new Set(),
  failed: new Set(),
  deferred: new Set(["downloading", "failed"])
});

export class UpdatePolicyError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "UpdatePolicyError";
    this.code = code;
  }
}

export function requireSystemOwner(actor) {
  if (!actor || actor.status !== "active" || actor.role !== "system_owner") {
    throw new UpdatePolicyError("OWNER_REQUIRED", "هذه العملية متاحة لمدير النظام الرئيسي فقط.");
  }
}

export function validateReleaseManifest(manifest) {
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
    throw new UpdatePolicyError("INVALID_MANIFEST", "بيان الإصدار غير صالح.");
  }
  if (manifest.schemaVersion !== 1 || typeof manifest.version !== "string" || !SEMVER.test(manifest.version)) {
    throw new UpdatePolicyError("INVALID_VERSION", "رقم الإصدار يجب أن يتبع صيغة Semantic Version.");
  }
  if (!["stable", "preview"].includes(manifest.channel)) {
    throw new UpdatePolicyError("INVALID_CHANNEL", "قناة الإصدار غير معروفة.");
  }
  if (typeof manifest.publishedAt !== "string" || Number.isNaN(Date.parse(manifest.publishedAt))) {
    throw new UpdatePolicyError("INVALID_DATE", "تاريخ نشر الإصدار غير صالح.");
  }
  if (!Array.isArray(manifest.notes) || manifest.notes.some(note => typeof note !== "string" || note.length > 500)) {
    throw new UpdatePolicyError("INVALID_NOTES", "ملاحظات الإصدار غير صالحة.");
  }
  if (!Array.isArray(manifest.components) || manifest.components.length === 0) {
    throw new UpdatePolicyError("MISSING_COMPONENTS", "يجب أن يحتوي الإصدار على مكوّن واحد على الأقل.");
  }

  const seen = new Set();
  for (const component of manifest.components) {
    if (!component || !["server_bundle", "desktop_client"].includes(component.id)) {
      throw new UpdatePolicyError("INVALID_COMPONENT", "نوع مكوّن الإصدار غير مسموح.");
    }
    if (seen.has(component.id)) {
      throw new UpdatePolicyError("DUPLICATE_COMPONENT", "لا يسمح بتكرار مكوّن الإصدار.");
    }
    seen.add(component.id);
    if (typeof component.version !== "string" || !SEMVER.test(component.version)) {
      throw new UpdatePolicyError("INVALID_COMPONENT_VERSION", "رقم إصدار المكوّن غير صالح.");
    }
    if (typeof component.fileName !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/.test(component.fileName) || component.fileName === "." || component.fileName === "..") {
      throw new UpdatePolicyError("INVALID_FILE_NAME", "اسم ملف التحديث غير صالح.");
    }
    if (typeof component.downloadUrl !== "string") {
      throw new UpdatePolicyError("INVALID_DOWNLOAD_URL", "رابط حزمة التحديث غير صالح.");
    }
    let url;
    try { url = new URL(component.downloadUrl); } catch {
      throw new UpdatePolicyError("INVALID_DOWNLOAD_URL", "رابط حزمة التحديث غير صالح.");
    }
    if (url.protocol !== "https:" || !ALLOWED_HOSTS.has(url.hostname) || url.username || url.password) {
      throw new UpdatePolicyError("UNTRUSTED_DOWNLOAD_URL", "يجب أن يكون رابط الحزمة HTTPS ومن نطاق GitHub Releases المسموح.");
    }
    if (!SHA256.test(component.sha256 || "")) {
      throw new UpdatePolicyError("INVALID_SHA256", "بصمة SHA-256 للمكوّن غير صالحة.");
    }
    if (!Number.isSafeInteger(component.sizeBytes) || component.sizeBytes <= 0 || component.sizeBytes > 500 * 1024 * 1024) {
      throw new UpdatePolicyError("INVALID_SIZE", "حجم الحزمة غير صالح أو يتجاوز الحد البالغ 500 ميجابايت.");
    }
  }

  if (typeof manifest.signature !== "string" || manifest.signature.length < 80 || manifest.signature.length > 1024) {
    throw new UpdatePolicyError("MISSING_SIGNATURE", "بيان الإصدار يحتاج إلى توقيع رقمي صالح.");
  }
  return true;
}

export function manifestSigningPayload(manifest) {
  const components = [...manifest.components]
    .map(component => ({
      id: component.id,
      version: component.version,
      fileName: component.fileName,
      downloadUrl: component.downloadUrl,
      sha256: component.sha256.toLowerCase(),
      sizeBytes: component.sizeBytes
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
  return JSON.stringify({
    schemaVersion: manifest.schemaVersion,
    version: manifest.version,
    channel: manifest.channel,
    publishedAt: manifest.publishedAt,
    notes: [...manifest.notes],
    components
  });
}

export function verifyReleaseManifestSignature(manifest, publicKeyPem) {
  if (!publicKeyPem) {
    throw new UpdatePolicyError("UPDATE_PUBLIC_KEY_MISSING", "مفتاح التحقق العام من تحديثات النظام غير مضبوط على الخادم.");
  }
  try {
    const signature = Buffer.from(manifest.signature, "base64");
    if (signature.length !== 64 || signature.toString("base64") !== manifest.signature) {
      throw new Error("Invalid Ed25519 signature encoding.");
    }
    const publicKey = typeof publicKeyPem === "string" ? createPublicKey(publicKeyPem) : publicKeyPem;
    const valid = verifySignature(
      null,
      Buffer.from(manifestSigningPayload(manifest), "utf8"),
      publicKey,
      signature
    );
    if (!valid) throw new Error("Signature mismatch.");
    return true;
  } catch {
    throw new UpdatePolicyError("INVALID_SIGNATURE", "فشل التحقق من التوقيع الرقمي لبيان الإصدار.");
  }
}

export function assertWorkOperationAllowed(systemMode, operation = "write") {
  if (systemMode === "emergency_stop" || systemMode === "maintenance" || systemMode === "updating") {
    throw new UpdatePolicyError("SYSTEM_NOT_AVAILABLE", "النظام في وضع إيقاف أو صيانة، ولا يمكن تنفيذ عمليات العمل حالياً.");
  }
  if (systemMode === "read_only" && operation !== "read") {
    throw new UpdatePolicyError("SYSTEM_READ_ONLY", "النظام في وضع القراءة فقط؛ لا يمكن حفظ التعديلات.");
  }
  if (!SYSTEM_MODES.includes(systemMode)) {
    throw new UpdatePolicyError("SYSTEM_STATE_UNKNOWN", "تعذر التحقق من حالة النظام؛ تم منع العملية احتياطياً.");
  }
  return true;
}

export function canApproveRelease({ systemMode, backupVerified, backupAgeSeconds }) {
  return systemMode === "maintenance" && backupVerified === true &&
    Number.isFinite(backupAgeSeconds) && backupAgeSeconds >= 0 && backupAgeSeconds <= 3600;
}

export function assertDeviceTransition(from, to) {
  if (from === to && ["downloading", "installing"].includes(from)) return;
  if (!DEVICE_UPDATE_STATES.includes(from) || !DEVICE_UPDATE_STATES.includes(to) ||
      !DEVICE_TRANSITIONS[from]?.has(to)) {
    throw new UpdatePolicyError("INVALID_DEVICE_TRANSITION", `لا يسمح بالانتقال من حالة التحديث ${from} إلى ${to}.`);
  }
}

export function assertDeviceProgress(from, to, previousProgress, nextProgress) {
  if (!Number.isInteger(nextProgress) || nextProgress < 0 || nextProgress > 100) {
    throw new UpdatePolicyError("INVALID_PROGRESS", "نسبة تقدم التحديث غير صالحة.");
  }
  if (nextProgress < previousProgress) {
    throw new UpdatePolicyError("PROGRESS_REGRESSION", "لا يمكن أن تتراجع نسبة تقدم التحديث.");
  }
  if (["downloaded", "installed"].includes(to) && nextProgress !== 100) {
    throw new UpdatePolicyError("PROGRESS_INCOMPLETE", "يجب اكتمال التنزيل أو التثبيت قبل تسجيل هذه الحالة.");
  }
  if (from === to && !["downloading", "installing"].includes(to)) {
    throw new UpdatePolicyError("INVALID_DEVICE_TRANSITION", "لا يسمح بتكرار هذه الحالة.");
  }
  return true;
}

export function summarizeDeviceUpdates(rows) {
  const summary = { total: rows.length, offered: 0, downloading: 0, downloaded: 0, installing: 0, installed: 0, failed: 0, deferred: 0 };
  for (const row of rows) {
    if (Object.hasOwn(summary, row.status)) summary[row.status] += 1;
  }
  summary.pending = summary.offered + summary.downloading + summary.downloaded + summary.installing + summary.deferred;
  summary.complete = summary.total > 0 && summary.installed === summary.total;
  return summary;
}
