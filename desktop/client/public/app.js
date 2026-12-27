const $ = selector => document.querySelector(selector);
const loginView = $("#login-view");
const appView = $("#app-view");
const loginForm = $("#login-form");
const setupForm = $("#setup-form");
const authMessage = $("#auth-message");
const toastNode = $("#toast");
const stateLabels = {
  normal: "يعمل بشكل طبيعي",
  notice: "تنبيه صيانة",
  read_only: "قراءة فقط",
  maintenance: "صيانة",
  emergency_stop: "إيقاف طارئ",
  updating: "جارٍ التحديث",
  health_check: "فحص النظام"
};
let currentUser = null;
let currentDeviceId = null;
let currentCampaignId = null;
let refreshTimer = null;
let eventSource = null;

function toast(message) {
  toastNode.textContent = message;
  toastNode.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastNode.classList.remove("show"), 4500);
}
let toastTimer;

function csrfToken() {
  return document.cookie.split(";").map(x => x.trim()).find(x => x.startsWith("tc_csrf="))?.slice(8) || "";
}

async function api(path, options = {}) {
  const method = String(options.method || "GET").toUpperCase();
  const headers = new Headers(options.headers || {});
  if (method !== "GET" && method !== "HEAD") {
    headers.set("content-type", "application/json");
    headers.set("x-tc-request", "1");
    headers.set("x-csrf-token", csrfToken());
  }
  const response = await fetch(path, {
    ...options,
    method,
    headers,
    credentials: "same-origin",
    cache: "no-store"
  });
  const data = response.headers.get("content-type")?.includes("application/json") ? await response.json() : {};
  if (!response.ok) throw new Error(data.message || "تعذر تنفيذ الطلب.");
  return data;
}

function showLogin(needsSetup = false) {
  loginView.classList.remove("hidden");
  appView.classList.add("hidden");
  $("#logout-button").classList.add("hidden");
  $("#login-form").classList.toggle("hidden", needsSetup);
  $("#setup-form").classList.toggle("hidden", !needsSetup);
  $("#auth-title").textContent = needsSetup ? "إنشاء مدير النظام" : "تسجيل الدخول";
  $("#auth-description").textContent = needsSetup
    ? "هذه تهيئة أولية لمرة واحدة. أنشئ حساب المالك الرئيسي."
    : "سجل الدخول بحسابك المحلي للوصول إلى مركز الأدوات.";
}

function showApp(user) {
  currentUser = user;
  loginView.classList.add("hidden");
  appView.classList.remove("hidden");
  $("#logout-button").classList.remove("hidden");
  $("#user-label").textContent = user.displayName + " · " + (user.role === "system_owner" ? "مدير النظام" : user.role === "system_assistant" ? "مساعد" : "مستخدم");
  $("#welcome-title").textContent = "مرحباً، " + user.displayName;
  $("#admin-workspace").classList.toggle("hidden", user.role !== "system_owner");
  $("#user-workspace").classList.toggle("hidden", user.role === "system_owner");
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
  })[char]);
}

function dateLabel(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : new Intl.DateTimeFormat("ar", {dateStyle:"medium",timeStyle:"short"}).format(date);
}

async function setupStatus() {
  const result = await api("/api/v1/setup/status");
  if (result.needsOwner) {
    showLogin(true);
    return true;
  }
  return false;
}

async function login(username, password) {
  const result = await api("/api/v1/auth/login", {
    method: "POST",
    body: JSON.stringify({username, password})
  });
  if (result.csrfToken) sessionStorage.setItem("tc_csrf_hint", result.csrfToken);
  showApp(result.user);
  await initializeWorkspace();
}

async function registerThisDevice() {
  const params = new URLSearchParams(location.search);
  currentDeviceId = params.get("deviceId");
  if (!currentDeviceId) return;
  const deviceName = params.get("deviceName") || "جهاز مكتبي";
  const clientVersion = params.get("clientVersion") || "0.1.0";
  try {
    await api("/api/v1/devices/register", {
      method: "POST",
      body: JSON.stringify({
        deviceId: currentDeviceId,
        deviceName,
        hostName: deviceName,
        platform: "windows",
        clientVersion
      })
    });
    $("#client-version").textContent = clientVersion;
    await heartbeat();
    clearInterval(refreshTimer);
    refreshTimer = setInterval(() => {
      heartbeat();
      if (currentUser?.role === "system_owner") refreshWorkspace().catch(() => {});
    }, 30000);
  } catch (error) {
    toast("تعذر تسجيل الجهاز: " + error.message);
  }
}

