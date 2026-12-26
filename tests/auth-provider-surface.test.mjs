import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const core = await readFile(new URL('../assets/core.js', import.meta.url), 'utf8');
const toolsCss = await readFile(new URL('../assets/tools.css', import.meta.url), 'utf8');
const toolScript = await readFile(new URL('../assets/tools.js', import.meta.url), 'utf8');
const reminders = await readFile(new URL('../assets/reminders.js', import.meta.url), 'utf8');
const tasks = await readFile(new URL('../assets/tasks.js', import.meta.url), 'utf8');
const appearanceCss = await readFile(new URL('../assets/appearance-panel.css', import.meta.url), 'utf8');
const loginPage = await readFile(new URL('../login.html', import.meta.url), 'utf8');
const memberStatusPage = await readFile(new URL('../member-status.html', import.meta.url), 'utf8');
const homePage = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const ownerRecoveryPage = await readFile(new URL('../owner-password-recovery.html', import.meta.url), 'utf8');
const adminPage = await readFile(new URL('../admin.html', import.meta.url), 'utf8');
const adminScript = await readFile(new URL('../assets/admin.js', import.meta.url), 'utf8');

test('primary owner can recover by a verified Gmail address without using Firebase password reset', () => {
  assert.ok(core.includes("href:'owner-password-recovery.html'"));
  assert.ok(core.includes("href:'admin-recovery.html'"));
  assert.ok(ownerRecoveryPage.includes('/api/auth/internal/owner-recovery/request'));
  assert.ok(ownerRecoveryPage.includes('/api/auth/internal/owner-recovery/reset'));
  assert.ok(ownerRecoveryPage.includes('history.replaceState'));
  assert.ok(adminPage.includes('id="owner-recovery-email-panel"'));
  assert.ok(adminPage.includes('data-admin-panel="requests"'));
  assert.ok(adminPage.includes('id="internal-user-requests-panel"'));
  assert.ok(adminScript.includes('/api/admin/internal-user-requests/approve'));
  assert.ok(adminScript.includes('/api/admin/internal-user-requests/reject'));
  assert.ok(adminScript.includes('/api/auth/internal/owner-recovery/email/start'));
  assert.ok(adminScript.includes('/api/auth/internal/owner-recovery/email/confirm'));
});

test('members and internal administrators have separate login methods', () => {
  assert.ok(core.includes("signInWithEmailAndPassword(email,memberPassword.value)"));
  assert.ok(core.includes("memberProviderLogin().then(function(user){return completeMemberSignIn(user)})"));
  assert.ok(core.includes("sendPasswordResetEmail(email)"));
  assert.ok(core.includes("البريد الإلكتروني غير مؤكد"));
  assert.ok(core.includes("createUserWithEmailAndPassword(email,memberRegisterPassword.value)"));
  assert.ok(core.includes("/api/member/request"));
  assert.ok(core.includes("/api/member/track"));
  assert.ok(core.includes("/api/auth/internal/login"));
  assert.ok(core.includes("/api/auth/internal/reset"));
  assert.ok(core.includes("/api/auth/internal/change-password"));
  assert.match(core, /هذا المسار مخصص للمستخدمين الداخليين/);
  assert.match(core, /دخول الأعضاء/);
  assert.match(core, /دخول المستخدمين المحليين/);
  assert.ok(core.includes("loginQuery.get('mode')==='admin'"));
  assert.ok(core.includes("loginQuery.get('next')==='admin'"));
  assert.ok(core.includes("طلب حساب جديد"));
  assert.ok(core.includes("التسجيل بالبريد"));
  assert.ok(core.includes("طلب مستخدم محلي"));
  assert.ok(core.includes("/api/auth/internal/request"));
  assert.ok(core.includes("memberRegisterJobTitle"));
  assert.ok(core.includes("localRequestJobTitle"));
  assert.ok(core.includes("ملفي الشخصي"));
  assert.ok(core.includes("/api/account/profile"));
  assert.ok(core.includes("member-status.html"));
  assert.ok(core.includes("unlink(id)"));
  assert.ok(memberStatusPage.includes("/api/member/status"));
  assert.ok(memberStatusPage.includes("Persistence.NONE"));
  assert.ok(core.includes('selectLoginMode(requestedLoginMode)'));
});

