import { randomUUID } from "node:crypto";
import { Temporal } from "@js-temporal/polyfill";
import ExcelJS from "exceljs";
import Decimal from "decimal.js";
import { calculateShift, summarizeSegments, transitionBatch } from "./overtime-domain.mjs";

const ROLES = ["department_head", "admin_affairs", "auditor", "system_admin"];

function httpError(message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function required(value, label, max = 500) {
  const result = String(value ?? "").trim();
  if (!result) throw httpError(label + " مطلوب.");
  if (result.length > max) throw httpError(label + " أطول من الحد المسموح.");
  return result;
}

function validDate(value, label) {
  const text = String(value || "");
  try {
    const date = Temporal.PlainDate.from(text);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || date.toString() !== text) throw new Error();
    return text;
  } catch {
    throw httpError(label + " غير صالح.");
  }
}

async function moduleRole(db, actor) {
  const result = await db.query(
    "SELECT role,department_id FROM overtime.user_roles WHERE user_id=$1 AND is_active=TRUE",
    [actor.userId]
  );
  if (result.rowCount) return { role: result.rows[0].role, departmentId: result.rows[0].department_id };
  if (actor.role === "system_owner") return { role: "system_admin", departmentId: null };
  return null;
}

async function requireModuleActor(db, actor) {
  const assigned = await moduleRole(db, actor);
  if (!assigned || !ROLES.includes(assigned.role)) throw httpError("لم تُمنح لك صلاحية استخدام نظام الأجر الإضافي. راجع مدير النظام.", 403);
  return { ...actor, overtimeRole: assigned.role, overtimeDepartmentId: assigned.departmentId };
}

function canViewDepartment(actor, departmentId) {
  return actor.overtimeRole !== "department_head" || actor.overtimeDepartmentId === departmentId;
}

async function audit(db, actor, item) {
  await db.query(
    "INSERT INTO overtime.approval_logs(batch_id,shift_id,actor_id,actor_role,action,old_value,new_value,reason,request_ip) VALUES($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8,$9)",
    [item.batchId || null, item.shiftId || null, actor.userId, actor.overtimeRole, item.action,
      item.oldValue ? JSON.stringify(item.oldValue) : null,
      item.newValue ? JSON.stringify(item.newValue) : null,
      item.reason || null, item.ip || null]
  );
}

async function getBatch(db, batchId) {
  const result = await db.query(
    "SELECT b.*,b.from_date::text AS from_date,b.to_date::text AS to_date,d.name AS department_name,p.company_name,p.currency_code,p.time_zone " +
    "FROM overtime.batches b JOIN overtime.departments d USING(department_id) " +
    "CROSS JOIN overtime.company_profile p WHERE b.batch_id=$1 AND p.profile_id=1",
    [batchId]
  );
  return result.rows[0] || null;
}

async function getSettings(db, endDate) {
  const result = await db.query(
    "SELECT settings_id,version_no,effective_from::text AS effective_from,regular_multiplier::text,friday_multiplier::text,holiday_multiplier::text " +
    "FROM overtime.settings WHERE effective_from<=$1 ORDER BY effective_from",
    [endDate]
  );
  return result.rows;
}

async function getHolidays(db, startDate, endDate) {
  const result = await db.query(
    "SELECT holiday_id,name,start_date::text AS start_date,end_date::text AS end_date,department_id FROM overtime.holidays " +
    "WHERE is_active=TRUE AND start_date<=$2 AND end_date>=$1",
    [startDate, endDate]
  );
  return result.rows;
}

function buildPayrollFilters(moduleActor, req) {
  const query = new URL(req.url, "http://local").searchParams;
  const fromDate = query.get("fromDate") ? validDate(query.get("fromDate"), "من تاريخ") : null;
  const toDate = query.get("toDate") ? validDate(query.get("toDate"), "إلى تاريخ") : null;
  if (fromDate && toDate && toDate < fromDate) throw httpError("نهاية الفترة تسبق بدايتها.");
  const params = [];
  const where = ["b.status IN ('approved_for_print','paid')"];
  if (moduleActor.overtimeRole === "department_head") {
    params.push(moduleActor.overtimeDepartmentId);
    where.push("b.department_id=$" + params.length);
  } else if (query.get("departmentId")) {
    params.push(query.get("departmentId"));
    where.push("b.department_id=$" + params.length);
  }
  if (fromDate) {
    params.push(fromDate);
    where.push("b.from_date >= $" + params.length);
  }
  if (toDate) {
    params.push(toDate);
    where.push("b.to_date <= $" + params.length);
  }
  if (query.get("employeeId")) {
    params.push(query.get("employeeId"));
    where.push("e.employee_id=$" + params.length);
  }
  return { whereSql: where.join(" AND "), params, fromDate, toDate };
}

async function readPayrollRows(db, filters) {
  const result = await db.query(
    "SELECT e.employee_id,e.employee_no,e.full_name,e.job_title,d.name AS department_name,g.currency_code," +
    "COUNT(DISTINCT b.batch_id)::int AS batch_count," +
    "COALESCE(SUM(g.raw_hours),0)::numeric(12,4)::text AS raw_hours," +
    "COALESCE(SUM(g.equivalent_hours),0)::numeric(12,4)::text AS equivalent_hours," +
    "COALESCE(SUM(g.overtime_amount),0)::numeric(14,2)::text AS total_amount," +
    "COALESCE(SUM(CASE WHEN b.status='paid' THEN g.overtime_amount ELSE 0 END),0)::numeric(14,2)::text AS paid_amount," +
    "COALESCE(SUM(CASE WHEN b.status='approved_for_print' THEN g.overtime_amount ELSE 0 END),0)::numeric(14,2)::text AS due_amount," +
    "string_agg(DISTINCT b.batch_no::text,', ' ORDER BY b.batch_no::text) AS batch_numbers " +
    "FROM overtime.shifts s JOIN overtime.employees e USING(employee_id) " +
    "JOIN overtime.departments d USING(department_id) JOIN overtime.segments g USING(shift_id) " +
    "JOIN overtime.batches b USING(batch_id) WHERE " + filters.whereSql +
    " GROUP BY e.employee_id,e.employee_no,e.full_name,e.job_title,d.name,g.currency_code " +
    "ORDER BY d.name,e.full_name,g.currency_code",
    filters.params
  );
  return result.rows;
}

async function insertSegments(client, shiftId, segments) {
  for (const part of segments) {
    await client.query(
      "INSERT INTO overtime.segments(shift_id,settings_id,work_date,started_at,ended_at,raw_hours,day_type,multiplier_snapshot,equivalent_hours,hourly_rate_snapshot,overtime_amount,currency_code,override_reason,override_by) " +
      "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)",
      [shiftId, part.settingsId, part.workDate, part.startAt, part.endAt, part.rawHours, part.dayType,
        part.multiplierSnapshot, part.equivalentHours, part.hourlyRateSnapshot, part.overtimeAmount,
        part.currencyCode, part.overrideReason, part.overrideBy]
    );
  }
}

