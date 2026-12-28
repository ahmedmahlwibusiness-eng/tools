/* opening-reconciler-v94-worker.js — local Pyodide worker for the v9.4 opening-balance engine */
'use strict';
var VERSION = '314.0.8';
var pyodidePromise = null;
var queue = [];
var busy = false;
var REPORT_PATH = '/tmp/tg-opening-reconciler-v94.xlsx';

function send(type, data, transfer) {
  self.postMessage(Object.assign({ type: type }, data || {}), transfer || []);
}

async function loadPython() {
  if (pyodidePromise) return pyodidePromise;
  pyodidePromise = (async function () {
    var bases = [
      'https://cdn.jsdelivr.net/pyodide/v' + VERSION + '/full/',
      'https://fastly.jsdelivr.net/pyodide/v' + VERSION + '/full/'
    ];
    var py = null, lastError = null;
    for (var i = 0; i < bases.length; i++) {
      try {
        var module = await import(bases[i] + 'pyodide.mjs');
        py = await module.loadPyodide({ indexURL: bases[i] });
        break;
      } catch (error) { lastError = error; }
    }
    if (!py) throw new Error('تعذر تحميل بيئة Python المحلية. تحقق من الاتصال بمصدر Pyodide. ' + (lastError && lastError.message || ''));

    send('progress', { message: 'تم تشغيل Python؛ جارٍ تجهيز مكتبة Excel…' });
    await py.loadPackage('micropip');
    await py.runPythonAsync("import micropip\nawait micropip.install('openpyxl==3.1.5')");

    send('progress', { message: 'جارٍ تحميل محرك مطابقة الأرصدة الافتتاحية v9.4…' });
    // The compressed Python bundle is split into reliable static assets.
    // Parts 04/05 are stored as short base64 text slices to avoid upload corruption.
    async function fetchAsset(path) {
      var url = new URL(path + '?v=2', self.location.href);
      var response = await fetch(url.href, { cache: 'no-store' });
      if (!response.ok) throw new Error('تعذر تحميل ملف محرك v9.4: ' + path + ' (' + response.status + ').');
      return response;
    }
    async function rawPart(index) {
      var suffix = String(index).padStart(2, '0');
      return new Uint8Array(await (await fetchAsset('python/opening-reconciler-v94.py.gz.part' + suffix)).arrayBuffer());
    }
    async function encodedPart(index) {
      var suffix = String(index).padStart(2, '0');
      var slices = await Promise.all([0, 1, 2].map(async function (slice) {
        var path = 'python/opening-reconciler-v94.py.gz.part' + suffix + '.' + slice + '.txt';
        return (await fetchAsset(path)).text();
      }));
      var binary = atob(slices.join(''));
      var bytes = new Uint8Array(binary.length);
      for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      return bytes;
    }
    var partBuffers = await Promise.all([
      rawPart(0), rawPart(1), rawPart(2), rawPart(3),
      encodedPart(4), encodedPart(5), rawPart(6), rawPart(7), rawPart(8)
    ]);
    var totalBytes = partBuffers.reduce(function (sum, part) { return sum + part.byteLength; }, 0);
    var compressed = new Uint8Array(totalBytes), offset = 0;
    partBuffers.forEach(function (chunk) {
      compressed.set(chunk, offset);
      offset += chunk.byteLength;
    });
    if (!compressed.length || compressed[0] !== 0x1f || compressed[1] !== 0x8b) throw new Error('حزمة محرك v9.4 المضغوطة غير صالحة.');
    if (!py.FS.analyzePath('/tmp').exists) py.FS.mkdirTree('/tmp');
    py.FS.writeFile('/tmp/opening-reconciler-v94.py.gz', compressed);
    await py.runPythonAsync([
      'import gzip, sys, types',
      "_tg_v94_source = gzip.open('/tmp/opening-reconciler-v94.py.gz', 'rb').read().decode('utf-8')",
      "tg_opening_v94 = types.ModuleType('tg_opening_reconciler_v94')",
      "tg_opening_v94.__file__ = 'opening-reconciler-v94.py'",
      // dataclasses resolves the executing class's module through sys.modules.
      // Register the module before exec() so Pyodide does not see None there.
      "sys.modules[tg_opening_v94.__name__] = tg_opening_v94",
      "exec(compile(_tg_v94_source, tg_opening_v94.__file__, 'exec'), tg_opening_v94.__dict__)",
      'del _tg_v94_source'
    ].join('\n'));
    send('progress', { message: 'محرك v9.4 جاهز؛ ستتم معالجة الملفات داخل المتصفح.' });
    return py;
  })().catch(function (error) { pyodidePromise = null; throw error; });
  return pyodidePromise;
}

