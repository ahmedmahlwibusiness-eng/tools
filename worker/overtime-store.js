const VALID_ROLES = new Set(["department_head", "admin_affairs", "auditor", "system_admin"]);
const RESERVED_STATUSES = new Set(["pending_admin", "pending_audit", "approved_for_print", "paid"]);
const EDITABLE_STATUSES = new Set(["draft", "returned_for_edit"]);

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}
function round4(n) {
  return Math.round((Number(n) || 0) * 10000) / 10000;
}
function num(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}
function validDate(value) {
  const text = String(value || "").trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const d = new Date(text + "T00:00:00.000Z");
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === text;
}
function validTime(value) {
  return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(String(value || "").trim());
}
function pad(n) {
  return String(n).padStart(2, "0");
}
function makeId(prefix) {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return prefix + "_" + crypto.randomUUID();
  }
  return prefix + "_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 10);
}
function httpError(message, status = 400, extra = {}) {
  return Object.assign(new Error(message), { status }, extra);
}

function parseLocalDateTime(value) {
  const text = String(value || "").trim();
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!match) throw httpError("صيغة تاريخ ووقت الوردية غير صالحة (YYYY-MM-DDTHH:MM).", 400);
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6] || 0);
  const utcMs = Date.UTC(year, month - 1, day, hour, minute, second);
  const check = new Date(utcMs);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day ||
    check.getUTCHours() !== hour ||
    check.getUTCMinutes() !== minute
  ) {
    throw httpError("تاريخ أو وقت الوردية غير صالح.", 400);
  }
  return utcMs;
}

function dateKeyFromUtcMs(ms) {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}
function dayOfWeekFromDateKey(dateKey) {
  const d = new Date(dateKey + "T12:00:00.000Z");
  return d.getUTCDay(); // 5 === Friday
}
function overlapMinutes(a0, a1, b0, b1) {
  return Math.max(0, Math.min(a1, b1) - Math.max(a0, b0)) / 60000;
}
function timeMsOnDay(dayStartMs, hhmm) {
  const [h, m] = String(hhmm || "00:00").split(":").map(Number);
  return dayStartMs + (h * 60 + m) * 60000;
}

function settingsForDate(settingsList, dateKey) {
  const sorted = (settingsList || [])
    .filter((s) => s && s.is_active !== false && String(s.effective_from || "").slice(0, 10) <= dateKey)
    .sort((a, b) => String(a.effective_from).localeCompare(String(b.effective_from)));
  return sorted.length ? sorted[sorted.length - 1] : null;
}

function classifyDay(dateKey, holidays, departmentId) {
  const holiday = (holidays || []).find((h) =>
    h && h.is_active !== false &&
    (!h.department_id || h.department_id === departmentId) &&
    dateKey >= String(h.start_date).slice(0, 10) &&
    dateKey <= String(h.end_date).slice(0, 10)
  );
  if (holiday) return { type: "holiday", holidayName: holiday.name || "" };
  if (dayOfWeekFromDateKey(dateKey) === 5) return { type: "friday", holidayName: "" };
  return { type: "regular", holidayName: "" };
}

export function calculateOvertimeShift(input) {
  const purpose = String(input.purpose || "").trim();
  if (!purpose) throw httpError("الغرض من العمل الإضافي إلزامي.", 400);

  const startMs = parseLocalDateTime(input.startLocal);
  const endMs = parseLocalDateTime(input.endLocal);
  if (endMs <= startMs) throw httpError("وقت نهاية الوردية يجب أن يكون بعد وقت بدايتها.", 400);

  const grossMinutes = (endMs - startMs) / 60000;
  if (grossMinutes > 24 * 60) throw httpError("مدة الوردية لا يمكن أن تتجاوز 24 ساعة.", 400);

  const breakMinutes = Math.max(0, Math.round(num(input.breakMinutes, 0)));
  if (breakMinutes >= grossMinutes) throw httpError("مدة الاستراحة يجب أن تكون أقل من مدة الوردية.", 400);

  const workEndMs = endMs - breakMinutes * 60000;
  const hourlyRate = num(input.hourlyRate, -1);
  if (hourlyRate < 0) throw httpError("أجر الساعة غير صالح.", 400);

  const override =
    input.multiplierOverride === null || input.multiplierOverride === undefined || input.multiplierOverride === ""
      ? null
      : num(input.multiplierOverride, NaN);
  if (override !== null) {
    if (!Number.isFinite(override) || override < 1 || override > 5) {
      throw httpError("معامل التجاوز يجب أن يكون بين 1.0 و5.0.", 400);
    }
    if (!String(input.overrideReason || "").trim()) {
      throw httpError("سبب تجاوز المعامل إلزامي.", 400);
    }
  }

  const segments = [];
  let cursor = startMs;
  let totalRaw = 0;
  let totalNight = 0;
  let totalEquiv = 0;
  let totalBaseAmount = 0;
  let policyTransport = 0;
  let appliedMaxShift = null;

  while (cursor < workEndMs) {
    const workDate = dateKeyFromUtcMs(cursor);
    const dayStartMs = Date.parse(workDate + "T00:00:00.000Z");
    const midnightMs = dayStartMs + 24 * 60 * 60000;
    const pieceEnd = Math.min(workEndMs, midnightMs);

    const policy = settingsForDate(input.settingsList, workDate);
    if (!policy) throw httpError("لا توجد سياسة أجر سارية في تاريخ " + workDate + ".", 400);

    policyTransport = num(policy.transport_allowance, 0);
    if (policy.max_shift_hours) appliedMaxShift = num(policy.max_shift_hours, 0);

    const classification = classifyDay(workDate, input.holidays, input.departmentId);
    const standardMultiplier =
      classification.type === "holiday"
        ? num(policy.holiday_multiplier, 2)
        : classification.type === "friday"
          ? num(policy.friday_multiplier, 2)
          : num(policy.regular_multiplier, 1.5);
    const multiplier = override !== null ? override : standardMultiplier;

    const nightStart = validTime(policy.night_start) ? policy.night_start : "22:00";
    const nightEnd = validTime(policy.night_end) ? policy.night_end : "06:00";
    const nightMult = Math.max(1, num(policy.night_multiplier, 1));

    let nightFrom = timeMsOnDay(dayStartMs, nightStart);
    let nightTo = timeMsOnDay(dayStartMs, nightEnd);
    if (nightTo <= nightFrom) nightTo += 24 * 60 * 60000;
    const prevDayStart = dayStartMs - 24 * 60 * 60000;
    let prevNightFrom = timeMsOnDay(prevDayStart, nightStart);
    let prevNightTo = timeMsOnDay(prevDayStart, nightEnd);
    if (prevNightTo <= prevNightFrom) prevNightTo += 24 * 60 * 60000;

    const totalMin = (pieceEnd - cursor) / 60000;
    const nightMin = Math.min(
      totalMin,
      overlapMinutes(cursor, pieceEnd, nightFrom, nightTo) +
        overlapMinutes(cursor, pieceEnd, prevNightFrom, prevNightTo)
    );
    const rawHours = round4(totalMin / 60);
    const nightHours = round4(nightMin / 60);
    const dayHours = Math.max(0, round4(rawHours - nightHours));
    const equivalentHours = round4(dayHours * multiplier + nightHours * multiplier * nightMult);
    const amount = round2(equivalentHours * hourlyRate);

    segments.push({
      work_date: workDate,
      started_at: new Date(cursor).toISOString().slice(0, 16),
      ended_at: new Date(pieceEnd).toISOString().slice(0, 16),
      raw_hours: rawHours,
      night_hours: nightHours,
      day_type: classification.type,
      holiday_name: classification.holidayName,
      multiplier_snapshot: round2(multiplier),
      night_multiplier_snapshot: round2(nightMult),
      equivalent_hours: equivalentHours,
      hourly_rate_snapshot: round4(hourlyRate),
      overtime_amount: amount,
      currency_code: input.currencyCode || "YER",
      settings_id: policy.settings_id
    });

    totalRaw = round4(totalRaw + rawHours);
    totalNight = round4(totalNight + nightHours);
    totalEquiv = round4(totalEquiv + equivalentHours);
    totalBaseAmount = round2(totalBaseAmount + amount);
    cursor = pieceEnd;
  }

  const transportAllowance = round2(
    input.transportAllowance !== undefined && input.transportAllowance !== null && input.transportAllowance !== ""
      ? Math.max(0, num(input.transportAllowance, 0))
      : policyTransport
  );
  const finalAmount = round2(totalBaseAmount + transportAllowance);
  const warnings = [];
  if (appliedMaxShift && totalRaw > appliedMaxShift) {
    warnings.push(`مدة الوردية (${totalRaw} ساعة) تتجاوز الحد الأقصى للوردية (${appliedMaxShift} ساعة).`);
  }

  return {
    segments,
    raw_hours: totalRaw,
    night_hours: totalNight,
    break_minutes: breakMinutes,
    equivalent_hours: totalEquiv,
    transport_allowance: transportAllowance,
    amount: finalAmount,
    warnings,
    work_dates: segments.map((s) => s.work_date)
  };
}

