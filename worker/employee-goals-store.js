const GOAL_LEVELS = new Set(["company", "department", "personal"]);
const GOAL_CATEGORIES = new Set(["strategic", "operational", "development", "quality", "personal"]);

function goalDate(value, label) {
  const text = String(value || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    throw Object.assign(new Error("حدد " + label + " بصيغة تاريخ صحيحة."), { status: 400 });
  }
  const date = new Date(text + "T00:00:00.000Z");
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== text) {
    throw Object.assign(new Error("تاريخ " + label + " غير صالح."), { status: 400 });
  }
  return text;
}
function goalNumber(value, label, fallback, max) {
  if (value === undefined || value === null || value === "") return fallback;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0 || number > max) {
    throw Object.assign(new Error(label + " يجب أن يكون رقماً موجباً ضمن الحد المسموح."), { status: 400 });
  }
  return number;
}
function goalProgress(actual, target) {
  if (!(target > 0)) return 0;
  return Math.max(0, Math.min(100, Math.round((actual / target) * 100)));
}
function goalActor(value) {
  const actor = value && typeof value === "object" ? value : {};
  return {
    key: String(actor.key || "").slice(0, 180),
    displayName: String(actor.displayName || actor.username || "مستخدم").trim().slice(0, 80),
    username: String(actor.username || "").slice(0, 80),
    email: String(actor.email || "").slice(0, 180),
    department: String(actor.department || "").trim().slice(0, 100),
    jobTitle: String(actor.jobTitle || "").trim().slice(0, 100)
  };
}