function reportMetadata(py) {
  var text = py.runPython("tg_opening_v94.tg_opening_report_metadata('" + REPORT_PATH + "')");
  return JSON.parse(text);
}

async function sendPipelineResult(task, py, resultText) {
  var result = JSON.parse(resultText);
  if (!result || result.ok !== true || !result.coverage || result.coverage.ok !== true) {
    throw new Error('لم يؤكد محرك v9.4 سلامة تغطية السجلات. أُوقف التقرير.');
  }
  var summary = reportMetadata(py);
  if (summary.sheets !== 5 || summary.charts !== 3 || summary.validations !== 4) {
    throw new Error('بنية تقرير v9.4 لا تطابق معايير القبول (5 أوراق، 3 رسوم، 4 فلاتر).');
  }
  var bytes = py.FS.readFile(REPORT_PATH);
  if (!summary.bytes || summary.bytes !== bytes.byteLength) throw new Error('حجم تقرير Excel بعد التصدير غير متطابق.');
  var buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  send('pipeline_done', { id: task.id, result: result, summary: summary, buffer: buffer }, [buffer]);
}

async function runTask(task) {
  var py = await loadPython();
  if (task.type === 'run_pipeline') {
    if (!py.FS.analyzePath('/tmp').exists) py.FS.mkdirTree('/tmp');
    (task.files || []).forEach(function (file) {
      if (!file || !file.path || !file.buffer) throw new Error('ملف إدخال غير مكتمل في قائمة الرفع المحلي.');
      py.FS.writeFile(file.path, new Uint8Array(file.buffer));
    });
    py.globals.set('tg_payload_json', JSON.stringify(task.payload || {}));
    py.globals.set('tg_report_path', REPORT_PATH);
    send('progress', { message: 'جارٍ قراءة جميع الأوراق والكتل المحاسبية ومطابقة المجموعة الأولى والثانية…' });
    var resultText = await py.runPythonAsync('tg_opening_v94.tg_opening_run_files(tg_payload_json, tg_report_path)');
    await sendPipelineResult(task, py, resultText);
    return;
  }
  if (task.type === 'approve_review') {
    py.globals.set('tg_payload_json', JSON.stringify(task.payload || {}));
    py.globals.set('tg_report_path', REPORT_PATH);
    send('progress', { message: 'جارٍ تسجيل قرار المراجعة اليدوية وإعادة إنشاء التقرير…' });
    var approvedText = await py.runPythonAsync('tg_opening_v94.tg_opening_apply_review(tg_payload_json, tg_report_path)');
    await sendPipelineResult(task, py, approvedText);
    return;
  }
  if (task.type === 'export_current') {
    py.globals.set('tg_report_path', REPORT_PATH);
    send('progress', { message: 'جارٍ إعادة إنشاء ملف Excel من نتيجة v9.4 الحالية…' });
    var currentText = await py.runPythonAsync('tg_opening_v94.tg_opening_export_current(tg_report_path)');
    await sendPipelineResult(task, py, currentText);
    return;
  }
  throw new Error('نوع مهمة غير معروف لمحرك v9.4.');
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
  if (['run_pipeline', 'approve_review', 'export_current'].indexOf(data.type) < 0) return;
  queue.push(data);
  processQueue();
};
