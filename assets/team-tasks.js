(function () {
  "use strict";

  var $ = function (id) {
    return document.getElementById(id);
  };

  var worker = "";
  var token = "";
  var manager = false;
  var actor = null;
  var tasks = [];
  var directory = [];
  var scopeDepartment = "";
  var activeStatFilter = "";

  var labels = {
    assigned: "مسند",
    in_progress: "قيد التنفيذ",
    pending_review: "بانتظار المراجعة",
    returned: "معاد للتعديل",
    approved: "معتمد",
    cancelled: "ملغى",
    overdue: "متأخر",
    due_soon: "قريب التسليم"
  };

  var priorities = {
    low: "منخفضة",
    normal: "عادية",
    high: "عالية",
    urgent: "عاجلة"
  };

  var statDefinitions = [
    {
      key: "",
      label: "إجمالي التكليفات",
      tone: "total",
      count: function () {
        return tasks.length;
      }
    },
    {
      key: "active_group",
      label: "قيد التنفيذ",
      tone: "active",
      count: function () {
        return tasks.filter(function (t) {
          return ["assigned", "in_progress", "returned"].includes(t.status);
        }).length;
      }
    },
    {
      key: "pending_review",
      label: "بانتظار المراجعة",
      tone: "review",
      count: function () {
        return tasks.filter(function (t) {
          return t.status === "pending_review";
        }).length;
      }
    },
    {
      key: "approved",
      label: "معتمدة",
      tone: "approved",
      count: function () {
        return tasks.filter(function (t) {
          return t.status === "approved";
        }).length;
      }
    },
    {
      key: "overdue",
      label: "متأخرة",
      tone: "overdue",
      count: function () {
        return tasks.filter(isOverdue).length;
      }
    },
    {
      key: "due_soon",
      label: "تسليم خلال 3 أيام",
      tone: "soon",
      count: function () {
        return tasks.filter(isDueSoon).length;
      }
    }
  ];

  function el(tag, cls, txt) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (txt !== undefined) n.textContent = String(txt);
    return n;
  }

  function message(id, text, bad) {
    var n = $(id);
    if (!n) return;
    n.textContent = text || "";
    n.classList.toggle("error", !!bad);
  }

  async function api(path, method, data) {
    var r = await fetch(worker + path, {
      method: method || "GET",
      headers: {
        Authorization: "Bearer " + token,
        Accept: "application/json",
        "Content-Type": "application/json"
      },
      body: data ? JSON.stringify(data) : undefined,
      cache: "no-store"
    });
    var j = await r.json().catch(function () {
      return {};
    });
    if (!r.ok) {
      throw new Error(
        (j.error && j.error.message) || "تعذّر تنفيذ الطلب (" + r.status + ")"
      );
    }
    return j;
  }

  function date(s) {
    if (!s) return "—";
    try {
      return new Date(s + "T00:00:00").toLocaleDateString("ar");
    } catch (_) {
      return s;
    }
  }

  function todayKey() {
    var d = new Date();
    return (
      d.getFullYear() +
      "-" +
      String(d.getMonth() + 1).padStart(2, "0") +
      "-" +
      String(d.getDate()).padStart(2, "0")
    );
  }

  function activeTask(t) {
    return !["approved", "cancelled"].includes(t.status);
  }

  function isOverdue(t) {
    return activeTask(t) && !!t.dueDate && t.dueDate < todayKey();
  }

  function isDueSoon(t) {
    var today = todayKey();
    var limit = new Date();
    limit.setDate(limit.getDate() + 3);
    var end =
      limit.getFullYear() +
      "-" +
      String(limit.getMonth() + 1).padStart(2, "0") +
      "-" +
      String(limit.getDate()).padStart(2, "0");
    return activeTask(t) && !!t.dueDate && t.dueDate >= today && t.dueDate <= end;
  }

  function populateSelectOptions(id, items, defaultLabel) {
    var select = $(id);
    if (!select) return;
    var current = select.value;
    select.textContent = "";

    var allOpt = el("option", "", defaultLabel);
    allOpt.value = "";
    select.appendChild(allOpt);

    var hasCurrent = current === "";
    items.forEach(function (item) {
      var opt = el("option", "", item.label);
      opt.value = item.value;
      if (item.value === current) hasCurrent = true;
      select.appendChild(opt);
    });

    select.value = hasCurrent ? current : "";
  }

  function refreshFilterOptions() {
    var deptSet = new Set();
    var assigneeMap = new Map();

    tasks.forEach(function (t) {
      var dept = String(t.department || "").trim();
      if (dept) deptSet.add(dept);
      if (t.assignee && t.assignee.key) {
        assigneeMap.set(
          String(t.assignee.key),
          String(t.assignee.displayName || t.assignee.key)
        );
      }
    });

    directory.forEach(function (u) {
      var dept = String(u.department || "").trim();
      if (dept) deptSet.add(dept);
      if (u.key && !assigneeMap.has(String(u.key))) {
        assigneeMap.set(String(u.key), String(u.displayName || u.key));
      }
    });

    var deptItems = Array.from(deptSet)
      .sort(function (a, b) {
        return a.localeCompare(b, "ar");
      })
      .map(function (dept) {
        return { value: dept, label: dept };
      });

    var assigneeItems = Array.from(assigneeMap.entries())
      .sort(function (a, b) {
        return a[1].localeCompare(b[1], "ar");
      })
      .map(function (entry) {
        return { value: entry[0], label: entry[1] };
      });

    populateSelectOptions("tt-dept-filter", deptItems, "كل الأقسام");
    populateSelectOptions("tt-assignee-filter", assigneeItems, "كل الموظفين");
  }

  function applyStatFilter(filterKey) {
    if (filterKey !== "" && activeStatFilter === filterKey) {
      activeStatFilter = "";
    } else {
      activeStatFilter = filterKey;
    }

    var statusSelect = $("tt-status");
    if (statusSelect) {
      if (
        ["", "pending_review", "approved", "overdue", "due_soon"].includes(
          activeStatFilter
        )
      ) {
        statusSelect.value = activeStatFilter;
      } else {
        statusSelect.value = "";
      }
    }

    renderStats();
    renderList();
  }

  function renderStats() {
    var box = $("tt-stats");
    if (!box) return;
    box.textContent = "";

    statDefinitions.forEach(function (stat) {
      var isActive = activeStatFilter === stat.key;
      var card = el("button", "tt-stat tt-stat-" + stat.tone);
      card.type = "button";
      card.setAttribute("data-stat-filter", stat.key);
      card.setAttribute("aria-pressed", isActive ? "true" : "false");
      if (isActive) card.classList.add("is-active");

      card.appendChild(el("strong", "", stat.count()));
      card.appendChild(el("span", "", stat.label));
      card.addEventListener("click", function () {
        applyStatFilter(stat.key);
      });
      box.appendChild(card);
    });

    var alertBox = $("tt-overdue-alert");
    if (alertBox) {
      var late = tasks.filter(isOverdue);
      alertBox.hidden = !late.length;
      alertBox.textContent = late.length
        ? "تنبيه متابعة: يوجد " + late.length + " تكليفاً تجاوز تاريخ تسليمه ولم يُعتمد بعد."
        : "";
    }
  }

  function reportTasks() {
    var fromEl = $("tt-report-from");
    var toEl = $("tt-report-to");
    var from = fromEl ? fromEl.value : "";
    var to = toEl ? toEl.value : "";
    return tasks.filter(function (t) {
      return (!from || t.dueDate >= from) && (!to || t.dueDate <= to);
    });
  }

  function appendReportRows(id, groups, emptyId) {
    var body = $(id);
    if (!body) return;
    body.textContent = "";
    Array.from(groups.values())
      .sort(function (a, b) {
        return b.late - a.late || b.total - a.total || a.name.localeCompare(b.name, "ar");
      })
      .forEach(function (g) {
        var tr = el("tr");
        [g.name, g.total, g.active, g.late, g.pending, g.approved].forEach(function (v) {
          tr.appendChild(el("td", "", v));
        });
        body.appendChild(tr);
      });
    var emptyEl = $(emptyId);
    if (emptyEl) emptyEl.hidden = groups.size > 0;
  }

  function renderReports() {
    var panel = $("tt-reports");
    if (!panel) return;
    panel.hidden = !manager;
    if (!manager) return;

    var rows = reportTasks();
    var departments = new Map();
    var employees = new Map();

    rows.forEach(function (t) {
      var dk = String(t.department || "غير محدد");
      var ek = String((t.assignee && t.assignee.displayName) || "غير معروف");
      [
        [departments, dk],
        [employees, ek]
      ].forEach(function (pair) {
        var map = pair[0];
        var key = pair[1];
        if (!map.has(key)) {
          map.set(key, {
            name: key,
            total: 0,
            active: 0,
            late: 0,
            approved: 0,
            pending: 0
          });
        }
        var g = map.get(key);
        g.total++;
        if (activeTask(t)) g.active++;
        if (isOverdue(t)) g.late++;
        if (t.status === "approved") g.approved++;
        if (t.status === "pending_review") g.pending++;
      });
    });

    appendReportRows("tt-report-rows", departments, "tt-report-empty");
    appendReportRows("tt-employee-report-rows", employees, "tt-employee-report-empty");
  }

  function exportReport() {
    var filtered = reportTasks();
    var rows = [
      [
        "نوع التقرير",
        "القسم / الموظف",
        "إجمالي التكليفات",
        "نشطة",
        "متأخرة",
        "بانتظار المراجعة",
        "معتمدة"
      ]
    ];

    ["department", "employee"].forEach(function (type) {
      var groups = new Map();
      filtered.forEach(function (t) {
        var key =
          type === "department"
            ? String(t.department || "غير محدد")
            : String((t.assignee && t.assignee.displayName) || "غير معروف");
        if (!groups.has(key)) {
          groups.set(key, {
            total: 0,
            active: 0,
            late: 0,
            pending: 0,
            approved: 0
          });
        }
        var g = groups.get(key);
        g.total++;
        if (activeTask(t)) g.active++;
        if (isOverdue(t)) g.late++;
        if (t.status === "pending_review") g.pending++;
        if (t.status === "approved") g.approved++;
      });
      groups.forEach(function (g, k) {
        rows.push([
          type === "department" ? "قسم" : "موظف",
          k,
          g.total,
          g.active,
          g.late,
          g.pending,
          g.approved
        ]);
      });
    });

    var csv =
      "\uFEFF" +
      rows
        .map(function (r) {
          return r
            .map(function (v) {
              return '"' + String(v).replace(/"/g, '""') + '"';
            })
            .join(",");
        })
        .join("\r\n");

    var blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = el("a");
    a.href = url;
    a.download = "تقرير-التكليفات-" + todayKey() + ".csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function matchesStatusFilter(t, status, statFilter) {
    if (statFilter === "active_group") {
      return ["assigned", "in_progress", "returned"].includes(t.status);
    }
    if (!status) return true;
    if (status === "overdue") return isOverdue(t);
    if (status === "due_soon") return isDueSoon(t);
    return t.status === status;
  }

  function renderList() {
    var box = $("tt-list");
    if (!box) return;
    box.textContent = "";

    var searchEl = $("tt-search");
    var statusEl = $("tt-status");
    var priorityEl = $("tt-priority-filter");
    var deptEl = $("tt-dept-filter");
    var assigneeEl = $("tt-assignee-filter");
    var hideApprovedEl = $("tt-hide-approved");

    var q = searchEl ? searchEl.value.trim().toLocaleLowerCase() : "";
    var status = statusEl ? statusEl.value : "";
    var priority = priorityEl ? priorityEl.value : "";
    var dept = deptEl ? deptEl.value : "";
    var assigneeKey = assigneeEl ? assigneeEl.value : "";
    var hideApproved = hideApprovedEl ? hideApprovedEl.checked : false;

    var filtered = tasks.filter(function (t) {
      if (hideApproved && t.status === "approved") return false;
      if (!matchesStatusFilter(t, status, activeStatFilter)) return false;
      if (priority && String(t.priority || "normal") !== priority) return false;
      if (dept && String(t.department || "").trim() !== dept) return false;
      if (assigneeKey && String((t.assignee && t.assignee.key) || "") !== assigneeKey) {
        return false;
      }
      if (q) {
        var haystack = (
          String(t.title || "") +
          " " +
          String(t.department || "") +
          " " +
          String((t.assignee && t.assignee.displayName) || "")
        ).toLocaleLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    if (!filtered.length) {
      box.appendChild(el("div", "tt-empty", "لا توجد تكليفات مطابقة حالياً."));
      return;
    }

    filtered.forEach(function (t) {
      var overdue = isOverdue(t);
      var card = el("article", "tt-task" + (overdue ? " is-overdue" : ""));
      card.tabIndex = 0;
      card.setAttribute("role", "button");

      var head = el("div", "tt-task-head");
      var textWrap = el("div");
      textWrap.appendChild(el("h3", "", t.title));
      textWrap.appendChild(el("p", "", t.description || "لا توجد تفاصيل إضافية."));
      head.appendChild(textWrap);

      var pills = el("div", "tt-pills");
      if (overdue) {
        pills.appendChild(el("span", "tt-pill overdue", "متأخر"));
      }
      pills.appendChild(el("span", "tt-pill " + t.status, labels[t.status] || t.status));
      head.appendChild(pills);
      card.appendChild(head);

      var meta = el("div", "tt-meta");
      [
        "المسؤول: " + ((t.assignee && t.assignee.displayName) || "—"),
        "القسم: " + (t.department || "—"),
        "التسليم: " + date(t.dueDate),
        "الأولوية: " + (priorities[t.priority] || "عادية")
      ].forEach(function (x) {
        meta.appendChild(el("span", "", x));
      });
      card.appendChild(meta);

      var bar = el("div", "tt-progress");
      var fill = el("span");
      fill.style.width = Math.max(0, Math.min(100, Number(t.progress) || 0)) + "%";
      bar.appendChild(fill);
      card.appendChild(bar);

      card.appendChild(el("div", "tt-meta", "الإنجاز: " + (t.progress || 0) + "%"));

      card.addEventListener("click", function () {
        showDetail(t.id);
      });
      card.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          showDetail(t.id);
        }
      });

      box.appendChild(card);
    });
  }

  function field(parent, label, value) {
    var d = el("div");
    d.appendChild(el("strong", "", label));
    d.appendChild(el("p", "", value || "—"));
    parent.appendChild(d);
  }

  function buildProgressForm(t, id) {
    var form = el("form", "tt-progress-form");

    var progressLabel = el("label", "", "نسبة الإنجاز");
    var progressInput = document.createElement("input");
    progressInput.name = "progress";
    progressInput.type = "number";
    progressInput.min = "0";
    progressInput.max = "100";
    progressInput.step = "5";
    progressInput.value = String(Number(t.progress || 0));
    progressLabel.appendChild(progressInput);

    var noteLabel = el("label", "", "ملاحظات التنفيذ");
    var noteInput = document.createElement("textarea");
    noteInput.name = "employeeNote";
    noteInput.rows = 3;
    noteInput.maxLength = 3000;
    noteLabel.appendChild(noteInput);

    var actions = el("div", "tt-detail-actions");
    var saveBtn = el("button", "tt-primary", "حفظ التحديث");
    saveBtn.type = "submit";
    var sendBtn = el("button", "tt-action", "إرسال للمراجعة");
    sendBtn.type = "button";
    sendBtn.id = "tt-submit-review";
    actions.appendChild(saveBtn);
    actions.appendChild(sendBtn);

    form.appendChild(progressLabel);
    form.appendChild(noteLabel);
    form.appendChild(actions);

    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      var fd = new FormData(form);
      try {
        message("tt-detail-status", "جارٍ حفظ التحديث...");
        await api("/api/team-tasks/" + encodeURIComponent(id), "PATCH", {
          progress: Number(fd.get("progress")),
          employeeNote: fd.get("employeeNote")
        });
        await load();
        showDetail(id, "تم حفظ التحديث بنجاح.");
      } catch (err) {
        message("tt-detail-status", err.message, true);
      }
    });

    sendBtn.addEventListener("click", async function () {
      try {
        message("tt-detail-status", "جارٍ إرسال التكليف للمراجعة...");
        await api("/api/team-tasks/" + encodeURIComponent(id) + "/submit", "POST", {});
        await load();
        showDetail(id, "تم إرسال التكليف للمراجعة.");
      } catch (err) {
        message("tt-detail-status", err.message, true);
      }
    });

    return form;
  }

  function showDetail(id, statusText, statusBad) {
    var t = tasks.find(function (x) {
      return x.id === id;
    });
    if (!t) return;

    var box = $("tt-detail");
    if (!box) return;
    box.textContent = "";
    box.hidden = false;

    box.appendChild(el("h2", "", t.title));
    box.appendChild(el("p", "", t.description || "لا توجد تفاصيل."));

    var grid = el("div", "tt-detail-grid");
    field(grid, "الموظف المسؤول", t.assignee && t.assignee.displayName);
    field(grid, "القسم", t.department);
    field(grid, "تاريخ التسليم", date(t.dueDate));
    field(grid, "الحالة", labels[t.status] || t.status);
    field(grid, "الأولوية", priorities[t.priority] || "عادية");
    field(grid, "الإنجاز", String(t.progress || 0) + "%");
    box.appendChild(grid);

    var detailStatus = el("p", "tt-status", statusText || "");
    detailStatus.id = "tt-detail-status";
    detailStatus.setAttribute("role", "status");
    detailStatus.setAttribute("aria-live", "polite");
    if (statusBad) detailStatus.classList.add("error");
    box.appendChild(detailStatus);

    if (
      t.status !== "approved" &&
      t.status !== "cancelled" &&
      actor &&
      t.assignee &&
      t.assignee.key === actor.key
    ) {
      box.appendChild(buildProgressForm(t, id));
    }

    if (manager && t.status === "pending_review") {
      var review = el("div", "tt-detail-actions");
      var note = document.createElement("textarea");
      note.placeholder = "سبب الإعادة أو ملاحظة الاعتماد";
      note.rows = 2;
      note.maxLength = 1000;
      note.className = "tt-review-note";

      var approve = el("button", "tt-primary", "اعتماد الإنجاز");
      var back = el("button", "tt-action", "إعادة للموظف");
      approve.type = "button";
      back.type = "button";

      approve.addEventListener("click", async function () {
        try {
          message("tt-detail-status", "جارٍ اعتماد الإنجاز...");
          await api("/api/team-tasks/" + encodeURIComponent(id) + "/review", "POST", {
            decision: "approve",
            note: note.value
          });
          await load();
          showDetail(id, "تم اعتماد الإنجاز بنجاح.");
        } catch (err) {
          message("tt-detail-status", err.message, true);
        }
      });

      back.addEventListener("click", async function () {
        if (!note.value.trim()) {
          message("tt-detail-status", "اكتب سبب الإعادة أولاً.", true);
          note.focus();
          return;
        }
        try {
          message("tt-detail-status", "جارٍ إعادة التكليف للموظف...");
          await api("/api/team-tasks/" + encodeURIComponent(id) + "/review", "POST", {
            decision: "return",
            note: note.value
          });
          await load();
          showDetail(id, "تمت إعادة التكليف للموظف للتعديل.");
        } catch (err) {
          message("tt-detail-status", err.message, true);
        }
      });

      box.appendChild(note);
      review.appendChild(approve);
      review.appendChild(back);
      box.appendChild(review);
    }

    var hist = el("div", "tt-history");
    hist.appendChild(el("h3", "", "سجل الإجراءات"));
    var list = el("ol");
    (t.events || [])
      .slice()
      .reverse()
      .forEach(function (ev) {
        list.appendChild(
          el(
            "li",
            "",
            ((ev.actor && ev.actor.displayName) || "مستخدم") +
              " — " +
              ev.note +
              " — " +
              new Date(ev.at).toLocaleString("ar")
          )
        );
      });
    hist.appendChild(list);
    box.appendChild(hist);
    box.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function load() {
    var data = await api("/api/team-tasks");
    tasks = data.tasks || [];
    manager = !!(data.permissions && data.permissions.manager);
    scopeDepartment = String((data.permissions && data.permissions.scopeDepartment) || "");
    actor = data.permissions.actor;
    refreshFilterOptions();
    renderStats();
    renderList();
    renderReports();
    var createPanel = $("tt-create-panel");
    if (createPanel) createPanel.hidden = false;
    var assigneeWrap = $("tt-assignee-wrap");
    if (assigneeWrap) assigneeWrap.hidden = !manager;
  }

  async function authorize() {
    var gate = $("tt-gate");
    var apiConfig = (window.TG && window.TG.C) || window.TGC || {};
    worker = String(
      apiConfig["رابط خادم الأدوات"] || apiConfig["رابط خادم الذكاء الاصطناعي"] || ""
    )
      .trim()
      .replace(/\/+$/, "");

    if (!worker || !window.TG || typeof window.TG.getIdToken !== "function") {
      gate.textContent = "تعذّر تهيئة تسجيل الدخول. ارجع إلى مركز الأدوات وحدّث الصفحة.";
      return;
    }

    token = await window.TG.getIdToken().catch(function () {
      return null;
    });
    if (!token) {
      gate.textContent = "سجّل الدخول أولاً ثم افتح إدارة التكليفات.";
      return;
    }

    try {
      var p = await api("/api/permissions");
      if (!p.tools || p.tools.team_tasks !== true) {
        throw new Error("لا توجد صلاحية لإدارة التكليفات على حسابك.");
      }

      $("tt-app").hidden = false;
      gate.hidden = true;

      if (p.isAdmin || (p.profile && ["owner", "admin"].includes(p.profile.role))) {
        manager = true;
      }

      if (manager) {
        try {
          var d = await api("/api/chat/directory");
          directory = (d.users || []).filter(function (u) {
            return (
              !scopeDepartment ||
              String(u.department || "").trim().toLocaleLowerCase() ===
                scopeDepartment.toLocaleLowerCase()
            );
          });
          var sel = $("tt-assignee");
          if (sel) {
            directory.forEach(function (u) {
              var o = el(
                "option",
                "",
                u.displayName + (u.jobTitle ? " — " + u.jobTitle : "")
              );
              o.value = u.key;
              sel.appendChild(o);
            });
          }
        } catch (_) {}
      }

      await load();
    } catch (err) {
      gate.textContent = err.message;
    }
  }

  function bindEvents() {
    var createForm = $("tt-create-form");
    if (createForm) {
      createForm.addEventListener("submit", async function (e) {
        e.preventDefault();
        var f = e.currentTarget;
        var fd = new FormData(f);
        var data = {
          title: fd.get("title"),
          description: fd.get("description"),
          department: scopeDepartment || fd.get("department"),
          dueDate: fd.get("dueDate"),
          priority: fd.get("priority"),
          assigneeKey: manager ? fd.get("assigneeKey") || actor.key : actor.key
        };
        try {
          message("tt-create-status", "جارٍ إنشاء التكليف...");
          await api("/api/team-tasks", "POST", data);
          f.reset();
          message("tt-create-status", "تم إنشاء التكليف وإسناده.");
          await load();
        } catch (err) {
          message("tt-create-status", err.message, true);
        }
      });
    }

    var searchEl = $("tt-search");
    if (searchEl) searchEl.addEventListener("input", renderList);

    var statusEl = $("tt-status");
    if (statusEl) {
      statusEl.addEventListener("change", function () {
        var val = statusEl.value;
        activeStatFilter = ["", "pending_review", "approved", "overdue", "due_soon"].includes(
          val
        )
          ? val
          : "";
        renderStats();
        renderList();
      });
    }

    ["tt-priority-filter", "tt-dept-filter", "tt-assignee-filter"].forEach(function (id) {
      var control = $(id);
      if (control) control.addEventListener("change", renderList);
    });

    var hideApprovedEl = $("tt-hide-approved");
    if (hideApprovedEl) hideApprovedEl.addEventListener("change", renderList);

    var exportButton = $("tt-export-report");
    if (exportButton) exportButton.addEventListener("click", exportReport);

    ["tt-report-from", "tt-report-to"].forEach(function (id) {
      var dateInput = $(id);
      if (dateInput) dateInput.addEventListener("change", renderReports);
    });
  }

  bindEvents();

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", authorize, { once: true });
  } else {
    authorize();
  }
})();