test('hidden recovery fields do not block the active admin form and connection errors are visible', () => {
  const start = core.indexOf("var mode='login',msg=");
  const end = core.indexOf("slot.appendChild(layout);", start);
  assert.ok(start >= 0 && end > start, 'login mode block is present');
  assert.match(core.slice(start, end), /'class':'auth-login-panel',novalidate:true,onsubmit/);
  assert.ok(core.includes('تعذّر الاتصال بخادم تسجيل الدخول'));
});

test('password fields provide accessible show/hide controls and logout returns to login', async () => {
  const css = await readFile(new URL('../assets/tools.css', import.meta.url), 'utf8');
  const page = await readFile(new URL('../login.html', import.meta.url), 'utf8');
  assert.ok(core.includes('function passwordField(title,input)'));
  assert.ok(core.includes("passwordField('كلمة المرور',password)"));
  assert.ok(core.includes("passwordField('كلمة المرور الجديدة',newPassword)"));
  assert.ok(core.includes("passwordField('تأكيد كلمة المرور',confirmPassword)"));
  assert.ok(core.includes("aria-label':'إظهار كلمة المرور"));
  assert.ok(core.includes("toggle.setAttribute('aria-label',label)"));
  assert.ok(core.includes('toggle.appendChild(passwordEye(!visible))'));
  assert.ok(core.includes('passwordEye(true)]'));
  assert.ok(css.includes('.auth-password-toggle{'));
  assert.ok(css.includes('.auth-password-toggle:focus-visible'));
  assert.ok(core.includes('location.href=LOGIN_URL'));
  assert.match(page,/assets\/core\.js\?v=\d+/);
  assert.match(page,/assets\/tools\.css\?v=\d+/);
  assert.ok(core.includes("'class':'auth-entry-content'"));
  assert.ok(toolsCss.includes('.auth-entry-content{'));
  assert.ok(toolsCss.includes('overflow:visible;overscroll-behavior:auto'));
  assert.ok(!toolsCss.includes('overflow-y:auto;overscroll-behavior-y:contain'));
  assert.ok(toolsCss.includes('.auth-entry-layout>.auth-entry-visual,\n  .auth-entry-layout>.auth-entry-benefits'));
  assert.ok(toolsCss.includes('height:440px;\n    min-height:440px;\n    max-height:440px'));
});

test('homepage omits the processing/account notice and global footer shows blog copyright', () => {
  assert.ok(!homePage.includes('معظم المعالجة تتم داخل متصفحك'));
  assert.ok(core.includes("text:'جميع الحقوق محفوظة © مدونة تطوير الذات وتنمية المهارات'"));
  assert.ok(!core.includes('footer-notice'));
  assert.ok(toolsCss.includes('.footer-copyright{'));
  assert.ok(toolsCss.includes('.footer-copyright{grid-column:1;grid-row:2;max-width:100%;font-size:.78rem}'));
});

test('tools appearance matches Blogger theme palettes, typography, and saved preferences', () => {
  const css = toolsCss;
  const presets = ['growth','emerald','sand','royal','rose','ocean'];
  const fonts = ['Tajawal','Cairo','Almarai','Noto Kufi Arabic','Amiri','Lalezar','Alexandria','Reem Kufi','Markazi Text','El Messiri','Changa'];
  assert.ok(core.includes('localStorage') || core.includes("store.get('prefs'"));
  assert.ok(core.includes('function readAppearancePrefs()'));
  assert.ok(core.includes('function applyAppearance()'));
  assert.ok(core.includes('backgroundMode'));
  assert.ok(core.includes('data-preset'));
  assert.ok(core.includes('خط العناوين'));
  assert.ok(core.includes('تباعد الأسطر'));
  presets.forEach(name => assert.ok(css.includes('data-preset='+name) || core.includes(name), 'missing Blogger preset '+name));
  fonts.forEach(name => assert.ok(core.includes(name), 'missing Arabic font '+name));
});
test('internal sessions use server-issued tokens and bypass Firebase member tracking', () => {
  assert.ok(core.includes('session.internal===true&&session.token'));
  assert.ok(core.includes('if(session&&session.internal===true)return Promise.resolve();'));
  assert.ok(core.includes("/api/auth/internal/logout"));
  assert.ok(!core.includes('recordMember(session.id)'));
});

