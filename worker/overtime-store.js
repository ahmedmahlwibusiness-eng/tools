/* Central, SQLite-backed Durable Object store for overtime workspaces and approvals. */
const PREFIX = "overtime:workspace:";
const SUMMARY_PREFIX = "overtime:summary:";
const MAX_WORKSPACE_BYTES = 1800000;

function summarizeWorkspace(workspace) {
  const company = workspace && workspace.company || {};
  return {
    id: String(workspace && workspace.id || ""),
    company: { name: String(company.name || ""), branch: String(company.branch || "") },
    revision: Number(workspace && workspace.revision || 1),
    createdAt: String(workspace && workspace.createdAt || ""),
    updatedAt: String(workspace && workspace.updatedAt || ""),
    employeeCount: Array.isArray(workspace && workspace.employees) ? workspace.employees.length : 0,
    entryCount: Array.isArray(workspace && workspace.entries) ? workspace.entries.length : 0,
    assignmentCount: Array.isArray(workspace && workspace.assignments) ? workspace.assignments.length : 0,
    assignmentGroupCount: Array.isArray(workspace && workspace.assignmentGroups) ? workspace.assignmentGroups.length : 0,
    deletedEntryCount: Array.isArray(workspace && workspace.deletedEntries) ? workspace.deletedEntries.length : 0
  };
}

function response(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
  });
}
function clone(value) { return JSON.parse(JSON.stringify(value)); }
function validId(value) { return /^[A-Za-z0-9_-]{1,100}$/.test(String(value || "")); }
function actorName(actor) { return String(actor && actor.name || actor && actor.email || "مستخدم").slice(0, 100); }
function audit(record, action, actor, details = "") {
  record.events = Array.isArray(record.events) ? record.events : [];
  record.events.push({
    action,
    at: new Date().toISOString(),
    actorKey: String(actor && actor.key || "").slice(0, 180),
    actorName: actorName(actor),
    details: String(details || "").slice(0, 400)
  });
  if (record.events.length > 200) record.events = record.events.slice(-200);
}
function workspaceSize(workspace) {
  return new TextEncoder().encode(JSON.stringify(workspace)).byteLength;
}
export function validateAssignmentGroupStartDates(previousGroups, nextGroups) {
  const previous = new Map((Array.isArray(previousGroups) ? previousGroups : [])
    .map(group => [String(group.id || ""), group]));
  const next = Array.isArray(nextGroups) ? nextGroups : [];
  for (const group of next) {
    const id = String(group.id || ""), old = previous.get(id);
    const conflict = next.some(other =>
      String(other.id || "") !== id && String(other.fromDate || "") === String(group.fromDate || "")
    );
    if (!old && conflict) {
      throw Object.assign(new Error("يوجد تكليف رئيسي منشأ مسبقاً بتاريخ البداية هذا. افتح التكليف الموجود لإضافة الإدارات أو الملحقات، أو اختر تاريخ بداية مختلفاً."), { status: 409 });
    }
    if (old && String(group.fromDate || "") !== String(old.fromDate || "") && conflict) {
      throw Object.assign(new Error("لا يمكن تغيير تاريخ بداية التكليف إلى تاريخ مستخدم في تكليف رئيسي آخر."), { status: 409 });
    }
  }
  return true;
}
export function validateAssignmentTabRemovals(previousGroup, nextGroup, previousAssignments = [], nextAssignments = [], previousEntries = []) {
  const oldIds = Array.isArray(previousGroup && previousGroup.tabIds) ? previousGroup.tabIds : [];
  const newIds = new Set(Array.isArray(nextGroup && nextGroup.tabIds) ? nextGroup.tabIds : []);
  const removedIds = oldIds.filter(id => !newIds.has(id));
  if (!removedIds.length) {
    const oldDepartments = Array.isArray(previousGroup && previousGroup.departments) ? previousGroup.departments : [];
    const newDepartments = Array.isArray(nextGroup && nextGroup.departments) ? nextGroup.departments : [];
    if (oldDepartments.some(value => !newDepartments.some(next => String(next).trim() === String(value).trim()))) {
      throw Object.assign(new Error("لا يمكن حذف اسم إدارة من التكليف دون إزالة تبويبها الفارغ أولاً."), { status: 409 });
    }
    return true;
  }
  const oldTabs = removedIds.map(id => previousAssignments.find(tab => String(tab.id) === String(id))).filter(Boolean);
  if (oldTabs.length !== removedIds.length || removedIds.some(id => nextAssignments.some(tab => String(tab.id) === String(id)))) {
    throw Object.assign(new Error("تعذّر التحقق من تبويبات الإدارات المراد إزالتها."), { status: 409 });
  }
  for (const tab of oldTabs) {
    if ((tab.workflowStatus || "draft") !== "draft" ||
        (Array.isArray(tab.employeeReviews) && tab.employeeReviews.length > 0) ||
        (Array.isArray(tab.reviewHistory) && tab.reviewHistory.length > 0) ||
        previousEntries.some(entry => String(entry.assignmentId) === String(tab.id))) {
      throw Object.assign(new Error("لا يمكن إزالة إدارة مرتبطة بموظف محدد أو بسجل ساعات أو بمراجعة. احتفظ بالتبويب ضمن التكليف."), { status: 409 });
    }
  }
  const oldDepartments = Array.isArray(previousGroup && previousGroup.departments) ? previousGroup.departments : [];
  const newDepartments = Array.isArray(nextGroup && nextGroup.departments) ? nextGroup.departments : [];
  const remainingTabs = (Array.isArray(nextGroup && nextGroup.tabIds) ? nextGroup.tabIds : [])
    .map(id => nextAssignments.find(tab => String(tab.id) === String(id))).filter(Boolean);
  for (const department of oldDepartments) {
    if (newDepartments.some(value => String(value).trim() === String(department).trim())) continue;
    const removedThisDepartment = oldTabs.some(tab => String(tab.department || "").trim() === String(department).trim());
    const stillHasTab = remainingTabs.some(tab => String(tab.department || "").trim() === String(department).trim());
    if (!removedThisDepartment || stillHasTab) {
      throw Object.assign(new Error("لا يمكن إزالة اسم إدارة قبل إزالة تبويبها الفارغ، أو أثناء وجود تبويب آخر تابع لها."), { status: 409 });
    }
  }
  return true;
}

export function deriveAssignmentWorkflowStatus(reviews) {
  const list = Array.isArray(reviews) ? reviews : [];
  if (list.some(item => item && item.status === "changes_requested")) return "needs_changes";
  if (list.length && list.every(item => item && item.status === "approved")) return "approved";
  return "pending_review";
}
function pushAssignmentReviewEvent(assignment, review, action, actor, comment, now) {
  const event = {
    action,
    actionLabel: action === "approved" ? "تم اعتماد الموظف"
      : action === "changes_requested" ? "أعيد للتعديل"
      : action === "resubmitted" ? "أعيد الإرسال للمراجعة"
      : action === "submitted" ? "أرسل للمراجعة" : "تحديث المراجعة",
    comment: String(comment || "").slice(0, 500),
    at: now,
    actorName: actorName(actor)
  };
  review.history = Array.isArray(review.history) ? review.history : [];
  review.history.push(event);
  if (review.history.length > 100) review.history = review.history.slice(-100);
  assignment.reviewHistory = Array.isArray(assignment.reviewHistory) ? assignment.reviewHistory : [];
  assignment.reviewHistory.push({ ...event, employeeId: review.employeeId });
  if (assignment.reviewHistory.length > 200) assignment.reviewHistory = assignment.reviewHistory.slice(-200);
}
function filterPeriod(entry, input) {
  const date = String(entry && entry.date || "");
  const from = String(input.from || "");
  const to = String(input.to || "");
  const currency = String(input.currency || "");
  return (!from || date >= from + "-01") &&
    (!to || date <= to + "-31") &&
    (!currency || entry.currency === currency);
}

