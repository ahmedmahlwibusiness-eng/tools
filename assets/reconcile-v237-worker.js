/* Local Pyodide worker for the isolated accounting reconciliation engine v2.3.7. */
'use strict';

var PYODIDE_VERSION = '314.0.8';
var pyodidePromise = null;
var queue = [];
var busy = false;

function send(type, data, transfer) {
  self.postMessage(Object.assign({ type: type }, data || {}), transfer || []);
}

async function fetchText(path, label) {
  var url = new URL(path + '?v=1', self.location.href);
  var response = await fetch(url.href, { cache: 'no-store', credentials: 'same-origin' });
  if (!response.ok) throw new Error('تعذر تحميل ' + label + ' (' + response.status + ').');
  return response.text();
}

async function registerPythonModule(py, name, filename, source) {
  py.globals.set('tg_module_name', name);
  py.globals.set('tg_module_filename', filename);
  py.globals.set('tg_module_source', source);
  await py.runPythonAsync([
    'import sys, types',
    'tg_module = types.ModuleType(tg_module_name)',
    'tg_module.__file__ = tg_module_filename',
    'sys.modules[tg_module_name] = tg_module',
    'exec(compile(tg_module_source, tg_module_filename, "exec"), tg_module.__dict__)',
    'del tg_module, tg_module_name, tg_module_filename, tg_module_source'
  ].join('\n'));
}

async function loadPython(runId) {
  if (pyodidePromise) return pyodidePromise;
  pyodidePromise = (async function () {
    var bases = [
      'https://cdn.jsdelivr.net/pyodide/v' + PYODIDE_VERSION + '/full/',
      'https://fastly.jsdelivr.net/pyodide/v' + PYODIDE_VERSION + '/full/'
    ];
    var py = null, lastError = null;
    for (var i = 0; i < bases.length; i++) {
      try {
        var module = await import(bases[i] + 'pyodide.mjs');
        py = await module.loadPyodide({ indexURL: bases[i] });
        break;
      } catch (error) { lastError = error; }
    }
    if (!py) throw new Error('تعذر تشغيل Python داخل المتصفح. تحقق من الاتصال بمصدر Pyodide. ' + (lastError && lastError.message || ''));

    send('progress', { id: runId, message: 'تم تشغيل Python؛ جارٍ تجهيز مكتبات Excel والمطابقة…', phase: 'prepare' });
    await py.loadPackage('micropip');
    await py.loadPackage('pandas');
    await py.loadPackage('xlrd');
    await py.runPythonAsync("import micropip\nawait micropip.install('openpyxl==3.1.5')");

    send('progress', { id: runId, message: 'جارٍ تحميل محرك المطابقة المحاسبية v2.3.7…', phase: 'engine' });
    var engineSource = await fetchText('../experiments/reconcile-engine-v2.3.7/reconcile_engine_v2_3_7.py', 'ملف محرك v2.3.7');
    await registerPythonModule(py, 'tg_reconcile_v237_engine', 'reconcile_engine_v2_3_7.py', engineSource);

    var runnerSource = await fetchText('../experiments/reconcile-engine-v2.3.7/browser_runner.py', 'مشغل محرك v2.3.7');
    await registerPythonModule(py, 'tg_reconcile_v237_runner', 'reconcile-v237-browser-runner.py', runnerSource);
    send('progress', { id: runId, message: 'محرك المطابقة العامة جاهز. ستتم معالجة الملفات داخل المتصفح.', phase: 'ready' });
    return py;
  })().catch(function (error) { pyodidePromise = null; throw error; });
  return pyodidePromise;
}

function safeFileName(value, index) {
  var name = String(value || 'كشف.xlsx').split(/[\\/]/).pop();
  name = name.replace(/[\u0000-\u001f<>:"|?*]/g, '_').replace(/^\.+/, '').trim();
  if (!name || name === '.' || name === '..') name = 'كشف.xlsx';
  return String(index + 1).padStart(3, '0') + '__' + name;
}

function removeTree(py, path) {
  try {
    var entries = py.FS.readdir(path).filter(function (name) { return name !== '.' && name !== '..'; });
    entries.forEach(function (name) {
      var child = path.replace(/\/$/, '') + '/' + name;
      try {
        var stat = py.FS.stat(child);
        if (py.FS.isDir(stat.mode)) removeTree(py, child);
        else py.FS.unlink(child);
      } catch (ignoreChild) {}
    });
    py.FS.rmdir(path);
  } catch (ignore) {}
}

async function sha256(buffer) {
  if (!self.crypto || !self.crypto.subtle) return '';
  var digest = await self.crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest)).map(function (item) { return item.toString(16).padStart(2, '0'); }).join('');
}