test('the main owner can issue a one-time recovery code for the protected owner account', async () => {
  const admin = await readFile(new URL('../assets/admin.js', import.meta.url), 'utf8');
  const worker = await readFile(new URL('../worker/index.js', import.meta.url), 'utf8');
  assert.ok(core.includes("function canResetOwnerAccount(){return !(session&&session.internal===true&&session.role!=='owner')}"));
  assert.ok(core.includes("canResetOwnerAccount:canResetOwnerAccount"));
  assert.ok(admin.includes("var canResetOwner=window.TG&&typeof TG.canResetOwnerAccount==='function'&&TG.canResetOwnerAccount();"));
  assert.ok(admin.includes("if(!user.deletionPending&&(user.role==='user'||adminContext&&adminContext.canManageMemberPermissions)&&(user.role!=='owner'||canResetOwner)){"));
  assert.ok(worker.includes('if (user.role === "owner" && auth.internal === true && auth.role !== "owner")'));
});

test('admin UI keeps owner replacement visible and explains permission state', async () => {
  const admin = await readFile(new URL('../assets/admin.js', import.meta.url), 'utf8');
  const page = await readFile(new URL('../admin.html', import.meta.url), 'utf8');
  assert.ok(admin.includes("canReplaceOwner=result.canReplaceOwner===true;"));
  assert.ok(admin.includes("$('owner-replacement-box').hidden=!(adminContext&&(adminContext.isOwner||canReplaceOwner));"));
  assert.ok(admin.includes("$('owner-replacement-locked').hidden=canReplaceOwner;"));
  assert.ok(admin.includes("request('/api/admin/internal-users/replace-owner','POST'"));
  assert.ok(page.includes('id="replacement-owner-current-username"'));
  assert.ok(page.includes('id="owner-replacement-locked"'));
  assert.ok(page.includes('value="مدير_النظام"'));
  assert.ok(page.includes('value="مدير النظام"'));
});


test('floating appearance and reminder panels use shared theme-aware glass surfaces', () => {
  assert.ok(toolsCss.includes('--glass-panel-bg:color-mix(in srgb,var(--card) 12%,transparent)'));
  assert.ok(toolsCss.includes('--glass-panel-card-bg:color-mix(in srgb,var(--card) 6%,transparent)'));
  assert.ok(toolsCss.includes('--glass-panel-bg:color-mix(in srgb,var(--card) 18%,transparent)'));
  assert.ok(toolsCss.includes('.appearance-panel{'));
  assert.ok(toolsCss.includes('background:var(--glass-panel-bg,var(--card))'));
  assert.ok(appearanceCss.includes('backdrop-filter:blur(2px) saturate(115%)'));
  assert.ok(toolsCss.includes('html[data-theme=dark]{'));
  assert.ok(appearanceCss.includes('background:color-mix(in srgb,var(--card) 12%,transparent)!important'));
  assert.ok(appearanceCss.includes('background:color-mix(in srgb,var(--card) 6%,transparent)!important'));
  assert.ok(tasks.includes('var(--glass-panel-bg'));
  assert.ok(tasks.includes('var(--glass-panel-card-bg'));
  assert.ok(tasks.includes('var(--glass-panel-field-bg'));
  assert.ok(core.includes("tasks.js?v=1"));
  assert.ok(core.includes("assets/appearance-panel.css?v=6"));
});


