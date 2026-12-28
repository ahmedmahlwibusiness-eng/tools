/* UI bridge for the browser-local reconciliation engine v2.3.7. */
(function (g) {
  'use strict';
  var worker = null;
  var nextId = 1;
  var pending = Object.create(null);
  var scriptUrl = (document.currentScript && document.currentScript.src) || document.baseURI;
  var activeDownloadUrl = null;

  function clearDownload() {
    if (activeDownloadUrl) {
      try { URL.revokeObjectURL(activeDownloadUrl); } catch (ignore) {}
      activeDownloadUrl = null;
    }
  }

  function startWorker() {
    if (worker) return worker;
    if (typeof g.Worker !== 'function') throw new Error('هذا المتصفح لا يدعم تشغيل محرك Python في الخلفية.');
    worker = new Worker(new URL('reconcile-v237-worker.js?v=1', scriptUrl).href, { type: 'module' });
    worker.onmessage = function (event) {
      var data = event.data || {};
      var item = pending[data.id];
      if (data.type === 'progress') {
        if (item && typeof item.onProgress === 'function') item.onProgress(data.message || 'جارٍ تنفيذ المطابقة…', data.phase || 'working');
        return;
      }
      if (!item) return;
      if (data.type === 'error') {
        delete pending[data.id];
        item.reject(new Error(data.message || 'تعذر تشغيل محرك المطابقة v2.3.7.'));
        return;
      }
      if (data.type === 'done') {
        delete pending[data.id];
        (async function () {
          var blob = new Blob([data.buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
          if (blob.size < 100) throw new Error('حجم تقرير Excel الناتج غير صالح.');
          var head = new Uint8Array(await blob.slice(0, 4).arrayBuffer());
          if (head.length !== 4 || head[0] !== 0x50 || head[1] !== 0x4b || head[2] !== 0x03 || head[3] !== 0x04) {
            throw new Error('ملف التقرير لا يحمل بنية XLSX صالحة.');
          }
          if (data.sha256 && g.crypto && g.crypto.subtle) {
            var digest = await g.crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
            var actual = Array.from(new Uint8Array(digest)).map(function (value) { return value.toString(16).padStart(2, '0'); }).join('');
            if (actual !== data.sha256) throw new Error('بصمة تقرير Excel بعد النقل لا تطابق البصمة الأصلية.');
          }
          item.resolve({ result: data.result || {}, blob: blob });
        })().catch(function (error) { item.reject(error instanceof Error ? error : new Error(String(error))); });
      }
    };
    worker.onerror = function (event) {
      var error = new Error(event.message || 'حدث خطأ في عامل تشغيل Python v2.3.7.');
      Object.keys(pending).forEach(function (id) { pending[id].reject(error); delete pending[id]; });
      worker.terminate();
      worker = null;
    };
    return worker;
  }

  async function run(filesBySide, settings, onProgress) {
    var files = [];
    var sides = ['P1', 'P2'];
    for (var s = 0; s < sides.length; s++) {
      var side = sides[s];
      var selected = filesBySide && filesBySide[side] ? filesBySide[side] : [];
      for (var i = 0; i < selected.length; i++) {
        var file = selected[i];
        files.push({ side: side, name: file.name, buffer: await file.arrayBuffer() });
      }
    }
    return new Promise(function (resolve, reject) {
      try {
        var w = startWorker();
        var id = nextId++;
        var transfers = files.map(function (item) { return item.buffer; });
        pending[id] = { resolve: resolve, reject: reject, onProgress: onProgress };
        w.postMessage({ type: 'run', id: id, files: files, settings: settings || {} }, transfers);
      } catch (error) { reject(error); }
    });
  }

  function download(blob) {
    if (!(blob instanceof Blob) || !blob.size) throw new Error('لا يوجد تقرير Excel جاهز للتنزيل.');
    clearDownload();
    activeDownloadUrl = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = activeDownloadUrl;
    link.download = 'تقرير_المطابقة_العامة_v2.3.7.xlsx';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(clearDownload, 60000);
  }

  g.TG_RECON_V237_ENGINE = {
    run: run,
    download: download,
    isAvailable: function () { return typeof g.Worker === 'function'; }
  };
})(window);

