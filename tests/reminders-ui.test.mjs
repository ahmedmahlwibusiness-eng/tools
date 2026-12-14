import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../assets/reminders.js", import.meta.url), "utf8");
const serviceWorker = await readFile(new URL("../sw.js", import.meta.url), "utf8");
const adminHtml = await readFile(new URL("../admin.html", import.meta.url), "utf8");
const adminScript = await readFile(new URL("../assets/admin.js", import.meta.url), "utf8");
const workerSource = await readFile(new URL("../worker/index.js", import.meta.url), "utf8");
const wrangler = await readFile(new URL("../worker/wrangler.toml", import.meta.url), "utf8");
const scrollRule = source.match(/\.tg-reminder-scroll\{([^}]*)\}/);
if (!scrollRule) throw new Error("Reminder panel scroll CSS rule is missing.");

const declarations = scrollRule[1];
for (const required of [
  "pointer-events:none",
  "min-height:0",
  "height:0",
  "flex:1 1 0%",
  "overflow-y:auto",
  "-webkit-overflow-scrolling:touch",
  "touch-action:pan-y",
  "pointer-events:none"
]) {
  if (!declarations.includes(required)) {
    throw new Error("Reminder panel scroll rule is missing: " + required);
  }
}

const panelRule = source.match(/\.tg-reminder-dock\{([^}]*)\}/);
if (!panelRule || !panelRule[1].includes("height:min(52vh,540px)")) {
  throw new Error("Reminder dock does not constrain its height for scrolling.");
}
if (!source.includes('document.addEventListener("wheel", handlePanelWheel')) {
  throw new Error("Reminder panel wheel scrolling with click-through is missing.");
}
if (!source.includes('document.addEventListener("touchmove", handlePanelTouchMove')) {
  throw new Error("Reminder panel touch scrolling with click-through is missing.");
}

const dockRule = source.match(/\.tg-reminder-dock\{([^}]*)\}/);
if (!dockRule || !dockRule[1].includes("pointer-events:none") ||
    !dockRule[1].includes("background:var(--glass-panel-bg") ||
    !dockRule[1].includes("backdrop-filter:blur(2px) saturate(115%)")) {
  throw new Error("The fixed reminder overlay must remain theme-aware, genuinely translucent, lightly blurred, and click-through.");
}
if (!source.includes(".tg-reminder-dock button,.tg-reminder-dock input,.tg-reminder-dock textarea,.tg-reminder-dock select{pointer-events:auto;cursor:pointer}")) {
  throw new Error("Reminder panel controls must remain interactive over the click-through overlay.");
}
if (!source.includes("host.hidden = !(panelOpen || formOpen || total > 0);")) {
  throw new Error("A pending reminder must keep the floating panel visible.");
}
if (!source.includes("if (total === 0) top.appendChild(actionButton(\"×\"")) {
  throw new Error("The pending reminder panel must not offer a close action before reminders are handled.");
}
if (!source.includes("requireInteraction: true")) {
  throw new Error("Fallback desktop notifications should remain visible until user interaction where supported.");
}

console.log("Reminder panel remains translucent, persistent while pending, interactive only on controls, and scrollable with click-through.");

if (!source.includes('fetch(worker + "/api/push/public-key"')) ||
    !source.includes("pushSubscribed = !!subscription;") ||
    !source.includes('keyData.enabled !== true || !keyData.publicKey') ||
    !source.includes('pushSubscribed ? "إزالة اشتراك الإشعارات"')) {
  throw new Error("Background push must verify live Worker readiness and expose removal for stale browser subscriptions.");
}
const initStart = source.indexOf("  async function init() {");
const initEnd = source.indexOf("\n  window.TGReminders", initStart);
const initSource = source.slice(initStart, initEnd);
if (initStart < 0 || initEnd < 0 ||
    !initSource.includes("await refreshPushState();") ||
    initSource.indexOf("await refreshPushState();") > initSource.indexOf("await Promise.all([refreshPublic(), refreshPrivate()]);")) {
  throw new Error("Reminder notification checks must wait for the real background push state to prevent duplicate startup alerts.");
}
console.log("Background push verifies the live VAPID endpoint before disabling local fallback and resolves state before initial reminder polling.");


