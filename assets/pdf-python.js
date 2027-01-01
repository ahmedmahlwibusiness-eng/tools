/* Browser bridge for the local Python/WebAssembly PDF engine. */
(function (global) {
  "use strict";

  var worker = null;
  var nextId = 1;
  var pending = new Map();

  function failAll(message) {
    pending.forEach(function (item) { item.reject(new Error(message)); });
    pending.clear();
    if (worker) {
      try { worker.terminate(); } catch (_) {}
      worker = null;
    }
  }

  function getWorker() {
    if (worker) return worker;
    worker = new Worker("assets/pdf-python-worker.js?v=9", {
      type: "module",
      name: "pdf-to-excel-python"
    });
    worker.addEventListener("message", function (event) {
      var data = event.data || {};
      var item = pending.get(data.id);
      if (!item) return;
      if (data.kind === "progress") {
        if (typeof item.onProgress === "function") item.onProgress(data.message || "");
        return;
      }
      pending.delete(data.id);
      if (data.kind === "error") {
        item.reject(new Error(data.error || "تعذّر تشغيل محرك Python."));
      } else if (data.buffer) {
        item.resolve(data.buffer);
      } else {
        item.resolve(data.result);
      }
    });
    worker.addEventListener("error", function (event) {
      failAll(event.message || "تعطّل عامل Python داخل المتصفح.");
    });
    return worker;
  }

  function request(action, payload, onProgress, transferList) {
    return new Promise(function (resolve, reject) {
      var id = nextId++;
      pending.set(id, { resolve: resolve, reject: reject, onProgress: onProgress });
      try {
        var packet = { id: id, action: action, payload: payload || {} };
        if (transferList && transferList.length) getWorker().postMessage(packet, transferList);
        else getWorker().postMessage(packet);
      } catch (error) {
        pending.delete(id);
        reject(error);
      }
    });
  }

  function readUniversalExportOptions(overrides) {
    var src = overrides || {};
    var modeEl = typeof document !== "undefined" ? document.getElementById("pdf-sheet-mode") : null;
    var stripEl = typeof document !== "undefined" ? document.getElementById("pdf-strip-headers") : null;
    var sheetMode = src.sheet_mode || (modeEl && modeEl.value) || "auto";
    var stripHeaders = typeof src.strip_headers === "boolean"
      ? src.strip_headers
      : (stripEl ? !!stripEl.checked : sheetMode === "single_sheet");
    return { sheet_mode: sheetMode, strip_headers: stripHeaders };
  }

  global.PDFPython = {
    getUniversalExportOptions: readUniversalExportOptions,
    ensureReady: function (onProgress) {
      return request("init", {}, onProgress);
    },
    extractPdf: function (file, options, onProgress) {
      if (!file || typeof file.arrayBuffer !== "function") {
        return Promise.reject(new Error("ملف PDF غير صالح لمحرك pdfplumber."));
      }
      if (Number(file.size || 0) > 80 * 1024 * 1024) {
        return Promise.reject(new Error("حجم PDF يتجاوز الحد المحلي لمحرك pdfplumber (80 ميجابايت)."));
      }
      return file.arrayBuffer().then(function (buffer) {
        return request("extract-pdf", {
          pdf: buffer,
          options: options || {}
        }, onProgress, [buffer]);
      });
    },


    extractSmartPdf: function (file, options, onProgress) {
      if (!file || typeof file.arrayBuffer !== "function") return Promise.reject(new Error("ملف PDF غير صالح للمحرك الذكي."));
      if (Number(file.size || 0) > 80 * 1024 * 1024) return Promise.reject(new Error("حجم PDF يتجاوز الحد المحلي للمحرك الذكي (80 ميجابايت)."));
      return file.arrayBuffer().then(function (buffer) {
        return request("smart-extract-pdf", { pdf: buffer, options: options || {} }, onProgress, [buffer]);
      });
    },
    extractCamelot: function (file, pages, options, onProgress) {
      if (!file || typeof file.arrayBuffer !== "function") {
        return Promise.reject(new Error("ملف PDF غير صالح لمحرك Camelot."));
      }
      if (Number(file.size || 0) > 80 * 1024 * 1024) {
        return Promise.reject(new Error("حجم PDF يتجاوز الحد المحلي لمحرك Camelot (80 ميجابايت)."));
      }
      var safePages = Array.isArray(pages) ? pages.map(Number).filter(function(page) {
        return Number.isInteger(page) && page > 0 && page <= 300;
      }) : [];
      if (!safePages.length) return Promise.resolve({ engine: "camelot", pages: [], notes: [] });
      return file.arrayBuffer().then(function (buffer) {
        return request("extract-camelot", {
          pdf: buffer,
          pages: safePages,
          options: options || {}
        }, onProgress, [buffer]);
      });
    },
    processPages: function (readResult, options, onProgress) {
      var payload = {
        pages: readResult.pages || [],
        notes: readResult.notes || [],
        lowconf: readResult.lowconf || [],
        options: options || {}
      };
      return request("process", payload, onProgress);
    },
    assignPageCurrencies: function (pages, includeCurrency, onProgress) {
      return request("currency", {
        pages: pages || [],
        include_currency: includeCurrency !== false
      }, onProgress);
    },
    prepareSheets: function (sheets, options, rtl, notes, onProgress) {
      var mergedOptions = Object.assign({}, options || {}, readUniversalExportOptions(options));
      return request("prepare", {
        sheets: sheets || [],
        options: mergedOptions,
        rtl: !!rtl,
        notes: notes || []
      }, onProgress);
    },
    createWorkbook: function (payload, onProgress) {
      var body = Object.assign({}, payload || {});
      var uOpts = readUniversalExportOptions(body);
      body.sheet_mode = uOpts.sheet_mode;
      body.strip_headers = uOpts.strip_headers;
      return request("export", body, onProgress).then(function (buffer) {
        return new Blob([buffer], {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        });
      });
    },
    reset: function () {
      failAll("تمت إعادة تهيئة محرك Python.");
    }
  };
})(window);
