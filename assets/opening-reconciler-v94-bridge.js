/* opening-reconciler-v94-bridge.js — UI bridge for the native v9.4 engine */
(function (g) {
  'use strict';
  var worker = null, nextId = 1, pending = Object.create(null), latestBlob = null, latestSummary = null;
  var scriptUrl = (document.currentScript && document.currentScript.src) || document.baseURI;
  var activeDownloadUrl = null;

  function statusMessage(message) {
    var node = document.querySelector('.rc-v94 [data-opening-v94-status]');
    if (node) node.textContent = message;
  }
  function clearDownload() {
    if (activeDownloadUrl) { try { URL.revokeObjectURL(activeDownloadUrl); } catch (ignore) {} activeDownloadUrl = null; }
  }
  function addDownloadLink() {
    if (!latestBlob) throw new Error('لم يتم تجهيز تقرير Excel بعد. ابدأ المطابقة أولاً.');
    var node = document.querySelector('.rc-v94 [data-opening-v94-status]');
    if (!node) throw new Error('تعذر العثور على مساحة تنزيل التقرير.');
    clearDownload();
    activeDownloadUrl = URL.createObjectURL(latestBlob);
    var link = document.createElement('a');
    link.href = activeDownloadUrl;
    link.download = 'تقرير_مطابقة_الأرصدة_الافتتاحية_v9.4.xlsx';
    link.className = 'btn primary';
    link.textContent = 'تنزيل تقرير Excel v9.4';
    link.style.display = 'inline-flex';
    link.style.marginInlineStart = '10px';
    node.appendChild(document.createTextNode(' '));
    node.appendChild(link);
    // Trigger the download from the original user click; keep the visible link as a retry option.
    if (typeof link.click === 'function') link.click();
    return true;
  }
  async function verifyWorkbook(blob, summary) {
    if (!summary || !summary.bytes || blob.size !== Number(summary.bytes)) throw new Error('حجم ملف Excel لا يطابق الحجم الذي أبلغ عنه المحرك.');
    if (summary.sheets !== 5 || summary.charts !== 3 || summary.validations !== 4) throw new Error('بنية ملف Excel لا تطابق لوحة v9.4 المعتمدة.');
    var head = new Uint8Array(await blob.slice(0, 4).arrayBuffer());
    if (head.length !== 4 || head[0] !== 0x50 || head[1] !== 0x4b || head[2] !== 0x03 || head[3] !== 0x04) throw new Error('ملف التنزيل ليس XLSX صالحاً.');
    var tail = new Uint8Array(await blob.slice(Math.max(0, blob.size - 65557)).arrayBuffer());
    var endFound = false;
    for (var i = tail.length - 22; i >= 0; i--) {
      if (tail[i] === 0x50 && tail[i + 1] === 0x4b && tail[i + 2] === 0x05 && tail[i + 3] === 0x06) { endFound = true; break; }
    }
    if (!endFound) throw new Error('نهاية حزمة Excel غير مكتملة.');
    if (summary.sha256 && g.crypto && g.crypto.subtle) {
      var digest = await g.crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
      var actual = Array.from(new Uint8Array(digest)).map(function (x) { return x.toString(16).padStart(2, '0'); }).join('');
      if (actual !== summary.sha256) throw new Error('بصمة ملف Excel لا تطابق البصمة التي أنشأها Python.');
    }
    return true;
  }
  function startWorker() {
    if (worker) return worker;
    if (typeof g.Worker !== 'function') throw new Error('هذا المتصفح لا يدعم تشغيل محرك Python في الخلفية.');
    worker = new Worker(new URL('opening-reconciler-v94-worker.js?v=3', scriptUrl).href, { type: 'module' });
    worker.onmessage = function (event) {
      var data = event.data || {};
      if (data.type === 'progress') { statusMessage(data.message || 'جارٍ تشغيل محرك المطابقة…'); return; }
      var item = pending[data.id];
      if (!item) return;
      if (data.type === 'error') { delete pending[data.id]; item.reject(new Error(data.message || 'تعذر تشغيل محرك v9.4.')); return; }
      if (data.type === 'pipeline_done') {
        (async function () {
          var blob = new Blob([data.buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
          await verifyWorkbook(blob, data.summary || {});
          latestBlob = blob;
          latestSummary = data.summary || {};
          statusMessage('اكتملت المطابقة بمحرك v9.4. التقرير جاهز: ' + latestSummary.sheets + ' أوراق، ' + latestSummary.charts + ' رسوم، ' + latestSummary.validations + ' فلاتر.');
          delete pending[data.id];
          item.resolve(data.result || {});
        })().catch(function (error) {
          delete pending[data.id];
          item.reject(error instanceof Error ? error : new Error(String(error)));
        });
      }
    };
    worker.onerror = function (event) {
      var error = new Error(event.message || 'حدث خطأ في عامل تشغيل Python v9.4.');
      Object.keys(pending).forEach(function (id) { pending[id].reject(error); delete pending[id]; });
      worker.terminate(); worker = null;
    };
    return worker;
  }
  function request(type, payload, files) {
    return new Promise(function (resolve, reject) {
      try {
        var w = startWorker(), id = nextId++, transfers = [], wireFiles = [];
        (files || []).forEach(function (file) {
          var copy = file.bytes.slice(0);
          var path = '/tmp/tg_opening_' + file.side + '_' + file.index + '.xlsx';
          wireFiles.push({ path: path, name: file.name, buffer: copy });
          transfers.push(copy);
          if (!payload[file.side]) payload[file.side] = [];
          payload[file.side].push({ path: path, name: file.name });
        });
        pending[id] = { resolve: resolve, reject: reject };
        var message = { type: type, id: id, payload: payload || {} };
        if (wireFiles.length) message.files = wireFiles;
        w.postMessage(message, transfers);
      } catch (error) { reject(error); }
    });
  }
  function normalizeUploadGroups(left, right) {
    var files = [];
    (left || []).forEach(function (file, index) { files.push({ side: 'left', index: index + 1, name: file.name, bytes: file.bytes }); });
    (right || []).forEach(function (file, index) { files.push({ side: 'right', index: index + 1, name: file.name, bytes: file.bytes }); });
    return files;
  }
  g.TG_OPENING_V94 = {
    version: '9.4',
    run: function (left, right) {
      if (!(left || []).length || !(right || []).length) return Promise.reject(new Error('اختر ملفاً واحداً على الأقل في كل مجموعة.'));
      return request('run_pipeline', { leftLabel: 'المجموعة الأولى', rightLabel: 'المجموعة الثانية' }, normalizeUploadGroups(left, right));
    },
    approve: function (matchId, candidateUid) {
      return request('approve_review', { matchId: matchId, candidateUid: candidateUid }, []);
    },
    refreshReport: function () { return request('export_current', {}, []); },
    downloadReport: function () { return Promise.resolve(addDownloadLink()); },
    reportSummary: function () { return latestSummary; }
  };
})(window);