const productionOrigin = "https://blogger-tools-gemini.ahmedmahlwibusiness.workers.dev";
const previewOrigin = "https://integration-ai-permissions-and-push-blogger-tools-gemini.ahmedmahlwibusiness.workers.dev";
if (!source.includes('"' + productionOrigin + '"')) {
  throw new Error("The exact Production Cloudflare Worker origin is not allowed for Web Push.");
}
if (!source.includes('"' + previewOrigin + '"')) {
  throw new Error("The exact Cloudflare Preview origin is not allowed for Web Push.");
}
if (!source.includes('var PUSH_ORIGINS = [') || !source.includes('var PUSH_PREVIEW_ORIGINS = [')) {
  throw new Error("Web Push must use explicit origin allowlists for Production and Preview.");
}
if (!source.includes("PUSH_ORIGINS.indexOf(location.origin) >= 0 || PUSH_PREVIEW_ORIGINS.indexOf(location.origin) >= 0")) {
  throw new Error("Web Push must match only the explicitly configured Production and Preview origins.");
}
if (!source.includes("return !!pushSiteOrigin() && location.pathname.indexOf(PUSH_SCOPE) === 0;")) {
  throw new Error("Web Push must be limited to the /tools/ path on allowed origins.");
}
if (!source.includes('navigator.serviceWorker.register(pushSiteOrigin() + PUSH_SCOPE + "sw.js"')) {
  throw new Error("The service worker must be registered on the current approved site origin.");
}
if (!serviceWorker.includes("requireInteraction: true")) {
  throw new Error("Push notifications should remain visible until user interaction where supported.");
}
if (!serviceWorker.includes('self.addEventListener("notificationclick"')) {
  throw new Error("Push notifications must keep their click-to-open behavior.");
}
console.log("Web Push is limited to the approved site origins and /tools/ path; notifications remain interactive.");