export function transitionOvertimeBatch(status, action, role, reason = "") {
  const note = String(reason || "").trim();
  if (action === "submit" && ["department_head", "system_admin"].includes(role) && EDITABLE_STATUSES.has(status)) {
    return { status: "pending_admin", event: "submitted" };
  }
  if (action === "approve" && ["admin_affairs", "system_admin"].includes(role) && status === "pending_admin") {
    return { status: "pending_audit", event: "admin_approved" };
  }
  if (action === "approve" && ["auditor", "system_admin"].includes(role) && status === "pending_audit") {
    return { status: "approved_for_print", event: "audit_approved" };
  }
  if (
    action === "return" &&
    ((["admin_affairs", "system_admin"].includes(role) && status === "pending_admin") ||
      (["auditor", "system_admin"].includes(role) && status === "pending_audit"))
  ) {
    if (!note) throw httpError("سبب الإرجاع للتعديل إلزامي.", 400);
    return { status: "returned_for_edit", event: "returned" };
  }
  if (
    action === "reject" &&
    ((["admin_affairs", "system_admin"].includes(role) && status === "pending_admin") ||
      (["auditor", "system_admin"].includes(role) && status === "pending_audit"))
  ) {
    if (!note) throw httpError("سبب الرفض إلزامي.", 400);
    return { status: "rejected", event: "rejected" };
  }
  if (action === "pay" && ["auditor", "system_admin"].includes(role) && status === "approved_for_print") {
    return { status: "paid", event: "paid" };
  }
  throw httpError("الإجراء غير مسموح في هذه المرحلة أو لا تملك الصلاحية المطلوبة.", 403);
}

function defaultState() {
  const now = new Date().toISOString();
  const defaultDepts = [
    { department_id: "dept_admin", code: "ADM", name: "الإدارة العامة", is_active: true, created_at: now },
    { department_id: "dept_fin", code: "FIN", name: "الشؤون المالية", is_active: true, created_at: now },
    { department_id: "dept_prod", code: "PRD", name: "الإنتاج", is_active: true, created_at: now },
    { department_id: "dept_maint", code: "MNT", name: "الصيانة", is_active: true, created_at: now },
    { department_id: "dept_store", code: "STR", name: "المخازن", is_active: true, created_at: now }
  ];
  const defaultPolicy = {
    settings_id: "set_v1",
    version_no: 1,
    effective_from: "2025-01-01",
    regular_multiplier: 1.5,
    friday_multiplier: 2.0,
    holiday_multiplier: 2.0,
    night_multiplier: 1.0,
    night_start: "22:00",
    night_end: "06:00",
    transport_allowance: 0,
    max_shift_hours: 12,
    max_daily_hours: 0,
    max_monthly_hours: 0,
    require_preapproval: false,
    is_active: true,
    reason: "السياسة الافتراضية الأولية للنظام",
    created_at: now
  };
  return {
    schemaVersion: 1,
    nextBatchNo: 1,
    company: {
      company_name: "الشركة",
      default_currency: "YER",
      time_zone: "Asia/Aden",
      updated_at: now
    },
    departments: defaultDepts,
    users: [],
    employees: [],
    settings: [defaultPolicy],
    holidays: [],
    batches: [],
    shifts: [],
    requests: [],
    payments: [],
    audit: []
  };
}

