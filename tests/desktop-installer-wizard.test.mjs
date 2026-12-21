import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL(path, import.meta.url), "utf8");

test("Windows first-run wizard validates prerequisites and refuses existing database identities", async () => {
  const script = await read("../desktop/server/windows/Install-ToolsCenter.ps1");
  assert.match(script, /Node\.js 22/);
  assert.ok(script.includes("Get-Command psql.exe"));
  assert.match(script, /datname='tools_center'/);
  assert.match(script, /rolname='tools_center_app'/);
  assert.match(script, /if \(\(\$dbExists \| Out-String\)\.Trim\(\) -eq "yes" -or \(\$roleExists \| Out-String\)\.Trim\(\) -eq "yes"\)/);
  assert.match(script, /لن يغير المعالج أي قاعدة أو مستخدم موجود/);
  assert.match(script, /TC_CONFIRM_DATABASE/);
  assert.match(script, /TOOLS_CENTER_NEW_DATABASE_ONLY/);
});

test("Windows first-run wizard configures HTTPS and only opens the application port on private/domain profiles", async () => {
  const script = await read("../desktop/server/windows/Install-ToolsCenter.ps1");
  const server = await read("../desktop/server/src/server.mjs");
  assert.match(script, /New-SelfSignedCertificate/);
  assert.match(script, /Export-PfxCertificate/);
  assert.match(script, /TC_TLS_PFX=/);
  assert.match(script, /-LocalPort 8787 -Action Allow -Profile Domain,Private/);
  assert.match(server, /TC_TLS_PFX/);
  assert.match(server, /createHttpsServer\(\{\s*pfx,/);
});

test("client onboarding trusts the CA and supplies a shared server URL without exposing server credentials", async () => {
  const trust = await read("../desktop/server/windows/Install-ToolsCenterClientTrust.ps1");
  const client = await read("../desktop/client/main.mjs");
  assert.match(trust, /Cert:\\LocalMachine\\Root/);
  assert.match(trust, /client-connection\.json/);
  assert.match(client, /SHARED_CONFIG_FILE/);
  assert.match(client, /sharedServerUrl/);
  assert.match(client, /normalizeServerUrl\(shared\.serverUrl\)/);
  assert.doesNotMatch(trust, /server\.pfx/);
  assert.doesNotMatch(trust, /DATABASE_URL/);
});

test("setup wizard creates the first owner and clears the one-time bootstrap secret", async () => {
  const script = await read("../desktop/server/windows/Install-ToolsCenter.ps1");
  assert.ok(script.includes("INITIAL-OWNER-SETUP.txt"));
  assert.ok(script.includes("/api/v1/setup/owner"));
  assert.ok(script.includes('Read-Host "كلمة مرور المالك (12 حرفاً على الأقل)" -AsSecureString'));
  assert.ok(script.includes('Read-Host "أعد كتابة كلمة المرور للتأكيد" -AsSecureString'));
  assert.ok(script.includes("TC_BOOTSTRAP_SECRET=.*$"));
  assert.match(script, /Remove-Item.*sqlPath/s);
});

test("server installer provides a GUI folder picker and automatic prerequisite detection", async () => {
  const gui = await read("../desktop/server/windows/Install-ToolsCenter-GUI.ps1");
  const launcher = await read("../desktop/server/windows/Start-ToolsCenter-Setup.cmd");
  const script = await read("../desktop/server/windows/Install-ToolsCenter.ps1");
  assert.match(gui, /FolderBrowserDialog/);
  assert.match(gui, /Find-Node/);
  assert.match(gui, /Find-Psql/);
  assert.match(gui, /PostgreSQL/);
  assert.match(gui, /OpenFileDialog/);
  assert.match(gui, /psqlPath = \$psqlPathBox\.Text/);
  assert.match(gui, /Update-PsqlStatus/);
  assert.match(gui, /SOFTWARE\\PostgreSQL\\Installations/);
  assert.match(gui, /Get-CimInstance Win32_Service/);
  assert.match(script, /Find-PsqlPath/);
  assert.match(script, /config\.psqlPath/);
  assert.match(script, /حدد ملف psql\.exe يدوياً/);
  assert.match(script, /SOFTWARE\\PostgreSQL\\Installations/);
  assert.match(script, /Get-CimInstance Win32_Service/);
  assert.match(gui, /Start-Process/);
  assert.match(launcher, /Install-ToolsCenter-GUI\.ps1/);
  assert.match(script, /ConfigFile/);
  assert.match(script, /PGPASSWORD/);
});

test("single Windows installer asks for device role and embeds the server payload", async () => {
  const pkg = JSON.parse(await read("../desktop/client/package.json"));
  const workflow = await read("../.github/workflows/desktop-client-build.yml");
  const nsis = await read("../desktop/client/build/installer.nsh");
  assert.equal(pkg.version, "0.1.6");
  assert.equal(pkg.build.nsis.include, "build/installer.nsh");
  assert.match(nsis, /Page custom TC_RolePageCreate TC_RolePageLeave/);
  assert.match(nsis, /StrCpy \$TC_ROLE "server"/);
  assert.match(nsis, /StrCpy \$TC_ROLE "client"/);
  assert.match(nsis, /Tools-Center-Server\.zip/);
  assert.match(nsis, /Install-ToolsCenterClientTrust\.ps1/);
  assert.match(nsis, /\$\{isUpdated\}/);
  assert.match(workflow, /Build server payload embedded in the unified installer/);
  assert.match(workflow, /Tools-Center-Server\.zip/);
  assert.doesNotMatch(workflow, /Upload central server bundle/);
});

test("unified installer shows employee onboarding fields only for employee role", async () => {
  const nsis = await read("../desktop/client/build/installer.nsh");
  assert.match(nsis, /NSD_OnClick\} \$TC_SERVER_RADIO TC_RoleSelectionChanged/);
  assert.match(nsis, /NSD_OnClick\} \$TC_CLIENT_RADIO TC_RoleSelectionChanged/);
  assert.match(nsis, /ShowWindow \$TC_ONBOARDING_LABEL \$\{SW_HIDE\}/);
  assert.match(nsis, /ShowWindow \$TC_ONBOARDING_PATH \$\{SW_HIDE\}/);
  assert.match(nsis, /ShowWindow \$TC_BROWSE_BUTTON \$\{SW_HIDE\}/);
  assert.match(nsis, /ShowWindow \$TC_ONBOARDING_LABEL \$\{SW_SHOW\}/);
  assert.match(nsis, /ShowWindow \$TC_ONBOARDING_PATH \$\{SW_SHOW\}/);
  assert.match(nsis, /ShowWindow \$TC_BROWSE_BUTTON \$\{SW_SHOW\}/);
  assert.match(nsis, /Call TC_RefreshNextButton/);
  assert.match(nsis, /StrCmp \$TC_ONBOARDING_ZIP "" tc_next_disable/);
});

