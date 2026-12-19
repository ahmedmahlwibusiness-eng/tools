(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.OTModel = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var DEFAULT_DEPARTMENTS = [
    'الإدارة العامة','الشؤون المالية','القسم الفني','الإنتاج','الشؤون الإدارية',
    'الشؤون التجارية','الصيانة','المخازن','المشاريع','مخزن الساحة'
  ];

  function defaults() {
    return {
      schemaVersion: 2,
      identity: { companyName: '', branchName: '', currency: 'YER', logoDataUrl: '' },
      policy: {
        validFrom: '', validTo: '', hourlyRate: 0, hoursPerDay: 8,
        normalMultiplier: 1.5, fridayMultiplier: 2, holidayMultiplier: 3,
        nightMultiplier: 1.5, exceptionalMultiplier: 2, transportAllowance: 0,
        nightStart: '22:00', nightEnd: '06:00', holidays: []
      },
      departments: DEFAULT_DEPARTMENTS.slice(),
      assignments: [],
      employees: [],
      entries: [],
      audit: []
    };
  }

  function clone(value) { return JSON.parse(JSON.stringify(value)); }
  function number(value, fallback) {
    var n = Number(value);
    return Number.isFinite(n) ? n : (fallback || 0);
  }
  function validDate(value) {
    var text = String(value || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
    var parts = text.split('-').map(Number);
    var date = new Date(parts[0], parts[1] - 1, parts[2]);
    return date.getFullYear() === parts[0] && date.getMonth() === parts[1] - 1 && date.getDate() === parts[2];
  }
  function validTime(value) { return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(String(value || '')); }
  function pad(n) { return String(n).padStart(2, '0'); }
  function dateKey(date) {
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
  }
  function overlapMinutes(a0, a1, b0, b1) {
    return Math.max(0, Math.min(a1.getTime(), b1.getTime()) - Math.max(a0.getTime(), b0.getTime())) / 60000;
  }
  function timeOn(day, value) {
    return new Date(day.getFullYear(), day.getMonth(), day.getDate(),
      Number(value.slice(0, 2)), Number(value.slice(3, 5)), 0, 0);
  }

  function splitShift(date, start, end, breakMinutes, policy, exceptionalRate) {
    policy = policy || defaults().policy;
    if (!validDate(date) || !validTime(start) || !validTime(end)) throw new Error('أدخل تاريخاً ووقتي بداية ونهاية صحيحين.');
    var startAt = timeOn(new Date(date + 'T12:00:00'), start);
    var endAt = timeOn(new Date(date + 'T12:00:00'), end);
    if (endAt.getTime() <= startAt.getTime()) {
      if (end === start) throw new Error('وقت النهاية يجب أن يختلف عن وقت البداية.');
      endAt.setDate(endAt.getDate() + 1);
    }
    var grossMinutes = (endAt.getTime() - startAt.getTime()) / 60000;
    if (grossMinutes <= 0 || grossMinutes > 24 * 60) throw new Error('مدة الوردية يجب ألا تتجاوز 24 ساعة.');
    var pause = Math.max(0, Math.round(number(breakMinutes, 0)));
    if (pause >= grossMinutes) throw new Error('مدة الاستراحة يجب أن تكون أقل من مدة الوردية.');
    // The break is deducted from the end of the shift because its exact clock time is not captured.
    var workEnd = new Date(endAt.getTime() - pause * 60000);
    var holidaySet = new Set((Array.isArray(policy.holidays) ? policy.holidays : []).filter(validDate));
    var nightStart = validTime(policy.nightStart) ? policy.nightStart : '22:00';
    var nightEnd = validTime(policy.nightEnd) ? policy.nightEnd : '06:00';
    var special = exceptionalRate !== null && exceptionalRate !== undefined && exceptionalRate !== '';
    var exceptionalMultiplier = number(exceptionalRate, number(policy.exceptionalMultiplier, 2));
    if (special && exceptionalMultiplier < 0) throw new Error('معامل اليوم الاستثنائي لا يمكن أن يكون سالباً.');
    var segments = [];
    var cursor = new Date(startAt.getTime());
    while (cursor.getTime() < workEnd.getTime()) {
      var dayStart = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate());
      var midnight = new Date(dayStart.getTime());
      midnight.setDate(midnight.getDate() + 1);
      var pieceEnd = new Date(Math.min(workEnd.getTime(), midnight.getTime()));
      var day = dateKey(dayStart);
      var nightFrom = timeOn(dayStart, nightStart);
      var nightTo = timeOn(dayStart, nightEnd);
      if (nightTo.getTime() <= nightFrom.getTime()) nightTo.setDate(nightTo.getDate() + 1);
      var previousDay = new Date(dayStart.getTime());
      previousDay.setDate(previousDay.getDate() - 1);
      var previousNightFrom = timeOn(previousDay, nightStart);
      var previousNightTo = timeOn(previousDay, nightEnd);
      if (previousNightTo.getTime() <= previousNightFrom.getTime()) previousNightTo.setDate(previousNightTo.getDate() + 1);
      var total = (pieceEnd.getTime() - cursor.getTime()) / 60000;
      var night = Math.max(
        overlapMinutes(cursor, pieceEnd, nightFrom, nightTo),
        overlapMinutes(cursor, pieceEnd, previousNightFrom, previousNightTo)
      );
      var type = special ? 'exceptional' : (holidaySet.has(day) ? 'holiday' : (dayStart.getDay() === 5 ? 'friday' : 'normal'));
      var multiplier = special ? exceptionalMultiplier :
        (type === 'holiday' ? number(policy.holidayMultiplier, 3) :
          type === 'friday' ? number(policy.fridayMultiplier, 2) : number(policy.normalMultiplier, 1.5));
      segments.push({
        date: day,
        hours: Math.round((total / 60) * 10000) / 10000,
        nightHours: Math.round((night / 60) * 10000) / 10000,
        dayType: type,
        multiplier: multiplier
      });
      cursor = pieceEnd;
    }
    return segments;
  }

  function totalHours(segments) {
    return (segments || []).reduce(function (sum, segment) { return sum + number(segment.hours, 0); }, 0);
  }
  function totalNightHours(segments) {
    return (segments || []).reduce(function (sum, segment) { return sum + number(segment.nightHours, 0); }, 0);
  }
  function employeeHourlyRate(employee, policy) {
    var daily = number(employee && employee.dailyWage, 0);
    if (daily > 0) return daily / Math.max(1, number(policy && policy.hoursPerDay, 8));
    var personal = number(employee && employee.hourlyRate, 0);
    return personal > 0 ? personal : number(policy && policy.hourlyRate, 0);
  }
  function calculateAmount(entry, employee, policy) {
    policy = policy || defaults().policy;
    var rate = employeeHourlyRate(employee || entry || {}, policy);
    var nightMultiplier = number(policy.nightMultiplier, 1.5);
    var amount = (entry && Array.isArray(entry.segments) ? entry.segments : []).reduce(function (sum, segment) {
      var allHours = number(segment.hours, 0);
      var nightHours = Math.min(allHours, number(segment.nightHours, 0));
      var dayHours = Math.max(0, allHours - nightHours);
      var multiplier = number(segment.multiplier, 1);
      return sum + (dayHours * rate * multiplier) + (nightHours * rate * multiplier * nightMultiplier);
    }, 0);
    return Math.round((amount + number(entry && entry.transportAllowance, number(policy.transportAllowance, 0))) * 100) / 100;
  }

  function inPolicyPeriod(date, policy) {
    if (!validDate(date)) return false;
    if (validDate(policy && policy.validFrom) && date < policy.validFrom) return false;
    if (validDate(policy && policy.validTo) && date > policy.validTo) return false;
    return true;
  }

  function normalizeState(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('ملف الاستعادة لا يحتوي على بيانات صحيحة.');
    var base = defaults();
    var identity = input.identity && typeof input.identity === 'object' ? input.identity : {};
    var policy = input.policy && typeof input.policy === 'object' ? input.policy : {};
    var result = {
      schemaVersion: 2,
      identity: {
        companyName: String(identity.companyName || '').slice(0, 120),
        branchName: String(identity.branchName || '').slice(0, 120),
        currency: String(identity.currency || 'YER').slice(0, 8),
        logoDataUrl: /^data:image\/(?:png|jpeg|webp);base64,/.test(String(identity.logoDataUrl || '')) ? String(identity.logoDataUrl).slice(0, 800000) : ''
      },
      policy: Object.assign({}, base.policy, policy, {
        hourlyRate: Math.max(0, number(policy.hourlyRate, 0)),
        hoursPerDay: Math.max(1, Math.min(24, number(policy.hoursPerDay, 8))),
        transportAllowance: Math.max(0, number(policy.transportAllowance, 0)),
        normalMultiplier: Math.max(0, number(policy.normalMultiplier, 1.5)),
        fridayMultiplier: Math.max(0, number(policy.fridayMultiplier, 2)),
        holidayMultiplier: Math.max(0, number(policy.holidayMultiplier, 3)),
        nightMultiplier: Math.max(0, number(policy.nightMultiplier, 1.5)),
        exceptionalMultiplier: Math.max(0, number(policy.exceptionalMultiplier, 2)),
        holidays: Array.isArray(policy.holidays) ? policy.holidays.filter(validDate).slice(0, 500) : []
      }),
      departments: Array.isArray(input.departments) ? input.departments.map(function (x) { return String(x || '').trim().slice(0, 100); }).filter(Boolean).slice(0, 100) : base.departments,
      assignments: Array.isArray(input.assignments) ? input.assignments.slice(0, 5000) : [],
      employees: Array.isArray(input.employees) ? input.employees.slice(0, 20000) : [],
      entries: Array.isArray(input.entries) ? input.entries.slice(0, 100000) : [],
      audit: Array.isArray(input.audit) ? input.audit.slice(0, 50000) : []
    };
    if (result.assignments.length !== (input.assignments || []).length ||
        result.employees.length !== (input.employees || []).length ||
        result.entries.length !== (input.entries || []).length) {
      throw new Error('تجاوز الملف الحد الأقصى المسموح لعدد السجلات.');
    }
    result.assignments = result.assignments.map(function (x) {
      return Object.assign({}, x, {
        id: String(x.id || ''),
        number: String(x.number || ''),
        title: String(x.title || ''),
        from: String(x.from || ''),
        to: String(x.to || ''),
        departments: Array.isArray(x.departments) ? x.departments.map(String) : []
      });
    });
    result.employees = result.employees.map(function (x) {
      return Object.assign({}, x, {
        id: String(x.id || ''),
        number: String(x.number || ''),
        name: String(x.name || ''),
        department: String(x.department || ''),
        dailyWage: Math.max(0, number(x.dailyWage, 0)),
        hourlyRate: Math.max(0, number(x.hourlyRate, 0))
      });
    });
    result.entries = result.entries.map(function (x) {
      return Object.assign({}, x, {
        id: String(x.id || ''),
        employeeId: String(x.employeeId || ''),
        date: String(x.date || ''),
        hours: Math.max(0, number(x.hours, 0)),
        nightHours: Math.max(0, number(x.nightHours, 0)),
        transportAllowance: Math.max(0, number(x.transportAllowance, 0)),
        segments: Array.isArray(x.segments) ? x.segments.map(function (segment) {
          return Object.assign({}, segment, {
            hours: Math.max(0, number(segment.hours, 0)),
            nightHours: Math.max(0, number(segment.nightHours, 0)),
            multiplier: Math.max(0, number(segment.multiplier, 1))
          });
        }) : []
      });
    });
    return result;
  }

  function validateNewEntry(entry, state) {
    if (!entry || !entry.employeeId || !validDate(entry.date)) throw new Error('بيانات الموظف أو التاريخ غير مكتملة.');
    if (!inPolicyPeriod(entry.date, state.policy)) throw new Error('تاريخ العمل خارج فترة السياسة المحددة.');
    if (!Array.isArray(entry.segments) || !entry.segments.length) throw new Error('لا توجد ساعات عمل صحيحة لهذا السجل.');
    if (entry.segments.some(function (x) { return x.hours < 0 || x.nightHours < 0 || x.nightHours > x.hours; })) {
      throw new Error('توزيع الساعات الليلية غير صحيح.');
    }
    return true;
  }

  return {
    defaults: defaults,
    clone: clone,
    splitShift: splitShift,
    totalHours: totalHours,
    totalNightHours: totalNightHours,
    employeeHourlyRate: employeeHourlyRate,
    calculateAmount: calculateAmount,
    inPolicyPeriod: inPolicyPeriod,
    normalizeState: normalizeState,
    validateNewEntry: validateNewEntry,
    validDate: validDate,
    validTime: validTime
  };
});