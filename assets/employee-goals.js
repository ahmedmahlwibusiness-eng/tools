(function () {
  "use strict";

  var $ = function (id) {
    return document.getElementById(id);
  };

  var worker = "";
  var token = "";
  var actor = null;
  var manager = false;
  var globalManager = false;
  var scopeDepartment = "";
  var goals = [];
  var people = [];
  var selectedId = "";
  var activeStatFilter = "";

  var levelLabels = {
    company: "الشركة",
    department: "الإدارة",
    personal: "شخصي"
  };

  var categoryLabels = {
    strategic: "استراتيجي",
    operational: "تشغيلي",
    development: "تطوير مهني",
    quality: "جودة وتحسين",
    personal: "شخصي"
  };

  var statusLabels = {
    planned: "مخطط",
    in_progress: "قيد التنفيذ",
    pending_review: "بانتظار المراجعة",
    returned: "معاد للتحديث",
    approved: "معتمد",
    cancelled: "مؤرشف"
  };

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = String(text);
    return node;
  }

  function setMessage(id, text, bad) {
    var node = $(id);
    if (!node) return;
    node.textContent = text || "";
    node.classList.toggle("error", !!bad);
  }

  function openConfirmDialog(options) {
    var opts = options || {};
    return new Promise(function (resolve) {
      var settled = false;
      function finish(value) {
        if (settled) return;
        settled = true;
        dialog.close();
        dialog.remove();
        resolve(value);
      }

      var dialog = el("dialog", "eg-dialog");
      var form = el("form", "eg-panel eg-dialog-card");
      form.noValidate = true;
      form.appendChild(el("h2", "", opts.title || "تأكيد الإجراء"));
      if (opts.message) {
        form.appendChild(el("p", "eg-dialog-message", opts.message));
      }

      var actions = el("div", "eg-detail-actions eg-dialog-actions");
      var confirmBtn = el("button", opts.danger ? "eg-danger" : "eg-primary", opts.confirmText || "تأكيد");
      confirmBtn.type = "submit";
      var cancelBtn = el("button", "eg-secondary", opts.cancelText || "إلغاء");
      cancelBtn.type = "button";
      cancelBtn.addEventListener("click", function () {
        finish(false);
      });

      actions.appendChild(confirmBtn);
      actions.appendChild(cancelBtn);
      form.appendChild(actions);

      form.addEventListener("submit", function (event) {
        event.preventDefault();
        finish(true);
      });
      dialog.addEventListener("cancel", function (event) {
        event.preventDefault();
        finish(false);
      });
      dialog.addEventListener("close", function () {
        if (!settled) {
          settled = true;
          dialog.remove();
          resolve(false);
        }
      });

      dialog.appendChild(form);
      document.body.appendChild(dialog);
      dialog.showModal();
      confirmBtn.focus();
    });
  }

  function escDate(value) {
    if (!value) return "—";
    try {
      return new Date(value + "T00:00:00").toLocaleDateString("ar");
    } catch (_) {
      return value;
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

  function api(path, method, data) {
    return fetch(worker + path, {
      method: method || "GET",
      headers: {
        Authorization: "Bearer " + token,
        Accept: "application/json",
        "Content-Type": "application/json"
      },
      body: data ? JSON.stringify(data) : undefined,
      cache: "no-store"
    }).then(function (response) {
      return response.json().catch(function () {
        return {};
      }).then(function (body) {
        if (!response.ok) {
          throw new Error(
            (body.error && body.error.message) ||
              body.error ||
              "تعذر تنفيذ الطلب (" + response.status + ")"
          );
        }
        return body;
      });
    });
  }

  function active(g) {
    return !["approved", "cancelled"].includes(g.status);
  }

  function overdue(g) {
    return active(g) && g.endDate < todayKey();
  }

  function dueSoon(g) {
    var now = todayKey();
    var d = new Date();
    d.setDate(d.getDate() + 7);
    var end =
      d.getFullYear() +
      "-" +
      String(d.getMonth() + 1).padStart(2, "0") +
      "-" +
      String(d.getDate()).padStart(2, "0");
    return active(g) && g.endDate >= now && g.endDate <= end;
  }

  function activeWeightTotal(items) {
    return items
      .filter(function (g) {
        return active(g);
      })
      .reduce(function (sum, g) {
        return sum + Math.max(0, Number(g.weight) || 0);
      }, 0);
  }

  function weighted(items) {
    var list = items.filter(function (goal) {
      return goal.status !== "cancelled";
    });
    var sum = 0;
    var weight = 0;
    list.forEach(function (g) {
      var w = Math.max(1, Number(g.weight) || 1);
      sum += Math.max(0, Math.min(100, Number(g.progress) || 0)) * w;
      weight += w;
    });
    return weight ? Math.round(sum / weight) : 0;
  }

  function levelText(g) {
    return levelLabels[g.level] || "شخصي";
  }

  function statusText(g) {
    return overdue(g) ? "متأخر" : statusLabels[g.status] || g.status;
  }

  function applyStatFilter(filterKey) {
    if (filterKey !== "" && activeStatFilter === filterKey) {
      activeStatFilter = "";
    } else {
      activeStatFilter = filterKey;
    }

    var statusEl = $("eg-status");
    if (statusEl) {
      if (["", "pending_review", "approved", "overdue", "due_soon"].includes(activeStatFilter)) {
        statusEl.value = activeStatFilter;
      } else {
        statusEl.value = "";
      }
    }

    renderStats();
    renderList();
  }

  function renderWeightIndicator() {
    var indicator = $("eg-weight-indicator");
    if (!indicator) return;
    var total = activeWeightTotal(goals);
    indicator.classList.remove("is-exact", "is-warn");
    if (total === 100) {
      indicator.classList.add("is-exact");
      indicator.textContent = "مجموع الأوزان النشطة: 100 / 100 (متوازن)";
    } else if (total < 100) {
      indicator.classList.add("is-warn");
      indicator.textContent = "مجموع الأوزان النشطة: " + total + " / 100 (أقل من 100%)";
    } else {
      indicator.classList.add("is-warn");
      indicator.textContent = "مجموع الأوزان النشطة: " + total + " / 100 (يتجاوز 100%)";
    }
  }

  function renderStats() {
    var box = $("eg-stats");
    if (!box) return;
    box.textContent = "";

    var definitions = [
      {
        key: "",
        label: "إجمالي الأهداف",
        tone: "total",
        count: goals.length
      },
      {
        key: "active_group",
        label: "قيد التنفيذ",
        tone: "active",
        count: goals.filter(function (g) {
          return ["planned", "in_progress", "returned"].includes(g.status);
        }).length
      },
      {
        key: "pending_review",
        label: "بانتظار المراجعة",
        tone: "review",
        count: goals.filter(function (g) {
          return g.status === "pending_review";
        }).length
      },
      {
        key: "approved",
        label: "أهداف معتمدة",
        tone: "approved",
        count: goals.filter(function (g) {
          return g.status === "approved";
        }).length
      },
      {
        key: "overdue",
        label: "أهداف متأخرة",
        tone: "overdue",
        count: goals.filter(overdue).length
      },
      {
        key: "due_soon",
        label: "قريب الانتهاء (7 أيام)",
        tone: "soon",
        count: goals.filter(dueSoon).length
      }
    ];

    definitions.forEach(function (item) {
      var isActive = activeStatFilter === item.key;
      var card = el("button", "eg-stat eg-stat-" + item.tone);
      card.type = "button";
      card.setAttribute("data-stat-filter", item.key);
      card.setAttribute("aria-pressed", isActive ? "true" : "false");
      if (isActive) card.classList.add("is-active");
      card.appendChild(el("strong", "", item.count));
      card.appendChild(el("span", "", item.label));
      card.addEventListener("click", function () {
        applyStatFilter(item.key);
      });
      box.appendChild(card);
    });

    var value = weighted(goals);
    var ring = $("eg-ring");
    if (ring) {
      ring.style.setProperty("--eg-progress", String(value));
      ring.setAttribute("aria-label", "نسبة الإنجاز المرجح " + value + " بالمئة");
    }
    var weightedEl = $("eg-weighted");
    if (weightedEl) weightedEl.textContent = value + "%";

    renderWeightIndicator();
  }

  function populateSelectOptions(id, items, defaultLabel) {
    var select = $(id);
    if (!select) return;
    var current = select.value;
    select.textContent = "";

    var defOpt = el("option", "", defaultLabel);
    defOpt.value = "";
    select.appendChild(defOpt);

    var found = current === "";
    items.forEach(function (item) {
      var opt = el("option", "", item.label);
      opt.value = item.value;
      if (item.value === current) found = true;
      select.appendChild(opt);
    });
    select.value = found ? current : "";
  }

  function populateFilterDropdowns() {
    var deptSet = new Set();
    var personMap = new Map();

    goals.forEach(function (g) {
      var dept = String(g.department || "").trim();
      if (dept) deptSet.add(dept);
      if (g.assignee && g.assignee.key) {
        personMap.set(
          String(g.assignee.key),
          String(g.assignee.displayName || g.assignee.key)
        );
      }
    });

    people.forEach(function (p) {
      var dept = String(p.department || "").trim();
      if (dept) deptSet.add(dept);
      if (p.key && !personMap.has(String(p.key))) {
        personMap.set(String(p.key), String(p.displayName || p.key));
      }
    });

    var deptItems = Array.from(deptSet)
      .sort(function (a, b) {
        return a.localeCompare(b, "ar");
      })
      .map(function (d) {
        return { value: d, label: d };
      });

    var personItems = Array.from(personMap.entries())
      .sort(function (a, b) {
        return a[1].localeCompare(b[1], "ar");
      })
      .map(function (entry) {
        return { value: entry[0], label: entry[1] };
      });

    populateSelectOptions("eg-dept-filter", deptItems, "كل الإدارات");
    populateSelectOptions("eg-assignee-filter", personItems, "كل الموظفين");
  }

  function filteredGoals() {
    var query = $("eg-search") ? $("eg-search").value.trim().toLocaleLowerCase() : "";
    var level = $("eg-level") ? $("eg-level").value : "";
    var category = $("eg-category-filter") ? $("eg-category-filter").value : "";
    var dept = $("eg-dept-filter") ? $("eg-dept-filter").value : "";
    var assigneeKey = $("eg-assignee-filter") ? $("eg-assignee-filter").value : "";
    var status = $("eg-status") ? $("eg-status").value : "";
    var hideClosed = $("eg-hide-closed") ? $("eg-hide-closed").checked : false;

    return goals
      .filter(function (g) {
        if (hideClosed && (g.status === "approved" || g.status === "cancelled")) return false;
        if (level && g.level !== level) return false;
        if (category && g.category !== category) return false;
        if (dept && String(g.department || "").trim() !== dept) return false;
        if (assigneeKey && String((g.assignee && g.assignee.key) || "") !== assigneeKey) {
          return false;
        }
        if (activeStatFilter === "active_group") {
          if (!["planned", "in_progress", "returned"].includes(g.status)) return false;
        } else if (status) {
          if (status === "overdue" && !overdue(g)) return false;
          if (status === "due_soon" && !dueSoon(g)) return false;
          if (status !== "overdue" && status !== "due_soon" && g.status !== status) return false;
        }
        var blob = [
          g.title,
          g.description,
          g.department,
          g.assignee && g.assignee.displayName,
          levelText(g),
          categoryLabels[g.category]
        ]
          .join(" ")
          .toLocaleLowerCase();
        return !query || blob.includes(query);
      })
      .sort(function (a, b) {
        var late = Number(overdue(b)) - Number(overdue(a));
        return (
          late ||
          String(a.endDate).localeCompare(String(b.endDate)) ||
          String(b.updatedAt).localeCompare(String(a.updatedAt))
        );
      });
  }

  function renderList() {
    var box = $("eg-list");
    if (!box) return;
    box.textContent = "";
    var items = filteredGoals();
    if (!items.length) {
      box.appendChild(
        el("div", "eg-empty", "لا توجد أهداف مطابقة. أضف هدفاً جديداً أو غيّر خيارات البحث.")
      );
      return;
    }

    items.forEach(function (g) {
      var isLate = overdue(g);
      var card = el("article", "eg-card" + (isLate ? " is-overdue" : ""));
      card.tabIndex = 0;
      card.setAttribute("role", "button");
      card.setAttribute("aria-label", "فتح الهدف " + g.title);

      var head = el("div", "eg-card-head");
      var copy = el("div");
      copy.appendChild(el("h3", "", g.title));
      copy.appendChild(el("p", "", g.description || "لا توجد تفاصيل إضافية."));
      head.appendChild(copy);

      var pills = el("div", "eg-pills");
      if (isLate) pills.appendChild(el("span", "eg-pill overdue", "متأخر"));
      pills.appendChild(el("span", "eg-pill " + g.status, statusLabels[g.status] || g.status));
      head.appendChild(pills);
      card.appendChild(head);

      var meta = el("div", "eg-card-meta");
      [
        levelText(g),
        categoryLabels[g.category] || "تشغيلي",
        "المسؤول: " + ((g.assignee && g.assignee.displayName) || "—"),
        "القسم: " + (g.department || "—"),
        "النهاية: " + escDate(g.endDate),
        "الوزن: " + (g.weight || 1)
      ].forEach(function (v) {
        meta.appendChild(el("span", "", v));
      });
      card.appendChild(meta);

      var progress = el("div", "eg-progress");
      var fill = el("span");
      fill.style.width = Math.max(0, Math.min(100, Number(g.progress) || 0)) + "%";
      progress.appendChild(fill);
      card.appendChild(progress);

      var progressLabel = el("div", "eg-progress-label");
      progressLabel.appendChild(el("span", "", (Number(g.progress) || 0) + "% إنجاز"));
      progressLabel.appendChild(
        el(
          "span",
          "",
          g.targetValue > 0
            ? String(g.actualValue || 0) + " / " + String(g.targetValue) + " " + (g.unit || "")
            : "تقدم يدوي"
        )
      );
      card.appendChild(progressLabel);

      card.addEventListener("click", function () {
        showDetail(g.id);
      });
      card.addEventListener("keydown", function (event) {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          showDetail(g.id);
        }
      });
      box.appendChild(card);
    });
  }

  function statGroup(items, name) {
    var considered = items.filter(function (goal) {
      return goal.status !== "cancelled";
    });
    var totalWeight = 0;
    var weightedProgress = 0;
    var activeCount = 0;
    var lateCount = 0;
    var approved = 0;
    considered.forEach(function (g) {
      var weight = Math.max(1, Number(g.weight) || 1);
      totalWeight += weight;
      weightedProgress += (Number(g.progress) || 0) * weight;
      if (active(g)) activeCount++;
      if (overdue(g)) lateCount++;
      if (g.status === "approved") approved++;
    });
    return {
      name: name,
      total: considered.length,
      active: activeCount,
      late: lateCount,
      approved: approved,
      score: totalWeight ? Math.round(weightedProgress / totalWeight) : 0
    };
  }

  function reportItems() {
    var from = $("eg-from") ? $("eg-from").value : "";
    var to = $("eg-to") ? $("eg-to").value : "";
    return goals.filter(function (g) {
      return (!from || g.endDate >= from) && (!to || g.endDate <= to);
    });
  }

  function reportGroups(kind) {
    var map = new Map();
    reportItems().forEach(function (g) {
      var key =
        kind === "department"
          ? g.department || "غير محدد"
          : (g.assignee && g.assignee.displayName) || "غير معروف";
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(g);
    });
    return Array.from(map.entries())
      .map(function (pair) {
        return statGroup(pair[1], pair[0]);
      })
      .sort(function (a, b) {
        return b.late - a.late || b.score - a.score || a.name.localeCompare(b.name, "ar");
      });
  }

  function appendReportRows(bodyId, emptyId, rows) {
    var body = $(bodyId);
    if (!body) return;
    body.textContent = "";
    rows.forEach(function (g) {
      var row = el("tr");
      [g.name, g.total, g.active, g.late, g.approved, g.score + "%"].forEach(function (v) {
        row.appendChild(el("td", "", v));
      });
      body.appendChild(row);
    });
    var emptyEl = $(emptyId);
    if (emptyEl) emptyEl.hidden = rows.length > 0;
  }

  function renderReports() {
    var panel = $("eg-reports");
    if (!panel) return;
    panel.hidden = !manager;
    if (!manager) return;
    appendReportRows("eg-dept-rows", "eg-dept-empty", reportGroups("department"));
    appendReportRows("eg-employee-rows", "eg-employee-empty", reportGroups("employee"));
  }

  function exportReport() {
    var rows = [
      ["نوع التقرير", "الإدارة / الموظف", "عدد الأهداف", "نشطة", "متأخرة", "معتمدة", "الإنجاز المرجح"]
    ];
    [
      ["إدارة", "department"],
      ["موظف", "employee"]
    ].forEach(function (config) {
      reportGroups(config[1]).forEach(function (g) {
        rows.push([config[0], g.name, g.total, g.active, g.late, g.approved, g.score + "%"]);
      });
    });
    var csvCell = function (value) {
      var text = String(value);
      if (/^[\s]*[=+\-@]/.test(text)) text = "'" + text;
      return '"' + text.replace(/"/g, '""') + '"';
    };
    var csv =
      "\uFEFF" +
      rows
        .map(function (row) {
          return row.map(csvCell).join(",");
        })
        .join("\r\n");
    var blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = el("a");
    a.href = url;
    a.download = "تقرير-الأهداف-" + todayKey() + ".csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function detailField(parent, label, value) {
    var box = el("div");
    box.appendChild(el("strong", "", label));
    box.appendChild(el("p", "", value || "—"));
    parent.appendChild(box);
  }

  function showDetail(id, statusTextMsg, statusBad) {
    var g = goals.find(function (item) {
      return item.id === id;
    });
    if (!g) return;
    selectedId = id;

    var box = $("eg-detail");
    if (!box) return;
    box.textContent = "";
    box.hidden = false;

    var head = el("div", "eg-detail-head");
    var intro = el("div");
    intro.appendChild(el("h2", "", g.title));
    intro.appendChild(el("p", "eg-detail-intro", g.description || "لا يوجد وصف إضافي."));
    head.appendChild(intro);
    head.appendChild(el("span", "eg-pill " + g.status, statusText(g)));
    box.appendChild(head);

    var detailStatus = el("p", "eg-status eg-detail-status", statusTextMsg || "");
    detailStatus.id = "eg-detail-status";
    detailStatus.setAttribute("role", "status");
    detailStatus.setAttribute("aria-live", "polite");
    if (statusBad) detailStatus.classList.add("error");
    box.appendChild(detailStatus);

    var grid = el("div", "eg-detail-grid");
    [
      ["المستوى", levelText(g)],
      ["التصنيف", categoryLabels[g.category]],
      ["المسؤول", g.assignee && g.assignee.displayName],
      ["الإدارة", g.department],
      ["بداية الفترة", escDate(g.startDate)],
      ["نهاية الفترة", escDate(g.endDate)],
      ["المستهدف", g.targetValue > 0 ? g.targetValue + " " + (g.unit || "") : "غير محدد"],
      ["المحقق", g.targetValue > 0 ? g.actualValue + " " + (g.unit || "") : "—"],
      ["الوزن النسبي", String(g.weight || 1) + " / 100"],
      ["نسبة الإنجاز", String(g.progress || 0) + "%"]
    ].forEach(function (pair) {
      detailField(grid, pair[0], pair[1]);
    });
    box.appendChild(grid);

    var own = g.assignee && actor && g.assignee.key === actor.key;
    var canReview = manager && g.status === "pending_review";
    var canArchive = manager && g.status !== "approved" && g.status !== "cancelled";

    if (own && active(g)) {
      var form = el("form", "eg-update-form");
      var actualLabel = el("label", "", g.targetValue > 0 ? "الكمية / القيمة المحققة" : "نسبة الإنجاز");
      var actual = document.createElement("input");
      actual.type = "number";
      actual.min = "0";
      actual.max = g.targetValue > 0 ? "1000000000000" : "100";
      actual.step = g.targetValue > 0 ? "any" : "1";
      actual.name = g.targetValue > 0 ? "actualValue" : "progress";
      actual.value = g.targetValue > 0 ? String(g.actualValue || 0) : String(g.progress || 0);
      actualLabel.appendChild(actual);
      form.appendChild(actualLabel);

      var noteLabel = el("label", "");
      noteLabel.appendChild(el("span", "", "ملاحظة التحديث اليومي"));
      var note = document.createElement("textarea");
      note.name = "updateNote";
      note.rows = 2;
      note.maxLength = 2000;
      note.placeholder = "ما الذي أُنجز؟ وما الذي يحتاج متابعة؟";
      noteLabel.appendChild(note);
      noteLabel.classList.add("wide");
      form.appendChild(noteLabel);

      var save = el("button", "eg-primary", "حفظ التحديث");
      save.type = "submit";
      form.appendChild(save);

      form.addEventListener("submit", async function (event) {
        event.preventDefault();
        save.disabled = true;
        setMessage("eg-detail-status", "جارٍ حفظ التحديث...");
        try {
          var data = { updateNote: note.value };
          data[g.targetValue > 0 ? "actualValue" : "progress"] = Number(actual.value);
          await api("/api/employee-goals/" + encodeURIComponent(id), "PATCH", data);
          await load();
          showDetail(id, "تم حفظ التحديث بنجاح.");
        } catch (error) {
          setMessage("eg-detail-status", error.message, true);
        } finally {
          save.disabled = false;
        }
      });
      box.appendChild(form);

      if (Number(g.progress) >= 100) {
        var submit = el("button", "eg-secondary", "إرسال الإنجاز للمراجعة");
        submit.type = "button";
        submit.addEventListener("click", async function () {
          submit.disabled = true;
          setMessage("eg-detail-status", "جارٍ إرسال الإنجاز للمراجعة...");
          try {
            await api("/api/employee-goals/" + encodeURIComponent(id) + "/submit", "POST", {});
            await load();
            showDetail(id, "تم إرسال الإنجاز للمراجعة بنجاح.");
          } catch (error) {
            setMessage("eg-detail-status", error.message, true);
          } finally {
            submit.disabled = false;
          }
        });
        var actions = el("div", "eg-detail-actions");
        actions.appendChild(submit);
        box.appendChild(actions);
      }
    }

    if (canReview || canArchive) {
      var actionsBox = el("div", "eg-detail-actions");
      if (canReview) {
        var reviewNote = document.createElement("textarea");
        reviewNote.rows = 2;
        reviewNote.maxLength = 1000;
        reviewNote.placeholder = "ملاحظة الاعتماد أو سبب الإعادة";

        var approve = el("button", "eg-primary", "اعتماد الإنجاز");
        approve.type = "button";
        approve.addEventListener("click", async function () {
          approve.disabled = true;
          setMessage("eg-detail-status", "جارٍ اعتماد الإنجاز...");
          try {
            await api("/api/employee-goals/" + encodeURIComponent(id) + "/review", "POST", {
              decision: "approve",
              note: reviewNote.value
            });
            await load();
            showDetail(id, "تم اعتماد الإنجاز بنجاح.");
          } catch (error) {
            setMessage("eg-detail-status", error.message, true);
          } finally {
            approve.disabled = false;
          }
        });

        var returned = el("button", "eg-secondary", "إعادة للتحديث");
        returned.type = "button";
        returned.addEventListener("click", async function () {
          if (!reviewNote.value.trim()) {
            setMessage("eg-detail-status", "اكتب سبب إعادة الهدف أولاً.", true);
            reviewNote.focus();
            return;
          }
          returned.disabled = true;
          setMessage("eg-detail-status", "جارٍ إعادة الهدف للتحديث...");
          try {
            await api("/api/employee-goals/" + encodeURIComponent(id) + "/review", "POST", {
              decision: "return",
              note: reviewNote.value
            });
            await load();
            showDetail(id, "تمت إعادة الهدف للموظف للتحديث.");
          } catch (error) {
            setMessage("eg-detail-status", error.message, true);
          } finally {
            returned.disabled = false;
          }
        });

        actionsBox.appendChild(reviewNote);
        actionsBox.appendChild(approve);
        actionsBox.appendChild(returned);
      }

      if (canArchive) {
        var archive = el("button", "eg-secondary", "أرشفة الهدف");
        archive.type = "button";
        archive.addEventListener("click", async function () {
          var ok = await openConfirmDialog({
            title: "تأكيد أرشفة الهدف",
            message: "سيتم أرشفة الهدف مع الاحتفاظ الكامل بسجل إجراءاته وتحديثاته. هل تريد المتابعة؟",
            confirmText: "أرشفة الهدف",
            danger: true
          });
          if (!ok) return;
          archive.disabled = true;
          setMessage("eg-detail-status", "جارٍ أرشفة الهدف...");
          try {
            await api("/api/employee-goals/" + encodeURIComponent(id) + "/delete", "POST", {});
            await load();
            box.hidden = true;
          } catch (error) {
            setMessage("eg-detail-status", error.message, true);
          } finally {
            archive.disabled = false;
          }
        });
        actionsBox.appendChild(archive);
      }
      box.appendChild(actionsBox);
    }

    var history = el("div", "eg-history");
    history.appendChild(el("h3", "", "سجل التحديثات والمراجعة"));
    var list = el("ol", "");
    (g.events || [])
      .slice()
      .reverse()
      .forEach(function (event) {
        var line = el("li", "");
        var name = (event.actor && event.actor.displayName) || "مستخدم";
        var action =
          {
            created: "أنشأ الهدف",
            progress_updated: "حدّث الإنجاز",
            submitted: "أرسل للمراجعة",
            approved: "اعتمد الإنجاز",
            returned: "أعاد الهدف للتحديث",
            archived: "أرشف الهدف"
          }[event.action] || event.action;
        var time = event.at ? new Date(event.at).toLocaleString("ar") : "";
        line.appendChild(el("b", "", name + " — " + action));
        line.appendChild(
          el("span", "", " · " + time + " · " + (event.progress || 0) + "% · " + (event.note || ""))
        );
        list.appendChild(line);
      });
    history.appendChild(list);
    box.appendChild(history);
    box.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function populatePeople() {
    var select = $("eg-assignee");
    if (!select) return;
    select.textContent = "";
    var defaultOption = el("option", "", "المسؤول الحالي");
    defaultOption.value = "";
    select.appendChild(defaultOption);
    people.forEach(function (person) {
      var option = el(
        "option",
        "",
        person.displayName + (person.department ? " — " + person.department : "")
      );
      option.value = person.key;
      select.appendChild(option);
    });
    var wrap = $("eg-assignee-wrap");
    if (wrap) wrap.hidden = !manager;
  }

  async function load() {
    var data = await api("/api/employee-goals");
    goals = Array.isArray(data.goals) ? data.goals : [];
    manager = !!(data.permissions && data.permissions.manager);
    globalManager = !!(data.permissions && data.permissions.globalManager);
    scopeDepartment = String((data.permissions && data.permissions.scopeDepartment) || "");
    actor = (data.permissions && data.permissions.actor) || actor;
    people = Array.isArray(data.people) ? data.people : [];

    populatePeople();
    populateFilterDropdowns();
    if ($("eg-reports")) $("eg-reports").hidden = !manager;
    renderStats();
    renderList();
    renderReports();

    var levelSelect = $("eg-create-level");
    if (levelSelect) {
      levelSelect.disabled = !manager;
      var companyOption = levelSelect.querySelector('option[value="company"]');
      if (companyOption) companyOption.disabled = !!(manager && !globalManager);
      if (!manager) {
        levelSelect.value = "personal";
        levelSelect.closest("label").hidden = true;
        if ($("eg-department-wrap")) $("eg-department-wrap").hidden = true;
      } else {
        levelSelect.closest("label").hidden = false;
        if ($("eg-department-wrap")) $("eg-department-wrap").hidden = false;
      }
    }

    var form = $("eg-create-form");
    if (form) {
      if (!manager) {
        form.elements.department.value = (actor && actor.department) || "";
      } else if (!globalManager) {
        form.elements.department.value = scopeDepartment;
        form.elements.department.readOnly = true;
      } else {
        form.elements.department.readOnly = false;
      }
    }

    if (selectedId && $("eg-detail") && !$("eg-detail").hidden) {
      showDetail(selectedId);
    }
  }

  async function authorize() {
    var gate = $("eg-gate");
    var config = (window.TG && window.TG.C) || window.TGC || {};
    worker = String(config["رابط خادم الأدوات"] || config["رابط خادم الذكاء الاصطناعي"] || "")
      .trim()
      .replace(/\/+$/, "");
    if (!worker || !window.TG || typeof window.TG.getIdToken !== "function") {
      gate.textContent = "تعذر تهيئة الدخول. ارجع إلى مركز الأدوات وحدّث الصفحة.";
      return;
    }
    token = await window.TG.getIdToken().catch(function () {
      return null;
    });
    if (!token) {
      gate.textContent = "سجّل الدخول أولاً ثم افتح منظومة الأهداف والإنجازات.";
      return;
    }
    try {
      var permission = await api("/api/permissions");
      if (!permission.tools || permission.tools.employee_goals !== true) {
        throw new Error("لم تُمنح حسابك صلاحية استخدام منظومة الأهداف.");
      }
      actor = {
        key: permission.profile && permission.profile.username ? "i:" + permission.profile.username : "",
        displayName: (permission.profile && permission.profile.displayName) || "",
        department: ""
      };
      $("eg-app").hidden = false;
      gate.hidden = true;
      await load();
    } catch (error) {
      gate.textContent = error.message;
    }
  }

  var createForm = $("eg-create-form");
  if (createForm) {
    createForm.addEventListener("submit", async function (event) {
      event.preventDefault();
      var form = event.currentTarget;
      var fd = new FormData(form);
      var data = {
        title: fd.get("title"),
        description: fd.get("description"),
        level: manager ? fd.get("level") : "personal",
        category: fd.get("category"),
        department: manager ? fd.get("department") || scopeDepartment : scopeDepartment,
        startDate: fd.get("startDate"),
        endDate: fd.get("endDate"),
        targetValue: fd.get("targetValue"),
        unit: fd.get("unit"),
        weight: fd.get("weight"),
        assigneeKey: manager ? fd.get("assigneeKey") : ""
      };
      var button = $("eg-create-submit");
      button.disabled = true;
      setMessage("eg-create-status", "جارٍ حفظ الهدف...");
      try {
        await api("/api/employee-goals", "POST", data);
        form.reset();
        form.elements.weight.value = "10";
        if (!manager) {
          form.elements.level.value = "personal";
          form.elements.department.value = (actor && actor.department) || "";
        }
        setMessage("eg-create-status", "تم حفظ الهدف.");
        selectedId = "";
        await load();
      } catch (error) {
        setMessage("eg-create-status", error.message, true);
      } finally {
        button.disabled = false;
      }
    });
  }

  ["eg-search", "eg-level", "eg-category-filter", "eg-dept-filter", "eg-assignee-filter"].forEach(
    function (id) {
      var control = $(id);
      if (control) control.addEventListener(id === "eg-search" ? "input" : "change", renderList);
    }
  );

  var statusSelect = $("eg-status");
  if (statusSelect) {
    statusSelect.addEventListener("change", function () {
      var val = statusSelect.value;
      activeStatFilter = ["", "pending_review", "approved", "overdue", "due_soon"].includes(val)
        ? val
        : "";
      renderStats();
      renderList();
    });
  }

  var hideClosedEl = $("eg-hide-closed");
  if (hideClosedEl) hideClosedEl.addEventListener("change", renderList);

  ["eg-from", "eg-to"].forEach(function (id) {
    var control = $(id);
    if (control) control.addEventListener("change", renderReports);
  });

  var exportBtn = $("eg-export");
  if (exportBtn) exportBtn.addEventListener("click", exportReport);

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", authorize, { once: true });
  } else {
    authorize();
  }
})();