async function heartbeat() {
  if (!currentDeviceId || !currentUser) return;
  try {
    await api("/api/v1/devices/" + encodeURIComponent(currentDeviceId) + "/heartbeat", {
      method: "POST",
      body: JSON.stringify({clientVersion: new URLSearchParams(location.search).get("clientVersion") || "0.1.0"})
    });
    $("#connection-indicator").innerHTML = "<i></i> متصل بالخادم";
  } catch {
    $("#connection-indicator").textContent = "انقطع الاتصال";
  }
}

function connectEvents() {
  if (eventSource) eventSource.close();
  eventSource = new EventSource("/api/v1/system/events");
  for (const eventName of ["release.available","release.approved","system.mode.changed","device.update.status","release.paused","release.resumed","release.cancelled","release.server.status"]) {
    eventSource.addEventListener(eventName, event => {
      try {
        const payload = JSON.parse(event.data);
        toast(eventName.startsWith("release") ? "يوجد تحديث أو تغيير في حملة الإصدارات." : "تم تحديث حالة النظام.");
        refreshWorkspace().catch(() => {});
        if (payload.message) showSystemMessage(payload.message);
      } catch {}
    });
  }
  eventSource.onerror = () => { $("#connection-indicator").textContent = "إعادة الاتصال…"; };
}

function showSystemMessage(message) {
  const banner = $("#system-banner");
  if (!message) {
    banner.classList.add("hidden");
    banner.textContent = "";
    return;
  }
  banner.textContent = message;
  banner.classList.remove("hidden");
}

async function refreshWorkspace() {
  const system = await api("/api/v1/system/state");
  const state = system.state || {};
  const mode = state.mode || "normal";
  const announcement = system.announcements?.[0];
  const announcementText = announcement
    ? "يتوفر إصدار جديد " + announcement.version + " (" + announcement.campaign_state + "). تابع إعلان مدير النظام."
    : "";
  showSystemMessage(state.message || (mode !== "normal" ? stateLabels[mode] : announcementText));
  if (currentUser?.role !== "system_owner") return;
  const dashboard = await api("/api/v1/admin/dashboard");
  renderDashboard(dashboard);
}

function renderDashboard(data) {
  const devices = data.devices || [];
  const updates = data.deviceUpdates || [];
  const online = devices.filter(item => item.online).length;
  const installed = updates.filter(item => item.status === "installed").length;
  const attention = updates.filter(item => ["failed","offered","deferred"].includes(item.status)).length;
  $("#metric-total").textContent = devices.length;
  $("#metric-online").textContent = online;
  $("#metric-installed").textContent = installed;
  $("#metric-attention").textContent = attention;
  const mode = data.systemState?.mode || "normal";
  $("#mode-pill").textContent = stateLabels[mode] || mode;
  $("#mode-pill").className = "pill " + (mode === "normal" ? "success" : mode === "emergency_stop" ? "danger" : "warning");
  $("#mode-form").elements.mode.value = mode;
  $("#mode-form").elements.message.value = data.systemState?.message || "";
  renderDevices(devices, updates);
  renderReleases(data.releases || []);
}

function renderDevices(devices, updates) {
  const root = $("#device-rows");
  const latestUpdate = new Map();
  for (const update of updates) {
    const prior = latestUpdate.get(update.device_id);
    if (!prior || new Date(update.updated_at) > new Date(prior.updated_at)) latestUpdate.set(update.device_id, update);
  }
  if (!devices.length) {
    root.innerHTML = '<tr><td colspan="6" class="muted">لم يتم تسجيل أجهزة بعد.</td></tr>';
    return;
  }
  root.innerHTML = devices.map(device => {
    const update = latestUpdate.get(device.device_id);
    const status = device.status !== "active" ? "محظور" : device.online ? "متصل" : "غير متصل";
    const cls = device.online ? "online" : "offline";
    const updateLabel = update ? (update.status === "installed" ? "تم التحديث" : update.status === "failed" ? "فشل" : update.status + " · " + (update.progress || 0) + "%") : "لا يوجد تحديث";
    return "<tr>" +
      "<td>" + escapeHtml(device.device_name) + "<small class='subline'>" + escapeHtml(device.host_name) + "</small></td>" +
      "<td>" + escapeHtml(device.user_display_name || device.user_id) + "</td>" +
      "<td><span class='state-text " + cls + "'>" + status + "</span></td>" +
      "<td>" + escapeHtml(device.client_version) + "</td>" +
      "<td>" + dateLabel(device.last_seen) + "</td>" +
      "<td>" + escapeHtml(updateLabel) +
        (update?.status === "failed"
          ? " <button class='button ghost' data-device-retry='1' data-campaign-id='" + escapeHtml(update.campaign_id) +
            "' data-device-id='" + escapeHtml(device.device_id) + "'>إعادة المحاولة</button>"
          : "") +
      "</td></tr>";
  }).join("");
}

