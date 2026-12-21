import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { spawn } from "node:child_process";
import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { createServer as createHttpServer } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import { homedir } from "node:os";
import { basename, extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { Pool } from "pg";
import { PostgresUpdateCoordinator } from "./update-coordinator.mjs";
import { handleOvertimeApi } from "./overtime-api.mjs";
import { UpdatePolicyError, requireSystemOwner } from "./update-policy.mjs";

const scrypt = promisify(scryptCallback);
const SESSION_TTL_SECONDS = 12 * 60 * 60;
const MAX_JSON_BODY_BYTES = 2 * 1024 * 1024;
const LOGIN_WINDOW_MS = 10 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 10;

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function safeEqual(left, right) {
  if (typeof left !== "string" || typeof right !== "string") return false;
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

function normalizeUsername(value) {
  if (typeof value !== "string") throw new UpdatePolicyError("INVALID_USERNAME", "اسم المستخدم غير صالح.");
  const username = value.trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
    throw new UpdatePolicyError("INVALID_USERNAME", "اسم المستخدم يجب أن يتكون من 3 إلى 32 حرفاً أو رقماً.");
  }
  return username;
}

function validatePassword(value) {
  if (typeof value !== "string" || value.length < 12 || value.length > 200) {
    throw new UpdatePolicyError("INVALID_PASSWORD", "كلمة المرور يجب ألا تقل عن 12 حرفاً.");
  }
  return value;
}

async function makePasswordHash(password, saltHex = randomBytes(16).toString("hex")) {
  const derived = await scrypt(password, Buffer.from(saltHex, "hex"), 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return { salt: saltHex, hash: Buffer.from(derived).toString("hex") };
}

function parseCookies(header = "") {
  const result = {};
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index > 0) result[part.slice(0, index).trim()] = decodeURIComponent(part.slice(index + 1).trim());
  }
  return result;
}

async function readJson(req, maxBytes = MAX_JSON_BODY_BYTES) {
  const contentType = String(req.headers["content-type"] || "").toLowerCase();
  if (!contentType.includes("application/json")) {
    throw new UpdatePolicyError("JSON_REQUIRED", "يجب إرسال البيانات بصيغة JSON.");
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw new UpdatePolicyError("BODY_TOO_LARGE", "حجم الطلب يتجاوز الحد المسموح.");
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new UpdatePolicyError("INVALID_JSON", "محتوى الطلب ليس JSON صالحاً.");
  }
}

function sendJson(res, statusCode, body, extraHeaders = {}) {
  if (res.headersSent) return;
  res.writeHead(statusCode, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    ...extraHeaders
  });
  res.end(JSON.stringify(body));
}

function errorStatus(error) {
  if (error instanceof UpdatePolicyError) {
    if (error.code === "LOGIN_FAILED") return 401;
    if (error.code === "LOGIN_RATE_LIMIT") return 429;
    if (["OWNER_REQUIRED", "AUTH_REQUIRED", "CSRF_REJECTED", "ORIGIN_REJECTED", "BOOTSTRAP_REJECTED", "BOOTSTRAP_CLOSED"].includes(error.code)) return 403;
    if (["MAINTENANCE_REQUIRED", "SYSTEM_NOT_AVAILABLE", "SYSTEM_READ_ONLY"].includes(error.code)) return 423;
    if (["RELEASE_NOT_STAGED", "CAMPAIGN_NOT_ANNOUNCED", "UPDATE_NOT_APPROVED", "ARTIFACT_NOT_AVAILABLE"].includes(error.code)) return 409;
    return 400;
  }
  if (error?.statusCode) return error.statusCode;
  if (error?.code === "23P01" || error?.code === "23505") return 409;
  return 500;
}

function getRequestAddress(req) {
  return String(req.socket.remoteAddress || "unknown");
}

function inLocalhostMode(env) {
  return ["127.0.0.1", "::1", "localhost"].includes(env.TC_HOST || "127.0.0.1");
}