export class EmployeeGoalsStore {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
  }

  response(data, status) {
    return new Response(JSON.stringify(data), {
      status: status || 200,
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
    });
  }

  event(goal, action, actor, note) {
    goal.events = Array.isArray(goal.events) ? goal.events : [];
    goal.events.push({
      action,
      actor: goalActor(actor),
      note: String(note || "").trim().slice(0, 1000),
      progress: Number(goal.progress) || 0,
      actualValue: Number(goal.actualValue) || 0,
      at: new Date().toISOString(),
      revision: goal.revision
    });
    if (goal.events.length > 200) goal.events = goal.events.slice(-200);
  }

  cleanCreate(input, actor, assignee) {
    const data = input && typeof input === "object" ? input : {};
    const title = String(data.title || "").trim();
    if (!title || title.length > 180) {
      throw Object.assign(new Error("عنوان الهدف مطلوب وبحد أقصى 180 حرفاً."), { status: 400 });
    }
    const level = GOAL_LEVELS.has(data.level) ? data.level : "personal";
    const category = GOAL_CATEGORIES.has(data.category) ? data.category : "operational";
    const startDate = goalDate(data.startDate, "تاريخ البداية");
    const endDate = goalDate(data.endDate, "تاريخ النهاية");
    if (endDate < startDate) {
      throw Object.assign(new Error("تاريخ النهاية يجب أن يكون مساوياً لتاريخ البداية أو بعده."), { status: 400 });
    }
    const weight = Math.round(goalNumber(data.weight, "وزن الهدف", 1, 100));
    if (weight < 1) throw Object.assign(new Error("وزن الهدف يجب أن يكون من 1 إلى 100."), { status: 400 });
    const targetValue = goalNumber(data.targetValue, "المستهدف", 0, 1000000000000);
    const actualValue = goalNumber(data.actualValue, "المحقق", 0, 1000000000000);
    const department = String(data.department || assignee.department || "").trim().slice(0, 100);
    if (level === "department" && !department) {
      throw Object.assign(new Error("حدد الإدارة أو القسم للهدف."), { status: 400 });
    }
    if (!assignee.key) throw Object.assign(new Error("تعذر تحديد الموظف المسؤول عن الهدف."), { status: 400 });
    const now = new Date().toISOString();
    return {
      title,
      description: String(data.description || "").trim().slice(0, 4000),
      level,
      category,
      department,
      assignee: goalActor(assignee),
      createdBy: goalActor(actor),
      startDate,
      endDate,
      targetValue,
      actualValue,
      unit: String(data.unit || "").trim().slice(0, 30),
      progress: targetValue > 0 ? goalProgress(actualValue, targetValue) : 0,
      weight,
      parentGoalId: String(data.parentGoalId || "").trim().slice(0, 80),
      status: "planned",
      updateNote: "",
      reviewNote: "",
      reviewedBy: null,
      reviewedAt: "",
      revision: 1,
      createdAt: now,
      updatedAt: now,
      events: []
    };
  }

  async fetch(request) {
    if (request.method !== "POST") return this.response({ error: "Method not allowed" }, 405);
    let input;
    try { input = await request.json(); }
    catch { return this.response({ error: "تعذر قراءة بيانات العملية." }, 400); }

    try {
      const command = String(input.command || "");
      if (command === "create") {
        const goal = this.cleanCreate(input.data, input.actor, input.assignee);
        const id = "goal-" + crypto.randomUUID();
        const now = new Date().toISOString();
        goal.id = id;
        goal.createdAt = now;
        goal.updatedAt = now;
        this.event(goal, "created", input.actor, "إنشاء الهدف.");
        await this.ctx.storage.transaction(async () => {
          await this.ctx.storage.put("goal:" + id, goal);
          await this.ctx.storage.put("goal-index:" + id, { id, updatedAt: now });
        });
        return this.response({ goal }, 201);
      }

      if (command === "list") {
        const records = await this.ctx.storage.list({ prefix: "goal:", limit: 2000 });
        const goals = Array.from(records.values()).filter(Boolean)
          .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
        return this.response({ goals });
      }

      const id = String(input.id || "");
      if (!/^goal-[0-9a-f-]{36}$/i.test(id)) {
        return this.response({ error: "معرّف الهدف غير صالح." }, 400);
      }

      if (command === "get") {
        const goal = await this.ctx.storage.get("goal:" + id);
        return goal ? this.response({ goal }) : this.response({ error: "الهدف غير موجود." }, 404);
      }

      if (command === "delete") {
        const archived = await this.ctx.storage.transaction(async () => {
          const goal = await this.ctx.storage.get("goal:" + id);
          if (!goal) throw Object.assign(new Error("الهدف غير موجود."), { status: 404 });
          if (goal.status === "approved") {
            throw Object.assign(new Error("لا يمكن أرشفة هدف معتمد؛ احتفظ بسجل الإنجاز."), { status: 409 });
          }
          goal.status = "cancelled";
          goal.deletedAt = new Date().toISOString();
          goal.deletedBy = goalActor(input.actor);
          goal.revision++;
          goal.updatedAt = goal.deletedAt;
          this.event(goal, "archived", input.actor, String(input.note || "أرشفة الهدف."));
          await this.ctx.storage.put("goal:" + id, goal);
          await this.ctx.storage.put("goal-index:" + id, { id, updatedAt: goal.updatedAt });
          return goal;
        });
        return this.response({ ok: true, goal: archived });
      }

      const updated = await this.ctx.storage.transaction(async () => {
        const goal = await this.ctx.storage.get("goal:" + id);
        if (!goal) throw Object.assign(new Error("الهدف غير موجود."), { status: 404 });
        if (goal.status === "approved" || goal.status === "cancelled") {
          throw Object.assign(new Error("لا يمكن تعديل هدف معتمد أو مؤرشف."), { status: 409 });
        }
        const now = new Date().toISOString();

        if (command === "update") {
          const data = input.data && typeof input.data === "object" ? input.data : {};
          if (input.manager === true) {
            if (Object.hasOwn(data, "title")) {
              const title = String(data.title || "").trim();
              if (!title || title.length > 180) throw Object.assign(new Error("عنوان الهدف مطلوب."), { status: 400 });
              goal.title = title;
            }
            if (Object.hasOwn(data, "description")) goal.description = String(data.description || "").trim().slice(0, 4000);
            if (Object.hasOwn(data, "weight")) {
              const weight = Math.round(goalNumber(data.weight, "وزن الهدف", goal.weight, 100));
              if (weight < 1) throw Object.assign(new Error("وزن الهدف يجب أن يكون من 1 إلى 100."), { status: 400 });
              goal.weight = weight;
            }
            if (Object.hasOwn(data, "endDate")) {
              goal.endDate = goalDate(data.endDate, "تاريخ النهاية");
              if (goal.endDate < goal.startDate) throw Object.assign(new Error("تاريخ النهاية غير صحيح."), { status: 400 });
            }
          }

          if (Object.hasOwn(data, "actualValue")) {
            goal.actualValue = goalNumber(data.actualValue, "المحقق", goal.actualValue, 1000000000000);
            if (goal.targetValue > 0) goal.progress = goalProgress(goal.actualValue, goal.targetValue);
          } else if (Object.hasOwn(data, "progress") && goal.targetValue <= 0) {
            const progress = Number(data.progress);
            if (!Number.isInteger(progress) || progress < 0 || progress > 100) {
              throw Object.assign(new Error("نسبة الإنجاز يجب أن تكون من 0 إلى 100."), { status: 400 });
            }
            goal.progress = progress;
          }
          if (Object.hasOwn(data, "updateNote")) {
            goal.updateNote = String(data.updateNote || "").trim().slice(0, 2000);
          }
          if (goal.progress > 0 && goal.status === "planned") goal.status = "in_progress";
          if (goal.status === "returned") goal.status = "in_progress";
          goal.revision++;
          this.event(goal, "progress_updated", input.actor, goal.updateNote || "تحديث نسبة الإنجاز.");
        } else if (command === "submit") {
          if (!["planned", "in_progress", "returned"].includes(goal.status)) {
            throw Object.assign(new Error("لا يمكن إرسال الهدف للمراجعة في حالته الحالية."), { status: 409 });
          }
          if (goal.progress < 100) {
            throw Object.assign(new Error("يجب إكمال الإنجاز إلى 100% قبل الإرسال للمراجعة."), { status: 400 });
          }
          goal.status = "pending_review";
          goal.revision++;
          this.event(goal, "submitted", input.actor, "إرسال الإنجاز للمراجعة.");
        } else if (command === "review") {
          if (goal.status !== "pending_review") {
            throw Object.assign(new Error("الهدف ليس بانتظار المراجعة."), { status: 409 });
          }
          const decision = String(input.data && input.data.decision || "");
          const note = String(input.data && input.data.note || "").trim().slice(0, 1000);
          if (!["approve", "return"].includes(decision)) {
            throw Object.assign(new Error("قرار المراجعة غير صالح."), { status: 400 });
          }
          if (decision === "return" && !note) {
            throw Object.assign(new Error("اكتب سبب إعادة الهدف للموظف."), { status: 400 });
          }
          goal.status = decision === "approve" ? "approved" : "returned";
          goal.reviewNote = note;
          goal.reviewedBy = goalActor(input.actor);
          goal.reviewedAt = now;
          goal.revision++;
          this.event(goal, decision === "approve" ? "approved" : "returned", input.actor, note || "تم اعتماد الإنجاز.");
        } else {
          throw Object.assign(new Error("عملية غير مدعومة."), { status: 400 });
        }

        goal.updatedAt = now;
        await this.ctx.storage.put("goal:" + id, goal);
        await this.ctx.storage.put("goal-index:" + id, { id, updatedAt: now });
        return goal;
      });
      return this.response({ goal: updated });
    } catch (error) {
      return this.response({ error: error.message || "تعذر تنفيذ العملية." }, Number(error.status) || 400);
    }
  }
}