function renderReleases(releases) {
  const root = $("#release-list");
  if (!releases.length) {
    root.innerHTML = '<p class="muted">لا توجد إصدارات مسجلة.</p>';
    return;
  }
  root.innerHTML = releases.map(release => {
    const campaignId = release.campaign_id || "";
    const state = release.campaign_state || release.release_state || "staged";
    const action = release.release_state === "staged"
      ? '<button class="button secondary" data-action="announce" data-id="' + escapeHtml(release.release_id) + '">إعلان التحديث</button>'
      : release.campaign_state === "announced"
        ? '<button class="button primary" data-action="approve" data-id="' + escapeHtml(campaignId) + '">اعتماد التحديث</button>'
        : ["approved","deploying"].includes(release.campaign_state)
          ? '<button class="button ghost" data-action="pause" data-id="' + escapeHtml(campaignId) + '">إيقاف التوزيع</button>'
          : ["paused","failed"].includes(release.campaign_state)
            ? '<button class="button secondary" data-action="resume" data-id="' + escapeHtml(campaignId) + '">استئناف التوزيع</button>'
            : "";
    const componentList = Array.isArray(release.components) ? release.components : [];
    const hasServer = componentList.some(item => item.id === "server_bundle");
    const serverAction = !hasServer ? "" :
      release.server_status === "installed"
        ? '<span class="pill success">تم تحديث الخادم</span>'
        : ["approved","deploying"].includes(release.campaign_state)
          ? '<button class="button secondary" data-action="download-server" data-id="' + escapeHtml(campaignId) + '">تنزيل حزمة الخادم</button>' +
            (release.server_status === "pending"
              ? '<button class="button ghost" data-action="server-installing" data-id="' + escapeHtml(campaignId) + '">بدء تثبيت الخادم</button>'
              : release.server_status === "installing"
                ? '<button class="button primary" data-action="server-installed" data-id="' + escapeHtml(campaignId) + '">تأكيد نجاح تثبيت الخادم</button><button class="button ghost" data-action="server-failed" data-id="' + escapeHtml(campaignId) + '">تسجيل فشل الخادم</button>'
                : release.server_status === "failed"
                  ? '<button class="button ghost" data-action="server-installing" data-id="' + escapeHtml(campaignId) + '">إعادة محاولة تثبيت الخادم</button>'
                  : "")
          : "";
    const cancelAction = ["announced","approved","deploying","paused","failed"].includes(release.campaign_state)
      ? '<button class="button ghost" data-action="cancel" data-id="' + escapeHtml(campaignId) + '">إلغاء الحملة</button>'
      : "";
    return '<article class="release-card"><div class="release-meta"><b>الإصدار ' + escapeHtml(release.version) + '</b><small>' +
      escapeHtml(release.channel) + " · " + escapeHtml(state) + " · " + dateLabel(release.created_at) +
      '</small></div><div class="release-actions">' + action + serverAction + cancelAction + '</div></article>';
  }).join("");
}

async function initializeWorkspace() {
  await registerThisDevice();
  await refreshWorkspace();
  connectEvents();
}

loginForm.addEventListener("submit", async event => {
  event.preventDefault();
  const form = new FormData(loginForm);
  authMessage.textContent = "جارٍ التحقق…";
  try {
    await login(String(form.get("username")), String(form.get("password")));
    authMessage.textContent = "";
  } catch (error) {
    authMessage.textContent = error.message;
  }
});

