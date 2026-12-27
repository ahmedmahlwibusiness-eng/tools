/* Floating reminders for the Blogger site and member tools.
   Public reminders are visible to everyone. Personal reminders belong only to the
   signed-in Firebase UID; guests keep their own reminders in this browser. */
(function () {
  "use strict";
  if (window.__TGReminderStarted) return;
  window.__TGReminderStarted = true;

  var script = document.currentScript;
  var cfg = window.TGC || (window.TG && window.TG.C) || {};
  var worker = String((script && script.getAttribute("data-worker")) || cfg["رابط خادم الذكاء الاصطناعي"] || cfg["رابط خادم الأدوات"] || "").trim().replace(/\/+$/, "");
  var GUEST_DONE = "tg:reminders:done:guest:v1";
  var GUEST_PRIVATE = "tg:reminders:private:guest:v1";
  var SEEN_PUBLIC = "tg:reminders:seen:public:v2";
  var SEEN_PRIVATE = "tg:reminders:seen:private:v2";
  var PUBLIC_REPEAT_STOPPED = "tg:reminders:repeat-stopped:public:v1";
  var doneKey = GUEST_DONE, privateKey = GUEST_PRIVATE;
  var done = readArraySet(doneKey), privateItems = readItems(privateKey);
  var publicRepeatStopped = readArraySet(PUBLIC_REPEAT_STOPPED);
  var publicItems = [], panelOpen = false, formOpen = false, showHistory = false;
  var editingId = "", statusText = "", host = null, launcher = null, pollTimer = null;
  var syncBusy = false, publicSeen = readArraySet(SEEN_PUBLIC), privateSeen = readArraySet(SEEN_PRIVATE);
  var activeUid = "", currentIdentity = { token: null, uid: "" }, hasAutoOpened = false;
  var panelWheelBound = false, panelTouchBound = false, panelTouchStart = null;
  // Support the canonical GitHub Pages site and the Production Cloudflare Worker site.
  var PUSH_ORIGINS = [
    "https://ahmedmahlwibusiness-eng.github.io",
    "https://blogger-tools-gemini.ahmedmahlwibusiness.workers.dev"
  ];
  var PUSH_PREVIEW_ORIGINS = [
    "https://integration-ai-permissions-and-push-blogger-tools-gemini.ahmedmahlwibusiness.workers.dev"
  ];
  var PUSH_SCOPE = "/tools/";
  var pushEnabled = false, pushSubscribed = false, pushAvailable = false, pushBusy = false;

  function readArraySet(key) {
    try {
      var value = JSON.parse(localStorage.getItem(key) || "[]");
      return new Set(Array.isArray(value) ? value.map(String) : []);
    } catch (e) { return new Set(); }
  }
  function saveArraySet(key, value) {
    try { localStorage.setItem(key, JSON.stringify(Array.from(value).slice(-1500))); } catch (e) {}
  }
  function readItems(key) {
    try {
      var value = JSON.parse(localStorage.getItem(key) || "[]");
      return Array.isArray(value) ? value.filter(function (x) { return x && typeof x === "object"; }) : [];
    } catch (e) { return []; }
  }
  function savePrivateLocal() {
    try { localStorage.setItem(privateKey, JSON.stringify(privateItems.slice(0, 100))); } catch (e) {}
  }
  function el(tag, cls, value) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (value !== undefined) n.textContent = value;
    return n;
  }
  function addStyles() {
    if (document.getElementById("tg-reminder-style")) return;
    var s = el("style");
    s.id = "tg-reminder-style";
    s.textContent = [
      ".tg-reminder-launcher:not(.tg-reminder-in-header){position:fixed;z-index:99990;inset-inline-end:16px;bottom:16px;border:1px solid var(--line,rgba(130,140,160,.38));border-radius:999px;padding:9px 14px;background:var(--glass-panel-bg,color-mix(in srgb,var(--card,#fff) 12%,transparent));color:var(--text,#202534);box-shadow:0 8px 24px rgba(0,0,0,.12);backdrop-filter:blur(2px) saturate(115%);-webkit-backdrop-filter:blur(2px) saturate(115%);font:inherit;font-size:.82rem;font-weight:800;cursor:pointer}",
      ".tg-reminder-launcher .tg-reminder-badge{display:inline-grid;place-items:center;min-width:19px;height:19px;margin-inline-start:5px;padding:0 4px;border-radius:99px;background:var(--c1,#0f766e);color:#fff;font-size:.7rem}",
      ".tg-reminder-dock{position:fixed;z-index:99991;inset-inline-start:16px;inset-inline-end:auto;bottom:62px;width:min(375px,calc(100vw - 32px));height:min(52vh,540px);min-height:min(220px,48vh);max-height:min(52vh,540px);overflow:hidden;display:flex;flex-direction:column;gap:9px;padding:12px;border:1px solid var(--line,rgba(130,140,160,.38));border-radius:17px;background:var(--glass-panel-bg,color-mix(in srgb,var(--card,#fff) 12%,transparent));color:var(--text,#202534);box-shadow:0 14px 38px rgba(0,0,0,.12);backdrop-filter:blur(2px) saturate(115%);-webkit-backdrop-filter:blur(2px) saturate(115%);font:inherit;pointer-events:none} .tg-reminder-dock button,.tg-reminder-dock input,.tg-reminder-dock textarea,.tg-reminder-dock select{pointer-events:auto;cursor:pointer}",
      ".tg-reminder-dock[hidden],.tg-reminder-launcher[hidden]{display:none!important}",
      ".tg-reminder-top{display:flex;align-items:center;justify-content:space-between;gap:8px;font-weight:800;font-size:.88rem}.tg-reminder-close{border:0;background:transparent;color:inherit;border-radius:8px;width:28px;height:28px;font:inherit;font-size:1.15rem;cursor:pointer;pointer-events:auto}.tg-reminder-close:hover{background:color-mix(in srgb,var(--c1,#4338ca) 12%,transparent)}",
      ".tg-reminder-top-title{display:flex;align-items:center;gap:7px}",
      ".tg-reminder-bell{width:29px;height:29px;display:grid;place-items:center;border-radius:10px;background:color-mix(in srgb,var(--c1,#0f766e) 14%,transparent);font-size:16px}",
      ".tg-reminder-count{font-size:.7rem;border-radius:99px;padding:3px 8px;background:color-mix(in srgb,var(--c2,#0d9488) 15%,transparent);color:var(--link,var(--c1,#0f766e));white-space:nowrap}",
      ".tg-reminder-scroll{display:flex;flex:1 1 0%;flex-direction:column;gap:9px;height:0;min-height:0;overflow-x:hidden;overflow-y:auto;overscroll-behavior-y:contain;-webkit-overflow-scrolling:touch;touch-action:pan-y;pointer-events:none;scrollbar-gutter:stable;padding-inline-end:2px}.tg-reminder-group{flex:0 0 auto}",
      ".tg-reminder-group{display:grid;gap:6px}",
      ".tg-reminder-group-title{font-size:.76rem;font-weight:800;color:var(--muted,#657080);padding-inline:2px}",
      ".tg-reminder-card{border:1px solid var(--line,rgba(130,140,160,.3));border-radius:12px;padding:9px 10px;background:var(--glass-panel-card-bg,color-mix(in srgb,var(--card,#fff) 6%,transparent));display:grid;gap:6px}",
      ".tg-reminder-card.important{border-inline-start:4px solid #d97706}",
      ".tg-reminder-card-title{font-weight:800;font-size:.83rem;line-height:1.55}",
      ".tg-reminder-card-text{font-size:.78rem;line-height:1.7;white-space:pre-wrap;overflow-wrap:anywhere}",
      ".tg-reminder-meta{font-size:.68rem;color:var(--muted,#73798a)}",
      ".tg-reminder-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap}",
      ".tg-reminder-done{border:0;border-radius:9px;padding:6px 12px;background:linear-gradient(135deg,var(--c1,#0f766e),var(--c2,#0d9488));color:#fff;font:inherit;font-size:.76rem;font-weight:800;cursor:pointer}",
      ".tg-reminder-secondary{border:1px solid var(--line,rgba(130,140,160,.35));border-radius:9px;padding:5px 9px;background:transparent;color:inherit;font:inherit;font-size:.72rem;cursor:pointer}",
      ".tg-reminder-empty{padding:10px;text-align:center;border:1px dashed var(--line,rgba(130,140,160,.35));border-radius:11px;color:var(--muted,#73798a);font-size:.76rem;line-height:1.7}",
      ".tg-reminder-add{display:flex;align-items:center;justify-content:space-between;gap:8px;padding-top:2px}",
      ".tg-reminder-form{display:grid;gap:7px;border-top:1px solid var(--line,rgba(130,140,160,.3));padding-top:9px}",
      ".tg-reminder-input,.tg-reminder-textarea{width:100%;box-sizing:border-box;border:1px solid var(--line,rgba(130,140,160,.4));border-radius:9px;background:var(--glass-panel-field-bg,color-mix(in srgb,var(--card,#fff) 22%,transparent));color:var(--text,#202534);padding:8px 10px;font:inherit;font-size:.78rem}",
      ".tg-reminder-textarea{min-height:65px;resize:vertical;line-height:1.6}",
      ".tg-reminder-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}",
      ".tg-reminder-status{font-size:.68rem;color:var(--muted,#73798a);line-height:1.6}",
      ".tg-reminder-notify{border:1px solid var(--line,rgba(130,140,160,.35));border-radius:9px;padding:5px 9px;background:transparent;color:inherit;font:inherit;font-size:.7rem;cursor:pointer}",
      ".tg-reminder-push{border:1px solid color-mix(in srgb,var(--c2,#0d9488) 45%,var(--line));border-radius:9px;padding:6px 10px;background:color-mix(in srgb,var(--c2,#0d9488) 9%,transparent);color:inherit;font:inherit;font-size:.72rem;font-weight:800;cursor:pointer}.tg-reminder-push:disabled{opacity:.55;cursor:wait}",
      "@media(max-width:700px){.tg-reminder-launcher:not(.tg-reminder-in-header){inset-inline-end:9px;bottom:calc(5rem + env(safe-area-inset-bottom));padding:9px 12px}.tg-reminder-dock{inset-inline:8px;bottom:calc(8rem + env(safe-area-inset-bottom));width:auto;height:min(48vh,480px);min-height:min(190px,44vh);max-height:48vh;padding:10px;border-radius:14px}}",
      "@media(prefers-reduced-motion:no-preference){.tg-reminder-dock{animation:tgReminderIn .2s ease-out}@keyframes tgReminderIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}}"
    ].join("\n");
    document.head.appendChild(s);
  }
  function authToken() {
    try {
      if (window.TGAuth && typeof window.TGAuth.token === "function") return Promise.resolve(window.TGAuth.token()).catch(function () { return null; });
      if (window.TG && typeof window.TG.getIdToken === "function") return Promise.resolve(window.TG.getIdToken()).catch(function () { return null; });
    } catch (e) {}
    return Promise.resolve(null);
  }
  function uidFromToken(token) {
    try {
      var p = String(token || "").split(".")[1];
      if (!p) return "";
      p = p.replace(/-/g, "+").replace(/_/g, "/");
      p += "=".repeat((4 - p.length % 4) % 4);
      return String(JSON.parse(atob(p)).sub || "");
    } catch (e) { return ""; }
  }
  function headers(token) { return { "Authorization": "Bearer " + token, "Content-Type": "application/json" }; }
  async function identity() {
    var token = await authToken();
    var uid = uidFromToken(token);
    var nextDone = uid ? "tg:reminders:done:user:" + uid : GUEST_DONE;
    var nextPrivate = uid ? "tg:reminders:private:user:" + uid : GUEST_PRIVATE;
    if (nextDone !== doneKey || nextPrivate !== privateKey) {
      doneKey = nextDone;
      privateKey = nextPrivate;
      done = readArraySet(doneKey);
      privateItems = readItems(privateKey);
      activeUid = uid;
      statusText = "";
    }
    currentIdentity = { token: token, uid: uid };
    return currentIdentity;
  }
  function publicId(item) { return String(item.id || "") + ":" + String(item.revision || 1); }
  function privateId(item) { return String(item.id || "") + ":" + String(item.updatedAt || item.createdAt || "1"); }
  function pendingPublic() {
    return publicItems.filter(function (x) { return !done.has(publicId(x)); });
  }
  function pendingPrivate() {
    return privateItems.filter(function (x) { return x && x.done !== true && x.deleted !== true; });
  }
  function completedPrivate(items) {
    return (items || []).filter(function (item) { return item && item.done === true && item.deleted !== true; });
  }
  function notify(title, body, tag) {
    if (pushEnabled && isPushSite()) return;
    if (!("Notification" in window) || Notification.permission !== "granted" || document.visibilityState !== "hidden") return;
    try {
      var n = new Notification(title, { body: String(body || "").slice(0, 180), tag: tag, renotify: false, requireInteraction: true });
      n.onclick = function () { window.focus(); n.close(); };
    } catch (e) {}
  }
  async function resendReminderNotification(item, isPrivate) {
    if (!("Notification" in window)) {
      statusText = "هذا المتصفح لا يدعم إشعارات سطح المكتب.";
      render();
      return;
    }
    try {
      var permission = Notification.permission;
      if (permission !== "granted") permission = await Notification.requestPermission();
      if (permission !== "granted") {
        statusText = "لم يتم منح إذن الإشعارات؛ لم يُرسل أي إشعار.";
        render();
        return;
      }
      var title = String(item.title || (isPrivate ? "تذكير خاص" : "تذكير عام"));
      var body = String(isPrivate ? item.text : item.message || "");
      var tag = "tg-manual-" + (isPrivate ? "private-" : "public-") + String(item.id || "reminder") + "-" + Date.now();
      var options = {
        body: body.slice(0, 180),
        tag: tag,
        renotify: true,
        requireInteraction: true,
        data: { url: location.href }
      };
      var delivered = false;
      if (isPushSite() && "serviceWorker" in navigator) {
        try {
          var registration = await pushRegistration();
          if (!registration) {
            registration = await navigator.serviceWorker.register(pushSiteOrigin() + PUSH_SCOPE + "sw.js", { scope: PUSH_SCOPE });
          }
          if (registration && typeof registration.showNotification === "function") {
            await registration.showNotification(title, options);
            delivered = true;
          }
        } catch (serviceWorkerError) {
          // Fall back to the page Notification API when the service worker is unavailable.
        }
      }
      if (!delivered) {
        var notification = new Notification(title, {
          body: options.body,
          tag: tag,
          renotify: true,
          requireInteraction: true
        });
        notification.onclick = function () { window.focus(); notification.close(); };
      }
      statusText = "أُعيد إرسال الإشعار إلى هذا الجهاز فقط.";
    } catch (error) {
      statusText = error && error.message ? "تعذّر إعادة إرسال الإشعار: " + error.message : "تعذّر إعادة إرسال الإشعار.";
    }
    render();
  }
  function pushSiteOrigin() {
    if (PUSH_ORIGINS.indexOf(location.origin) >= 0 || PUSH_PREVIEW_ORIGINS.indexOf(location.origin) >= 0) return location.origin;
    return "";
  }
  function isPushSite() {
    return !!pushSiteOrigin() && location.pathname.indexOf(PUSH_SCOPE) === 0;
  }
  function base64UrlToBytes(value) {
    var normalized = String(value || "").replace(/-/g, "+").replace(/_/g, "/");
    normalized += "=".repeat((4 - normalized.length % 4) % 4);
    var raw = atob(normalized), out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }
  async function pushRegistration() {
    if (!isPushSite() || !("serviceWorker" in navigator) || !("PushManager" in window)) return null;
    return navigator.serviceWorker.getRegistration(PUSH_SCOPE);
  }
  async function refreshPushState() {
    pushAvailable = isPushSite() && ("serviceWorker" in navigator) && ("PushManager" in window) && ("Notification" in window);
    if (!pushAvailable) { pushEnabled = false; pushSubscribed = false; return; }
    pushEnabled = false;
    try {
      var registration = await pushRegistration();
      var subscription = registration && await registration.pushManager.getSubscription();
      pushSubscribed = !!subscription;
      if (!subscription) return;
      // A browser subscription alone is not proof that the Worker can still send.
      // Verify the live VAPID configuration before suppressing the local fallback.
      var keyResponse = await fetch(worker + "/api/push/public-key", { cache: "no-store" });
      var keyData = await keyResponse.json().catch(function () { return {}; });
      if (!keyResponse.ok || keyData.enabled !== true || !keyData.publicKey) {
        statusText = "يوجد اشتراك إشعارات على هذا الجهاز، لكن خدمة الإرسال بالخادم غير جاهزة. ستعمل التنبيهات المحلية عند تشغيل الصفحة.";
        return;
      }
      pushSubscribed = true;
      pushEnabled = true;
      var who = await identity();
      if (who.token && who.uid) {
        try { await setPrivatePushSubscription("POST", subscription.toJSON(), who.token); } catch (privateError) {
          statusText = "الإشعارات العامة مفعّلة، لكن تعذّر ربط إشعارات التذكيرات الخاصة بهذا الحساب.";
        }
      }
    } catch (e) {
      pushEnabled = false;
      if (pushSubscribed) statusText = "تعذّر التحقق من خدمة إشعارات الخلفية؛ ستُستخدم التنبيهات المحلية أثناء تشغيل الموقع.";
    }
  }
  async function setPushSubscription(method, body) {
    var response = await fetch(worker + "/api/push/subscribe", {
      method: method,
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store"
    });
    var result = await response.json().catch(function () { return {}; });
    if (!response.ok) throw new Error(result.error && result.error.message || "تعذّر تحديث اشتراك الإشعارات.");
    return result;
  }
  async function setPrivatePushSubscription(method, body, token) {
    if (!token) return null;
    var response = await fetch(worker + "/api/push/private-subscribe", {
      method: method,
      headers: headers(token),
      body: body ? JSON.stringify(body) : JSON.stringify({}),
      cache: "no-store"
    });
    var result = await response.json().catch(function () { return {}; });
    if (!response.ok) throw new Error(result.error && result.error.message || "تعذّر ربط إشعارات التذكيرات الخاصة بالحساب.");
    return result;
  }
  async function syncPrivatePushSubscription(subscription) {
    var who = await identity();
    if (!who.token || !who.uid || !subscription) return false;
    await setPrivatePushSubscription("POST", subscription.toJSON(), who.token);
    return true;
  }
  async function enableBackgroundPush() {
    if (pushBusy) return;
    pushBusy = true; statusText = "جارٍ تفعيل إشعارات الخلفية..."; render();
    try {
      if (!pushAvailable) throw new Error("إشعارات الخلفية غير مدعومة في هذا المتصفح أو هذا النطاق.");
      var keyResponse = await fetch(worker + "/api/push/public-key", { cache: "no-store" });
      var keyData = await keyResponse.json().catch(function () { return {}; });
      if (!keyResponse.ok || !keyData.enabled || !keyData.publicKey) {
        throw new Error("خدمة الإشعارات الخلفية لم تُضبط بعد على الخادم.");
      }
      var permission = Notification.permission;
      if (permission !== "granted") permission = await Notification.requestPermission();
      if (permission !== "granted") throw new Error("لم تسمح للمتصفح بإرسال الإشعارات.");
      var registration = await navigator.serviceWorker.register(pushSiteOrigin() + PUSH_SCOPE + "sw.js", { scope: PUSH_SCOPE });
      await navigator.serviceWorker.ready;
      var subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: base64UrlToBytes(keyData.publicKey)
        });
      }
      await setPushSubscription("POST", subscription.toJSON());
      pushEnabled = true;
      var who = await identity();
      if (who.token && who.uid) {
        await setPrivatePushSubscription("POST", subscription.toJSON(), who.token);
        statusText = "تم تفعيل إشعارات الخلفية العامة والخاصة لهذا الحساب ✓";
      } else {
        statusText = "تم تفعيل إشعارات الخلفية العامة. سجّل الدخول لربط إشعارات التذكيرات الخاصة بحسابك.";
      }
    } catch (e) {
      statusText = e && e.message ? e.message : "تعذّر تفعيل إشعارات الخلفية.";
    } finally {
      pushBusy = false; render();
    }
  }
  async function disableBackgroundPush() {
    if (pushBusy) return;
    pushBusy = true; statusText = "جارٍ إيقاف إشعارات الخلفية..."; render();
    try {
      var registration = await pushRegistration();
      var subscription = registration && await registration.pushManager.getSubscription();
      if (subscription) {
        // Always remove the browser subscription, even if server cleanup is temporarily unavailable.
        var cleanupFailed = false;
        try { await setPushSubscription("DELETE", { endpoint: subscription.endpoint }); } catch (publicCleanupError) { cleanupFailed = true; }
        var who = await identity();
        if (who.token && who.uid) {
          try { await setPrivatePushSubscription("DELETE", { endpoint: subscription.endpoint }, who.token); } catch (privateError) { cleanupFailed = true; }
        }
        await subscription.unsubscribe();
        pushSubscribed = false;
        pushEnabled = false;
        statusText = cleanupFailed
          ? "تم إيقاف الإشعارات على هذا الجهاز، لكن تعذّر تنظيف الاشتراك القديم بالكامل من الخادم."
          : "تم إيقاف إشعارات الخلفية لهذا المتصفح.";
      } else {
        pushSubscribed = false;
        pushEnabled = false;
        statusText = "لا يوجد اشتراك إشعارات نشط على هذا الجهاز.";
      }
    } catch (e) {
      statusText = e && e.message ? e.message : "تعذّر إيقاف إشعارات الخلفية.";
    } finally {
      pushBusy = false; render();
    }
  }
  function checkPublicNotifications(items) {
    items.forEach(function (item) {
      var key = publicId(item);
      if (!publicSeen.has(key)) {
        if (document.visibilityState === "hidden") notify(item.title || "تذكير عام", item.message, "tg-public-" + item.id);
        publicSeen.add(key);
      }
    });
    saveArraySet(SEEN_PUBLIC, publicSeen);
  }
  function checkPrivateNotifications(items) {
    items.filter(function (x) { return x && x.done !== true && x.deleted !== true; }).forEach(function (item) {
      var key = privateId(item);
      if (!privateSeen.has(key)) {
        if (document.visibilityState === "hidden") notify(item.title || "تذكير خاص", item.text, "tg-private-" + item.id);
        privateSeen.add(key);
      }
    });
    saveArraySet(SEEN_PRIVATE, privateSeen);
  }
  function mergePrivate(local, remote) {
    // Use Map so every valid note ID, including "__proto__", remains an ordinary key.
    var all = new Map();
    (remote || []).concat(local || []).forEach(function (x) {
      if (!x || !x.id) return;
      var k = String(x.id), old = all.get(k);
      if (!old || String(x.updatedAt || x.createdAt || "") >= String(old.updatedAt || old.createdAt || "")) all.set(k, x);
    });
    return Array.from(all.values())
      .sort(function (a, b) { return String(b.updatedAt || b.createdAt || "").localeCompare(String(a.updatedAt || a.createdAt || "")); })
      .slice(0, 100);
  }
  async function syncPublicDone(force) {
    if (syncBusy || !worker) return;
    syncBusy = true;
    try {
      var who = await identity();
      if (!who.token || !who.uid) return;
      var r = await fetch(worker + "/api/reminders/done", { headers: headers(who.token), cache: "no-store" });
      if (!r.ok) return;
      var data = await r.json();
      (Array.isArray(data.doneKeys) ? data.doneKeys : []).forEach(function (x) { done.add(String(x)); });
      try { localStorage.setItem(doneKey, JSON.stringify(Array.from(done).slice(-1000))); } catch (e) {}
      var saved = await fetch(worker + "/api/reminders/done", {
        method: "PUT", headers: headers(who.token),
        body: JSON.stringify({ doneKeys: Array.from(done).slice(-1000) })
      });
      if (saved.ok) try { localStorage.setItem(doneKey, JSON.stringify(Array.from(done).slice(-1000))); } catch (e) {}
    } catch (e) {
      // Public reminders still work locally if the sync service is temporarily unavailable.
    } finally { syncBusy = false; }
  }
  async function syncPrivate() {
    var who = await identity();
    if (!who.token || !who.uid || !worker) {
      privateItems = readItems(privateKey);
      render();
      return;
    }
    try {
      var response = await fetch(worker + "/api/reminders/notes", { headers: headers(who.token), cache: "no-store" });
      var result = await response.json().catch(function () { return {}; });
      if (!response.ok) throw new Error(result.error && result.error.message || "تعذّر تحميل التذكيرات الخاصة.");
      var remote = Array.isArray(result.notes) ? result.notes : [];
      checkPrivateNotifications(remote);
      privateItems = mergePrivate(privateItems, remote);
      savePrivateLocal();
      var saveResponse = await fetch(worker + "/api/reminders/notes", {
        method: "PUT", headers: headers(who.token),
        body: JSON.stringify({ notes: privateItems })
      });
      var saved = await saveResponse.json().catch(function () { return {}; });
      if (!saveResponse.ok) throw new Error(saved.error && saved.error.message || "تعذّر مزامنة التذكيرات الخاصة.");
      privateItems = Array.isArray(saved.notes) ? saved.notes : privateItems;
      savePrivateLocal();
      statusText = "مزامنة الحساب مفعّلة.";
    } catch (e) {
      statusText = "الملاحظات محفوظة محليًا، وستتم المزامنة عند عودة الاتصال.";
    }
    render();
  }
  async function savePrivate() {
    savePrivateLocal();
    var who = await identity();
    if (!who.token || !who.uid || !worker) {
      statusText = privateItems.some(function (note) { return Number(note.repeatEveryMinutes) > 0 && note.done !== true && note.deleted !== true; })
        ? "حُفظ التذكير في هذا المتصفح فقط. تكرار إشعار التذكيرات الخاصة بعد إغلاق الصفحة يتطلب تسجيل الدخول وتفعيل إشعارات الخلفية."
        : "حُفظ التذكير في هذا المتصفح فقط. سجّل الدخول لمزامنته بين أجهزتك.";
      render();
      return;
    }
    try {
      var response = await fetch(worker + "/api/reminders/notes", {
        method: "PUT", headers: headers(who.token),
        body: JSON.stringify({ notes: privateItems })
      });
      var result = await response.json().catch(function () { return {}; });
      if (!response.ok) throw new Error(result.error && result.error.message || "تعذّر حفظ التذكير.");
      privateItems = Array.isArray(result.notes) ? result.notes : privateItems;
      savePrivateLocal();
      statusText = privateItems.some(function (note) { return Number(note.repeatEveryMinutes) > 0 && note.done !== true && note.deleted !== true; }) && !pushEnabled
        ? "تم حفظ تذكيرك الخاص. فعّل إشعارات الخلفية لتصلك التكرارات عند إغلاق الصفحة."
        : "تم حفظ تذكيرك الخاص في حسابك.";
    } catch (e) {
      statusText = "تعذّر الاتصال بالخادم؛ حُفظت نسخة على هذا الجهاز وستتم محاولة المزامنة لاحقًا.";
    }
    render();
  }
  function repeatLabel(minutes) {
    var value = Number(minutes) || 0;
    var labels = { 5: "كل 5 دقائق", 10: "كل 10 دقائق", 15: "كل 15 دقيقة", 30: "كل 30 دقيقة", 60: "كل ساعة", 180: "كل 3 ساعات", 360: "كل 6 ساعات", 720: "كل 12 ساعة", 1440: "كل 24 ساعة" };
    return labels[value] || "بدون تكرار";
  }
  function makeRepeatSelect(name, value) {
    var select = el("select", "tg-reminder-input");
    select.name = name;
    [
      [0, "إشعار مرة واحدة فقط"],
      [5, "كل 5 دقائق"],
      [10, "كل 10 دقائق"],
      [15, "كل 15 دقيقة"],
      [30, "كل 30 دقيقة"],
      [60, "كل ساعة"],
      [180, "كل 3 ساعات"],
      [360, "كل 6 ساعات"],
      [720, "كل 12 ساعة"],
      [1440, "كل 24 ساعة"]
    ].forEach(function (entry) {
      var option = el("option", "", entry[1]);
      option.value = String(entry[0]);
      select.appendChild(option);
    });
    select.value = String(Number(value) || 0);
    return select;
  }
  async function ackPublicRepeat(item, action) {
    try {
      var registration = await pushRegistration();
      var subscription = registration && await registration.pushManager.getSubscription();
      if (!subscription) return;
      await fetch(worker + "/api/push/ack", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify({ endpoint: subscription.endpoint, reminderKey: publicId(item), action: action }),
        cache: "no-store"
      });
    } catch (error) {}
  }
  function checkLocalPrivateRepeats() {
    if (pushEnabled && isPushSite()) return;
    var now = Date.now(), changed = false;
    privateItems = privateItems.map(function (note) {
      var minutes = Number(note && note.repeatEveryMinutes);
      var due = Date.parse(String(note && note.nextNotificationAt || ""));
      if (!note || note.done === true || note.deleted === true || note.repeatPaused === true ||
          !minutes || !Number.isFinite(due) || due > now) return note;
      notify(note.title || "تذكير خاص", note.text, "tg-private-repeat-" + note.id + "-" + Math.floor(now / 60000));
      changed = true;
      return Object.assign({}, note, {
        nextNotificationAt: new Date(now + minutes * 60000).toISOString(),
        updatedAt: new Date(now).toISOString()
      });
    });
    if (changed) {
      savePrivateLocal();
      if (currentIdentity.token && currentIdentity.uid) savePrivate();
    }
  }
  function togglePrivateRepeat(item) {
    var paused = item.repeatPaused !== true;
    privateItems = privateItems.map(function (note) {
      if (note.id !== item.id) return note;
      var nextAt = paused ? note.nextNotificationAt : new Date(Date.now() + (Number(note.repeatEveryMinutes) || 0) * 60000).toISOString();
      return Object.assign({}, note, { repeatPaused: paused, nextNotificationAt: nextAt, updatedAt: new Date().toISOString() });
    });
    statusText = paused ? "تم إيقاف تكرار هذا التذكير الخاص." : "تم استئناف تكرار هذا التذكير الخاص.";
    render(); savePrivate();
  }
  function ensureUi() {
    addStyles();
    if (!launcher || !launcher.isConnected) launcher = document.querySelector(".tg-reminder-launcher");
    if (!launcher) {
      launcher = el("button", "tg-reminder-launcher", "🔔 التذكيرات");
      launcher.type = "button";
      launcher.addEventListener("click", function () {
        var hasPending = pendingPublic().length + pendingPrivate().length > 0;
        panelOpen = hasPending ? true : !panelOpen;
        render();
      });
    }
    var headerActions = document.querySelector("#chrome .head-reminders");
    launcher.classList.toggle("tg-reminder-in-header", !!headerActions);
    (headerActions || document.body).appendChild(launcher);

    if (!host || !host.isConnected) host = document.querySelector(".tg-reminder-dock");
    if (!host) {
      host = el("aside", "tg-reminder-dock");
      host.setAttribute("role", "region");
      host.setAttribute("aria-label", "التذكيرات العامة والخاصة");
    }
    if (host.parentNode !== document.body) document.body.appendChild(host);
  }
  function actionButton(label, className, callback) {
    var b = el("button", className || "tg-reminder-secondary", label);
    b.type = "button";
    b.addEventListener("click", callback);
    return b;
  }
  function makeCard(item, isPrivate) {
    var card = el("article", "tg-reminder-card" + (!isPrivate && item.priority === "important" ? " important" : ""));
    card.appendChild(el("div", "tg-reminder-card-title", item.title || (isPrivate ? "تذكير خاص" : "تذكير عام")));
    card.appendChild(el("div", "tg-reminder-card-text", isPrivate ? item.text : item.message));
    if (item.expiresAt) {
      var date = new Date(item.expiresAt);
      if (!Number.isNaN(date.getTime())) card.appendChild(el("div", "tg-reminder-meta", "آخر موعد: " + new Intl.DateTimeFormat("ar", { dateStyle: "medium", timeStyle: "short" }).format(date)));
    }
    if (Number(item.repeatEveryMinutes) > 0) {
      var repeatText = isPrivate
        ? (item.repeatPaused === true ? "التكرار متوقف مؤقتًا" : "يتكرر " + repeatLabel(item.repeatEveryMinutes))
        : (publicRepeatStopped.has(publicId(item)) ? "التكرار متوقف على هذا الجهاز" : "يتكرر " + repeatLabel(item.repeatEveryMinutes));
      card.appendChild(el("div", "tg-reminder-meta", repeatText));
    }
    var actions = el("div", "tg-reminder-actions");
    if (isPrivate) {
      actions.appendChild(actionButton("تم", "tg-reminder-done", function () {
        privateItems = privateItems.map(function (n) { return n.id === item.id ? Object.assign({}, n, { done: true, nextNotificationAt: "", updatedAt: new Date().toISOString() }) : n; });
        statusText = "جارٍ حفظ حالة الإنجاز...";
        render(); savePrivate();
      }));
      actions.appendChild(actionButton("إعادة إرسال الإشعار", "tg-reminder-secondary", function () {
        resendReminderNotification(item, true);
      }));
      if (Number(item.repeatEveryMinutes) > 0) {
        actions.appendChild(actionButton(item.repeatPaused === true ? "استئناف التكرار" : "إيقاف التكرار", "tg-reminder-secondary", function () {
          togglePrivateRepeat(item);
        }));
      }
      actions.appendChild(actionButton("تعديل", "tg-reminder-secondary", function () {
        editingId = item.id; formOpen = true; render();
        var title = host.querySelector('[name="tg-private-title"]');
        var body = host.querySelector('[name="tg-private-text"]');
        if (title) { title.value = item.title || ""; title.focus(); }
        if (body) body.value = item.text || "";
        var repeat = host.querySelector('[name="tg-private-repeat"]');
        if (repeat) repeat.value = String(Number(item.repeatEveryMinutes) || 0);
      }));
      actions.appendChild(actionButton("حذف", "tg-reminder-secondary", function () {
        if (!window.confirm("هل تريد حذف هذا التذكير الخاص؟")) return;
        // Keep a tombstone until it has synchronized; otherwise an older server copy can resurrect it.
        privateItems = privateItems.map(function (n) {
          return n.id === item.id ? Object.assign({}, n, { deleted: true, updatedAt: new Date().toISOString() }) : n;
        });
        statusText = "جارٍ حذف التذكير...";
        render(); savePrivate();
      }));
    } else {
      actions.appendChild(actionButton("إعادة إرسال الإشعار", "tg-reminder-secondary", function () {
        resendReminderNotification(item, false);
      }));
      if (Number(item.repeatEveryMinutes) > 0) {
        var publicKey = publicId(item);
        actions.appendChild(actionButton(publicRepeatStopped.has(publicKey) ? "استئناف التكرار" : "إيقاف التكرار", "tg-reminder-secondary", function () {
          var action = publicRepeatStopped.has(publicKey) ? "resume" : "stop";
          if (action === "resume") publicRepeatStopped.delete(publicKey); else publicRepeatStopped.add(publicKey);
          saveArraySet(PUBLIC_REPEAT_STOPPED, publicRepeatStopped);
          statusText = action === "resume" ? "تم استئناف التكرار على هذا الجهاز." : "تم إيقاف التكرار على هذا الجهاز.";
          render(); ackPublicRepeat(item, action);
        }));
      }
      actions.appendChild(actionButton("تم", "tg-reminder-done", function () {
        ackPublicRepeat(item, "done");
        done.add(publicId(item));
        try { localStorage.setItem(doneKey, JSON.stringify(Array.from(done).slice(-1000))); } catch (e) {}
        render(); syncPublicDone(true);
      }));
    }
    card.appendChild(actions);
    return card;
  }
  function renderForm(box) {
    var form = el("form", "tg-reminder-form");
    var title = el("input", "tg-reminder-input");
    title.name = "tg-private-title"; title.type = "text"; title.required = true; title.maxLength = 120;
    title.placeholder = "عنوان التذكير الخاص";
    var textArea = el("textarea", "tg-reminder-textarea");
    textArea.name = "tg-private-text"; textArea.required = true; textArea.maxLength = 3000;
    textArea.placeholder = "اكتب تفاصيل التذكير...";
    var repeatLabelEl = el("label", "tg-reminder-meta", "تكرار الإشعار");
    var repeatSelect = makeRepeatSelect("tg-private-repeat", 0);
    var foot = el("div", "tg-reminder-foot");
    foot.appendChild(actionButton(editingId ? "حفظ التعديل" : "إضافة التذكير", "tg-reminder-done", function () {}));
    var submit = foot.firstChild; submit.type = "submit";
    if (editingId) foot.appendChild(actionButton("إلغاء", "tg-reminder-secondary", function () { editingId = ""; formOpen = false; render(); }));
    form.appendChild(title); form.appendChild(textArea); form.appendChild(repeatLabelEl); form.appendChild(repeatSelect); form.appendChild(foot);
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var t = title.value.trim(), body = textArea.value.trim();
      if (!t || !body) return;
      var now = new Date().toISOString();
      var repeatEveryMinutes = Number(repeatSelect.value) || 0;
      var nextNotificationAt = repeatEveryMinutes ? new Date(Date.now() + repeatEveryMinutes * 60000).toISOString() : "";
      if (editingId) {
        privateItems = privateItems.map(function (n) {
          return n.id === editingId ? Object.assign({}, n, { title: t, text: body, done: false, repeatEveryMinutes: repeatEveryMinutes, repeatPaused: false, nextNotificationAt: nextNotificationAt, updatedAt: now }) : n;
        });
      } else {
        if (privateItems.filter(function (n) { return n.deleted !== true; }).length >= 100) {
          statusText = "الحد الأقصى 100 تذكير خاص. احذف بعض التذكيرات القديمة أولاً.";
          render(); return;
        }
        var id = window.crypto && crypto.randomUUID ? crypto.randomUUID() : ("n" + Date.now() + Math.random().toString(36).slice(2, 9));
        privateItems.unshift({ id: id, title: t, text: body, createdAt: now, updatedAt: now, done: false, deleted: false, repeatEveryMinutes: repeatEveryMinutes, repeatPaused: false, nextNotificationAt: nextNotificationAt });
        privateSeen.add(privateId(privateItems[0]));
        saveArraySet(SEEN_PRIVATE, privateSeen);
      }
      editingId = ""; formOpen = false;
      statusText = repeatEveryMinutes && !currentIdentity.uid
        ? "حُفظ التذكير. التكرار في الخلفية للتذكيرات الخاصة يتطلب تسجيل الدخول وتفعيل إشعارات الخلفية."
        : (repeatEveryMinutes && !pushEnabled ? "حُفظ التذكير. فعّل إشعارات الخلفية لتصلك التذكيرات الخاصة والمتكررة عند إغلاق الصفحة." : "جارٍ حفظ التذكير...");
      render(); savePrivate();
    });
    box.appendChild(form);
  }
  function render() {
    if (!document.body) return;
    ensureUi();
    var p = pendingPublic(), q = pendingPrivate(), total = p.length + q.length;
    launcher.textContent = "🔔 التذكيرات";
    if (total) launcher.appendChild(el("span", "tg-reminder-badge", String(total)));
    launcher.setAttribute("aria-expanded", String(panelOpen || formOpen || total > 0));
    // Keep pending reminders visible until completed or deleted; the transparent launcher remains available otherwise.
    host.hidden = !(panelOpen || formOpen || total > 0);
    if (host.hidden) return;
    host.textContent = "";
    var top = el("div", "tg-reminder-top");
    var label = el("div", "tg-reminder-top-title");
    label.appendChild(el("span", "tg-reminder-bell", "🔔"));
    label.appendChild(el("span", "", "تذكيراتك"));
    top.appendChild(label);
    top.appendChild(el("span", "tg-reminder-count", total + " معلّق"));
    if (total === 0) top.appendChild(actionButton("×", "tg-reminder-close", function () { panelOpen = false; formOpen = false; editingId = ""; render(); }));
    host.appendChild(top);

    var scroll = el("div", "tg-reminder-scroll");
    var publicGroup = el("section", "tg-reminder-group");
    publicGroup.appendChild(el("div", "tg-reminder-group-title", "التذكيرات العامة"));
    if (p.length) p.forEach(function (item) { publicGroup.appendChild(makeCard(item, false)); });
    else publicGroup.appendChild(el("div", "tg-reminder-empty", "لا توجد تذكيرات عامة معلّقة."));
    scroll.appendChild(publicGroup);

    var privateGroup = el("section", "tg-reminder-group");
    privateGroup.appendChild(el("div", "tg-reminder-group-title", "تذكيراتي الخاصة"));
    if (q.length) q.forEach(function (item) { privateGroup.appendChild(makeCard(item, true)); });
    else privateGroup.appendChild(el("div", "tg-reminder-empty", "لا توجد تذكيرات خاصة معلّقة لديك."));
    scroll.appendChild(privateGroup);
    host.appendChild(scroll);

    var addRow = el("div", "tg-reminder-add");
    addRow.appendChild(actionButton(formOpen ? "إخفاء النموذج" : "＋ إضافة تذكير خاص", "tg-reminder-secondary", function () { formOpen = !formOpen; editingId = ""; render(); }));
    addRow.appendChild(actionButton(showHistory ? "إخفاء المنجزة" : "عرض المنجزة", "tg-reminder-secondary", function () { showHistory = !showHistory; render(); }));
    host.appendChild(addRow);
    if (formOpen) renderForm(host);
    if (showHistory) {
      var history = completedPrivate(privateItems);
      var deleted = privateItems.filter(function (n) { return n.deleted === true; });
      var histGroup = el("section", "tg-reminder-group");
      histGroup.appendChild(el("div", "tg-reminder-group-title", "التذكيرات الخاصة المنجزة"));
      if (!history.length) histGroup.appendChild(el("div", "tg-reminder-empty", "لا توجد تذكيرات منجزة."));
      history.forEach(function (item) {
        var row = makeCard(Object.assign({}, item), true);
        row.querySelector(".tg-reminder-card-text").textContent = item.text || "";
        var actionHost = row.querySelector(".tg-reminder-actions");
        if (actionHost) {
          actionHost.textContent = "";
          actionHost.appendChild(actionButton("إعادة التفعيل", "tg-reminder-secondary", function () {
            privateItems = privateItems.map(function (n) { return n.id === item.id ? Object.assign({}, n, { done: false, repeatPaused: false, nextNotificationAt: Number(n.repeatEveryMinutes) > 0 ? new Date(Date.now() + Number(n.repeatEveryMinutes) * 60000).toISOString() : "", updatedAt: new Date().toISOString() }) : n; });
            statusText = "جارٍ إعادة التفعيل..."; render(); savePrivate();
          }));
          actionHost.appendChild(actionButton("إعادة إرسال الإشعار", "tg-reminder-secondary", function () {
            resendReminderNotification(item, true);
          }));
          actionHost.appendChild(actionButton("حذف نهائي", "tg-reminder-secondary", function () {
            if (!window.confirm("حذف هذا التذكير نهائيًا؟")) return;
            // Keep the deletion marker for cross-device synchronization.
            privateItems = privateItems.map(function (n) {
              return n.id === item.id ? Object.assign({}, n, { deleted: true, updatedAt: new Date().toISOString() }) : n;
            });
            render(); savePrivate();
          }));
        }
        histGroup.appendChild(row);
      });
      if (deleted.length) histGroup.appendChild(el("div", "tg-reminder-meta", "تم حذف " + deleted.length + " تذكير سابق."));
      scroll.appendChild(histGroup);
    }
    if (statusText) host.appendChild(el("div", "tg-reminder-status", statusText));
    if (pushAvailable) {
      var pushLabel = pushBusy ? "جارٍ تحديث الإعداد..." :
        (pushEnabled ? "إيقاف إشعارات الخلفية" : (pushSubscribed ? "إزالة اشتراك الإشعارات" : "تفعيل إشعارات الخلفية"));
      host.appendChild(actionButton(pushLabel, "tg-reminder-push", function () {
        if (pushSubscribed) disableBackgroundPush(); else enableBackgroundPush();
      }));
    }
    if ((!isPushSite() || !pushEnabled) && "Notification" in window && Notification.permission === "default") {
      host.appendChild(actionButton("تفعيل إشعارات سطح المكتب أثناء تشغيل الصفحة", "tg-reminder-notify", function () {
        Notification.requestPermission().then(function (permission) {
          statusText = permission === "granted" ? "تم تفعيل إشعارات سطح المكتب." : "لم يتم منح إذن الإشعارات.";
          render();
          if (permission === "granted") {
            try { new Notification("تم تفعيل التذكيرات", { body: "ستصلك تنبيهات عند وصول تذكير جديد ما دامت الصفحة مفتوحة." }); } catch (e) {}
          }
        });
      }));
    } else if ("Notification" in window && Notification.permission === "denied") {
      host.appendChild(el("div", "tg-reminder-status", "إشعارات سطح المكتب محظورة من إعدادات المتصفح."));
    }
  }
  async function refreshPublic() {
    if (!worker) {
      statusText = "رابط خادم التنبيهات غير مضبوط في إعدادات الموقع.";
      render();
      return;
    }
    try {
      var r = await fetch(worker + "/api/reminders", { cache: "no-store", headers: { "Accept": "application/json" } });
      if (!r.ok) throw new Error("HTTP " + r.status);
      var data = await r.json();
      publicItems = Array.isArray(data.reminders) ? data.reminders : [];
      checkPublicNotifications(publicItems);
      render();
      syncPublicDone(false);
    } catch (e) {
      statusText = "تعذّر تحميل التنبيهات العامة من الخادم. تحقق من الاتصال وإعدادات Worker.";
      try { console.warn("TG public reminders request failed:", e); } catch (_) {}
      render();
    }
  }
  async function refreshPrivate() {
    await syncPrivate();
    render();
  }
  function panelScrollElement() {
    return host && host.querySelector(".tg-reminder-scroll");
  }
  function panelScrollAt(x, y, delta) {
    var scroll = panelScrollElement();
    if (!scroll || host.hidden) return false;
    var rect = scroll.getBoundingClientRect();
    if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) return false;
    var limit = scroll.scrollHeight - scroll.clientHeight;
    if (limit <= 0) return false;
    var next = Math.max(0, Math.min(limit, scroll.scrollTop + delta));
    if (next === scroll.scrollTop) return false;
    scroll.scrollTop = next;
    return true;
  }
  function handlePanelWheel(event) {
    if (panelScrollAt(event.clientX, event.clientY, event.deltaY)) event.preventDefault();
  }
  function handlePanelTouchStart(event) {
    panelTouchStart = null;
    if (!event.touches || event.touches.length !== 1) return;
    var touch = event.touches[0], scroll = panelScrollElement();
    if (!scroll || host.hidden) return;
    var rect = scroll.getBoundingClientRect();
    if (touch.clientX < rect.left || touch.clientX > rect.right || touch.clientY < rect.top || touch.clientY > rect.bottom) return;
    panelTouchStart = { y: touch.clientY, top: scroll.scrollTop, scroll: scroll };
  }
  function handlePanelTouchMove(event) {
    if (!panelTouchStart || !event.touches || event.touches.length !== 1) return;
    var delta = panelTouchStart.y - event.touches[0].clientY;
    if (Math.abs(delta) < 5) return;
    var scroll = panelTouchStart.scroll, limit = scroll.scrollHeight - scroll.clientHeight;
    var next = Math.max(0, Math.min(limit, panelTouchStart.top + delta));
    if (next === scroll.scrollTop) return;
    event.preventDefault();
    scroll.scrollTop = next;
  }
  function clearPanelTouch() { panelTouchStart = null; }
  function bindPanelGestures() {
    if (!panelWheelBound) {
      document.addEventListener("wheel", handlePanelWheel, { passive: false, capture: true });
      panelWheelBound = true;
    }
    if (!panelTouchBound) {
      document.addEventListener("touchstart", handlePanelTouchStart, { passive: true, capture: true });
      document.addEventListener("touchmove", handlePanelTouchMove, { passive: false, capture: true });
      document.addEventListener("touchend", clearPanelTouch, { passive: true, capture: true });
      document.addEventListener("touchcancel", clearPanelTouch, { passive: true, capture: true });
      panelTouchBound = true;
    }
  }
  async function init() {
    if (!document.body) return;
    bindPanelGestures();
    ensureUi();
    await identity();
    // Resolve the actual server push state before reminder polling to avoid duplicate notifications on startup.
    await refreshPushState();
    await Promise.all([refreshPublic(), refreshPrivate()]);
    if (!hasAutoOpened) { panelOpen = pendingPublic().length > 0 || pendingPrivate().length > 0; hasAutoOpened = true; }
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(function () { checkLocalPrivateRepeats(); refreshPublic(); refreshPrivate(); }, 30000);
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible") { refreshPublic(); refreshPrivate(); }
    });
    render();
  }
  window.TGReminders = {
    init: init,
    refresh: function () { refreshPublic(); refreshPrivate(); },
    open: function () { panelOpen = true; render(); }
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();