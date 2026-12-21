import { app, BrowserWindow, dialog, ipcMain } from "electron";
import { createHash, randomUUID } from "node:crypto";
import { hostname } from "node:os";
import { createWriteStream } from "node:fs";
import { readFile, writeFile, mkdir, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const CONFIG_FILE = () => join(app.getPath("userData"), "connection.json");
const SHARED_CONFIG_FILE = () => join(process.env.ProgramData || "C:\\ProgramData", "ToolsCenter", "client-connection.json");
let mainWindow;
let updatePoller = null;
let updateInProgress = false;
let config = { deviceId: randomUUID(), serverUrl: "", pendingUpdate: null };

function normalizeServerUrl(value) {
  if (typeof value !== "string" || value.length > 500) throw new Error("أدخل عنوان الخادم.");
  let url;
  try { url = new URL(value.trim()); } catch { throw new Error("عنوان الخادم غير صالح."); }
  if (url.username || url.password || url.search || url.hash || (url.pathname !== "/" && url.pathname !== "")) {
    throw new Error("أدخل عنوان الخادم فقط دون مسار أو بيانات دخول.");
  }
  const localHosts = new Set(["localhost", "127.0.0.1", "::1"]);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && localHosts.has(url.hostname))) {
    throw new Error("اتصال أجهزة الشبكة يجب أن يستخدم HTTPS. يسمح بـHTTP على هذا الجهاز فقط للتجربة المحلية.");
  }
  if (!url.hostname) throw new Error("اسم الخادم غير موجود.");
  return url.origin;
}

async function sharedServerUrl() {
  try {
    const shared = JSON.parse(await readFile(SHARED_CONFIG_FILE(), "utf8"));
    return typeof shared.serverUrl === "string" && shared.serverUrl.trim()
      ? normalizeServerUrl(shared.serverUrl)
      : "";
  } catch {
    return "";
  }
}

async function loadConfig() {
  const defaultServerUrl = await sharedServerUrl();
  try {
    const parsed = JSON.parse(await readFile(CONFIG_FILE(), "utf8"));
    config = {
      deviceId: typeof parsed.deviceId === "string" && parsed.deviceId.length >= 8 ? parsed.deviceId : randomUUID(),
      serverUrl: parsed.serverUrl ? normalizeServerUrl(parsed.serverUrl) : defaultServerUrl,
      pendingUpdate: parsed.pendingUpdate && typeof parsed.pendingUpdate === "object" ? parsed.pendingUpdate : null
    };
  } catch {
    config = { deviceId: randomUUID(), serverUrl: defaultServerUrl, pendingUpdate: null };
  }
}

async function saveConfig() {
  await mkdir(app.getPath("userData"), { recursive: true });
  await writeFile(CONFIG_FILE(), JSON.stringify(config, null, 2), { mode: 0o600 });
}

async function showConnectionPage(message = "") {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  await mainWindow.loadFile(join(here, "connection.html"));
  if (message) mainWindow.webContents.send("desktop:connection-message", message);
}

async function connectToServer(rawUrl) {
  const serverUrl = normalizeServerUrl(rawUrl);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);
  let response;
  try {
    response = await fetch(serverUrl + "/api/v1/system/health", {
      method: "GET",
      headers: { "accept": "application/json" },
      signal: controller.signal
    });
  } catch {
    throw new Error("تعذر الاتصال بالخادم. تحقق من الشبكة وعنوان الخادم.");
  } finally {
    clearTimeout(timeout);
  }
  if (!response.ok) throw new Error("الخادم لا يستجيب بحالة سليمة (" + response.status + ").");
  const health = await response.json();
  if (health.service !== "tools-center-lan-server" || health.status !== "ok") {
    throw new Error("عنوان الاتصال لا يشير إلى خادم مركز الأدوات المعتمد.");
  }
  config.serverUrl = serverUrl;
  await saveConfig();
  const target = new URL("/desktop/", serverUrl);
  target.searchParams.set("deviceId", config.deviceId);
  target.searchParams.set("deviceName", hostname().slice(0, 100));
  target.searchParams.set("clientVersion", app.getVersion());
  await mainWindow.loadURL(target.toString());
  startUpdateMonitor();
  return { connected: true, serverUrl, deviceId: config.deviceId, version: app.getVersion() };
}

