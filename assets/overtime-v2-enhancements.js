(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const base = () => String((window.TG && TG.C && TG.C["رابط خادم الذكاء الاصطناعي"]) || "").trim().replace(/\/$/, "");
  const state = { permissions: {}, workspace: null, busy: false };
  const esc = value => String(value == null ? "" : value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const say = (message, bad) => {
    const el = $("notice");
    if (el) { el.textContent = message; el.classList.toggle("bad", !!bad); }
  };
  async function request(path, method, body) {
    const token = await TG.getIdToken();
    if (!token) throw new Error("انتهت جلسة الدخول. سجّل الدخول مجدداً.");
    const options = { method: method || "GET", headers: { Authorization: "Bearer " + token }, cache: "no-store" };
    if (body !== undefined) { options.headers["Content-Type"] = "application/json"; options.body = JSON.stringify(body); }
    const response = await fetch(base() + path, options);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error && (data.error.message || data.error) || "تعذّر تنفيذ العملية.");
    return data;
  }
  async function current() {
    const id = $("workspace") && $("workspace").value;
    if (!id) throw new Error("اختر الشركة أولاً.");
    const data = await request("/api/overtime/workspaces/" + encodeURIComponent(id));
    state.workspace = data.workspace;
    return data.workspace;
  }
  async function save(workspace, message) {
    const data = await request("/api/overtime/workspaces/" + encodeURIComponent(workspace.id), "PUT", { workspace });
    state.workspace = data.workspace;
    $("refresh").click();
    say(message || "تم الحفظ بنجاح.");
  }
  function can(id) { return state.permissions[id] === true; }
  async function loadPermissions() {
    const token = await TG.getIdToken();
    const response = await fetch(base() + "/api/permissions", { headers: { Authorization: "Bearer " + token }, cache: "no-store" });
    if (!response.ok) throw new Error("تعذّر التحقق من صلاحيات وظائف الإصدار الجديد.");
    const data = await response.json();
    state.permissions = data.overtimePermissions || {};
  }
  function addStyles() {
    if ($("ot2-enhancement-style")) return;
    const style = document.createElement("style");
    style.id = "ot2-enhancement-style";
    style.textContent = ".ot2-extra{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0}.ot2-extra input[type=file]{max-width:220px}.ot2-row-actions{white-space:nowrap}.ot2-row-actions button{margin:2px;padding:6px 9px;font-size:11px}.ot2-hint{font-size:12px;color:#687d8d;margin:8px 0}.ot2-danger{background:#a83232!important}.ot2-returned{background:#fff8e8}.ot2-dialog{border:1px solid #dce6ed;border-radius:14px;padding:20px;max-width:520px;width:calc(100% - 30px)}.ot2-dialog::backdrop{background:#102b3b88}.ot2-dialog label{display:block;margin:10px 0;font-size:13px}.ot2-dialog input,.ot2-dialog select{display:block;width:100%;padding:9px;border:1px solid #dce6ed;border-radius:8px;margin-top:5px}.ot2-dialog .actions{display:flex;gap:8px;justify-content:flex-start}";
    document.head.appendChild(style);
  }
  function addEmployeeTools() {
    const section = $("employees");
    if (!section || $("employee-import-file")) return;
    const tools = document.createElement("div");
    tools.className = "ot2-extra";
    tools.innerHTML = '<label class="btn ghost">استيراد ملف Excel / CSV <input id="employee-import-file" type="file" accept=".xlsx,.xls,.csv" hidden></label><button id="employee-template" class="btn ghost" type="button">تنزيل نموذج الموظفين</button><span class="ot2-hint">الاستيراد يضيف الموظفين الجدد ولا يستبدل السجلات الموجودة.</span>';
    section.querySelector(".section-head").after(tools);
    const file = $("employee-import-file");
    file.addEventListener("change", importEmployees);
    $("employee-template").addEventListener("click", downloadTemplate);
    const table = section.querySelector("table thead tr");
    if (table && !table.querySelector('[data-extra-head]')) {
      const th = document.createElement("th"); th.textContent = "الإجراءات"; th.dataset.extraHead = "1"; table.appendChild(th);
    }
  }
  function ensureRestoreAndPrint() {
    const hero = document.querySelector(".hero-actions");
    if (hero && !$("restore-backup")) {
      const label = document.createElement("label");
      label.className = "btn ghost";
      label.textContent = "استعادة نسخة JSON";
      const input = document.createElement("input");
      input.type = "file"; input.accept = ".json,application/json"; input.hidden = true; input.id = "restore-backup";
      label.appendChild(input); hero.appendChild(label); input.addEventListener("change", restoreBackup);
    }
    if (hero && !$("print-report")) {
      const button = document.createElement("button"); button.id = "print-report"; button.className = "btn ghost"; button.type = "button"; button.textContent = "طباعة التقرير A4";
      button.addEventListener("click", () => { if (!can("overtime_export")) return say("لا تملك صلاحية طباعة التقارير.", true); window.print(); });
      hero.appendChild(button);
    }
  }
  async function importEmployees(event) {
    const file = event.target.files && event.target.files[0]; if (!file) return;
    if (!can("overtime_manage_workspaces")) { say("لا تملك صلاحية استيراد الموظفين.", true); event.target.value = ""; return; }
    if (!window.XLSX) { say("مكتبة قراءة Excel غير متاحة. أعد تحميل الصفحة ثم حاول مجدداً.", true); return; }
    try {
      say("جارٍ قراءة ملف الموظفين…");
      const buffer = await file.arrayBuffer();
      const book = XLSX.read(buffer, { type: "array" });
      const sheet = book.Sheets[book.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(sheet, { defval: "", raw: false });
      if (!rows.length) throw new Error("الملف لا يحتوي على سجلات.");
      const normalize = value => String(value || "").normalize("NFKC").toLowerCase().replace(/[\u064B-\u065F\u0670\u0640]/g, "").replace(/[أإآٱ]/g, "ا").replace(/ة/g, "ه").replace(/[^\p{L}\p{N}]+/gu, "");
      const aliases = {
        code:["الرقم الوظيفي","رقم الموظف","كود الموظف","employee code","code","id"],
        name:["اسم الموظف","اسم العامل","الاسم","employee name","name"],
        department:["القسم","الادارة","الإدارة","department"],
        job:["المسمى الوظيفي","الوظيفة","job title","position","job"],
        costCenter:["مركز التكلفة","مركز الكلفة","cost center"],
        salary:["الراتب الشهري","الراتب الاساسي","الراتب","basic salary","salary"]
      };
      const map = {};
      Object.keys(rows[0]).forEach(key => {
        const header = normalize(key);
        for (const field of Object.keys(aliases)) if (aliases[field].some(alias => normalize(alias) === header)) map[field] = key;
      });
      if (!map.code || !map.name) throw new Error("لم أتعرف على عناوين الرقم الوظيفي واسم الموظف. استخدم النموذج المرفق.");
      const workspace = await current();
      const known = new Set((workspace.employees || []).map(emp => String(emp.code || "").trim().toLowerCase()));
      const incoming = [], duplicates = [];
      rows.forEach((row, index) => {
        const code = String(row[map.code] || "").trim(), name = String(row[map.name] || "").trim();
        if (!code || !name) return;
        if (known.has(code.toLowerCase())) { duplicates.push(code); return; }
        known.add(code.toLowerCase());
        const salary = Number(String(map.salary ? row[map.salary] : 0).replace(/[,،\s]/g, "")) || 0;
        incoming.push({ id: "emp_" + crypto.randomUUID().replace(/-/g, ""), kind:"official", code, name,
          department: map.department ? String(row[map.department] || "").trim() : "",
          job: map.job ? String(row[map.job] || "").trim() : "",
          costCenter: map.costCenter ? String(row[map.costCenter] || "").trim() : "",
          salary, salaryMissing: salary <= 0, dailyWage:0, dailyHours:Number(workspace.policy.dailyHours || 8),
          currency:workspace.company.currency || "YER", isActive:true, history:[] });
      });
      if (!incoming.length) throw new Error("لم يتم العثور على موظفين جدد للإضافة. المكرر: " + duplicates.length);
      if (!confirm("سيتم إضافة " + incoming.length + " موظفاً جديداً. سيتم تجاهل " + duplicates.length + " رقماً وظيفياً موجوداً. هل تريد المتابعة؟")) return;
      workspace.employees = (workspace.employees || []).concat(incoming);
      await save(workspace, "تم استيراد " + incoming.length + " موظفاً بنجاح. السجلات المكررة المتجاوزة: " + duplicates.length + ".");
    } catch (error) { say(error.message, true); }
    finally { event.target.value = ""; }
  }
  function downloadTemplate() {
    if (!window.XLSX) return say("مكتبة Excel غير متاحة حالياً.", true);
    const rows = [{"الرقم الوظيفي":"10001","اسم الموظف":"اسم الموظف","الإدارة":"الحسابات","المسمى الوظيفي":"محاسب","مركز التكلفة":"CC-01","الراتب الشهري":0}];
    const sheet = XLSX.utils.json_to_sheet(rows);
    const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, sheet, "الموظفون");
    XLSX.writeFile(book, "نموذج_استيراد_الموظفين.xlsx");
  }
  function renderEmployeeActions() {
    const body = $("employee-rows"); if (!body) return;
    body.querySelectorAll("tr").forEach(row => {
      if (row.querySelector("[data-employee-edit]") || row.querySelector(".empty")) return;
      const code = row.cells[0] && row.cells[0].textContent.trim();
      const workspace = state.workspace;
      const employee = workspace && (workspace.employees || []).find(item => String(item.code || "") === code);
      const cell = document.createElement("td"); cell.className = "ot2-row-actions";
      if (employee && can("overtime_manage_workspaces")) {
        cell.innerHTML = '<button class="btn ghost" type="button" data-employee-edit="' + esc(employee.id) + '">تعديل</button><button class="btn ghost ot2-danger" type="button" data-employee-toggle="' + esc(employee.id) + '">' + (employee.isActive === false ? "تفعيل" : "إيقاف") + '</button><button class="btn ghost ot2-danger" type="button" data-employee-delete="' + esc(employee.id) + '">حذف</button>';
      } else cell.textContent = "—";
      row.appendChild(cell);
    });
  }
  async function editEmployee(id) {
    const workspace = await current(), employee = (workspace.employees || []).find(item => item.id === id);
    if (!employee) throw new Error("الموظف غير موجود.");
    const code = prompt("الرقم الوظيفي:", employee.code || ""); if (code === null) return;
    const name = prompt("اسم الموظف:", employee.name || ""); if (name === null) return;
    const department = prompt("الإدارة:", employee.department || ""); if (department === null) return;
    const job = prompt("المسمى الوظيفي:", employee.job || ""); if (job === null) return;
    const costCenter = prompt("مركز التكلفة:", employee.costCenter || ""); if (costCenter === null) return;
    const salaryText = prompt("الراتب الشهري:", String(employee.salary || 0)); if (salaryText === null) return;
    if (!code.trim() || !name.trim()) throw new Error("الرقم الوظيفي والاسم مطلوبان.");
    if ((workspace.employees || []).some(item => item.id !== id && String(item.code).toLowerCase() === code.trim().toLowerCase())) throw new Error("الرقم الوظيفي مستخدم لموظف آخر.");
    const salary = Number(salaryText); if (!Number.isFinite(salary) || salary < 0) throw new Error("الراتب غير صحيح.");
    const before = {code:employee.code||"",name:employee.name||"",department:employee.department||"",job:employee.job||"",costCenter:employee.costCenter||"",salary:Number(employee.salary||0),dailyWage:Number(employee.dailyWage||0),kind:employee.kind||"official"};
    Object.assign(employee, { code:code.trim(), name:name.trim(), department:department.trim(), job:job.trim(), costCenter:costCenter.trim(), salary, salaryMissing:salary <= 0 });
    employee.history = Array.isArray(employee.history) ? employee.history : [];
    employee.history.push({at:new Date().toISOString(), action:"manual-update", by:"مستخدم", fields:["code","name","department","job","costCenter","salary"], before, after:{...employee}});
    employee.history = employee.history.slice(-50);
    await save(workspace, "تم تحديث بيانات الموظف.");
  }
  async function toggleEmployee(id) {
    const workspace = await current(), employee = (workspace.employees || []).find(item => item.id === id);
    if (!employee) throw new Error("الموظف غير موجود.");
    employee.isActive = employee.isActive === false;
    await save(workspace, employee.isActive ? "تم تفعيل الموظف." : "تم إيقاف الموظف. لن يظهر ضمن قوائم التسجيل الجديدة.");
  }
  async function deleteEmployee(id) {
    const workspace = await current(), employee = (workspace.employees || []).find(item => item.id === id);
    if (!employee) throw new Error("الموظف غير موجود.");
    if ((workspace.entries || []).some(row => row.employeeId === id)) throw new Error("لا يمكن حذف موظف لديه سجلات ساعات. يمكنك إيقافه بدلاً من الحذف لحفظ التاريخ.");
    if (!confirm("هل تريد حذف ملف الموظف " + employee.name + "؟")) return;
    workspace.employees = workspace.employees.filter(item => item.id !== id);
    await save(workspace, "تم حذف ملف الموظف.");
  }
  async function correctAndResubmit(entryId) {
    if (!can("overtime_record")) throw new Error("لا تملك صلاحية تعديل سجلات الموظفين المعادة وإعادة إرسالها.");
    const workspace = await current(), entry = (workspace.entries || []).find(row => row.id === entryId);
    if (!entry || entry.status !== "rejected_hours" || !entry.assignmentDayChangeRequested) throw new Error("هذا السجل ليس ضمن التعديلات المطلوبة.");
    const start = prompt("وقت بداية العمل (HH:MM):", entry.start); if (start === null) return;
    const end = prompt("وقت نهاية العمل (HH:MM):", entry.end); if (end === null) return;
    const breakText = prompt("الاستراحة بالدقائق:", String(entry.breakMinutes || 0)); if (breakText === null) return;
    const note = prompt("بيان أو ملاحظة التصحيح:", entry.note || ""); if (note === null) return;
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(start) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(end)) throw new Error("أدخل وقتاً صحيحاً بصيغة 24 ساعة.");
    const breakMinutes = Number(breakText); if (!Number.isInteger(breakMinutes) || breakMinutes < 0 || breakMinutes > 720) throw new Error("مدة الاستراحة غير صحيحة.");
    Object.assign(entry, {start, end, breakMinutes, note, updatedAt:new Date().toISOString()});
    await save(workspace, "تم حفظ تصحيح السجل. جارٍ إعادة إرساله للمراجعة…");
    await request("/api/overtime/workspaces/" + encodeURIComponent(workspace.id) + "/assignments/" + encodeURIComponent(entry.assignmentId) + "/employees/" + encodeURIComponent(entry.employeeId) + "/resubmit", "POST", {});
    $("refresh").click();
    say("تم تصحيح سجل الموظف وإعادة إرساله للمراجعة بنجاح.");
  }
  function renderReturnedActions() {
    const body = $("entries"); if (!body) return;
    const rows = state.workspace && state.workspace.entries || [];
    body.querySelectorAll("tr").forEach(row => {
      if (row.querySelector("[data-returned-edit]") || row.querySelector(".empty")) return;
      const date = row.cells[0] && row.cells[0].textContent.trim();
      const code = row.cells[1] && row.cells[1].textContent.trim();
      const record = rows.find(item => item.date === date && String(item.employeeCode || "") === code && item.status === "rejected_hours" && item.assignmentDayChangeRequested);
      if (!record) return;
      row.classList.add("ot2-returned");
      const cell = document.createElement("td"); cell.className = "ot2-row-actions";
      cell.innerHTML = '<button class="btn" type="button" data-returned-edit="' + esc(record.id) + '">تصحيح وإعادة إرسال</button>';
      row.appendChild(cell);
    });
    const head = body.closest("table") && body.closest("table").querySelector("thead tr");
    if (head && !head.querySelector('[data-returned-head]')) { const th=document.createElement("th");th.textContent="إجراء";th.dataset.returnedHead="1";head.appendChild(th); }
  }
  async function restoreBackup(event) {
    const file = event.target.files && event.target.files[0]; if (!file) return;
    if (!can("overtime_manage_workspaces")) { say("لا تملك صلاحية استعادة النسخ الاحتياطية.", true); return; }
    try {
      const parsed = JSON.parse(await file.text());
      if (!parsed || parsed.format !== "overtime-workspace-backup-v1" || !parsed.workspace || !parsed.workspace.id) throw new Error("صيغة النسخة الاحتياطية غير معروفة أو غير مكتملة.");
      const workspace = await current();
      if (parsed.workspace.id !== workspace.id) throw new Error("النسخة الاحتياطية تخص شركة أو فرعاً آخر.");
      for (const key of ["employees","entries","assignments","assignmentGroups"]) if (!Array.isArray(parsed.workspace[key])) throw new Error("النسخة الاحتياطية ناقصة: " + key);
      if (!confirm("سيتم أولاً تنزيل نسخة أمان من البيانات الحالية، ثم استعادة النسخة المختارة واستبدال بيانات مساحة العمل. هل تريد المتابعة؟")) return;
      const safety = new Blob([JSON.stringify({format:"overtime-workspace-backup-v1",exportedAt:new Date().toISOString(),workspace},null,2)],{type:"application/json"});
      const link=document.createElement("a"),url=URL.createObjectURL(safety);link.href=url;link.download="overtime-safety-before-restore.json";link.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
      await request("/api/overtime/workspaces/" + encodeURIComponent(workspace.id) + "/restore-from-excel", "POST", {workspace:parsed.workspace,expectedRevision:Number(workspace.revision||1),backupExportedAt:parsed.exportedAt||"",backupFileName:file.name});
      $("refresh").click(); say("تمت استعادة النسخة الاحتياطية بنجاح بعد تنزيل نسخة أمان من البيانات السابقة.");
    } catch (error) { say(error.message, true); }
    finally { event.target.value = ""; }
  }
  function printCss() {
    if ($("ot2-print-style")) return;
    const style=document.createElement("style");style.id="ot2-print-style";
    style.textContent="@media print{@page{size:A4 landscape;margin:10mm}body{background:#fff!important}.ot2{max-width:none;padding:0}.hero-actions,.steps,.toolbar,.form-grid,.day-nav,.actions,.ot2-extra,button{display:none!important}.panel{break-inside:avoid;border:0;padding:8px;margin:4px 0}.table-wrap{overflow:visible;border:0}table{min-width:0;width:100%;font-size:9px}th,td{padding:5px;border:1px solid #bbb}.hero{background:#fff!important;color:#111!important;box-shadow:none;border:1px solid #777;padding:10px}.hero p,.eyebrow{color:#333!important}.metrics{grid-template-columns:repeat(4,1fr)}.metrics article{border:1px solid #aaa;padding:6px}.metrics b{font-size:16px}}";
    document.head.appendChild(style);
  }
  function observe() {
    const employees=$("employee-rows"), entries=$("entries");
    if (employees && !employees.dataset.enhanced) { employees.dataset.enhanced="1"; new MutationObserver(renderEmployeeActions).observe(employees,{childList:true}); }
    if (entries && !entries.dataset.enhanced) { entries.dataset.enhanced="1"; new MutationObserver(renderReturnedActions).observe(entries,{childList:true}); }
    renderEmployeeActions(); renderReturnedActions();
  }
  document.addEventListener("click", async event => {
    const edit=event.target.closest("[data-employee-edit]"), toggle=event.target.closest("[data-employee-toggle]"), del=event.target.closest("[data-employee-delete]"), returned=event.target.closest("[data-returned-edit]");
    try {
      if (edit) { if (!can("overtime_manage_workspaces")) throw new Error("لا تملك صلاحية تعديل الموظفين."); await editEmployee(edit.dataset.employeeEdit); }
      else if (toggle) { if (!can("overtime_manage_workspaces")) throw new Error("لا تملك صلاحية إيقاف الموظفين."); await toggleEmployee(toggle.dataset.employeeToggle); }
      else if (del) { if (!can("overtime_manage_workspaces")) throw new Error("لا تملك صلاحية حذف الموظفين."); await deleteEmployee(del.dataset.employeeDelete); }
      else if (returned) await correctAndResubmit(returned.dataset.returnedEdit);
    } catch (error) { say(error.message, true); }
  });
  async function init() {
    try {
      await loadPermissions(); addStyles(); addEmployeeTools(); ensureRestoreAndPrint(); printCss();
      const observer=new MutationObserver(() => { if (!$("app").hidden) { addEmployeeTools(); ensureRestoreAndPrint(); observe(); } });
      observer.observe($("app"),{childList:true,subtree:true});
      const select=$("workspace"); if (select) select.addEventListener("change",()=>{current().then(()=>{observe();}).catch(error=>say(error.message,true));});
      const refresh=$("refresh"); if (refresh) refresh.addEventListener("click",()=>{setTimeout(()=>current().then(observe).catch(()=>{}),400);});
      setTimeout(()=>current().then(observe).catch(()=>{}),800);
    } catch (error) { say(error.message, true); }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded",init); else init();
})();