export class OvertimePayStore {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
  }

  response(data, status = 200) {
    return new Response(JSON.stringify(data), {
      status,
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
    });
  }

  async loadState() {
    const saved = await this.ctx.storage.get("overtime_state_v1");
    if (saved && typeof saved === "object") return saved;
    const initial = defaultState();
    await this.ctx.storage.put("overtime_state_v1", initial);
    return initial;
  }

  async saveState(state) {
    await this.ctx.storage.put("overtime_state_v1", state);
  }

  logAudit(state, actor, action, details = {}) {
    state.audit.unshift({
      log_id: state.audit.length + 1,
      batch_id: details.batch_id || null,
      shift_id: details.shift_id || null,
      actor_id: actor.key,
      actor_name: actor.displayName,
      actor_role: actor.role,
      action,
      reason: details.reason || null,
      old_value: details.old_value ?? null,
      new_value: details.new_value ?? null,
      created_at: new Date().toISOString()
    });
    if (state.audit.length > 5000) state.audit.length = 5000;
  }

  resolveActor(state, rawActor) {
    const key = String(rawActor?.key || rawActor?.email || rawActor?.username || "").trim().toLowerCase();
    const displayName = String(rawActor?.displayName || rawActor?.name || rawActor?.username || rawActor?.email || "مستخدم").trim();
    const email = String(rawActor?.email || "").trim().toLowerCase();
    const isAdmin = rawActor?.isAdmin === true || rawActor?.isOwner === true;

    let assigned = state.users.find((u) => u.user_key === key || (email && u.email === email));
    if (!assigned && isAdmin) {
      assigned = {
        user_id: makeId("usr"),
        user_key: key || "owner",
        email,
        full_name: displayName,
        role: "system_admin",
        department_id: null,
        is_active: true,
        assigned_at: new Date().toISOString()
      };
      state.users.push(assigned);
    }
    if (!assigned) {
      // Allow authenticated users with `overtime` tool permission to enter as department_head of the first active department if no explicit role exists, or mark unassigned
      const firstDept = state.departments.find((d) => d.is_active !== false);
      assigned = {
        user_id: makeId("usr"),
        user_key: key || makeId("k"),
        email,
        full_name: displayName,
        role: "department_head",
        department_id: firstDept ? firstDept.department_id : null,
        is_active: true,
        assigned_at: new Date().toISOString()
      };
      state.users.push(assigned);
    }
    if (assigned.is_active === false) {
      throw httpError("تم إيقاف صلاحية حسابك في نظام الأجر الإضافي.", 403);
    }
    return {
      user_id: assigned.user_id,
      key: assigned.user_key,
      email: assigned.email,
      displayName: assigned.full_name || displayName,
      role: assigned.role,
      department_id: assigned.department_id || null
    };
  }

  checkOverlap(state, employeeId, startLocal, endLocal, workDates, excludeShiftId = null) {
    const startMs = parseLocalDateTime(startLocal);
    const endMs = parseLocalDateTime(endLocal);
    const dateSet = new Set(workDates || []);
    const reservedBatchIds = new Set(
      state.batches.filter((b) => RESERVED_STATUSES.has(b.status)).map((b) => b.batch_id)
    );
    for (const shift of state.shifts) {
      if (shift.shift_id === excludeShiftId) continue;
      if (shift.employee_id !== employeeId) continue;
      if (!reservedBatchIds.has(shift.batch_id)) continue;
      const sStart = parseLocalDateTime(shift.started_at);
      const sEnd = parseLocalDateTime(shift.ended_at);
      const timeOverlap = Math.max(startMs, sStart) < Math.min(endMs, sEnd);
      const dayOverlap = (shift.work_dates || []).some((d) => dateSet.has(d));
      if (timeOverlap || dayOverlap) {
        const batch = state.batches.find((b) => b.batch_id === shift.batch_id);
        return {
          conflict: true,
          batch_no: batch ? batch.batch_no : null,
          shift_id: shift.shift_id,
          message: `يوجد تداخل مع وردية محجوزة للموظف في الدفعة #${batch ? batch.batch_no : "—"}.`
        };
      }
    }
    return null;
  }

  monthlyHoursForEmployee(state, employeeId, yearMonth, excludeShiftId = null) {
    let sum = 0;
    for (const shift of state.shifts) {
      if (shift.shift_id === excludeShiftId || shift.employee_id !== employeeId) continue;
      const batch = state.batches.find((b) => b.batch_id === shift.batch_id);
      if (!batch || batch.status === "rejected") continue;
      for (const seg of shift.segments || []) {
        if (String(seg.work_date || "").startsWith(yearMonth)) {
          sum += num(seg.raw_hours, 0);
        }
      }
    }
    return round4(sum);
  }

  enrichBatch(state, batch) {
    const dept = state.departments.find((d) => d.department_id === batch.department_id);
    const shifts = state.shifts.filter((s) => s.batch_id === batch.batch_id);
    const payment = state.payments.find((p) => p.batch_id === batch.batch_id);
    const totalAmount = round2(shifts.reduce((sum, s) => sum + num(s.amount, 0), 0));
    const totalHours = round4(shifts.reduce((sum, s) => sum + num(s.raw_hours, 0), 0));
    return {
      ...batch,
      department_name: dept ? dept.name : "—",
      shift_count: shifts.length,
      total_amount: totalAmount,
      total_hours: totalHours,
      payment_reference: payment ? payment.payment_reference : null
    };
  }

  enrichShift(state, shift) {
    const emp = state.employees.find((e) => e.employee_id === shift.employee_id);
    return {
      ...shift,
      employee_no: emp ? emp.employee_no : "—",
      full_name: emp ? emp.full_name : "—",
      job_title: emp ? emp.job_title : "",
      cost_center: emp ? emp.cost_center : ""
    };
  }

  async fetch(request) {
    if (request.method !== "POST") return this.response({ error: { message: "Method not allowed" } }, 405);
    let payload;
    try {
      payload = await request.json();
    } catch {
      return this.response({ error: { message: "بيانات الطلب غير صالحة." } }, 400);
    }

    const method = String(payload.method || "GET").toUpperCase();
    const path = String(payload.path || "/v1/me");
    const query = payload.query || {};
    const body = payload.body || {};

    try {
      const state = await this.loadState();
      const actor = this.resolveActor(state, payload.actor);
      let mutated = false;

      // GET /v1/me
      if (method === "GET" && path === "/v1/me") {
        await this.saveState(state);
        const dept = state.departments.find((d) => d.department_id === actor.department_id);
        return this.response({
          user: {
            ...actor,
            full_name: actor.displayName,
            department_name: dept ? dept.name : null
          },
          company: state.company
        });
      }

      // GET /v1/company
      if (method === "GET" && path === "/v1/company") {
        return this.response({
          company: {
            name: state.company.company_name,
            company_name: state.company.company_name,
            default_currency: state.company.default_currency,
            time_zone: state.company.time_zone
          }
        });
      }

      // POST /v1/profile
      if (method === "POST" && path === "/v1/profile") {
        if (actor.role !== "system_admin") throw httpError("يتطلب صلاحية مدير النظام.", 403);
        const name = String(body.companyName || body.company_name || "").trim();
        if (!name) throw httpError("اسم الشركة مطلوب.", 400);
        state.company.company_name = name.slice(0, 120);
        state.company.default_currency = String(body.currencyCode || body.default_currency || "YER").trim().toUpperCase().slice(0, 3) || "YER";
        state.company.time_zone = String(body.timeZone || body.time_zone || "Asia/Aden").trim().slice(0, 60) || "Asia/Aden";
        state.company.updated_at = new Date().toISOString();
        this.logAudit(state, actor, "profile_updated", { new_value: state.company });
        await this.saveState(state);
        return this.response({ company: state.company });
      }

      // GET /v1/dashboard
      if (method === "GET" && path === "/v1/dashboard") {
        const visibleBatches = state.batches
          .filter((b) => actor.role !== "department_head" || b.department_id === actor.department_id)
          .map((b) => this.enrichBatch(state, b));
        const totals = {
          batches: visibleBatches.length,
          pending: visibleBatches.filter((b) => ["pending_admin", "pending_audit"].includes(b.status)).length,
          returned: visibleBatches.filter((b) => b.status === "returned_for_edit").length,
          approved: visibleBatches.filter((b) => ["approved_for_print", "paid"].includes(b.status)).length,
          paid: visibleBatches.filter((b) => b.status === "paid").length,
          amount: round2(visibleBatches.filter((b) => b.status !== "rejected").reduce((s, b) => s + b.total_amount, 0)),
          hours: round4(visibleBatches.filter((b) => b.status !== "rejected").reduce((s, b) => s + b.total_hours, 0))
        };
        return this.response({ totals, summary: totals, amount: totals.amount });
      }

      // GET /v1/departments
      if (method === "GET" && path === "/v1/departments") {
        return this.response({ departments: state.departments });
      }

      // POST /v1/departments
      if (method === "POST" && path === "/v1/departments") {
        if (actor.role !== "system_admin") throw httpError("يتطلب صلاحية مدير النظام.", 403);
        const code = String(body.code || "").trim().toUpperCase().slice(0, 24);
        const name = String(body.name || "").trim().slice(0, 100);
        if (!code || !name) throw httpError("رمز القسم واسمه مطلوبان.", 400);
        if (state.departments.some((d) => d.code.toUpperCase() === code)) {
          throw httpError("رمز القسم مستخدم مسبقاً.", 409);
        }
        const dept = { department_id: makeId("dept"), code, name, is_active: true, created_at: new Date().toISOString() };
        state.departments.push(dept);
        this.logAudit(state, actor, "department_created", { new_value: dept });
        await this.saveState(state);
        return this.response({ department: dept }, 201);
      }

      // GET /v1/employees
      if (method === "GET" && path === "/v1/employees") {
        let list = state.employees.slice();
        if (actor.role === "department_head" && actor.department_id) {
          list = list.filter((e) => e.department_id === actor.department_id);
        } else if (query.departmentId) {
          list = list.filter((e) => e.department_id === query.departmentId);
        }
        const enriched = list.map((e) => {
          const dept = state.departments.find((d) => d.department_id === e.department_id);
          return { ...e, department_name: dept ? dept.name : "—" };
        });
        return this.response({ employees: enriched });
      }

      // POST /v1/employees
      if (method === "POST" && path === "/v1/employees") {
        if (actor.role !== "system_admin") throw httpError("يتطلب صلاحية مدير النظام.", 403);
        const employeeNo = String(body.employeeNo || body.employee_no || "").trim().slice(0, 40);
        const fullName = String(body.fullName || body.full_name || "").trim().slice(0, 120);
        const departmentId = String(body.departmentId || body.department_id || "").trim();
        const hourlyRate = num(body.hourlyRate ?? body.hourly_rate, -1);
        if (!employeeNo || !fullName || !departmentId || hourlyRate < 0) {
          throw httpError("الرقم الوظيفي والاسم والقسم وأجر الساعة حقول إلزامية.", 400);
        }
        if (state.employees.some((e) => e.employee_no === employeeNo)) {
          throw httpError("الرقم الوظيفي مسجل مسبقاً.", 409);
        }
        const emp = {
          employee_id: makeId("emp"),
          employee_no: employeeNo,
          full_name: fullName,
          job_title: String(body.jobTitle || body.job_title || "").trim().slice(0, 100),
          department_id: departmentId,
          cost_center: String(body.costCenterCode || body.cost_center || "").trim().slice(0, 40),
          hourly_rate: round4(hourlyRate),
          currency_code: String(body.currency || body.currency_code || state.company.default_currency || "YER").trim().toUpperCase().slice(0, 3),
          is_active: true,
          created_at: new Date().toISOString()
        };
        state.employees.push(emp);
        this.logAudit(state, actor, "employee_created", { new_value: emp });
        await this.saveState(state);
        return this.response({ employee: emp }, 201);
      }

      // POST /v1/employees/import (bulk import)
      if (method === "POST" && path === "/v1/employees/import") {
        if (actor.role !== "system_admin") throw httpError("يتطلب صلاحية مدير النظام.", 403);
        const rows = Array.isArray(body.employees) ? body.employees : [];
        if (!rows.length || rows.length > 500) {
          throw httpError("أدخل بين موظف واحد و500 موظف للاستيراد.", 400);
        }
        let created = 0;
        let updated = 0;
        const errors = [];
        for (let i = 0; i < rows.length; i++) {
          const row = rows[i] || {};
          const employeeNo = String(row.employeeNo || row.employee_no || "").trim();
          const fullName = String(row.fullName || row.full_name || "").trim();
          const hourlyRate = num(row.hourlyRate ?? row.hourly_rate, -1);
          const deptInput = String(row.departmentId || row.department || "").trim();
          const dept = state.departments.find(
            (d) => d.department_id === deptInput || d.name === deptInput || d.code.toUpperCase() === deptInput.toUpperCase()
          ) || state.departments[0];
          if (!employeeNo || !fullName || hourlyRate < 0 || !dept) {
            errors.push(`سطر ${i + 1}: بيانات ناقصة أو أجر ساعة غير صالح.`);
            continue;
          }
          const existing = state.employees.find((e) => e.employee_no === employeeNo);
          if (existing) {
            existing.full_name = fullName;
            existing.job_title = String(row.jobTitle || row.job_title || existing.job_title || "").trim();
            existing.department_id = dept.department_id;
            existing.cost_center = String(row.costCenterCode || row.cost_center || existing.cost_center || "").trim();
            existing.hourly_rate = round4(hourlyRate);
            existing.is_active = true;
            updated++;
          } else {
            state.employees.push({
              employee_id: makeId("emp"),
              employee_no: employeeNo,
              full_name: fullName,
              job_title: String(row.jobTitle || row.job_title || "").trim(),
              department_id: dept.department_id,
              cost_center: String(row.costCenterCode || row.cost_center || "").trim(),
              hourly_rate: round4(hourlyRate),
              currency_code: state.company.default_currency || "YER",
              is_active: true,
              created_at: new Date().toISOString()
            });
            created++;
          }
        }
        this.logAudit(state, actor, "employees_bulk_imported", { new_value: { created, updated, errors: errors.length } });
        await this.saveState(state);
        return this.response({ created, updated, errors });
      }

      // POST /v1/preview (read-only dry-run)
      if (method === "POST" && path === "/v1/preview") {
        const items = Array.isArray(body.shifts) ? body.shifts : [];
        if (!items.length) throw httpError("أضف وردية واحدة على الأقل للمعاينة.", 400);
        const results = [];
        const warnings = [];
        let totalHours = 0;
        let totalEquivalent = 0;
        let totalAmount = 0;

        for (let i = 0; i < items.length; i++) {
          const item = items[i] || {};
          const emp = state.employees.find((e) => e.employee_id === item.employeeId || e.employee_no === item.employeeNo);
          if (!emp) {
            warnings.push(`سطر ${i + 1}: لم يتم العثور على الموظف.`);
            continue;
          }
          try {
            const calc = calculateOvertimeShift({
              purpose: item.purpose || body.batchPurpose || "عمل إضافي",
              startLocal: item.startLocal,
              endLocal: item.endLocal,
              breakMinutes: item.breakMinutes,
              transportAllowance: item.transportAllowance,
              hourlyRate: emp.hourly_rate,
              currencyCode: emp.currency_code || state.company.default_currency,
              departmentId: emp.department_id,
              settingsList: state.settings,
              holidays: state.holidays
            });
            const overlap = this.checkOverlap(state, emp.employee_id, item.startLocal, item.endLocal, calc.work_dates);
            if (overlap) warnings.push(`سطر ${i + 1} (${emp.full_name}): ${overlap.message}`);
            calc.warnings.forEach((w) => warnings.push(`سطر ${i + 1} (${emp.full_name}): ${w}`));

            const ym = String(calc.work_dates[0] || "").slice(0, 7);
            const activePolicy = settingsForDate(state.settings, calc.work_dates[0] || "");
            if (activePolicy && num(activePolicy.max_monthly_hours, 0) > 0) {
              const prevMonth = this.monthlyHoursForEmployee(state, emp.employee_id, ym);
              if (prevMonth + calc.raw_hours > num(activePolicy.max_monthly_hours, 0)) {
                warnings.push(`سطر ${i + 1} (${emp.full_name}): مجموع ساعات الشهر (${round2(prevMonth + calc.raw_hours)}) يتجاوز السقف الشهري (${activePolicy.max_monthly_hours}).`);
              }
            }
            if (activePolicy && num(activePolicy.max_daily_hours, 0) > 0 && calc.raw_hours > num(activePolicy.max_daily_hours, 0)) {
              warnings.push(`سطر ${i + 1} (${emp.full_name}): ساعات اليوم (${calc.raw_hours}) تتجاوز الحد اليومي (${activePolicy.max_daily_hours}).`);
            }

            totalHours = round4(totalHours + calc.raw_hours);
            totalEquivalent = round4(totalEquivalent + calc.equivalent_hours);
            totalAmount = round2(totalAmount + calc.amount);
            results.push({
              index: i + 1,
              employee_id: emp.employee_id,
              employee_no: emp.employee_no,
              full_name: emp.full_name,
              raw_hours: calc.raw_hours,
              night_hours: calc.night_hours,
              break_minutes: calc.break_minutes,
              equivalent_hours: calc.equivalent_hours,
              transport_allowance: calc.transport_allowance,
              amount: calc.amount,
              segments: calc.segments,
              conflict: Boolean(overlap)
            });
          } catch (err) {
            warnings.push(`سطر ${i + 1} (${emp.full_name}): ${err.message}`);
          }
        }
        return this.response({
          readOnly: true,
          rows: results,
          totalHours,
          totalEquivalent,
          estimatedAmount: totalAmount,
          currency: state.company.default_currency,
          warnings
        });
      }

      // POST /v1/quick-entry (atomic batch + shifts + submit or draft)
      if (method === "POST" && path === "/v1/quick-entry") {
        if (!["department_head", "system_admin"].includes(actor.role)) {
          throw httpError("فقط رئيس القسم أو مدير النظام يمكنه تسجيل الإضافي.", 403);
        }
        const fromDate = String(body.fromDate || "").slice(0, 10);
        const toDate = String(body.toDate || "").slice(0, 10);
        const batchPurpose = String(body.batchPurpose || body.purpose || "").trim();
        const items = Array.isArray(body.shifts) ? body.shifts : [];
        const saveAsDraft = body.saveAsDraft === true;
        if (!validDate(fromDate) || !validDate(toDate) || toDate < fromDate) {
          throw httpError("حدد فترة صحيحة (من تاريخ إلى تاريخ).", 400);
        }
        if (!batchPurpose) throw httpError("بيان العمل الإضافي مطلوب.", 400);
        if (!items.length) throw httpError("أضف وردية واحدة على الأقل.", 400);

        const departmentId =
          actor.role === "department_head"
            ? actor.department_id
            : String(body.departmentId || state.employees.find((e) => e.employee_id === items[0]?.employeeId)?.department_id || state.departments[0]?.department_id || "");
        if (!departmentId) throw httpError("حدد القسم للدفعة.", 400);

        const preparedShifts = [];
        const seenEmployeeDays = new Set();

        for (let i = 0; i < items.length; i++) {
          const item = items[i] || {};
          const emp = state.employees.find((e) => e.employee_id === item.employeeId || e.employee_no === item.employeeNo);
          if (!emp) throw httpError(`سطر ${i + 1}: الموظف غير موجود.`, 400);
          if (actor.role === "department_head" && emp.department_id !== actor.department_id) {
            throw httpError(`سطر ${i + 1}: الموظف لا يتبع قسمك.`, 403);
          }
          const calc = calculateOvertimeShift({
            purpose: String(item.purpose || "").trim() || batchPurpose,
            startLocal: item.startLocal,
            endLocal: item.endLocal,
            breakMinutes: item.breakMinutes,
            transportAllowance: item.transportAllowance,
            hourlyRate: emp.hourly_rate,
            currencyCode: emp.currency_code || state.company.default_currency,
            departmentId: emp.department_id,
            settingsList: state.settings,
            holidays: state.holidays
          });
          for (const d of calc.work_dates) {
            const k = emp.employee_id + "::" + d;
            if (seenEmployeeDays.has(k)) {
              throw httpError(`سطر ${i + 1} (${emp.full_name}): لا يمكن تسجيل أكثر من وردية في نفس اليوم (${d}).`, 409);
            }
            seenEmployeeDays.add(k);
          }
          if (!saveAsDraft) {
            const overlap = this.checkOverlap(state, emp.employee_id, item.startLocal, item.endLocal, calc.work_dates);
            if (overlap) throw httpError(`سطر ${i + 1} (${emp.full_name}): ${overlap.message}`, 409, { conflict: overlap });
          }
          preparedShifts.push({
            shift_id: makeId("shf"),
            employee_id: emp.employee_id,
            started_at: item.startLocal,
            ended_at: item.endLocal,
            purpose: String(item.purpose || "").trim() || batchPurpose,
            notes: String(item.notes || "").trim(),
            break_minutes: calc.break_minutes,
            transport_allowance: calc.transport_allowance,
            raw_hours: calc.raw_hours,
            night_hours: calc.night_hours,
            equivalent_hours: calc.equivalent_hours,
            amount: calc.amount,
            work_dates: calc.work_dates,
            segments: calc.segments,
            multiplier_override: null,
            override_reason: null,
            override_by: null,
            created_at: new Date().toISOString()
          });
        }

        const now = new Date().toISOString();
        const batch = {
          batch_id: makeId("bat"),
          batch_no: state.nextBatchNo++,
          department_id: departmentId,
          period_type: body.periodType || "custom",
          from_date: fromDate,
          to_date: toDate,
          status: saveAsDraft ? "draft" : "pending_admin",
          purpose: batchPurpose,
          return_reason: null,
          reject_reason: null,
          created_by: actor.key,
          created_by_name: actor.displayName,
          submitted_at: saveAsDraft ? null : now,
          created_at: now,
          updated_at: now
        };
        state.batches.unshift(batch);
        preparedShifts.forEach((s) => state.shifts.push({ ...s, batch_id: batch.batch_id }));
        this.logAudit(state, actor, saveAsDraft ? "batch_created_draft" : "batch_quick_submitted", {
          batch_id: batch.batch_id,
          new_value: { batch_no: batch.batch_no, shift_count: preparedShifts.length, status: batch.status }
        });
        await this.saveState(state);
        return this.response({ batch: this.enrichBatch(state, batch), shifts: preparedShifts }, 201);
      }

      // GET /v1/batches
      if (method === "GET" && path === "/v1/batches") {
        let list = state.batches.slice();
        if (actor.role === "department_head" && actor.department_id) {
          list = list.filter((b) => b.department_id === actor.department_id);
        }
        return this.response({ batches: list.map((b) => this.enrichBatch(state, b)) });
      }

      // POST /v1/batches
      if (method === "POST" && path === "/v1/batches") {
        if (!["department_head", "system_admin"].includes(actor.role)) {
          throw httpError("فقط رئيس القسم أو مدير النظام يمكنه إنشاء دفعة.", 403);
        }
        const fromDate = String(body.fromDate || "").slice(0, 10);
        const toDate = String(body.toDate || "").slice(0, 10);
        const departmentId = actor.role === "department_head" ? actor.department_id : String(body.departmentId || state.departments[0]?.department_id || "");
        if (!validDate(fromDate) || !validDate(toDate) || toDate < fromDate) {
          throw httpError("فترة الدفعة غير صالحة.", 400);
        }
        const now = new Date().toISOString();
        const batch = {
          batch_id: makeId("bat"),
          batch_no: state.nextBatchNo++,
          department_id: departmentId,
          period_type: body.periodType || "custom",
          from_date: fromDate,
          to_date: toDate,
          status: "draft",
          purpose: String(body.purpose || "").trim(),
          return_reason: null,
          reject_reason: null,
          created_by: actor.key,
          created_by_name: actor.displayName,
          created_at: now,
          updated_at: now
        };
        state.batches.unshift(batch);
        this.logAudit(state, actor, "batch_created", { batch_id: batch.batch_id, new_value: { batch_no: batch.batch_no } });
        await this.saveState(state);
        return this.response({ batch: this.enrichBatch(state, batch) }, 201);
      }

      // Batch-specific routes: /v1/batches/:id/...
      const batchMatch = path.match(/^\/v1\/batches\/([^/]+)(?:\/(.*))?$/);
      if (batchMatch) {
        const batchId = decodeURIComponent(batchMatch[1]);
        const sub = batchMatch[2] || "";
        const batch = state.batches.find((b) => b.batch_id === batchId);
        if (!batch) throw httpError("الدفعة غير موجودة.", 404);
        if (actor.role === "department_head" && batch.department_id !== actor.department_id) {
          throw httpError("لا يمكنك الوصول إلى دفعات قسم آخر.", 403);
        }

        // GET /v1/batches/:id
        if (method === "GET" && sub === "") {
          const shifts = state.shifts.filter((s) => s.batch_id === batchId).map((s) => this.enrichShift(state, s));
          const history = state.audit.filter((a) => a.batch_id === batchId);
          return this.response({ batch: this.enrichBatch(state, batch), shifts, history });
        }

        // GET /v1/batches/:id/shifts
        if (method === "GET" && sub === "shifts") {
          const shifts = state.shifts.filter((s) => s.batch_id === batchId).map((s) => this.enrichShift(state, s));
          return this.response({ shifts });
        }

        // POST /v1/batches/:id/shifts (add shift to draft or returned_for_edit)
        if (method === "POST" && sub === "shifts") {
          if (!["department_head", "system_admin"].includes(actor.role)) throw httpError("غير مصرح.", 403);
          if (!EDITABLE_STATUSES.has(batch.status)) throw httpError("الدفعة مقفلة للتعديل في مرحلتها الحالية.", 409);
          const emp = state.employees.find((e) => e.employee_id === body.employeeId);
          if (!emp) throw httpError("الموظف غير موجود.", 404);
          const calc = calculateOvertimeShift({
            purpose: body.purpose || batch.purpose,
            startLocal: body.startLocal,
            endLocal: body.endLocal,
            breakMinutes: body.breakMinutes,
            transportAllowance: body.transportAllowance,
            hourlyRate: emp.hourly_rate,
            currencyCode: emp.currency_code || state.company.default_currency,
            departmentId: emp.department_id,
            settingsList: state.settings,
            holidays: state.holidays
          });
          const shift = {
            shift_id: makeId("shf"),
            batch_id: batchId,
            employee_id: emp.employee_id,
            started_at: body.startLocal,
            ended_at: body.endLocal,
            purpose: String(body.purpose || batch.purpose || "").trim(),
            notes: String(body.notes || "").trim(),
            break_minutes: calc.break_minutes,
            transport_allowance: calc.transport_allowance,
            raw_hours: calc.raw_hours,
            night_hours: calc.night_hours,
            equivalent_hours: calc.equivalent_hours,
            amount: calc.amount,
            work_dates: calc.work_dates,
            segments: calc.segments,
            multiplier_override: null,
            override_reason: null,
            override_by: null,
            created_at: new Date().toISOString()
          };
          state.shifts.push(shift);
          batch.updated_at = new Date().toISOString();
          this.logAudit(state, actor, "shift_added", { batch_id: batchId, shift_id: shift.shift_id });
          await this.saveState(state);
          return this.response({ shift: this.enrichShift(state, shift) }, 201);
        }

        // PUT / DELETE /v1/batches/:id/shifts/:shiftId
        const shiftSubMatch = sub.match(/^shifts\/([^/]+)$/);
        if (shiftSubMatch) {
          const shiftId = decodeURIComponent(shiftSubMatch[1]);
          const idx = state.shifts.findIndex((s) => s.shift_id === shiftId && s.batch_id === batchId);
          if (idx < 0) throw httpError("الوردية غير موجودة.", 404);
          if (!["department_head", "system_admin"].includes(actor.role)) throw httpError("غير مصرح.", 403);
          if (!EDITABLE_STATUSES.has(batch.status)) throw httpError("الدفعة مقفلة للتعديل.", 409);

          if (method === "DELETE") {
            const [removed] = state.shifts.splice(idx, 1);
            batch.updated_at = new Date().toISOString();
            this.logAudit(state, actor, "shift_deleted", { batch_id: batchId, shift_id: shiftId, old_value: { employee_id: removed.employee_id, started_at: removed.started_at } });
            await this.saveState(state);
            return this.response({ deleted: true });
          }

          if (method === "PUT") {
            const existing = state.shifts[idx];
            const emp = state.employees.find((e) => e.employee_id === (body.employeeId || existing.employee_id));
            if (!emp) throw httpError("الموظف غير موجود.", 404);
            const calc = calculateOvertimeShift({
              purpose: body.purpose ?? existing.purpose,
              startLocal: body.startLocal ?? existing.started_at,
              endLocal: body.endLocal ?? existing.ended_at,
              breakMinutes: body.breakMinutes ?? existing.break_minutes,
              transportAllowance: body.transportAllowance ?? existing.transport_allowance,
              hourlyRate: emp.hourly_rate,
              currencyCode: emp.currency_code || state.company.default_currency,
              departmentId: emp.department_id,
              settingsList: state.settings,
              holidays: state.holidays
            });
            const updated = {
              ...existing,
              employee_id: emp.employee_id,
              started_at: body.startLocal ?? existing.started_at,
              ended_at: body.endLocal ?? existing.ended_at,
              purpose: String(body.purpose ?? existing.purpose).trim(),
              notes: String(body.notes ?? existing.notes ?? "").trim(),
              break_minutes: calc.break_minutes,
              transport_allowance: calc.transport_allowance,
              raw_hours: calc.raw_hours,
              night_hours: calc.night_hours,
              equivalent_hours: calc.equivalent_hours,
              amount: calc.amount,
              work_dates: calc.work_dates,
              segments: calc.segments,
              updated_at: new Date().toISOString()
            };
            state.shifts[idx] = updated;
            batch.updated_at = new Date().toISOString();
            this.logAudit(state, actor, "shift_updated", { batch_id: batchId, shift_id: shiftId });
            await this.saveState(state);
            return this.response({ shift: this.enrichShift(state, updated) });
          }
        }

        // POST /v1/batches/:id/(submit|approve|return|reject|pay)
        if (method === "POST" && ["submit", "approve", "return", "reject", "pay"].includes(sub)) {
          const next = transitionOvertimeBatch(batch.status, sub, actor.role, body.reason);
          const batchShifts = state.shifts.filter((s) => s.batch_id === batchId);
          if (sub === "submit") {
            if (!batchShifts.length) throw httpError("لا يمكن ترحيل دفعة فارغة بدون ورديات.", 400);
            for (const s of batchShifts) {
              const overlap = this.checkOverlap(state, s.employee_id, s.started_at, s.ended_at, s.work_dates, s.shift_id);
              if (overlap) throw httpError(overlap.message, 409, { conflict: overlap });
            }
            batch.return_reason = null;
          }
          if (sub === "pay") {
            const ref = String(body.paymentReference || "").trim();
            if (!ref) throw httpError("رقم سند الصرف إلزامي.", 400);
            if (state.payments.some((p) => p.payment_reference === ref)) {
              throw httpError("رقم سند الصرف مستخدم مسبقاً.", 409);
            }
            const amount = round2(batchShifts.reduce((sum, s) => sum + num(s.amount, 0), 0));
            state.payments.push({
              payment_id: makeId("pay"),
              batch_id: batchId,
              payment_reference: ref,
              amount,
              currency_code: state.company.default_currency,
              paid_by: actor.key,
              paid_at: new Date().toISOString(),
              notes: String(body.notes || "").trim()
            });
          }
          const prevStatus = batch.status;
          batch.status = next.status;
          batch.updated_at = new Date().toISOString();
          if (sub === "submit") batch.submitted_at = batch.updated_at;
          if (sub === "return") {
            batch.returned_at = batch.updated_at;
            batch.return_reason = String(body.reason || "").trim();
          }
          if (sub === "reject") {
            batch.rejected_at = batch.updated_at;
            batch.reject_reason = String(body.reason || "").trim();
          }
          if (sub === "pay") batch.paid_at = batch.updated_at;

          this.logAudit(state, actor, next.event, {
            batch_id: batchId,
            reason: body.reason || body.paymentReference || null,
            old_value: { status: prevStatus },
            new_value: { status: next.status }
          });
          await this.saveState(state);
          return this.response({ batch: this.enrichBatch(state, batch) });
        }

        // GET /v1/batches/:id/report
        if (method === "GET" && sub === "report") {
          const dept = state.departments.find((d) => d.department_id === batch.department_id);
          const shifts = state.shifts.filter((s) => s.batch_id === batchId);
          const daySet = new Set();
          const empMap = new Map();
          for (const s of shifts) {
            const emp = state.employees.find((e) => e.employee_id === s.employee_id);
            if (!emp) continue;
            if (!empMap.has(emp.employee_id)) {
              empMap.set(emp.employee_id, {
                employeeId: emp.employee_id,
                employeeNo: emp.employee_no,
                fullName: emp.full_name,
                jobTitle: emp.job_title,
                costCenter: emp.cost_center,
                byDay: {},
                rawHours: 0,
                nightHours: 0,
                equivalentHours: 0,
                transportAllowance: 0,
                amount: 0,
                purposes: []
              });
            }
            const rec = empMap.get(emp.employee_id);
            rec.rawHours = round4(rec.rawHours + num(s.raw_hours, 0));
            rec.nightHours = round4(rec.nightHours + num(s.night_hours, 0));
            rec.equivalentHours = round4(rec.equivalentHours + num(s.equivalent_hours, 0));
            rec.transportAllowance = round2(rec.transportAllowance + num(s.transport_allowance, 0));
            rec.amount = round2(rec.amount + num(s.amount, 0));
            if (s.purpose && !rec.purposes.includes(s.purpose)) rec.purposes.push(s.purpose);
            for (const seg of s.segments || []) {
              daySet.add(seg.work_date);
              rec.byDay[seg.work_date] = round4((rec.byDay[seg.work_date] || 0) + num(seg.raw_hours, 0));
            }
          }
          const days = Array.from(daySet).sort();
          const employees = Array.from(empMap.values()).map((r) => ({ ...r, purpose: r.purposes.join(" · ") }));
          return this.response({
            batch: {
              batchId: batch.batch_id,
              batchNo: batch.batch_no,
              companyName: state.company.company_name,
              currency: state.company.default_currency,
              departmentName: dept ? dept.name : "—",
              fromDate: batch.from_date,
              toDate: batch.to_date,
              status: batch.status,
              purpose: batch.purpose
            },
            days,
            employees
          });
        }
      }

      // POST /v1/shifts/:shiftId/override
      const overrideMatch = path.match(/^\/v1\/shifts\/([^/]+)\/override$/);
      if (method === "POST" && overrideMatch) {
        if (!["admin_affairs", "system_admin"].includes(actor.role)) {
          throw httpError("تجاوز المعامل مقتصر على الشؤون الإدارية أو مدير النظام.", 403);
        }
        const shiftId = decodeURIComponent(overrideMatch[1]);
        const idx = state.shifts.findIndex((s) => s.shift_id === shiftId);
        if (idx < 0) throw httpError("الوردية غير موجودة.", 404);
        const shift = state.shifts[idx];
        const batch = state.batches.find((b) => b.batch_id === shift.batch_id);
        if (!batch || batch.status !== "pending_admin") {
          throw httpError("لا يمكن تجاوز المعامل إلا عندما تكون الدفعة لدى الشؤون الإدارية.", 409);
        }
        const emp = state.employees.find((e) => e.employee_id === shift.employee_id);
        const calc = calculateOvertimeShift({
          purpose: shift.purpose,
          startLocal: shift.started_at,
          endLocal: shift.ended_at,
          breakMinutes: shift.break_minutes,
          transportAllowance: shift.transport_allowance,
          hourlyRate: emp ? emp.hourly_rate : 0,
          currencyCode: emp ? emp.currency_code : state.company.default_currency,
          departmentId: emp ? emp.department_id : batch.department_id,
          settingsList: state.settings,
          holidays: state.holidays,
          multiplierOverride: body.multiplier,
          overrideReason: body.reason
        });
        const oldAmount = shift.amount;
        state.shifts[idx] = {
          ...shift,
          multiplier_override: round2(num(body.multiplier)),
          override_reason: String(body.reason || "").trim(),
          override_by: actor.displayName,
          equivalent_hours: calc.equivalent_hours,
          amount: calc.amount,
          segments: calc.segments
        };
        this.logAudit(state, actor, "multiplier_override", {
          batch_id: batch.batch_id,
          shift_id: shiftId,
          reason: body.reason,
          old_value: { amount: oldAmount },
          new_value: { multiplier: body.multiplier, amount: calc.amount }
        });
        await this.saveState(state);
        return this.response({ shift: this.enrichShift(state, state.shifts[idx]) });
      }

      // GET /v1/payroll (cumulative employee summary across approved/paid batches)
      if (method === "GET" && path === "/v1/payroll") {
        const from = String(query.from || "").slice(0, 10);
        const to = String(query.to || "").slice(0, 10);
        const deptId = String(query.departmentId || "").trim();
        const statusFilter = String(query.status || "approved_and_paid");
        const allowedStatuses =
          statusFilter === "paid"
            ? new Set(["paid"])
            : statusFilter === "approved"
              ? new Set(["approved_for_print"])
              : new Set(["approved_for_print", "paid"]);

        const qualifyingBatchIds = new Set(
          state.batches
            .filter((b) => {
              if (!allowedStatuses.has(b.status)) return false;
              if (actor.role === "department_head" && b.department_id !== actor.department_id) return false;
              if (deptId && b.department_id !== deptId) return false;
              if (validDate(from) && b.to_date < from) return false;
              if (validDate(to) && b.from_date > to) return false;
              return true;
            })
            .map((b) => b.batch_id)
        );

        const map = new Map();
        for (const s of state.shifts) {
          if (!qualifyingBatchIds.has(s.batch_id)) continue;
          const emp = state.employees.find((e) => e.employee_id === s.employee_id);
          if (!emp) continue;
          const dept = state.departments.find((d) => d.department_id === emp.department_id);
          if (!map.has(emp.employee_id)) {
            map.set(emp.employee_id, {
              employee_id: emp.employee_id,
              employee_no: emp.employee_no,
              full_name: emp.full_name,
              job_title: emp.job_title,
              department_name: dept ? dept.name : "—",
              shift_count: 0,
              raw_hours: 0,
              night_hours: 0,
              equivalent_hours: 0,
              transport_allowance: 0,
              total_amount: 0
            });
          }
          const rec = map.get(emp.employee_id);
          rec.shift_count += 1;
          rec.raw_hours = round4(rec.raw_hours + num(s.raw_hours, 0));
          rec.night_hours = round4(rec.night_hours + num(s.night_hours, 0));
          rec.equivalent_hours = round4(rec.equivalent_hours + num(s.equivalent_hours, 0));
          rec.transport_allowance = round2(rec.transport_allowance + num(s.transport_allowance, 0));
          rec.total_amount = round2(rec.total_amount + num(s.amount, 0));
        }
        const rows = Array.from(map.values()).sort((a, b) => b.total_amount - a.total_amount);
        return this.response({
          rows,
          totals: {
            employees: rows.length,
            raw_hours: round4(rows.reduce((s, r) => s + r.raw_hours, 0)),
            equivalent_hours: round4(rows.reduce((s, r) => s + r.equivalent_hours, 0)),
            total_amount: round2(rows.reduce((s, r) => s + r.total_amount, 0))
          },
          currency: state.company.default_currency
        });
      }

      // GET / POST /v1/settings
      if (method === "GET" && path === "/v1/settings") {
        return this.response({ settings: state.settings.slice().reverse() });
      }
      if (method === "POST" && path === "/v1/settings") {
        if (actor.role !== "system_admin") throw httpError("يتطلب صلاحية مدير النظام.", 403);
        const effectiveFrom = String(body.effectiveFrom || "").slice(0, 10);
        const reason = String(body.reason || "").trim();
        if (!validDate(effectiveFrom)) throw httpError("تاريخ بداية السريان غير صالح.", 400);
        if (!reason) throw httpError("سبب إصدار السياسة إلزامي.", 400);
        const nextVersion = state.settings.reduce((m, s) => Math.max(m, num(s.version_no, 0)), 0) + 1;
        const policy = {
          settings_id: makeId("set"),
          version_no: nextVersion,
          effective_from: effectiveFrom,
          regular_multiplier: Math.max(1, Math.min(5, num(body.regularMultiplier, 1.5))),
          friday_multiplier: Math.max(1, Math.min(5, num(body.fridayMultiplier, 2.0))),
          holiday_multiplier: Math.max(1, Math.min(5, num(body.holidayMultiplier, 2.0))),
          night_multiplier: Math.max(1, Math.min(3, num(body.nightMultiplier, 1.0))),
          night_start: validTime(body.nightStart) ? body.nightStart : "22:00",
          night_end: validTime(body.nightEnd) ? body.nightEnd : "06:00",
          transport_allowance: Math.max(0, num(body.transportAllowance, 0)),
          max_shift_hours: Math.max(1, Math.min(24, num(body.maxShiftHours, 12))),
          max_daily_hours: Math.max(0, num(body.maxDailyHours, 0)),
          max_monthly_hours: Math.max(0, num(body.maxMonthlyHours, 0)),
          require_preapproval: body.requirePreapproval === true || body.requirePreapproval === "true",
          is_active: true,
          reason,
          created_by: actor.displayName,
          created_at: new Date().toISOString()
        };
        state.settings.push(policy);
        this.logAudit(state, actor, "policy_created", { reason, new_value: policy });
        await this.saveState(state);
        return this.response({ setting: policy }, 201);
      }

      // GET / POST /v1/holidays
      if (method === "GET" && path === "/v1/holidays") {
        return this.response({ holidays: state.holidays.slice().reverse() });
      }
      if (method === "POST" && path === "/v1/holidays") {
        if (actor.role !== "system_admin") throw httpError("يتطلب صلاحية مدير النظام.", 403);
        const name = String(body.name || "").trim();
        const startDate = String(body.startDate || "").slice(0, 10);
        const endDate = String(body.endDate || "").slice(0, 10);
        if (!name || !validDate(startDate) || !validDate(endDate) || endDate < startDate) {
          throw httpError("بيانات العطلة الرسمية غير مكتملة أو غير صالحة.", 400);
        }
        const holiday = {
          holiday_id: makeId("hol"),
          name,
          start_date: startDate,
          end_date: endDate,
          department_id: body.departmentId || null,
          notes: String(body.notes || "").trim(),
          is_active: true,
          created_at: new Date().toISOString()
        };
        state.holidays.push(holiday);
        this.logAudit(state, actor, "holiday_created", { new_value: holiday });
        await this.saveState(state);
        return this.response({ holiday }, 201);
      }

      // GET / POST /v1/users
      if (method === "GET" && path === "/v1/users") {
        if (actor.role !== "system_admin") throw httpError("يتطلب صلاحية مدير النظام.", 403);
        return this.response({ users: state.users });
      }
      if (method === "POST" && path === "/v1/users") {
        if (actor.role !== "system_admin") throw httpError("يتطلب صلاحية مدير النظام.", 403);
        const userKey = String(body.email || body.username || body.userKey || "").trim().toLowerCase();
        const fullName = String(body.fullName || body.full_name || userKey).trim();
        const role = String(body.role || "").trim();
        const departmentId = body.departmentId || null;
        if (!userKey || !VALID_ROLES.has(role)) throw httpError("حدد المستخدم والدور الوظيفي بشكل صحيح.", 400);
        if (role === "department_head" && !departmentId) throw httpError("يجب تحديد القسم لرئيس القسم.", 400);

        let target = state.users.find((u) => u.user_key === userKey || (u.email && u.email === userKey));
        if (target) {
          target.full_name = fullName;
          target.role = role;
          target.department_id = role === "department_head" ? departmentId : null;
          target.is_active = body.isActive !== false;
        } else {
          target = {
            user_id: makeId("usr"),
            user_key: userKey,
            email: userKey.includes("@") ? userKey : "",
            full_name: fullName,
            role,
            department_id: role === "department_head" ? departmentId : null,
            is_active: true,
            assigned_at: new Date().toISOString()
          };
          state.users.push(target);
        }
        this.logAudit(state, actor, "user_role_assigned", { new_value: { user_key: userKey, role, department_id: target.department_id } });
        await this.saveState(state);
        return this.response({ user: target });
      }

      // GET / POST /v1/requests
      if (method === "GET" && path === "/v1/requests") {
        let list = state.requests.slice();
        if (actor.role === "department_head" && actor.department_id) {
          list = list.filter((r) => r.department_id === actor.department_id);
        }
        return this.response({ requests: list });
      }
      if (method === "POST" && path === "/v1/requests") {
        if (!["department_head", "system_admin"].includes(actor.role)) throw httpError("غير مصرح.", 403);
        const emp = state.employees.find((e) => e.employee_id === body.employeeId);
        if (!emp) throw httpError("الموظف غير موجود.", 404);
        const startMs = parseLocalDateTime(body.startLocal);
        const endMs = parseLocalDateTime(body.endLocal);
        if (endMs <= startMs) throw httpError("فترة التكليف غير صالحة.", 400);
        const dept = state.departments.find((d) => d.department_id === emp.department_id);
        const reqItem = {
          request_id: makeId("req"),
          employee_id: emp.employee_id,
          employee_no: emp.employee_no,
          full_name: emp.full_name,
          department_id: emp.department_id,
          department_name: dept ? dept.name : "—",
          requested_start: body.startLocal,
          requested_end: body.endLocal,
          purpose: String(body.purpose || "").trim(),
          justification: String(body.justification || "").trim(),
          estimated_hours: round2((endMs - startMs) / 3600000),
          status: "pending",
          requested_by: actor.displayName,
          created_at: new Date().toISOString()
        };
        if (!reqItem.purpose || !reqItem.justification) throw httpError("غرض ومبرر التكليف مطلوبان.", 400);
        state.requests.unshift(reqItem);
        this.logAudit(state, actor, "request_created", { new_value: reqItem });
        await this.saveState(state);
        return this.response({ request: reqItem }, 201);
      }

      const reqReviewMatch = path.match(/^\/v1\/requests\/([^/]+)\/review$/);
      if (method === "POST" && reqReviewMatch) {
        if (!["admin_affairs", "system_admin"].includes(actor.role)) throw httpError("غير مصرح.", 403);
        const reqId = decodeURIComponent(reqReviewMatch[1]);
        const item = state.requests.find((r) => r.request_id === reqId);
        if (!item || item.status !== "pending") throw httpError("الطلب غير موجود أو تمت مراجعته.", 404);
        const decision = body.action === "approve" ? "approved" : "rejected";
        if (decision === "rejected" && !String(body.reason || "").trim()) throw httpError("سبب الرفض إلزامي.", 400);
        item.status = decision;
        item.review_reason = String(body.reason || "").trim();
        item.reviewed_by = actor.displayName;
        item.reviewed_at = new Date().toISOString();
        this.logAudit(state, actor, "request_" + decision, { reason: item.review_reason, new_value: { request_id: reqId } });
        await this.saveState(state);
        return this.response({ request: item });
      }

      // GET /v1/audit or /v1/audit-logs
      if (method === "GET" && (path === "/v1/audit" || path === "/v1/audit-logs")) {
        if (!["auditor", "system_admin"].includes(actor.role)) throw httpError("سجل التدقيق متاح لمراجع الحسابات ومدير النظام فقط.", 403);
        return this.response({ logs: state.audit.slice(0, 300) });
      }

      if (mutated) await this.saveState(state);
      return this.response({ error: { message: "المسار غير موجود: " + path } }, 404);
    } catch (err) {
      return this.response(
        { error: { message: err.message || "حدث خطأ غير متوقع.", conflict: err.conflict || null } },
        err.status || 500
      );
    }
  }
}
