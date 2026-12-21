import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL(path, import.meta.url), "utf8");

test("server installer repairs ownership before reading an existing protected server.env", async () => {
  const script = await read("../desktop/server/windows/Install-ToolsCenter.ps1");
  const aclStart = script.indexOf("function Set-ToolsCenterPrivateAcl");
  const dataRootStart = script.indexOf('$dataRoot = Join-Path $env:ProgramData "ToolsCenter"');
  const aclFunction = script.slice(aclStart, dataRootStart);
  assert.ok(aclStart >= 0 && dataRootStart > aclStart);
  assert.match(aclFunction, /takeown\.exe/);
  assert.match(aclFunction, /& \$takeown \/F \$Path \/A \/D Y/);
  assert.match(aclFunction, /icacls\.exe/);
  assert.match(aclFunction, /Get-Acl -LiteralPath \$Path/);
  assert.ok(script.indexOf("Set-ToolsCenterPrivateAcl -Path $envFile") < script.indexOf("Get-Content -LiteralPath $envFile"));
  assert.doesNotMatch(aclFunction, /\/T/);
});

test("Windows first-run wizard validates prerequisites and refuses existing database identities", async () => {
  const script = await read("../desktop/server/windows/Install-ToolsCenter.ps1");
  assert.match(script, /Node\.js 22/);
  assert.ok(script.includes("Get-Command psql.exe"));
  assert.match(script, /datname='tools_center'/);
  assert.match(script, /rolname='tools_center_app'/);
  assert.match(script, /if \(\$hasDatabase -ne \$hasServiceRole\)/);
  assert.match(script, /\$tableCount -gt 0/);
  assert.match(script, /استكمال تثبيت غير مكتمل/);
  assert.match(script, /ALTER ROLE tools_center_app WITH PASSWORD/);
  assert.match(script, /لن يتم حذف قاعدة البيانات/);
  assert.match(script, /TC_CONFIRM_DATABASE/);
  assert.match(script, /TOOLS_CENTER_NEW_DATABASE_ONLY/);
});