function cookieHeader(cookies) {
  return cookies.map(cookie => cookie.name + "=" + cookie.value).join("; ");
}

async function authenticatedSession() {
  if (!mainWindow || mainWindow.isDestroyed() || !config.serverUrl) return null;
  const cookies = await mainWindow.webContents.session.cookies.get({ url: config.serverUrl });
  const sessionCookie = cookies.find(cookie => cookie.name === "tc_session");
  const csrfCookie = cookies.find(cookie => cookie.name === "tc_csrf");
  if (!sessionCookie || !csrfCookie) return null;
  const headers = { cookie: cookieHeader([sessionCookie]) };
  const response = await fetch(config.serverUrl + "/api/v1/auth/me", { headers, signal: AbortSignal.timeout(8000) });
  if (!response.ok) return null;
  return {
    headers: { cookie: cookieHeader([sessionCookie, csrfCookie]) },
    csrf: csrfCookie.value
  };
}

async function updateApi(path, session, body = null) {
  const headers = {
    ...session.headers,
    origin: config.serverUrl,
    "x-tc-request": "1",
    "x-csrf-token": session.csrf
  };
  const options = { method: body === null ? "GET" : "POST", headers, signal: AbortSignal.timeout(30_000) };
  if (body !== null) {
    headers["content-type"] = "application/json";
    options.body = JSON.stringify(body);
  }
  const response = await fetch(config.serverUrl + path, options);
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}));
    throw new Error(detail.message || "تعذر تنفيذ طلب تحديث البرنامج.");
  }
  return response;
}

async function reportUpdateStatus(session, campaignId, status, details = {}) {
  return updateApi(
    "/api/v1/devices/" + encodeURIComponent(config.deviceId) + "/updates/" + encodeURIComponent(campaignId) + "/status",
    session,
    { status, progress: details.progress ?? 100, error: details.error || null,
      installedVersion: details.installedVersion || null, verifiedSha256: details.verifiedSha256 || null }
  );
}

async function completePendingUpdate(session) {
  const pending = config.pendingUpdate;
  if (!pending) return false;
  try {
    if (app.getVersion() === pending.version) {
      await reportUpdateStatus(session, pending.campaignId, "installed", {
        progress: 100,
        installedVersion: app.getVersion(),
        verifiedSha256: pending.sha256
      });
      config.pendingUpdate = null;
      await saveConfig();
      await rm(pending.installerPath, { force: true }).catch(() => {});
      mainWindow?.webContents.send("desktop:update-complete", pending.version);
      return true;
    }
    if (pending.stage === "downloaded") {
      const file = await stat(pending.installerPath).catch(() => null);
      const offerResponse = await fetch(
        config.serverUrl + "/api/v1/devices/" + encodeURIComponent(config.deviceId) + "/update",
        { headers: session.headers, signal: AbortSignal.timeout(10_000) }
      );
      const offer = offerResponse.ok ? await offerResponse.json() : null;
      if (!offer?.available || offer.campaignId !== pending.campaignId) {
        config.pendingUpdate = null;
        await saveConfig();
        await rm(pending.installerPath, { force: true }).catch(() => {});
        return true;
      }
      if (!file?.isFile()) throw new Error("ملف التحديث المحمّل غير موجود على الجهاز.");
      if (!offer.approved || !["maintenance", "updating"].includes(offer.systemState?.mode)) return false;
      await launchApprovedInstaller(pending.installerPath, pending.campaignId, pending.version, pending.sha256, session);
      return false;
    }
    await reportUpdateStatus(session, pending.campaignId, "failed", {
      progress: 100,
      error: "بدأ تثبيت الإصدار، لكن رقم الإصدار الذي أعيد تشغيله لا يطابق الإصدار المعتمد."
    });
    config.pendingUpdate = null;
    await saveConfig();
    await rm(pending.installerPath, { force: true }).catch(() => {});
    return true;
  } catch (error) {
    console.error("Could not confirm desktop update:", error.message);
    return false;
  }
}

