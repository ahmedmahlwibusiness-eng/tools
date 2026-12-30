const encoder = new TextEncoder();

async function sha256(value) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(String(value)));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

function randomToken(prefix) {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return prefix + btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
  });
}

/**
 * A single SQLite-backed Durable Object owns guest links and their sessions.
 * Token hashes only are persisted; redemption and usage-count updates are atomic.
 */
export class GuestLinkStore {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.sql = ctx.storage.sql;
    this.ctx.blockConcurrencyWhile(async () => {
      this.sql.exec(`
        CREATE TABLE IF NOT EXISTS guest_links (
          id TEXT PRIMARY KEY,
          token_hash TEXT NOT NULL UNIQUE,
          owner_key TEXT NOT NULL,
          tool_id TEXT NOT NULL,
          label TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          expires_at INTEGER NOT NULL,
          max_uses INTEGER,
          uses INTEGER NOT NULL DEFAULT 0,
          revoked_at INTEGER
        );
        CREATE INDEX IF NOT EXISTS guest_links_owner_created
          ON guest_links(owner_key, created_at DESC);
        CREATE TABLE IF NOT EXISTS guest_sessions (
          token_hash TEXT PRIMARY KEY,
          link_id TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          expires_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS guest_sessions_link ON guest_sessions(link_id);
      `);
    });
  }

  async fetch(request) {
    const url = new URL(request.url);
    try {
      if (request.method === "POST" && url.pathname === "/create") return await this.create(request);
      if (request.method === "GET" && url.pathname === "/list") return this.list(url);
      if (request.method === "POST" && url.pathname === "/revoke") return await this.revoke(request);
      if (request.method === "POST" && url.pathname === "/redeem") return await this.redeem(request);
      if (request.method === "GET" && url.pathname === "/verify") return await this.verify(request);
      return json({ error: { message: "المسار غير موجود." } }, 404);
    } catch (error) {
      return json({ error: { message: error && error.message || "تعذّرت معالجة رابط الضيف." } }, 400);
    }
  }

  async create(request) {
    const body = await request.json();
    const ownerKey = String(body.ownerKey || "");
    const toolId = String(body.toolId || "");
    const label = String(body.label || "").trim().slice(0, 80);
    const expiresAt = Number(body.expiresAt);
    const maxUses = body.maxUses == null || body.maxUses === "" ? null : Number(body.maxUses);
    const now = Date.now();
    if (!ownerKey || ownerKey.length > 180) return json({ error: { message: "هوية مالك الرابط غير صالحة." } }, 400);
    if (!/^[a-z][a-z0-9_-]{1,39}$/.test(toolId)) return json({ error: { message: "معرّف الأداة غير صالح." } }, 400);
    if (!label) return json({ error: { message: "أدخل اسماً للرابط." } }, 400);
    if (!Number.isSafeInteger(expiresAt) || expiresAt < now + 60_000 || expiresAt > now + 90 * 86400_000) {
      return json({ error: { message: "مدة الرابط يجب أن تكون بين دقيقة و90 يوماً." } }, 400);
    }
    if (maxUses !== null && (!Number.isSafeInteger(maxUses) || maxUses < 1 || maxUses > 10000)) {
      return json({ error: { message: "عدد الاستخدامات يجب أن يكون بين 1 و10000." } }, 400);
    }
    const id = crypto.randomUUID();
    const token = randomToken("gl_");
    const tokenHash = await sha256(token);
    this.sql.exec(
      "INSERT INTO guest_links (id, token_hash, owner_key, tool_id, label, created_at, expires_at, max_uses, uses) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)",
      id, tokenHash, ownerKey, toolId, label, now, expiresAt, maxUses
    );
    return json({ id, token, toolId, label, createdAt: now, expiresAt, maxUses, uses: 0 }, 201);
  }

  list(url) {
    const ownerKey = String(url.searchParams.get("ownerKey") || "");
    if (!ownerKey || ownerKey.length > 180) return json({ error: { message: "هوية مالك الرابط غير صالحة." } }, 400);
    const rows = this.sql.exec(
      "SELECT id, tool_id AS toolId, label, created_at AS createdAt, expires_at AS expiresAt, max_uses AS maxUses, uses, revoked_at AS revokedAt FROM guest_links WHERE owner_key = ? ORDER BY created_at DESC LIMIT 500",
      ownerKey
    ).toArray();
    return json({ links: rows });
  }

  async revoke(request) {
    const body = await request.json();
    const ownerKey = String(body.ownerKey || "");
    const id = String(body.id || "");
    if (!ownerKey || !id) return json({ error: { message: "بيانات إلغاء الرابط غير مكتملة." } }, 400);
    const result = this.sql.exec(
      "UPDATE guest_links SET revoked_at = ? WHERE id = ? AND owner_key = ? AND revoked_at IS NULL",
      Date.now(), id, ownerKey
    );
    return json({ ok: result.rowsWritten === 1 });
  }

  async redeem(request) {
    const body = await request.json();
    const token = String(body.token || "");
    if (!/^gl_[A-Za-z0-9_-]{40,50}$/.test(token)) return json({ error: { message: "رابط الضيف غير صالح أو منتهي." } }, 404);
    const tokenHash = await sha256(token);
    const now = Date.now();
    const sessionToken = randomToken("gs_");
    const sessionHash = await sha256(sessionToken);
    let result;
    this.ctx.storage.transactionSync(() => {
      const link = this.sql.exec(
        "SELECT id, tool_id AS toolId, label, expires_at AS expiresAt, max_uses AS maxUses, uses, revoked_at AS revokedAt FROM guest_links WHERE token_hash = ?",
        tokenHash
      ).toArray()[0];
      if (!link || link.revokedAt || Number(link.expiresAt) <= now ||
          (link.maxUses !== null && Number(link.uses) >= Number(link.maxUses))) {
        result = null;
        return;
      }
      const sessionExpiresAt = Math.min(Number(link.expiresAt), now + 8 * 60 * 60_000);
      this.sql.exec("UPDATE guest_links SET uses = uses + 1 WHERE id = ?", link.id);
      this.sql.exec(
        "INSERT INTO guest_sessions (token_hash, link_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
        sessionHash, link.id, now, sessionExpiresAt
      );
      result = { token: sessionToken, toolId: link.toolId, label: link.label, expiresAt: sessionExpiresAt };
    });
    return result ? json(result, 200) : json({ error: { message: "رابط الضيف غير صالح أو منتهي أو استنفد عدد استخداماته." } }, 404);
  }

  async verify(request) {
    const authorization = String(request.headers.get("Authorization") || "");
    const match = /^Bearer (gs_[A-Za-z0-9_-]{40,50})$/.exec(authorization);
    if (!match) return json({ error: { message: "جلسة الضيف غير صالحة." } }, 401);
    const tokenHash = await sha256(match[1]);
    const now = Date.now();
    const row = this.sql.exec(
      "SELECT s.expires_at AS sessionExpiresAt, l.id, l.tool_id AS toolId, l.label, l.expires_at AS linkExpiresAt, l.revoked_at AS revokedAt, l.max_uses AS maxUses, l.uses FROM guest_sessions s JOIN guest_links l ON l.id = s.link_id WHERE s.token_hash = ?",
      tokenHash
    ).toArray()[0];
    if (!row || Number(row.sessionExpiresAt) <= now || Number(row.linkExpiresAt) <= now || row.revokedAt ||
        (row.maxUses !== null && Number(row.uses) > Number(row.maxUses))) {
      return json({ error: { message: "انتهت جلسة الضيف أو أُلغي الرابط." } }, 401);
    }
    return json({ valid: true, toolId: row.toolId, label: row.label, expiresAt: row.sessionExpiresAt });
  }
}