function assertTrustedMutation(req, env, actor, allowUnauthenticated = false) {
  const expected = env.TC_PUBLIC_ORIGIN;
  const origin = req.headers.origin;
  let validOrigin = false;
  try { validOrigin = Boolean(expected && origin && new URL(origin).origin === new URL(expected).origin); } catch { validOrigin = false; }
  if (!validOrigin || req.headers["x-tc-request"] !== "1") {
    throw new UpdatePolicyError("ORIGIN_REJECTED", "مصدر الطلب غير مصرح به.");
  }
  if (!allowUnauthenticated && actor) {
    const supplied = req.headers["x-csrf-token"];
    if (!supplied || !safeEqual(sha256(String(supplied)), actor.csrfHash)) {
      throw new UpdatePolicyError("CSRF_REJECTED", "رمز حماية الطلب غير صالح.");
    }
  }
}

function isWithin(parent, child) {
  const rel = relative(parent, child);
  return rel === "" || (!rel.startsWith(".." + sep) && rel !== ".." && !isAbsolute(rel));
}

function toPublicUser(row) {
  return {
    userId: row.user_id,
    username: row.username,
    displayName: row.display_name,
    role: row.role,
    status: row.status
  };
}

export async function createDesktopServer({
  pool = null,
  env = process.env,
  logger = console
} = {}) {
  if (!env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
  if (!env.TC_PUBLIC_ORIGIN) throw new Error("TC_PUBLIC_ORIGIN is required.");
  const ownsPool = !pool;
  const db = pool || new Pool({
    connectionString: env.DATABASE_URL,
    max: Number(env.TC_DB_POOL_MAX || 10),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000
  });
  const dataDirectory = resolve(env.TC_DATA_DIR || join(env.PROGRAMDATA || (process.platform === "win32" ? "C:\\ProgramData" : join(homedir(), ".local", "share")), "ToolsCenter"));
  const stagingDirectory = resolve(env.TC_STAGING_DIR || join(dataDirectory, "staging"));
  const backupDirectory = resolve(env.TC_BACKUP_DIR || join(dataDirectory, "backups"));
  const desktopPublicRoot = resolve(fileURLToPath(new URL("../../client/public/", import.meta.url)));
  const backupScriptPath = fileURLToPath(new URL("./backup.mjs", import.meta.url));
  const publicKeyPem = env.TC_UPDATE_PUBLIC_KEY_PEM || "";
  const coordinator = new PostgresUpdateCoordinator(db, {
    updatePublicKeyPem: publicKeyPem,
    stagingDirectory
  });
  const cookieName = env.TC_COOKIE_NAME || "tc_session";
  const loginAttempts = new Map();
  const eventClients = new Set();

  function broadcast(type, data = {}) {
    const event = "event: " + type + "\n" + "data: " + JSON.stringify({ ...data, sentAt: new Date().toISOString() }) + "\n\n";
    for (const client of eventClients) {
      try { client.write(event); } catch { eventClients.delete(client); }
    }
  }

  function setSessionCookie(res, token, maxAge, secure) {
    const parts = [
      cookieName + "=" + encodeURIComponent(token),
      "HttpOnly",
      "SameSite=Strict",
      "Path=/",
      "Max-Age=" + maxAge
    ];
    if (secure) parts.push("Secure");
    res.setHeader("set-cookie", parts.join("; "));
  }

  function setCsrfCookie(res, token, maxAge, secure) {
    const parts = ["tc_csrf=" + encodeURIComponent(token), "SameSite=Strict", "Path=/", "Max-Age=" + maxAge];
    if (secure) parts.push("Secure");
    const current = res.getHeader("set-cookie");
    const cookies = Array.isArray(current) ? current : current ? [String(current)] : [];
    res.setHeader("set-cookie", [...cookies, parts.join("; ")]);
  }

  async function actorFor(req) {
    const cookies = parseCookies(req.headers.cookie || "");
    const token = cookies[cookieName];
    if (!token || token.length < 32 || token.length > 200) return null;
    const result = await db.query(
      `SELECT u.user_id, u.username, u.display_name, u.role, u.status, s.csrf_hash
       FROM tc_sessions s JOIN tc_users u ON u.user_id=s.user_id
       WHERE s.token_hash=$1 AND s.revoked_at IS NULL AND s.expires_at > now()`,
      [sha256(token)]
    );
    if (!result.rowCount || result.rows[0].status !== "active") return null;
    return {
      userId: result.rows[0].user_id,
      username: result.rows[0].username,
      displayName: result.rows[0].display_name,
      role: result.rows[0].role,
      status: result.rows[0].status,
      csrfHash: result.rows[0].csrf_hash
    };
  }

  async function requireActor(req) {
    const actor = await actorFor(req);
    if (!actor) throw new UpdatePolicyError("AUTH_REQUIRED", "انتهت الجلسة أو لم يتم تسجيل الدخول.");
    return actor;
  }

  async function requireOwner(req) {
    const actor = await requireActor(req);
    requireSystemOwner(actor);
    return actor;
  }

  function assertLoginRateLimit(req, username) {
    const key = getRequestAddress(req) + ":" + username;
    const now = Date.now();
    const entry = loginAttempts.get(key) || { count: 0, firstAt: now };
    if (now - entry.firstAt > LOGIN_WINDOW_MS) {
      entry.count = 0;
      entry.firstAt = now;
    }
    if (entry.count >= LOGIN_MAX_ATTEMPTS) {
      throw new UpdatePolicyError("LOGIN_RATE_LIMIT", "تم تجاوز عدد محاولات الدخول. حاول بعد فترة.");
    }
    entry.count += 1;
    loginAttempts.set(key, entry);
  }

  async function verifyPassword(password, salt, storedHash) {
    const derived = await scrypt(password, Buffer.from(salt, "hex"), 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
    return safeEqual(Buffer.from(derived).toString("hex"), storedHash);
  }

  async function handle(req, res) {
    const url = new URL(req.url || "/", env.TC_PUBLIC_ORIGIN);
    const path = url.pathname.replace(/\/+$/, "") || "/";
    const method = req.method || "GET";
    const secure = Boolean(req.socket.encrypted);
    res.setHeader("x-content-type-options", "nosniff");
    res.setHeader("referrer-policy", "no-referrer");
    res.setHeader("cache-control", "no-store");

    try {
      if (method === "GET" && (path === "/desktop" || path.startsWith("/desktop/"))) {
        const requested = path === "/desktop" || path === "/desktop/" ? "index.html" : decodeURIComponent(path.slice("/desktop/".length));
        if (!requested || requested.includes(String.fromCharCode(0)) || requested.includes(String.fromCharCode(92))) {
          return sendJson(res, 400, { error: "INVALID_ASSET_PATH", message: "مسار الملف غير صالح." });
        }
        const target = resolve(desktopPublicRoot, requested);
        if (!isWithin(desktopPublicRoot, target)) {
          return sendJson(res, 404, { error: "NOT_FOUND", message: "الملف غير موجود." });
        }
        try {
          const content = await readFile(target);
          const contentTypes = {
            ".html": "text/html; charset=utf-8",
            ".js": "text/javascript; charset=utf-8",
            ".css": "text/css; charset=utf-8",
            ".svg": "image/svg+xml",
            ".png": "image/png",
            ".ico": "image/x-icon"
          };
          res.writeHead(200, {
            "content-type": contentTypes[extname(target).toLowerCase()] || "application/octet-stream",
            "cache-control": target.endsWith("index.html") ? "no-store" : "public, max-age=300",
            "content-security-policy": "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
            "x-content-type-options": "nosniff",
            "referrer-policy": "no-referrer"
          });
          res.end(content);
          return;
        } catch {
          return sendJson(res, 404, { error: "NOT_FOUND", message: "الملف غير موجود." });
        }
      }

      if (method === "GET" && path === "/api/v1/setup/status") {
        const count = await db.query("SELECT count(*)::int AS count FROM tc_users");
        return sendJson(res, 200, { needsOwner: count.rows[0].count === 0 });
      }

      if (method === "GET" && path === "/api/v1/system/health") {
        const result = await db.query("SELECT 1 AS ok");
        return sendJson(res, 200, {
          status: result.rows[0]?.ok === 1 ? "ok" : "degraded",
          service: "tools-center-lan-server",
          apiVersion: "1.0",
          serverTime: new Date().toISOString()
        });
      }

      if (method === "POST" && path === "/api/v1/setup/owner") {
        assertTrustedMutation(req, env, null, true);
        const body = await readJson(req);
        const suppliedSecret = String(body.bootstrapSecret || "");
        if (!env.TC_BOOTSTRAP_SECRET || !safeEqual(suppliedSecret, env.TC_BOOTSTRAP_SECRET)) {
          throw new UpdatePolicyError("BOOTSTRAP_REJECTED", "رمز التهيئة الأولية غير صحيح.");
        }
        const count = await db.query("SELECT count(*)::int AS count FROM tc_users");
        if (count.rows[0].count !== 0) {
          throw new UpdatePolicyError("BOOTSTRAP_CLOSED", "تم إغلاق التهيئة الأولية بعد إنشاء أول مستخدم.");
        }
        const username = normalizeUsername(body.username);
        const password = validatePassword(body.password);
        const displayName = String(body.displayName || "").trim();
        if (!displayName || displayName.length > 80) throw new UpdatePolicyError("INVALID_DISPLAY_NAME", "الاسم الظاهر غير صالح.");
        const hash = await makePasswordHash(password);
        const owner = await db.query(
          `INSERT INTO tc_users(username, display_name, password_salt, password_hash, role, status)
           VALUES ($1,$2,$3,$4,'system_owner','active')
           RETURNING user_id, username, display_name, role, status`,
          [username, displayName, hash.salt, hash.hash]
        );
        await db.query(
          `INSERT INTO tc_audit_events(actor_user_id, action, entity_type, entity_id, details)
           VALUES ($1,'owner.bootstrap','user',$1,'{"source":"first_run"}'::jsonb)`,
          [owner.rows[0].user_id]
        );
        return sendJson(res, 201, { created: true, user: toPublicUser(owner.rows[0]) });
      }

      if (method === "POST" && path === "/api/v1/auth/login") {
        assertTrustedMutation(req, env, null, true);
        const body = await readJson(req);
        const username = normalizeUsername(body.username);
        assertLoginRateLimit(req, username);
        const row = await db.query(
          "SELECT user_id, username, display_name, password_salt, password_hash, role, status FROM tc_users WHERE username=$1",
          [username]
        );
        const valid = row.rowCount && row.rows[0].status === "active" &&
          await verifyPassword(String(body.password || ""), row.rows[0].password_salt, row.rows[0].password_hash);
        if (!valid) throw new UpdatePolicyError("LOGIN_FAILED", "اسم المستخدم أو كلمة المرور غير صحيحة.");
        const currentSystemState = await coordinator.getSystemState();
        if (currentSystemState.mode === "emergency_stop" && row.rows[0].role !== "system_owner") {
          throw new UpdatePolicyError("SYSTEM_NOT_AVAILABLE", "النظام متوقف طارئاً. يرجى مراجعة مدير النظام.");
        }
        loginAttempts.delete(getRequestAddress(req) + ":" + username);
        const token = randomBytes(32).toString("base64url");
        const csrfToken = randomBytes(32).toString("base64url");
        await db.query(
          "INSERT INTO tc_sessions(user_id, token_hash, csrf_hash, expires_at) VALUES ($1,$2,$3,now()+interval '12 hours')",
          [row.rows[0].user_id, sha256(token), sha256(csrfToken)]
        );
        setSessionCookie(res, token, SESSION_TTL_SECONDS, secure);
        setCsrfCookie(res, csrfToken, SESSION_TTL_SECONDS, secure);
        await db.query(
          `INSERT INTO tc_audit_events(actor_user_id, action, entity_type, entity_id, details)
           VALUES ($1,'auth.login','user',$1,$2::jsonb)`,
          [row.rows[0].user_id, JSON.stringify({ address: getRequestAddress(req) })]
        );
        return sendJson(res, 200, { authenticated: true, user: toPublicUser(row.rows[0]), csrfToken });
      }

      if (method === "GET" && path === "/api/v1/auth/me") {
        const actor = await requireActor(req);
        return sendJson(res, 200, { authenticated: true, user: {
          userId: actor.userId, username: actor.username, displayName: actor.displayName, role: actor.role
        } });
      }

      if (method === "POST" && path === "/api/v1/auth/logout") {
        const actor = await requireActor(req);
        assertTrustedMutation(req, env, actor);
        const token = parseCookies(req.headers.cookie || "")[cookieName];
        await db.query("UPDATE tc_sessions SET revoked_at=now() WHERE token_hash=$1 AND revoked_at IS NULL", [sha256(token)]);
        await db.query(
          `INSERT INTO tc_audit_events(actor_user_id, action, entity_type, entity_id, details)
           VALUES ($1,'auth.logout','user',$1,'{}'::jsonb)`,
          [actor.userId]
        );
        setSessionCookie(res, "", 0, secure);
        setCsrfCookie(res, "", 0, secure);
        return sendJson(res, 200, { authenticated: false });
      }

      if (method === "GET" && path === "/api/v1/system/state") {
        const actor = await requireActor(req);
        const state = await coordinator.getSystemState();
        const announcements = await db.query(
          `SELECT c.campaign_id, c.state AS campaign_state, r.version, r.channel, r.manifest->'notes' AS notes, r.created_at
           FROM tc_update_campaigns c JOIN tc_releases r ON r.release_id=c.release_id
           WHERE c.state IN ('announced','approved','deploying','paused')
           ORDER BY r.created_at DESC LIMIT 5`
        );
        return sendJson(res, 200, { state, announcements: announcements.rows, role: actor.role });
      }

      if (method === "GET" && path === "/api/v1/system/events") {
        await requireActor(req);
        res.writeHead(200, {
          "content-type": "text/event-stream; charset=utf-8",
          "cache-control": "no-cache, no-transform",
          "connection": "keep-alive",
          "x-accel-buffering": "no"
        });
        res.write("event: connected\ndata: {}\n\n");
        eventClients.add(res);
        const heartbeat = setInterval(() => {
          try { res.write(": keep-alive\n\n"); } catch { clearInterval(heartbeat); eventClients.delete(res); }
        }, 20_000);
        res.on("close", () => {
          clearInterval(heartbeat);
          eventClients.delete(res);
        });
        return;
      }

      if (method === "POST" && path === "/api/v1/devices/register") {
        const actor = await requireActor(req);
        assertTrustedMutation(req, env, actor);
        const result = await coordinator.registerDevice(actor, await readJson(req));
        return sendJson(res, 201, result);
      }

      const heartbeatMatch = path.match(/^\/api\/v1\/devices\/([^/]+)\/heartbeat$/);
      if (method === "POST" && heartbeatMatch) {
        const actor = await requireActor(req);
        assertTrustedMutation(req, env, actor);
        const result = await coordinator.heartbeat(actor, decodeURIComponent(heartbeatMatch[1]), await readJson(req));
        return sendJson(res, 200, result);
      }

      const offerMatch = path.match(/^\/api\/v1\/devices\/([^/]+)\/update$/);
      if (method === "GET" && offerMatch) {
        const actor = await requireActor(req);
        const offer = await coordinator.getDeviceOffer(actor, decodeURIComponent(offerMatch[1]));
        return sendJson(res, 200, offer);
      }

      const deviceStatusMatch = path.match(/^\/api\/v1\/devices\/([^/]+)\/updates\/([^/]+)\/status$/);
      if (method === "POST" && deviceStatusMatch) {
        const actor = await requireActor(req);
        assertTrustedMutation(req, env, actor);
        const body = await readJson(req);
        const result = await coordinator.reportDeviceUpdate(actor,
          decodeURIComponent(deviceStatusMatch[1]),
          decodeURIComponent(deviceStatusMatch[2]),
          body);
        broadcast("device.update.status", { status: result.status });
        return sendJson(res, 200, result);
      }

      const artifactMatch = path.match(/^\/api\/v1\/devices\/([^/]+)\/updates\/([^/]+)\/artifact$/);
      if (method === "GET" && artifactMatch) {
        const actor = await requireActor(req);
        const componentId = url.searchParams.get("component") || "desktop_client";
        const deviceId = decodeURIComponent(artifactMatch[1]);
        const campaignId = decodeURIComponent(artifactMatch[2]);
        const artifact = await coordinator.getStagedArtifactForDevice(actor, { deviceId, campaignId, componentId });
        const root = resolve(stagingDirectory);
        const target = resolve(artifact.file_path);
        if (!isWithin(root, target)) throw new UpdatePolicyError("ARTIFACT_PATH_REJECTED", "مسار الحزمة خارج مجلد تجهيز التحديث.");
        const info = await stat(target);
        if (!info.isFile() || info.size !== Number(artifact.size_bytes)) {
          throw new UpdatePolicyError("ARTIFACT_INVALID", "ملف حزمة التحديث غير موجود أو حجمه غير مطابق.");
        }
        res.writeHead(200, {
          "content-type": "application/octet-stream",
          "content-length": info.size,
          "content-disposition": "attachment; filename*=UTF-8''" + encodeURIComponent(basename(target)),
          "x-content-sha256": artifact.sha256,
          "cache-control": "no-store",
          "x-content-type-options": "nosniff"
        });
        createReadStream(target).pipe(res);
        return;
      }

      const adminArtifactMatch = path.match(new RegExp("^/api/v1/admin/campaigns/([^/]+)/artifact$"));
      if (method === "GET" && adminArtifactMatch) {
        const actor = await requireOwner(req);
        const componentId = url.searchParams.get("component") || "server_bundle";
        const artifact = await coordinator.getStagedArtifactForDevice(actor, {
          deviceId: "server-admin",
          campaignId: decodeURIComponent(adminArtifactMatch[1]),
          componentId
        });
        const root = resolve(stagingDirectory);
        const target = resolve(artifact.file_path);
        if (!isWithin(root, target)) throw new UpdatePolicyError("ARTIFACT_PATH_REJECTED", "مسار الحزمة خارج مجلد تجهيز التحديث.");
        const info = await stat(target);
        if (!info.isFile() || info.size !== Number(artifact.size_bytes)) {
          throw new UpdatePolicyError("ARTIFACT_INVALID", "ملف حزمة التحديث غير موجود أو حجمه غير مطابق.");
        }
        res.writeHead(200, {
          "content-type": "application/octet-stream",
          "content-length": info.size,
          "content-disposition": "attachment; filename*=UTF-8''" + encodeURIComponent(basename(target)),
          "x-content-sha256": artifact.sha256,
          "cache-control": "no-store",
          "x-content-type-options": "nosniff"
        });
        createReadStream(target).pipe(res);
        return;
      }

      if (method === "POST" && path === "/api/v1/admin/backups/create") {
        const actor = await requireOwner(req);
        assertTrustedMutation(req, env, actor);
        const current = await coordinator.getSystemState();
        if (current.mode !== "maintenance") {
          throw new UpdatePolicyError("MAINTENANCE_REQUIRED", "فعّل وضع الصيانة قبل إنشاء نسخة ما قبل التحديث.");
        }
        const backup = await new Promise((resolveBackup, rejectBackup) => {
          const child = spawn(process.execPath, [backupScriptPath], {
            env: process.env,
            windowsHide: true,
            stdio: ["ignore", "pipe", "pipe"]
          });
          let stdout = "";
          let stderr = "";
          child.stdout.on("data", chunk => {
            stdout += chunk.toString();
            if (stdout.length > 64_000) child.kill();
          });
          child.stderr.on("data", chunk => {
            stderr += chunk.toString();
            if (stderr.length > 12_000) stderr = stderr.slice(-12_000);
          });
          child.once("error", rejectBackup);
          child.once("close", code => {
            if (code !== 0) return rejectBackup(new Error("Backup utility failed: " + stderr.slice(-3000)));
            try { resolveBackup(JSON.parse(stdout.trim())); }
            catch { rejectBackup(new Error("Backup utility returned an invalid result.")); }
          });
        });
        await db.query(
          `INSERT INTO tc_audit_events(actor_user_id, action, entity_type, entity_id, details)
           VALUES ($1,'backup.created','backup',$2,$3::jsonb)`,
          [actor.userId, backup.backupId, JSON.stringify({sha256: backup.sha256, sizeBytes: backup.sizeBytes})]
        );
        broadcast("backup.created", {backupId: backup.backupId});
        return sendJson(res, 201, backup);
      }

      if (method === "GET" && path === "/api/v1/admin/dashboard") {
        const actor = await requireOwner(req);
        return sendJson(res, 200, await coordinator.getAdminDashboard(actor));
      }

      if (method === "POST" && path === "/api/v1/admin/system/mode") {
        const actor = await requireOwner(req);
        assertTrustedMutation(req, env, actor);
        const result = await coordinator.setSystemMode(actor, await readJson(req));
        broadcast("system.mode.changed", result);
        return sendJson(res, 200, result);
      }

      if (method === "POST" && path === "/api/v1/admin/releases/stage") {
        const actor = await requireOwner(req);
        assertTrustedMutation(req, env, actor);
        const body = await readJson(req);
        const result = await coordinator.stageRelease(actor, body.manifest);
        broadcast("release.staged", { version: result.version, releaseId: result.release_id });
        return sendJson(res, 201, result);
      }

      const announceMatch = path.match(/^\/api\/v1\/admin\/releases\/([^/]+)\/announce$/);
      if (method === "POST" && announceMatch) {
        const actor = await requireOwner(req);
        assertTrustedMutation(req, env, actor);
        const result = await coordinator.announceRelease(actor, decodeURIComponent(announceMatch[1]));
        broadcast("release.available", result);
        return sendJson(res, 200, result);
      }

      const approveMatch = path.match(/^\/api\/v1\/admin\/campaigns\/([^/]+)\/approve$/);
      if (method === "POST" && approveMatch) {
        const actor = await requireOwner(req);
        assertTrustedMutation(req, env, actor);
        const result = await coordinator.approveRelease(actor, decodeURIComponent(approveMatch[1]));
        broadcast("release.approved", result);
        return sendJson(res, 200, result);
      }

      const serverStatusMatch = path.match(/^\/api\/v1\/admin\/campaigns\/([^/]+)\/server-status$/);
      if (method === "POST" && serverStatusMatch) {
        const actor = await requireOwner(req);
        assertTrustedMutation(req, env, actor);
        const body = await readJson(req);
        const result = await coordinator.recordServerComponent(actor, decodeURIComponent(serverStatusMatch[1]), body.status, body.detail || "");
        broadcast("release.server.status", result);
        return sendJson(res, 200, result);
      }

      const pauseMatch = path.match(/^\/api\/v1\/admin\/campaigns\/([^/]+)\/pause$/);
      if (method === "POST" && pauseMatch) {
        const actor = await requireOwner(req);
        assertTrustedMutation(req, env, actor);
        const body = await readJson(req);
        const result = await coordinator.pauseCampaign(actor, decodeURIComponent(pauseMatch[1]), body.reason);
        broadcast("release.paused", result);
        return sendJson(res, 200, result);
      }

      const resumeMatch = path.match(/^\/api\/v1\/admin\/campaigns\/([^/]+)\/resume$/);
      if (method === "POST" && resumeMatch) {
        const actor = await requireOwner(req);
        assertTrustedMutation(req, env, actor);
        const result = await coordinator.resumeCampaign(actor, decodeURIComponent(resumeMatch[1]));
        broadcast("release.resumed", result);
        return sendJson(res, 200, result);
      }

      const retryMatch = path.match(/^\/api\/v1\/admin\/campaigns\/([^/]+)\/devices\/([^/]+)\/retry$/);
      if (method === "POST" && retryMatch) {
        const actor = await requireOwner(req);
        assertTrustedMutation(req, env, actor);
        const result = await coordinator.retryFailedDevice(actor, decodeURIComponent(retryMatch[1]), decodeURIComponent(retryMatch[2]));
        broadcast("device.update.retry", { status: result.status });
        return sendJson(res, 200, result);
      }

      const cancelMatch = path.match(/^\/api\/v1\/admin\/campaigns\/([^/]+)\/cancel$/);
      if (method === "POST" && cancelMatch) {
        const actor = await requireOwner(req);
        assertTrustedMutation(req, env, actor);
        const body = await readJson(req);
        const result = await coordinator.cancelCampaign(actor, decodeURIComponent(cancelMatch[1]), body.reason);
        broadcast("release.cancelled", result);
        return sendJson(res, 200, result);
      }

      if (method === "GET" && path === "/api/v1/admin/users") {
        await requireOwner(req);
        const users = await db.query(
          "SELECT user_id, username, display_name, role, status, created_at FROM tc_users ORDER BY created_at"
        );
        return sendJson(res, 200, { users: users.rows });
      }

      if (method === "POST" && path === "/api/v1/admin/users") {
        const actor = await requireOwner(req);
        assertTrustedMutation(req, env, actor);
        const body = await readJson(req);
        const username = normalizeUsername(body.username);
        const password = validatePassword(body.password);
        const displayName = String(body.displayName || "").trim();
        const role = body.role === "system_assistant" ? "system_assistant" : "user";
        if (!displayName || displayName.length > 80) throw new UpdatePolicyError("INVALID_DISPLAY_NAME", "الاسم الظاهر غير صالح.");
        const hash = await makePasswordHash(password);
        const result = await db.query(
          `INSERT INTO tc_users(username, display_name, password_salt, password_hash, role, status)
           VALUES ($1,$2,$3,$4,$5,'active')
           RETURNING user_id, username, display_name, role, status, created_at`,
          [username, displayName, hash.salt, hash.hash, role]
        );
        await db.query(
          `INSERT INTO tc_audit_events(actor_user_id, action, entity_type, entity_id, details)
           VALUES ($1,'user.created','user',$2,$3::jsonb)`,
          [actor.userId, result.rows[0].user_id, JSON.stringify({ username, role })]
        );
        return sendJson(res, 201, { user: result.rows[0] });
      }


      if (path.startsWith("/api/v1/overtime/")) {
        const actor = await requireActor(req);
        const result = await handleOvertimeApi({
          path, method, req, db, actor,
          readJson: () => readJson(req),
          assertMutation: () => assertTrustedMutation(req, env, actor)
        });
        if (result && result.binary) {
          res.writeHead(result.status || 200, {
            "content-type": result.contentType || "application/octet-stream",
            "content-disposition": "attachment; filename*=UTF-8''" + encodeURIComponent(result.fileName || "download.xlsx"),
            "content-length": result.binary.length,
            "cache-control": "no-store",
            "x-content-type-options": "nosniff"
          });
          res.end(result.binary);
          return;
        }
        if (result) return sendJson(res, result.status || 200, result.body || {});
      }

      return sendJson(res, 404, { error: "NOT_FOUND", message: "المسار غير موجود." });
    } catch (error) {
      const status = errorStatus(error);
      if (status === 500) logger.error?.("Tools Center server error:", error);
      return sendJson(res, status, {
        error: error.code || "INTERNAL_ERROR",
        message: status === 500 ? "حدث خطأ داخلي في الخادم." : error.message
      });
    }
  }

  const host = env.TC_HOST || "127.0.0.1";
  const port = Number(env.TC_PORT || 8787);
  const certPath = env.TC_TLS_CERT;
  const keyPath = env.TC_TLS_KEY;
  const pfxPath = env.TC_TLS_PFX;
  let server;
  if (pfxPath) {
    const pfx = await readFile(pfxPath);
    server = createHttpsServer({
      pfx,
      passphrase: env.TC_TLS_PFX_PASSWORD || undefined
    }, handle);
  } else if (certPath && keyPath) {
    const [cert, key] = await Promise.all([readFile(certPath), readFile(keyPath)]);
    server = createHttpsServer({ cert, key }, handle);
  } else {
    if ((certPath && !keyPath) || (!certPath && keyPath)) {
      if (ownsPool) await db.end();
      throw new Error("Both TC_TLS_CERT and TC_TLS_KEY are required when PEM TLS files are used.");
    }
    if (!inLocalhostMode(env)) {
      if (ownsPool) await db.end();
      throw new Error("TLS certificate, key, or PFX file are mandatory when binding the server to a LAN address.");
    }
    server = createHttpServer(handle);
  }

  return {
    server,
    coordinator,
    pool: db,
    async listen() {
      await new Promise((resolveListen, reject) => {
        server.once("error", reject);
        server.listen(port, host, () => {
          server.removeListener("error", reject);
          resolveListen();
        });
      });
      return server.address();
    },
    async close() {
      for (const client of eventClients) {
        try { client.end(); } catch {}
      }
      eventClients.clear();
      await new Promise(resolveClose => server.close(() => resolveClose()));
      if (ownsPool) await db.end();
    }
  };
}

async function main() {
  const app = await createDesktopServer();
  const address = await app.listen();
  console.log("Tools Center LAN API listening on", address);
  const shutdown = async () => {
    await app.close();
    process.exit(0);
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error("Tools Center server failed to start:", error.message);
    process.exit(1);
  });
}