if (!source.includes("async function resendReminderNotification(item, isPrivate)")) {
  throw new Error("Manual notification resend handler is missing.");
}
if ((source.match(/actionButton\("إعادة إرسال الإشعار"/g) || []).length < 3) {
  throw new Error("Manual resend controls must appear for public reminders, private reminders, and private history.");
}
if (!source.includes("registration.showNotification(title, options)")) {
  throw new Error("Manual resend should use the active service worker when available.");
}
if (!source.includes("new Notification(title, {")) {
  throw new Error("Manual resend must retain a desktop Notification fallback.");
}
if (!source.includes('statusText = "أُعيد إرسال الإشعار إلى هذا الجهاز فقط."')) {
  throw new Error("The UI must clarify that manual resend is local to the current device.");
}
if (!source.includes("renotify: true") || !source.includes("requireInteraction: true")) {
  throw new Error("A manually resent notification should be visible and re-notify where supported.");
}
console.log("Manual resend is available on public and private reminder cards and the completed private history; delivery remains local to the current device.");


// Exercise the exact merge helper from reminders.js. A local deletion tombstone
// must win over an older server copy and must survive repeated cross-device merges.
const mergeStart = source.indexOf("  function mergePrivate(local, remote) {");
const mergeEnd = source.indexOf("\n  async function syncPublicDone", mergeStart);
if (mergeStart < 0 || mergeEnd < 0) {
  throw new Error("Private reminder merge helper could not be located.");
}
const mergeSource = source.slice(mergeStart, mergeEnd).trim();
const mergePrivate = new Function(mergeSource + "\nreturn mergePrivate;")();
const olderServerNote = {
  id: "offline-delete",
  title: "Old server copy",
  text: "This copy must not return",
  updatedAt: "2026-12-08T01:00:00.000Z",
  deleted: false
};
const localTombstone = {
  ...olderServerNote,
  title: "Deleted locally",
  updatedAt: "2026-12-08T02:00:00.000Z",
  deleted: true
};
const afterMerge = mergePrivate([localTombstone], [olderServerNote]);
if (afterMerge.length !== 1 || afterMerge[0].deleted !== true) {
  throw new Error("An offline deletion was overwritten by an older server copy.");
}
const nextDeviceMerge = mergePrivate([], afterMerge);
if (nextDeviceMerge.length !== 1 || nextDeviceMerge[0].deleted !== true) {
  throw new Error("A deletion tombstone did not survive a second device synchronization.");
}
const newerServerEdit = { ...olderServerNote, title: "Newer edit", updatedAt: "2026-12-08T03:00:00.000Z" };
if (mergePrivate([localTombstone], [newerServerEdit])[0].title !== "Newer edit") {
  throw new Error("The latest update did not win the private reminder merge.");
}
const specialIds = mergePrivate([], [
  { id: "__proto__", title: "Prototype-like ID", text: "safe", updatedAt: "2026-12-08T04:00:00.000Z" },
  { id: "constructor", title: "Constructor-like ID", text: "safe", updatedAt: "2026-12-08T03:59:00.000Z" }
]);
if (specialIds.length !== 2) {
  throw new Error("A valid reminder ID was lost during merging.");
}
const tombstoneWrites = (source.match(/deleted: true, updatedAt: new Date/g) || []).length;
if (tombstoneWrites !== 2) {
  throw new Error("Both private delete actions must preserve tombstones for synchronization.");
}
console.log("Private reminder merge preserves deletion tombstones and latest updates.");


// Completed history must exclude deleted records while tombstones remain available for sync.
const historyStart = source.indexOf("  function completedPrivate(items) {");
const historyEnd = source.indexOf("\n  function notify", historyStart);
if (historyStart < 0 || historyEnd < 0) {
  throw new Error("Completed reminder history helper could not be located.");
}
const historySource = source.slice(historyStart, historyEnd).trim();
const completedPrivate = new Function(historySource + "\nreturn completedPrivate;")();
const completedHistory = completedPrivate([
  { id: "done-visible", done: true, deleted: false },
  { id: "done-deleted", done: true, deleted: true },
  { id: "pending", done: false, deleted: false },
  { id: "deleted-pending", done: false, deleted: true }
]);
if (completedHistory.length !== 1 || completedHistory[0].id !== "done-visible") {
  throw new Error("Deleted or pending reminders appeared in completed history.");
}
console.log("Completed reminder history excludes deleted records while retaining tombstones for synchronization.");


if (!source.includes('.tg-reminder-dock select{pointer-events:auto;cursor:pointer}') ||
    !source.includes('makeRepeatSelect("tg-private-repeat"') ||
    !source.includes('actionButton(item.repeatPaused === true ? "استئناف التكرار" : "إيقاف التكرار"') ||
    !source.includes("checkLocalPrivateRepeats()")) {
  throw new Error("Private reminders must support repeat intervals, pause/resume, and an open-page fallback.");
}
if (!adminHtml.includes('id="rem-repeat"') || !adminScript.includes("repeatEveryMinutes=Number($('rem-repeat').value)") ||
    !adminScript.includes("nextNotificationAt=repeatEveryMinutes?")) {
  throw new Error("Public reminder administration must store the selected repeat interval and due time.");
}
if (!workerSource.includes('url.pathname === "/api/push/private-subscribe"') ||
    !workerSource.includes('REMINDER_PRIVATE_PUSH_PREFIX + uidHash + ":"') ||
    !workerSource.includes("async scheduled(controller, env)")) {
  throw new Error("Account-scoped private push subscriptions and the scheduled handler are required.");
}
if (!wrangler.includes('crons = ["* * * * *"]')) {
  throw new Error("The Worker Cron Trigger must check due reminders every minute.");
}
if (!serviceWorker.includes("renotify: true")) {
  throw new Error("Recurring notifications should alert again when the same reminder is resent.");
}
console.log("Public/private repeat interval controls, account-scoped push subscriptions, pause controls, and one-minute Worker scheduling are present.");


// The launcher belongs in the dedicated left header region on all pages.
if (!source.includes('document.querySelector("#chrome .head-reminders")') ||
    !source.includes('launcher.classList.toggle("tg-reminder-in-header", !!headerActions)') ||
    source.includes('var isHome = !!document.getElementById("tool-cards")')) {
  throw new Error("The reminder control must mount in the persistent left header area on every tools page.");
}
console.log("Reminder launcher mounts in the persistent right header area.");
if (!source.includes("inset-inline-start:16px;inset-inline-end:auto;bottom:62px")) {
  throw new Error("Reminder panel must open from the right side with its launcher.");
}
