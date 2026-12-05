/* Secure Gemini proxy for the Blogger tools site.
 * Keep GEMINI_API_KEY in Cloudflare Worker Secrets only.
 * Authentication: verify Firebase ID token signature + project claims.
 */
let cachedKeys = null;
let cachedKeysUntil = 0;

const JWKS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
const enc = new TextEncoder();

function json(data, status, cors = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...cors
    }
  });
}

function allowedOrigins(env) {
  return String(env.ALLOWED_ORIGINS || "")
    .split(",").map(x => x.trim()).filter(Boolean);
}

function corsFor(request, env) {
  const origin = request.headers.get("Origin") || "";
  if (!origin || !allowedOrigins(env).includes(origin)) return null;
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}

function fromBase64Url(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function decodeJsonPart(part) {
  return JSON.parse(new TextDecoder().decode(fromBase64Url(part)));
}

async function getGoogleKeys() {
  if (cachedKeys && Date.now() < cachedKeysUntil) return cachedKeys;
  const response = await fetch(JWKS_URL, { cf: { cacheTtl: 3600, cacheEverything: true } });
  if (!response.ok) throw new Error("تعذّر جلب مفاتيح التحقق من Firebase.");
  const data = await response.json();
  cachedKeys = data.keys || [];
  const cacheHeader = response.headers.get("Cache-Control") || "";
  const match = /max-age=(\d+)/i.exec(cacheHeader);
  const ttl = match ? Math.max(300, Math.min(86400, Number(match[1]))) : 3600;
  cachedKeysUntil = Date.now() + ttl * 1000;
  return cachedKeys;
}

async function verifyFirebaseToken(token, projectId) {
  if (!token || token.length > 12000) throw new Error("رمز تسجيل الدخول غير صالح.");
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("رمز تسجيل الدخول غير صالح.");
  const header = decodeJsonPart(parts[0]);
  const claims = decodeJsonPart(parts[1]);

  if (header.alg !== "RS256" || !header.kid) throw new Error("توقيع رمز الدخول غير مدعوم.");
  if (!projectId) throw new Error("متغير FIREBASE_PROJECT_ID فارغ أو غير مضبوط في Cloudflare.");
  const now = Math.floor(Date.now() / 1000);
  if (claims.aud !== projectId ||
      claims.iss !== "https://securetoken.google.com/" + projectId) {
    throw new Error("عدم تطابق مشروع Firebase: قيمة FIREBASE_PROJECT_ID في Cloudflare لا تطابق المشروع الذي أصدر رمز الدخول. استخدم Project ID من إعدادات Firebase العامة.");
  }
  if (!Number.isFinite(Number(claims.exp)) || Number(claims.exp) <= now) {
    throw new Error("انتهت صلاحية رمز الدخول. سجّل الخروج من موقع الأدوات ثم سجّل الدخول مجدداً.");
  }
  if (typeof claims.sub !== "string" || !claims.sub ||
      !Number.isFinite(Number(claims.iat)) || Number(claims.iat) > now + 60 ||
      !Number.isFinite(Number(claims.auth_time)) || Number(claims.auth_time) > now + 60) {
    throw new Error("بيانات رمز Firebase غير مكتملة أو غير صالحة. سجّل الخروج ثم أعد تسجيل الدخول.");
  }

  const keys = await getGoogleKeys();
  const jwk = keys.find(k => k.kid === header.kid && (!k.alg || k.alg === "RS256"));
  if (!jwk) {
    cachedKeys = null;
    cachedKeysUntil = 0;
    throw new Error("تعذّر التحقق من توقيع تسجيل الدخول. أعد المحاولة.");
  }
  const publicKey = await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"]
  );
  const valid = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    publicKey,
    fromBase64Url(parts[2]),
    enc.encode(parts[0] + "." + parts[1])
  );
  if (!valid) throw new Error("رمز تسجيل الدخول غير موثوق.");
  return claims;
}

function parseAllowlist(value) {
  return new Set(String(value || "")
    .split(/[,\n;]/).map(x => x.trim().toLowerCase()).filter(Boolean));
}