async function runTask(task) {
  var py = await loadPython(task.id);
  var runRoot = '/tmp/tg-reconcile-v237-' + String(task.id).replace(/[^0-9]/g, '');
  var p1 = runRoot + '/P1';
  var p2 = runRoot + '/P2';
  var reportPath = runRoot + '/report-v2.3.7.xlsx';
  py.FS.mkdirTree(p1);
  py.FS.mkdirTree(p2);

  try {
    var files = Array.isArray(task.files) ? task.files : [];
    if (!files.some(function (file) { return file.side === 'P1'; }) || !files.some(function (file) { return file.side === 'P2'; })) {
      throw new Error('اختر ملفاً واحداً على الأقل في كل طرف.');
    }
    var seen = { P1: Object.create(null), P2: Object.create(null) };
    files.forEach(function (file, index) {
      if (!file || (file.side !== 'P1' && file.side !== 'P2') || !file.buffer) throw new Error('تعذر قراءة أحد الملفات المختارة.');
      var originalName = String(file.name || 'كشف.xlsx');
      if (!/\.(xlsx|xlsm|xls|csv)$/i.test(originalName)) throw new Error('صيغة الملف غير مدعومة: ' + originalName);
      var uniqueName = safeFileName(originalName, index);
      var folderSeen = seen[file.side];
      while (folderSeen[uniqueName]) uniqueName = uniqueName.replace(/(\.[^.]+)?$/, ' (' + (index + 1) + ')$1');
      folderSeen[uniqueName] = true;
      var target = (file.side === 'P1' ? p1 : p2) + '/' + uniqueName;
      py.FS.writeFile(target, new Uint8Array(file.buffer));
    });

    send('progress', { id: task.id, message: 'تم تجهيز الملفات محلياً؛ جارٍ قراءة جميع الملفات والشيتات…', phase: 'ingestion' });
    py.globals.set('tg_v237_request_json', JSON.stringify({
      folders: { P1: p1, P2: p2 },
      settings: task.settings || {}
    }));
    py.globals.set('tg_v237_report_path', reportPath);
    send('progress', { id: task.id, message: 'جارٍ فحص عناوين الأعمدة واستيعاب الصفوف ومصادرها…', phase: 'ingestion' });
    // Import and invocation are separate calls so the Python source never depends on JS newline escaping.
    py.runPython('import tg_reconcile_v237_runner');
    var resultText = py.runPython('tg_reconcile_v237_runner.run_reconciliation(tg_v237_request_json, tg_v237_report_path)');
    resultText = resultText && typeof resultText.toString === 'function' ? resultText.toString() : String(resultText || '{}');
    send('progress', { id: task.id, message: 'اكتملت المطابقة؛ جارٍ التحقق من تقرير Excel…', phase: 'export' });

    var raw = py.FS.readFile(reportPath);
    if (!raw || raw.byteLength < 100) throw new Error('ملف Excel الناتج فارغ أو غير مكتمل.');
    var buffer = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
    var fingerprint = await sha256(buffer);
    var parsed = JSON.parse(resultText);
    if (!parsed || parsed.engine_version !== '2.3.7' || !Array.isArray(parsed.report_sheets) || parsed.report_sheets.length !== 5) {
      throw new Error('لم يجتز تقرير المطابقة فحص البنية الأساسية.');
    }
    removeTree(py, runRoot);
    send('done', { id: task.id, result: parsed, buffer: buffer, sha256: fingerprint }, [buffer]);
  } catch (error) {
    removeTree(py, runRoot);
    throw error;
  }
}

async function processQueue() {
  if (busy) return;
  busy = true;
  while (queue.length) {
    var task = queue.shift();
    try { await runTask(task); }
    catch (error) { send('error', { id: task.id, message: error && error.message ? error.message : String(error) }); }
  }
  busy = false;
}

self.onmessage = function (event) {
  var data = event.data || {};
  if (data.type !== 'run') return;
  queue.push(data);
  processQueue();
};

