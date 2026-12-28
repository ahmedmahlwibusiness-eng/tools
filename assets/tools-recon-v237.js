/* General account reconciliation v2.3.7 — browser-local UI. */
(function (g) {
  'use strict';
  var API = g.TG_RECON_V237_ENGINE;
  var MAX_FILE_BYTES = 35 * 1024 * 1024;
  var MAX_TOTAL_BYTES = 90 * 1024 * 1024;
  var ACCEPTED = /\.(xlsx|xlsm|xls|csv)$/i;

  function el(tag, className, text) {
    var item = document.createElement(tag);
    if (className) item.className = className;
    if (text != null) item.textContent = text;
    return item;
  }
  function makeIcon(type) {
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.7');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    var paths = type === 'download'
      ? [['path', { d: 'M12 3v12m0 0 4-4m-4 4-4-4' }], ['path', { d: 'M4 17v3h16v-3' }]]
      : [['path', { d: 'M3 7.5A2.5 2.5 0 0 1 5.5 5H10l2 2h6.5A2.5 2.5 0 0 1 21 9.5v8a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z' }], ['path', { d: 'M12 10v6m0-6 2.5 2.5M12 10 9.5 12.5' }]];
    paths.forEach(function (entry) {
      var part = document.createElementNS('http://www.w3.org/2000/svg', entry[0]);
      Object.keys(entry[1]).forEach(function (key) { part.setAttribute(key, entry[1][key]); });
      svg.appendChild(part);
    });
    return svg;
  }
  function sizeLabel(bytes) {
    if (bytes < 1024) return bytes + ' بايت';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' كيلوبايت';
    return (bytes / (1024 * 1024)).toFixed(1) + ' ميجابايت';
  }
  function money(value) {
    if (value == null || value === '') return '—';
    var number = Number(value);
    if (!Number.isFinite(number)) return String(value);
    return number.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function button(label, className, handler) {
    var b = el('button', className || 'btn', label);
    b.type = 'button';
    b.addEventListener('click', handler);
    return b;
  }
  function clear(node) { node.textContent = ''; }

  function mount(root, options) {
    options = options || {};
    var state = { files: { P1: [], P2: [] }, busy: false, result: null, report: null };
    var card = el('section', 'tgt-card rc-v237');
    var heading = el('div', 'rc-v237-heading');
    var titleWrap = el('div', 'rc-v237-title-wrap');
    titleWrap.appendChild(el('div', 'rc-kicker', 'GENERAL ACCOUNT RECONCILIATION'));
    titleWrap.appendChild(el('h3', 'rc-v237-title', 'المطابقة العامة للحسابات'));
    titleWrap.appendChild(el('p', 'rc-v237-lead', 'قارن أي ملفي أو مجموعة ملفات Excel للحسابات، مع توضيح سبب القرار والفروقات ومصدر كل سجل.'));
    var version = el('span', 'rc-version-tag', 'v2.3.7 · تجريبي');
    heading.appendChild(titleWrap);
    heading.appendChild(version);

    var privacy = el('div', 'rc-local-note');
    privacy.appendChild(makeIcon('folder'));
    privacy.appendChild(el('span', '', 'تتم قراءة الملفات والمطابقة وإنشاء التقرير داخل متصفحك؛ لا تُرفع الملفات إلى خادم أو مزود ذكاء اصطناعي. يلزم تنزيل بيئة Python ومكتباتها أول مرة.'));

    var uploadGrid = el('div', 'rc-v237-upload-grid');
    var zones = {};
    var fileLists = {};
    ['P1', 'P2'].forEach(function (side, index) {
      var section = el('section', 'rc-v237-side');
      var top = el('div', 'rc-v237-side-top');
      var number = el('span', 'rc-side-number', String(index + 1).padStart(2, '0'));
      var sideText = el('div', 'rc-v237-side-copy');
      sideText.appendChild(el('b', '', side === 'P1' ? 'الطرف الأول' : 'الطرف الثاني'));
      sideText.appendChild(el('small', '', side === 'P1' ? 'الملف أو الملفات الأساسية' : 'الملف أو الملفات المقارنة'));
      top.appendChild(number); top.appendChild(sideText);

      var input = el('input', 'rc-v237-native-input');
      input.type = 'file'; input.multiple = true; input.accept = '.xlsx,.xlsm,.xls,.csv';
      input.setAttribute('aria-label', side === 'P1' ? 'اختيار ملفات الطرف الأول' : 'اختيار ملفات الطرف الثاني');
      var drop = el('label', 'rc-v237-drop');
      drop.appendChild(makeIcon('folder'));
      drop.appendChild(el('strong', '', 'اسحب الملفات إلى هنا'));
      drop.appendChild(el('span', '', 'أو اضغط لاختيار ملفات من جهازك'));
      drop.appendChild(el('small', '', 'Excel XLSX / XLS / XLSM أو CSV'));
      drop.appendChild(input);
      input.addEventListener('change', function () {
        addFiles(side, Array.from(input.files || []));
        input.value = '';
      });
      ['dragenter', 'dragover'].forEach(function (eventName) {
        drop.addEventListener(eventName, function (event) { event.preventDefault(); drop.classList.add('is-over'); });
      });
      ['dragleave', 'drop'].forEach(function (eventName) {
        drop.addEventListener(eventName, function () { drop.classList.remove('is-over'); });
      });
      drop.addEventListener('drop', function (event) {
        event.preventDefault();
        addFiles(side, Array.from(event.dataTransfer && event.dataTransfer.files || []));
      });

      var list = el('div', 'rc-v237-file-list');
      list.appendChild(el('p', 'rc-empty-files', 'لم يتم اختيار أي ملف بعد.'));
      var count = el('div', 'rc-side-count', '0 ملفات');
      section.appendChild(top); section.appendChild(drop); section.appendChild(list); section.appendChild(count);
      uploadGrid.appendChild(section);
      zones[side] = { input: input, drop: drop, count: count };
      fileLists[side] = list;
    });

    function totalBytes() {
      return state.files.P1.concat(state.files.P2).reduce(function (sum, file) { return sum + file.size; }, 0);
    }
    function updateSide(side) {
      var list = fileLists[side]; clear(list);
      var selected = state.files[side];
      if (!selected.length) list.appendChild(el('p', 'rc-empty-files', 'لم يتم اختيار أي ملف بعد.'));
      selected.forEach(function (file, index) {
        var row = el('div', 'rc-file-row');
        var fileMark = el('span', 'rc-file-mark', file.name.toLowerCase().endsWith('.csv') ? 'CSV' : 'XLS');
        var info = el('div', 'rc-file-info');
        info.appendChild(el('b', '', file.name));
        info.appendChild(el('small', '', sizeLabel(file.size)));
        var remove = button('×', 'rc-file-remove', function () {
          state.files[side].splice(index, 1);
          state.result = null; state.report = null;
          resultBox.hidden = true; downloadButton.hidden = true;
          updateSide(side); updateRunState();
        });
        remove.setAttribute('aria-label', 'إزالة ' + file.name);
        row.appendChild(fileMark); row.appendChild(info); row.appendChild(remove); list.appendChild(row);
      });
      zones[side].count.textContent = selected.length + ' ملفات · ' + sizeLabel(selected.reduce(function (sum, file) { return sum + file.size; }, 0));
    }
    function addFiles(side, picked) {
      var added = 0;
      var errors = [];
      picked.forEach(function (file) {
        if (!ACCEPTED.test(file.name || '')) { errors.push('صيغة غير مدعومة: ' + (file.name || 'ملف')); return; }
        if (String(file.name || '').startsWith('~$')) return;
        if (file.size > MAX_FILE_BYTES) { errors.push('تجاوز الملف حد 35 ميجابايت: ' + file.name); return; }
        var identity = [file.name, file.size, file.lastModified].join('|');
        if (state.files[side].some(function (item) { return [item.name, item.size, item.lastModified].join('|') === identity; })) return;
        if (totalBytes() + file.size > MAX_TOTAL_BYTES) { errors.push('تجاوز إجمالي الملفات حد 90 ميجابايت.'); return; }
        state.files[side].push(file); added++;
      });
      if (added) {
        state.result = null; state.report = null;
        resultBox.hidden = true; downloadButton.hidden = true;
        updateSide(side); updateRunState();
        setStatus('تمت إضافة ' + added + ' ملف. يمكنك إضافة ملفات أخرى أو بدء المطابقة.', 'info');
      }
      if (errors.length) setStatus(errors.slice(0, 2).join(' '), 'warning');
    }

    var optionsPanel = el('details', 'rc-v237-options');
    var optionsSummary = el('summary', '', 'إعدادات المطابقة (اختياري)');
    optionsPanel.appendChild(optionsSummary);
    var optionsGrid = el('div', 'rc-v237-options-grid');
    var periodLabel = el('label', '', 'نوع الفترة');
    var period = el('select', '');
    [['closing', 'أرصدة ختامية'], ['opening', 'أرصدة افتتاحية'], ['movement', 'حركة خلال الفترة']].forEach(function (option) {
      var item = el('option', '', option[1]); item.value = option[0]; period.appendChild(item);
    });
    period.value = 'closing'; periodLabel.appendChild(period);
    var toleranceLabel = el('label', '', 'سماحية الفرق');
    var tolerance = el('input', ''); tolerance.type = 'number'; tolerance.min = '0'; tolerance.max = '1000000000000'; tolerance.step = '0.01'; tolerance.value = '0.05'; tolerance.inputMode = 'decimal';
    toleranceLabel.appendChild(tolerance);
    optionsGrid.appendChild(periodLabel); optionsGrid.appendChild(toleranceLabel);
    optionsGrid.appendChild(el('p', 'rc-options-hint', 'تبقى سياسات الشركة والفرع والفئة والعملة صارمة افتراضياً؛ لا نسمح بتجاوز تعارض النطاق تلقائياً.'));
    optionsPanel.appendChild(optionsGrid);

    var actions = el('div', 'rc-v237-actions');
    var runButton = button('ابدأ المطابقة العامة', 'btn primary rc-run-button', execute);
    var clearButton = button('مسح الاختيارات', 'btn rc-clear-button', reset);
    var downloadButton = button('تنزيل تقرير Excel', 'btn primary rc-download-button', function () {
      try { API.download(state.report); }
      catch (error) { setStatus(error.message || String(error), 'error'); }
    });
    downloadButton.hidden = true;
    actions.appendChild(runButton); actions.appendChild(downloadButton); actions.appendChild(clearButton);

    var status = el('div', 'rc-v237-status');
    status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
    var statusDot = el('span', 'rc-status-dot');
    var statusText = el('span', '', 'اختر ملفاً أو أكثر في كل طرف. المعالجة تتم محلياً داخل المتصفح.');
    status.appendChild(statusDot); status.appendChild(statusText);
    var progress = el('div', 'rc-v237-progress');
    progress.hidden = true;
    var progressBar = el('span', ''); progress.appendChild(progressBar);

    var resultBox = el('section', 'rc-v237-results');
    resultBox.hidden = true;

    function setStatus(message, kind) {
      statusText.textContent = message;
      status.className = 'rc-v237-status' + (kind ? ' is-' + kind : '');
    }
    function setBusy(flag, message) {
      state.busy = flag;
      runButton.disabled = flag;
      clearButton.disabled = flag;
      zones.P1.input.disabled = flag;
      zones.P2.input.disabled = flag;
      zones.P1.drop.classList.toggle('is-disabled', flag);
      zones.P2.drop.classList.toggle('is-disabled', flag);
      progress.hidden = !flag;
      if (flag) progressBar.style.width = '12%';
      if (message) setStatus(message, flag ? 'loading' : 'info');
      if (typeof options.onBusyChange === 'function') options.onBusyChange(flag);
      updateRunState();
    }
    function updateRunState() {
      runButton.disabled = state.busy || !state.files.P1.length || !state.files.P2.length;
      clearButton.disabled = state.busy || (!state.files.P1.length && !state.files.P2.length);
    }

    function metric(label, value, kind) {
      var item = el('div', 'rc-v237-metric' + (kind ? ' is-' + kind : ''));
      item.appendChild(el('b', '', String(value == null ? '—' : value)));
      item.appendChild(el('span', '', label));
      return item;
    }
    function renderResults(result, report) {
      state.result = result; state.report = report;
      clear(resultBox);
      var data = result.summary || {};
      var banner = el('div', 'rc-v237-verdict ' + (data.report_certified ? 'is-success' : 'is-review'));
      var verdictText = el('div', '');
      verdictText.appendChild(el('b', '', data.report_certified ? 'اكتمل فحص التغطية والاستيعاب' : 'نتيجة المطابقة تحتاج مراجعة'));
      verdictText.appendChild(el('small', '', data.certification_badge || 'غير معتمد'));
      banner.appendChild(verdictText);
      banner.appendChild(el('span', 'rc-v237-verdict-tag', data.fully_reconciled_zero_diff ? 'متطابق دون فروقات' : (data.report_certified ? 'تم الفحص' : 'مراجعة مطلوبة')));
      resultBox.appendChild(banner);

      var stats = el('div', 'rc-v237-metrics');
      stats.appendChild(metric('سجلات الطرف الأول', data.p1_records || 0));
      stats.appendChild(metric('سجلات الطرف الثاني', data.p2_records || 0));
      stats.appendChild(metric('نتائج مطابقة', data.matched || 0, 'success'));
      stats.appendChild(metric('فروقات مؤكدة', data.differences || 0, data.differences ? 'warning' : 'success'));
      stats.appendChild(metric('تحتاج مراجعة', data.pending_reviews || 0, data.pending_reviews ? 'warning' : 'neutral'));
      stats.appendChild(metric('مرشحون مرفوضون', data.rejected_candidates || 0, data.rejected_candidates ? 'warning' : 'neutral'));
      stats.appendChild(metric('بحث غير مكتمل', data.incomplete_search || 0, data.incomplete_search ? 'warning' : 'neutral'));
      stats.appendChild(metric('استثناءات استيراد', (data.p1_exceptions || 0) + (data.p2_exceptions || 0), (data.p1_exceptions || data.p2_exceptions) ? 'warning' : 'neutral'));
      stats.appendChild(metric('الحسابات في طرف واحد', data.one_sided || 0, data.one_sided ? 'warning' : 'neutral'));
      resultBox.appendChild(stats);
      var fuzzyNote = el('p', 'rc-v237-fuzzy-note', data.fuzzy_backend === 'RapidFuzz'
        ? 'محرك التشابه النصي: RapidFuzz.'
        : 'تنبيه فني: يعمل التشابه التقريبي في المتصفح ببديل Python المدمج SequenceMatcher؛ لذلك تبقى المطابقات التقريبية مقترحات للمراجعة البشرية ولا تُعتمد آلياً.');
      resultBox.appendChild(fuzzyNote);

      if (Array.isArray(data.certification_blockers) && data.certification_blockers.length) {
        var blockers = el('div', 'rc-v237-blockers');
        blockers.appendChild(el('b', '', 'أسباب عدم اعتماد التقرير'));
        var blockerList = el('ul', '');
        data.certification_blockers.slice(0, 8).forEach(function (item) { blockerList.appendChild(el('li', '', item)); });
        blockers.appendChild(blockerList); resultBox.appendChild(blockers);
      }

      var sheets = Array.isArray(result.sheets) ? result.sheets : [];
      var fileMeta = el('details', 'rc-v237-sheet-details');
      fileMeta.appendChild(el('summary', '', 'تفاصيل استيعاب الملفات والشيتات (' + sheets.length + ')'));
      var sheetTable = el('div', 'rc-v237-table-wrap');
      var sheetTbl = el('table', 'rc-v237-table');
      var sheetHead = el('tr', '');
      ['الطرف', 'الملف', 'الشيت', 'الحالة', 'صفوف', 'مقبولة', 'استثناءات'].forEach(function (label) { sheetHead.appendChild(el('th', '', label)); });
      sheetTbl.appendChild(sheetHead);
      sheets.forEach(function (sheet) {
        var tr = el('tr', '');
        [sheet.side === 'P1' ? 'الأول' : 'الثاني', sheet.file, sheet.sheet, sheet.status, sheet.rows, sheet.valid, sheet.exceptions].forEach(function (value) { tr.appendChild(el('td', '', String(value == null ? '' : value))); });
        sheetTbl.appendChild(tr);
      });
      sheetTable.appendChild(sheetTbl); fileMeta.appendChild(sheetTable); resultBox.appendChild(fileMeta);

      var tableSection = el('section', 'rc-v237-preview-section');
      var tableHead = el('div', 'rc-v237-preview-head');
      var tableTitle = el('div', '');
      tableTitle.appendChild(el('h4', '', 'معاينة نتيجة المطابقة'));
      tableTitle.appendChild(el('small', '', 'يعرض الجدول أول ' + (result.rows || []).length + ' نتيجة؛ التقرير الكامل يحتوي جميع السجلات.'));
      tableHead.appendChild(tableTitle);
      var search = el('input', 'rc-v237-search'); search.type = 'search'; search.placeholder = 'ابحث في النتيجة…'; search.setAttribute('aria-label', 'بحث في نتائج المطابقة');
      tableHead.appendChild(search); tableSection.appendChild(tableHead);
      var tableWrap = el('div', 'rc-v237-table-wrap');
      var table = el('table', 'rc-v237-table rc-v237-results-table');
      var header = el('tr', '');
      ['الحالة', 'الحساب في الطرف الأول', 'الحساب في الطرف الثاني', 'العملة', 'فرق المدين', 'فرق الدائن', 'فرق الصافي', 'التفسير ومصدر السجل'].forEach(function (label) { header.appendChild(el('th', '', label)); });
      table.appendChild(header);
      (result.rows || []).forEach(function (row) {
        var tr = el('tr', '');
        var statusCell = el('td', '');
        statusCell.appendChild(el('span', 'rc-result-status ' + (String(row.status).indexOf('مطابق') >= 0 ? 'is-match' : (String(row.status).indexOf('موجود في طرف واحد') >= 0 || String(row.status).indexOf('فرق') >= 0 ? 'is-warning' : 'is-review')), row.status || '—'));
        tr.appendChild(statusCell);
        tr.appendChild(accountCell(row.p1_code, row.p1_name));
        tr.appendChild(accountCell(row.p2_code, row.p2_name));
        tr.appendChild(el('td', '', row.currency || '—'));
        tr.appendChild(el('td', 'rc-number', money(row.diff_debit)));
        tr.appendChild(el('td', 'rc-number', money(row.diff_credit)));
        tr.appendChild(el('td', 'rc-number', money(row.diff_net)));
        var noteCell = el('td', 'rc-result-note');
        noteCell.appendChild(el('span', '', row.note || row.classification || '—'));
        if (row.p1_sources || row.p2_sources) noteCell.appendChild(el('small', '', [row.p1_sources, row.p2_sources].filter(Boolean).join(' ⇄ ')));
        tr.appendChild(noteCell);
        tr.dataset.search = [row.status, row.p1_code, row.p1_name, row.p2_code, row.p2_name, row.currency, row.note, row.p1_sources, row.p2_sources].join(' ').toLowerCase();
        table.appendChild(tr);
      });
      tableWrap.appendChild(table); tableSection.appendChild(tableWrap);
      search.addEventListener('input', function () {
        var query = search.value.trim().toLowerCase();
        Array.from(table.querySelectorAll('tr[data-search]')).forEach(function (row) { row.hidden = !!query && row.dataset.search.indexOf(query) < 0; });
      });
      resultBox.appendChild(tableSection);
      if (result.rows_limited) resultBox.appendChild(el('p', 'rc-v237-limited-note', 'لأسباب الأداء، تُعرض معاينة مختصرة هنا. جميع النتائج والتفاصيل موجودة في ملف Excel.'));
      resultBox.hidden = false;
      downloadButton.hidden = false;
    }
    function accountCell(code, name) {
      var cell = el('td', 'rc-account-cell');
      if (code) cell.appendChild(el('b', '', code));
      if (name) cell.appendChild(el('small', '', name));
      if (!code && !name) cell.textContent = '—';
      return cell;
    }

    async function execute() {
      if (state.busy) return;
      if (!state.files.P1.length || !state.files.P2.length) {
        setStatus('اختر ملفاً واحداً على الأقل في كل طرف قبل بدء المطابقة.', 'warning');
        return;
      }
      if (!API || !API.isAvailable()) {
        setStatus('تشغيل المحرك يحتاج متصفحاً يدعم Web Workers. حدّث Chrome أو Edge ثم أعد المحاولة.', 'error');
        return;
      }
      var toleranceValue = tolerance.value.trim();
      if (toleranceValue === '' || !Number.isFinite(Number(toleranceValue)) || Number(toleranceValue) < 0) {
        setStatus('أدخل سماحية فرق رقمية غير سالبة.', 'warning');
        tolerance.focus();
        return;
      }
      clear(resultBox); resultBox.hidden = true; downloadButton.hidden = true; state.report = null;
      setBusy(true, 'جارٍ تجهيز الملفات وتهيئة بيئة المعالجة المحلية لأول تشغيل…');
      try {
        var outcome = await API.run(state.files, { target_period: period.value, tolerance: toleranceValue }, function (message, phase) {
          setStatus(message, 'loading');
          progressBar.style.width = phase === 'engine' ? '35%' : phase === 'ingestion' ? '58%' : phase === 'export' ? '84%' : '22%';
        });
        state.result = outcome.result;
        state.report = outcome.blob;
        renderResults(outcome.result, outcome.blob);
        progressBar.style.width = '100%';
        setStatus('اكتملت المطابقة وإنشاء تقرير Excel. راجع التنبيهات ثم نزّل الملف.', 'success');
      } catch (error) {
        setStatus('تعذر إكمال المطابقة: ' + (error && error.message ? error.message : String(error)), 'error');
      } finally {
        setBusy(false);
        progress.hidden = true;
      }
    }
    function reset() {
      if (state.busy) return;
      state.files.P1 = []; state.files.P2 = []; state.result = null; state.report = null;
      updateSide('P1'); updateSide('P2');
      clear(resultBox); resultBox.hidden = true; downloadButton.hidden = true;
      period.value = 'closing'; tolerance.value = '0.05';
      setStatus('تم مسح الاختيارات. اختر ملفاً أو أكثر في كل طرف لبدء مطابقة جديدة.', 'info');
      updateRunState();
    }

    card.appendChild(heading);
    card.appendChild(privacy);
    card.appendChild(uploadGrid);
    card.appendChild(optionsPanel);
    card.appendChild(actions);
    card.appendChild(status);
    card.appendChild(progress);
    card.appendChild(resultBox);
    clear(root); root.appendChild(card);
    updateRunState();
  }

  g.TG_RECON_V237 = { mount: mount };
})(window);