async function downloadInstaller(component, campaignId, session) {
  const url = config.serverUrl + "/api/v1/devices/" + encodeURIComponent(config.deviceId) +
    "/updates/" + encodeURIComponent(campaignId) + "/artifact?component=desktop_client";
  const response = await fetch(url, {
    headers: session.headers,
    signal: AbortSignal.timeout(180_000)
  });
  if (!response.ok || !response.body) throw new Error("تعذر تنزيل مثبت التحديث من الخادم المحلي.");
  const declaredSize = Number(response.headers.get("content-length"));
  const serverDigest = String(response.headers.get("x-content-sha256") || "").toLowerCase();
  if (serverDigest !== component.sha256.toLowerCase()) {
    throw new Error("بصمة الحزمة التي أعلنها الخادم لا تطابق بيان الإصدار.");
  }
  if (declaredSize !== component.sizeBytes || declaredSize > 500 * 1024 * 1024) {
    throw new Error("حجم ملف التحديث لا يطابق بيان الإصدار الموقع.");
  }
  const updatesDirectory = join(app.getPath("userData"), "updates");
  await mkdir(updatesDirectory, { recursive: true });
  const installerPath = join(updatesDirectory, "Tools-Center-" + component.version + ".exe");
  const tempPath = installerPath + "." + randomUUID() + ".part";
  const hash = createHash("sha256");
  let received = 0;
  const meter = new Transform({
    transform(chunk, encoding, callback) {
      received += chunk.length;
      if (received > component.sizeBytes) return callback(new Error("ملف التحديث تجاوز الحجم المحدد."));
      hash.update(chunk);
      callback(null, chunk);
    }
  });
  try {
    await pipeline(Readable.fromWeb(response.body), meter, createWriteStream(tempPath, { flags: "wx" }));
    const info = await stat(tempPath);
    const digest = hash.digest("hex");
    if (info.size !== component.sizeBytes || received !== component.sizeBytes || digest !== component.sha256.toLowerCase()) {
      throw new Error("فشل التحقق من حجم أو بصمة SHA-256 لملف التحديث.");
    }
    await rename(tempPath, installerPath);
    return { installerPath, sha256: digest };
  } catch (error) {
    await rm(tempPath, { force: true }).catch(() => {});
    throw error;
  }
}

async function launchApprovedInstaller(installerPath, campaignId, version, sha256, session) {
  const helperScript = app.isPackaged
    ? join(process.resourcesPath, "updater", "Apply-DesktopUpdate.ps1")
    : join(here, "windows", "Apply-DesktopUpdate.ps1");
  try {
    await stat(helperScript);
  } catch {
    throw new Error("مكوّن تثبيت التحديث غير موجود داخل حزمة البرنامج.");
  }

  config.pendingUpdate = { campaignId, version, sha256, installerPath, stage: "installing", startedAt: new Date().toISOString() };
  await saveConfig();
  await reportUpdateStatus(session, campaignId, "installing", { progress: 100 });

  await dialog.showMessageBox(mainWindow, {
    type: "info",
    title: "تحديث معتمد",
    message: "اعتمد مدير النظام إصداراً جديداً. سيغلق البرنامج لتثبيته ثم يعيد تشغيل نفسه.",
    buttons: ["متابعة"]
  });

  const child = spawn("powershell.exe", [
    "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", helperScript,
    "-InstallerPath", installerPath,
    "-ExpectedSha256", sha256,
    "-ApplicationPath", process.execPath,
    "-OldProcessId", String(process.pid)
  ], { detached: true, windowsHide: true, stdio: "ignore" });
  child.once("error", error => console.error("Could not start the desktop installer helper:", error.message));
  child.unref();
  app.quit();
}