test("Windows first-run wizard configures HTTPS and only opens the application port on private/domain profiles", async () => {
  const script = await read("../desktop/server/windows/Install-ToolsCenter.ps1");
  const server = await read("../desktop/server/src/server.mjs");
  assert.match(script, /New-SelfSignedCertificate/);
  assert.match(script, /IPAddress=\$serverIp/);
  assert.match(script, /\$origin = "https:\/\/" \+ \$serverIp/);
  assert.match(script, /Export-PfxCertificate.*-Force/);
  assert.match(script, /Export-Certificate.*-Force/);
  assert.match(script, /\$origin = "https:\/\/" \+ \$serverIp/);
  assert.doesNotMatch(script, /Add-Content -LiteralPath \$hosts/);
  assert.doesNotMatch(script, /System32\\drivers\\etc\\hosts/);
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
  assert.match(trust, /\$uri\.Host -ne \$serverIp/);
  assert.match(trust, /IPAddress\]::TryParse/);
  assert.doesNotMatch(trust, /hostsPath|Add-Content|drivers\\etc\\hosts/);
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

test("server GUI cleanup safely ignores an unset temporary file and preserves the original validation error", async () => {
  const gui = await read("../desktop/server/windows/Install-ToolsCenter-GUI.ps1");
  assert.match(gui, /function Remove-SetupTempFile\(\[string\]\$FilePath\)/);
  assert.match(gui, /IsNullOrWhiteSpace\(\$FilePath\)/);
  assert.match(gui, /Remove-SetupTempFile -FilePath \$script:configPath/);
  assert.match(gui, /IsNullOrWhiteSpace\(\$selectedPsql\)/);
  assert.match(gui, /المسار المحدد ليس ملف psql\.exe صالحاً/);
  assert.doesNotMatch(gui, /Remove-Item -LiteralPath \$script:configPath/);
});

test("server setup safely redirects a non-empty destination to a new sibling folder", async () => {
  const gui = await read("../desktop/server/windows/Install-ToolsCenter-GUI.ps1");
  assert.match(gui, /function Get-SafeInstallRoot\(\[string\]\$RequestedPath\)/);
  assert.match(gui, /Get-ChildItem -LiteralPath \$fullPath -Force/);
  assert.match(gui, /\$folderName \+ "-Installed"/);
  assert.match(gui, /while \(Test-Path -LiteralPath \$candidate\)/);
  assert.match(gui, /المجلد المحدد يحتوي ملفات موجودة/);
  assert.match(gui, /هل تريد استخدام المجلد الجديد/);
  assert.match(gui, /لم يتم تعديل أي ملف في المجلد المحدد/);
  assert.match(gui, /\$pathBox\.Text = \$installRoot/);
});

test("single Windows installer asks for device role and embeds the server payload", async () => {
  const pkg = JSON.parse(await read("../desktop/client/package.json"));
  const workflow = await read("../.github/workflows/desktop-client-build.yml");
  const nsis = await read("../desktop/client/build/installer.nsh");
  assert.equal(pkg.version, "0.1.16");
  assert.equal(pkg.build.nsis.perMachine, true);
  assert.equal(pkg.build.nsis.allowElevation, true);
  assert.equal(pkg.build.nsis.include, "build/installer.nsh");
  assert.equal(pkg.build.win.icon, "build/tools-center.ico");
  assert.equal(pkg.build.nsis.installerIcon, "build/tools-center.ico");
  assert.equal(pkg.build.nsis.uninstallerIcon, "build/tools-center.ico");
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

test("classic supplied installer icon is rebuilt with a validated 256px frame", async () => {
  const iconSource = await read("../desktop/client/build/tools-center-icon.png.b64");
  const iconBuilder = await read("../scripts/Build-ToolsCenterIcon.ps1");
  const workflow = await read("../.github/workflows/desktop-client-build.yml");
  assert.match(iconSource, /^iVBORw0KGgo/);
  assert.match(iconBuilder, /16, 24, 32, 48, 64, 128, 256/);
  assert.match(iconBuilder, /required 256x256 image/);
  assert.match(workflow, /Build and verify 256px Tools Center icon/);
  assert.match(workflow, /Build-ToolsCenterIcon\.ps1/);
  assert.match(workflow, /WIN_CSC_LINK: \$\{\{ secrets\.WIN_CSC_LINK \}\}/);
  assert.match(workflow, /WIN_CSC_KEY_PASSWORD: \$\{\{ secrets\.WIN_CSC_KEY_PASSWORD \}\}/);
});

test("unified installer shows employee onboarding fields only for employee role", async () => {
  const nsis = await read("../desktop/client/build/installer.nsh");
  assert.match(nsis, /NSD_OnClick\} \$TC_SERVER_RADIO TC_RoleSelectionChanged/);
  assert.match(nsis, /NSD_OnClick\} \$TC_CLIENT_RADIO TC_RoleSelectionChanged/);
  assert.match(nsis, /ShowWindow \$TC_ONBOARDING_LABEL \$\{SW_HIDE\}/);
  assert.match(nsis, /ShowWindow \$TC_CLIENT_HINT \$\{SW_HIDE\}/);
  assert.match(nsis, /ShowWindow \$TC_CLIENT_HINT \$\{SW_SHOW\}/);
  assert.match(nsis, /ShowWindow \$TC_ONBOARDING_PATH \$\{SW_HIDE\}/);
  assert.match(nsis, /ShowWindow \$TC_BROWSE_BUTTON \$\{SW_HIDE\}/);
  assert.match(nsis, /ShowWindow \$TC_ONBOARDING_LABEL \$\{SW_SHOW\}/);
  assert.match(nsis, /ShowWindow \$TC_ONBOARDING_PATH \$\{SW_SHOW\}/);
  assert.match(nsis, /ShowWindow \$TC_BROWSE_BUTTON \$\{SW_SHOW\}/);
  assert.match(nsis, /Call TC_RefreshNextButton/);
  assert.match(nsis, /الخادم الرئيسي/);
  assert.match(nsis, /جهاز موظف/);
  assert.ok(nsis.includes('${NSD_SetText} $TC_INSTALL_STATUS'));
  assert.match(nsis, /StrCmp \$TC_ONBOARDING_ZIP "" tc_next_disable/);
});

test("installer role page controls fit above the footer and both browse buttons align with their fields", async () => {
  const nsis = await read("../desktop/client/build/installer.nsh");
  const controls = [...nsis.matchAll(/\$\{NSD_Create(?:Label|RadioButton|Text|Button)\}\s+\S+\s+(\d+)\s+\S+\s+(\d+)u/g)]
    .map(match => ({top: Number(match[1]), height: Number(match[2])}));
  assert.ok(controls.length >= 10);
  assert.ok(Math.max(...controls.map(control => control.top + control.height)) <= 150);
  assert.match(nsis, /1\. نوع التثبيت/);
  assert.match(nsis, /2\. مجلد التثبيت على هذا الجهاز/);
  assert.match(nsis, /3\. حزمة ربط الموظفين ZIP/);
  const textRows = [...nsis.matchAll(/\$\{NSD_CreateText\}\s+0\s+(\d+)\s+77%\s+17u/g)];
  const browseRows = [...nsis.matchAll(/\$\{NSD_CreateButton\}\s+79%\s+(\d+)\s+21%\s+17u/g)];
  assert.equal(textRows.length, 2);
  assert.equal(browseRows.length, 2);
  assert.deepEqual(textRows.map(match => Number(match[1])), [85, 132]);
  assert.deepEqual(browseRows.map(match => Number(match[1])), [85, 132]);
  for (let i = 0; i < 2; i++) {
    const textCenter = Number(textRows[i][1]) + 8.5;
    const buttonCenter = Number(browseRows[i][1]) + 8.5;
    assert.equal(textCenter, buttonCenter);
    assert.ok(Number(textRows[i][1]) + 17 <= 150);
  }
  assert.match(nsis, /NSD_CreateLabel\} 0 104 100% 12u/);
  assert.match(nsis, /NSD_CreateLabel\} 0 118 100% 12u/);
  assert.ok(102 < 104 && 116 < 118 && 130 < 132);
  assert.doesNotMatch(nsis, /TC_PATH_GUIDE|TC_ONBOARDING_NOTE/);
  assert.match(nsis, /TC_CLIENT_HINT/);
  assert.ok(nsis.includes("nsDialogs::SetRTL 1"));
});