test("unified installer requires a valid installation folder before the Next step", async () => {
  const nsis = await read("../desktop/client/build/installer.nsh");
  assert.match(nsis, /nsDialogs::SelectFolderDialog/);
  assert.match(nsis, /EnableWindow \$TC_NEXT_BUTTON 0/);
  assert.match(nsis, /IfFileExists "\$TC_INSTALL_DIR\\\." 0 tc_next_disable/);
  assert.match(nsis, /اختر مجلد التثبيت أولاً قبل المتابعة/);
  assert.match(nsis, /StrCpy \$INSTDIR "\$TC_INSTALL_DIR"/);
  assert.match(nsis, /-DefaultInstallRoot "\$TC_INSTALL_DIR"/);
});

test("installer ZIP extraction rejects traversal paths and oversized payloads", async () => {
  const helper = await read("../desktop/client/windows/Expand-ToolsCenterZip.ps1");
  assert.match(helper, /ZipFile\]::OpenRead/);
  assert.match(helper, /CreateNew/);
  assert.match(helper, /500MB/);
  assert.match(helper, /150MB/);
  assert.match(helper, /ToolsCenter-Zip-Extraction\.log/);
  assert.match(helper, /StartsWith\(\$rootPrefix/);
  assert.match(helper, /CreateNew/);
  assert.doesNotMatch(helper, /[^\x00-\x7F]/);
  assert.doesNotMatch(helper, /Expand-Archive/);

  const bundleBuilder = await read("../scripts/Build-DesktopServerBundle.ps1");
  assert.match(bundleBuilder, /UTF8Encoding\(\$true\)/);
  assert.match(bundleBuilder, /Get-ChildItem.*\.ps1.*Recurse/);
});

test("employee onboarding can elevate once and wait for trusted local setup", async () => {
  const trust = await read("../desktop/server/windows/Install-ToolsCenterClientTrust.ps1");
  assert.match(trust, /Start-Process/);
  assert.match(trust, /-Verb RunAs -Wait -PassThru/);
  const gui = await read("../desktop/server/windows/Install-ToolsCenter-GUI.ps1");
  assert.match(gui, /-DefaultInstallRoot/);
  assert.match(gui, /-Verb RunAs -Wait -PassThru/);
});
