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
    "Access-Control-Allow-Methods": "POST, OPTIONS",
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
  const now = Math.floor(Date.now() / 1000);
  if (claims.aud !== projectId ||
      claims.iss !== "https://securetoken.google.com/" + projectId ||
      typeof claims.sub !== "string" || !claims.sub ||
      !Number.isFinite(Number(claims.exp)) || Number(claims.exp) <= now ||
      !Number.isFinite(Number(claims.iat)) || Number(claims.iat) > now + 60 ||
      !Number.isFinite(Number(claims.auth_time)) || Number(claims.auth_time) > now + 60) {
    throw new Error("انتهت صلاحية تسجيل الدخول أو لا يخص هذا الموقع.");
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
    if (url.pathname !== "/api/ai" || request.method !== "POST") {
      return json({ error: { message: "المسار غير موجود." } }, 404, cors || {});
    }
    if (!cors) return json({ error: { message: "الموقع غير مدرج ضمن المصادر المسموح بها." } }, 403);

    const contentLength = Number(request.headers.get("Content-Length") || 0);
    if (contentLength > 12 * 1024 * 1024) {
      return json({ error: { message: "حجم الطلب كبير جداً. قلّل حجم الصورة أو الملف." } }, 413, cors);
    }

    if (!env.GEMINI_API_KEY || !env.FIREBASE_PROJECT_ID || !env.AI_ALLOWED_EMAILS) {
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
    if (claims.email_verified !== true) {
      return json({ error: { message: "يجب تأكيد بريدك الإلكتروني في Firebase قبل استخدام هذه الخدمة." } }, 403, cors);
    }
    const allowed = parseAllowlist(env.AI_ALLOWED_EMAILS);
    if (!email || !allowed.has(email)) {
      return json({ error: { message: "هذا الحساب غير مصرّح له باستخدام حصة الذكاء الاصطناعي المشتركة." } }, 403, cors);
    }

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