setupForm.addEventListener("submit", async event => {
  event.preventDefault();
  const form = new FormData(setupForm);
  authMessage.textContent = "جارٍ إنشاء حساب المدير…";
  try {
    await api("/api/v1/setup/owner", {
      method: "POST",
      body: JSON.stringify({
        bootstrapSecret: form.get("bootstrapSecret"),
        displayName: form.get("displayName"),
        username: form.get("username"),
        password: form.get("password")
      })
    });
    setupForm.reset();
    authMessage.textContent = "تم إنشاء المدير. سجل الدخول الآن.";
    showLogin(false);
  } catch (error) {
    authMessage.textContent = error.message;
  }
});

$("#logout-button").addEventListener("click", async () => {
  try { await api("/api/v1/auth/logout", {method:"POST",body:"{}"}); } catch {}
  currentUser = null;
  if (eventSource) eventSource.close();
  clearInterval(refreshTimer);
  showLogin(false);
});

$("#refresh-button").addEventListener("click", () => refreshWorkspace().then(() => toast("تم تحديث بيانات لوحة الإدارة.")).catch(error => toast(error.message)));

$("#mode-form").addEventListener("submit", async event => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const mode = String(form.get("mode"));
  const reason = String(form.get("reason") || "").trim();
  if (!reason) return toast("اكتب سبب تغيير حالة النظام.");
  const warning = mode === "emergency_stop"
    ? "سيؤدي الإيقاف الطارئ إلى إبطال جلسات جميع المستخدمين، بما فيها جلستك. هل تريد المتابعة؟"
    : "تطبيق حالة النظام على جميع الأجهزة؟";
  if (!confirm(warning)) return;
  try {
    await api("/api/v1/admin/system/mode", {
      method:"POST",
      body:JSON.stringify({mode,message:String(form.get("message")||""),reason})
    });
    toast("تم تطبيق حالة النظام.");
    await refreshWorkspace();
    if (mode === "emergency_stop") showLogin(false);
  } catch (error) {
    toast(error.message);
  }
});

$("#backup-button").addEventListener("click", async () => {
  if (!confirm("سيتم إنشاء نسخة من قاعدة بيانات مركز الأدوات وملفات الخادم. هل تريد المتابعة؟")) return;
  $("#backup-status").textContent = "جارٍ إنشاء النسخة والتحقق منها…";
  try {
    const result = await api("/api/v1/admin/backups/create", {method:"POST",body:"{}"});
    $("#backup-status").textContent = "نسخة موثقة: " + result.backupId;
    toast("تم إنشاء النسخة الاحتياطية.");
  } catch (error) {
    $("#backup-status").textContent = error.message;
  }
});

$("#release-form").addEventListener("submit", async event => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  let manifest;
  try { manifest = JSON.parse(String(form.get("manifest"))); }
  catch { $("#release-message").textContent = "صيغة JSON غير صالحة."; return; }
  $("#release-message").textContent = "يجري التحقق من التوقيع وتنزيل الحزم إلى الخادم…";
  try {
    const result = await api("/api/v1/admin/releases/stage", {method:"POST",body:JSON.stringify({manifest})});
    currentCampaignId = result.release_id;
    $("#release-message").textContent = "تم تجهيز الإصدار " + result.version + ". يمكنك إعلانه للمستخدمين من قائمة الإصدارات.";
    await refreshWorkspace();
  } catch (error) {
    $("#release-message").textContent = error.message;
  }
});

