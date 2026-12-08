/* Conservative locale-aware conversion for PDF text exported to Excel. */
(function (g) {
  "use strict";

  var XC = {};
  var PX = g.PX || null;
  var BIDI = /[\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF\u200B]/g;

  function digits(value) {
    return String(value == null ? "" : value)
      .replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 1632); })
      .replace(/[۰-۹]/g, function (d) { return String(d.charCodeAt(0) - 1776); })
      .replace(/[−–—]/g, "-")
      .replace(/[٫]/g, ".")
      .replace(/[٬]/g, ",")
      .replace(BIDI, "")
      .replace(/\u00A0/g, " ")
      .trim();
  }

  function excelSerial(y, m, d) {
    var dt = new Date(Date.UTC(y, m - 1, d));
    if (y < 1900 || y > 2200 || dt.getUTCFullYear() !== y ||
        dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
    var serial = Math.round((dt.getTime() - Date.UTC(1899, 11, 31)) / 86400000);
    if (dt.getTime() >= Date.UTC(1900, 2, 1)) serial += 1;
    return serial;
  }

  function dateParts(value, order) {
    var s = digits(value).trim();
    var m;
    if ((m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(s))) {
      var iso = excelSerial(+m[1], +m[2], +m[3]);
      return iso == null ? { invalid: true } : { value: iso };
    }
    if ((m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/.exec(s))) {
      var a = +m[1], b = +m[2], y = +m[3];
      if (m[3].length === 2) return { ambiguous: true, reason: "السنة مكوّنة من رقمين؛ حُفظ التاريخ كنص لتجنب تخمين القرن." };
      var chosen = order;
      if (chosen !== "dmy" && chosen !== "mdy") {
        if (a > 12 && b <= 12) chosen = "dmy";
        else if (b > 12 && a <= 12) chosen = "mdy";
        else if (a === b && a <= 12) chosen = "dmy";
        else if (a <= 12 && b <= 12) return { ambiguous: true };
        else return { invalid: true };
      }
      var day = chosen === "mdy" ? b : a;
      var month = chosen === "mdy" ? a : b;
      var serial = excelSerial(y, month, day);
      return serial == null ? { invalid: true } : { value: serial };
    }
    return null;
  }

  function currencyStrip(s) {
    var token = "(?:USD|SAR|YER|AED|EUR|GBP|US\\s*\\$|S\\.R\\.|ر\\.س\\.?|ر\\.ي\\.?|ريال(?:\\s+سعودي|\\s+يمني)?|دولار(?:\\s+أمريكي)?|درهم|جنيه|€|£|\\$)";
    var before = new RegExp("^\\s*" + token + "\\s*", "i");
    var after = new RegExp("\\s*" + token + "\\s*$", "i");
    return s.replace(before, "").replace(after, "").trim();
  }

  function validGrouping(integer, sep) {
    var parts = integer.split(sep);
    if (parts.length < 2 || !/^\d{1,3}$/.test(parts[0])) return false;
    for (var i = 1; i < parts.length; i++) {
      if (!/^\d{3}$/.test(parts[i])) return false;
    }
    return true;
  }

  function numberParts(value, format) {
    var original = String(value == null ? "" : value);
    var s = digits(original).replace(/[،]/g, ",");
    if (!s) return null;

    var negative = false, percent = false, currency = false;
    if (/^\(.*\)$/.test(s)) { negative = true; s = s.slice(1, -1).trim(); }
    var signBeforeCurrency = /^([-+])\s*(?=[A-Za-z\u0600-\u06FF$€£])/i.exec(s);
    if (signBeforeCurrency) {
      if (signBeforeCurrency[1] === "-") negative = true;
      s = s.slice(signBeforeCurrency[0].length).trim();
    }
    var stripped = currencyStrip(s);
    currency = stripped !== s;
    s = stripped;
    if (/[٪%]$/.test(s)) { percent = true; s = s.slice(0, -1).trim(); }
    if (/^-/.test(s)) { negative = true; s = s.slice(1).trim(); }
    if (/-$/.test(s)) { negative = true; s = s.slice(0, -1).trim(); }
    s = s.replace(/^\+/, "").trim();

    if (!/^[\d.,\s']+$/.test(s)) return null;
    if (/\s/.test(s)) {
      var spaced = s.split(/\s+/);
      if (spaced.length > 1) {
        var lastPart = spaced[spaced.length - 1];
        var middleOk = spaced.slice(1, -1).every(function (p) { return /^\d{3}$/.test(p); });
        var lastOk = /^\d{3}(?:[,.]\d+)?$/.test(lastPart);
        if (!/^\d{1,3}$/.test(spaced[0]) || !middleOk || !lastOk) {
          return { ambiguous: true, reason: "مسافات داخل الرقم لا تطابق تجميع الآلاف المعروف." };
        }
        s = spaced.join("");
      }
    }
    s = s.replace(/'/g, "");
    if (!s || !/\d/.test(s)) return null;

    var commaCount = (s.match(/,/g) || []).length;
    var dotCount = (s.match(/\./g) || []).length;
    var decimalSep = null, groupSep = null, ambiguous = false;

    if (format === "dot") {
      decimalSep = "."; groupSep = ",";
    } else if (format === "comma") {
      decimalSep = ","; groupSep = ".";
    } else if (commaCount && dotCount) {
      decimalSep = s.lastIndexOf(".") > s.lastIndexOf(",") ? "." : ",";
      groupSep = decimalSep === "." ? "," : ".";
    } else {
      var sep = commaCount ? "," : dotCount ? "." : null;
      var count = commaCount || dotCount;
      if (sep && count > 1) {
        if (validGrouping(s, sep)) groupSep = sep;
        else {
          var last = s.split(sep).pop();
          if (/^\d{1,2}$/.test(last)) { decimalSep = sep; groupSep = null; }
          else if (/^\d{3}$/.test(last) && validGrouping(s.slice(0, s.length - 4), sep)) {
            groupSep = sep;
          } else return { ambiguous: true, reason: "نمط الفواصل داخل الرقم غير واضح." };
        }
      } else if (sep) {
        var tail = s.split(sep)[1] || "";
        var head = s.split(sep)[0] || "";
        if (!tail) return { ambiguous: true, reason: "الفاصل الأخير لا يتبعه جزء رقمي." };
        if (/^\d{3}$/.test(tail) && /^\d{1,3}$/.test(head)) {
          return { ambiguous: true, reason: "قد يكون الفاصل فاصلة آلاف أو فاصلة عشرية؛ اختر تنسيق الأرقام." };
        }
        if (/^\d{1,2}$/.test(tail) || /^\d{4,}$/.test(tail)) decimalSep = sep;
        else return { ambiguous: true, reason: "لا يمكن تحديد وظيفة الفاصل بأمان." };
      }
    }

    if (decimalSep && s.indexOf(decimalSep) < 0) decimalSep = null;
    if (decimalSep && (s.split(decimalSep).length !== 2 || !s.split(decimalSep)[1])) {
      return { ambiguous: true, reason: "تركيب الجزء العشري غير صالح أو ملتبس." };
    }
    var integer = decimalSep ? s.slice(0, s.lastIndexOf(decimalSep)) : s;
    var fraction = decimalSep ? s.slice(s.lastIndexOf(decimalSep) + 1) : "";
    if (groupSep) {
      if (integer.indexOf(groupSep) >= 0 && !validGrouping(integer, groupSep)) {
        return { ambiguous: true, reason: "تجميع الآلاف غير منتظم." };
      }
      integer = integer.split(groupSep).join("");
    }
    if (/[,.]/.test(integer) || (fraction && /[,.]/.test(fraction)) ||
        !/^\d+$/.test(integer) || (fraction && !/^\d+$/.test(fraction))) {
      return { ambiguous: true, reason: "صيغة الرقم لا تطابق التنسيق المختار." };
    }
    if (integer.length > 1 && integer.charAt(0) === "0") {
      return { identifier: true, reason: "قيمة تبدأ بصفر؛ حُفظت كنص حتى لا تفقد دلالتها كمعرّف." };
    }
    if (!decimalSep && !groupSep && integer.length >= 12) {
      return { identifier: true, reason: "عدد صحيح طويل قد يكون رقماً تعريفياً؛ حُفظ كنص حتى لا يتغير." };
    }
    var significant = (integer + fraction).replace(/^0+/, "").length;
    if (significant > 15) {
      return { identifier: true, reason: "القيمة تتجاوز دقة Excel الرقمية؛ حُفظت كنص لمنع التقريب." };
    }
    var normalized = integer + (fraction ? "." + fraction : "");
    var number = Number(normalized);
    if (!Number.isFinite(number)) return null;
    if (negative) number = -number;
    if (percent) number /= 100;
    var fmt = null;
    if (percent) fmt = fraction ? "0." + "0".repeat(fraction.length) + "%" : "0%";
    else if (fraction) fmt = (groupSep ? "#,##0." : "0.") + "0".repeat(fraction.length);
    else if (groupSep) fmt = "#,##0";
    return { value: number, format: fmt, currency: currency, percent: percent };
  }

  XC.parseCell = function (value, options) {
    options = options || {};
    var text = String(value == null ? "" : value);
    if (value === "" || value == null) return { type: "blank", value: null };
    if (typeof value === "number" && Number.isFinite(value)) return { type: "number", value: value };
    var s = digits(text);
    var shortNamedYear =
      /^\d{1,2}\s+[A-Za-z\u0600-\u06FF]+[\s,]+\d{2}$/.test(s) ||
      /^[A-Za-z]+\s+\d{1,2},?\s+\d{2}$/.test(s);
    var date = shortNamedYear
      ? { ambiguous: true, reason: "السنة مكوّنة من رقمين؛ حُفظ التاريخ كنص لتجنب تخمين القرن." }
      : dateParts(s, options.dateOrder || "auto");
    if (!date && PX && typeof PX.date === "function") {
      var namedDate = PX.date(s);
      if (namedDate !== null) date = { value: namedDate };
    }
    if (date && date.value != null) return { type: "date", value: date.value, format: "yyyy/mm/dd" };
    if (date && date.ambiguous) {
      return { type: "text", value: text, review: date.reason || "تاريخ ملتبس؛ حُفظ كنص. اختر ترتيب اليوم/الشهر أو الشهر/اليوم عند التأكد." };
    }
    if (date && date.invalid) {
      return { type: "text", value: text, review: "صيغة تاريخ محتملة لكنها غير صالحة تقويمياً؛ راجعها يدوياً." };
    }

    var parsed = numberParts(s, options.numberFormat || "auto");
    if (parsed && parsed.value != null) return { type: "number", value: parsed.value, format: parsed.format };
    if (parsed && (parsed.ambiguous || parsed.identifier)) {
      return { type: "text", value: text, review: parsed.reason };
    }
    if (/^[\d٠-٩۰-۹][\d٠-٩۰-۹,،.٫٬/\-\s()]+$/.test(s)) {
      return { type: "text", value: text, review: "قيمة رقمية محتملة لم تُحوّل بسبب عدم وضوح الصيغة أو عدم صلاحيتها." };
    }
    return { type: "text", value: text };
  };

  XC.dateSerial = excelSerial;
  XC.numberParts = numberParts;
  XC.dateParts = dateParts;
  g.XC = XC;
  if (typeof module !== "undefined" && module.exports) module.exports = XC;
})(typeof window !== "undefined" ? window : globalThis);
