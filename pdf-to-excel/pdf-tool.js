(function () {
  'use strict';
  if (window.TG_PDF_TOOL_LOADED) return;
  window.TG_PDF_TOOL_LOADED = true;

  var LIBS = {
    pdf: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
    pdfw: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js',
    xlsx: 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'
  };
  var libP = {};

  function lib(k) {
    return libP[k] || (libP[k] = new Promise(function (res, rej) {
      if (k === 'pdf' && window.pdfjsLib) return res();
      if (k === 'xlsx' && window.XLSX) return res();
      var s = document.createElement('script');
      s.src = LIBS[k];
      s.onload = res;
      s.onerror = function () {
        s.remove();
        delete libP[k];
        rej(new Error('تعذّر تحميل مكتبة الأداة، تحقق من الاتصال.'));
      };
      document.head.appendChild(s);
    }));
  }

  function dl(blob, name) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 1500);
  }

  function ocrWorker(lang, logger) {
    return new Promise(function (res, rej) {
      if (window.Tesseract) return res(Tesseract.createWorker(lang, 1, { logger: logger || function () {} }));
      var s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
      s.onload = function () {
        res(Tesseract.createWorker(lang, 1, { logger: logger || function () {} }));
      };
      s.onerror = function () {
        s.remove();
        rej(new Error('تعذّر تحميل مكتبة التعرف على النصوص (OCR).'));
      };
      document.head.appendChild(s);
    });
  }

  var PX = window.PX || {
    AR: /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/,
    PF: /[\uFB50-\uFDFF\uFE70-\uFEFF]/,
    BC: /[\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF\u200B]/g,
    norm: function (s) {
      return String(s == null ? '' : s)
        .replace(/[\u0660-\u0669]/g, function (d) { return String(d.charCodeAt(0) - 1632); })
        .replace(/[\u06F0-\u06F9]/g, function (d) { return String(d.charCodeAt(0) - 1776); })
        .replace(/\u066B/g, '.')
        .replace(/\u066C/g, ',');
    },
    v2l: function (s) {
      var mir = { '(': ')', ')': '(', '[': ']', ']': '[', '{': '}', '}': '{', '<': '>', '>': '<' };
      var r = s.split('').reverse().map(function (c) { return mir[c] || c; }).join('');
      return r.replace(/[A-Za-z0-9\u0660-\u0669\u06F0-\u06F9]+(?:[.,:\/\-\u066B\u066C][A-Za-z0-9\u0660-\u0669\u06F0-\u06F9]+)*/g, function (m) {
        return m.split('').reverse().join('');
      });
    },
    score: function (s) {
      var sc = 0;
      String(s || '').split(/\s+/).forEach(function (w) {
        w = w.replace(/[^\u0621-\u064A]/g, '');
        if (w.length < 2) return;
        if (/^ال/.test(w) && w.length >= 4) sc += 3;
        if (/^[\u0629\u0649\u0621]/.test(w)) sc -= 3;
        if (/لا$/.test(w) && w.length >= 5 && !/^ال/.test(w)) sc -= 3;
        if (/\u0629$/.test(w)) sc += 1;
        if (/[\u064B-\u0652]/.test(w.charAt(0))) sc -= 2;
      });
      return sc;
    },
    prep: function (pages, mode, skip) {
      var ev = { P: 0, N: 0 };
      var meta = pages.map(function (items, pi) {
        return items.map(function (it) {
          var hp = PX.PF.test(it.s), s = it.s.replace(PX.BC, '');
          if (hp && s.normalize) s = s.normalize('NFKC');
          var o = { it: it, s: s, hp: hp, b: null, d: 0 };
          if (!(skip && skip[pi]) && PX.AR.test(s)) {
            o.b = PX.v2l(s);
            o.d = PX.score(o.b) - PX.score(s);
            if (Math.abs(o.d) >= 3) ev[hp ? 'P' : 'N'] += o.d;
          }
          return o;
        });
      });
      return meta.map(function (m) {
        return m.map(function (o) {
          var s = o.s;
          if (o.b !== null && mode !== 'none') {
            var pick = mode === 'rev' ? true : (Math.abs(o.d) >= 3 ? o.d > 0 : ev[o.hp ? 'P' : 'N'] >= 3);
            if (pick) s = o.b;
          }
          return { s: s, x: o.it.x, y: o.it.y, w: o.it.w, h: o.it.h };
        });
      });
    },
    date: function (t) {
      var m = PX.norm(t).trim().match(/^(\d{4})[\/\-.](\d{1
