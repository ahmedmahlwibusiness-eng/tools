(function () {
  'use strict';
  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };
  var loginForm = $('#ot-login-form'), loginBox = $('#ot-login'), appBox = $('#ot-app'), viewRoot = $('#ot-view'), nav = $('#ot-nav'), dialogEl = $('#ot-dialog');
  if (!loginForm || !viewRoot || !window.TG) return;

  var serviceToken = '', ssoMode = false, user = null, company = null;
  var departments = [], employees = [], batches = [], requests = [], settings = [], holidays = [], logs = [];
  var activeView = 'dashboard', selectedBatch = '', reportData = null, activeReportTab = 'batch', quickRowSeq = 0;

  var roleLabels = {
    department_head: 'رئيس القسم',
    admin_affairs: 'الشؤون الإدارية',
    auditor: 'مراجع الحسابات',
    system_admin: 'مدير النظام'
  };
  var statusLabels = {
    draft: 'مسودة',
    pending_admin: 'بانتظار الشؤون الإدارية',
    pending_audit: 'بانتظار مراجع الحسابات',
    returned_for_edit: 'معادة للتعديل',
    approved_for_print: 'معتمدة وجاهزة للطباعة',
    rejected: 'مرفوضة',
    paid: 'تم الصرف'
  };
  var dayTypeLabels = { regular: 'عادي', friday: 'جمعة', holiday: 'عطلة رسمية' };

  function esc(v) {
    return String(v === null || v === undefined ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function num(v) { return Number(v || 0).toLocaleString('ar-YE', { minimumFractionDigits: 0, maximumFractionDigits: 2 }); }
  function day(v) { return String(v || '').slice(0, 10); }
  function roleIs() { return user && user.role; }
  function canAdmin() { return roleIs() === 'system_admin'; }
  function canHead() { return roleIs() === 'department_head' || canAdmin(); }
  function canAdminReview() { return roleIs() === 'admin_affairs' || canAdmin(); }
  function canAudit() { return roleIs() === 'auditor' || canAdmin(); }

  function message(text, kind) {
    var n = $('#ot-message');
    if (!n) return;
    n.textContent = text || '';
    n.className = 'ot-message' + (kind ? ' ' + kind : '');
  }
  function loginMessage(text, kind) {
    var n = $('#ot-login-message');
    if (!n) return;
    n.textContent = text || '';
    n.className = 'ot-message' + (kind ? ' ' + kind : '');
  }
  function tokenHeaders(center, authToken) {
    var h = { 'Content-Type': 'application/json' };
    if (center) h.Authorization = 'Bearer ' + center;
    if (authToken) h['X-Overtime-Session'] = authToken;
    return h;
  }

  async function api(path, method, data) {
    var center = await TG.getIdToken();
    if (!center) throw new Error('انتهت جلسة مركز الأدوات. سجّل الدخول إلى المركز مجدداً.');
    var options = { method: method || 'GET', headers: tokenHeaders(center, serviceToken) };
    if (data !== undefined) options.body = JSON.stringify(data);
    var response;
    try { response = await fetch('/api/overtime' + path, options); }
    catch (e) { throw new Error('تعذر الاتصال بخادم الأجر الإضافي. تحقق من اتصال الشبكة.'); }
    var payload = await response.json().catch(function () { return {}; });
    if (!response.ok) {
      var error = new Error((payload && payload.error && payload.error.message) || 'تعذر إكمال الطلب (' + response.status + ').');
      error.status = response.status;
      error.conflict = payload && payload.error && payload.error.conflict;
      throw error;
    }
    return payload;
  }

  function openDialog(opts) {
    return new Promise(function (resolve) {
      if (!dialogEl || typeof dialogEl.showModal !== 'function') { resolve(null); return; }
      var fieldsHtml = (opts.fields || []).map(function (f) {
        if (f.type === 'textarea') {
          return '<label class="ot-field"><span>' + esc(f.label) + '</span><textarea name="' + esc(f.name) + '" ' + (f.required ? 'required' : '') + ' placeholder="' + esc(f.placeholder || '') + '">' + esc(f.value || '') + '</textarea></label>';
        }
        if (f.type === 'select') {
          return '<label class="ot-field"><span>' + esc(f.label) + '</span><select name="' + esc(f.name) + '" ' + (f.required ? 'required' : '') + '>' + f.options + '</select></label>';
        }
        return '<label class="ot-field"><span>' + esc(f.label) + '</span><input name="' + esc(f.name) + '" type="' + esc(f.type || 'text') + '" value="' + esc(f.value || '') + '" ' + (f.extra || '') + ' ' + (f.required ? 'required' : '') + '></label>';
      }).join('');

      dialogEl.innerHTML =
        '<form method="dialog" id="ot-dialog-form">' +
        '<div class="ot-dialog-head"><h3>' + esc(opts.title || 'تأكيد الإجراء') + '</h3>' +
        '<button type="button" class="ot-dialog-close" data-dialog-cancel aria-label="إغلاق">×</button></div>' +
        '<div class="ot-dialog-body">' +
        (opts.summary ? '<div class="ot-dialog-summary">' + opts.summary + '</div>' : '') +
        (fieldsHtml ? '<div style="display:grid;gap:11px">' + fieldsHtml + '</div>' : '') +
        '</div>' +
        '<div class="ot-dialog-foot">' +
        '<button type="button" class="ot-btn secondary" data-dialog-cancel>إلغاء</button>' +
        '<button type="submit" class="ot-btn ' + esc(opts.confirmKind || 'primary') + '">' + esc(opts.confirmLabel || 'تأكيد') + '</button>' +
        '</div></form>';

      function cleanup(val) {
        dialogEl.removeEventListener('cancel', onCancel);
        if (dialogEl.open) dialogEl.close();
        resolve(val);
      }
      function onCancel(e) { e.preventDefault(); cleanup(null); }
      dialogEl.addEventListener('cancel', onCancel);
      $$('[data-dialog-cancel]', dialogEl).forEach(function (btn) {
        btn.addEventListener('click', function () { cleanup(null); });
      });
      $('#ot-dialog-form', dialogEl).addEventListener('submit', function (e) {
        e.preventDefault();
        var values = {};
        new FormData(e.target).forEach(function (v, k) { values[k] = String(v).trim(); });
        cleanup(values);
      });
      dialogEl.showModal();
    });
  }

  function formData(form) { var out = {}; new FormData(form).forEach(function (v, k) { out[k] = String(v).trim(); }); return out; }
  function opt(value, label, selected) { return '<option value="' + esc(value) + '" ' + (selected ? 'selected' : '') + '>' + esc(label) + '</option>'; }
  function statusTag(status) {
    var cls = status === 'approved_for_print' || status === 'paid' ? 'success' : status === 'rejected' ? 'danger' : status === 'returned_for_edit' ? 'warning' : '';
    return '<span class="ot-tag ' + cls + '">' + esc(statusLabels[status] || status || '—') + '</span>';
  }
  function empty(text) { return '<div class="ot-empty">' + esc(text || 'لا توجد بيانات لعرضها.') + '</div>'; }
  function panel(title, body, actions) { return '<section class="ot-panel"><div class="ot-panel-head"><h2>' + title + '</h2>' + (actions || '') + '</div>' + body + '</section>'; }
  function field(label, name, type, extra, cls) { return '<label class="ot-field ' + (cls || '') + '"><span>' + label + '</span><input name="' + name + '" type="' + (type || 'text') + '" ' + (extra || '') + '></label>'; }
  function selectField(label, name, options, extra) { return '<label class="ot-field"><span>' + label + '</span><select name="' + name + '" ' + (extra || '') + '>' + options + '</select></label>'; }
  function textarea(label, name, extra) { return '<label class="ot-field ot-wide"><span>' + label + '</span><textarea name="' + name + '" ' + (extra || '') + '></textarea></label>'; }
  function button(text, action, id, kind) { return '<button type="button" class="ot-btn ' + (kind || 'secondary') + '" data-action="' + action + '" ' + (id ? 'data-id="' + esc(id) + '"' : '') + '>' + text + '</button>'; }

  function allowViews() {
    var items = [['dashboard', 'الرئيسية'], ['batches', 'الدفعات']];
    if (canHead()) items.push(['quick', 'تسجيل جماعي'], ['daily', 'التسجيل اليومي'], ['requests', 'طلبات التكليف']);
    if (canAdminReview() && !canHead()) items.push(['requests', 'طلبات التكليف']);
    if (canAdminReview() || canAudit()) items.push(['review', 'المراجعة والاعتماد']);
    items.push(['reports', 'التقارير والمسيرات']);
    if (canAdmin()) items.push(['employees', 'الموظفون والأقسام'], ['users', 'المستخدمون والصلاحيات'], ['settings', 'سياسات الحساب'], ['holidays', 'العطل الرسمية']);
    if (canAudit() || canAdmin()) items.push(['audit', 'سجل التدقيق']);
    return items;
  }
  function renderNav() {
    nav.innerHTML = allowViews().map(function (item) {
      return '<button type="button" data-view="' + item[0] + '" class="' + (activeView === item[0] ? 'active' : '') + '">' + item[1] + '</button>';
    }).join('');
  }

  async function loadBase() {
    var results = await Promise.all([api('/v1/company'), api('/v1/departments'), api('/v1/batches'), api('/v1/dashboard')]);
    company = results[0].company || { name: 'الشركة', default_currency: 'YER', time_zone: 'Asia/Aden' };
    departments = results[1].departments || [];
    batches = results[2].batches || [];
    return results[3].totals || results[3].summary || {};
  }
  function companyStrip() {
    $('#ot-company-strip').innerHTML =
      '<div><strong>' + esc(company.name || company.company_name || 'الشركة') + '</strong><br><small>العملة: ' + esc(company.default_currency || 'YER') + ' · المنطقة الزمنية: ' + esc(company.time_zone || 'Asia/Aden') + '</small></div>' +
      '<div>' + esc(user && (user.full_name || user.displayName)) + ' · <span class="ot-tag success">' + esc(roleLabels[roleIs()] || roleIs()) + '</span></div>';
    var chip = $('#ot-user-chip');
    if (chip) chip.textContent = (user.full_name || user.displayName || '') + ' · ' + (roleLabels[roleIs()] || '');
  }
  function batchOptions(selected) {
    return '<option value="">اختر الدفعة</option>' + batches.map(function (b) {
      return opt(b.batch_id, '#' + b.batch_no + ' · ' + (b.department_name || '') + ' · ' + day(b.from_date) + ' — ' + day(b.to_date), b.batch_id === selected);
    }).join('');
  }
  function employeeOptions(selected) {
    return '<option value="">اختر الموظف</option>' + employees.filter(function (e) { return e.is_active !== false; }).map(function (e) {
      return opt(e.employee_id, e.employee_no + ' · ' + e.full_name, e.employee_id === selected);
    }).join('');
  }
  async function loadEmployees() {
    var path = '/v1/employees';
    if (roleIs() === 'department_head' && user.department_id) path += '?departmentId=' + encodeURIComponent(user.department_id);
    var r = await api(path); employees = r.employees || []; return employees;
  }
  async function loadRequests() { var r = await api('/v1/requests'); requests = r.requests || []; }
  async function loadSettings() { var r = await api('/v1/settings'); settings = r.settings || []; }
  async function loadHolidays() { var r = await api('/v1/holidays'); holidays = r.holidays || []; }
  async function loadLogs() { var r = await api('/v1/audit-logs'); logs = r.logs || []; }
  async function refreshBatches() { var r = await api('/v1/batches'); batches = r.batches || []; }

  async function openApp() {
    loginBox.hidden = true; appBox.hidden = false;
    $('#ot-logout').hidden = ssoMode;
    var totals = await loadBase();
    companyStrip(); activeView = 'dashboard'; renderNav(); renderDashboard(totals);
  }

  function renderDashboard(totals) {
    var t = totals || {};
    var returnedCount = Number(t.returned || batches.filter(function (b) { return b.status === 'returned_for_edit'; }).length);
    viewRoot.innerHTML =
      '<div class="ot-grid">' +
      '<div class="ot-stat"><span>إجمالي الدفعات</span><strong>' + num(t.batches) + '</strong><small>جميع الفترات</small></div>' +
      '<div class="ot-stat"><span>قيد المراجعة</span><strong>' + num(t.pending) + '</strong><small>الإدارية والتدقيق</small></div>' +
      '<div class="ot-stat"><span>معتمدة / مصروفة</span><strong>' + num(t.approved) + '</strong><small>' + (returnedCount ? 'معادة للتعديل: ' + num(returnedCount) : 'جاهزة للطباعة أو الصرف') + '</small></div>' +
      '<div class="ot-stat accent"><span>إجمالي المستحقات</span><strong>' + num(t.amount) + ' ' + esc(company.default_currency) + '</strong><small>وفق السياسة السارية</small></div></div>' +
      (returnedCount && canHead() ? '<div class="ot-return-banner"><b>تنبيه:</b> لديك <b>' + num(returnedCount) + '</b> دفعة معادة للتعديل. افتحها من جدول الدفعات لمعاينة سبب الإرجاع وتعديل الورديات وإعادة إرسالها.</div>' : '') +
      panel('مراحل المعالجة والاعتماد',
        '<div class="ot-workflow"><div><b>١</b><strong>التسجيل</strong><small>إدخال جماعي ومعاينة الساعات</small></div><div><b>٢</b><strong>الشؤون الإدارية</strong><small>مراجعة التكليف وتجاوز المعامل</small></div><div><b>٣</b><strong>مراجع الحسابات</strong><small>تدقيق الساعات والمبالغ</small></div><div><b>٤</b><strong>الاعتماد للطباعة</strong><small>قفل الكشف وإصدار A4 وExcel</small></div><div><b>٥</b><strong>إثبات الصرف</strong><small>توثيق رقم سند الصرف</small></div></div>') +
      panel('أحدث الدفعات', batchTable(batches.slice(0, 10)),
        canHead() ? button('تسجيل جماعي جديد', 'go-quick', '', 'primary small') : '');
  }

  function batchTable(list) {
    if (!list || !list.length) return empty('لا توجد دفعات مسجلة بعد.');
    return '<div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>الدفعة</th><th>القسم</th><th>الفترة</th><th>الورديات</th><th>المبلغ</th><th>الحالة</th><th>إجراء</th></tr></thead><tbody>' +
      list.map(function (b) {
        var actions = button('فتح', 'open-batch', b.batch_id, 'small');
        if (canHead() && (b.status === 'draft' || b.status === 'returned_for_edit')) {
          actions += ' ' + button('ترحيل', 'submit-batch', b.batch_id, 'small primary');
        }
        return '<tr><td>#' + esc(b.batch_no) + '</td><td>' + esc(b.department_name) + '</td><td>' + day(b.from_date) + ' — ' + day(b.to_date) + '</td><td>' + num(b.shift_count) + '</td><td>' + num(b.total_amount) + ' ' + esc(company.default_currency) + '</td><td>' + statusTag(b.status) + '</td><td>' + actions + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  function renderBatches() {
    var create = canHead() ? panel('إنشاء دفعة جديدة (مسودة)',
      '<form id="ot-batch-form" class="ot-form">' +
      (canAdmin() ? selectField('القسم', 'departmentId', departments.map(function (d) { return opt(d.department_id, d.name); }).join(''), 'required') : '') +
      selectField('نوع الفترة', 'periodType', opt('daily', 'يومية') + opt('weekly', 'أسبوعية') + opt('monthly', 'شهرية') + opt('custom', 'مخصصة', true)) +
      field('من تاريخ', 'fromDate', 'date', 'required') +
      field('إلى تاريخ', 'toDate', 'date', 'required') +
      textarea('البيان العام للدفعة', 'purpose', 'required') +
      '<div class="ot-wide ot-actions"><button class="ot-btn primary" type="submit">إنشاء المسودة</button>' + button('الانتقال للتسجيل الجماعي السريع', 'go-quick') + '</div></form>') : '';
    viewRoot.innerHTML = create + panel('سجل الدفعات', batchTable(batches));
  }

  function quickRowHtml(prefill) {
    quickRowSeq += 1;
    var p = prefill || {};
    return '<div class="ot-quick-row" data-qrow="' + quickRowSeq + '">' +
      '<label class="ot-field"><span>الموظف</span><select name="employeeId" required>' + employeeOptions(p.employeeId || '') + '</select></label>' +
      '<label class="ot-field"><span>البداية</span><input name="startLocal" type="datetime-local" value="' + esc(p.startLocal || '') + '" required></label>' +
      '<label class="ot-field"><span>النهاية</span><input name="endLocal" type="datetime-local" value="' + esc(p.endLocal || '') + '" required></label>' +
      '<label class="ot-field"><span>استراحة (د)</span><input name="breakMinutes" type="number" min="0" max="480" value="' + esc(p.breakMinutes || 0) + '"></label>' +
      '<label class="ot-field"><span>مواصلات</span><input name="transportAllowance" type="number" min="0" step="0.01" value="' + esc(p.transportAllowance || '') + '" placeholder="السياسة"></label>' +
      '<label class="ot-field"><span>غرض خاص (اختياري)</span><input name="purpose" value="' + esc(p.purpose || '') + '" placeholder="البيان العام"></label>' +
      '<button type="button" class="ot-row-remove" data-action="remove-qrow" data-id="' + quickRowSeq + '" aria-label="حذف السطر">×</button>' +
      '</div>';
  }

  function appendQuickRow(prefill) {
    var box = $('#ot-quick-rows');
    if (!box) return;
    box.insertAdjacentHTML('beforeend', quickRowHtml(prefill));
  }

  function collectQuickShifts() {
    var batchPurpose = ($('#ot-quick-form [name=batchPurpose]') || {}).value || '';
    return $$('#ot-quick-rows .ot-quick-row').map(function (row) {
      return {
        employeeId: ($('[name=employeeId]', row) || {}).value || '',
        startLocal: ($('[name=startLocal]', row) || {}).value || '',
        endLocal: ($('[name=endLocal]', row) || {}).value || '',
        breakMinutes: Number(($('[name=breakMinutes]', row) || {}).value || 0),
        transportAllowance: ($('[name=transportAllowance]', row) || {}).value,
        purpose: (($('[name=purpose]', row) || {}).value || '').trim() || batchPurpose.trim()
      };
    }).filter(function (x) { return x.employeeId || x.startLocal || x.endLocal; });
  }

  async function renderQuickEntry() {
    await loadEmployees();
    quickRowSeq = 0;
    if (!employees.length) {
      viewRoot.innerHTML = panel('التسجيل الجماعي السريع', empty('لا يوجد موظفون نشطون بعد. أضف الموظفين أولاً من قسم «الموظفون والأقسام».'));
      return;
    }
    var today = new Date().toISOString().slice(0, 10);
    viewRoot.innerHTML = panel('التسجيل الجماعي السريع',
      '<form id="ot-quick-form">' +
      '<div class="ot-form">' +
      (canAdmin() ? selectField('القسم', 'departmentId', departments.map(function (d) { return opt(d.department_id, d.name); }).join(''), 'required') : '') +
      field('من تاريخ', 'fromDate', 'date', 'required value="' + today + '"') +
      field('إلى تاريخ', 'toDate', 'date', 'required value="' + today + '"') +
      field('بيان العمل الإضافي العام', 'batchPurpose', 'text', 'required maxlength="500" placeholder="مثال: إقفال شهري / صيانة طارئة"', 'ot-wide') +
      '</div>' +
      '<div class="ot-panel-head" style="margin-top:16px"><h3>الموظفون والورديات</h3>' +
      '<div class="ot-actions" style="margin:0">' +
      button('استيراد من Excel / لصق', 'import-shifts-modal', '', 'secondary small') +
      button('نسخ من آخر دفعة', 'copy-last-batch', '', 'secondary small') +
      button('إضافة سطر', 'add-qrow', '', 'secondary small') +
      '</div></div>' +
      '<div class="ot-bulk-bar">' +
      '<label class="ot-field"><span>بداية موحدة</span><input type="time" id="ot-bulk-start" value="16:00"></label>' +
      '<label class="ot-field"><span>نهاية موحدة</span><input type="time" id="ot-bulk-end" value="18:00"></label>' +
      '<label class="ot-field"><span>استراحة (دقائق)</span><input type="number" id="ot-bulk-break" min="0" max="480" value="0"></label>' +
      '<label class="ot-field"><span>غرض موحد</span><input type="text" id="ot-bulk-purpose" placeholder="اختياري"></label>' +
      button('تطبيق جماعي', 'bulk-apply', '', 'secondary') +
      '</div>' +
      '<div id="ot-quick-rows"></div>' +
      '<div id="ot-preview-panel" class="ot-preview-panel" hidden></div>' +
      '<div class="ot-actions">' +
      button('معاينة الحساب والتحقق', 'preview-entry', '', 'secondary') +
      button('حفظ كمسودة', 'save-quick-draft', '', 'secondary') +
      '<button class="ot-btn primary" type="submit">حفظ وإرسال للمراجعة</button>' +
      '</div></form>');
    appendQuickRow({ startLocal: today + 'T16:00', endLocal: today + 'T18:00' });
  }

  async function renderDaily() {
    await loadEmployees();
    var current = batches.find(function (b) { return b.batch_id === selectedBatch; }) ||
      batches.find(function (b) { return b.status === 'draft' || b.status === 'returned_for_edit'; });
    if (current) selectedBatch = current.batch_id;
    var shiftRows = [];
    if (current) {
      try {
        var r = await api('/v1/batches/' + encodeURIComponent(current.batch_id) + '/shifts');
        shiftRows = r.shifts || [];
      } catch (e) { message(e.message, 'error'); }
    }
    var locked = current && !['draft', 'returned_for_edit'].includes(current.status);
    var shiftTable = shiftRows.length ?
      '<div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>الموظف</th><th>الفترة</th><th>الغرض</th><th>فعلي / ليلي</th><th>المعامل</th><th>المستحق</th>' + (!locked ? '<th>إجراء</th>' : '') + '</tr></thead><tbody>' +
      shiftRows.map(function (s) {
        var parts = s.segments || [];
        var hours = Number(s.raw_hours || parts.reduce(function (n, x) { return n + Number(x.raw_hours || 0); }, 0));
        var night = Number(s.night_hours || parts.reduce(function (n, x) { return n + Number(x.night_hours || 0); }, 0));
        var money = Number(s.amount || parts.reduce(function (n, x) { return n + Number(x.overtime_amount || 0); }, 0));
        var rowBtns = !locked ? '<td>' + button('تعديل', 'edit-shift', s.shift_id, 'small') + ' ' + button('حذف', 'delete-shift', s.shift_id, 'small danger') + '</td>' : '';
        return '<tr><td>' + esc(s.employee_no) + ' · ' + esc(s.full_name) + '</td><td>' + esc(s.started_at) + '<br>' + esc(s.ended_at) + '</td><td>' + esc(s.purpose) + '</td><td>' + num(hours) + (night ? ' <small>(ليلي ' + num(night) + ')</small>' : '') + '</td><td>' + parts.map(function (x) { return esc(dayTypeLabels[x.day_type] || x.day_type) + ' × ' + esc(x.multiplier_snapshot); }).join('<br>') + '</td><td>' + num(money) + '</td>' + rowBtns + '</tr>';
      }).join('') + '</tbody></table></div>' : empty('لا توجد ورديات في هذه الدفعة.');

    viewRoot.innerHTML = panel('التسجيل اليومي وتعديل الدفعات', current ?
      '<div class="ot-note">الدفعة المحددة: #' + esc(current.batch_no) + ' · ' + esc(current.department_name) + ' · ' + day(current.from_date) + ' — ' + day(current.to_date) + ' · ' + statusTag(current.status) + '</div>' +
      (current.status === 'returned_for_edit' && current.return_reason ? '<div class="ot-return-banner"><b>سبب الإرجاع للتعديل:</b> ' + esc(current.return_reason) + '</div>' : '') +
      (locked ? '<div class="ot-alert">الدفعة مقفلة للتعديل في مرحلتها الحالية.</div>' :
        '<form id="ot-shift-form" class="ot-form">' +
        selectField('الدفعة', 'batchId', batchOptions(current.batch_id), 'required') +
        selectField('الموظف', 'employeeId', employeeOptions(), 'required') +
        field('بداية الوردية', 'startLocal', 'datetime-local', 'required') +
        field('نهاية الوردية', 'endLocal', 'datetime-local', 'required') +
        field('مدة الاستراحة (دقائق)', 'breakMinutes', 'number', 'min="0" max="480" value="0"') +
        field('بدل المواصلات (اختياري)', 'transportAllowance', 'number', 'min="0" step="0.01" placeholder="افتراضي السياسة"') +
        textarea('غرض العمل الإضافي (إلزامي)', 'purpose', 'required') +
        textarea('ملاحظات', 'notes') +
        '<div class="ot-wide ot-actions"><button class="ot-btn primary" type="submit">حفظ الوردية وحساب الساعات</button>' + button('إعادة ترحيل الدفعة للمراجعة', 'submit-batch', current.batch_id, 'secondary') + button('عرض تفاصيل الدفعة', 'open-batch', current.batch_id) + '</div></form>') +
      '<hr class="ot-divider"><h3>الورديات المسجلة (' + shiftRows.length + ')</h3>' + shiftTable :
      empty('أنشئ دفعة أولاً من «الدفعات» أو استخدم «التسجيل الجماعي».'));
  }

  function renderReview() {
    var list = batches.filter(function (b) {
      if (canAdmin()) return ['pending_admin', 'pending_audit', 'approved_for_print'].includes(b.status);
      if (roleIs() === 'admin_affairs') return b.status === 'pending_admin';
      if (roleIs() === 'auditor') return ['pending_audit', 'approved_for_print'].includes(b.status);
      return false;
    });
    if (!list.length) { viewRoot.innerHTML = panel('قائمة المراجعة والاعتماد', empty('لا توجد دفعات بانتظار الإجراء حالياً.')); return; }
    viewRoot.innerHTML = panel('المراجعة والاعتماد والصرف',
      '<div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>الدفعة</th><th>القسم</th><th>الفترة</th><th>الورديات</th><th>المبلغ</th><th>الحالة</th><th>إجراءات</th></tr></thead><tbody>' +
      list.map(function (b) {
        var actions = button('تفاصيل', 'open-batch', b.batch_id, 'small');
        if ((roleIs() === 'admin_affairs' || canAdmin()) && b.status === 'pending_admin') {
          actions += ' ' + button('اعتماد إداري', 'approve-batch', b.batch_id, 'small primary') + ' ' + button('إرجاع', 'return-batch', b.batch_id, 'small') + ' ' + button('رفض', 'reject-batch', b.batch_id, 'small danger');
        } else if ((roleIs() === 'auditor' || canAdmin()) && b.status === 'pending_audit') {
          actions += ' ' + button('اعتماد للطباعة', 'approve-batch', b.batch_id, 'small primary') + ' ' + button('إرجاع', 'return-batch', b.batch_id, 'small') + ' ' + button('رفض', 'reject-batch', b.batch_id, 'small danger');
        } else if ((roleIs() === 'auditor' || canAdmin()) && b.status === 'approved_for_print') {
          actions += ' ' + button('إثبات الصرف', 'pay-batch', b.batch_id, 'small primary');
        }
        return '<tr><td>#' + esc(b.batch_no) + '</td><td>' + esc(b.department_name) + '</td><td>' + day(b.from_date) + ' — ' + day(b.to_date) + '</td><td>' + num(b.shift_count) + '</td><td>' + num(b.total_amount) + '</td><td>' + statusTag(b.status) + '</td><td>' + actions + '</td></tr>';
      }).join('') + '</tbody></table></div>');
  }

  async function renderBatchDetail(id) {
    selectedBatch = id;
    await loadEmployees();
    var res = await api('/v1/batches/' + encodeURIComponent(id));
    var b = res.batch;
    var rows = res.shifts || [];
    var editable = canHead() && (b.status === 'draft' || b.status === 'returned_for_edit');
    var isAdminStage = canAdminReview() && b.status === 'pending_admin';
    var isAuditStage = canAudit() && b.status === 'pending_audit';
    var canPayStage = canAudit() && b.status === 'approved_for_print';

    var body = rows.length ?
      '<div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>الموظف</th><th>الفترة</th><th>الغرض</th><th>تفاصيل الحساب</th><th>الإجمالي</th><th>إجراءات</th></tr></thead><tbody>' +
      rows.map(function (s) {
        var detail = (s.segments || []).map(function (g) {
          return day(g.work_date) + ' · ' + num(g.raw_hours) + ' س (' + esc(dayTypeLabels[g.day_type] || g.day_type) + ' × ' + esc(g.multiplier_snapshot) + ')' +
            (Number(g.night_hours) > 0 ? ' · ليلي ' + num(g.night_hours) : '');
        }).join('<br>');
        var extras = (Number(s.break_minutes) > 0 ? '<small>استراحة: ' + s.break_minutes + ' د</small><br>' : '') +
          (Number(s.transport_allowance) > 0 ? '<small>مواصلات: ' + num(s.transport_allowance) + '</small><br>' : '') +
          (s.multiplier_override ? '<div class="ot-alert">تجاوز معامل: ×' + esc(s.multiplier_override) + ' — ' + esc(s.override_reason) + '</div>' : '');
        var btns = '';
        if (editable) btns = button('تعديل', 'edit-shift', s.shift_id, 'small') + ' ' + button('حذف', 'delete-shift', s.shift_id, 'small danger');
        else if (isAdminStage) btns = button('تجاوز المعامل', 'override-shift', s.shift_id, 'small');
        return '<tr><td>' + esc(s.employee_no) + ' · ' + esc(s.full_name) + '</td><td>' + esc(s.started_at) + '<br>' + esc(s.ended_at) + '</td><td>' + esc(s.purpose) + '</td><td>' + detail + extras + '</td><td><b>' + num(s.amount) + '</b></td><td>' + (btns || '—') + '</td></tr>';
      }).join('') + '</tbody></table></div>' : empty('لا توجد ورديات في هذه الدفعة.');

    var stageActions = '';
    if (editable) {
      stageActions += button('إضافة وردية للدفعة', 'add-shift-modal', b.batch_id, 'secondary') + ' ' +
        button(b.status === 'returned_for_edit' ? 'إعادة الإرسال للمراجعة' : 'ترحيل للمراجعة', 'submit-batch', b.batch_id, 'primary');
    }
    if (isAdminStage || isAuditStage) {
      stageActions += button('اعتماد', 'approve-batch', b.batch_id, 'primary') + ' ' +
        button('إرجاع للتعديل', 'return-batch', b.batch_id, 'secondary') + ' ' +
        button('رفض نهائي', 'reject-batch', b.batch_id, 'danger');
    }
    if (canPayStage) {
      stageActions += button('إثبات الصرف', 'pay-batch', b.batch_id, 'primary');
    }

    viewRoot.innerHTML =
      '<div class="ot-actions">' + button('العودة للدفعات', 'back-batches') + button('عرض الكشف والطباعة', 'open-report', b.batch_id) + stageActions + '</div>' +
      panel('تفاصيل الدفعة #' + esc(b.batch_no),
        '<div class="ot-note">' + esc(b.department_name) + ' · ' + day(b.from_date) + ' إلى ' + day(b.to_date) + ' · ' + statusTag(b.status) +
        ' · الإجمالي: <b>' + num(b.total_amount) + ' ' + esc(company.default_currency) + '</b>' +
        (b.payment_reference ? ' · سند صرف: <b>' + esc(b.payment_reference) + '</b>' : '') + '</div>' +
        (b.status === 'returned_for_edit' && b.return_reason ? '<div class="ot-return-banner"><b>سبب الإرجاع للتعديل:</b> ' + esc(b.return_reason) + '<br><small>يمكنك تعديل الورديات أو حذفها أو إضافة ورديات جديدة ثم الضغط على «إعادة الإرسال للمراجعة».</small></div>' : '') +
        (b.status === 'rejected' && b.reject_reason ? '<div class="ot-alert"><b>سبب الرفض:</b> ' + esc(b.reject_reason) + '</div>' : '') +
        body);
  }

  function renderEmployees() {
    var add = canAdmin() ? panel('إضافة موظف',
      '<form id="ot-employee-form" class="ot-form">' +
      field('الرقم الوظيفي', 'employeeNo', 'text', 'required') +
      field('اسم الموظف', 'fullName', 'text', 'required') +
      selectField('القسم', 'departmentId', departments.map(function (d) { return opt(d.department_id, d.name); }).join('')) +
      field('المسمى الوظيفي', 'jobTitle') +
      field('أجر الساعة', 'hourlyRate', 'number', 'required min="0" step="0.0001"') +
      field('رمز العملة', 'currency', 'text', 'maxlength="3" value="' + esc(company.default_currency || 'YER') + '"') +
      field('مركز التكلفة', 'costCenterCode') +
      '<div class="ot-wide ot-actions"><button class="ot-btn primary" type="submit">حفظ الموظف</button>' + button('استيراد جماعي من Excel / CSV', 'import-employees-modal', '', 'secondary') + '</div></form>') : '';

    viewRoot.innerHTML = add +
      panel('دليل الموظفين (' + employees.length + ')', employees.length ?
        '<div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>الرقم الوظيفي</th><th>الموظف</th><th>المسمى</th><th>القسم</th><th>أجر الساعة</th><th>الحالة</th></tr></thead><tbody>' +
        employees.map(function (e) {
          return '<tr><td>' + esc(e.employee_no) + '</td><td>' + esc(e.full_name) + '</td><td>' + esc(e.job_title) + '</td><td>' + esc(e.department_name || '') + '</td><td>' + num(e.hourly_rate) + ' ' + esc(e.currency_code) + '</td><td>' + (e.is_active ? 'نشط' : 'موقوف') + '</td></tr>';
        }).join('') + '</tbody></table></div>' : empty('لا يوجد موظفون. أضفهم يدوياً أو عبر الاستيراد الجماعي.')) +
      (canAdmin() ? panel('إدارة الأقسام',
        '<form id="ot-department-form" class="ot-form">' + field('رمز القسم', 'code', 'text', 'required') + field('اسم القسم', 'name', 'text', 'required') +
        '<div class="ot-actions"><button class="ot-btn primary" type="submit">إضافة قسم</button></div></form>' +
        '<div style="margin-top:10px">' + departments.map(function (d) { return '<span class="ot-tag">' + esc(d.code) + ' · ' + esc(d.name) + '</span>'; }).join('') + '</div>') : '');
  }

  async function renderUsers() {
    var r = await api('/v1/users'), users = r.users || [];
    viewRoot.innerHTML = panel('تعيين أدوار مستخدمي المركز',
      '<form id="ot-user-form" class="ot-form">' +
      field('البريد أو اسم المستخدم في المركز', 'email', 'text', 'required placeholder="user@example.com"') +
      field('الاسم المعروض', 'fullName', 'text', 'required') +
      selectField('الدور الوظيفي', 'role', opt('department_head', 'رئيس القسم') + opt('admin_affairs', 'الشؤون الإدارية') + opt('auditor', 'مراجع الحسابات') + opt('system_admin', 'مدير النظام')) +
      selectField('القسم (لرئيس القسم)', 'departmentId', opt('', '— اختر القسم —') + departments.map(function (d) { return opt(d.department_id, d.name); }).join('')) +
      '<div class="ot-wide ot-actions"><button class="ot-btn primary" type="submit">حفظ الدور والصلاحية</button></div></form>') +
      panel('الحسابات المعيّنة', users.length ?
        '<div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>المستخدم</th><th>الاسم</th><th>الدور</th><th>القسم</th><th>الحالة</th></tr></thead><tbody>' +
        users.map(function (u) {
          var dname = (departments.find(function (d) { return d.department_id === u.department_id; }) || {}).name || '—';
          return '<tr><td>' + esc(u.email || u.user_key || u.username) + '</td><td>' + esc(u.full_name) + '</td><td>' + esc(roleLabels[u.role] || u.role) + '</td><td>' + esc(dname) + '</td><td>' + (u.is_active !== false ? 'نشط' : 'موقوف') + '</td></tr>';
        }).join('') + '</tbody></table></div>' : empty('لا توجد حسابات معيّنة بعد.'));
  }

  async function renderSettings() {
    await loadSettings();
    viewRoot.innerHTML =
      panel('بيانات الشركة',
        '<form id="ot-profile-form" class="ot-form">' +
        field('اسم الشركة', 'companyName', 'text', 'required value="' + esc(company.name || company.company_name || '') + '"') +
        field('العملة الافتراضية', 'currencyCode', 'text', 'required maxlength="3" value="' + esc(company.default_currency || 'YER') + '"') +
        field('المنطقة الزمنية', 'timeZone', 'text', 'required value="' + esc(company.time_zone || 'Asia/Aden') + '"') +
        '<div class="ot-wide ot-actions"><button class="ot-btn primary" type="submit">حفظ بيانات الشركة</button></div></form>') +
      panel('إصدار سياسة حساب جديدة',
        '<div class="ot-note">لا تُعدّل السياسات التاريخية؛ كل إصدار جديد يبدأ من تاريخ سريانه، وتبقى الحركات السابقة مرتبطة بلقطة السياسة التي احتُسبت بها.</div>' +
        '<form id="ot-policy-form" class="ot-form">' +
        field('تاريخ بداية السريان', 'effectiveFrom', 'date', 'required') +
        field('معامل الأيام العادية', 'regularMultiplier', 'number', 'required min="1" max="5" step="0.01" value="1.5"') +
        field('معامل الجمعة', 'fridayMultiplier', 'number', 'required min="1" max="5" step="0.01" value="2"') +
        field('معامل العطلة الرسمية', 'holidayMultiplier', 'number', 'required min="1" max="5" step="0.01" value="2"') +
        field('معامل الساعات الليلية (1 = بدون إضافة)', 'nightMultiplier', 'number', 'min="1" max="3" step="0.05" value="1"') +
        field('بداية الفترة الليلية', 'nightStart', 'time', 'value="22:00"') +
        field('نهاية الفترة الليلية', 'nightEnd', 'time', 'value="06:00"') +
        field('بدل المواصلات الافتراضي', 'transportAllowance', 'number', 'min="0" step="0.01" value="0"') +
        field('أقصى ساعات للوردية', 'maxShiftHours', 'number', 'min="1" max="24" step="0.5" value="12"') +
        field('الحد اليومي للساعات (0 = بدون سقف)', 'maxDailyHours', 'number', 'min="0" step="0.5" value="0"') +
        field('الحد الشهري للساعات (0 = بدون سقف)', 'maxMonthlyHours', 'number', 'min="0" step="0.5" value="0"') +
        '<label class="ot-field"><span>التكليف المسبق</span><select name="requirePreapproval"><option value="false">غير إلزامي</option><option value="true">إلزامي قبل التسجيل</option></select></label>' +
        textarea('سبب إصدار السياسة', 'reason', 'required') +
        '<div class="ot-wide ot-actions"><button class="ot-btn primary" type="submit">حفظ إصدار السياسة</button></div></form>') +
      panel('سجل إصدارات السياسات', settings.length ?
        '<div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>الإصدار</th><th>السريان</th><th>عادي</th><th>جمعة</th><th>عطلة</th><th>ليلي</th><th>مواصلات</th><th>سقف شهري</th><th>السبب</th></tr></thead><tbody>' +
        settings.map(function (s) {
          return '<tr><td>v' + esc(s.version_no) + '</td><td>' + day(s.effective_from) + '</td><td>×' + esc(s.regular_multiplier) + '</td><td>×' + esc(s.friday_multiplier) + '</td><td>×' + esc(s.holiday_multiplier) + '</td><td>×' + esc(s.night_multiplier || 1) + '</td><td>' + num(s.transport_allowance || 0) + '</td><td>' + (Number(s.max_monthly_hours) > 0 ? num(s.max_monthly_hours) + ' س' : '—') + '</td><td>' + esc(s.reason) + '</td></tr>';
        }).join('') + '</tbody></table></div>' : empty('لا توجد سياسات مسجلة.'));
  }

  async function renderHolidays() {
    await loadHolidays();
    viewRoot.innerHTML = panel('إضافة عطلة رسمية',
      '<form id="ot-holiday-form" class="ot-form">' +
      field('اسم العطلة', 'name', 'text', 'required') +
      field('من تاريخ', 'startDate', 'date', 'required') +
      field('إلى تاريخ', 'endDate', 'date', 'required') +
      selectField('النطاق', 'departmentId', opt('', 'جميع الأقسام') + departments.map(function (d) { return opt(d.department_id, d.name); }).join('')) +
      textarea('ملاحظات', 'notes') +
      '<div class="ot-wide ot-actions"><button class="ot-btn primary" type="submit">إضافة العطلة</button></div></form>') +
      panel('العطل المسجلة', holidays.length ?
        '<div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>العطلة</th><th>من</th><th>إلى</th><th>النطاق</th><th>الحالة</th></tr></thead><tbody>' +
        holidays.map(function (h) {
          return '<tr><td>' + esc(h.name) + '</td><td>' + day(h.start_date) + '</td><td>' + day(h.end_date) + '</td><td>' + esc((departments.find(function (d) { return d.department_id === h.department_id; }) || {}).name || 'كل الأقسام') + '</td><td>' + (h.is_active !== false ? 'فعالة' : 'موقوفة') + '</td></tr>';
        }).join('') + '</tbody></table></div>' : empty('لا توجد عطل مسجلة.'));
  }

  async function renderRequests() {
    await loadEmployees(); await loadRequests();
    var create = canHead() ? panel('طلب تكليف مسبق',
      '<form id="ot-request-form" class="ot-form">' +
      selectField('الموظف', 'employeeId', employeeOptions(), 'required') +
      field('بداية التكليف', 'startLocal', 'datetime-local', 'required') +
      field('نهاية التكليف', 'endLocal', 'datetime-local', 'required') +
      textarea('غرض التكليف', 'purpose', 'required') +
      textarea('مبرر الحاجة إلى العمل الإضافي', 'justification', 'required') +
      '<div class="ot-wide ot-actions"><button class="ot-btn primary" type="submit">إرسال طلب التكليف</button></div></form>') : '';
    viewRoot.innerHTML = create + panel('طلبات التكليف', requests.length ?
      '<div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>الموظف</th><th>القسم</th><th>الفترة</th><th>الغرض والمبرر</th><th>الساعات</th><th>الحالة</th><th></th></tr></thead><tbody>' +
      requests.map(function (r) {
        var actions = canAdminReview() && r.status === 'pending' ?
          button('اعتماد', 'review-request-approve', r.request_id, 'small primary') + ' ' + button('رفض', 'review-request-reject', r.request_id, 'small danger') : '';
        return '<tr><td>' + esc(r.employee_no) + ' · ' + esc(r.full_name) + '</td><td>' + esc(r.department_name) + '</td><td>' + esc(r.requested_start) + '<br>' + esc(r.requested_end) + '</td><td>' + esc(r.purpose) + '<br><small>' + esc(r.justification) + '</small></td><td>' + num(r.estimated_hours) + '</td><td>' + esc(r.status) + '</td><td>' + actions + '</td></tr>';
      }).join('') + '</tbody></table></div>' : empty('لا توجد طلبات تكليف.'));
  }

  function renderAudit() {
    viewRoot.innerHTML = panel('سجل التدقيق الدائم', logs.length ?
      '<div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>التاريخ</th><th>المستخدم</th><th>الدور</th><th>الإجراء</th><th>السبب</th><th>القيم</th></tr></thead><tbody>' +
      logs.map(function (l) {
        return '<tr><td>' + esc(String(l.created_at || '').replace('T', ' ').slice(0, 19)) + '</td><td>' + esc(l.actor_name || '') + '</td><td>' + esc(roleLabels[l.actor_role] || l.actor_role) + '</td><td>' + esc(l.action) + '</td><td>' + esc(l.reason || '—') + '</td><td><details><summary>عرض</summary><pre>' + esc(JSON.stringify({ old: l.old_value, new: l.new_value }, null, 2)) + '</pre></details></td></tr>';
      }).join('') + '</tbody></table></div>' : empty('لا توجد عمليات تدقيق بعد.'));
  }

  function renderReportsHub() {
    var tabs = '<div class="ot-subtabs">' +
      '<button type="button" data-action="report-tab" data-id="batch" class="' + (activeReportTab === 'batch' ? 'active' : '') + '">كشف دفعة (A4 / Excel)</button>' +
      '<button type="button" data-action="report-tab" data-id="payroll" class="' + (activeReportTab === 'payroll' ? 'active' : '') + '">المسير التراكمي للموظفين</button>' +
      '</div>';

    if (activeReportTab === 'payroll') {
      viewRoot.innerHTML = tabs + panel('المسير التراكمي لمستحقات الموظفين',
        '<form id="ot-payroll-form" class="ot-form">' +
        field('من تاريخ', 'from', 'date') +
        field('إلى تاريخ', 'to', 'date') +
        selectField('القسم', 'departmentId', opt('', 'جميع الأقسام') + departments.map(function (d) { return opt(d.department_id, d.name); }).join('')) +
        selectField('الحالة', 'status', opt('approved_and_paid', 'المعتمدة والمصروفة') + opt('paid', 'المصروفة فقط') + opt('approved', 'المعتمدة قبل الصرف')) +
        '<div class="ot-wide ot-actions"><button class="ot-btn primary" type="submit">عرض المسير</button>' + button('تصدير المسير Excel (CSV)', 'export-payroll', '', 'secondary') + '</div></form><div id="ot-payroll-result"></div>');
      return;
    }

    viewRoot.innerHTML = tabs + panel('كشف الأجر الإضافي للدفعة',
      '<div class="ot-form">' + selectField('اختر الدفعة', 'reportBatch', batchOptions(selectedBatch)) +
      '<div class="ot-actions"><button class="ot-btn primary" type="button" data-action="load-report">عرض الكشف</button></div></div><div id="ot-report-result"></div>');
  }

  function renderReport(data) {
    reportData = data;
    var b = data.batch, days = data.days || [], people = data.employees || [];
    var totalRaw = people.reduce(function (s, p) { return s + Number(p.rawHours || 0); }, 0);
    var totalEquiv = people.reduce(function (s, p) { return s + Number(p.equivalentHours || 0); }, 0);
    var totalAmount = people.reduce(function (s, p) { return s + Number(p.amount || 0); }, 0);

    var html =
      '<div class="ot-print-header"><h2>' + esc(b.companyName) + '</h2><h3>كشف العمل الإضافي — الدفعة #' + esc(b.batchNo) + '</h3><div>' + esc(b.departmentName) + ' · ' + esc(b.fromDate) + ' إلى ' + esc(b.toDate) + '</div></div>' +
      '<div class="ot-actions">' + button('طباعة A4 أفقي', 'print-report', '', 'primary') + ' ' + button('تنزيل Excel', 'export-report', b.batchId, 'secondary') + '</div>' +
      '<div class="ot-table-wrap"><table class="ot-table ot-matrix" id="ot-matrix"><thead><tr><th>الموظف</th><th>الرقم الوظيفي</th>' +
      days.map(function (d) { return '<th>' + esc(d) + '</th>'; }).join('') +
      '<th>فعلي</th><th>معادل</th><th>المستحق (' + esc(b.currency || company.default_currency) + ')</th><th>الغرض</th></tr></thead><tbody>' +
      people.map(function (p) {
        return '<tr><td>' + esc(p.fullName) + '</td><td>' + esc(p.employeeNo) + '</td>' +
          days.map(function (d) { return '<td>' + (p.byDay && p.byDay[d] ? num(p.byDay[d]) : '—') + '</td>'; }).join('') +
          '<td>' + num(p.rawHours) + '</td><td>' + num(p.equivalentHours) + '</td><td><b>' + num(p.amount) + '</b></td><td>' + esc(p.purpose || '') + '</td></tr>';
      }).join('') +
      '</tbody><tfoot><tr><th colspan="' + (2 + days.length) + '">الإجمالي</th><th>' + num(totalRaw) + '</th><th>' + num(totalEquiv) + '</th><th>' + num(totalAmount) + '</th><th></th></tr></tfoot></table></div>' +
      '<div class="ot-signatures"><div>إعداد رئيس القسم<br><br>التوقيع: …………………</div><div>مراجعة الشؤون الإدارية<br><br>التوقيع: …………………</div><div>اعتماد مراجع الحسابات<br><br>التوقيع: …………………</div></div>';
    var target = $('#ot-report-result') || viewRoot;
    target.innerHTML = html;
  }

  function downloadCsv(filename, headers, rows) {
    var bom = '\uFEFF';
    var escapeCell = function (v) {
      var s = String(v === null || v === undefined ? '' : v).replace(/"/g, '""');
      return /[",\n\r]/.test(s) ? '"' + s + '"' : s;
    };
    var lines = [headers.map(escapeCell).join(',')].concat(rows.map(function (r) { return r.map(escapeCell).join(','); }));
    var blob = new Blob([bom + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  async function exportReport(batchId) {
    var id = batchId || (reportData && reportData.batch && reportData.batch.batchId);
    if (!id) throw new Error('اختر دفعة للتصدير أولاً.');
    // Try native report.xlsx endpoint if external API supports it, otherwise export clean UTF-8 BOM CSV for Excel
    if (!ssoMode) {
      var center = await TG.getIdToken();
      var res = await fetch('/api/overtime/v1/batches/' + encodeURIComponent(id) + '/report.xlsx', { headers: tokenHeaders(center, serviceToken) });
      if (res.ok) {
        var blob = await res.blob();
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url; a.download = 'overtime-batch-' + id + '.xlsx'; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
        return;
      }
    }
    var data = reportData && reportData.batch && reportData.batch.batchId === id ? reportData : await api('/v1/batches/' + encodeURIComponent(id) + '/report');
    var days = data.days || [];
    var headers = ['الرقم الوظيفي', 'اسم الموظف', 'المسمى الوظيفي'].concat(days).concat(['الساعات الفعلية', 'الساعات الليلية', 'الساعات المعادلة', 'بدل المواصلات', 'المستحق', 'الغرض']);
    var rows = (data.employees || []).map(function (p) {
      return [p.employeeNo, p.fullName, p.jobTitle || ''].concat(days.map(function (d) { return (p.byDay && p.byDay[d]) || 0; }))
        .concat([p.rawHours, p.nightHours || 0, p.equivalentHours, p.transportAllowance || 0, p.amount, p.purpose || '']);
    });
    downloadCsv('overtime-batch-' + data.batch.batchNo + '.csv', headers, rows);
  }

  async function switchView(view) {
    activeView = view; renderNav(); message('');
    try {
      if (view === 'dashboard') { var totals = await loadBase(); renderDashboard(totals); }
      else if (view === 'batches') { await refreshBatches(); renderBatches(); }
      else if (view === 'quick') await renderQuickEntry();
      else if (view === 'daily') await renderDaily();
      else if (view === 'review') { await refreshBatches(); renderReview(); }
      else if (view === 'reports') { await refreshBatches(); renderReportsHub(); }
      else if (view === 'employees') { await loadEmployees(); renderEmployees(); }
      else if (view === 'users') await renderUsers();
      else if (view === 'settings') await renderSettings();
      else if (view === 'holidays') await renderHolidays();
      else if (view === 'requests') await renderRequests();
      else if (view === 'audit') { await loadLogs(); renderAudit(); }
    } catch (err) { message(err.message, 'error'); }
  }

  nav.addEventListener('click', function (e) {
    var btn = e.target.closest('button[data-view]');
    if (btn) switchView(btn.dataset.view);
  });

  viewRoot.addEventListener('click', async function (e) {
    var btn = e.target.closest('button[data-action]');
    if (!btn) return;
    var action = btn.dataset.action, id = btn.dataset.id || '';
    try {
      message('');
      if (action === 'go-quick') return switchView('quick');
      if (action === 'back-batches') return switchView('batches');
      if (action === 'open-batch') return await renderBatchDetail(id);
      if (action === 'add-qrow') return appendQuickRow();
      if (action === 'remove-qrow') {
        var row = $('[data-qrow="' + id + '"]');
        if (row && $$('#ot-quick-rows .ot-quick-row').length > 1) row.remove();
        return;
      }
      if (action === 'bulk-apply') {
        var bs = ($('#ot-bulk-start') || {}).value, be = ($('#ot-bulk-end') || {}).value;
        var br = ($('#ot-bulk-break') || {}).value, bp = ($('#ot-bulk-purpose') || {}).value;
        var fromDate = ($('#ot-quick-form [name=fromDate]') || {}).value || new Date().toISOString().slice(0, 10);
        $$('#ot-quick-rows .ot-quick-row').forEach(function (r) {
          var sIn = $('[name=startLocal]', r), eIn = $('[name=endLocal]', r);
          var dPart = (sIn.value || fromDate).slice(0, 10);
          if (bs) sIn.value = dPart + 'T' + bs;
          if (be) eIn.value = dPart + 'T' + be;
          if (br !== '') $('[name=breakMinutes]', r).value = br;
          if (bp) $('[name=purpose]', r).value = bp;
        });
        message('تم تطبيق القيم الجماعية على جميع السطور.', 'success');
        return;
      }
      if (action === 'copy-last-batch') {
        await refreshBatches();
        if (!batches.length) throw new Error('لا توجد دفعات سابقة للنسخ منها.');
        var last = await api('/v1/batches/' + encodeURIComponent(batches[0].batch_id));
        var box = $('#ot-quick-rows');
        if (box && last.shifts && last.shifts.length) {
          box.innerHTML = '';
          last.shifts.forEach(function (s) {
            appendQuickRow({
              employeeId: s.employee_id,
              startLocal: String(s.started_at || '').slice(0, 16),
              endLocal: String(s.ended_at || '').slice(0, 16),
              breakMinutes: s.break_minutes || 0,
              transportAllowance: s.transport_allowance || '',
              purpose: s.purpose || ''
            });
          });
          message('تم نسخ ' + last.shifts.length + ' وردية من الدفعة #' + last.batch.batch_no + '. عدّل التواريخ قبل الحفظ.', 'success');
        }
        return;
      }
      if (action === 'import-shifts-modal') {
        var pasted = await openDialog({
          title: 'استيراد ورديات من Excel / CSV',
          summary: 'الصق السطور من Excel (مفصولة بـ Tab أو فاصلة):<br><code>رقم_الموظف, 2027-01-01T16:00, 2027-01-01T20:00, الاستراحة_بالدقائق, الغرض</code>',
          confirmLabel: 'إضافة السطور',
          fields: [{ name: 'raw', label: 'البيانات المنسوخة', type: 'textarea', required: true, placeholder: '1042\t2027-01-01T16:00\t2027-01-01T20:00\t30\tصيانة' }]
        });
        if (!pasted) return;
        var lines = pasted.raw.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
        var added = 0;
        lines.forEach(function (line) {
          var cols = line.split(/\t|,|;/).map(function (c) { return c.trim(); });
          var emp = employees.find(function (x) { return x.employee_no === cols[0] || x.full_name === cols[0]; });
          if (emp && cols[1] && cols[2]) {
            appendQuickRow({ employeeId: emp.employee_id, startLocal: cols[1].replace(' ', 'T').slice(0, 16), endLocal: cols[2].replace(' ', 'T').slice(0, 16), breakMinutes: cols[3] || 0, purpose: cols[4] || '' });
            added++;
          }
        });
        message(added ? 'تم استيراد ' + added + ' سطر وردية بنجاح.' : 'لم يتم مطابقة أي سطر. تأكد من الرقم الوظيفي وصيغة التاريخ.', added ? 'success' : 'error');
        return;
      }
      if (action === 'preview-entry') {
        var shifts = collectQuickShifts();
        var batchPurpose = ($('#ot-quick-form [name=batchPurpose]') || {}).value || 'عمل إضافي';
        var prev = await api('/v1/preview', 'POST', { batchPurpose: batchPurpose, shifts: shifts });
        var panelEl = $('#ot-preview-panel');
        if (panelEl) {
          panelEl.hidden = false;
          panelEl.innerHTML =
            '<strong>نتيجة المعاينة والتحقق (قراءة فقط):</strong> ' +
            'إجمالي الساعات: <b>' + num(prev.totalHours) + '</b> · المعادلة: <b>' + num(prev.totalEquivalent) + '</b> · المبلغ التقديري: <b>' + num(prev.estimatedAmount) + ' ' + esc(prev.currency || company.default_currency) + '</b>' +
            (prev.warnings && prev.warnings.length ? '<div class="ot-preview-warnings"><b>تنبيهات وتحذيرات:</b><ul>' + prev.warnings.map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('') + '</ul></div>' : '<div class="ot-success" style="margin-top:8px">جميع السطور سليمة ولا يوجد تداخل في الورديات.</div>');
        }
        return;
      }
      if (action === 'save-quick-draft') {
        var form = $('#ot-quick-form');
        if (!form) return;
        var d = formData(form);
        var resDraft = await api('/v1/quick-entry', 'POST', {
          departmentId: d.departmentId, fromDate: d.fromDate, toDate: d.toDate, batchPurpose: d.batchPurpose,
          saveAsDraft: true, shifts: collectQuickShifts()
        });
        await refreshBatches();
        message('تم حفظ المسودة رقم #' + resDraft.batch.batch_no + ' بنجاح.', 'success');
        await renderBatchDetail(resDraft.batch.batch_id);
        return;
      }
      if (action === 'submit-batch') {
        var okSub = await openDialog({
          title: 'ترحيل الدفعة للمراجعة',
          summary: 'سيتم حجز أوقات الورديات للموظفين وقفل الدفعة وإرسالها إلى الشؤون الإدارية.',
          confirmLabel: 'تأكيد الترحيل'
        });
        if (!okSub) return;
        await api('/v1/batches/' + encodeURIComponent(id) + '/submit', 'POST', {});
        await refreshBatches(); message('تم ترحيل الدفعة إلى الشؤون الإدارية.', 'success');
        return await renderBatchDetail(id);
      }
      if (action === 'approve-batch') {
        var okApp = await openDialog({
          title: 'اعتماد الدفعة',
          summary: 'تأكيد اعتماد الدفعة ونقلها إلى المرحلة التالية في مسار الاعتماد؟',
          confirmLabel: 'اعتماد الدفعة'
        });
        if (!okApp) return;
        await api('/v1/batches/' + encodeURIComponent(id) + '/approve', 'POST', {});
        await refreshBatches(); message('تم اعتماد الدفعة بنجاح.', 'success');
        return await renderBatchDetail(id);
      }
      if (action === 'return-batch' || action === 'reject-batch') {
        var isReturn = action === 'return-batch';
        var ans = await openDialog({
          title: isReturn ? 'إرجاع الدفعة للتعديل' : 'رفض الدفعة نهائياً',
          summary: isReturn ? 'سيُرفع حجز الورديات وتعود الدفعة لرئيس القسم لتعديلها وإعادة إرسالها.' : 'سيتم إغلاق الدفعة كمرفوضة نهائياً في سجل التدقيق.',
          confirmLabel: isReturn ? 'إرجاع للتعديل' : 'تأكيد الرفض',
          confirmKind: isReturn ? 'primary' : 'danger',
          fields: [{ name: 'reason', label: isReturn ? 'سبب الإرجاع (إلزامي)' : 'سبب الرفض (إلزامي)', type: 'textarea', required: true }]
        });
        if (!ans) return;
        await api('/v1/batches/' + encodeURIComponent(id) + '/' + (isReturn ? 'return' : 'reject'), 'POST', { reason: ans.reason });
        await refreshBatches();
        message(isReturn ? 'تم إرجاع الدفعة للتعديل.' : 'تم رفض الدفعة.', 'success');
        return await renderBatchDetail(id);
      }
      if (action === 'pay-batch') {
        var payAns = await openDialog({
          title: 'إثبات صرف الدفعة',
          summary: 'أدخل رقم سند الصرف لتوثيق اكتمال صرف المستحقات.',
          confirmLabel: 'تسجيل الصرف',
          fields: [
            { name: 'paymentReference', label: 'رقم سند الصرف (إلزامي)', type: 'text', required: true },
            { name: 'notes', label: 'ملاحظات (اختياري)', type: 'textarea' }
          ]
        });
        if (!payAns) return;
        await api('/v1/batches/' + encodeURIComponent(id) + '/pay', 'POST', payAns);
        await refreshBatches(); message('تم إثبات صرف الدفعة.', 'success');
        return await renderBatchDetail(id);
      }
      if (action === 'override-shift') {
        var ov = await openDialog({
          title: 'تجاوز معامل الأجر للوردية',
          summary: 'يسجل هذا التجاوز في سجل التدقيق الدائم مع السبب.',
          confirmLabel: 'اعتماد التجاوز',
          fields: [
            { name: 'multiplier', label: 'معامل التجاوز (من 1 إلى 5)', type: 'number', value: '2', extra: 'min="1" max="5" step="0.05"', required: true },
            { name: 'reason', label: 'سبب التجاوز (إلزامي)', type: 'textarea', required: true }
          ]
        });
        if (!ov) return;
        await api('/v1/shifts/' + encodeURIComponent(id) + '/override', 'POST', { multiplier: ov.multiplier, reason: ov.reason });
        message('تم اعتماد معامل التجاوز وإعادة احتساب الوردية.', 'success');
        return await renderBatchDetail(selectedBatch);
      }
      if (action === 'add-shift-modal') {
        var addAns = await openDialog({
          title: 'إضافة وردية إلى الدفعة',
          confirmLabel: 'إضافة الوردية',
          fields: [
            { name: 'employeeId', label: 'الموظف', type: 'select', options: employeeOptions(), required: true },
            { name: 'startLocal', label: 'بداية الوردية', type: 'datetime-local', required: true },
            { name: 'endLocal', label: 'نهاية الوردية', type: 'datetime-local', required: true },
            { name: 'breakMinutes', label: 'الاستراحة (دقائق)', type: 'number', value: '0', extra: 'min="0" max="480"' },
            { name: 'transportAllowance', label: 'بدل المواصلات', type: 'number', value: '', extra: 'min="0" step="0.01"' },
            { name: 'purpose', label: 'الغرض', type: 'textarea', required: true }
          ]
        });
        if (!addAns) return;
        await api('/v1/batches/' + encodeURIComponent(id) + '/shifts', 'POST', addAns);
        await refreshBatches(); message('تمت إضافة الوردية.', 'success');
        return await renderBatchDetail(id);
      }
      if (action === 'edit-shift') {
        var bData = await api('/v1/batches/' + encodeURIComponent(selectedBatch));
        var target = (bData.shifts || []).find(function (x) { return x.shift_id === id; });
        if (!target) throw new Error('الوردية غير موجودة.');
        var ed = await openDialog({
          title: 'تعديل الوردية',
          confirmLabel: 'حفظ التعديل',
          fields: [
            { name: 'employeeId', label: 'الموظف', type: 'select', options: employeeOptions(target.employee_id), required: true },
            { name: 'startLocal', label: 'بداية الوردية', type: 'datetime-local', value: String(target.started_at || '').slice(0, 16), required: true },
            { name: 'endLocal', label: 'نهاية الوردية', type: 'datetime-local', value: String(target.ended_at || '').slice(0, 16), required: true },
            { name: 'breakMinutes', label: 'الاستراحة (دقائق)', type: 'number', value: String(target.break_minutes || 0), extra: 'min="0" max="480"' },
            { name: 'transportAllowance', label: 'بدل المواصلات', type: 'number', value: String(target.transport_allowance || 0), extra: 'min="0" step="0.01"' },
            { name: 'purpose', label: 'الغرض', type: 'textarea', value: target.purpose || '', required: true }
          ]
        });
        if (!ed) return;
        await api('/v1/batches/' + encodeURIComponent(selectedBatch) + '/shifts/' + encodeURIComponent(id), 'PUT', ed);
        await refreshBatches(); message('تم تحديث الوردية وإعادة احتسابها.', 'success');
        return await renderBatchDetail(selectedBatch);
      }
      if (action === 'delete-shift') {
        var delOk = await openDialog({
          title: 'حذف الوردية',
          summary: 'هل تريد حذف هذه الوردية من الدفعة؟',
          confirmLabel: 'حذف الوردية',
          confirmKind: 'danger'
        });
        if (!delOk) return;
        await api('/v1/batches/' + encodeURIComponent(selectedBatch) + '/shifts/' + encodeURIComponent(id), 'DELETE');
        await refreshBatches(); message('تم حذف الوردية.', 'success');
        return await renderBatchDetail(selectedBatch);
      }
      if (action === 'import-employees-modal') {
        var imp = await openDialog({
          title: 'استيراد موظفين جماعي من Excel / CSV',
          summary: 'الصق سطور الموظفين (مفصولة بـ Tab أو فاصلة):<br><code>الرقم_الوظيفي, الاسم_الكامل, القسم_أو_رمزه, المسمى, أجر_الساعة, مركز_التكلفة</code>',
          confirmLabel: 'استيراد الموظفين',
          fields: [{ name: 'raw', label: 'بيانات الموظفين', type: 'textarea', required: true, placeholder: '1042\tأحمد علي\tالإنتاج\tمشغل\t650\tPROD-01' }]
        });
        if (!imp) return;
        var emps = imp.raw.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean).map(function (line) {
          var c = line.split(/\t|,|;/).map(function (x) { return x.trim(); });
          return { employeeNo: c[0], fullName: c[1], department: c[2], jobTitle: c[3] || '', hourlyRate: Number(c[4] || 0), costCenterCode: c[5] || '' };
        });
        var impRes = await api('/v1/employees/import', 'POST', { employees: emps });
        await loadEmployees(); renderEmployees();
        message('تم استيراد الموظفين: جديد (' + impRes.created + ') · محدّث (' + impRes.updated + ')' + (impRes.errors && impRes.errors.length ? ' · أخطاء (' + impRes.errors.length + ')' : ''), 'success');
        return;
      }
      if (action === 'review-request-approve' || action === 'review-request-reject') {
        var approveReq = action === 'review-request-approve';
        var rAns = approveReq ?
          await openDialog({ title: 'اعتماد طلب التكليف', summary: 'تأكيد اعتماد طلب التكليف المسبق؟', confirmLabel: 'اعتماد' }) :
          await openDialog({ title: 'رفض طلب التكليف', confirmLabel: 'رفض', confirmKind: 'danger', fields: [{ name: 'reason', label: 'سبب الرفض (إلزامي)', type: 'textarea', required: true }] });
        if (!rAns) return;
        await api('/v1/requests/' + encodeURIComponent(id) + '/review', 'POST', { action: approveReq ? 'approve' : 'reject', reason: rAns.reason || '' });
        await renderRequests(); message('تم تحديث حالة طلب التكليف.', 'success');
        return;
      }
      if (action === 'report-tab') { activeReportTab = id; return renderReportsHub(); }
      if (action === 'open-report') {
        selectedBatch = id; activeView = 'reports'; activeReportTab = 'batch'; renderNav(); renderReportsHub();
        var rpt = await api('/v1/batches/' + encodeURIComponent(id) + '/report');
        return renderReport(rpt);
      }
      if (action === 'load-report') {
        var sel = ($('[name=reportBatch]') || {}).value;
        if (!sel) throw new Error('اختر الدفعة أولاً.');
        selectedBatch = sel;
        var rpt2 = await api('/v1/batches/' + encodeURIComponent(sel) + '/report');
        return renderReport(rpt2);
      }
      if (action === 'print-report') { window.print(); return; }
      if (action === 'export-report') return await exportReport(id);
      if (action === 'export-payroll') {
        var pForm = $('#ot-payroll-form');
        var q = pForm ? new URLSearchParams(formData(pForm)).toString() : '';
        var pData = await api('/v1/payroll' + (q ? '?' + q : ''));
        downloadCsv('overtime-payroll.csv',
          ['الرقم الوظيفي', 'الاسم', 'المسمى', 'القسم', 'عدد الورديات', 'الساعات الفعلية', 'الساعات المعادلة', 'المواصلات', 'إجمالي المستحق'],
          (pData.rows || []).map(function (r) {
            return [r.employee_no, r.full_name, r.job_title, r.department_name, r.shift_count, r.raw_hours, r.equivalent_hours, r.transport_allowance || 0, r.total_amount];
          }));
        return;
      }
    } catch (err) { message(err.message, 'error'); }
  });

  viewRoot.addEventListener('submit', async function (e) {
    var form = e.target;
    if (!form || !form.id) return;
    e.preventDefault();
    var d = formData(form);
    try {
      message('');
      if (form.id === 'ot-quick-form') {
        var shifts = collectQuickShifts();
        var ok = await openDialog({
          title: 'حفظ وإرسال للمراجعة',
          summary: 'سيتم إنشاء الدفعة لعدد <b>' + shifts.length + '</b> وردية وحجزها وإرسالها إلى الشؤون الإدارية.',
          confirmLabel: 'حفظ وإرسال'
        });
        if (!ok) return;
        var res = await api('/v1/quick-entry', 'POST', {
          departmentId: d.departmentId, fromDate: d.fromDate, toDate: d.toDate, batchPurpose: d.batchPurpose,
          saveAsDraft: false, shifts: shifts
        });
        await refreshBatches();
        message('تم إنشاء وترحيل الدفعة #' + res.batch.batch_no + ' بنجاح.', 'success');
        await renderBatchDetail(res.batch.batch_id);
      } else if (form.id === 'ot-batch-form') {
        var created = await api('/v1/batches', 'POST', d);
        selectedBatch = created.batch.batch_id;
        await refreshBatches(); renderBatches(); message('تم إنشاء المسودة #' + created.batch.batch_no + '.', 'success');
      } else if (form.id === 'ot-shift-form') {
        await api('/v1/batches/' + encodeURIComponent(d.batchId) + '/shifts', 'POST', d);
        await refreshBatches(); await renderDaily(); message('تم حفظ الوردية بنجاح.', 'success');
      } else if (form.id === 'ot-employee-form') {
        await api('/v1/employees', 'POST', d);
        await loadEmployees(); renderEmployees(); message('تم حفظ الموظف.', 'success');
      } else if (form.id === 'ot-department-form') {
        await api('/v1/departments', 'POST', d);
        await loadBase(); renderEmployees(); message('تمت إضافة القسم.', 'success');
      } else if (form.id === 'ot-user-form') {
        await api('/v1/users', 'POST', d);
        await renderUsers(); message('تم حفظ دور المستخدم.', 'success');
      } else if (form.id === 'ot-profile-form') {
        await api('/v1/profile', 'POST', d);
        await loadBase(); companyStrip(); message('تم حفظ بيانات الشركة.', 'success');
      } else if (form.id === 'ot-policy-form') {
        await api('/v1/settings', 'POST', d);
        await renderSettings(); message('تم إصدار السياسة الجديدة.', 'success');
      } else if (form.id === 'ot-holiday-form') {
        await api('/v1/holidays', 'POST', d);
        await renderHolidays(); message('تمت إضافة العطلة الرسمية.', 'success');
      } else if (form.id === 'ot-request-form') {
        await api('/v1/requests', 'POST', d);
        await renderRequests(); message('تم إرسال طلب التكليف.', 'success');
      } else if (form.id === 'ot-payroll-form') {
        var qs = new URLSearchParams(d).toString();
        var pr = await api('/v1/payroll' + (qs ? '?' + qs : ''));
        var rows = pr.rows || [];
        var box = $('#ot-payroll-result');
        if (box) {
          box.innerHTML = rows.length ?
            '<div class="ot-note">عدد الموظفين: <b>' + pr.totals.employees + '</b> · إجمالي الساعات: <b>' + num(pr.totals.raw_hours) + '</b> · إجمالي المستحقات: <b>' + num(pr.totals.total_amount) + ' ' + esc(pr.currency) + '</b></div>' +
            '<div class="ot-table-wrap"><table class="ot-table"><thead><tr><th>الرقم</th><th>الموظف</th><th>القسم</th><th>الورديات</th><th>فعلي</th><th>معادل</th><th>مواصلات</th><th>المستحق</th></tr></thead><tbody>' +
            rows.map(function (r) {
              return '<tr><td>' + esc(r.employee_no) + '</td><td>' + esc(r.full_name) + '</td><td>' + esc(r.department_name) + '</td><td>' + num(r.shift_count) + '</td><td>' + num(r.raw_hours) + '</td><td>' + num(r.equivalent_hours) + '</td><td>' + num(r.transport_allowance || 0) + '</td><td><b>' + num(r.total_amount) + '</b></td></tr>';
            }).join('') + '</tbody></table></div>' : empty('لا توجد مستحقات مطابقة لمعايير البحث.');
        }
      }
    } catch (err) { message(err.message, 'error'); }
  });

  loginForm.addEventListener('submit', async function (e) {
    e.preventDefault();
    loginMessage('جاري التحقق من الحساب…');
    try {
      var res = await api('/v1/auth/login', 'POST', formData(loginForm));
      serviceToken = res.token || '';
      user = res.user;
      ssoMode = false;
      loginMessage('');
      await openApp();
    } catch (err) { loginMessage(err.message, 'error'); }
  });

  $('#ot-logout').addEventListener('click', function () {
    serviceToken = ''; user = null; appBox.hidden = true; loginBox.hidden = false; $('#ot-logout').hidden = true;
  });

  window.OvertimeApp = {
    start: async function () {
      try {
        var me = await api('/v1/me');
        if (me && me.user) {
          user = me.user;
          ssoMode = true;
          await openApp();
          return;
        }
      } catch (e) {
        // Fallback to external login card if dedicated server requires separate credentials
      }
      loginBox.hidden = false;
      appBox.hidden = true;
    }
  };
})();