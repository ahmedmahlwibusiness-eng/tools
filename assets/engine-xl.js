/* Excel workbook writer with conservative typed conversion and review reporting. */
(function (g) {
  "use strict";

  var PX = g.PX || (typeof require === "function" ? require("./engine-pdf.js") : null);
  var XC = g.XC || (typeof require === "function" ? require("./engine-convert.js") : null);
  var C = g.TGC || {};
  var XL = {};

  XL.typed = function (value, convert, options) {
    if (value === "" || value == null) return null;
    if (typeof value === "number" && Number.isFinite(value)) return { v: value };
    var text = String(value);
    if (!convert) return { v: text, text: true };

    if (XC && typeof XC.parseCell === "function") {
      var parsed = XC.parseCell(text, options || {});
      if (parsed.type === "number" || parsed.type === "date") {
        return { v: parsed.value, fmt: parsed.format || null };
      }
      return { v: text, text: true, review: parsed.review || null };
    }

    var dv = PX && PX.date ? PX.date(text) : null;
    if (dv !== null) return { v: dv, fmt: "yyyy/mm/dd" };
    var n = PX && PX.num ? PX.num(text) : null;
    if (!n) return { v: text, text: true };
    var fmt = null;
    if (n.pct) fmt = n.dec ? "0." + new Array(n.dec + 1).join("0") + "%" : "0%";
    else if (n.dec) fmt = (n.grp ? "#,##0." : "0.") + new Array(n.dec + 1).join("0");
    else if (n.grp) fmt = "#,##0";
    return { v: n.v, fmt: fmt };
  };

  XL.identifierColumns = function (sheet) {
    var result = {}, header = !sheet || sheet.header == null ? -1 : Number(sheet.header);
    if (!sheet || header < 0 || !sheet.rows || !sheet.rows[header]) return result;
    sheet.rows[header].forEach(function (value, index) {
      var text = String(value == null ? "" : value).toLowerCase()
        .normalize("NFKC").replace(/[\u064B-\u065F\u0670]/g, "")
        .replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/[^\w\u0600-\u06FF]+/g, " ").trim();
      var arabic = /رقم\s*(?:ال)?(?:حساب|عميل|مورد|هاتف|جوال|شيك|فاتورة|مستند|مرجع|قيد|صنف)|^(?:حساب|ايبان|آيبان|كود|رمز|هاتف|جوال|معرف|رقم)$/.test(text);
      var english = /(?:account|iban|swift|phone|mobile|telephone|cell|code|identifier|reference|invoice\s*(?:no|number)|customer\s*id|vendor\s*id)|^(?:id|no|number)$/.test(text);
      if (arabic || english) result[index] = true;
    });
    return result;
  };

  XL.prepareSheets = function (sheets, options) {
    options = options || {};
    var prepared = (sheets || []).map(function (sheet) {
      return {
        name: sheet.name,
        rows: (sheet.rows || []).map(function (row) { return row.slice(); }),
        flags: sheet.flags ? Object.assign({}, sheet.flags) : null,
        header: sheet.header == null ? -1 : sheet.header
      };
    });
    if (!XC || options.num === false || options.conversionReview === false ||
        (options.numberFormat == null && options.dateOrder == null)) return prepared;

    var review = [["الورقة الأصلية", "رقم الصف", "رقم العمود", "القيمة الأصلية", "سبب المراجعة"]];
    var limit = 5000, clipped = false;
    prepared.forEach(function (sheet) {
      var identifierColumns = XL.identifierColumns(sheet);
      sheet.rows.forEach(function (row, ri) {
        if (ri === sheet.header) return;
        row.forEach(function (cell, ci) {
          if (identifierColumns[ci] || cell === "" || cell == null || typeof cell === "number") return;
          var typed = XL.typed(cell, true, options);
          if (!typed || !typed.review) return;
          if (review.length - 1 >= limit) { clipped = true; return; }
          review.push([String(sheet.name || ""), ri + 1, ci + 1, String(cell), typed.review]);
        });
      });
    });
    if (review.length > 1) {
      if (clipped) review.push(["", "", "", "", "تم بلوغ حد عرض 5000 موضع؛ راجع بقية القيم الملتبسة في البيانات الأصلية."]);
      prepared.push({ name: "مراجعة التحويل", rows: review, header: 0, flags: null });
    }
    return prepared;
  };

  function safeFileName(value) {
    return String(value || "export").replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 100) || "export";
  }

  function safeSheetName(value, index, used) {
    var name = String(value || ("ورقة " + (index + 1)))
      .replace(/[\\\/\?\*\[\]:]/g, " ").replace(/^'+|'+$/g, "").slice(0, 31).trim() || ("ورقة " + (index + 1));
    var base = name, suffix = 1;
    while (used[name]) {
      var tail = " " + (++suffix);
      name = base.slice(0, 31 - tail.length) + tail;
    }
    used[name] = true;
    return name;
  }

  XL.save = async function (sheets, options) {
    var o = Object.assign({}, options || {});
    var sign = String(o.sign || C["توقيع ملفات Excel"] || "").trim();
    var convert = o.num !== false;
    sheets = XL.prepareSheets(sheets, o);

    var excelJsReady = true;
    try { await g.TG.lib("exc"); } catch (error) { excelJsReady = false; }
    if (!excelJsReady || typeof ExcelJS === "undefined") {
      return XL.lite(sheets, Object.assign({}, o, { _prepared: true }));
    }

    var wb = new ExcelJS.Workbook();
    if (sign) {
      wb.creator = sign;
      wb.lastModifiedBy = sign;
      wb.company = sign;
    }
    if (o.title) wb.title = String(o.title).slice(0, 255);

    var thin = { style: "thin", color: { argb: "FFBFBFBF" } };
    var border = { top: thin, left: thin, bottom: thin, right: thin };
    var used = {};
    sheets.forEach(function (sheet, index) {
      var header = sheet.header == null ? -1 : sheet.header;
      var identifierColumns = XL.identifierColumns(sheet);
      var hasFlags = sheet.flags && Object.keys(sheet.flags).length > 0;
      var width = 0, widths = [];
      (sheet.rows || []).forEach(function (row) { width = Math.max(width, row.length); });
      var views = [{ rightToLeft: !!o.rtl }];
      if (header >= 0 && header < 6) views = [{ rightToLeft: !!o.rtl, state: "frozen", ySplit: header + 1 }];
      var ws = wb.addWorksheet(safeSheetName(sheet.name, index, used), { views: views });

      (sheet.rows || []).forEach(function (row, ri) {
        row.forEach(function (cellValue, ci) {
          var typed = XL.typed(cellValue, convert && ri !== header && !identifierColumns[ci], o);
          if (!typed) return;
          var cell = ws.getCell(ri + 1, ci + 1);
          cell.value = typed.v;
          if (typed.fmt) cell.numFmt = typed.fmt;
          cell.font = { name: "Arial", size: 11 };
          widths[ci] = Math.max(widths[ci] || 0, Math.min(60, String(cellValue).length));
          if (ri === header) {
            cell.font = { name: "Arial", size: 11, bold: true };
            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFC000" } };
            cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
            cell.border = border;
          } else if (hasFlags && sheet.flags[ri] != null) {
            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFDE2E1" } };
          }
        });
        if (hasFlags && sheet.flags[ri] != null) {
          var note = ws.getCell(ri + 1, width + 1);
          note.value = String(sheet.flags[ri]);
          note.font = { name: "Arial", size: 10, color: { argb: "FFB91C1C" } };
        }
      });
      for (var ci = 0; ci < width; ci++) {
        ws.getColumn(ci + 1).width = Math.max(8, Math.min(60, (widths[ci] || 0) + 3));
      }
      if (hasFlags) {
        ws.getColumn(width + 1).width = 70;
        if (header >= 0) {
          var headerNote = ws.getCell(header + 1, width + 1);
          headerNote.value = "ملاحظة التحقق";
          headerNote.font = { name: "Arial", size: 11, bold: true };
          headerNote.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFC000" } };
        }
      }
      if (header >= 0 && (sheet.rows || []).length > header + 1 && width) {
        ws.autoFilter = { from: { row: header + 1, column: 1 }, to: { row: sheet.rows.length, column: width } };
      }
      if (sign) {
        var signature = ws.getCell((sheet.rows || []).length + 2, 1);
        signature.value = sign;
        signature.font = { name: "Arial", size: 9, italic: true, color: { argb: "FF7F7F7F" } };
      }
    });

    var buffer = await wb.xlsx.writeBuffer();
    g.TG.dl(
      new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
      safeFileName(o.fileName || "export.xlsx")
    );
  };

  XL.makeSheet = function (rows, options, header, identifierColumns) {
    var ws = {}, maxCols = 0, widths = [];
    var convert = options.num !== false;
    (rows || []).forEach(function (row, ri) {
      row.forEach(function (value, ci) {
        if (value === "" || value == null) return;
        maxCols = Math.max(maxCols, ci + 1);
        var address = XLSX.utils.encode_cell({ r: ri, c: ci });
        var typed = XL.typed(value, convert && ri !== header && !(identifierColumns && identifierColumns[ci]), options);
        if (!typed) return;
        if (typeof typed.v === "number" && Number.isFinite(typed.v)) {
          ws[address] = { t: "n", v: typed.v };
          if (typed.fmt) ws[address].z = typed.fmt;
        } else {
          ws[address] = { t: "s", v: String(typed.v) };
        }
        widths[ci] = Math.max(widths[ci] || 0, Math.min(60, String(value).length));
      });
    });
    ws["!ref"] = XLSX.utils.encode_range({
      s: { r: 0, c: 0 },
      e: { r: Math.max((rows || []).length - 1, 0), c: Math.max(maxCols - 1, 0) }
    });
    ws["!cols"] = widths.map(function (width) { return { wch: Math.max(8, (width || 0) + 2) }; });
    return ws;
  };

  XL.lite = async function (sheets, options) {
    var o = Object.assign({}, options || {});
    if (!o._prepared) sheets = XL.prepareSheets(sheets, o);
    await g.TG.lib("xlsx");
    var sign = String(o.sign || C["توقيع ملفات Excel"] || "").trim();
    var wb = XLSX.utils.book_new(), used = {};
    sheets.forEach(function (sheet, index) {
      var width = 0;
      (sheet.rows || []).forEach(function (row) { width = Math.max(width, row.length); });
      var rows = (sheet.rows || []).map(function (row, ri) {
        var copy = row.slice();
        if (sheet.flags && sheet.flags[ri] != null) {
          while (copy.length < width) copy.push("");
          copy.push(String(sheet.flags[ri]));
        }
        return copy;
      });
      var ws = XL.makeSheet(rows, o, sheet.header == null ? -1 : sheet.header, XL.identifierColumns(sheet));
      var name = safeSheetName(sheet.name, index, used);
      if (sign) {
        var signatureRow = rows.length + 1;
        var range = XLSX.utils.decode_range(ws["!ref"]);
        ws[XLSX.utils.encode_cell({ r: signatureRow, c: 0 })] = { t: "s", v: sign };
        range.e.r = Math.max(range.e.r, signatureRow);
        ws["!ref"] = XLSX.utils.encode_range(range);
      }
      XLSX.utils.book_append_sheet(wb, ws, name);
    });
    if (sign) wb.Props = { Author: sign, LastAuthor: sign, Company: sign };
    wb.Workbook = { Views: [{ RTL: !!o.rtl }] };
    XLSX.writeFile(wb, safeFileName(o.fileName || "export.xlsx"));
  };

  g.XL = XL;
  if (typeof module !== "undefined" && module.exports) module.exports = XL;
})(typeof window !== "undefined" ? window : globalThis);