$("#release-list").addEventListener("click", async event => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const action = button.dataset.action;
  const id = button.dataset.id;
  try {
    if (action === "announce") {
      await api("/api/v1/admin/releases/" + encodeURIComponent(id) + "/announce", {method:"POST",body:"{}"});
      toast("تم إعلان الإصدار لجميع المستخدمين.");
    } else if (action === "approve") {
      if (!confirm("يتطلب الاعتماد أن يكون النظام في وضع الصيانة وأن توجد نسخة احتياطية موثقة حديثة. اعتماد هذا الإصدار؟")) return;
      await api("/api/v1/admin/campaigns/" + encodeURIComponent(id) + "/approve", {method:"POST",body:"{}"});
      toast("تم اعتماد حملة التحديث.");
    } else if (action === "pause") {
      const reason = prompt("اكتب سبب إيقاف توزيع التحديث:");
      if (!reason) return;
      await api("/api/v1/admin/campaigns/" + encodeURIComponent(id) + "/pause", {method:"POST",body:JSON.stringify({reason})});
      toast("تم إيقاف توزيع التحديث. الأجهزة التي لم تبدأ التنزيل لن تثبت النسخة.");
    } else if (action === "resume") {
      if (!confirm("استئناف توزيع التحديث؟ يجب أن يبقى النظام في وضع الصيانة.")) return;
      await api("/api/v1/admin/campaigns/" + encodeURIComponent(id) + "/resume", {method:"POST",body:"{}"});
      toast("تم استئناف التوزيع.");
    } else if (action === "cancel") {
      const reason = prompt("اكتب سبب إلغاء حملة التحديث:");
      if (!reason) return;
      await api("/api/v1/admin/campaigns/" + encodeURIComponent(id) + "/cancel", {method:"POST",body:JSON.stringify({reason})});
      toast("تم إلغاء حملة التحديث.");
    } else if (action === "download-server") {
      const link = document.createElement("a");
      link.href = "/api/v1/admin/campaigns/" + encodeURIComponent(id) + "/artifact?component=server_bundle";
      link.download = "";
      document.body.appendChild(link);
      link.click();
      link.remove();
      toast("بدأ تنزيل حزمة الخادم. شغّل أداة التحديث على جهاز الخادم بعد التحقق من النسخة الاحتياطية.");
      return;
    } else if (action === "server-installing") {
      await api("/api/v1/admin/campaigns/" + encodeURIComponent(id) + "/server-status", {
        method:"POST", body:JSON.stringify({status:"installing",detail:"بدأ مسؤول النظام تثبيت الحزمة المركزية."})
      });
      toast("تم تسجيل بدء تحديث الخادم.");
    } else if (action === "server-installed") {
      if (!confirm("هل تأكدت من تشغيل الخادم الجديد بنجاح وظهور صفحة الفحص الصحي؟")) return;
      await api("/api/v1/admin/campaigns/" + encodeURIComponent(id) + "/server-status", {
        method:"POST", body:JSON.stringify({status:"installed",detail:"اجتاز الخادم فحص الصحة بعد الاستبدال."})
      });
      toast("تم تأكيد تحديث الخادم.");
    } else if (action === "server-failed") {
      const reason = prompt("اكتب سبب فشل تحديث الخادم:");
      if (!reason) return;
      await api("/api/v1/admin/campaigns/" + encodeURIComponent(id) + "/server-status", {
        method:"POST", body:JSON.stringify({status:"failed",detail:reason})
      });
      toast("تم تسجيل فشل تحديث الخادم.");
    }
    await refreshWorkspace();
  } catch (error) {
    toast(error.message);
  }
});


$("#device-rows").addEventListener("click", async event => {
  const button = event.target.closest("button[data-device-retry]");
  if (!button) return;
  const campaignId = button.dataset.campaignId;
  const deviceId = button.dataset.deviceId;
  if (!confirm("إعادة عرض التحديث لهذا الجهاز؟ يجب أن يكون النظام في وضع الصيانة.")) return;
  try {
    await api(
      "/api/v1/admin/campaigns/" + encodeURIComponent(campaignId) +
      "/devices/" + encodeURIComponent(deviceId) + "/retry",
      {method:"POST",body:"{}"}
    );
    toast("تمت إعادة المحاولة. سيستلم الجهاز التحديث عند اتصاله بالخادم.");
    await refreshWorkspace();
  } catch (error) {
    toast(error.message);
  }
});

$("#user-form").addEventListener("submit", async event => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const message = $("#user-message");
  try {
    const result = await api("/api/v1/admin/users", {
      method:"POST",
      body:JSON.stringify({
        displayName:form.get("displayName"),
        username:form.get("username"),
        password:form.get("password"),
        role:form.get("role")
      })
    });
    message.textContent = "تم إنشاء الحساب: " + result.user.username;
    event.currentTarget.reset();
  } catch (error) {
    message.textContent = error.message;
  }
});

async function boot() {
  try {
    const setup = await setupStatus();
    if (setup) return;
    const me = await api("/api/v1/auth/me");
    showApp(me.user);
    await initializeWorkspace();
  } catch {
    showLogin(false);
  }
}
boot();