export class OvertimeStore {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
  }

  async persistWorkspace(key, workspace) {
    await this.persistWorkspace(key, workspace);
    await this.ctx.storage.put(SUMMARY_PREFIX + workspace.id, summarizeWorkspace(workspace));
  }

  async fetch(request) {
    if (request.method !== "POST") return response({ error: "Method not allowed" }, 405);
    let input;
    try { input = await request.json(); }
    catch { return response({ error: "تعذّر قراءة بيانات الطلب." }, 400); }
    try {
      const command = String(input.command || "");
      if (command === "list-summaries") {
        let summaries = await this.ctx.storage.list({ prefix: SUMMARY_PREFIX, limit: 500 });
        if (summaries.size === 0) {
          const legacyRows = await this.ctx.storage.list({ prefix: PREFIX, limit: 500 });
          for (const workspace of legacyRows.values()) {
            if (workspace && validId(workspace.id)) {
              await this.ctx.storage.put(SUMMARY_PREFIX + workspace.id, summarizeWorkspace(workspace));
            }
          }
          summaries = await this.ctx.storage.list({ prefix: SUMMARY_PREFIX, limit: 500 });
        }
        const workspaces = Array.from(summaries.values()).sort((a, b) =>
          String(a.company && a.company.name || "").localeCompare(String(b.company && b.company.name || ""), "ar")
        );
        return response({ ok: true, workspaces });
      }
      if (command === "list") {
        const rows = await this.ctx.storage.list({ prefix: PREFIX, limit: 500 });
        const workspaces = Array.from(rows.values()).sort((a, b) =>
          String(a.company && a.company.name || "").localeCompare(String(b.company && b.company.name || ""), "ar")
        );
        return response({ ok: true, workspaces });
      }
      if (command === "get") {
        const id = String(input.id || "");
        if (!validId(id)) return response({ error: "معرّف مساحة العمل غير صالح." }, 400);
        const workspace = await this.ctx.storage.get(PREFIX + id);
        return workspace ? response({ ok: true, workspace }) : response({ error: "مساحة العمل غير موجودة." }, 404);
      }
      if (command === "reset-workspace") {
        const id = String(input.id || "");
        const actor = input.actor || {};
        const confirmedName = String(input.confirmCompanyName || "").trim();
        if (!validId(id) || !String(actor.key || "") || !confirmedName) {
          return response({ error: "بيانات طلب تصفير الشركة غير مكتملة." }, 400);
        }
        const result = await this.ctx.storage.transaction(async () => {
          const key = PREFIX + id;
          const previous = await this.ctx.storage.get(key);
          if (!previous) return { status: 404, error: "الشركة المحددة غير موجودة في قاعدة البيانات." };
          const actualRevision = Number(previous.revision || 1);
          if (Number(input.expectedRevision) !== actualRevision) {
            return { status: 409, error: "تغيرت بيانات الشركة منذ فتح نافذة التصفير. حدّث البيانات وراجع الأعداد قبل المحاولة مجدداً." };
          }
          const existingName = String(previous.company && previous.company.name || "").trim();
          if (!existingName || confirmedName !== existingName) {
            return { status: 400, error: "اسم الشركة المكتوب لا يطابق اسم الشركة المحددة. لم يتم حذف أي بيانات." };
          }
          const counts = {
            entries: Array.isArray(previous.entries) ? previous.entries.length : 0,
            assignments: Array.isArray(previous.assignments) ? previous.assignments.length : 0,
            assignmentGroups: Array.isArray(previous.assignmentGroups) ? previous.assignmentGroups.length : 0
          };
          const preserved = {
            employees: Array.isArray(previous.employees) ? previous.employees.length : 0,
            deletedEntries: Array.isArray(previous.deletedEntries) ? previous.deletedEntries.length : 0,
            systemEvents: Array.isArray(previous.systemEvents) ? previous.systemEvents.length : 0
          };
          const now = new Date().toISOString();
          // Start from the complete saved workspace. Only the active overtime work registers are cleared.
          // The employee master, employee histories, archived records, company profile, settings,
          // audit history, and any future workspace settings remain untouched.
          const reset = clone(previous);
          reset.entries = [];
          reset.assignments = [];
          reset.assignmentGroups = [];
          const resetEvent = {
            action: "workspace_reset",
            at: now,
            actorKey: String(actor.key).slice(0, 180),
            actorName: actorName(actor),
            details: "تم تصفير سجلات العمل الإضافي والتكليفات التشغيلية للشركة " + existingName +
              ". تم الاحتفاظ بقاعدة الموظفين وتاريخ الموظفين والسجلات المؤرشفة وسجل العمليات وملف الشركة والهوية وقواعد الاحتساب. " +
              "الأعداد التي تم تصفيرها: " + JSON.stringify(counts) + "."
          };
          reset.systemEvents = (Array.isArray(previous.systemEvents) ? previous.systemEvents.slice() : [])
            .concat([resetEvent]);
          reset.id = id;
          reset.revision = actualRevision + 1;
          reset.updatedAt = now;
          reset.updatedByKey = String(actor.key).slice(0, 180);
          reset.updatedBy = actorName(actor);
          if (workspaceSize(reset) > MAX_WORKSPACE_BYTES) {
            return { status: 413, error: "تعذّر حفظ حالة التصفير الآمنة داخل قاعدة البيانات." };
          }
          await this.persistWorkspace(key, reset);
          return { status: 200, workspace: reset, cleared: counts, preserved: preserved };
        });
        return result.workspace
          ? response({ ok: true, workspace: result.workspace, cleared: result.cleared, preserved: result.preserved })
          : response({ error: result.error }, result.status);
      }
      if (command === "restore-from-excel") {
        const workspace = input.workspace && typeof input.workspace === "object" ? clone(input.workspace) : null;
        const actor = input.actor || {};
        const id = String(input.id || "");
        if (!workspace || !validId(id) || workspace.id !== id || !String(actor.key || "")) {
          return response({ error: "بيانات استعادة Excel غير صالحة أو أن معرّف الشركة لا يطابق الملف." }, 400);
        }
        const result = await this.ctx.storage.transaction(async () => {
          const key = PREFIX + id;
          const previous = await this.ctx.storage.get(key);
          const expected = Number(input.expectedRevision || 0);
          const actual = Number(previous && previous.revision || 0);
          if (expected !== actual) {
            return { status: 409, error: "تغيرت بيانات الشركة منذ فتح ملف الاستعادة. حدّث البيانات وأعد المحاولة قبل استبدالها." };
          }
          const now = new Date().toISOString();
          const restored = clone(workspace);
          const priorEvents = Array.isArray(previous && previous.systemEvents) ? previous.systemEvents : [];
          const importedEvents = Array.isArray(restored.systemEvents) ? restored.systemEvents : [];
          const known = new Set();
          const systemEvents = [];
          for (const event of priorEvents.concat(importedEvents)) {
            const signature = [event.action, event.at, event.actorKey, event.details].map(value => String(value || "")).join("|");
            if (known.has(signature)) continue;
            known.add(signature);
            systemEvents.push(event);
          }
          systemEvents.push({
            action: "restored_from_excel",
            at: now,
            actorKey: String(actor.key).slice(0, 180),
            actorName: actorName(actor),
            details: "استعادة نسخة Excel كاملة. تاريخ إنشاء النسخة: " +
              String(input.backupExportedAt || "غير محدد").slice(0, 40) +
              "؛ اسم الملف: " + String(input.backupFileName || "نسخة Excel").replace(/[\\r\\n\\0]/g, " ").slice(0, 100) +
              "؛ رقم الإصدار السابق في قاعدة البيانات: " + actual + "."
          });
          restored.systemEvents = systemEvents.slice(-300);
          restored.id = id;
          restored.revision = actual + 1;
          restored.createdAt = String(previous && previous.createdAt || restored.createdAt || now);
          restored.createdByKey = String(previous && previous.createdByKey || restored.createdByKey || actor.key).slice(0, 180);
          restored.createdBy = String(previous && previous.createdBy || restored.createdBy || actorName(actor)).slice(0, 100);
          restored.updatedAt = now;
          restored.updatedByKey = String(actor.key).slice(0, 180);
          restored.updatedBy = actorName(actor);
          if (!Array.isArray(restored.deletedEntries)) restored.deletedEntries = [];
          if (!Array.isArray(restored.entries)) restored.entries = [];
          if (!Array.isArray(restored.employees) || !Array.isArray(restored.assignments) ||
              !Array.isArray(restored.assignmentGroups)) {
            return { status: 400, error: "ملف Excel لا يحتوي على جميع جداول الاستعادة المطلوبة." };
          }
          if (workspaceSize(restored) > MAX_WORKSPACE_BYTES) {
            return { status: 413, error: "حجم البيانات بعد الاستعادة يتجاوز حد قاعدة البيانات. قلّل حجم الشعار أو أرشف السجلات القديمة." };
          }
          await this.persistWorkspace(key, restored);
          return { status: 200, workspace: restored, restored: true, created: !previous };
        });
        return result.workspace
          ? response({ ok: true, workspace: result.workspace, restored: true, created: result.created })
          : response({ error: result.error }, result.status);
      }
      if (command === "create") {
        const workspace = input.workspace && typeof input.workspace === "object" ? clone(input.workspace) : null;
        const actor = input.actor || {};
        if (!workspace || !validId(workspace.id) || !String(actor.key || "")) {
          return response({ error: "بيانات مساحة العمل أو منشئها غير صالحة." }, 400);
        }
        const now = new Date().toISOString();
        workspace.revision = 1;
        workspace.createdAt = workspace.createdAt || now;
        workspace.updatedAt = now;
        workspace.createdByKey = String(actor.key).slice(0, 180);
        workspace.createdBy = actorName(actor);
        workspace.updatedByKey = String(actor.key).slice(0, 180);
        workspace.updatedBy = actorName(actor);
        workspace.systemEvents = [{
          action: "workspace_created", at: now,
          actorKey: String(actor.key).slice(0, 180), actorName: actorName(actor),
          details: "إنشاء مساحة عمل جديدة للشركة."
        }];
        workspace.deletedEntries = [];
        workspace.entries = Array.isArray(workspace.entries) ? workspace.entries : [];
        workspace.entries = workspace.entries.map(entry => {
          const record = { ...entry };
          record.status = input.legacyImport === true ? "draft" : "pending_hours";
          record.createdByKey = String(actor.key).slice(0, 180);
          record.createdBy = actorName(actor);
          record.createdAt = record.createdAt || now;
          record.submittedAt = input.legacyImport === true ? "" : now;
          record.events = Array.isArray(record.events) ? record.events : [];
          audit(record, input.legacyImport === true ? "imported_legacy" : "submitted_for_hours_approval", actor,
            input.legacyImport === true ? "استيراد من نسخة محلية؛ يتطلب الإرسال للمراجعة." : "إرسال سجل جديد للمراجعة.");
          return record;
        });
        if (workspaceSize(workspace) > MAX_WORKSPACE_BYTES) return response({ error: "حجم مساحة العمل يتجاوز الحد الآمن للتخزين المركزي. قلّل حجم الشعار أو أرشف السجلات القديمة." }, 413);
        const created = await this.ctx.storage.transaction(async () => {
          const key = PREFIX + workspace.id;
          if (await this.ctx.storage.get(key)) return false;
          await this.persistWorkspace(key, workspace);
          return true;
        });
        return created ? response({ ok: true, workspace }, 201) : response({ error: "معرّف مساحة العمل مستخدم بالفعل." }, 409);
      }
      if (command === "save") {
        const workspace = input.workspace && typeof input.workspace === "object" ? clone(input.workspace) : null;
        const actor = input.actor || {};
        if (!workspace || !validId(workspace.id) || !String(actor.key || "")) {
          return response({ error: "بيانات مساحة العمل غير صالحة." }, 400);
        }
        const result = await this.ctx.storage.transaction(async () => {
          const key = PREFIX + workspace.id;
          const previous = await this.ctx.storage.get(key);
          if (!previous) return { status: 404, error: "مساحة العمل غير موجودة." };
          if (Number(input.expectedRevision) !== Number(previous.revision || 1)) {
            return { status: 409, error: "تم تعديل مساحة العمل من مستخدم آخر. حدّث البيانات ثم أعد المحاولة.", workspace: previous };
          }
          const now = new Date().toISOString();
          const oldEntries = new Map((previous.entries || []).map(entry => [String(entry.id), entry]));
          const incomingEntries = Array.isArray(workspace.entries) ? workspace.entries : [];
          const incomingIds = new Set(incomingEntries.map(entry => String(entry && entry.id || "")));
          const deletedEntries = Array.isArray(previous.deletedEntries) ? previous.deletedEntries.slice() : [];
          for (const [entryId, oldRecord] of oldEntries) {
            if (!incomingIds.has(entryId)) {
              const archived = clone(oldRecord);
              audit(archived, "deleted", actor, "حذف سجل عمل إضافي غير معتمد.");
              deletedEntries.push({
                ...archived,
                deletedAt: now,
                deletedBy: { key: String(actor.key).slice(0, 180), name: actorName(actor) }
              });
            }
          }
          workspace.deletedEntries = deletedEntries.slice(-500);
          workspace.entries = incomingEntries.map(entry => {
            const record = { ...entry };
            const old = oldEntries.get(String(record.id));
            if (!old) {
              const parentAssignment = (workspace.assignments || []).find(item => item.id === record.assignmentId);
              const remainsDraft = parentAssignment && ["draft", "needs_changes"].includes(parentAssignment.workflowStatus || "draft");
              record.status = remainsDraft ? "draft" : "pending_hours";
              record.createdByKey = String(actor.key).slice(0, 180);
              record.createdBy = actorName(actor);
              record.createdAt = now;
              record.submittedAt = remainsDraft ? "" : now;
              record.events = [];
              audit(record, remainsDraft ? "assignment_draft_saved" : "submitted_for_hours_approval", actor,
                remainsDraft ? "حفظ يوم ضمن مسودة تكليف." : "إرسال سجل جديد للمراجعة.");
              return record;
            }
            record.status = old.status || "pending_hours";
            record.createdByKey = old.createdByKey || "";
            record.createdBy = old.createdBy || "";
            record.createdAt = old.createdAt || now;
            record.events = Array.isArray(old.events) ? old.events : [];
            record.hoursApprovedBy = old.hoursApprovedBy || null;
            record.hoursApprovedAt = old.hoursApprovedAt || "";
            record.payrollApprovedBy = old.payrollApprovedBy || null;
            record.payrollApprovedAt = old.payrollApprovedAt || "";
            record.payrollBatchId = old.payrollBatchId || "";
            record.rejectionReason = old.rejectionReason || "";
            record.rejectedBy = old.rejectedBy || null;
            record.rejectedAt = old.rejectedAt || "";
            const changed = ["employeeId","employeeCode","employeeName","employeeJob","employeeKind","employeeDailyWage","department","date","start","end","breakMinutes","type","regularHours","hours","hourlyRate","factor","amount","currency","limitExceeded","limit","note","assignmentId","assignmentNumber","assignmentDepartment","originalCostCenter","assignedCostCenter","isSummoned","summonFromCostCenter","transportAmount","transportCurrency","specialDay","specialLabel","typeLabel"]
              .some(field => JSON.stringify(record[field]) !== JSON.stringify(old[field]));
            if (changed) audit(record, "edited", actor, "تعديل بيانات السجل.");
            return record;
          });
          workspace.createdAt = previous.createdAt || workspace.createdAt || now;
          workspace.createdByKey = previous.createdByKey || "";
          workspace.createdBy = previous.createdBy || "";
          workspace.revision = Number(previous.revision || 1) + 1;
          workspace.updatedAt = now;
          workspace.updatedByKey = String(actor.key).slice(0, 180);
          workspace.updatedBy = actorName(actor);
          const systemEvents = Array.isArray(previous.systemEvents) ? previous.systemEvents.slice(-299) : [];
          systemEvents.push({
            action: "workspace_saved", at: now,
            actorKey: String(actor.key).slice(0, 180), actorName: actorName(actor),
            details: "حفظ تحديثات بيانات الشركة وإعداداتها. رقم المراجعة الجديد: " + workspace.revision + "."
          });
          workspace.systemEvents = systemEvents.slice(-300);
          if (workspaceSize(workspace) > MAX_WORKSPACE_BYTES) return { status: 413, error: "حجم مساحة العمل يتجاوز الحد الآمن للتخزين المركزي." };
          await this.persistWorkspace(key, workspace);
          return { status: 200, workspace };
        });
        return result.error
          ? response({ error: result.error, ...(result.workspace ? { workspace: result.workspace } : {}) }, result.status)
          : response({ ok: true, workspace: result.workspace }, result.status);
      }
      if (command === "append-assignment-day") {
        const id = String(input.id || ""), assignmentId = String(input.assignmentId || "");
        const date = String(input.date || ""), actor = input.actor || {};
        const incoming = Array.isArray(input.entries) ? input.entries : [];
        if (!validId(id) || !validId(assignmentId) || !String(actor.key || "") ||
            !/^\\d{4}-\\d{2}-\\d{2}$/.test(date) || incoming.length < 1 || incoming.length > 200) {
          return response({ error: "بيانات حفظ يوم العمل غير مكتملة أو تتجاوز العدد المسموح." }, 400);
        }
        const result = await this.ctx.storage.transaction(async () => {
          const key = PREFIX + id, workspace = await this.ctx.storage.get(key);
          if (!workspace) return { status: 404, error: "مساحة العمل غير موجودة." };
          if (Number(input.expectedRevision) !== Number(workspace.revision || 1)) {
            return { status: 409, error: "تغيرت بيانات الشركة من مستخدم آخر. حدّث البيانات قبل حفظ يوم العمل.", revision: Number(workspace.revision || 1) };
          }
          const assignment = (workspace.assignments || []).find(item => String(item.id) === assignmentId);
          if (!assignment) return { status: 404, error: "تبويب الإدارة غير موجود في قاعدة البيانات." };
          const workflowStatus = String(assignment.workflowStatus || "draft");
          if (!["draft", "needs_changes"].includes(workflowStatus)) {
            return { status: 409, error: "لا يمكن إضافة يوم عمل بعد إرسال التبويب للمراجعة أو اعتماده." };
          }
          if (date < String(assignment.fromDate || "") || date > String(assignment.toDate || "")) {
            return { status: 400, error: "تاريخ اليوم خارج فترة التكليف المحفوظة." };
          }
          const employees = Array.isArray(workspace.employees) ? workspace.employees : [];
          const records = Array.isArray(workspace.entries) ? workspace.entries : [];
          const ids = new Set(records.map(record => String(record.id || "")));
          const batchIds = new Set();
          const batchEmployeeDates = new Set();
          const added = [];
          const dayStart = Date.parse(date + "T00:00:00Z");
          function interval(record) {
            const start = String(record.start || ""), end = String(record.end || "");
            if (!/^([01]\\d|2[0-3]):[0-5]\\d$/.test(start) || !/^([01]\\d|2[0-3]):[0-5]\\d$/.test(end)) return null;
            const from = dayStart + (Number(start.slice(0, 2)) * 60 + Number(start.slice(3, 5))) * 60000;
            let to = dayStart + (Number(end.slice(0, 2)) * 60 + Number(end.slice(3, 5))) * 60000;
            if (to <= from) to += 86400000;
            return { from, to };
          }
          for (const raw of incoming) {
            const record = raw && typeof raw === "object" ? { ...raw } : null;
            if (!record || !validId(record.id) || ids.has(String(record.id)) || batchIds.has(String(record.id)) ||
                String(record.assignmentId || "") !== assignmentId || String(record.date || "") !== date) {
              return { status: 400, error: "يوجد سجل يوم غير صالح أو مكرر؛ لم يتم حفظ أي موظف." };
            }
            const employeeId = String(record.employeeId || "");
            const employee = employees.find(item => String(item.id) === employeeId);
            if (!employee) return { status: 400, error: "أحد الموظفين لم يعد موجوداً في قاعدة الموظفين. حدّث البيانات ثم أعد المحاولة." };
            if (workflowStatus === "needs_changes") {
              const review = (assignment.employeeReviews || []).find(item => String(item.employeeId) === employeeId);
              if (!review || review.status !== "changes_requested") {
                return { status: 409, error: "يمكن تعديل الموظفين الذين أعيدوا للتصحيح فقط في هذا التبويب." };
              }
            }
            const pair = employeeId + "|" + date + "|" + assignmentId;
            if (batchEmployeeDates.has(pair) || records.some(item =>
              String(item.employeeId) === employeeId && String(item.date) === date &&
              String(item.assignmentId) === assignmentId && !item.voidedAt && item.status !== "voided"
            )) {
              return { status: 409, error: "الموظف " + String(employee.name || "") + " مسجل مسبقاً في هذا اليوم ضمن الإدارة نفسها." };
            }
            const fresh = interval(record);
            if (!fresh) return { status: 400, error: "وقت بداية أو نهاية العمل غير صحيح." };
            const hasOverlap = records.some(item => {
              if (String(item.employeeId) !== employeeId || item.voidedAt || item.status === "voided") return false;
              const oldDate = String(item.date || "");
              if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(oldDate)) return false;
              const oldDayStart = Date.parse(oldDate + "T00:00:00Z");
              const oldStart = String(item.start || ""), oldEnd = String(item.end || "");
              if (!/^([01]\\d|2[0-3]):[0-5]\\d$/.test(oldStart) || !/^([01]\\d|2[0-3]):[0-5]\\d$/.test(oldEnd)) return false;
              const from = oldDayStart + (Number(oldStart.slice(0, 2)) * 60 + Number(oldStart.slice(3, 5))) * 60000;
              let to = oldDayStart + (Number(oldEnd.slice(0, 2)) * 60 + Number(oldEnd.slice(3, 5))) * 60000;
              if (to <= from) to += 86400000;
              return fresh.from < to && fresh.to > from;
            }) || added.some(item => {
              if (String(item.employeeId) !== employeeId) return false;
              const old = interval(item);
              return !!old && fresh.from < old.to && fresh.to > old.from;
            });
            if (hasOverlap) return { status: 409, error: "يوجد تداخل زمني مسجل للموظف " + String(employee.name || "") + "." };
            batchIds.add(String(record.id));
            batchEmployeeDates.add(pair);
            record.status = "draft";
            record.createdByKey = String(actor.key).slice(0, 180);
            record.createdBy = actorName(actor);
            record.createdAt = new Date().toISOString();
            record.submittedAt = "";
            record.events = [];
            audit(record, "assignment_draft_saved", actor, "حفظ يوم ضمن مسودة تكليف.");
            added.push(record);
          }
          records.push(...added);
          records.sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")) || String(a.start || "").localeCompare(String(b.start || "")));
          const now = new Date().toISOString();
          workspace.revision = Number(workspace.revision || 1) + 1;
          workspace.updatedAt = now;
          workspace.updatedByKey = String(actor.key).slice(0, 180);
          workspace.updatedBy = actorName(actor);
          const systemEvents = Array.isArray(workspace.systemEvents) ? workspace.systemEvents.slice(-299) : [];
          systemEvents.push({
            action: "assignment_day_saved", at: now,
            actorKey: String(actor.key).slice(0, 180), actorName: actorName(actor),
            details: "حفظ " + added.length + " سجلات ليوم " + date + " ضمن التبويب " + String(assignment.number || assignmentId) + "."
          });
          workspace.systemEvents = systemEvents.slice(-300);
          if (workspaceSize(workspace) > MAX_WORKSPACE_BYTES) return { status: 413, error: "حجم مساحة العمل يتجاوز الحد الآمن للتخزين المركزي. لم يتم حفظ يوم العمل." };
          await this.persistWorkspace(key, workspace);
          return { status: 200, entries: added, revision: workspace.revision, updatedAt: now };
        });
        return result.status === 200
          ? response({ ok: true, entries: result.entries, revision: result.revision, updatedAt: result.updatedAt })
          : response({ error: result.error, revision: result.revision || null }, result.status);
      }
      if (command === "assignment-groups-merge-duplicates") {
        const id = String(input.id || ""), actor = input.actor || {};
        if (!validId(id) || !String(actor.key || "")) return response({ error: "بيانات معالجة التكليفات غير صالحة." }, 400);
        const result = await this.ctx.storage.transaction(async () => {
          const key = PREFIX + id, workspace = await this.ctx.storage.get(key);
          if (!workspace) return { status: 404, error: "مساحة العمل غير موجودة." };
          const groups = Array.isArray(workspace.assignmentGroups) ? workspace.assignmentGroups : [];
          const assignments = Array.isArray(workspace.assignments) ? workspace.assignments : [];
          const byDate = new Map();
          groups.forEach(group => {
            const date = String(group.fromDate || "");
            if (!byDate.has(date)) byDate.set(date, []);
            byDate.get(date).push(group);
          });
          const duplicateSets = Array.from(byDate.entries()).filter(([, items]) => items.length > 1);
          if (!duplicateSets.length) return { status: 409, error: "لا توجد تكليفات رئيسية مكررة تحتاج إلى معالجة." };
          for (const [, items] of duplicateSets) {
            const ordered = items.slice().sort((a, b) => {
              const time = String(a.createdAt || "").localeCompare(String(b.createdAt || ""));
              return time || String(a.number || "").localeCompare(String(b.number || ""), "en", { numeric: true });
            });
            const canonicalId = ordered[0].id;
            const mergedTabIds = new Set();
            const mergedDepartments = new Set();
            for (const group of items) {
              for (const value of group.departments || []) {
                const department = String(value || "").trim();
                if (department) mergedDepartments.add(department);
              }
              for (const tabId of group.tabIds || []) {
                const tab = assignments.find(item => item.id === tabId);
                if (!tab || (tab.masterAssignmentId && tab.masterAssignmentId !== group.id)) {
                  return { status: 409, error: "تعذّر ضم التبويب " + tabId + " لأن ارتباطه بالتكليف القديم غير سليم. لم تُحفظ أي تغييرات." };
                }
                mergedTabIds.add(tabId);
                const department = String(tab.department || "").trim();
                if (department) mergedDepartments.add(department);
              }
            }
            if (mergedTabIds.size > 200 || mergedDepartments.size > 80) {
              return { status: 413, error: "تجاوز الدمج الحد الآمن لعدد التبويبات أو الإدارات. قسّم المعالجة إلى مجموعات أصغر قبل المتابعة." };
            }
            if (!ordered.some(group => group.id === canonicalId)) {
              return { status: 409, error: "تعذّر تحديد التكليف الرئيسي الذي سيحتفظ بالتبويبات." };
            }
          }
          const now = new Date().toISOString();
          const removedIds = new Set();
          const merged = [];
          for (const [date, items] of duplicateSets) {
            const ordered = items.slice().sort((a, b) => {
              const time = String(a.createdAt || "").localeCompare(String(b.createdAt || ""));
              return time || String(a.number || "").localeCompare(String(b.number || ""), "en", { numeric: true });
            });
            const master = ordered[0];
            master.tabIds = Array.isArray(master.tabIds) ? master.tabIds : [];
            master.departments = Array.isArray(master.departments) ? master.departments : [];
            master.reviewHistory = Array.isArray(master.reviewHistory) ? master.reviewHistory : [];
            master.mergedFrom = Array.isArray(master.mergedFrom) ? master.mergedFrom : [];
            const tabIds = new Set(master.tabIds);
            const departments = new Set(master.departments.map(value => String(value || "").trim()).filter(Boolean));
            const sourceNumbers = [];
            for (const source of ordered.slice(1)) {
              sourceNumbers.push(String(source.number || source.id));
              master.mergedFrom.push(String(source.number || source.id));
              (source.departments || []).forEach(value => {
                const department = String(value || "").trim();
                if (department) departments.add(department);
              });
              (source.tabIds || []).forEach(tabId => {
                const tab = assignments.find(item => item.id === tabId);
                if (!tabIds.has(tabId)) tabIds.add(tabId);
                tab.masterAssignmentId = master.id;
                tab.masterNumber = master.number;
                const department = String(tab.department || "").trim();
                if (department) departments.add(department);
              });
              (source.reviewHistory || []).forEach(event => master.reviewHistory.push({
                action: String(event.action || "legacy_review").slice(0, 40),
                actionLabel: String(event.actionLabel || "سجل مراجعة من تكليف مدمج").slice(0, 80),
                comment: String(event.comment || "").slice(0, 500),
                at: String(event.at || "").slice(0, 40),
                actorName: String(event.actorName || "").slice(0, 100),
                department: String(event.department || "").slice(0, 120),
                employeeId: String(event.employeeId || "").slice(0, 100)
              }));
            master.reviewHistory = master.reviewHistory.slice(-300);
              removedIds.add(source.id);
            }
            (master.tabIds || []).forEach(tabId => {
              const tab = assignments.find(item => item.id === tabId);
              if (tab && tab.department) departments.add(String(tab.department).trim());
            });
            master.tabIds = Array.from(tabIds);
            master.departments = Array.from(departments);
            master.tabIds.forEach(tabId => {
              const tab = assignments.find(item => item.id === tabId);
              tab.masterAssignmentId = master.id;
              tab.masterNumber = master.number;
            });
            master.mergedFrom = Array.from(new Set(master.mergedFrom)).slice(-100);
            master.reviewHistory = master.reviewHistory.slice(-299);
            master.reviewHistory.push({
              action: "legacy_groups_merged",
              actionLabel: "دمج تكليفات رئيسية قديمة ذات تاريخ بداية واحد",
              comment: "تم ضم " + sourceNumbers.length + " تكليفات إلى " + String(master.number || master.id) +
                " للفترة التي تبدأ في " + date + ". حُفظت أرقام التبويبات والسجلات وحالات الاعتماد كما هي.",
              at: now,
              actorName: actorName(actor),
              employeeId: ""
            });
            merged.push({ date, masterNumber: master.number, mergedNumbers: sourceNumbers, tabCount: master.tabIds.length });
          }
          workspace.assignmentGroups = groups.filter(group => !removedIds.has(group.id));
          workspace.revision = Number(workspace.revision || 1) + 1;
          workspace.updatedAt = now;
          workspace.updatedByKey = String(actor.key).slice(0, 180);
          workspace.updatedBy = actorName(actor);
          const systemEvents = Array.isArray(workspace.systemEvents) ? workspace.systemEvents.slice(-299) : [];
          systemEvents.push({
            action: "legacy_assignment_groups_merged", at: now,
            actorKey: String(actor.key).slice(0, 180), actorName: actorName(actor),
            details: "معالجة وضم " + merged.length + " مجموعة من التكليفات الرئيسية القديمة ذات تواريخ البداية المكررة."
          });
          workspace.systemEvents = systemEvents.slice(-300);
          if (workspaceSize(workspace) > MAX_WORKSPACE_BYTES) return { status: 413, error: "حجم عملية معالجة التكليفات تجاوز حد التخزين الآمن." };
          await this.persistWorkspace(key, workspace);
          return { status: 200, workspace, merged };
        });
        return result.workspace
          ? response({ ok: true, workspace: result.workspace, merged: result.merged })
          : response({ error: result.error }, result.status);
      }
      if (["assignment-submit", "assignment-review", "assignment-resubmit"].includes(command)) {
        const id = String(input.id || ""), assignmentId = String(input.assignmentId || "");
        const employeeId = String(input.employeeId || ""), actor = input.actor || {};
        if (!validId(id) || !validId(assignmentId) || !String(actor.key || "") ||
            (command !== "assignment-submit" && !validId(employeeId))) {
          return response({ error: "بيانات عملية مراجعة التكليف غير صالحة." }, 400);
        }
        const result = await this.ctx.storage.transaction(async () => {
          const key = PREFIX + id, workspace = await this.ctx.storage.get(key);
          if (!workspace) return { status: 404, error: "مساحة العمل غير موجودة." };
          const assignment = (workspace.assignments || []).find(item => item.id === assignmentId);
          if (!assignment) return { status: 404, error: "بيان التكليف غير موجود." };
          const records = (workspace.entries || []).filter(item => item.assignmentId === assignmentId);
          const now = new Date().toISOString();
          assignment.employeeReviews = Array.isArray(assignment.employeeReviews) ? assignment.employeeReviews : [];
          assignment.reviewHistory = Array.isArray(assignment.reviewHistory) ? assignment.reviewHistory : [];
          if (command === "assignment-submit") {
            if ((assignment.workflowStatus || "draft") !== "draft") return { status: 409, error: "لا يمكن إرسال التكليف بهذه الحالة. استخدم قائمة التعديلات للموظفين المعادين." };
            if (!records.length) return { status: 409, error: "لا يمكن إرسال تكليف دون موظفين وأيام عمل." };
            const employeeIds = Array.from(new Set(records.map(item => String(item.employeeId))));
            assignment.employeeReviews = employeeIds.map(employeeId => ({
              employeeId, status: "pending_review", history: [],
              approvedAt: "", approvedBy: null, lastComment: "",
              returnedAt: "", returnedBy: null, resubmittedAt: ""
            }));
            assignment.workflowStatus = "pending_review";
            assignment.submittedAt = now;
            for (const record of records) {
              record.status = "pending_hours";
              record.assignmentDayChangeRequested = false;
              record.submittedAt = now;
              audit(record, "assignment_submitted", actor, "إرسال سجل الموظف ضمن بيان التكليف " + assignment.number);
            }
            for (const review of assignment.employeeReviews) pushAssignmentReviewEvent(assignment, review, "submitted", actor, "إرسال الموظف للمراجعة.", now);
          } else {
            const review = assignment.employeeReviews.find(item => item.employeeId === employeeId);
            if (!review) return { status: 404, error: "الموظف غير موجود ضمن مراجعات هذا التكليف." };
            const employeeRecords = records.filter(item => item.employeeId === employeeId);
            if (!employeeRecords.length) return { status: 404, error: "لا توجد سجلات لهذا الموظف في التكليف." };
            if (command === "assignment-review") {
              if (!["pending_review", "needs_changes"].includes(assignment.workflowStatus)) return { status: 409, error: "التكليف ليس في قائمة المراجعة." };
              if (review.status !== "pending_review") return { status: 409, error: "هذا الموظف ليس بانتظار المراجعة." };
              const decision = input.decision === "approve" ? "approve" : "return";
              const reason = String(input.reason || "").trim();
              if (decision === "return" && !reason) return { status: 400, error: "ملاحظة المراجع إلزامية." };
              if (decision === "approve") {
                if (employeeRecords.some(record => record.status === "rejected_hours")) {
                  return { status: 409, error: "يوجد يوم مُعاد للتعديل لهذا الموظف. صححه وأعد إرساله قبل اعتماد جميع أيامه." };
                }
                review.status = "approved";
                review.approvedAt = now;
                review.approvedBy = { key: String(actor.key), name: actorName(actor) };
                for (const record of employeeRecords.filter(record => record.status === "pending_hours")) {
                  record.status = "pending_payroll";
                  record.assignmentDayChangeRequested = false;
                  record.hoursApprovedBy = { key: String(actor.key), name: actorName(actor) };
                  record.hoursApprovedAt = now;
                  audit(record, "assignment_employee_approved", actor, "اعتماد جميع أيام الموظف ضمن بيان التكليف " + assignment.number);
                }
                pushAssignmentReviewEvent(assignment, review, "approved", actor, "تمت مراجعة جميع أيام الموظف واعتمادها.", now);
              } else {
                if (employeeRecords.some(record => record.status === "approved")) {
                  return { status: 409, error: "لا يمكن إعادة جميع الأيام بعد اعتماد مستحقات أحدها نهائياً. استخدم إجراء التصحيح الموثق." };
                }
                review.status = "changes_requested";
                review.lastComment = reason.slice(0, 500);
                review.returnedAt = now;
                review.returnedBy = { key: String(actor.key), name: actorName(actor) };
                for (const record of employeeRecords) {
                  if (["pending_hours","pending_payroll"].includes(record.status)) {
                    record.status = "rejected_hours";
                    record.assignmentDayChangeRequested = true;
                    record.rejectionReason = reason.slice(0, 500);
                    record.rejectedBy = { key: String(actor.key), name: actorName(actor) };
                    record.rejectedAt = now;
                    audit(record, "assignment_employee_returned", actor, reason);
                  }
                }
                pushAssignmentReviewEvent(assignment, review, "changes_requested", actor, reason, now);
              }
              assignment.workflowStatus = (workspace.entries || []).some(record => record.assignmentId === assignmentId && record.status === "rejected_hours" && !record.voidedAt)
                ? "needs_changes" : deriveAssignmentWorkflowStatus(assignment.employeeReviews);
              assignment.approvedAt = assignment.workflowStatus === "approved" ? now : "";
            } else {
              if (assignment.workflowStatus !== "needs_changes" || review.status !== "changes_requested") return { status: 409, error: "هذا الموظف ليس ضمن قائمة التعديلات المطلوبة." };
              review.status = "pending_review";
              review.resubmittedAt = now;
              for (const record of employeeRecords) {
                record.status = "pending_hours";
                record.assignmentDayChangeRequested = false;
                record.submittedAt = now;
                record.rejectionReason = "";
                record.rejectedBy = null;
                record.rejectedAt = "";
                audit(record, "assignment_employee_resubmitted", actor, "إعادة إرسال الموظف بعد التعديل.");
              }
              pushAssignmentReviewEvent(assignment, review, "resubmitted", actor, "تم تعديل السجلات وإعادة إرسال الموظف للمراجعة.", now);
              assignment.workflowStatus = deriveAssignmentWorkflowStatus(assignment.employeeReviews);
            }
          }
          workspace.revision = Number(workspace.revision || 1) + 1;
          workspace.updatedAt = now;
          workspace.updatedByKey = String(actor.key).slice(0, 180);
          workspace.updatedBy = actorName(actor);
          if (workspaceSize(workspace) > MAX_WORKSPACE_BYTES) return { status: 413, error: "حجم عملية مراجعة التكليف تجاوز حد التخزين الآمن." };
          await this.persistWorkspace(key, workspace);
          return { status: 200, workspace, assignment };
        });
        return result.workspace
          ? response({ ok: true, workspace: result.workspace, assignment: result.assignment })
          : response({ error: result.error }, result.status);
      }
      if (command === "assignment-review-bulk") {
        const id = String(input.id || ""), assignmentId = String(input.assignmentId || ""), actor = input.actor || {};
        if (!validId(id) || !validId(assignmentId) || !String(actor.key || "")) return response({ error: "بيانات الاعتماد الجماعي غير صالحة." }, 400);
        const result = await this.ctx.storage.transaction(async () => {
          const key = PREFIX + id, workspace = await this.ctx.storage.get(key);
          if (!workspace) return { status: 404, error: "مساحة العمل غير موجودة." };
          const assignment = (workspace.assignments || []).find(item => item.id === assignmentId);
          if (!assignment) return { status: 404, error: "تبويب الإدارة غير موجود." };
          if (!["pending_review", "needs_changes"].includes(assignment.workflowStatus)) return { status: 409, error: "التبويب ليس في قائمة المراجعة." };
          const now = new Date().toISOString();
          const pending = (assignment.employeeReviews || []).filter(review => review.status === "pending_review");
          if (!pending.length) return { status: 409, error: "لا يوجد موظفون بانتظار الاعتماد في هذا التبويب." };
          const records = (workspace.entries || []).filter(entry => entry.assignmentId === assignmentId && !entry.voidedAt);
          const blocked = pending.filter(review => records.some(record => record.employeeId === review.employeeId && record.status === "rejected_hours"));
          const approvable = pending.filter(review => !blocked.includes(review));
          if (!approvable.length) return { status: 409, error: "جميع الموظفين المتبقين لديهم أيام معادة للتعديل. صحح الأيام أولاً ثم أعد إرسالها." };
          let approvedDays = 0, approvedEmployees = 0;
          for (const review of approvable) {
            const employeeRecords = records.filter(entry => entry.employeeId === review.employeeId);
            const pendingDays = employeeRecords.filter(record => record.status === "pending_hours");
            for (const record of pendingDays) {
              record.status = "pending_payroll";
              record.assignmentDayChangeRequested = false;
              record.hoursApprovedBy = { key: String(actor.key), name: actorName(actor) };
              record.hoursApprovedAt = now;
              audit(record, "assignment_employee_approved", actor, "اعتماد جماعي لأيام الموظف في تبويب " + assignment.number);
            }
            approvedDays += pendingDays.length;
            if (employeeRecords.every(record => ["pending_payroll","approved"].includes(record.status))) {
              review.status = "approved";
              review.approvedAt = now;
              review.approvedBy = { key: String(actor.key), name: actorName(actor) };
              pushAssignmentReviewEvent(assignment, review, "approved", actor, "تم اعتماد جميع أيام الموظف ضمن اعتماد التبويب.", now);
              approvedEmployees++;
            }
          }
          assignment.workflowStatus = (workspace.entries || []).some(record => record.assignmentId === assignmentId && record.status === "rejected_hours" && !record.voidedAt)
            ? "needs_changes" : deriveAssignmentWorkflowStatus(assignment.employeeReviews);
          assignment.approvedAt = assignment.workflowStatus === "approved" ? now : "";
          assignment.reviewHistory.push({
            action: "bulk_approved", actionLabel: "اعتماد جميع الأيام القابلة للاعتماد في التبويب",
            comment: "تم اعتماد " + approvedDays + " يوماً لـ " + approvedEmployees + " موظفاً. بقي " + blocked.length + " موظفاً لديهم أيام معادة للتعديل.",
            at: now, actorName: actorName(actor), employeeId: ""
          });
          workspace.revision = Number(workspace.revision || 1) + 1;
          workspace.updatedAt = now;
          workspace.updatedByKey = String(actor.key).slice(0, 180);
          workspace.updatedBy = actorName(actor);
          if (workspaceSize(workspace) > MAX_WORKSPACE_BYTES) return { status: 413, error: "حجم عملية الاعتماد الجماعي تجاوز حد التخزين الآمن." };
          await this.persistWorkspace(key, workspace);
          return { status: 200, workspace, assignment, approvedCount: approvedEmployees, approvedDays: approvedDays };
        });
        return result.workspace
          ? response({ ok: true, workspace: result.workspace, assignment: result.assignment, approvedCount: result.approvedCount, approvedDays: result.approvedDays })
          : response({ error: result.error }, result.status);
      }
      if (command === "assignment-day-review") {
        const id = String(input.id || ""), assignmentId = String(input.assignmentId || "");
        const entryId = String(input.entryId || ""), actor = input.actor || {};
        const decision = input.decision === "approve" ? "approve" : "return";
        const reason = String(input.reason || "").trim();
        if (!validId(id) || !validId(assignmentId) || !validId(entryId) || !String(actor.key || "") || (decision === "return" && !reason)) {
          return response({ error: "بيانات مراجعة اليوم غير مكتملة." }, 400);
        }
        const result = await this.ctx.storage.transaction(async () => {
          const key = PREFIX + id, workspace = await this.ctx.storage.get(key);
          if (!workspace) return { status: 404, error: "مساحة العمل غير موجودة." };
          const assignment = (workspace.assignments || []).find(item => item.id === assignmentId);
          if (!assignment) return { status: 404, error: "تبويب الإدارة غير موجود." };
          if (!["pending_review","needs_changes"].includes(assignment.workflowStatus)) return { status: 409, error: "التبويب ليس في مرحلة المراجعة." };
          const record = (workspace.entries || []).find(item => item.id === entryId && item.assignmentId === assignmentId);
          if (!record || record.voidedAt || record.status !== "pending_hours") return { status: 409, error: "اليوم المحدد ليس بانتظار اعتماد الساعات." };
          const review = (assignment.employeeReviews || []).find(item => item.employeeId === record.employeeId);
          if (!review || review.status !== "pending_review") return { status: 409, error: "الموظف ليس ضمن قائمة المراجعة الحالية." };
          const now = new Date().toISOString();
          if (decision === "approve") {
            record.status = "pending_payroll";
            record.assignmentDayChangeRequested = false;
            record.hoursApprovedBy = { key: String(actor.key), name: actorName(actor) };
            record.hoursApprovedAt = now;
            audit(record, "assignment_day_approved", actor, "اعتماد يوم " + record.date + " ضمن التبويب " + assignment.number);
          } else {
            record.status = "rejected_hours";
            record.assignmentDayChangeRequested = true;
            record.rejectionReason = reason.slice(0, 500);
            record.rejectedBy = { key: String(actor.key), name: actorName(actor) };
            record.rejectedAt = now;
            audit(record, "assignment_day_returned", actor, reason);
          }
          const employeeRecords = (workspace.entries || []).filter(item => item.assignmentId === assignmentId && item.employeeId === record.employeeId && !item.voidedAt);
          if (employeeRecords.length && employeeRecords.every(item => ["pending_payroll","approved"].includes(item.status))) {
            review.status = "approved";
            review.approvedAt = now;
            review.approvedBy = { key: String(actor.key), name: actorName(actor) };
            pushAssignmentReviewEvent(assignment, review, "approved", actor, "اعتماد جميع أيام الموظف.", now);
          }
          assignment.workflowStatus = (workspace.entries || []).some(item => item.assignmentId === assignmentId && item.status === "rejected_hours" && !item.voidedAt)
            ? "needs_changes" : deriveAssignmentWorkflowStatus(assignment.employeeReviews);
          assignment.approvedAt = assignment.workflowStatus === "approved" ? now : "";
          assignment.reviewHistory = Array.isArray(assignment.reviewHistory) ? assignment.reviewHistory : [];
          assignment.reviewHistory.push({
            action: decision === "approve" ? "day_approved" : "day_returned",
            actionLabel: decision === "approve" ? "اعتماد يوم منفرد" : "إعادة يوم منفرد للتعديل",
            comment: decision === "approve" ? "تم اعتماد " + record.date : reason.slice(0, 600),
            at: now, actorName: actorName(actor), employeeId: record.employeeId
          });
          workspace.revision = Number(workspace.revision || 1) + 1;
          workspace.updatedAt = now;
          workspace.updatedByKey = String(actor.key).slice(0, 180);
          workspace.updatedBy = actorName(actor);
          if (workspaceSize(workspace) > MAX_WORKSPACE_BYTES) return { status: 413, error: "حجم عملية مراجعة اليوم تجاوز حد التخزين الآمن." };
          await this.persistWorkspace(key, workspace);
          return { status: 200, workspace, assignment, record };
        });
        return result.workspace
          ? response({ ok: true, workspace: result.workspace, assignment: result.assignment, record: result.record })
          : response({ error: result.error }, result.status);
      }
      if (command === "assignment-tab-review") {
        const id = String(input.id || ""), assignmentId = String(input.assignmentId || ""), actor = input.actor || {};
        const comment = String(input.comment || "").trim();
        const decision = input.decision === "return" ? "return" : "note";
        if (!validId(id) || !validId(assignmentId) || !String(actor.key || "") || !comment) return response({ error: "أدخل ملاحظة التبويب." }, 400);
        const result = await this.ctx.storage.transaction(async () => {
          const key = PREFIX + id, workspace = await this.ctx.storage.get(key);
          if (!workspace) return { status: 404, error: "مساحة العمل غير موجودة." };
          const assignment = (workspace.assignments || []).find(item => item.id === assignmentId);
          if (!assignment) return { status: 404, error: "تبويب الإدارة غير موجود." };
          if (!["pending_review", "needs_changes"].includes(assignment.workflowStatus)) return { status: 409, error: "التبويب ليس في مرحلة المراجعة." };
          const now = new Date().toISOString();
          assignment.reviewHistory = Array.isArray(assignment.reviewHistory) ? assignment.reviewHistory : [];
          assignment.reviewHistory.push({
            action: decision === "return" ? "tab_returned" : "tab_note",
            actionLabel: decision === "return" ? "إعادة التبويب للتعديل" : "ملاحظة عامة على التبويب",
            comment: comment.slice(0, 600), at: now, actorName: actorName(actor), employeeId: ""
          });
          if (decision === "return") {
            const pending = (assignment.employeeReviews || []).filter(review => review.status === "pending_review");
            for (const review of pending) {
              review.status = "changes_requested";
              review.lastComment = comment.slice(0, 500);
              review.returnedAt = now;
              review.returnedBy = { key: String(actor.key), name: actorName(actor) };
              pushAssignmentReviewEvent(assignment, review, "changes_requested", actor, comment, now);
              for (const record of (workspace.entries || []).filter(entry => entry.assignmentId === assignmentId && entry.employeeId === review.employeeId && !entry.voidedAt)) {
                record.status = "rejected_hours";
                record.assignmentDayChangeRequested = true;
                record.rejectionReason = comment.slice(0, 500);
                record.rejectedBy = { key: String(actor.key), name: actorName(actor) };
                record.rejectedAt = now;
                audit(record, "assignment_tab_returned", actor, comment);
              }
            }
            if (pending.length) assignment.workflowStatus = "needs_changes";
          }
          workspace.revision = Number(workspace.revision || 1) + 1;
          workspace.updatedAt = now;
          workspace.updatedByKey = String(actor.key).slice(0, 180);
          workspace.updatedBy = actorName(actor);
          await this.persistWorkspace(key, workspace);
          return { status: 200, workspace, assignment };
        });
        return result.workspace
          ? response({ ok: true, workspace: result.workspace, assignment: result.assignment })
          : response({ error: result.error }, result.status);
      }
      if (command === "assignment-void-entry") {
        const id = String(input.id || ""), entryId = String(input.entryId || ""), actor = input.actor || {};
        const reason = String(input.reason || "").trim();
        if (!validId(id) || !validId(entryId) || !String(actor.key || "") || !reason) return response({ error: "سبب إلغاء السجل المعتمد إلزامي." }, 400);
        const result = await this.ctx.storage.transaction(async () => {
          const key = PREFIX + id, workspace = await this.ctx.storage.get(key);
          if (!workspace) return { status: 404, error: "مساحة العمل غير موجودة." };
          const record = (workspace.entries || []).find(entry => entry.id === entryId);
          if (!record) return { status: 404, error: "السجل غير موجود." };
          if (!["pending_payroll", "approved"].includes(record.status)) return { status: 409, error: "هذه العملية مخصصة للسجلات التي سبق اعتماد ساعاتها." };
          if (record.voidedAt) return { status: 409, error: "سبق إلغاء هذا السجل." };
          const now = new Date().toISOString();
          record.voidedAt = now;
          record.voidedBy = { key: String(actor.key).slice(0, 180), name: actorName(actor) };
          record.voidReason = reason.slice(0, 600);
          record.status = "voided";
          audit(record, "approved_record_voided", actor, reason);
          workspace.revision = Number(workspace.revision || 1) + 1;
          workspace.updatedAt = now;
          workspace.updatedByKey = String(actor.key).slice(0, 180);
          workspace.updatedBy = actorName(actor);
          await this.persistWorkspace(key, workspace);
          return { status: 200, workspace, record };
        });
        return result.workspace
          ? response({ ok: true, workspace: result.workspace, record: result.record })
          : response({ error: result.error }, result.status);
      }
      if (command === "submit" || command === "approve-hours" || command === "reject-hours") {
        const id = String(input.id || "");
        const entryId = String(input.entryId || "");
        const actor = input.actor || {};
        if (!validId(id) || !entryId || entryId.length > 100 || !String(actor.key || "")) {
          return response({ error: "بيانات عملية الاعتماد غير صالحة." }, 400);
        }
        const result = await this.ctx.storage.transaction(async () => {
          const key = PREFIX + id;
          const workspace = await this.ctx.storage.get(key);
          if (!workspace) return { status: 404, error: "مساحة العمل غير موجودة." };
          const record = (workspace.entries || []).find(entry => String(entry.id) === entryId);
          if (!record) return { status: 404, error: "سجل الساعات غير موجود." };
          const now = new Date().toISOString();
          if (command === "submit") {
            if (!["draft", "rejected_hours", "rejected_payroll"].includes(record.status)) {
              return { status: 409, error: "لا يمكن إرسال هذا السجل في حالته الحالية." };
            }
            record.status = "pending_hours";
            record.assignmentDayChangeRequested = false;
            record.submittedAt = now;
            record.rejectionReason = "";
            record.rejectedBy = null;
            record.rejectedAt = "";
            audit(record, "resubmitted_for_hours_approval", actor, "إعادة إرسال السجل للمراجعة.");
            const parentAssignment = record.assignmentId && (workspace.assignments || []).find(item => item.id === record.assignmentId);
            if (parentAssignment) {
              const hasReturnedDay = (workspace.entries || []).some(item => item.assignmentId === record.assignmentId && item.status === "rejected_hours" && !item.voidedAt);
              parentAssignment.workflowStatus = hasReturnedDay ? "needs_changes" : deriveAssignmentWorkflowStatus(parentAssignment.employeeReviews);
              parentAssignment.approvedAt = parentAssignment.workflowStatus === "approved" ? now : "";
            }
          } else if (command === "approve-hours") {
            if (record.status !== "pending_hours") return { status: 409, error: "هذا السجل ليس بانتظار اعتماد الساعات." };
            record.status = "pending_payroll";
            record.hoursApprovedBy = { key: String(actor.key), name: actorName(actor) };
            record.hoursApprovedAt = now;
            audit(record, "hours_approved", actor, "اعتماد ساعات العمل الإضافي.");
          } else {
            const reason = String(input.reason || "").trim();
            if (record.status !== "pending_hours") return { status: 409, error: "هذا السجل ليس بانتظار اعتماد الساعات." };
            if (!reason) return { status: 400, error: "سبب رفض الساعات إلزامي." };
            record.status = "rejected_hours";
            record.rejectionReason = reason.slice(0, 500);
            record.rejectedBy = { key: String(actor.key), name: actorName(actor) };
            record.rejectedAt = now;
            audit(record, "hours_rejected", actor, reason);
          }
          workspace.revision = Number(workspace.revision || 1) + 1;
          workspace.updatedAt = now;
          workspace.updatedByKey = String(actor.key);
          workspace.updatedBy = actorName(actor);
          await this.persistWorkspace(key, workspace);
          return { status: 200, workspace, record };
        });
        return result.workspace ? response({ ok: true, workspace: result.workspace, record: result.record }, 200) : response({ error: result.error }, result.status);
      }
      if (command === "approve-payroll" || command === "reject-payroll") {
        const id = String(input.id || "");
        const actor = input.actor || {};
        if (!validId(id) || !String(actor.key || "")) return response({ error: "بيانات اعتماد المستحقات غير صالحة." }, 400);
        const reason = String(input.reason || "").trim();
        if (command === "reject-payroll" && !reason) return response({ error: "سبب رفض كشف المستحقات إلزامي." }, 400);
        const result = await this.ctx.storage.transaction(async () => {
          const key = PREFIX + id;
          const workspace = await this.ctx.storage.get(key);
          if (!workspace) return { status: 404, error: "مساحة العمل غير موجودة." };
          const selected = (workspace.entries || []).filter(entry =>
            entry.status === "pending_payroll" && filterPeriod(entry, input)
          );
          if (!selected.length) return { status: 409, error: "لا توجد سجلات بانتظار اعتماد المستحقات ضمن الفترة المحددة." };
          const now = new Date().toISOString();
          const batchId = "payroll_" + crypto.randomUUID();
          for (const record of selected) {
            if (command === "approve-payroll") {
              record.status = "approved";
              record.payrollApprovedBy = { key: String(actor.key), name: actorName(actor) };
              record.payrollApprovedAt = now;
              record.payrollBatchId = batchId;
              audit(record, "payroll_approved", actor, "اعتماد السجل ضمن كشف المستحقات " + batchId);
            } else {
              record.status = "rejected_payroll";
              record.rejectionReason = reason.slice(0, 500);
              record.rejectedBy = { key: String(actor.key), name: actorName(actor) };
              record.rejectedAt = now;
              audit(record, "payroll_rejected", actor, reason);
            }
          }
          workspace.revision = Number(workspace.revision || 1) + 1;
          workspace.updatedAt = now;
          workspace.updatedByKey = String(actor.key);
          workspace.updatedBy = actorName(actor);
          if (workspaceSize(workspace) > MAX_WORKSPACE_BYTES) return { status: 413, error: "حجم كشف المستحقات يتجاوز الحد الآمن للتخزين." };
          await this.persistWorkspace(key, workspace);
          return { status: 200, workspace, count: selected.length, batchId };
        });
        return result.workspace ? response({ ok: true, workspace: result.workspace, count: result.count, batchId: result.batchId || "" }) : response({ error: result.error }, result.status);
      }
      return response({ error: "عملية غير معروفة." }, 400);
    } catch (error) {
      return response({ error: error && error.message || "حدث خطأ في مخزن الأجر الإضافي." }, 500);
    }
  }
}
