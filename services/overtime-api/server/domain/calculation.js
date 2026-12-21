import { Temporal } from "@js-temporal/polyfill";
import Decimal from "decimal.js";
Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });
const HOUR_NS = 3600000000000n;

function asDecimal(value, label) {
  try {
    const result = new Decimal(String(value));
    if (!result.isFinite()) throw new Error();
    return result;
  } catch {
    throw new Error(label + " غير صالح.");
  }
}

function classifyDay(workDate, holidays, departmentId) {
  const matches = holidays.filter(item => {
    const scopeMatches = !item.department_id || item.department_id === departmentId;
    return scopeMatches && workDate >= String(item.start_date).slice(0,10) &&
      workDate <= String(item.end_date).slice(0,10);
  }).sort((a,b) =>
    Number(Boolean(b.department_id))-Number(Boolean(a.department_id)) ||
    String(b.start_date).localeCompare(String(a.start_date))
  );
  if (matches.length) return { dayType:"holiday", holidayName:matches[0].name || "" };
  if (Temporal.PlainDate.from(workDate).dayOfWeek === 5) return { dayType:"friday", holidayName:"" };
  return { dayType:"regular", holidayName:"" };
}

function multiplierFor(policy, dayType) {
  const field = dayType === "holiday" ? "holiday_multiplier" :
    dayType === "friday" ? "friday_multiplier" : "regular_multiplier";
  return asDecimal(policy[field], field);
}

export function localDateTimeToInstant(value, timeZone) {
  try {
    return Temporal.PlainDateTime.from(String(value))
      .toZonedDateTime(timeZone, { disambiguation:"reject" })
      .toInstant().toString();
  } catch {
    throw new Error("تاريخ أو وقت الإدخال غير صالح في المنطقة الزمنية للشركة.");
  }
}

export function calculateOvertimeSegments(input) {
  const {
    startAt,endAt,timeZone,holidays=[],settingsForDate,hourlyRate,currencyCode="YER",
    departmentId=null,purpose,multiplierOverride=null,overrideReason=null,overrideBy=null
  } = input || {};

  if (!String(purpose || "").trim()) throw new Error("الغرض من العمل الإضافي إلزامي.");
  if (!timeZone) throw new Error("المنطقة الزمنية للشركة مطلوبة.");

  let start,end;
  try {
    start=Temporal.Instant.from(startAt);
    end=Temporal.Instant.from(endAt);
    new Intl.DateTimeFormat("en-US",{timeZone}).format(new Date(start.epochMilliseconds));
  } catch {
    throw new Error("تاريخ أو وقت الوردية أو المنطقة الزمنية غير صالح.");
  }
  if (Temporal.Instant.compare(end,start)<=0) throw new Error("وقت نهاية الوردية يجب أن يكون بعد وقت بدايتها.");
  const totalMinutes=Number(end.epochNanoseconds-start.epochNanoseconds)/60000000000;
  if (!Number.isFinite(totalMinutes)||totalMinutes>1440) throw new Error("مدة الوردية الواحدة لا يجوز أن تتجاوز 24 ساعة.");

  const rate=asDecimal(hourlyRate,"أجر الساعة");
  if (rate.isNegative()) throw new Error("أجر الساعة لا يمكن أن يكون سالباً.");

  let override=null;
  if (multiplierOverride!==null&&multiplierOverride!==undefined) {
    override=asDecimal(multiplierOverride,"معامل الاستثناء");
    if (override.lessThan(1)||override.greaterThan(5)) throw new Error("معامل الاستثناء يجب أن يكون بين 1.0 و5.0.");
    if (!String(overrideReason||"").trim()) throw new Error("سبب تجاوز المعامل إلزامي.");
    if (!overrideBy) throw new Error("مستخدم اعتماد الاستثناء غير محدد.");
  }

  const segments=[];
  let cursor=start;
  while (Temporal.Instant.compare(cursor,end)<0) {
    const localDate=cursor.toZonedDateTimeISO(timeZone).toPlainDate();
    const workDate=localDate.toString();
    const nextMidnight=localDate.add({days:1}).toZonedDateTime(timeZone).toInstant();
    const segmentEnd=Temporal.Instant.compare(nextMidnight,end)<0?nextMidnight:end;
    if (Temporal.Instant.compare(segmentEnd,cursor)<=0) throw new Error("تعذّر تقسيم الوردية عند حدود اليوم المحلي.");

    const classification=classifyDay(workDate,holidays,departmentId);
    const policy=typeof settingsForDate==="function"?settingsForDate(workDate):null;
    if (!policy) throw new Error("لا توجد سياسة أجر إضافي سارية في "+workDate+".");
    const multiplier=override||multiplierFor(policy,classification.dayType);
    const rawHours=new Decimal((segmentEnd.epochNanoseconds-cursor.epochNanoseconds).toString()).div(HOUR_NS.toString());
    const equivalentHours=rawHours.mul(multiplier);
    const amount=equivalentHours.mul(rate).toDecimalPlaces(2,Decimal.ROUND_HALF_UP);

    segments.push({
      workDate,startAt:cursor.toString(),endAt:segmentEnd.toString(),
      rawHours:rawHours.toDecimalPlaces(4).toFixed(4),dayType:classification.dayType,
      holidayName:classification.holidayName,multiplierSnapshot:multiplier.toFixed(2),
      equivalentHours:equivalentHours.toDecimalPlaces(4).toFixed(4),
      hourlyRateSnapshot:rate.toFixed(4),overtimeAmount:amount.toFixed(2),currencyCode,
      settingsVersionId:policy.settings_id,
      overrideReason:override?String(overrideReason).trim():null,
      overrideBy:override?overrideBy:null
    });
    cursor=segmentEnd;
  }
  return segments;
}

export function summarizeSegments(segments) {
  const totals=(segments||[]).reduce((sum,item)=>({
    raw:sum.raw.plus(item.rawHours),
    equivalent:sum.equivalent.plus(item.equivalentHours),
    amount:sum.amount.plus(item.overtimeAmount)
  }),{raw:new Decimal(0),equivalent:new Decimal(0),amount:new Decimal(0)});
  return {
    rawHours:totals.raw.toDecimalPlaces(4).toFixed(4),
    equivalentHours:totals.equivalent.toDecimalPlaces(4).toFixed(4),
    amount:totals.amount.toDecimalPlaces(2,Decimal.ROUND_HALF_UP).toFixed(2)
  };
}