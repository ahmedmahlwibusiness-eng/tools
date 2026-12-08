/* Service worker for tools reminders on GitHub Pages and Cloudflare Worker deployments.
   Scope: /tools/ on the origin where this file is registered. */
self.addEventListener("install", event => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", event => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", event => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; }
  catch { payload = { body: event.data ? event.data.text() : "" }; }
  const title = String(payload.title || "مركز الأدوات الذكية");
  const options = {
    body: String(payload.body || "لديك تنبيه جديد").slice(0, 220),
    tag: String(payload.tag || "tg-public-reminder"),
    renotify: false,
    requireInteraction: true,
    data: { url: String(payload.url || self.registration.scope) },
    badge: "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="black"/></svg>')
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const requested = String(event.notification.data && event.notification.data.url || self.registration.scope);
  event.waitUntil((async () => {
    let target = new URL(requested, self.registration.scope);
    const scope = new URL(self.registration.scope);
    if (target.origin !== scope.origin || !target.pathname.startsWith(scope.pathname)) target = scope;
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      if (client.url.startsWith(scope.origin)) {
        try { await client.navigate(target.href); } catch {}
        await client.focus();
        return;
      }
    }
    await self.clients.openWindow(target.href);
  })());
});
