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
        phone:["رقم الجوال","رقم الهاتف","الجوال","الهاتف","phone","mobile"],
        salary:["الراتب الشهري","الراتب الاساسي","الراتب","basic salary","monthly salary","salary"],
        dailyWage:["الأجر اليومي","الاجر اليومي","اجر يومي","daily wage"],
        dailyHours:["ساعات الدوام اليومية","ساعات الدوام","daily hours"],
        kind:["نوع الموظف","نوع العامل","نوع","employee type","kind"]
      };
      const map = {};
      Object.keys(rows[0]).forEach(key => {
        const header = normalize(key);
        for (const field of Object.keys(aliases)) if (aliases[field].some(alias => normalize(alias) === header)) map[field] = key;
      });
      if (!map.name || (!map.code && !map.dailyWage)) throw new Error("لم أتعرف على عناوين اسم الموظف والرقم الوظيفي أو الأجر اليومي. استخدم النموذج المرفق.");
      const workspace = await current();
      const known = new Set((workspace.employees || []).map(emp => String(emp.code || "").trim().toLowerCase()));
      const incoming = [], duplicates = [];
      rows.forEach((row, index) => {
        const code = String(map.code ? row[map.code] || "" : "").trim(), name = String(row[map.name] || "").trim();
        const kindText = normalize(map.kind ? row[map.kind] : "");
        const kind = kindText === "daily" || kindText.includes(normalize("يومي")) || (!code && !!map.dailyWage) ? "daily" : "official";
        if (!name || (kind === "official" && !code)) return;
        if (code && known.has(code.toLowerCase())) { duplicates.push(code); return; }
        if (code) known.add(code.toLowerCase());
        const salary = Number(String(map.salary ? row[map.salary] : 0).replace(/[,،\s]/g, "")) || 0;
        const dailyWage = Number(String(map.dailyWage ? row[map.dailyWage] : 0).replace(/[,،\s]/g, "")) || 0;
        if (kind === "daily" && dailyWage <= 0) return;
        incoming.push({ id: "emp_" + crypto.randomUUID().replace(/-/g, ""), kind, code, name,
          phone: map.phone ? String(row[map.phone] || "").trim() : "",
          department: map.department ? String(row[map.department] || "").trim() : "",
          job: map.job ? String(row[map.job] || "").trim() : "",
          costCenter: map.costCenter ? String(row[map.costCenter] || "").trim() : "",
          salary: kind === "official" ? salary : 0, salaryMissing: kind === "official" && salary <= 0,
          dailyWage: kind === "daily" ? dailyWage : 0,
          dailyHours: Math.max(1,Math.min(12,Number(map.dailyHours ? row[map.dailyHours] : workspace.policy.dailyHours || 8) || 8)),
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
      const name = row.cells[1] && row.cells[1].textContent.trim();
      const workspace = state.workspace;
      const employee = workspace && (workspace.employees || []).find(item => String(item.code || "") === code && String(item.name || "") === name);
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
    const payLabel = employee.kind === "daily" ? "الأجر اليومي:" : "الراتب الشهري:";
    const salaryText = prompt(payLabel, String(employee.kind === "daily" ? employee.dailyWage || 0 : employee.salary || 0)); if (salaryText === null) return;
    if ((employee.kind !== "daily" && !code.trim()) || !name.trim()) throw new Error("الرقم الوظيفي مطلوب للموظف الرسمي والاسم مطلوب للجميع.");
    if (code.trim() && (workspace.employees || []).some(item => item.id !== id && String(item.code).toLowerCase() === code.trim().toLowerCase())) throw new Error("الرقم الوظيفي مستخدم لموظف آخر.");
    const salary = Number(salaryText); if (!Number.isFinite(salary) || salary < 0 || (employee.kind === "daily" && salary <= 0)) throw new Error("الراتب أو الأجر اليومي غير صحيح.");
    const before = {code:employee.code||"",name:employee.name||"",department:employee.department||"",job:employee.job||"",costCenter:employee.costCenter||"",salary:Number(employee.salary||0),dailyWage:Number(employee.dailyWage||0),kind:employee.kind||"official"};
    Object.assign(employee, { code:code.trim(), name:name.trim(), department:department.trim(), job:job.trim(), costCenter:costCenter.trim() });
    if (employee.kind === "daily") employee.dailyWage = salary; else { employee.salary = salary; employee.salaryMissing = salary <= 0; }
    employee.history = Array.isArray(employee.history) ? employee.history : [];
    employee.history.push({at:new Date().toISOString(), action:"manual-update", by:"مستخدم", fields:["code","name","department","job","costCenter","salary"], before, after:{code:employee.code,name:employee.name,department:employee.department,job:employee.job,costCenter:employee.costCenter,salary:employee.salary,dailyWage:employee.dailyWage,kind:employee.kind}});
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
    const referenced = (workspace.entries || []).some(row => row.employeeId === id) ||
      (workspace.deletedEntries || []).some(row => row.employeeId === id) ||
      (workspace.assignments || []).some(tab => (tab.employeeReviews || []).some(review => review.employeeId === id));
    if (referenced) throw new Error("لا يمكن حذف موظف مرتبط بسجلات أو مراجعات سابقة. يمكنك إيقافه بدلاً من الحذف لحفظ التاريخ.");
    if (!confirm("هل تريد حذف ملف الموظف " + employee.name + "؟")) return;
    workspace.employees = workspace.employees.filter(item => item.id !== id);
    await save(workspace, "تم حذف ملف الموظف.");
  }
  async function correctAndResubmit(entryId) {
    if(!can("overtime_record")) throw new Error("لا تملك صلاحية تعديل سجلات الموظفين المعادة وإعادة إرسالها.");
    const workspace=await current(), selected=(workspace.entries||[]).find(row=>row.id===entryId);
    if(!selected || selected.status!=="rejected_hours" || !selected.assignmentDayChangeRequested) throw new Error("هذا السجل ليس ضمن التعديلات المطلوبة.");
    const records=(workspace.entries||[]).filter(row=>row.assignmentId===selected.assignmentId && row.employeeId===selected.employeeId && row.status==="rejected_hours" && row.assignmentDayChangeRequested);
    if(!records.length) throw new Error("لا توجد سجلات معادة لهذا الموظف.");
    if(!confirm("يوجد "+records.length+" سجل/سجلات معادة للموظف "+selected.employeeName+". يجب مراجعة وتصحيح جميع الأيام قبل إعادة الإرسال. هل تريد المتابعة؟")) return;
    for(const entry of records) {
      const start=prompt("تاريخ "+entry.date+" — وقت بداية العمل (HH:MM):",entry.start); if(start===null) return;
      const end=prompt("تاريخ "+entry.date+" — وقت نهاية العمل (HH:MM):",entry.end); if(end===null) return;
      const breakText=prompt("تاريخ "+entry.date+" — الاستراحة بالدقائق:",String(entry.breakMinutes||0)); if(breakText===null) return;
      const note=prompt("تاريخ "+entry.date+" — بيان أو ملاحظة التصحيح:",entry.note||""); if(note===null) return;
      if(!/^([01]\\d|2[0-3]):[0-5]\\d$/.test(start)||!/^([01]\\d|2[0-3]):[0-5]\\d$/.test(end)) throw new Error("أدخل وقتاً صحيحاً بصيغة 24 ساعة.");
      const breakMinutes=Number(breakText); if(!Number.isInteger(breakMinutes)||breakMinutes<0||breakMinutes>720) throw new Error("مدة الاستراحة غير صحيحة.");
      Object.assign(entry,{start,end,breakMinutes,note,updatedAt:new Date().toISOString()});
    }
    await save(workspace,"تم حفظ تصحيحات جميع أيام الموظف. جارٍ إعادة إرساله للمراجعة…");
    await request("/api/overtime/workspaces/"+encodeURIComponent(workspace.id)+"/assignments/"+encodeURIComponent(selected.assignmentId)+"/employees/"+encodeURIComponent(selected.employeeId)+"/resubmit","POST",{});
    $("refresh").click();
    say("تم تصحيح جميع سجلات الموظف وإعادة إرساله للمراجعة بنجاح.");
  }
  function renderReturnedActions() {
    const body = $("entries"); if (!body) return;
    const rows = state.workspace && state.workspace.entries || [];
    body.querySelectorAll("tr").forEach(row => {
      if (row.querySelector("[data-returned-edit]") || row.querySelector(".empty")) return;
      const date = row.cells[0] && row.cells[0].textContent.trim();
      const code = row.cells[1] && row.cells[1].textContent.trim();
      const department = row.cells[3] && row.cells[3].textContent.trim();
      const record = rows.find(item => item.date === date && String(item.employeeCode || "") === code && String(item.department || "") === department && item.status === "rejected_hours" && item.assignmentDayChangeRequested);
      if (!record) return;
      row.classList.add("ot2-returned");
      const cell = document.createElement("td"); cell.className = "ot2-row-actions";
      cell.innerHTML = '<button class="btn" type="button" data-returned-edit="' + esc(record.id) + '">تصحيح وإعادة إرسال</button>';
      row.appendChild(cell);
    });
    const head = body.closest("table") && body.closest("table").querySelector("thead tr");
    if(head&&!head.querySelector('[data-entry-head]')){const th=document.createElement("th");th.textContent="إجراء";th.dataset.entryHead="1";th.dataset.returnedHead="1";head.appendChild(th);}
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

  function addPolicyAndPayroll() {
    const app=$("app"), metrics=app&&app.querySelector(".metrics");
    if (!app || $("ot2-policy-payroll")) return;
    const panel=document.createElement("section"); panel.id="ot2-policy-payroll"; panel.className="panel";
    panel.innerHTML='<div class="section-head"><div><span>إعدادات الاحتساب والتسليم</span><h2>سياسة الأجر الإضافي وكشف المستحقات</h2><p>تُطبّق السياسة عند حفظ السجلات الجديدة أو تصحيحها. اعتماد المستحقات إجراء منفصل بعد اعتماد الساعات.</p></div></div><div class="form-grid"><label>ساعات الدوام اليومية<input id="ot2-daily-hours" type="number" min="1" max="12" step=".25"></label><label>قسمة الراتب الشهري<input id="ot2-month-divisor" type="number" min="1" max="31" step="1"></label><label>الحد اليومي الإجمالي<input id="ot2-daily-limit" type="number" min="1" max="24" step=".25"></label><label>ساعات رمضان<input id="ot2-ramadan-hours" type="number" min="1" max="12" step=".25"></label><label><span>تطبيق ساعات رمضان</span><input id="ot2-ramadan" type="checkbox"></label><label>معامل اليوم العادي<input id="ot2-factor-ordinary" type="number" min="1" max="5" step=".05"></label><label>معامل العمل الليلي<input id="ot2-factor-night" type="number" min="1" max="5" step=".05"></label><label>معامل الراحة الأسبوعية<input id="ot2-factor-rest" type="number" min="1" max="5" step=".05"></label><label>معامل العطلة الرسمية<input id="ot2-factor-holiday" type="number" min="1" max="5" step=".05"></label></div><div class="actions"><button id="ot2-save-policy" class="btn" type="button">حفظ سياسة الاحتساب</button><span class="ot2-hint" id="ot2-policy-hint"></span></div><hr><h3>كشف المستحقات</h3><div class="form-grid"><label>من شهر<input id="ot2-payroll-from" type="month"></label><label>إلى شهر<input id="ot2-payroll-to" type="month"></label><label>العملة<select id="ot2-payroll-currency"><option value="">جميع العملات</option><option>YER</option><option>USD</option><option>SAR</option><option>EUR</option><option>AED</option></select></label></div><div id="ot2-payroll-summary" class="cards"></div><div class="actions"><button id="ot2-export-xlsx" class="btn ghost" type="button">تصدير تقرير Excel</button><button id="ot2-payroll-approve" class="btn" type="button">اعتماد المستحقات للفترة</button><button id="ot2-payroll-reject" class="btn ot2-danger" type="button">إرجاع كشف المستحقات</button></div>';
    if(metrics)metrics.after(panel); else app.prepend(panel);
    const month=new Date().toISOString().slice(0,7); $("ot2-payroll-from").value=month; $("ot2-payroll-to").value=month;
    $("ot2-save-policy").addEventListener("click",savePolicy);
    ["ot2-payroll-from","ot2-payroll-to","ot2-payroll-currency"].forEach(id=>$(id).addEventListener("change",renderPayrollSummary));
    $("ot2-export-xlsx").addEventListener("click",exportExcelReport);
    $("ot2-payroll-approve").addEventListener("click",()=>runPayroll("approve"));
    $("ot2-payroll-reject").addEventListener("click",()=>runPayroll("reject"));
    renderPolicy(); renderPayrollSummary();
  }
  async function renderPolicy() {
    try {
      const workspace=await current(), policy=workspace.policy||{}, factors=policy.factors||{};
      $("ot2-daily-hours").value=policy.dailyHours||8; $("ot2-month-divisor").value=policy.monthDivisor||30;
      $("ot2-daily-limit").value=policy.dailyLimit||12; $("ot2-ramadan-hours").value=policy.ramadanHours||6;
      $("ot2-ramadan").checked=policy.ramadan===true;
      ["ordinary","night","rest","holiday"].forEach(key=>$("ot2-factor-"+key).value=factors[key]||({ordinary:1.5,night:2,rest:2,holiday:2}[key]));
      $("ot2-policy-hint").textContent=can("overtime_manage_policy")?"تستطيع تعديل السياسة وفق صلاحيتك.":"عرض فقط — لا تملك صلاحية تعديل سياسة الاحتساب.";
      $("ot2-save-policy").hidden=!can("overtime_manage_policy");
      $("ot2-policy-payroll").querySelectorAll("input").forEach(input=>{if(input.type!=="checkbox")input.disabled=!can("overtime_manage_policy");else input.disabled=!can("overtime_manage_policy");});
    } catch(error) { say(error.message,true); }
  }
  async function savePolicy() {
    if(!can("overtime_manage_policy")) return say("لا تملك صلاحية إدارة سياسة الاحتساب.",true);
    try {
      const workspace=await current();
      const num=(id,min,max)=>{const value=Number($(id).value);if(!Number.isFinite(value)||value<min||value>max)throw new Error("تحقق من قيم سياسة الاحتساب.");return value;};
      workspace.policy={...(workspace.policy||{}),dailyHours:num("ot2-daily-hours",1,12),monthDivisor:num("ot2-month-divisor",1,31),dailyLimit:num("ot2-daily-limit",1,24),ramadanHours:num("ot2-ramadan-hours",1,12),ramadan:$("ot2-ramadan").checked,factors:{ordinary:num("ot2-factor-ordinary",1,5),night:num("ot2-factor-night",1,5),rest:num("ot2-factor-rest",1,5),holiday:num("ot2-factor-holiday",1,5)}};
      await save(workspace,"تم حفظ سياسة الاحتساب. ستُستخدم عند تسجيل الساعات أو تصحيحها لاحقاً.");
      await renderPolicy();
    } catch(error) { say(error.message,true); }
  }

  async function exportExcelReport() {
    if(!can("overtime_export")) return say("لا تملك صلاحية تصدير تقارير Excel.",true);
    if(!window.XLSX) return say("مكتبة Excel غير متاحة حالياً.",true);
    try {
      const workspace=await current(),from=$("ot2-payroll-from").value,to=$("ot2-payroll-to").value,currency=$("ot2-payroll-currency").value;
      const rows=(workspace.entries||[]).filter(row=>(!from||row.date>=from+"-01")&&(!to||row.date<=to+"-31")&&(!currency||row.currency===currency)&&!row.voidedAt&&row.status!=="voided");
      const detail=rows.map(row=>({"التاريخ":row.date,"الرقم الوظيفي":row.employeeCode,"اسم الموظف":row.employeeName,"الإدارة":row.department,"الوظيفة":row.employeeJob,"مركز التكلفة":row.assignedCostCenter||row.originalCostCenter,"من":row.start,"إلى":row.end,"الاستراحة بالدقائق":row.breakMinutes,"الساعات":row.hours,"نوع اليوم":row.typeLabel,"الأجر بالساعة":row.hourlyRate,"المعامل":row.factor,"المبلغ":row.amount,"العملة":row.currency,"الحالة":row.status,"ملاحظة":row.note||""}));
      const byEmployee=new Map();
      rows.forEach(row=>{const key=[row.employeeId,row.currency].join("|");if(!byEmployee.has(key))byEmployee.set(key,{"الرقم الوظيفي":row.employeeCode,"اسم الموظف":row.employeeName,"الإدارة":row.department,"العملة":row.currency,"عدد السجلات":0,"إجمالي الساعات":0,"إجمالي المبلغ":0});const item=byEmployee.get(key);item["عدد السجلات"]++;item["إجمالي الساعات"]+=Number(row.hours||0);item["إجمالي المبلغ"]+=Number(row.amount||0);});
      const byDepartment=new Map();
      rows.forEach(row=>{const key=[row.department,row.currency].join("|");if(!byDepartment.has(key))byDepartment.set(key,{"الإدارة":row.department,"العملة":row.currency,"عدد السجلات":0,"إجمالي الساعات":0,"إجمالي المبلغ":0});const item=byDepartment.get(key);item["عدد السجلات"]++;item["إجمالي الساعات"]+=Number(row.hours||0);item["إجمالي المبلغ"]+=Number(row.amount||0);});
      const book=XLSX.utils.book_new();
      const add=(name,data)=>XLSX.utils.book_append_sheet(book,XLSX.utils.json_to_sheet(data.length?data:[{"ملاحظة":"لا توجد بيانات"}]),name);
      add("تفاصيل الساعات",detail); add("ملخص الموظفين",Array.from(byEmployee.values())); add("ملخص الإدارات",Array.from(byDepartment.values()));
      XLSX.writeFile(book,"تقرير_الأجر_الإضافي_"+(from||"كل_الفترات")+"_"+(to||"").replace(/-/g,"")+".xlsx");
      say("تم تصدير تقرير Excel بثلاث أوراق: التفاصيل، الموظفون، والإدارات.");
    } catch(error) { say(error.message,true); }
  }

  async function renderPayrollSummary() {
    const host=$("ot2-payroll-summary"); if(!host)return;
    try {
      const workspace=await current(),from=$("ot2-payroll-from").value,to=$("ot2-payroll-to").value,currency=$("ot2-payroll-currency").value;
      if(from&&to&&from>to) throw new Error("شهر البداية يجب ألا يتجاوز شهر النهاية.");
      const selected=(workspace.entries||[]).filter(row=>(!from||row.date>=from+"-01")&&(!to||row.date<=to+"-31")&&(!currency||row.currency===currency)&&!row.voidedAt&&row.status!=="voided");
      const map={}; selected.forEach(row=>{const key=(row.currency||"YER")+"|"+(row.status||"draft");if(!map[key])map[key]={currency:row.currency||"YER",status:row.status||"draft",count:0,hours:0,amount:0};map[key].count++;map[key].hours+=Number(row.hours||0);map[key].amount+=Number(row.amount||0);});
      const labels={draft:"مسودة",pending_hours:"بانتظار اعتماد الساعات",rejected_hours:"معاد للتعديل",pending_payroll:"بانتظار اعتماد المستحقات",approved:"معتمد نهائياً",rejected_payroll:"مرفوض مستحقات"};
      host.innerHTML=Object.values(map).sort((a,b)=>a.currency.localeCompare(b.currency)||a.status.localeCompare(b.status)).map(item=>'<article class="card"><div><strong>'+esc(item.currency)+' · '+esc(labels[item.status]||item.status)+'</strong><small>'+item.count+' سجل · '+item.hours.toFixed(2)+' ساعة</small></div><strong>'+item.amount.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2})+' '+esc(item.currency)+'</strong></article>').join("")||'<div class="empty">لا توجد سجلات ضمن الفترة المحددة.</div>';
      const pending=selected.filter(row=>row.status==="pending_payroll");
      $("ot2-payroll-approve").disabled=!can("overtime_approve_payroll")||!pending.length;
      $("ot2-payroll-reject").disabled=!can("overtime_approve_payroll")||!pending.length;
      $("ot2-payroll-approve").hidden=!can("overtime_approve_payroll"); $("ot2-payroll-reject").hidden=!can("overtime_approve_payroll");
    } catch(error) { host.textContent=error.message; }
  }
  async function runPayroll(action) {
    if(!can("overtime_approve_payroll")) return say("لا تملك صلاحية اعتماد المستحقات.",true);
    const from=$("ot2-payroll-from").value,to=$("ot2-payroll-to").value,currency=$("ot2-payroll-currency").value;
    if(from&&to&&from>to) return say("شهر البداية يجب ألا يتجاوز شهر النهاية.",true);
    const reason=action==="reject"?prompt("سبب إرجاع كشف المستحقات (إلزامي):"):"";
    if(action==="reject"&&(!reason||!reason.trim())) return say("سبب إرجاع كشف المستحقات إلزامي.",true);
    if(!confirm(action==="approve"?"هل تريد اعتماد جميع السجلات التي اجتازت اعتماد الساعات ضمن الفترة المحددة؟":"هل تريد إرجاع جميع السجلات التي تنتظر اعتماد المستحقات ضمن الفترة المحددة؟")) return;
    try {
      const workspace=await current();
      const result=await request("/api/overtime/workspaces/"+encodeURIComponent(workspace.id)+"/payroll/"+action,"POST",{from,to,currency,reason});
      say(action==="approve"?"تم اعتماد "+result.count+" سجلاً نهائياً.":"تم إرجاع "+result.count+" سجلاً مع تسجيل السبب.");
      $("refresh").click(); setTimeout(renderPayrollSummary,500);
    } catch(error) { say(error.message,true); }
  }


  async function editAssignmentGroup(groupId) {
    if(!can("overtime_edit")) throw new Error("لا تملك صلاحية تعديل التكليفات.");
    const workspace=await current(), group=(workspace.assignmentGroups||[]).find(item=>item.id===groupId);
    if(!group) throw new Error("التكليف الرئيسي غير موجود.");
    const tabs=(group.tabIds||[]).map(id=>(workspace.assignments||[]).find(item=>item.id===id)).filter(Boolean);
    if(tabs.some(tab=>(tab.workflowStatus||"draft")!=="draft")) throw new Error("لا يمكن تعديل التكليف بعد بدء المراجعة.");
    const number=prompt("رقم التكليف:",group.number||""); if(number===null)return;
    const title=prompt("عنوان التكليف:",group.title||""); if(title===null)return;
    const fromDate=prompt("من تاريخ (YYYY-MM-DD):",group.fromDate||""); if(fromDate===null)return;
    const toDate=prompt("إلى تاريخ (YYYY-MM-DD):",group.toDate||""); if(toDate===null)return;
    if(!/^\d{4}-\d{2}-\d{2}$/.test(fromDate)||!/^\d{4}-\d{2}-\d{2}$/.test(toDate)||fromDate>toDate||!title.trim()) throw new Error("تحقق من عنوان التكليف وفترة التاريخ.");
    Object.assign(group,{number:number.trim(),title:title.trim(),fromDate,toDate});
    tabs.forEach(tab=>Object.assign(tab,{number:group.number,title:group.title,fromDate,toDate}));
    await save(workspace,"تم تعديل التكليف الرئيسي وتحديث تبويبات الإدارات.");
  }
  async function deleteAssignmentGroup(groupId) {
    if(!can("overtime_delete")) throw new Error("لا تملك صلاحية حذف التكليفات.");
    const workspace=await current(), group=(workspace.assignmentGroups||[]).find(item=>item.id===groupId);
    if(!group) throw new Error("التكليف الرئيسي غير موجود.");
    const ids=new Set(group.tabIds||[]), tabs=(workspace.assignments||[]).filter(tab=>ids.has(tab.id));
    if(tabs.some(tab=>(tab.workflowStatus||"draft")!=="draft")||(workspace.entries||[]).some(row=>ids.has(row.assignmentId))) throw new Error("لا يمكن حذف تكليف بدأ التسجيل أو المراجعة. احتفظ بالسجلات لأغراض التدقيق.");
    if(!confirm("حذف التكليف الرئيسي وتبويباته؟ لن يتم حذف أي سجل ساعات.")) return;
    workspace.assignments=workspace.assignments.filter(tab=>!ids.has(tab.id));
    workspace.assignmentGroups=workspace.assignmentGroups.filter(item=>item.id!==groupId);
    await save(workspace,"تم حذف التكليف الفارغ.");
  }
  async function addAssignmentDepartment(groupId) {
    if(!can("overtime_record")) throw new Error("لا تملك صلاحية إضافة إدارة للتكليف.");
    const workspace=await current(), group=(workspace.assignmentGroups||[]).find(item=>item.id===groupId);
    if(!group) throw new Error("التكليف الرئيسي غير موجود.");
    const tabs=(group.tabIds||[]).map(id=>(workspace.assignments||[]).find(item=>item.id===id)).filter(Boolean);
    if(tabs.some(tab=>(tab.workflowStatus||"draft")!=="draft")) throw new Error("أكمل مراجعة التبويبات الحالية قبل إضافة إدارة جديدة.");
    const department=prompt("اسم الإدارة الجديدة:"); if(department===null)return;
    if(!department.trim()||(group.departments||[]).some(value=>value.trim()===department.trim())) throw new Error("اسم الإدارة فارغ أو مضاف مسبقاً.");
    const id="asg_"+crypto.randomUUID().replace(/-/g,"");
    workspace.assignments.push({id,number:group.number||"",department:department.trim(),fromDate:group.fromDate,toDate:group.toDate,title:group.title||"بيان تكليف عمل إضافي",description:"",status:"open",createdAt:new Date().toISOString(),createdBy:"مستخدم",workflowStatus:"draft",employeeReviews:[],reviewHistory:[],masterAssignmentId:group.id,masterNumber:group.number||""});
    group.departments=Array.isArray(group.departments)?group.departments.concat([department.trim()]):[department.trim()];
    group.tabIds=Array.isArray(group.tabIds)?group.tabIds.concat([id]):[id];
    await save(workspace,"تمت إضافة تبويب الإدارة إلى التكليف الرئيسي.");
  }
  function renderAssignmentActions() {
    const host=$("assignment-cards"); if(!host)return;
    host.querySelectorAll(".card").forEach(card=>{
      if(card.dataset.ot2Actions==="1")return;
      const strong=card.querySelector("strong"); if(!strong)return;
      const number=(strong.textContent.split("—")[0]||"").trim();
      const group=(state.workspace&&state.workspace.assignmentGroups||[]).find(item=>String(item.number||"دون رقم")+" — "+String(item.title||"")===strong.textContent.trim()) ||
        (state.workspace&&state.workspace.assignmentGroups||[]).find(item=>String(item.number||"دون رقم")===number);
      if(!group)return;
      const actions=card.querySelector(".card-actions")||document.createElement("div");
      actions.classList.add("card-actions");
      if(can("overtime_edit")) actions.insertAdjacentHTML("beforeend",'<button class="btn ghost" type="button" data-group-edit="'+esc(group.id)+'">تعديل التكليف</button>');
      if(can("overtime_record")) actions.insertAdjacentHTML("beforeend",'<button class="btn ghost" type="button" data-group-add-dept="'+esc(group.id)+'">إضافة إدارة</button>');
      if(can("overtime_delete")) actions.insertAdjacentHTML("beforeend",'<button class="btn ghost ot2-danger" type="button" data-group-delete="'+esc(group.id)+'">حذف التكليف</button>');
      if(!card.contains(actions))card.appendChild(actions);
      card.dataset.ot2Actions="1";
    });
  }
  async function editDraftEntry(entryId) {
    if(!can("overtime_edit")) throw new Error("لا تملك صلاحية تعديل سجلات الساعات.");
    const workspace=await current(), entry=(workspace.entries||[]).find(row=>row.id===entryId);
    if(!entry||entry.status!=="draft") throw new Error("يمكن تعديل السجلات المسودة فقط من هذا الإجراء.");
    const start=prompt("وقت البداية:",entry.start);if(start===null)return;
    const end=prompt("وقت النهاية:",entry.end);if(end===null)return;
    const breakText=prompt("الاستراحة بالدقائق:",String(entry.breakMinutes||0));if(breakText===null)return;
    const note=prompt("البيان:",entry.note||"");if(note===null)return;
    if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(start)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(end))throw new Error("وقت البداية أو النهاية غير صحيح.");
    const breakMinutes=Number(breakText);if(!Number.isInteger(breakMinutes)||breakMinutes<0||breakMinutes>720)throw new Error("مدة الاستراحة غير صحيحة.");
    Object.assign(entry,{start,end,breakMinutes,note});
    await save(workspace,"تم تعديل سجل الساعات وإعادة احتساب المبلغ وفق السياسة المحفوظة.");
  }
  async function deleteDraftEntry(entryId) {
    if(!can("overtime_delete")) throw new Error("لا تملك صلاحية حذف سجلات الساعات.");
    const workspace=await current(), entry=(workspace.entries||[]).find(row=>row.id===entryId);
    if(!entry||entry.status!=="draft") throw new Error("يمكن حذف السجلات المسودة فقط.");
    if(!confirm("حذف سجل "+entry.employeeName+" بتاريخ "+entry.date+"؟"))return;
    workspace.entries=workspace.entries.filter(row=>row.id!==entryId);
    await save(workspace,"تم حذف سجل الساعات المسودة.");
  }
  function renderDraftEntryActions() {
    const body=$("entries");if(!body)return;
    const rows=state.workspace&&state.workspace.entries||[];
    body.querySelectorAll("tr").forEach(row=>{
      if(row.querySelector("[data-entry-edit]")||row.querySelector(".empty"))return;
      const date=row.cells[0]&&row.cells[0].textContent.trim(),code=row.cells[1]&&row.cells[1].textContent.trim(),department=row.cells[3]&&row.cells[3].textContent.trim();
      const record=rows.find(item=>item.date===date&&String(item.employeeCode||"")===code&&String(item.department||"")===department&&item.status==="draft");
      if(!record)return;
      const cell=document.createElement("td");cell.className="ot2-row-actions";
      if(can("overtime_edit"))cell.insertAdjacentHTML("beforeend",'<button class="btn ghost" type="button" data-entry-edit="'+esc(record.id)+'">تعديل</button>');
      if(can("overtime_delete"))cell.insertAdjacentHTML("beforeend",'<button class="btn ghost ot2-danger" type="button" data-entry-delete="'+esc(record.id)+'">حذف</button>');
      row.appendChild(cell);
    });
    const head=body.closest("table")&&body.closest("table").querySelector("thead tr");
    if(head&&!head.querySelector('[data-entry-head]')){const th=document.createElement("th");th.textContent="إجراء";th.dataset.entryHead="1";th.dataset.returnedHead="1";head.appendChild(th);}
  }

  function printCss() {
    if ($("ot2-print-style")) return;
    const style=document.createElement("style");style.id="ot2-print-style";
    style.textContent="@media print{@page{size:A4 landscape;margin:10mm}#employees,#assignments,#daily{display:none!important}body{background:#fff!important}.ot2{max-width:none;padding:0}.hero-actions,.steps,.toolbar,.form-grid,.day-nav,.actions,.ot2-extra,button{display:none!important}.panel{break-inside:avoid;border:0;padding:8px;margin:4px 0}.table-wrap{overflow:visible;border:0}table{min-width:0;width:100%;font-size:9px}th,td{padding:5px;border:1px solid #bbb}.hero{background:#fff!important;color:#111!important;box-shadow:none;border:1px solid #777;padding:10px}.hero p,.eyebrow{color:#333!important}.metrics{grid-template-columns:repeat(4,1fr)}.metrics article{border:1px solid #aaa;padding:6px}.metrics b{font-size:16px}}";
    document.head.appendChild(style);
  }
  function observe() {
    const employees=$("employee-rows"), entries=$("entries"), assignments=$("assignment-cards");
    if (employees && !employees.dataset.enhanced) { employees.dataset.enhanced="1"; new MutationObserver(renderEmployeeActions).observe(employees,{childList:true}); }
    if (entries && !entries.dataset.enhanced) { entries.dataset.enhanced="1"; new MutationObserver(()=>{renderReturnedActions();renderDraftEntryActions();}).observe(entries,{childList:true}); }
    if (assignments && !assignments.dataset.enhanced) { assignments.dataset.enhanced="1"; new MutationObserver(renderAssignmentActions).observe(assignments,{childList:true}); }
    renderEmployeeActions(); renderReturnedActions(); renderDraftEntryActions(); renderAssignmentActions();
  }
  document.addEventListener("click", async event => {
    const edit=event.target.closest("[data-employee-edit]"), toggle=event.target.closest("[data-employee-toggle]"), del=event.target.closest("[data-employee-delete]"), returned=event.target.closest("[data-returned-edit]"), groupEdit=event.target.closest("[data-group-edit]"), groupDelete=event.target.closest("[data-group-delete]"), groupAdd=event.target.closest("[data-group-add-dept]"), entryEdit=event.target.closest("[data-entry-edit]"), entryDelete=event.target.closest("[data-entry-delete]");
    try {
      if (edit) { if (!can("overtime_manage_workspaces")) throw new Error("لا تملك صلاحية تعديل الموظفين."); await editEmployee(edit.dataset.employeeEdit); }
      else if (toggle) { if (!can("overtime_manage_workspaces")) throw new Error("لا تملك صلاحية إيقاف الموظفين."); await toggleEmployee(toggle.dataset.employeeToggle); }
      else if (del) { if (!can("overtime_manage_workspaces")) throw new Error("لا تملك صلاحية حذف الموظفين."); await deleteEmployee(del.dataset.employeeDelete); }
      else if (returned) await correctAndResubmit(returned.dataset.returnedEdit);
      else if (groupEdit) await editAssignmentGroup(groupEdit.dataset.groupEdit);
      else if (groupDelete) await deleteAssignmentGroup(groupDelete.dataset.groupDelete);
      else if (groupAdd) await addAssignmentDepartment(groupAdd.dataset.groupAddDept);
      else if (entryEdit) await editDraftEntry(entryEdit.dataset.entryEdit);
      else if (entryDelete) await deleteDraftEntry(entryDelete.dataset.entryDelete);
    } catch (error) { say(error.message, true); }
  });
  async function init() {
    try {
      await loadPermissions(); addStyles(); addEmployeeTools(); ensureRestoreAndPrint(); addPolicyAndPayroll(); printCss();
      const observer=new MutationObserver(() => { if (!$("app").hidden) { addEmployeeTools(); ensureRestoreAndPrint(); addPolicyAndPayroll(); observe(); renderPolicy(); renderPayrollSummary(); } });
      observer.observe($("app"),{childList:true,attributes:true,attributeFilter:["hidden"]});
      const select=$("workspace"); if (select) select.addEventListener("change",()=>{current().then(()=>{observe();renderPolicy();renderPayrollSummary();}).catch(error=>say(error.message,true));});
      const refresh=$("refresh"); if (refresh) refresh.addEventListener("click",()=>{setTimeout(()=>current().then(()=>{observe();renderPolicy();renderPayrollSummary();}).catch(()=>{}),400);});
      setTimeout(()=>current().then(()=>{observe();renderPolicy();renderPayrollSummary();}).catch(()=>{}),800);
    } catch (error) { say(error.message, true); }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded",init); else init();
})();