function base64UrlEncodeBytes(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function base64UrlEncodeJson(value) {
  return base64UrlEncodeBytes(enc.encode(JSON.stringify(value)));
}
let cachedAdminToken = "";
let cachedAdminTokenUntil = 0;
let cachedAdminAccount = "";
async function getFirebaseAdminAccessToken(env) {
  if (!env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    throw new Error("يلزم إعداد سر FIREBASE_SERVICE_ACCOUNT_JSON لعرض حسابات Firebase المسجلة.");
  }
  let account;
  try { account = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON); }
  catch { throw new Error("محتوى FIREBASE_SERVICE_ACCOUNT_JSON ليس ملف JSON صالحاً."); }
  const projectId = String(env.FIREBASE_PROJECT_ID || "").trim();
  if (!account.client_email || !account.private_key || !account.token_uri) {
    throw new Error("ملف حساب الخدمة لا يحتوي client_email أو private_key أو token_uri.");
  }
  if (account.project_id && account.project_id !== projectId) {
    throw new Error("ملف حساب الخدمة لا يخص مشروع Firebase المحدد في FIREBASE_PROJECT_ID.");
  }
  if (cachedAdminToken && cachedAdminAccount === account.client_email && Date.now() < cachedAdminTokenUntil) {
    return cachedAdminToken;
  }
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: "RS256", typ: "JWT" };
  if (account.private_key_id) header.kid = account.private_key_id;
  const claims = {
    iss: account.client_email,
    scope: "https://www.googleapis.com/auth/identitytoolkit",
    aud: account.token_uri,
    iat: now,
    exp: now + 3600
  };
  const unsigned = base64UrlEncodeJson(header) + "." + base64UrlEncodeJson(claims);
  const pem = String(account.private_key).replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, "");
  let binary;
  try { binary = atob(pem); }
  catch { throw new Error("المفتاح الخاص في ملف حساب الخدمة غير صالح."); }
  const keyBytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) keyBytes[i] = binary.charCodeAt(i);
  let privateKey;
  try {
    privateKey = await crypto.subtle.importKey(
      "pkcs8", keyBytes,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false, ["sign"]
    );
  } catch { throw new Error("تعذّر قراءة المفتاح الخاص لحساب الخدمة. استخدم ملف JSON الأصلي دون تعديل."); }
  const signature = new Uint8Array(await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5", privateKey, enc.encode(unsigned)
  ));
  const assertion = unsigned + "." + base64UrlEncodeBytes(signature);
  const tokenResponse = await fetch(account.token_uri, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion
    })
  });
  const tokenData = await tokenResponse.json().catch(() => ({}));
  if (!tokenResponse.ok || !tokenData.access_token) {
    throw new Error("رفض Google إصدار رمز حساب الخدمة. تحقق من صلاحية ملف JSON وإعدادات حساب الخدمة.");
  }
  cachedAdminToken = tokenData.access_token;
  cachedAdminAccount = account.client_email;
  cachedAdminTokenUntil = Date.now() + Math.max(60, Number(tokenData.expires_in || 3600) - 60) * 1000;
  return cachedAdminToken;
}
async function listFirebaseUsers(env, pageToken) {
  const projectId = String(env.FIREBASE_PROJECT_ID || "").trim();
  const accessToken = await getFirebaseAdminAccessToken(env);
  const query = new URLSearchParams({ maxResults: "1000" });
  if (pageToken) query.set("nextPageToken", pageToken);
  const response = await fetch(
    "https://identitytoolkit.googleapis.com/v1/projects/" + encodeURIComponent(projectId) + "/accounts:batchGet?" + query.toString(),
    { headers: { "Authorization": "Bearer " + accessToken } }
  );
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 403) {
      throw new Error("حساب الخدمة لا يملك صلاحية قراءة مستخدمي Firebase. امنحه دور Firebase Authentication Viewer.");
    }
    throw new Error("تعذّر جلب الحسابات من Firebase. تحقق من تفعيل Identity Toolkit API وصلاحيات حساب الخدمة.");
  }
  const users = Array.isArray(data.users) ? data.users : [];
  return {
    users: users.filter(u => u && typeof u.email === "string" && u.email.trim()).map(u => ({
      email: u.email.trim().toLowerCase(),
      emailVerified: u.emailVerified === true,
      createdAt: u.createdAt || "",
      lastLoginAt: u.lastLoginAt || ""
    })),
    nextPageToken: data.nextPageToken || null
  };
}

