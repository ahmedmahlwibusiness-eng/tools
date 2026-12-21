import { Temporal } from "@js-temporal/polyfill";
import Decimal from "decimal.js";

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

function asDecimal(value, label) {
  const number = new Decimal(String(value));
  if (!number.isFinite()) throw new Error(label + " غير صالح.");
  return number;
}

function dayClassification(date, holidays, departmentId) {
  const holiday = holidays.find((item) =>
    (!item.department_id || item.department_id === departmentId) &&
    date >= String(item.start_date).slice(0, 10) &&
    date <= String(item.end_date).slice(0, 10)
  );
  if (holiday) return { type: "holiday", holidayName: holiday.name || "" };
  if (Temporal.PlainDate.from(date).dayOfWeek === 5) return { type: "friday", holidayName: "" };
  return { type: "regular", holidayName: "" };
}

function settingsFor(settingsRows, date) {
  let current = null;
  for (const item of settingsRows) {
    if (String(item.effective_from).slice(0, 10) <= date) current = item;
  }
  return current;
}

function localDateTimeToInstant(value, timeZone) {
  try {
    return Temporal.PlainDateTime.from(String(value)).toZonedDateTime(timeZone, {
      disambiguation: "reject"
    }).toInstant();
  } catch {
    throw new Error("تاريخ أو وقت الإدخال غير صالح أو غير موجود في المنطقة الزمنية للشركة.");
  }
}

export function calculateShift(input) {
  const purpose = String(input.purpose || "").trim();
  if (!purpose) throw new Error("الغرض من العمل الإضافي إلزامي.");
  const timeZone = String(input.timeZone || "");
  if (!timeZone) throw new Error("المنطقة الزمنية للشركة مطلوبة.");

  const start = input.startAt ? Temporal.Instant.from(input.startAt instanceof Date ? input.startAt.toISOString() : String(input.startAt)) :
    localDateTimeToInstant(input.startLocal, timeZone);
  const end = input.endAt ? Temporal.Instant.from(input.endAt instanceof Date ? input.endAt.toISOString() : String(input.endAt)) :
    localDateTimeToInstant(input.endLocal, timeZone);
  if (Temporal.Instant.compare(end, start) <= 0) throw new Error("وقت نهاية الوردية يجب أن يكون بعد وقت بدايتها.");

  const hourlyRate = asDecimal(input.hourlyRate, "أجر الساعة");
  if (hourlyRate.lessThan(0)) throw new Error("أجر الساعة لا يمكن أن يكون سالباً.");

  const override = input.multiplierOverride === null || input.multiplierOverride === undefined ||
    input.multiplierOverride === "" ? null : asDecimal(input.multiplierOverride, "معامل التجاوز");
  if (override && (override.lessThan(1) || override.greaterThan(5))) {
    throw new Error("معامل التجاوز يجب أن يكون بين 1.0 و5.0.");
  }
  if (override && !String(input.overrideReason || "").trim()) throw new Error("سبب تجاوز المعامل إلزامي.");
  if (override && !input.overrideBy) throw new Error("مستخدم اعتماد الاستثناء غير محدد.");

  const segments = [];
  let cursor = start;
  while (Temporal.Instant.compare(cursor, end) < 0) {
    const localDate = cursor.toZonedDateTimeISO(timeZone).toPlainDate();
    const workDate = localDate.toString();
    const midnight = localDate.add({ days: 1 }).toZonedDateTime(timeZone).toInstant();
    const pieceEnd = Temporal.Instant.compare(midnight, end) < 0 ? midnight : end;
    if (Temporal.Instant.compare(pieceEnd, cursor) <= 0) throw new Error("تعذر تقسيم الوردية عند حدود اليوم.");

    const classification = dayClassification(workDate, input.holidays || [], input.departmentId);
    const policy = settingsFor(input.settingsRows || [], workDate);
    if (!policy) throw new Error("لا توجد سياسة أجر سارية في تاريخ " + workDate + ".");

    const multiplierKey = classification.type === "holiday" ? "holiday_multiplier" :
      classification.type === "friday" ? "friday_multiplier" : "regular_multiplier";
    const standardMultiplier = asDecimal(policy[multiplierKey], "معامل الأجر");
    const multiplier = override || standardMultiplier;
    const elapsedNanoseconds = pieceEnd.epochNanoseconds - cursor.epochNanoseconds;
    const rawHours = new Decimal(elapsedNanoseconds.toString()).div("3600000000000");
    const equivalentHours = rawHours.mul(multiplier);
    const amount = equivalentHours.mul(hourlyRate).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

    segments.push({
      workDate,
      startAt: cursor.toString(),
      endAt: pieceEnd.toString(),
      rawHours: rawHours.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4),
      dayType: classification.type,
      holidayName: classification.holidayName,
      multiplierSnapshot: multiplier.toFixed(2),
      equivalentHours: equivalentHours.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4),
      hourlyRateSnapshot: hourlyRate.toFixed(4),
      overtimeAmount: amount.toFixed(2),
      currencyCode: input.currencyCode || "YER",
      settingsId: policy.settings_id,
      overrideReason: override ? String(input.overrideReason).trim() : null,
      overrideBy: override ? input.overrideBy : null
    });
    cursor = pieceEnd;
  }
  return segments;
}

export function canAccessDepartment(role, assignedDepartmentId, targetDepartmentId) {
  return role !== "department_head" || String(assignedDepartmentId || "") === String(targetDepartmentId || "");
}

export function summarizeSegments(segments) {
  const totals = segments.reduce((sum, segment) => ({
    raw: sum.raw.plus(segment.rawHours),
    equivalent: sum.equivalent.plus(segment.equivalentHours),
    amount: sum.amount.plus(segment.overtimeAmount)
  }), { raw: new Decimal(0), equivalent: new Decimal(0), amount: new Decimal(0) });
  return {
    rawHours: totals.raw.toFixed(4),
    equivalentHours: totals.equivalent.toFixed(4),
    amount: totals.amount.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2)
  };
}

export function transitionBatch(status, action, role, reason = "") {
  const note = String(reason || "").trim();
  if (action === "submit" && role === "department_head" &&
      (status === "draft" || status === "returned_for_edit")) {
    return { status: "pending_admin", event: "submitted" };
  }
  if (action === "approve" && role === "admin_affairs" && status === "pending_admin") {
    return { status: "pending_audit", event: "admin_approved" };
  }
  if (action === "approve" && role === "auditor" && status === "pending_audit") {
    return { status: "approved_for_print", event: "audit_approved" };
  }
  if (action === "return" && ["admin_affairs", "auditor"].includes(role) &&
      ((role === "admin_affairs" && status === "pending_admin") ||
       (role === "auditor" && status === "pending_audit"))) {
    if (!note) throw new Error("سبب الإرجاع إلزامي.");
    return { status: "returned_for_edit", event: "returned" };
  }
  if (action === "reject" && ["admin_affairs", "auditor"].includes(role) &&
      ((role === "admin_affairs" && status === "pending_admin") ||
       (role === "auditor" && status === "pending_audit"))) {
    if (!note) throw new Error("سبب الرفض إلزامي.");
    return { status: "rejected", event: "rejected" };
  }
  if (action === "pay" && role === "auditor" && status === "approved_for_print") {
    return { status: "paid", event: "paid" };
  }
  throw new Error("الإجراء غير مسموح في هذه المرحلة أو أن صلاحية المستخدم لا تسمح به.");
}

export { localDateTimeToInstant, settingsFor };