export async function handleOvertimeApi({ path, method, req, db, actor, readJson, assertMutation }) {
  if (!path.startsWith("/api/v1/overtime/")) return null;

  const moduleActor = await requireModuleActor(db, actor);
  if (method !== "GET") assertMutation();
  const ip = req.socket.remoteAddress || null;

  if (method === "GET" && path === "/api/v1/overtime/me") {
    return { status: 200, body: {
      user: { userId: actor.userId, displayName: actor.displayName, username: actor.username },
      role: moduleActor.overtimeRole,
      departmentId: moduleActor.overtimeDepartmentId
    } };
  }

  if (method === "GET" && path === "/api/v1/overtime/dashboard") {
    const params = [];
    let where = "TRUE";
    if (moduleActor.overtimeRole === "department_head") {
      params.push(moduleActor.overtimeDepartmentId);
      where = "department_id=$1";
    }
    const result = await db.query(
      "SELECT status,COUNT(*)::int AS count FROM overtime.batches WHERE " + where + " GROUP BY status", params
    );
    const summary = { batches: 0, pending: 0, approved: 0, paid: 0 };
    for (const row of result.rows) {
      summary.batches += row.count;
      if (["pending_admin", "pending_audit"].includes(row.status)) summary.pending += row.count;
      if (["approved_for_print", "paid"].includes(row.status)) summary.approved += row.count;
      if (row.status === "paid") summary.paid += row.count;
    }
    const amount = await db.query(
      "SELECT COALESCE(SUM(g.overtime_amount),0)::numeric(14,2)::text AS amount " +
      "FROM overtime.segments g JOIN overtime.shifts s USING(shift_id) JOIN overtime.batches b USING(batch_id) WHERE " +
      (moduleActor.overtimeRole === "department_head" ? "b.department_id=$1" : "TRUE"),
      params
    );
    return { status: 200, body: { summary, amount: amount.rows[0].amount } };
  }

  if (method === "GET" && path === "/api/v1/overtime/departments") {
    const result = await db.query(
      "SELECT department_id,code,name,is_active FROM overtime.departments " +
      (moduleActor.overtimeRole === "department_head" ? "WHERE department_id=$1 " : "") + "ORDER BY name",
      moduleActor.overtimeRole === "department_head" ? [moduleActor.overtimeDepartmentId] : []
    );
    return { status: 200, body: { departments: result.rows } };
  }

  if (method === "POST" && path === "/api/v1/overtime/departments") {
    if (moduleActor.overtimeRole !== "system_admin") throw httpError("إدارة الأقسام متاحة لمدير النظام فقط.", 403);
    const body = await readJson();
    const code = required(body.code, "رمز القسم", 30).toUpperCase();
    const name = required(body.name, "اسم القسم", 160);
    const result = await db.query(
      "INSERT INTO overtime.departments(code,name) VALUES($1,$2) RETURNING department_id,code,name,is_active",
      [code, name]
    );
    await audit(db, moduleActor, { action: "department_created", newValue: result.rows[0], ip });
    return { status: 201, body: { department: result.rows[0] } };
  }

  if (method === "GET" && path === "/api/v1/overtime/employees") {
    const departmentId = moduleActor.overtimeRole === "department_head" ?
      moduleActor.overtimeDepartmentId : (new URL(req.url, "http://local").searchParams.get("departmentId") || "");
    const params = [];
    let where = "e.is_active=TRUE";
    if (departmentId) { params.push(departmentId); where += " AND e.department_id=$1"; }
    const result = await db.query(
      "SELECT e.employee_id,e.employee_no,e.full_name,e.job_title,e.department_id,e.cost_center," +
      "e.hourly_rate::text,e.currency_code,d.name AS department_name " +
      "FROM overtime.employees e JOIN overtime.departments d USING(department_id) WHERE " + where + " ORDER BY e.full_name",
      params
    );
    return { status: 200, body: { employees: result.rows } };
  }

  if (method === "POST" && path === "/api/v1/overtime/employees") {
    if (moduleActor.overtimeRole !== "system_admin") throw httpError("إدارة الموظفين متاحة لمدير النظام فقط.", 403);
    const body = await readJson();
    const rate = Number(body.hourlyRate);
    if (!Number.isFinite(rate) || rate < 0) throw httpError("أجر الساعة غير صالح.");
    const departmentId = required(body.departmentId, "القسم", 80);
    const result = await db.query(
      "INSERT INTO overtime.employees(employee_no,full_name,job_title,department_id,cost_center,hourly_rate,currency_code) " +
      "VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING employee_id,employee_no,full_name,job_title,department_id,cost_center,hourly_rate::text,currency_code,is_active",
      [required(body.employeeNo, "الرقم الوظيفي", 40), required(body.fullName, "اسم الموظف", 160),
        String(body.jobTitle || "").trim().slice(0, 120), departmentId, String(body.costCenter || "").trim(),
        rate, String(body.currencyCode || "YER").toUpperCase()]
    );
    await audit(db, moduleActor, { action: "employee_created", newValue: result.rows[0], ip });
    return { status: 201, body: { employee: result.rows[0] } };
  }

  // Read-only dry-run preview: compute day type, multipliers, hours, amounts, and row-level conflicts before submitting.
  if (method === "POST" && path === "/api/v1/overtime/preview") {
    if (moduleActor.overtimeRole !== "department_head") {
      throw httpError("معاينة الحساب متاحة لرئيس القسم فقط.", 403);
    }
    const body = await readJson();
    const fromDate = body.fromDate ? validDate(body.fromDate, "من تاريخ") : null;
    const toDate = body.toDate ? validDate(body.toDate, "إلى تاريخ") : null;
    if (fromDate && toDate && toDate < fromDate) {
      throw httpError("نهاية الفترة تسبق بدايتها.");
    }
    if (!Array.isArray(body.rows) || body.rows.length < 1 || body.rows.length > 400) {
      throw httpError("أضف سجلاً واحداً على الأقل، وبحد أقصى 400 سجل.");
    }

    const profileResult = await db.query(
      "SELECT company_name,currency_code,time_zone FROM overtime.company_profile WHERE profile_id=1"
    );
    if (!profileResult.rowCount) throw httpError("بيانات الشركة غير مهيأة.");
    const profile = profileResult.rows[0];
    const settingsCutoff = toDate || fromDate || new Date().toISOString().slice(0, 10);
    const settingsRows = await getSettings(db, settingsCutoff);
    if (!settingsRows.length) throw httpError("لا توجد سياسة أجر إضافي سارية خلال الفترة المحددة.");

    const previewRows = [];
    const seenKeys = new Set();
    let totalRaw = new Decimal(0);
    let totalEq = new Decimal(0);
    let totalAmt = new Decimal(0);
    let validRows = 0;
    let errorRows = 0;

    for (let index = 0; index < body.rows.length; index += 1) {
      const row = body.rows[index] || {};
      const item = {
        index,
        employeeId: String(row.employeeId || ""),
        employeeName: "",
        startLocal: String(row.startLocal || ""),
        endLocal: String(row.endLocal || ""),
        dayType: "",
        multiplier: "",
        rawHours: "0.00",
        equivalentHours: "0.00",
        estimatedAmount: "0.00",
        currencyCode: profile.currency_code || "YER",
        warnings: [],
        ok: false
      };
      try {
        if (!item.employeeId) throw new Error("اختر الموظف في هذا السطر.");
        if (!item.startLocal || !item.endLocal) throw new Error("أدخل وقت البداية والنهاية.");

        const empRes = await db.query(
          "SELECT employee_id,employee_no,full_name,department_id,hourly_rate,currency_code " +
          "FROM overtime.employees WHERE employee_id=$1 AND department_id=$2 AND is_active=TRUE",
          [item.employeeId, moduleActor.overtimeDepartmentId]
        );
        const employee = empRes.rows[0];
        if (!employee) throw new Error("الموظف غير نشط أو لا يتبع قسمك.");
        item.employeeName = (employee.employee_no ? employee.employee_no + " · " : "") + employee.full_name;
        item.currencyCode = employee.currency_code || profile.currency_code || "YER";

        const startDate = validDate(item.startLocal.slice(0, 10), "تاريخ بداية العمل");
        const endDateTime = Temporal.PlainDateTime.from(item.endLocal);
        const endTime = endDateTime.toPlainTime();
        const workEndDate = endTime.equals(Temporal.PlainTime.from("00:00"))
          ? endDateTime.toPlainDate().subtract({ days: 1 }).toString()
          : endDateTime.toPlainDate().toString();

        if (fromDate && startDate < fromDate) item.warnings.push("تاريخ البداية قبل بداية الفترة المحددة.");
        if (toDate && workEndDate > toDate) item.warnings.push("تاريخ النهاية بعد نهاية الفترة المحددة.");
        if (workEndDate < startDate) throw new Error("وقت النهاية يسبق وقت البداية.");

        const dupKey = item.employeeId + "|" + startDate;
        if (seenKeys.has(dupKey)) {
          item.warnings.push("تعارض: نفس الموظف مكرر في اليوم المحلي " + startDate + ".");
        } else {
          seenKeys.add(dupKey);
        }

        const holidays = await getHolidays(db, startDate, workEndDate);
        const segments = calculateShift({
          startLocal: item.startLocal,
          endLocal: item.endLocal,
          timeZone: profile.time_zone,
          holidays,
          settingsRows,
          hourlyRate: employee.hourly_rate,
          currencyCode: item.currencyCode,
          departmentId: employee.department_id
        });
        const summary = summarizeSegments(segments);
        const dayTypes = [...new Set(segments.map(s => s.dayType))];
        const mults = [...new Set(segments.map(s => String(s.multiplier)))];
        item.dayType = dayTypes.join(" / ");
        item.multiplier = mults.join(" / ");
        item.rawHours = summary.rawHours.toFixed(2);
        item.equivalentHours = summary.equivalentHours.toFixed(2);
        item.estimatedAmount = summary.amount.toFixed(2);

        const overlapRes = await db.query(
          "SELECT b.batch_no FROM overtime.segments g " +
          "JOIN overtime.shifts s ON s.shift_id=g.shift_id " +
          "JOIN overtime.batches b ON b.batch_id=s.batch_id " +
          "WHERE s.employee_id=$1 AND g.work_date BETWEEN $2 AND $3 " +
          "AND b.status IN ('pending_admin','pending_audit','approved_for_print','paid') LIMIT 1",
          [item.employeeId, startDate, workEndDate]
        );
        if (overlapRes.rowCount) {
          item.warnings.push("تداخل محجوز مع العملية رقم #" + overlapRes.rows[0].batch_no + ".");
        }

        item.ok = item.warnings.length === 0;
        totalRaw = totalRaw.add(summary.rawHours);
        totalEq = totalEq.add(summary.equivalentHours);
        totalAmt = totalAmt.add(summary.amount);
        if (item.ok) validRows += 1;
        else errorRows += 1;
      } catch (err) {
        item.warnings.push(err && err.message ? err.message : "بيانات السطر غير صالحة.");
        item.ok = false;
        errorRows += 1;
      }
      previewRows.push(item);
    }

    return {
      ok: true,
      readOnly: true,
      hasErrors: errorRows > 0,
      rows: previewRows,
      totals: {
        rows: previewRows.length,
        validRows,
        errorRows,
        rawHours: totalRaw.toFixed(2),
        equivalentHours: totalEq.toFixed(2),
        amount: totalAmt.toFixed(2),
        currencyCode: profile.currency_code || "YER"
      }
    };
  }

  // One-step registration: create the department batch, add all shifts, and submit atomically.
  if (method === "POST" && path === "/api/v1/overtime/quick-entry") {
    if (moduleActor.overtimeRole !== "department_head") {
      throw httpError("التسجيل السريع متاح لرئيس القسم فقط.", 403);
    }

    const body = await readJson();
    const periodType = String(body.periodType || "custom");
    if (!["daily", "weekly", "monthly", "custom"].includes(periodType)) {
      throw httpError("نوع الفترة غير صالح.");
    }
    const fromDate = validDate(body.fromDate, "من تاريخ");
    const toDate = validDate(body.toDate, "إلى تاريخ");
    if (toDate < fromDate) throw httpError("نهاية الفترة تسبق بدايتها.");
    if (periodType === "daily" && fromDate !== toDate) {
      throw httpError("الفترة اليومية يجب أن تكون ليوم واحد.");
    }
    if (periodType === "weekly" && (Date.parse(toDate) - Date.parse(fromDate)) / 86400000 > 6) {
      throw httpError("الفترة الأسبوعية لا تتجاوز سبعة أيام.");
    }
    if (periodType === "monthly" && fromDate.slice(0, 7) !== toDate.slice(0, 7)) {
      throw httpError("الفترة الشهرية يجب أن تقع داخل شهر واحد.");
    }
    if (!Array.isArray(body.rows) || body.rows.length < 1 || body.rows.length > 400) {
      throw httpError("أضف سجلاً واحداً على الأقل، وبحد أقصى 400 سجل في العملية الواحدة.");
    }

    const client = await db.connect();
    try {
      await client.query("BEGIN");
      const profileResult = await client.query(
        "SELECT company_name,currency_code,time_zone FROM overtime.company_profile WHERE profile_id=1"
      );
      if (!profileResult.rowCount) throw httpError("بيانات الشركة غير مهيأة.");
      const profile = profileResult.rows[0];
      const settingsRows = await getSettings(client, toDate);
      if (!settingsRows.length) throw httpError("لا توجد سياسة أجر إضافي سارية خلال الفترة المحددة.");

      const batchResult = await client.query(
        "INSERT INTO overtime.batches(department_id,period_type,from_date,to_date,purpose,created_by) " +
        "VALUES($1,$2,$3,$4,$5,$6) RETURNING batch_id,batch_no,period_type,from_date,to_date,status",
        [moduleActor.overtimeDepartmentId, periodType, fromDate, toDate,
          String(body.purpose || "").trim().slice(0, 1000), actor.userId]
      );
      const batch = batchResult.rows[0];
      await audit(client, moduleActor, {
        batchId: batch.batch_id, action: "quick_batch_created",
        newValue: { batchNo: batch.batch_no, fromDate, toDate, rowCount: body.rows.length }, ip
      });

      const totals = { rows: 0, rawHours: new Decimal(0), equivalentHours: new Decimal(0), amount: new Decimal(0) };
      for (let index = 0; index < body.rows.length; index += 1) {
        const row = body.rows[index] || {};
        const employeeId = required(row.employeeId, "الموظف في السطر " + (index + 1), 80);
        const employeeResult = await client.query(
          "SELECT employee_id,employee_no,full_name,department_id,hourly_rate,currency_code " +
          "FROM overtime.employees WHERE employee_id=$1 AND department_id=$2 AND is_active=TRUE",
          [employeeId, moduleActor.overtimeDepartmentId]
        );
        const employee = employeeResult.rows[0];
        if (!employee) throw httpError("الموظف في السطر " + (index + 1) + " غير نشط أو لا يتبع قسمك.");

        const startLocal = required(row.startLocal, "بداية العمل في السطر " + (index + 1), 40);
        const endLocal = required(row.endLocal, "نهاية العمل في السطر " + (index + 1), 40);
        const startDate = validDate(startLocal.slice(0, 10), "تاريخ بداية العمل");
        const endDateTime = Temporal.PlainDateTime.from(endLocal);
        const endTime = endDateTime.toPlainTime();
        const workEndDate = endTime.equals(Temporal.PlainTime.from("00:00"))
          ? endDateTime.toPlainDate().subtract({ days: 1 }).toString()
          : endDateTime.toPlainDate().toString();

        if (startDate < fromDate || workEndDate > toDate || workEndDate < startDate) {
          throw httpError("تاريخ العمل في السطر " + (index + 1) + " خارج فترة التسجيل.");
        }

        const purpose = required(row.purpose || body.purpose, "غرض العمل في السطر " + (index + 1), 1000);
        const holidays = await getHolidays(client, startDate, workEndDate);
        const segments = calculateShift({
          startLocal, endLocal, timeZone: profile.time_zone, holidays,
          settingsRows, hourlyRate: employee.hourly_rate,
          currencyCode: employee.currency_code, departmentId: moduleActor.overtimeDepartmentId, purpose
        });

        const shiftResult = await client.query(
          "INSERT INTO overtime.shifts(batch_id,employee_id,work_date_range,started_at,ended_at,time_zone_snapshot,purpose,notes,hourly_rate_snapshot,currency_code) " +
          "VALUES($1,$2,daterange($3::date,($4::date + 1),'[)'),$5,$6,$7,$8,$9,$10,$11) RETURNING shift_id",
          [batch.batch_id, employee.employee_id, startDate, workEndDate,
            segments[0].startAt, segments[segments.length - 1].endAt,
            profile.time_zone, purpose, String(row.notes || "").trim().slice(0, 1000),
            employee.hourly_rate, employee.currency_code]
        );
        const shiftId = shiftResult.rows[0].shift_id;
        await insertSegments(client, shiftId, segments);
        const shiftTotals = summarizeSegments(segments);
        totals.rows += 1;
        totals.rawHours = totals.rawHours.plus(shiftTotals.rawHours);
        totals.equivalentHours = totals.equivalentHours.plus(shiftTotals.equivalentHours);
        totals.amount = totals.amount.plus(shiftTotals.amount);

        await audit(client, moduleActor, {
          batchId: batch.batch_id, shiftId, action: "shift_created",
          newValue: {
            employeeId: employee.employee_id, employeeNo: employee.employee_no,
            start: segments[0].startAt, end: segments[segments.length - 1].endAt,
            purpose, totals: shiftTotals
          }, ip
        });
      }

      // The transition reserves employee dates and is protected by PostgreSQL exclusion constraints.
      await client.query(
        "UPDATE overtime.batches SET status='pending_admin',submitted_at=now(),updated_at=now() WHERE batch_id=$1",
        [batch.batch_id]
      );
      await audit(client, moduleActor, {
        batchId: batch.batch_id, action: "submitted",
        oldValue: { status: "draft" },
        newValue: { status: "pending_admin", rowCount: totals.rows }, ip
      });
      await client.query("COMMIT");

      return {
        status: 201,
        body: {
          batch: { ...batch, status: "pending_admin" },
          totals: {
            rows: totals.rows,
            rawHours: totals.rawHours.toFixed(4),
            equivalentHours: totals.equivalentHours.toFixed(4),
            amount: totals.amount.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2)
          }
        }
      };
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      if (error.code === "23P01") {
        throw httpError("تعذر ترحيل التسجيل: يوجد تداخل في أيام العمل لموظف ضمن هذه العملية أو مع عملية معتمدة سابقة. راجع تواريخ الموظف وسجلاته.", 409);
      }
      throw error;
    } finally {
      client.release();
    }
  }

  if (method === "GET" && path === "/api/v1/overtime/batches") {
    const params = [];
    let where = "TRUE";
    if (moduleActor.overtimeRole === "department_head") {
      params.push(moduleActor.overtimeDepartmentId);
      where = "b.department_id=$1";
    }
    const result = await db.query(
      "SELECT b.batch_id,b.batch_no,b.department_id,b.period_type,b.from_date::text AS from_date,b.to_date::text AS to_date,b.status,b.created_at,d.name AS department_name," +
      "(SELECT COUNT(*) FROM overtime.shifts s WHERE s.batch_id=b.batch_id)::int AS shift_count," +
      "(SELECT COALESCE(SUM(g.overtime_amount),0)::numeric(14,2)::text FROM overtime.segments g " +
      "JOIN overtime.shifts s USING(shift_id) WHERE s.batch_id=b.batch_id) AS total_amount " +
      "FROM overtime.batches b JOIN overtime.departments d USING(department_id) WHERE " + where +
      " ORDER BY b.created_at DESC LIMIT 300",
      params
    );
    return { status: 200, body: { batches: result.rows } };
  }

  if (method === "POST" && path === "/api/v1/overtime/batches") {
    if (moduleActor.overtimeRole !== "department_head") throw httpError("إنشاء الدفعات متاح لرئيس القسم فقط.", 403);
    const body = await readJson();
    const periodType = String(body.periodType || "");
    if (!["daily", "weekly", "monthly", "custom"].includes(periodType)) throw httpError("نوع الفترة غير صالح.");
    const fromDate = validDate(body.fromDate, "من تاريخ");
    const toDate = validDate(body.toDate, "إلى تاريخ");
    if (toDate < fromDate) throw httpError("نهاية الفترة تسبق بدايتها.");
    if (periodType === "daily" && fromDate !== toDate) throw httpError("الفترة اليومية يجب أن تكون ليوم واحد.");
    if (periodType === "weekly" && (Date.parse(toDate) - Date.parse(fromDate)) / 86400000 > 6) throw httpError("الفترة الأسبوعية لا تتجاوز سبعة أيام.");
    if (periodType === "monthly" && fromDate.slice(0, 7) !== toDate.slice(0, 7)) throw httpError("الفترة الشهرية يجب أن تقع داخل شهر واحد.");
    const result = await db.query(
      "INSERT INTO overtime.batches(department_id,period_type,from_date,to_date,purpose,created_by) " +
      "VALUES($1,$2,$3,$4,$5,$6) RETURNING batch_id,batch_no,period_type,from_date,to_date,status",
      [moduleActor.overtimeDepartmentId, periodType, fromDate, toDate, String(body.purpose || "").trim(), actor.userId]
    );
    return { status: 201, body: { batch: result.rows[0] } };
  }


  const detailMatch = new RegExp("^/api/v1/overtime/batches/([0-9a-f-]{36})$","i").exec(path);
  if (method === "GET" && detailMatch) {
    const batch = await getBatch(db, detailMatch[1]);
    if (!batch) throw httpError("الدفعة غير موجودة.",404);
    if (!canViewDepartment(moduleActor,batch.department_id)) throw httpError("لا تملك صلاحية عرض هذه الدفعة.",403);
    const shifts = await db.query(
      "SELECT s.shift_id,s.employee_id,e.employee_no,e.full_name,e.job_title,s.started_at,s.ended_at,s.purpose,s.notes," +
      "s.override_reason,COALESCE(SUM(g.raw_hours),0)::numeric(10,4)::text AS raw_hours," +
      "COALESCE(SUM(g.equivalent_hours),0)::numeric(10,4)::text AS equivalent_hours," +
      "COALESCE(SUM(g.overtime_amount),0)::numeric(14,2)::text AS amount " +
      "FROM overtime.shifts s JOIN overtime.employees e USING(employee_id) LEFT JOIN overtime.segments g USING(shift_id) " +
      "WHERE s.batch_id=$1 GROUP BY s.shift_id,e.employee_no,e.full_name,e.job_title ORDER BY s.started_at",
      [batch.batch_id]
    );
    return { status:200, body:{ batch, shifts:shifts.rows } };
  }

  const shiftMatch = path.match(/^\/api\/v1\/overtime\/batches\/([0-9a-f-]{36})\/shifts$/i);
  if (method === "POST" && shiftMatch) {
    if (moduleActor.overtimeRole !== "department_head") throw httpError("تسجيل الوردية متاح لرئيس القسم فقط.", 403);
    const batchId = shiftMatch[1];
    const body = await readJson();
    try {
      const result = await db.connect();
      try {
        await result.query("BEGIN");
        const batchResult = await result.query("SELECT * FROM overtime.batches WHERE batch_id=$1 FOR UPDATE", [batchId]);
        const batch = batchResult.rows[0];
        if (!batch) throw httpError("الدفعة غير موجودة.", 404);
        if (batch.department_id !== moduleActor.overtimeDepartmentId) throw httpError("لا يمكنك إدخال موظفي قسم آخر.", 403);
        if (!["draft", "returned_for_edit"].includes(batch.status)) throw httpError("الدفعة مقفلة عن التعديل في مرحلتها الحالية.", 409);
        const employeeResult = await result.query(
          "SELECT * FROM overtime.employees WHERE employee_id=$1 AND department_id=$2 AND is_active=TRUE",
          [required(body.employeeId, "الموظف", 80), batch.department_id]
        );
        const employee = employeeResult.rows[0];
        if (!employee) throw httpError("الموظف غير نشط أو لا يتبع القسم المحدد.", 400);
        const profile = await result.query("SELECT company_name,currency_code,time_zone FROM overtime.company_profile WHERE profile_id=1");
        const settingsResult = await getSettings(result, batch.to_date);
        const startLocal = required(body.startLocal, "بداية الوردية", 40);
        const endLocal = required(body.endLocal, "نهاية الوردية", 40);
        const fromDate = validDate(startLocal.slice(0, 10), "تاريخ بداية الوردية");
        const endDateTime = Temporal.PlainDateTime.from(endLocal);
        const endDate = endDateTime.toPlainDate();
        const endTime = endDateTime.toPlainTime();
        const toDate = endTime.equals(Temporal.PlainTime.from("00:00"))
          ? endDate.subtract({days:1}).toString() : endDate.toString();
        if (fromDate < String(batch.from_date).slice(0, 10) || toDate > String(batch.to_date).slice(0, 10)) {
          throw httpError("تاريخ الوردية يجب أن يقع داخل فترة الدفعة.");
        }
        const holidays = await getHolidays(result, fromDate, toDate);
        const purpose = required(body.purpose, "غرض العمل الإضافي", 1000);
        const segments = calculateShift({
          startLocal, endLocal,
          timeZone: profile.rows[0].time_zone, holidays, settingsRows: settingsResult,
          hourlyRate: employee.hourly_rate, currencyCode: employee.currency_code,
          departmentId: batch.department_id, purpose
        });
        const shiftResult = await result.query(
          "INSERT INTO overtime.shifts(batch_id,employee_id,work_date_range,started_at,ended_at,time_zone_snapshot,purpose,notes,hourly_rate_snapshot,currency_code) " +
          "VALUES($1,$2,daterange($3::date,($4::date + 1),'[)'),$5,$6,$7,$8,$9,$10,$11) RETURNING shift_id",
          [batchId, employee.employee_id, fromDate, toDate, segments[0].startAt, segments[segments.length-1].endAt,
            profile.rows[0].time_zone, purpose, String(body.notes || "").trim(),
            employee.hourly_rate, employee.currency_code]
        );
        const shiftId = shiftResult.rows[0].shift_id;
        for (const part of segments) {
          await result.query(
            "INSERT INTO overtime.segments(shift_id,settings_id,work_date,started_at,ended_at,raw_hours,day_type,multiplier_snapshot,equivalent_hours,hourly_rate_snapshot,overtime_amount,currency_code) " +
            "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)",
            [shiftId, part.settingsId, part.workDate, part.startAt, part.endAt, part.rawHours,
              part.dayType, part.multiplierSnapshot, part.equivalentHours, part.hourlyRateSnapshot,
              part.overtimeAmount, part.currencyCode]
          );
        }
        await audit(result, moduleActor, {
          batchId, shiftId, action: "shift_created",
          newValue: { employeeId: employee.employee_id, start: segments[0].startAt, end: segments[segments.length-1].endAt, purpose, segments }, ip
        });
        await result.query("COMMIT");
        return { status: 201, body: { shift: { shiftId, segments, totals: summarizeSegments(segments) } } };
      } catch (error) {
        await result.query("ROLLBACK").catch(() => {});
        throw error;
      } finally { result.release(); }
    } catch (error) {
      if (error.code === "23P01") {
        const conflict = await db.query(
          "SELECT e.full_name,b.batch_no,s.started_at,s.ended_at FROM overtime.shifts s " +
          "JOIN overtime.employees e USING(employee_id) JOIN overtime.batches b USING(batch_id) " +
          "WHERE s.employee_id=$1 AND s.is_reserved=TRUE AND s.work_date_range && daterange($2::date,($3::date + 1),'[)') LIMIT 1",
          [body.employeeId, String(body.startLocal || "").slice(0,10), String(body.endLocal || "").slice(0,10)]
        ).catch(() => ({ rows: [] }));
        return { status: 409, body: { error: {
          message: "قد تم صرف أو تسجيل أيام الإضافي لهذا الموظف في هذه الفترة مسبقاً",
          conflict: conflict.rows[0] || null
        } } };
      }
      throw error;
    }
  }


  const overrideMatch = new RegExp("^/api/v1/overtime/shifts/([0-9a-f-]{36})/override$","i").exec(path);
  if (method === "POST" && overrideMatch) {
    if (moduleActor.overtimeRole !== "admin_affairs") throw httpError("تجاوز المعامل متاح للشؤون الإدارية فقط.",403);
    const body = await readJson();
    const multiplier = Number(body.multiplier);
    if (!Number.isFinite(multiplier) || multiplier < 1 || multiplier > 5) throw httpError("المعامل يجب أن يكون بين 1.0 و5.0.");
    const reason = required(body.reason,"سبب تجاوز المعامل",500);
    const client = await db.connect();
    try {
      await client.query("BEGIN");
      const selected = await client.query(
        "SELECT s.*,b.status,b.batch_id,b.department_id FROM overtime.shifts s JOIN overtime.batches b USING(batch_id) WHERE s.shift_id=$1 FOR UPDATE",
        [overrideMatch[1]]
      );
      const shift = selected.rows[0];
      if (!shift) throw httpError("الوردية غير موجودة.",404);
      if (shift.status !== "pending_admin") throw httpError("يمكن تجاوز المعامل أثناء المراجعة الإدارية فقط.",409);
      const profile = await client.query("SELECT time_zone FROM overtime.company_profile WHERE profile_id=1");
      const zone = shift.time_zone_snapshot || profile.rows[0].time_zone;
      const startDate = Temporal.Instant.from(new Date(shift.started_at).toISOString()).toZonedDateTimeISO(zone).toPlainDate().toString();
      const endDate = Temporal.Instant.from(new Date(shift.ended_at).toISOString()).toZonedDateTimeISO(zone).toPlainDate().toString();
      const settingsRows = await getSettings(client,endDate);
      const holidays = await getHolidays(client,startDate,endDate);
      const segments = calculateShift({
        startAt: shift.started_at, endAt: shift.ended_at, timeZone: zone,
        holidays, settingsRows, hourlyRate:shift.hourly_rate_snapshot, currencyCode:shift.currency_code,
        departmentId:shift.department_id, purpose:shift.purpose,
        multiplierOverride:multiplier, overrideReason:reason, overrideBy:actor.userId
      });
      const old = await client.query("SELECT * FROM overtime.segments WHERE shift_id=$1 ORDER BY work_date",[shift.shift_id]);
      await client.query(
        "UPDATE overtime.shifts SET multiplier_override=$1,override_reason=$2,override_by=$3,updated_at=now() WHERE shift_id=$4",
        [multiplier,reason,actor.userId,shift.shift_id]
      );
      await client.query("DELETE FROM overtime.segments WHERE shift_id=$1",[shift.shift_id]);
      await insertSegments(client,shift.shift_id,segments);
      await audit(client,moduleActor,{
        batchId:shift.batch_id,shiftId:shift.shift_id,action:"multiplier_override",
        oldValue:old.rows,newValue:segments,reason,ip
      });
      await client.query("COMMIT");
      return {status:200,body:{shift:{shiftId:shift.shift_id,segments,totals:summarizeSegments(segments)}}};
    } catch(error) { await client.query("ROLLBACK").catch(()=>{}); throw error; }
    finally { client.release(); }
  }

  const batchAction = path.match(/^\/api\/v1\/overtime\/batches\/([0-9a-f-]{36})\/(submit|review|payment)$/i);
  if (batchAction && method === "POST") {
    const batchId = batchAction[1];
    const operation = batchAction[2];
    const body = operation === "submit" ? {} : await readJson();
    const client = await db.connect();
    try {
      await client.query("BEGIN");
      const selected = await client.query("SELECT * FROM overtime.batches WHERE batch_id=$1 FOR UPDATE", [batchId]);
      const batch = selected.rows[0];
      if (!batch) throw httpError("الدفعة غير موجودة.", 404);
      if (!canViewDepartment(moduleActor, batch.department_id)) throw httpError("لا تملك صلاحية هذه الدفعة.", 403);

      if (operation === "payment") {
        if (moduleActor.overtimeRole !== "auditor" || batch.status !== "approved_for_print") {
          throw httpError("لا يمكن تسجيل الصرف قبل الاعتماد النهائي ومن خلال مراجع الحسابات فقط.", 403);
        }
        const reference = required(body.reference, "رقم سند الصرف", 120);
        const totals = await client.query(
          "SELECT COALESCE(SUM(g.overtime_amount),0)::numeric(14,2)::text AS amount,MIN(g.currency_code) AS currency,COUNT(DISTINCT g.currency_code)::int AS currencies " +
          "FROM overtime.segments g JOIN overtime.shifts s USING(shift_id) WHERE s.batch_id=$1",
          [batchId]
        );
        if (totals.rows[0].currencies > 1) throw httpError("تحتوي الدفعة على أكثر من عملة؛ يجب فصل الصرف حسب العملة.");
        const payment = await client.query(
          "INSERT INTO overtime.payment_records(batch_id,payment_reference,amount,currency_code,paid_by) VALUES($1,$2,$3,$4,$5) " +
          "RETURNING payment_id,payment_reference,amount::text,currency_code,paid_at",
          [batchId, reference, totals.rows[0].amount, totals.rows[0].currency || "YER", actor.userId]
        );
        const transition = transitionBatch(batch.status, "pay", moduleActor.overtimeRole);
        await client.query("UPDATE overtime.batches SET status=$1,paid_at=now(),updated_at=now() WHERE batch_id=$2", [transition.status,batchId]);
        await audit(client, moduleActor, { batchId, action: "payment_recorded", oldValue: {status:batch.status}, newValue: payment.rows[0], reason: reference, ip });
        await client.query("COMMIT");
        return { status: 201, body: { payment: payment.rows[0] } };
      }

      const action = operation === "submit" ? "submit" : String(body.action || "");
      const transition = transitionBatch(batch.status, action, moduleActor.overtimeRole, body.reason);
      if (transition.status === "pending_admin") {
        const hasShifts = await client.query("SELECT 1 FROM overtime.shifts WHERE batch_id=$1 LIMIT 1", [batchId]);
        if (!hasShifts.rowCount) throw httpError("لا يمكن ترحيل دفعة بلا حركات إضافي.");
      }
      const update = await client.query(
        "UPDATE overtime.batches SET status=$1,submitted_at=CASE WHEN $1='pending_admin' THEN now() ELSE submitted_at END," +
        "admin_approved_at=CASE WHEN $1='pending_audit' THEN now() ELSE admin_approved_at END," +
        "audit_approved_at=CASE WHEN $1='approved_for_print' THEN now() ELSE audit_approved_at END," +
        "returned_at=CASE WHEN $1='returned_for_edit' THEN now() ELSE returned_at END," +
        "rejected_at=CASE WHEN $1='rejected' THEN now() ELSE rejected_at END,updated_at=now() " +
        "WHERE batch_id=$2 RETURNING batch_id,batch_no,status",
        [transition.status,batchId]
      );
      await audit(client, moduleActor, {
        batchId, action: transition.event, oldValue: {status:batch.status}, newValue: update.rows[0],
        reason: body.reason || null, ip
      });
      await client.query("COMMIT");
      return { status: 200, body: { batch: update.rows[0] } };
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally { client.release(); }
  }


  const excelMatch = new RegExp("^/api/v1/overtime/batches/([0-9a-f-]{36})/report\\.xlsx$","i").exec(path);
  if (method === "GET" && excelMatch) {
    const batch = await getBatch(db,excelMatch[1]);
    if (!batch) throw httpError("الدفعة غير موجودة.",404);
    if (!canViewDepartment(moduleActor,batch.department_id)) throw httpError("لا تملك صلاحية عرض هذه الدفعة.",403);
    const grouped = await db.query(
      "SELECT e.employee_id,e.employee_no,e.full_name,e.job_title,g.work_date::text AS work_date," +
      "SUM(g.raw_hours)::numeric(10,4)::text AS raw_hours," +
      "SUM(g.equivalent_hours)::numeric(10,4)::text AS equivalent_hours," +
      "SUM(g.overtime_amount)::numeric(14,2)::text AS overtime_amount," +
      "string_agg(DISTINCT s.purpose,'؛ ' ORDER BY s.purpose) AS purposes " +
      "FROM overtime.shifts s JOIN overtime.employees e USING(employee_id) JOIN overtime.segments g USING(shift_id) " +
      "WHERE s.batch_id=$1 GROUP BY e.employee_id,e.employee_no,e.full_name,e.job_title,g.work_date ORDER BY e.full_name,g.work_date",
      [batch.batch_id]
    );
    const detail = await db.query(
      "SELECT e.employee_no,e.full_name,e.job_title,g.work_date::text AS work_date,g.day_type,g.raw_hours::text," +
      "g.multiplier_snapshot::text,g.equivalent_hours::text,g.hourly_rate_snapshot::text,g.overtime_amount::text," +
      "g.currency_code,s.purpose,s.notes,g.override_reason " +
      "FROM overtime.shifts s JOIN overtime.employees e USING(employee_id) JOIN overtime.segments g USING(shift_id) " +
      "WHERE s.batch_id=$1 ORDER BY e.full_name,g.work_date,g.started_at",
      [batch.batch_id]
    );
    const firstDay = Temporal.PlainDate.from(String(batch.from_date).slice(0,10));
    const lastDay = Temporal.PlainDate.from(String(batch.to_date).slice(0,10));
    const days = [];
    for (let day = firstDay; Temporal.PlainDate.compare(day,lastDay) <= 0; day = day.add({days:1})) days.push(day.toString());
    const employees = new Map();
    for (const row of grouped.rows) {
      if (!employees.has(row.employee_id)) employees.set(row.employee_id,{
        employeeNo:row.employee_no,fullName:row.full_name,jobTitle:row.job_title,cells:{},
        raw:new Decimal(0),equivalent:new Decimal(0),amount:new Decimal(0),purposes:new Set()
      });
      const person=employees.get(row.employee_id);
      const date=String(row.work_date).slice(0,10);
      person.cells[date]=row.raw_hours;
      person.raw=person.raw.plus(row.raw_hours);
      person.equivalent=person.equivalent.plus(row.equivalent_hours);
      person.amount=person.amount.plus(row.overtime_amount);
      person.purposes.add(row.purposes);
    }
    const workbook=new ExcelJS.Workbook();
    workbook.creator="مركز الأدوات - نظام الأجر الإضافي";
    workbook.created=new Date();
    const matrix=workbook.addWorksheet("كشف الملخص",{views:[{rightToLeft:true, state:"frozen", ySplit:1}]});
    matrix.columns=[
      {header:"اسم الموظف",key:"name",width:25},
      {header:"الرقم الوظيفي",key:"number",width:16},
      {header:"المسمى الوظيفي",key:"job",width:20},
      ...days.map(date=>({header:date,key:date,width:12})),
      {header:"الساعات الفعلية",key:"raw",width:15},
      {header:"الساعات المعادلة",key:"equivalent",width:16},
      {header:"المبلغ المستحق",key:"amount",width:16},
      {header:"الغرض من الإضافي",key:"purpose",width:40}
    ];
    for(const person of employees.values()){
      const row={name:person.fullName,number:person.employeeNo,job:person.jobTitle,
        raw:Number(person.raw.toFixed(4)),equivalent:Number(person.equivalent.toFixed(4)),
        amount:Number(person.amount.toFixed(2)),purpose:[...person.purposes].join("؛ ")};
      for(const date of days) row[date]=Number(person.cells[date]||0);
      matrix.addRow(row);
    }
    matrix.getRow(1).font={bold:true,color:{argb:"FFFFFFFF"}};
    matrix.getRow(1).fill={type:"pattern",pattern:"solid",fgColor:{argb:"FF17445A"}};
    const details=workbook.addWorksheet("تفاصيل الحركات",{views:[{rightToLeft:true,state:"frozen",ySplit:1}]});
    details.columns=[
      {header:"الرقم الوظيفي",key:"employeeNo",width:16},
      {header:"اسم الموظف",key:"fullName",width:25},
      {header:"المسمى",key:"jobTitle",width:18},
      {header:"تاريخ العمل",key:"workDate",width:14},
      {header:"نوع اليوم",key:"dayType",width:14},
      {header:"الساعات الفعلية",key:"rawHours",width:15},
      {header:"المعامل",key:"multiplier",width:12},
      {header:"الساعات المعادلة",key:"equivalent",width:16},
      {header:"أجر الساعة",key:"hourlyRate",width:14},
      {header:"المبلغ",key:"amount",width:14},
      {header:"العملة",key:"currency",width:10},
      {header:"الغرض",key:"purpose",width:40},
      {header:"ملاحظات",key:"notes",width:30},
      {header:"سبب تجاوز المعامل",key:"override",width:30}
    ];
    for(const row of detail.rows){
      details.addRow({
        employeeNo:row.employee_no,fullName:row.full_name,jobTitle:row.job_title,
        workDate:String(row.work_date).slice(0,10),dayType:row.day_type,
        rawHours:Number(row.raw_hours),multiplier:Number(row.multiplier_snapshot),
        equivalent:Number(row.equivalent_hours),hourlyRate:Number(row.hourly_rate_snapshot),
        amount:Number(row.overtime_amount),currency:row.currency_code,purpose:row.purpose,
        notes:row.notes||"",override:row.override_reason||""
      });
    }
    details.getRow(1).font={bold:true,color:{argb:"FFFFFFFF"}};
    details.getRow(1).fill={type:"pattern",pattern:"solid",fgColor:{argb:"FF17445A"}};
    const buffer=Buffer.from(await workbook.xlsx.writeBuffer());
    return {status:200,binary:buffer,fileName:"overtime-report-"+String(batch.batch_no)+".xlsx",
      contentType:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"};
  }

  const reportMatch = path.match(/^\/api\/v1\/overtime\/batches\/([0-9a-f-]{36})\/report$/i);
  if (method === "GET" && reportMatch) {
    const batch = await getBatch(db, reportMatch[1]);
    if (!batch) throw httpError("الدفعة غير موجودة.", 404);
    if (!canViewDepartment(moduleActor, batch.department_id)) throw httpError("لا تملك صلاحية عرض هذه الدفعة.", 403);
    const result = await db.query(
      "SELECT e.employee_id,e.employee_no,e.full_name,e.job_title,g.work_date::text AS work_date,g.day_type," +
      "SUM(g.raw_hours)::numeric(10,4)::text AS raw_hours,SUM(g.equivalent_hours)::numeric(10,4)::text AS equivalent_hours," +
      "SUM(g.overtime_amount)::numeric(14,2)::text AS overtime_amount," +
      "string_agg(DISTINCT s.purpose,'؛ ' ORDER BY s.purpose) AS purposes," +
      "string_agg(DISTINCT g.multiplier_snapshot::text,', ' ORDER BY g.multiplier_snapshot::text) AS multipliers " +
      "FROM overtime.shifts s JOIN overtime.employees e USING(employee_id) JOIN overtime.segments g USING(shift_id) " +
      "WHERE s.batch_id=$1 GROUP BY e.employee_id,e.employee_no,e.full_name,e.job_title,g.work_date,g.day_type " +
      "ORDER BY e.full_name,g.work_date",
      [batch.batch_id]
    );
    const firstDay = Temporal.PlainDate.from(String(batch.from_date).slice(0,10));
    const lastDay = Temporal.PlainDate.from(String(batch.to_date).slice(0,10));
    const days = [];
    for (let day = firstDay; Temporal.PlainDate.compare(day,lastDay) <= 0; day = day.add({days:1})) days.push(day.toString());
    const map = new Map();
    for (const row of result.rows) {
      if (!map.has(row.employee_id)) map.set(row.employee_id, {
        employeeId: row.employee_id, employeeNo: row.employee_no, fullName: row.full_name,
        jobTitle: row.job_title, cells: {}, rawHours: new Decimal(0), equivalentHours: new Decimal(0), amount: new Decimal(0), purposes: new Set()
      });
      const entry = map.get(row.employee_id);
      const date = String(row.work_date).slice(0,10);
      entry.cells[date] = {
        rawHours: row.raw_hours, equivalentHours: row.equivalent_hours,
        amount: row.overtime_amount, dayType: row.day_type, multipliers: row.multipliers
      };
      entry.rawHours = entry.rawHours.plus(row.raw_hours);
      entry.equivalentHours = entry.equivalentHours.plus(row.equivalent_hours);
      entry.amount = entry.amount.plus(row.overtime_amount);
      entry.purposes.add(row.purposes);
    }
    return { status: 200, body: {
      batch: {
        batchId: batch.batch_id, batchNo: batch.batch_no, companyName: batch.company_name,
        departmentName: batch.department_name, fromDate: String(batch.from_date).slice(0,10),
        toDate: String(batch.to_date).slice(0,10), status: batch.status, timeZone: batch.time_zone
      },
      days,
      employees: [...map.values()].map(item => ({
        ...item, purposes: [...item.purposes],
        rawHours: item.rawHours.toFixed(4), equivalentHours: item.equivalentHours.toFixed(4), amount: item.amount.toDecimalPlaces(2,Decimal.ROUND_HALF_UP).toFixed(2)
      }))
    } };
  }

  if (method === "GET" && (path === "/api/v1/overtime/payroll" || path === "/api/v1/overtime/payroll.xlsx")) {
    const filters = buildPayrollFilters(moduleActor, req);
    const rows = await readPayrollRows(db, filters);
    if (path.endsWith(".xlsx")) {
      const workbook = new ExcelJS.Workbook();
      workbook.creator = "مركز الأدوات - نظام الأجر الإضافي";
      workbook.created = new Date();
      const sheet = workbook.addWorksheet("كشف مستحقات الموظفين", {
        views: [{ rightToLeft: true, state: "frozen", ySplit: 1 }]
      });
      sheet.columns = [
        { header: "القسم", key: "department", width: 22 },
        { header: "الرقم الوظيفي", key: "employeeNo", width: 16 },
        { header: "اسم الموظف", key: "employeeName", width: 26 },
        { header: "المسمى الوظيفي", key: "jobTitle", width: 22 },
        { header: "عدد المسيرات", key: "batchCount", width: 14 },
        { header: "الساعات الفعلية", key: "rawHours", width: 16 },
        { header: "الساعات المعادلة", key: "equivalentHours", width: 18 },
        { header: "إجمالي المستحق", key: "totalAmount", width: 18 },
        { header: "المصروف", key: "paidAmount", width: 16 },
        { header: "المتبقي", key: "dueAmount", width: 16 },
        { header: "العملة", key: "currency", width: 10 },
        { header: "أرقام المسيرات", key: "batchNumbers", width: 32 }
      ];
      for (const row of rows) {
        sheet.addRow({
          department: row.department_name, employeeNo: row.employee_no,
          employeeName: row.full_name, jobTitle: row.job_title,
          batchCount: row.batch_count, rawHours: Number(row.raw_hours),
          equivalentHours: Number(row.equivalent_hours), totalAmount: Number(row.total_amount),
          paidAmount: Number(row.paid_amount), dueAmount: Number(row.due_amount),
          currency: row.currency_code, batchNumbers: row.batch_numbers
        });
      }
      sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
      sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF17445A" } };
      const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
      return {
        status: 200, binary: buffer, fileName: "overtime-employee-payroll.xlsx",
        contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      };
    }
    return {
      status: 200,
      body: { filters: { fromDate: filters.fromDate, toDate: filters.toDate }, rows }
    };
  }

  if (method === "GET" && path === "/api/v1/overtime/settings") {
    if (moduleActor.overtimeRole !== "system_admin") throw httpError("عرض الإعدادات متاح لمدير النظام فقط.", 403);
    const profile = await db.query("SELECT * FROM overtime.company_profile WHERE profile_id=1");
    const settings = await db.query(
      "SELECT settings_id,version_no,effective_from::text AS effective_from,regular_multiplier::text,friday_multiplier::text,holiday_multiplier::text,is_active,reason " +
      "FROM overtime.settings ORDER BY effective_from DESC"
    );
    return { status: 200, body: { profile: profile.rows[0], settings: settings.rows } };
  }


  if (method === "POST" && path === "/api/v1/overtime/profile") {
    if (moduleActor.overtimeRole !== "system_admin") throw httpError("تعديل هوية الشركة متاح لمدير النظام فقط.",403);
    const body = await readJson();
    const companyName = required(body.companyName,"اسم الشركة",160);
    const currency = required(body.currencyCode || "YER","العملة",3).toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency)) throw httpError("رمز العملة يجب أن يتكون من ثلاثة أحرف لاتينية.");
    const timeZone = required(body.timeZone || "Asia/Aden","المنطقة الزمنية",80);
    try { new Intl.DateTimeFormat("en-US",{timeZone}); }
    catch { throw httpError("المنطقة الزمنية غير معروفة."); }
    const updated = await db.query(
      "UPDATE overtime.company_profile SET company_name=$1,currency_code=$2,time_zone=$3,updated_at=now(),updated_by=$4 " +
      "WHERE profile_id=1 RETURNING company_name,currency_code,time_zone",
      [companyName,currency,timeZone,actor.userId]
    );
    await audit(db,moduleActor,{action:"company_profile_updated",newValue:updated.rows[0],ip});
    return {status:200,body:{profile:updated.rows[0]}};
  }

  if (method === "POST" && path === "/api/v1/overtime/settings") {
    if (moduleActor.overtimeRole !== "system_admin") throw httpError("تعديل الإعدادات متاح لمدير النظام فقط.", 403);
    const body = await readJson();
    const date = validDate(body.effectiveFrom, "تاريخ السريان");
    const factors = ["regularMultiplier","fridayMultiplier","holidayMultiplier"].map(key => Number(body[key]));
    if (factors.some(value => !Number.isFinite(value) || value < 1 || value > 5)) {
      throw httpError("يجب أن تكون المعاملات أرقاماً من 1.0 إلى 5.0.");
    }
    const reason = required(body.reason, "سبب التعديل", 500);
    const client = await db.connect();
    try {
      await client.query("BEGIN");
      const latest = await client.query("SELECT MAX(effective_from) AS latest FROM overtime.settings");
      if (latest.rows[0].latest && date <= String(latest.rows[0].latest).slice(0,10)) {
        throw httpError("تاريخ السريان يجب أن يكون بعد آخر إصدار للسياسة. لا تعدّل الإصدارات السابقة.");
      }
      const version = await client.query("SELECT COALESCE(MAX(version_no),0)+1 AS next FROM overtime.settings");
      const inserted = await client.query(
        "INSERT INTO overtime.settings(version_no,effective_from,regular_multiplier,friday_multiplier,holiday_multiplier,reason,created_by) " +
        "VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *",
        [version.rows[0].next,date,...factors,reason,actor.userId]
      );
      await audit(client,moduleActor,{action:"policy_version_created",newValue:inserted.rows[0],reason,ip});
      await client.query("COMMIT");
      return { status: 201, body: { settings: inserted.rows[0] } };
    } catch(error) { await client.query("ROLLBACK").catch(()=>{}); throw error; }
    finally { client.release(); }
  }

  if (method === "GET" && path === "/api/v1/overtime/holidays") {
    const rows = await db.query(
      "SELECT holiday_id,name,start_date::text AS start_date,end_date::text AS end_date,department_id,is_active,notes FROM overtime.holidays ORDER BY start_date DESC"
    );
    return { status: 200, body: { holidays: rows.rows } };
  }

  if (method === "POST" && path === "/api/v1/overtime/holidays") {
    if (moduleActor.overtimeRole !== "system_admin") throw httpError("إدارة العطل متاحة لمدير النظام فقط.", 403);
    const body = await readJson();
    const start = validDate(body.startDate, "بداية العطلة");
    const end = validDate(body.endDate, "نهاية العطلة");
    if (end < start) throw httpError("نهاية العطلة تسبق بدايتها.");
    const row = await db.query(
      "INSERT INTO overtime.holidays(name,start_date,end_date,department_id,notes,created_by) " +
      "VALUES($1,$2,$3,$4,$5,$6) RETURNING holiday_id,name,start_date,end_date,department_id,is_active",
      [required(body.name,"اسم العطلة",160),start,end,body.departmentId || null,
        String(body.notes || "").trim(),actor.userId]
    );
    await audit(db,moduleActor,{action:"holiday_created",newValue:row.rows[0],ip});
    return { status: 201, body: { holiday: row.rows[0] } };
  }

  if (method === "GET" && path === "/api/v1/overtime/users") {
    if (moduleActor.overtimeRole !== "system_admin") throw httpError("إدارة الصلاحيات متاحة لمدير النظام فقط.", 403);
    const rows = await db.query(
      "SELECT u.user_id,u.username,u.display_name,COALESCE(r.role,CASE WHEN u.role='system_owner' THEN 'system_admin' END) AS role," +
      "r.department_id,COALESCE(r.is_active,u.status='active') AS is_active " +
      "FROM public.tc_users u LEFT JOIN overtime.user_roles r USING(user_id) ORDER BY u.display_name"
    );
    return { status: 200, body: { users: rows.rows } };
  }

  if (method === "POST" && path === "/api/v1/overtime/users") {
    if (moduleActor.overtimeRole !== "system_admin") throw httpError("تعيين الصلاحيات متاح لمدير النظام فقط.", 403);
    const body = await readJson();
    const role = String(body.role || "");
    if (!ROLES.includes(role)) throw httpError("الدور المحدد غير صالح.");
    const userId = required(body.userId,"حساب مركز الأدوات",80);
    const departmentId = body.departmentId || null;
    if (role === "department_head" && !departmentId) throw httpError("يجب تحديد قسم لرئيس القسم.");
    if (role !== "department_head" && departmentId) throw httpError("لا يخصص قسم لهذا الدور.");
    const row = await db.query(
      "INSERT INTO overtime.user_roles(user_id,role,department_id,assigned_by,is_active) VALUES($1,$2,$3,$4,TRUE) " +
      "ON CONFLICT(user_id) DO UPDATE SET role=EXCLUDED.role,department_id=EXCLUDED.department_id,is_active=TRUE,assigned_by=EXCLUDED.assigned_by,assigned_at=now() " +
      "RETURNING user_id,role,department_id,is_active",
      [userId,role,departmentId,actor.userId]
    );
    await audit(db,moduleActor,{action:"user_role_assigned",newValue:row.rows[0],ip});
    return { status: 200, body: { assignment: row.rows[0] } };
  }

  if (method === "GET" && path === "/api/v1/overtime/audit") {
    if (!["auditor","system_admin"].includes(moduleActor.overtimeRole)) throw httpError("سجل التدقيق متاح لمراجع الحسابات ومدير النظام فقط.",403);
    const rows = await db.query(
      "SELECT l.*,u.display_name AS actor_name FROM overtime.approval_logs l " +
      "LEFT JOIN public.tc_users u ON u.user_id=l.actor_id ORDER BY l.created_at DESC LIMIT 500"
    );
    return { status: 200, body: { logs: rows.rows } };
  }

  return { status: 404, body: { error: "NOT_FOUND", message: "المسار غير موجود." } };
}