const ACCESS_KEY = "access-control-v1";
const TOOL_IDS = ["ai", "pdf", "ocr", "rec"];
function defaultAccess() {
  return { defaults: { ai: true, pdf: true, ocr: true, rec: true }, users: {}, userNames: {}, aiMode: "selected", aiUsers: [] };
}
async function readAccess(env) {
  if (!env.ACCESS_KV) throw new Error("لم يتم ربط مساحة صلاحيات المستخدمين ACCESS_KV.");
  const saved = await env.ACCESS_KV.get(ACCESS_KEY, "json");
  if (!saved || typeof saved !== "object") return defaultAccess();
  const base = defaultAccess();
  return {
    defaults: { ...base.defaults, ...(saved.defaults || {}) },
    users: saved.users && typeof saved.users === "object" ? saved.users : {},
    userNames: saved.userNames && typeof saved.userNames === "object" ? saved.userNames : {},
    aiMode: saved.aiMode === "all" ? "all" : "selected",
    aiUsers: Array.isArray(saved.aiUsers) ? saved.aiUsers.map(x => String(x).trim().toLowerCase()).filter(Boolean) : []
  };
}
function bearer(request) {
  const match = /^Bearer\s+(.+)$/i.exec(request.headers.get("Authorization") || "");
  return match && match[1];
}
async function authenticated(request, env) {
  const token = bearer(request);
  if (!token) throw new Error("سجّل الدخول أولاً.");
  const claims = await verifyFirebaseToken(token, String(env.FIREBASE_PROJECT_ID || "").trim());
  if (claims.email_verified !== true) throw new Error("يجب تأكيد البريد الإلكتروني أولاً.");
  const email = String(claims.email || "").trim().toLowerCase();
  if (!email) throw new Error("لا يوجد بريد إلكتروني موثّق لهذا الحساب.");
  return { claims, email };
}
function isAdmin(email, env) {
  return parseAllowlist(env.ADMIN_EMAILS).has(email);
}
function cleanAccessInput(data) {
  if (!data || typeof data !== "object") throw new Error("بيانات الصلاحيات غير صحيحة.");
  const defaults = {};
  for (const id of TOOL_IDS) defaults[id] = data.defaults && typeof data.defaults[id] === "boolean" ? data.defaults[id] : true;
  const users = {};
  for (const [rawEmail, rawPerms] of Object.entries(data.users || {})) {
    const email = String(rawEmail).trim().toLowerCase();
    if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)) continue;
    const perms = {};
    for (const id of TOOL_IDS) if (rawPerms && typeof rawPerms[id] === "boolean") perms[id] = rawPerms[id];
    users[email] = perms;
  }
  const userNames = {};
  for (const [rawEmail, rawName] of Object.entries(data.userNames || {})) {
    const email = String(rawEmail).trim().toLowerCase();
    const name = String(rawName || "").trim().slice(0, 80);
    if (/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email) && name) userNames[email] = name;
  }
  const aiMode = data.aiMode === "all" ? "all" : "selected";
  const aiUsers = Array.isArray(data.aiUsers) ? [...new Set(data.aiUsers.map(x => String(x).trim().toLowerCase()).filter(x => /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(x)))].slice(0, 500) : [];
  return { defaults, users, userNames, aiMode, aiUsers };
}

function cleanError(message) {
  const text = String(message || "");
  if (/API_KEY_INVALID|API key not valid|invalid api key/i.test(text))
    return "مفتاح Gemini المحفوظ في Cloudflare غير صالح. راجع سر GEMINI_API_KEY.";
  if (/RESOURCE_EXHAUSTED|quota|rate limit/i.test(text))
    return "تم بلوغ حد الاستخدام المتاح في Gemini. انتظر حتى تتجدد الحصة أو راجع حدود AI Studio.";
  if (/not found|not supported|model/i.test(text))
    return "النموذج أو الطلب غير متاح لهذا المفتاح. تحقق من إعدادات النموذج.";
  return "تعذّر تنفيذ الطلب لدى Gemini. حاول مرة أخرى لاحقاً.";
}