test('persistent header separates reminders, centered brand, and account controls', () => {
  assert.ok(core.includes("var reminderSide=el('div',{'class':'head-reminders','id':'head-reminders','aria-label':'البحث والمدونة والمتصلون والتذكيرات والإشعارات'},[homeSearchToggle,blog,communications,onlineButton,notifications])"));
  assert.ok(core.includes("var brand=el(here==='index.html'||here===''?'h1':'div'"));
  assert.ok(core.includes("var homeSearchToggle=null"));
  assert.ok(core.includes("id:'home-search-panel'"), "legacy search panel builder remains available but is not mounted on the new home");
  assert.ok(homePage.includes('id="tool-search-input"'));
  assert.match(homePage,/assets\/core\.js\?v=\d+/);
  assert.match(homePage,/assets\/tools\.css\?v=\d+/);
  assert.ok(!homePage.includes('class="tool-search"'));
  assert.ok(core.includes("[reminderSide,brand,acts]"));
  assert.ok(core.includes("[acct,settings,backTools]"));
  assert.ok(core.includes("blog,communications,onlineButton,notifications"));
  assert.ok(core.includes("id:'app-notifications-toggle'"));
  assert.ok(core.includes("notifications.js?v=3"));
  assert.ok(core.includes("المدونة والمتصلون والتذكيرات"));
  assert.ok(!core.includes("[acct,blog,settings,backTools]"));
  assert.ok(core.includes("id:'settings-btn'"));
  assert.ok(core.includes("id:'acct-btn'"));
  assert.ok(core.includes("class':'footer-about'"));
  assert.ok(core.includes("class':'wrap site-foot-row'"));
  assert.ok(core.includes("function paintNav(){return;}"));
  assert.ok(core.includes("var card=item.accessible?el('a'"));
  assert.ok(core.includes("'class':'tool-card tool-card-locked'"));
  assert.ok(core.includes("tool-card-badge beta"));
  assert.ok(core.includes("عرض معاينة الإصدار التجريبي"));
  assert.ok(!core.includes("'class':'tools-nav','id':'tools-nav'"));
  assert.ok(homePage.includes('<h1 id="workspace-title">مساحة عملك المتكاملة</h1>'));
  assert.ok(homePage.includes('class="wrap tools-home enterprise-home"'));
  assert.ok(toolsCss.includes('position:sticky'));
  assert.ok(toolsCss.includes('position:relative!important;'));
  assert.ok(toolsCss.includes('width:100vw!important;'));
  assert.ok(toolsCss.includes('left:50%!important;'));
  assert.ok(toolsCss.includes('translate(-50%,-50%)!important;'));
  assert.ok(toolsCss.includes('left:clamp(12px,2vw,32px)!important;'));
  assert.ok(toolsCss.includes('right:clamp(12px,2vw,32px)!important;'));
  assert.ok(toolsCss.includes('.site-head .head-row>.head-acts{\n grid-column:1;\n grid-row:1;\n justify-self:start;'));
  assert.ok(toolsCss.includes('.site-head .head-row>.head-reminders{\n grid-column:3;\n grid-row:1;\n justify-self:end;'));
  assert.ok(toolsCss.includes('grid-template-areas:"left brand right"'));
  assert.ok(toolsCss.includes(".head-reminders>.btn-nav-blog{"));
  assert.ok(core.includes("var communications=loggedIn()?el('a'"));
  assert.ok(core.includes("[homeSearchToggle,blog,communications,onlineButton,notifications]"));
  assert.ok(toolsCss.includes(".head-reminders>.btn-nav-communications{"));
  assert.ok(toolsCss.includes("direction:ltr!important;"));
  assert.ok(toolsCss.includes(".head-reminders>.btn-nav-blog .btn-label{display:none}"));
  assert.ok(toolsCss.includes('.head-reminders .tg-reminder-launcher{'));
  assert.ok(toolsCss.includes('grid-area:right;'));
  assert.ok(toolsCss.includes('grid-area:left;'));
  assert.match(toolsCss, /\.site-head \.head-row>\.head-acts\{\s*grid-column:1;/);
  assert.match(toolsCss, /\.site-head \.head-row>\.site-brand-heading\{\s*grid-column:2;/);
  assert.match(toolsCss, /\.site-head \.head-row>\.head-reminders\{\s*grid-column:3;/);
  assert.ok(toolsCss.includes('.footer-about{'));
  assert.ok(toolsCss.includes('.appearance-panel{'));
  assert.ok(appearanceCss.includes('.settings-security-message{'));
  assert.ok(reminders.includes('document.querySelector("#chrome .head-reminders")'));
  assert.ok(!reminders.includes('var isHome = !!document.getElementById("tool-cards")'));
});
test('floating settings combine member password reset, internal password change, and appearance', () => {
  assert.ok(core.includes('section("الحساب وكلمة المرور"'));
  assert.ok(core.includes('auth.sendPasswordResetEmail(memberEmail)'));
  assert.ok(core.includes('/api/auth/internal/change-password'));
  assert.ok(core.includes('id:"appearance-panel"'));
  assert.ok(core.includes('text:"الإعدادات"'));
  assert.ok(core.includes('appearance-panel.css?v=6'));
  assert.ok(core.includes("id:'settings-btn'"));
  assert.ok(toolsCss.includes('.appearance-panel{'));
});




test('tool pages provide a visible return-to-tools link in the header', () => {
  assert.ok(core.includes("'budget.html','budget-reports.html','chat.html','whiteboard.html','certificate-designer.html','account-tree.html','academy.html','transfer-memos.html','overtime.html','overtime-beta.html','forms-center.html','team-tasks.html','employee-goals.html','custody.html'].indexOf(here)>=0;"));
  assert.ok(core.includes("var backTools=isToolPage?el('a',{'class':'btn btn-back-tools',href:'./'"));
  assert.ok(core.includes("title:'العودة إلى قائمة الأدوات'"));
  assert.ok(core.includes("text:'العودة إلى الأدوات'"));
  assert.ok(core.includes("'chat.html'"));
  assert.ok(core.includes("[acct,settings,backTools]"));
  assert.ok(core.includes("[homeSearchToggle,blog,communications,onlineButton,notifications]") || core.includes("[blog,communications,onlineButton,notifications]"));
  assert.ok(toolsCss.includes('.head-acts .btn-back-tools{'));
});


test('floating settings panel opens on the left with the account/settings controls', () => {
  assert.ok(toolsCss.includes('.appearance-panel{\n left:clamp(12px,2vw,32px)!important;\n right:auto!important;\n inset-inline-end:auto!important;'));
  assert.ok(toolsCss.includes('left:.55rem!important;'));
  assert.ok(toolsCss.includes('right:.55rem!important;'));
});


test('settings panel has a high-specificity physical left anchor', () => {
  assert.ok(toolsCss.includes('#appearance-panel.appearance-panel{'));
  assert.ok(toolsCss.includes('left:12px!important;'));
  assert.ok(toolsCss.includes('right:auto!important;'));
  assert.ok(toolsCss.includes('inset-inline-start:auto!important;'));
  assert.ok(toolsCss.includes('inset-inline-end:12px!important;'));
});


test('about page return link follows the active login state', async () => {
  const aboutPage = await readFile(new URL('../about.html', import.meta.url), 'utf8');
  assert.ok(aboutPage.includes('id="about-return-link"'));
  assert.ok(aboutPage.includes("back.href=signedIn?'./':'login.html'"));
  assert.ok(aboutPage.includes("back.textContent=signedIn?'العودة إلى مركز الأدوات':'العودة إلى تسجيل الدخول'"));
  assert.ok(aboutPage.includes('firebase.auth().onAuthStateChanged'));
  assert.ok(aboutPage.includes("e.key==='tg:auth'"));
});