test("unified installer requires a valid installation folder before the Next step", async () => {
  const nsis = await read("../desktop/client/build/installer.nsh");
  assert.match(nsis, /nsDialogs::SelectFolderDialog/);
  assert.ok(nsis.includes('CreateDirectory "$TC_INSTALL_DIR"'));
  assert.match(nsis, /مجلد ToolsCenter/);
  assert.match(nsis, /EnableWindow \$TC_NEXT_BUTTON 0/);
  assert.match(nsis, /IfFileExists "\$TC_INSTALL_DIR\\\." 0 tc_next_disable/);
  assert.match(nsis, /اختر مجلد التثبيت أولاً قبل المتابعة/);
  assert.match(nsis, /StrCpy \$INSTDIR "\$TC_INSTALL_DIR"/);
  assert.match(nsis, /-DefaultInstallRoot "\$TC_INSTALL_DIR"/);
});

test("server bundle includes its environment template and safe recovery for an empty partial installation", async () => {
  const builder = await read("../scripts/Build-DesktopServerBundle.ps1");
  const serverInstaller = await read("../desktop/server/windows/Install-ToolsCenterServer.ps1");
  const setup = await read("../desktop/server/windows/Install-ToolsCenter.ps1");
  const workflow = await read("../.github/workflows/desktop-client-build.yml");
  assert.match(builder, /Join-Path \$serverSource "\.env\.example"/);
  assert.match(builder, /Copy-Item -LiteralPath.*\.env\.example.*Destination \$serverTarget/);
  assert.match(serverInstaller, /server\\\.env\.example is missing/);
  assert.match(serverInstaller, /Copy-Item -LiteralPath \$envExample/);
  assert.match(setup, /envExampleSource = Join-Path \$sourceServer "\.env\.example"/);
  assert.match(setup, /استكمال تثبيت غير مكتمل/);
  assert.match(setup, /ALTER ROLE tools_center_app WITH PASSWORD/);
  assert.match(setup, /relkind IN \('r','p','v','m','S','f'\)/);
  assert.match(workflow, /server\\\.env\.example/);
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
