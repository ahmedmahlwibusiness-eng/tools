/* General Python reconciliation UI. The Worker enforces tool permission and scopes every job to the signed-in user. */
(function (g) {
  'use strict';

  var FIELD_LABELS = [
    ['account', 'رقم الحساب الرئيسي'],
    ['account_name', 'اسم الحساب'],
    ['analytic', 'رمز الحساب التحليلي'],
    ['analytic_name', 'اسم الحساب التحليلي'],
    ['name', 'اسم الحساب / الطرف'],
    ['description', 'البيان / الوصف'],
    ['cost_center', 'مركز التكلفة'],
    ['ref', 'المرجع / رقم المستند'],
    ['date', 'التاريخ'],
    ['currency', 'العملة'],
    ['amount', 'المبلغ'],
    ['debit', 'المدين'],
    ['credit', 'الدائن'],
    ['type', 'نوع الحركة']
  ];
  var STATUS = {
    MATCHED: 'مطابق مؤكد',
    REVIEW_REQUIRED: 'يحتاج مراجعة',
    UNMATCHED: 'غير مطابق',
    MISSING_IN_A: 'في الطرف الثاني فقط',
    MISSING_IN_B: 'في الطرف الأول فقط',
    DATA_ERROR: 'خطأ بيانات',
    NOT_CHECKED: 'لم تُفحص مجموعة'
  };

  function el(tag, className, text) {
    var item = document.createElement(tag);
    if (className) item.className = className;
    if (text !== undefined && text !== null) item.textContent = String(text);
    return item;
  }

  function action(label, kind, handler) {
    var button = el('button', 'rcpy-button' + (kind ? ' is-' + kind : ''), label);
    button.type = 'button';
    button.addEventListener('click', handler);
    return button;
  }

  function endpoint() {
    var config = g.TG && g.TG.C || {};
    return String(config['رابط خادم الذكاء الاصطناعي'] || '').trim().replace(/\/+$/, '');
  }

  async function token() {
    if (!g.TG || typeof g.TG.getIdToken !== 'function') throw new Error('خدمة تسجيل الدخول غير متاحة.');
    var value = await g.TG.getIdToken();
    if (!value) throw new Error('انتهت جلسة الدخول. سجّل الدخول ثم أعد المحاولة.');
    return value;
  }

  async function request(path, options) {
    var base = endpoint();
    if (!base) throw new Error('رابط خادم الأدوات غير مضبوط.');
    var idToken = await token();
    var headers = new Headers(options && options.headers || {});
    headers.set('Authorization', 'Bearer ' + idToken);
    var response = await fetch(base + path, Object.assign({}, options || {}, {
      headers: headers,
      cache: 'no-store',
      credentials: 'omit'
    }));
    var type = response.headers.get('Content-Type') || '';
    if (!response.ok) {
      var payload = {};
      try { payload = await response.json(); } catch (_) {}
      var detail = payload && payload.error && payload.error.message ||
        payload && payload.detail && (payload.detail.message || payload.detail) ||
        'تعذّر إكمال الطلب (' + response.status + ').';
      throw new Error(String(detail));
    }
    if (type.indexOf('application/json') >= 0) return response.json();
    return response.blob();
  }

  function appendFiles(form, field, fileList) {
    Array.prototype.forEach.call(fileList || [], function (file) {
      form.append(field, file, file.name);
    });
  }

  function filesForm(state) {
    var form = new FormData();
    appendFiles(form, 'files_a', state.filesA);
    appendFiles(form, 'files_b', state.filesB);
    return form;
  }

  function scopeKey(file, sheetName) {
    return file.side + ':' + file.file + ':' + (sheetName || '');
  }

  function mappingFor(state) {
    var result = {};
    Object.keys(state.mapping).forEach(function (key) {
      if (Object.keys(state.mapping[key] || {}).length) result[key] = state.mapping[key];
    });
    return result;
  }

  function setMapping(state, key, field, column, columns, headerRow) {
    state.mapping[key] = state.mapping[key] || {};
    if (!column) {
      delete state.mapping[key][field];
      if (!Object.keys(state.mapping[key]).length) delete state.mapping[key];
      return;
    }
    var index = Number(column);
    var selected = columns.find(function (item) { return Number(item.column_index) === index; });
    if (!selected) return;
    state.mapping[key][field] = {
      column: index,
      row: Number(headerRow),
      header: String(selected.header || '')
    };
  }

  function setMessage(node, message, error) {
    node.textContent = message || '';
    node.classList.toggle('is-error', !!error);
    node.classList.toggle('is-success', !error && !!message);
  }

  function renderMapping(root, state, status) {
    var wrap = el('section', 'rcpy-preview');
    wrap.appendChild(el('h3', '', 'معاينة الملفات وتعيين الأعمدة'));
    wrap.appendChild(el('p', 'rcpy-muted', 'راجع الأعمدة المكتشفة لكل ملف وورقة. عند تعدد المرشحين اختر العمود الصحيح قبل بدء المطابقة.'));
    var all = state.preview && state.preview.files || [];
    if (!all.length) {
      wrap.appendChild(el('div', 'rcpy-empty', 'لم تُحمّل معاينة بعد.'));
      root.appendChild(wrap);
      return;
    }

    all.forEach(function (file) {
      (file.sheets || []).forEach(function (sheet) {
        var card = el('article', 'rcpy-sheet-card');
        var heading = el('div', 'rcpy-sheet-head');
        heading.appendChild(el('strong', '', (file.side === 'A' ? 'الطرف الأول' : 'الطرف الثاني') + ' · ' + file.file));
        heading.appendChild(el('span', 'rcpy-sheet-meta', sheet.sheet || 'CSV'));
        heading.appendChild(el('span', 'rcpy-sheet-meta', 'صف العناوين: ' + sheet.header_row));
        card.appendChild(heading);

        var key = scopeKey(file, sheet.sheet);
        var headerControl = el('label', 'rcpy-map-field');
        headerControl.appendChild(el('span', '', 'طريقة قراءة الصف الأول'));
        var headerSelect = el('select', '');
        [
          ['', 'اكتشاف تلقائي'],
          ['true', 'الملف يحتوي على صف عناوين'],
          ['false', 'الملف دون عناوين']
        ].forEach(function (choice) {
          var option = el('option', '', choice[1]);
          option.value = choice[0];
          headerSelect.appendChild(option);
        });
        var existingHeader = state.mapping[key] && state.mapping[key].has_header;
        headerSelect.value = existingHeader === true ? 'true' : existingHeader === false ? 'false' : '';
        headerSelect.addEventListener('change', function () {
          state.mapping[key] = state.mapping[key] || {};
          if (headerSelect.value === '') {
            delete state.mapping[key].has_header;
          } else {
            state.mapping[key].has_header = headerSelect.value === 'true';
          }
          if (headerSelect.value === 'false') {
            Object.keys(state.mapping[key]).forEach(function (fieldName) {
              if (fieldName === 'has_header') return;
              var selected = (sheet.columns || []).find(function (column) {
                return Number(column.column_index) === Number(state.mapping[key][fieldName].column);
              });
              if (selected) {
                state.mapping[key][fieldName].row = 0;
                state.mapping[key][fieldName].header = '';
              }
            });
          } else {
            Object.keys(state.mapping[key]).forEach(function (fieldName) {
              if (fieldName !== 'has_header') delete state.mapping[key][fieldName];
            });
          }
          state.previewReady = false;
          state.render();
        });
        card.appendChild(headerControl);
        headerControl.appendChild(headerSelect);

        if (sheet.fields && Object.keys(sheet.fields).length) {
          var confidence = el('div', 'rcpy-confidence-list');
          Object.keys(sheet.fields).forEach(function (fieldName) {
            var field = FIELD_LABELS.find(function (entry) { return entry[0] === fieldName; });
            var info = sheet.fields[fieldName] || {};
            var tier = info.confidence === 'high' ? 'مرتفع' : info.confidence === 'medium' ? 'متوسط — يحتاج تأكيداً' : 'منخفض';
            confidence.appendChild(el('span', 'rcpy-sheet-meta', (field ? field[1] : fieldName) + ': ' + tier));
          });
          card.appendChild(confidence);
        }
        if (sheet.warnings && sheet.warnings.length) {
          var warnings = el('ul', 'rcpy-issues');
          sheet.warnings.forEach(function (warning) { warnings.appendChild(el('li', '', warning)); });
          card.appendChild(warnings);
        }

        if (sheet.issues && sheet.issues.length) {
          var issues = el('ul', 'rcpy-issues');
          sheet.issues.forEach(function (issue) {
            issues.appendChild(el('li', '', issue.message || issue.field || 'تحتاج مراجعة'));
          });
          card.appendChild(issues);
        }

        var detected = sheet.detected || {};
        var table = el('div', 'rcpy-map-grid');
        FIELD_LABELS.forEach(function (field) {
          var line = el('label', 'rcpy-map-field');
          line.appendChild(el('span', '', field[1]));
          var select = el('select', '');
          var empty = el('option', '', '— غير محدد —');
          empty.value = '';
          select.appendChild(empty);
          (sheet.columns || []).forEach(function (column) {
            var option = el('option', '', (column.column_key || column.column_index) + ' · ' + (column.header || 'بلا عنوان'));
            option.value = String(column.column_index);
            select.appendChild(option);
          });
          var existing = state.mapping[key] && state.mapping[key][field[0]];
          var defaultIndex = existing && existing.column || detected[field[0]] || '';
          select.value = defaultIndex ? String(defaultIndex) : '';
          select.addEventListener('change', function () {
            setMapping(state, key, field[0], select.value, sheet.columns || [], sheet.header_row);
            state.previewReady = false;
            state.render();
          });
          line.appendChild(select);
          table.appendChild(line);
        });
        card.appendChild(table);

        var samples = el('details', 'rcpy-samples');
        samples.appendChild(el('summary', '', 'معاينة عينات الأعمدة'));
        var sampleTable = el('div', 'rcpy-sample-list');
        (sheet.columns || []).forEach(function (column) {
          var sample = (column.sample || []).join(' · ');
          sampleTable.appendChild(el('div', '', (column.column_key || '') + ' — ' + (column.header || 'بلا عنوان') + ': ' + (sample || 'لا توجد عينة')));
        });
        samples.appendChild(sampleTable);
        card.appendChild(samples);
        wrap.appendChild(card);
      });
    });

    wrap.appendChild(action('تحديث المعاينة بعد تعيين الأعمدة', 'quiet', function () {
      previewFiles(state, status);
    }));
    root.appendChild(wrap);
  }

  async function previewFiles(state, status) {
    if (!state.filesA.length || !state.filesB.length) {
      setMessage(status, 'اختر ملفاً واحداً على الأقل لكل طرف.', true);
      return;
    }
    state.busy = true;
    state.preview = null;
    state.previewReady = false;
    state.render();
    setMessage(status, 'جارٍ قراءة الملفات واستنتاج الأعمدة…');
    try {
      var form = filesForm(state);
      form.append('mapping', JSON.stringify(mappingFor(state)));
      state.preview = await request('/api/python/matching/preview', { method: 'POST', body: form });
      state.previewReady = true;
      setMessage(status, 'اكتملت المعاينة. راجع الأعمدة والمرشحين ثم ابدأ المطابقة.', false);
    } catch (error) {
      setMessage(status, error.message || 'تعذرت معاينة الملفات.', true);
    } finally {
      state.busy = false;
      state.render();
    }
  }

  function rowLabel(rows) {
    if (!rows || !rows.length) return '—';
    return rows.map(function (row) {
      return [row.file, row.sheet, 'صف ' + row.row, row.account, row.analytic, row.name || row.description || row.ref || ''].filter(Boolean).join(' / ');
    }).join(' ؛ ');
  }

  function displayResults(state, host, status) {
    var result = state.result;
    if (!result) return;
    var section = el('section', 'rcpy-results');
    section.appendChild(el('h3', '', 'نتائج المطابقة'));
    section.appendChild(el('p', 'rcpy-muted', 'عدد السجلات التي دخلت المحرك: ' + (result.record_count || 0)));

    var totals = el('div', 'rcpy-recon-grid');
    Object.keys(result.reconciliation || {}).forEach(function (currency) {
      var item = result.reconciliation[currency];
      var card = el('article', 'rcpy-recon-card');
      card.appendChild(el('strong', '', currency || 'عملة غير معروفة'));
      card.appendChild(el('div', '', 'الطرف الأول: ' + item.total_a));
      card.appendChild(el('div', '', 'الطرف الثاني: ' + item.total_b));
      card.appendChild(el('div', '', 'الفارق: ' + item.difference));
      card.appendChild(el('span', 'rcpy-state ' + (item.approvable ? 'is-good' : 'is-review'),
        item.approvable ? 'قابلة للاعتماد' : 'تحتاج مراجعة'));
      totals.appendChild(card);
    });
    section.appendChild(totals);

    var table = el('div', 'rcpy-table-wrap');
    var resultsTable = el('table', 'rcpy-table');
    var head = el('tr');
    ['الحالة', 'حركات الطرف الأول', 'حركات الطرف الثاني', 'العملة', 'الفارق', 'سبب النتيجة'].forEach(function (name) {
      head.appendChild(el('th', '', name));
    });
    var thead = el('thead'); thead.appendChild(head); resultsTable.appendChild(thead);
    var tbody = el('tbody');
    (result.results || []).forEach(function (row) {
      var tr = el('tr');
      tr.appendChild(el('td', '', STATUS[row.status] || row.status));
      tr.appendChild(el('td', '', rowLabel(row.a)));
      tr.appendChild(el('td', '', rowLabel(row.b)));
      tr.appendChild(el('td', '', row.currency || 'غير معروفة'));
      tr.appendChild(el('td', '', row.difference == null ? '—' : row.difference));
      tr.appendChild(el('td', '', row.reason || ''));
      tbody.appendChild(tr);
    });
    resultsTable.appendChild(tbody);
    table.appendChild(resultsTable);
    section.appendChild(table);

    var excluded = Array.isArray(result.excluded) ? result.excluded : [];
    var reviewRows = excluded.filter(function (row) {
      return row && ['unresolved', 'total'].includes(row[6]);
    });
    if (reviewRows.length) {
      var review = el('section', 'rcpy-review');
      review.appendChild(el('h3', '', 'الصفوف المستبعدة التي تحتاج قراراً'));
      review.appendChild(el('p', 'rcpy-muted', 'لا تعتمد التسوية قبل تصنيف هذه الصفوف. يمكنك إعادة الصف إلى الحركات أو تأكيد أنه غير مالي.'));
      reviewRows.forEach(function (row) {
        var line = el('div', 'rcpy-review-row');
        line.appendChild(el('div', 'rcpy-review-copy',
          [row[5] === 'A' ? 'الطرف الأول' : 'الطرف الثاني', row[0], row[1], 'صف ' + row[2], row[3], row[4]].join(' · ')));
        var key = [row[5], row[0], row[1], Number(row[2])].join('|');
        var decision = state.rowDecisions[key] || '';
        if (decision) {
          line.appendChild(el('span', 'rcpy-state is-review', decision === 'transaction' ? 'سيُدرج كحركة' : 'سيُعتمد غير مالي'));
        } else {
          if (row[6] === 'total' || row[6] === 'unresolved') {
            line.appendChild(action('إدراج كحركة', 'quiet', function () {
              state.rowDecisions[key] = 'transaction';
              state.render();
            }));
          }
          if (row[6] === 'unresolved') {
            line.appendChild(action('تأكيد أنه غير مالي', 'quiet', function () {
              state.rowDecisions[key] = 'confirmed';
              state.render();
            }));
          }
        }
        review.appendChild(line);
      });
      var rerun = action('إعادة المطابقة بعد تصنيف الصفوف', 'primary', function () {
        runMatches(state, status);
      });
      rerun.disabled = !Object.keys(state.rowDecisions).length || state.busy;
      review.appendChild(rerun);
      section.appendChild(review);
    }

    var downloads = el('div', 'rcpy-downloads');
    downloads.appendChild(action('تنزيل تقرير Excel', 'primary', function () {
      downloadReport(state, status);
    }));
    section.appendChild(downloads);
    host.appendChild(section);
  }

  async function runMatches(state, status) {
    if (!state.filesA.length || !state.filesB.length) {
      setMessage(status, 'اختر ملفاً لكل طرف أولاً.', true);
      return;
    }
    state.busy = true;
    state.result = null;
    state.render();
    setMessage(status, 'جارٍ التحقق من البيانات وبدء محرك Python…');
    try {
      var form = filesForm(state);
      form.append('direction', state.direction.value);
      form.append('tolerance', state.tolerance.value || '0');
      form.append('days', state.days.value || '3');
      form.append('max_group', state.maxGroup.value || '4');
      form.append('aliases', '{}');
      form.append('mapping', JSON.stringify(mappingFor(state)));
      var confirmed = [], transactions = [];
      Object.keys(state.rowDecisions).forEach(function (key) {
        var parts = key.split('|');
        if (parts.length !== 4) return;
        var row = [parts[0], parts[1], parts[2], Number(parts[3])];
        if (state.rowDecisions[key] === 'transaction') transactions.push(row);
        else if (state.rowDecisions[key] === 'confirmed') confirmed.push(row);
      });
      form.append('confirmed', JSON.stringify(confirmed));
      form.append('transactions', JSON.stringify(transactions));
      var created = await request('/api/python/matching/jobs', { method: 'POST', body: form });
      state.jobId = created.job_id;
      setMessage(status, 'بدأت المطابقة. جارٍ تحديث حالة المعالجة…');
      await pollJob(state, status);
    } catch (error) {
      setMessage(status, error.message || 'تعذر بدء المطابقة.', true);
    } finally {
      state.busy = false;
      state.render();
    }
  }

  async function pollJob(state, status) {
    if (!state.jobId) return;
    var previous = -1;
    while (true) {
      var data = await request('/api/python/matching/jobs/' + encodeURIComponent(state.jobId) + '/status', { method: 'GET' });
      if (data.progress !== previous) {
        previous = data.progress;
        setMessage(status, 'حالة المعالجة: ' + (data.status || 'running') + ' · ' + (data.progress || 0) + '%');
      }
      if (data.status === 'done') {
        state.result = await request('/api/python/matching/jobs/' + encodeURIComponent(state.jobId) + '/result', { method: 'GET' });
        state.rowDecisions = {};
        setMessage(status, 'اكتملت المطابقة. راجع الحالات والتسويات قبل الاعتماد.', false);
        return;
      }
      if (data.status !== 'running') throw new Error(data.error || 'لم تكتمل عملية المطابقة: ' + data.status);
      await new Promise(function (resolve) { setTimeout(resolve, 900); });
    }
  }

  async function downloadReport(state, status) {
    if (!state.jobId) return;
    try {
      var binary = await request('/api/python/matching/jobs/' + encodeURIComponent(state.jobId) + '/report', { method: 'GET' });
      var url = URL.createObjectURL(binary);
      var link = el('a');
      link.href = url;
      link.download = 'تقرير_مطابقة_Python.xlsx';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 30000);
      setMessage(status, 'تم تجهيز تنزيل تقرير Excel.', false);
    } catch (error) {
      setMessage(status, error.message || 'تعذر تنزيل التقرير.', true);
    }
  }

  function mount(root, options) {
    var state = {
      filesA: [],
      filesB: [],
      preview: null,
      previewReady: false,
      result: null,
      jobId: '',
      mapping: {},
      rowDecisions: {},
      busy: false,
      direction: null,
      tolerance: null,
      days: null,
      maxGroup: null
    };
    var shell = el('section', 'rcpy-shell');
    var intro = el('div', 'rcpy-intro');
    intro.appendChild(el('span', 'rcpy-kicker', 'PYTHON MATCHING ENGINE'));
    intro.appendChild(el('h2', '', 'محرك المطابقة المحاسبية Python'));
    intro.appendChild(el('p', '', 'المحرك العام المعتمد لمطابقة ملفات الحسابات. يدعم ملفات متعددة وجميع أوراق العمل، ويعرض الفروقات ومصدر كل سجل. راجع الحالات والصفوف المستبعدة قبل اعتماد التسوية.'));
    shell.appendChild(intro);

    var files = el('div', 'rcpy-file-grid');
    var a = el('label', 'rcpy-file-card');
    a.appendChild(el('strong', '', 'ملفات الطرف الأول'));
    a.appendChild(el('span', 'rcpy-muted', 'اختر ملفاً أو أكثر بصيغ XLSX أو XLS أو CSV'));
    var inputA = el('input'); inputA.type = 'file'; inputA.multiple = true; inputA.accept = '.xlsx,.xls,.csv';
    inputA.addEventListener('change', function () { state.filesA = Array.from(inputA.files || []); state.preview = null; state.previewReady = false; state.result = null; state.jobId = ''; state.mapping = {}; state.rowDecisions = {}; render(); });
    a.appendChild(inputA);
    var b = el('label', 'rcpy-file-card');
    b.appendChild(el('strong', '', 'ملفات الطرف الثاني'));
    b.appendChild(el('span', 'rcpy-muted', 'اختر ملفاً أو أكثر بصيغ XLSX أو XLS أو CSV'));
    var inputB = el('input'); inputB.type = 'file'; inputB.multiple = true; inputB.accept = '.xlsx,.xls,.csv';
    inputB.addEventListener('change', function () { state.filesB = Array.from(inputB.files || []); state.preview = null; state.previewReady = false; state.result = null; state.jobId = ''; state.mapping = {}; state.rowDecisions = {}; render(); });
    b.appendChild(inputB);
    files.appendChild(a); files.appendChild(b);
    shell.appendChild(files);

    var settings = el('div', 'rcpy-settings');
    var direction = el('label', 'rcpy-setting');
    direction.appendChild(el('span', '', 'اتجاه الحركات'));
    state.direction = el('select');
    [['same', 'نفس الاتجاه: مدين مقابل مدين'], ['mirror', 'اتجاه متقابل: مدين مقابل دائن']].forEach(function (value) {
      var option = el('option', '', value[1]); option.value = value[0]; state.direction.appendChild(option);
    });
    direction.appendChild(state.direction);
    var tolerance = el('label', 'rcpy-setting');
    tolerance.appendChild(el('span', '', 'سماحية فرق المبلغ'));
    state.tolerance = el('input'); state.tolerance.type = 'number'; state.tolerance.min = '0'; state.tolerance.max = '1000'; state.tolerance.step = '0.01'; state.tolerance.value = '0';
    tolerance.appendChild(state.tolerance);
    var days = el('label', 'rcpy-setting');
    days.appendChild(el('span', '', 'سماحية التاريخ بالأيام'));
    state.days = el('input'); state.days.type = 'number'; state.days.min = '0'; state.days.max = '366'; state.days.step = '1'; state.days.value = '3';
    days.appendChild(state.days);
    var group = el('label', 'rcpy-setting');
    group.appendChild(el('span', '', 'أقصى حجم للمجموعة'));
    state.maxGroup = el('select');
    [2, 3, 4, 5, 6].forEach(function (value) {
      var option = el('option', '', String(value)); option.value = String(value);
      if (value === 4) option.selected = true;
      state.maxGroup.appendChild(option);
    });
    group.appendChild(state.maxGroup);
    settings.appendChild(direction); settings.appendChild(tolerance); settings.appendChild(days); settings.appendChild(group);
    shell.appendChild(settings);

    var status = el('div', 'rcpy-status', 'ارفع ملفات الطرفين ثم ابدأ بمعاينة الأعمدة.');
    status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
    shell.appendChild(status);
    var controls = el('div', 'rcpy-controls');
    var previewButton = action('معاينة الملفات والأعمدة', 'quiet', function () { previewFiles(state, status); });
    var runButton = action('بدء المطابقة باستخدام Python', 'primary', function () {
      if (!state.previewReady) {
        setMessage(status, 'عاين الملفات أولاً ثم راجع تعيين الأعمدة.', true);
        return;
      }
      runMatches(state, status);
    });
    previewButton.dataset.action = 'preview';
    runButton.dataset.action = 'run';
    controls.appendChild(previewButton); controls.appendChild(runButton);
    shell.appendChild(controls);

    var previewHost = el('div', 'rcpy-preview-host');
    var resultHost = el('div', 'rcpy-result-host');
    shell.appendChild(previewHost); shell.appendChild(resultHost);
    root.textContent = '';
    root.appendChild(shell);

    function render(current) {
      if (current && current !== state) return;
      previewHost.textContent = '';
      resultHost.textContent = '';
      if (state.preview) renderMapping(previewHost, state, status);
      if (state.result) displayResults(state, resultHost, status);
      previewButton.disabled = state.busy;
      runButton.disabled = state.busy || !state.previewReady;
      inputA.disabled = inputB.disabled = state.busy;
      state.direction.disabled = state.tolerance.disabled = state.days.disabled = state.maxGroup.disabled = state.busy;
      if (options && typeof options.onBusyChange === 'function') options.onBusyChange(state.busy);
    }
    state.render = render;
    state.render();
  }

  g.TG_RECON_PYTHON = { mount: mount };
})(window);