async function checkForApprovedDesktopUpdate() {
  if (updateInProgress || !config.serverUrl || !mainWindow || mainWindow.isDestroyed()) return;
  updateInProgress = true;
  let activeSession = null;
  let activeCampaignId = null;
  try {
    const session = await authenticatedSession();
    if (!session) return;
    activeSession = session;

    if (config.pendingUpdate) {
      const completed = await completePendingUpdate(session);
      if (!completed) return;
    }

    const response = await fetch(
      config.serverUrl + "/api/v1/devices/" + encodeURIComponent(config.deviceId) + "/update",
      { headers: session.headers, signal: AbortSignal.timeout(10_000) }
    );
    if (!response.ok) return;
    const offer = await response.json();
    const allowedMode = ["maintenance", "updating"].includes(offer.systemState?.mode);
    const component = offer.components?.find(item => item.id === "desktop_client");
    if (!offer.available || !offer.approved || !allowedMode || !component) return;
    activeCampaignId = offer.campaignId;
    if (["installed", "failed", "installing"].includes(offer.deviceStatus)) return;
    if (offer.deviceStatus === "downloaded" && config.pendingUpdate?.campaignId === offer.campaignId) {
      await launchApprovedInstaller(config.pendingUpdate.installerPath, offer.campaignId, component.version, component.sha256, session);
      return;
    }
    if (!["offered", "downloading", "deferred"].includes(offer.deviceStatus)) return;

    await reportUpdateStatus(session, offer.campaignId, "downloading", { progress: 0 });
    const downloaded = await downloadInstaller(component, offer.campaignId, session);
    config.pendingUpdate = {
      campaignId: offer.campaignId,
      version: component.version,
      sha256: downloaded.sha256,
      installerPath: downloaded.installerPath,
      stage: "downloaded",
      startedAt: new Date().toISOString()
    };
    await saveConfig();
    await reportUpdateStatus(session, offer.campaignId, "downloaded", { progress: 100 });
    await launchApprovedInstaller(downloaded.installerPath, offer.campaignId, component.version, downloaded.sha256, session);
  } catch (error) {
    console.error("Desktop update check failed:", error.message);
    if (activeSession && activeCampaignId) {
      await reportUpdateStatus(activeSession, activeCampaignId, "failed", {
        progress: 100,
        error: String(error.message || "تعذر تثبيت التحديث").slice(0, 900)
      }).catch(reportError => console.error("Could not report update failure:", reportError.message));
    }
  } finally {
    updateInProgress = false;
  }
}

function startUpdateMonitor() {
  if (updatePoller) clearInterval(updatePoller);
  updatePoller = setInterval(() => checkForApprovedDesktopUpdate().catch(() => {}), 20_000);
  setTimeout(() => checkForApprovedDesktopUpdate().catch(() => {}), 5000);
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 900,
    minWidth: 980,
    minHeight: 680,
    show: false,
    backgroundColor: "#f4f6f9",
    title: "مركز الأدوات",
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(here, "preload.mjs"),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false
    }
  });

  mainWindow.once("ready-to-show", () => mainWindow.show());
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));

  mainWindow.webContents.on("will-navigate", (event, targetUrl) => {
    const trustedConnectionPage = new URL("./connection.html", import.meta.url).href;
    if (targetUrl === trustedConnectionPage) return;
    try {
      const target = new URL(targetUrl);
      const allowed = config.serverUrl && target.origin === config.serverUrl;
      if (!allowed) event.preventDefault();
    } catch {
      event.preventDefault();
    }
  });

  mainWindow.on("closed", () => { mainWindow = null; });
}

ipcMain.handle("desktop:get-config", () => ({
  serverUrl: config.serverUrl,
  deviceId: config.deviceId,
  appVersion: app.getVersion(),
  deviceName: hostname()
}));

ipcMain.handle("desktop:connect", async (_event, value) => {
  try {
    const result = await connectToServer(value);
    return { ok: true, ...result };
  } catch (error) {
    return { ok: false, message: error.message };
  }
});

ipcMain.handle("desktop:forget-server", async () => {
  config.serverUrl = "";
  await saveConfig();
  await showConnectionPage("تم فصل الاتصال بالخادم. بيانات العمل الموجودة على الخادم لم يتم حذفها.");
  return { ok: true };
});

app.whenReady().then(async () => {
  app.setAppUserModelId("com.toolscenter.desktop");
  await loadConfig();
  createWindow();
  if (config.serverUrl) {
    try { await connectToServer(config.serverUrl); }
    catch (error) { await showConnectionPage(error.message); }
  } else {
    await showConnectionPage();
  }
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