export default {
  async fetch(request, env) {
    const cors = corsFor(request, env);
    if (request.method === "OPTIONS") {
      if (!cors) return json({ error: { message: "المصدر غير مسموح." } }, 403);
      return new Response(null, { status: 204, headers: cors });
    }

    const url = new URL(request.url);
    if (!cors) return json({ error: { message: "الموقع غير مدرج ضمن المصادر المسموح بها." } }, 403);

    if (url.pathname === "/api/permissions" && request.method === "GET") {
      try {
        const { email } = await authenticated(request, env);
        const access = await readAccess(env);
        const own = access.users[email] || {};
        const tools = {};
        for (const id of TOOL_IDS) tools[id] = own[id] === undefined ? access.defaults[id] !== false : own[id] === true;
        const aiAllowed = tools.ai && (access.aiMode === "all" || access.aiUsers.includes(email));
        return json({ tools, aiAllowed, isAdmin: isAdmin(email, env) }, 200, cors);
      } catch (error) { return json({ error: { message: error.message || "تعذّر جلب الصلاحيات." } }, 401, cors); }
    }

    if (url.pathname === "/api/admin/users" && request.method === "GET") {
      let auth;
      try { auth = await authenticated(request, env); }
      catch (error) { return json({ error: { message: error.message } }, 401, cors); }
      if (!isAdmin(auth.email, env)) return json({ error: { message: "هذه الصفحة مخصصة لمدير النظام." } }, 403, cors);
      try {
        const pageToken = url.searchParams.get("pageToken") || "";
        return json(await listFirebaseUsers(env, pageToken), 200, cors);
      } catch (error) {
        return json({ error: { message: error.message || "تعذّر تحميل حسابات Firebase." } }, 503, cors);
      }
    }

    if (url.pathname === "/api/admin/permissions" && (request.method === "GET" || request.method === "PUT")) {
      let auth;
      try { auth = await authenticated(request, env); }
      catch (error) { return json({ error: { message: error.message } }, 401, cors); }
      if (!isAdmin(auth.email, env)) return json({ error: { message: "هذه الصفحة مخصصة لمدير النظام." } }, 403, cors);
      if (!env.ACCESS_KV) return json({ error: { message: "لم يتم ربط مساحة الصلاحيات ACCESS_KV بعد." } }, 503, cors);
      if (request.method === "GET") {
        try { return json(await readAccess(env), 200, cors); }
        catch (error) { return json({ error: { message: error.message } }, 503, cors); }
      }
      try {
        const data = await request.json();
        const access = cleanAccessInput(data);
        await env.ACCESS_KV.put(ACCESS_KEY, JSON.stringify(access));
        return json({ ok: true, access }, 200, cors);
      } catch (error) { return json({ error: { message: error.message || "تعذّر حفظ الصلاحيات." } }, 400, cors); }
    }

    if (url.pathname !== "/api/ai" || request.method !== "POST") {
      return json({ error: { message: "المسار غير موجود." } }, 404, cors);
    }

    const contentLength = Number(request.headers.get("Content-Length") || 0);
    if (contentLength > 12 * 1024 * 1024) {
      return json({ error: { message: "حجم الطلب كبير جداً. قلّل حجم الصورة أو الملف." } }, 413, cors);
    }

    if (!env.GEMINI_API_KEY || !env.FIREBASE_PROJECT_ID) {
      return json({ error: { message: "لم تكتمل إعدادات خادم الذكاء الاصطناعي في Cloudflare." } }, 503, cors);
    }
    if (!env.AI_RATE_LIMIT || typeof env.AI_RATE_LIMIT.limit !== "function") {
      return json({ error: { message: "لم يتم تفعيل محدد الاستخدام في إعدادات Cloudflare." } }, 503, cors);
    }

    const auth = request.headers.get("Authorization") || "";
    const tokenMatch = /^Bearer\s+(.+)$/i.exec(auth);
    if (!tokenMatch) return json({ error: { message: "سجّل الدخول لاستخدام هذه الخدمة." } }, 401, cors);

    let claims;
    try {
      claims = await verifyFirebaseToken(tokenMatch[1], String(env.FIREBASE_PROJECT_ID).trim());
    } catch (error) {
      return json({ error: { message: error.message || "تعذّر التحقق من الحساب." } }, 401, cors);
    }

    const email = String(claims.email || "").trim().toLowerCase();
    if (!email) return json({ error: { message: "لا يوجد بريد إلكتروني موثّق لهذا الحساب." } }, 403, cors);
    let access;
    try { access = await readAccess(env); }
    catch (error) { return json({ error: { message: "تعذّر قراءة صلاحيات المستخدمين. تأكد من ربط ACCESS_KV." } }, 503, cors); }
    const own = access.users[email] || {};
    const toolVisible = own.ai === undefined ? access.defaults.ai !== false : own.ai === true;
    const aiAllowed = toolVisible && (access.aiMode === "all" || access.aiUsers.includes(email));
    if (!aiAllowed) return json({ error: { message: "هذا الحساب غير مصرح له باستخدام مركز الذكاء الاصطناعي. اطلب من المدير تفعيل الصلاحية." } }, 403, cors);

    try {
      const rate = await env.AI_RATE_LIMIT.limit({ key: String(claims.sub) });
      if (!rate.success) {
        return json({ error: { message: "وصلت إلى الحد المؤقت للطلبات. حاول بعد دقيقة." } }, 429, cors);
      }
    } catch (error) {
      return json({ error: { message: "تعذّر تطبيق حد الاستخدام. أعد المحاولة لاحقاً." } }, 503, cors);
    }

    let data;
    try {
      data = await request.json();
    } catch {
      return json({ error: { message: "صيغة الطلب غير صحيحة." } }, 400, cors);
    }

    const prompt = typeof data.prompt === "string" ? data.prompt : "";
    if (!prompt.trim() || prompt.length > 24000) {
      return json({ error: { message: "النص فارغ أو أطول من الحد المسموح (24 ألف حرف)." } }, 400, cors);
    }

    const images = Array.isArray(data.images) ? data.images : [];
    if (images.length > 10) {
      return json({ error: { message: "عدد الملفات المرفقة أكبر من الحد المسموح." } }, 400, cors);
    }

    const allowedMime = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);
    let totalBase64 = 0;
    const parts = [{ text: prompt }];
    for (const item of images) {
      const mime = String(item && item.mime || "").toLowerCase();
      const b64 = String(item && item.b64 || "");
      if (!allowedMime.has(mime) || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) {
        return json({ error: { message: "نوع الملف أو ترميزه غير مدعوم." } }, 400, cors);
      }
      totalBase64 += b64.length;
      if (totalBase64 > 10 * 1024 * 1024) {
        return json({ error: { message: "حجم المرفقات أكبر من الحد المسموح." } }, 413, cors);
      }
      parts.push({ inline_data: { mime_type: mime, data: b64 } });
    }

    const model = String(env.AI_MODEL || "gemini-3.5-flash-lite").trim();
    const tokenLimit = Math.max(512, Math.min(8192, Number(data.maxOutputTokens) || (images.length ? 8192 : 3072)));
    const generationConfig = {
      temperature: Math.max(0, Math.min(1, Number.isFinite(Number(data.temperature)) ? Number(data.temperature) : 0.2)),
      maxOutputTokens: tokenLimit
    };
    if (data.json === true) generationConfig.responseMimeType = "application/json";

    let geminiResponse;
    try {
      geminiResponse = await fetch(
        "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": env.GEMINI_API_KEY
          },
          body: JSON.stringify({
            contents: [{ role: "user", parts }],
            generationConfig
          })
        }
      );
    } catch {
      return json({ error: { message: "تعذّر الاتصال بخدمة Gemini. تحقق من اتصال الخادم وحاول لاحقاً." } }, 502, cors);
    }

    if (!geminiResponse.ok) {
      const detail = await geminiResponse.text();
      return json({ error: { message: cleanError(detail) } },
        geminiResponse.status === 429 ? 429 : 502, cors);
    }

    let result;
    try {
      result = await geminiResponse.json();
    } catch {
      return json({ error: { message: "وصل رد غير مفهوم من Gemini." } }, 502, cors);
    }

    const candidate = result.candidates && result.candidates[0];
    if (!candidate) {
      const reason = result.promptFeedback && result.promptFeedback.blockReason;
      return json({ error: { message: reason ? "تم حظر الطلب بواسطة سياسات النموذج (" + reason + ")." : "لم يُرجع Gemini نتيجة." } }, 422, cors);
    }
    const text = (candidate.content && candidate.content.parts || [])
      .map(part => typeof part.text === "string" ? part.text : "")
      .join("");
    return json({
      text,
      truncated: candidate.finishReason === "MAX_TOKENS",
      model
    }, 200, cors);
  }
};
