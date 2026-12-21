import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Windows desktop shell uses a secure isolated renderer", async () => {
  const main = await readFile(new URL("../desktop/client/main.mjs", import.meta.url), "utf8");
  const preload = await readFile(new URL("../desktop/client/preload.mjs", import.meta.url), "utf8");
  const pkg = JSON.parse(await readFile(new URL("../desktop/client/package.json", import.meta.url), "utf8"));
  assert.ok(main.includes("contextIsolation: true"));
  assert.ok(main.includes("nodeIntegration: false"));
  assert.ok(main.includes("sandbox: true"));
  assert.ok(main.includes("webSecurity: true"));
  assert.ok(preload.includes('window.location.href === new URL("./connection.html", import.meta.url).href'));
  assert.ok(main.includes('targetUrl === trustedConnectionPage'));
  assert.ok(!main.includes('targetUrl.startsWith("file:")'));
  assert.equal(pkg.build.nsis.deleteAppDataOnUninstall, false);
  assert.ok(pkg.build.win.target.some(item => item.target === "nsis"));
});

test("desktop bootstrap requires HTTPS on the LAN and only permits localhost HTTP", async () => {
  const main = await readFile(new URL("../desktop/client/main.mjs", import.meta.url), "utf8");
  assert.ok(main.includes('url.protocol !== "https:"'));
  assert.ok(main.includes('url.protocol === "http:" && localHosts.has(url.hostname)'));
  assert.ok(main.includes("/api/v1/system/health"));
  assert.ok(main.includes("/desktop/"));
  assert.ok(main.includes("!offer.approved"));
  assert.ok(main.includes('["maintenance", "updating"].includes(offer.systemState?.mode)'));
  assert.ok(main.includes("component.sha256.toLowerCase()"));
  assert.ok(main.includes('" -ExpectedSha256"') || main.includes('" -ExpectedSha256", sha256'));
  const updater = await readFile(new URL("../desktop/client/windows/Apply-DesktopUpdate.ps1", import.meta.url), "utf8");
  assert.ok(updater.includes("Get-FileHash -LiteralPath $InstallerPath -Algorithm SHA256"));
  assert.ok(updater.includes("$actualHash -ne $ExpectedSha256"));
  assert.ok(main.includes('reportUpdateStatus(session, pending.campaignId, "installed"'));
});

test("desktop dashboard ships local scripts and does not depend on CDN resources", async () => {
  const html = await readFile(new URL("../desktop/client/public/index.html", import.meta.url), "utf8");
  const appJs = await readFile(new URL("../desktop/client/public/app.js", import.meta.url), "utf8");
  assert.ok(html.includes('src="/desktop/app.js"'));
  assert.ok(html.includes('href="/desktop/app.css"'));
  assert.ok(!/https?:\/\/[^"' ]+\.(?:js|css)/i.test(html));
  assert.ok(appJs.includes("/api/v1/admin/dashboard"));
  assert.ok(appJs.includes("/api/v1/admin/backups/create"));
  assert.ok(appJs.includes('data-action="server-installed"'));
  assert.ok(appJs.includes('data-action="cancel"'));
});
