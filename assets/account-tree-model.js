(function (root) {
  "use strict";
  function text(value, max) {
    return String(value == null ? "" : value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, max || 180);
  }
  function id() {
    if (root.crypto && typeof root.crypto.randomUUID === "function") return root.crypto.randomUUID();
    return "acct-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
  }
  function normalizeAccount(raw) {
    raw = raw && typeof raw === "object" ? raw : {};
    return {
      id: text(raw.id, 100) || id(),
      code: text(raw.code || raw.accountNo, 40),
      name: text(raw.name, 140),
      nameEn: text(raw.nameEn, 140),
      parentId: text(raw.parentId, 100),
      classification: text(raw.classification, 60) || "other",
      accountType: text(raw.accountType, 20) || (text(raw.parentId, 100) ? "فرعي" : "رئيسي"),
      group: text(raw.group, 90),
      analyticType: text(raw.analyticType, 60) || "none",
      cashFlowType: text(raw.cashFlowType, 40) || "none",
      nature: text(raw.nature, 30) || "none",
      reportType: text(raw.reportType, 50) || "all",
      lastReconciliation: text(raw.lastReconciliation, 20),
      generalAccount: text(raw.generalAccount, 40),
      useCostCenters: raw.useCostCenters === true,
      useProjects: raw.useProjects === true,
      contractType: text(raw.contractType, 50) || "none",
      modeType: text(raw.modeType, 80),
      responsible: text(raw.responsible, 140),
      modeExtra: text(raw.modeExtra, 100),
      branch: text(raw.branch, 120),
      locked: raw.locked === true,
      productionLinked: raw.productionLinked === true,
      stopped: raw.stopped === true,
      notes: text(raw.notes, 1000),
      createdAt: Number(raw.createdAt) || Date.now(),
      updatedAt: Number(raw.updatedAt) || Number(raw.createdAt) || Date.now(),
      createdBy: text(raw.createdBy, 80) || "المستخدم الحالي",
      updatedBy: text(raw.updatedBy, 80) || text(raw.createdBy, 80) || "المستخدم الحالي"
    };
  }
  function compareCode(a, b) {
    return String(a.code || "").localeCompare(String(b.code || ""), "ar", { numeric: true, sensitivity: "base" });
  }
  function sorted(accounts) {
    return (Array.isArray(accounts) ? accounts : []).map(normalizeAccount).sort(compareCode);
  }
  function indexById(accounts) {
    return new Map((accounts || []).map(function (account) { return [account.id, account]; }));
  }
  function levelOf(account, byId, seen) {
    if (!account || !account.parentId) return 1;
    seen = seen || new Set();
    if (seen.has(account.id)) return 1;
    seen.add(account.id);
    var parent = byId.get(account.parentId);
    if (!parent) return 1;
    return 1 + levelOf(parent, byId, seen);
  }
  function parentCode(account, byId) {
    var parent = account && account.parentId ? byId.get(account.parentId) : null;
    return parent ? parent.code : "0";
  }
  function descendants(accounts, parentId) {
    var byParent = new Map();
    (accounts || []).forEach(function (account) {
      var list = byParent.get(account.parentId || "") || [];
      list.push(account);
      byParent.set(account.parentId || "", list);
    });
    var out = [], stack = (byParent.get(parentId) || []).slice();
    while (stack.length) {
      var current = stack.pop();
      if (!current || out.some(function (item) { return item.id === current.id; })) continue;
      out.push(current);
      stack = stack.concat(byParent.get(current.id) || []);
    }
    return out;
  }
  function validate(accounts, options) {
    var list = Array.isArray(accounts) ? accounts : [];
    var errors = [], warnings = [], ids = new Set(), codes = new Map(), byId = indexById(list);
    list.forEach(function (account) {
      if (!account || typeof account !== "object") return;
      if (!account.id || ids.has(account.id)) errors.push({ id: account.id, field: "id", message: "معرّف العنصر مكرر أو فارغ." });
      ids.add(account.id);
      if (!text(account.code, 40)) errors.push({ id: account.id, field: "code", message: "رمز العنصر مطلوب." });
      if (!text(account.name, 140)) errors.push({ id: account.id, field: "name", message: "اسم العنصر مطلوب." });
      var code = text(account.code, 40);
      if (code && codes.has(code)) errors.push({ id: account.id, field: "code", message: "رمز العنصر " + code + " مستخدم لأكثر من عنصر." });
      if (code) codes.set(code, account.id);
      if (account.parentId) {
        if (account.parentId === account.id) errors.push({ id: account.id, field: "parentId", message: "لا يمكن أن يكون العنصر أباً لنفسه." });
        else if (!byId.has(account.parentId)) errors.push({ id: account.id, field: "parentId", message: "العنصر الأعلى المحدد غير موجود." });

      }
    });
    list.forEach(function (account) {
      var visited = new Set(), cursor = account;
      while (cursor && cursor.parentId) {
        if (visited.has(cursor.id)) {
          errors.push({ id: account.id, field: "parentId", message: "يوجد ارتباط دائري في الشجرة." });
          break;
        }
        visited.add(cursor.id);
        cursor = byId.get(cursor.parentId);
      }
    });
    // Accounting hierarchy & consistency warnings (non-fatal)
    var mode = (options && options.mode) ? String(options.mode) : "accounts";
    var childCount = new Map();
    list.forEach(function (account) {
      if (account && account.parentId && byId.has(account.parentId)) {
        childCount.set(account.parentId, (childCount.get(account.parentId) || 0) + 1);
      }
    });
    list.forEach(function (account) {
      if (!account || typeof account !== "object") return;
      var accCode = text(account.code, 40);
      var count = childCount.get(account.id) || 0;
      if (account.accountType === "فرعي" && count > 0) {
        warnings.push({ id: account.id, field: "accountType", message: "الحساب «" + accCode + "» فرعي لكنه يحتوي على " + count + " تفريع." });
      } else if (account.accountType === "رئيسي" && count === 0) {
        warnings.push({ id: account.id, field: "accountType", message: "الحساب الرئيسي «" + accCode + "» لا يحتوي على أي تفريعات." });
      }
      if (account.parentId && byId.has(account.parentId)) {
        var parent = byId.get(account.parentId);
        var pCode = text(parent.code, 40);
        if (mode !== "org_structure" && /^\d+$/.test(accCode) && /^\d+$/.test(pCode) && !accCode.startsWith(pCode)) {
          warnings.push({ id: account.id, field: "code", message: "بادئة الرمز «" + accCode + "» لا تطابق رمز الأب «" + pCode + "»." });
        }
        if (mode === "accounts") {
          if (account.nature && account.nature !== "none" && parent.nature && parent.nature !== "none" && account.nature !== parent.nature) {
            warnings.push({ id: account.id, field: "nature", message: "طبيعة الحساب «" + accCode + "» تخالف طبيعة الأب «" + pCode + "»." });
          }
          if (account.reportType && account.reportType !== "all" && parent.reportType && parent.reportType !== "all" && account.reportType !== parent.reportType) {
            warnings.push({ id: account.id, field: "reportType", message: "نوع التقرير للحساب «" + accCode + "» يخالف نوع تقرير الأب «" + pCode + "»." });
          }
        }
      }
    });
    return { valid: errors.length === 0, errors: errors, warnings: warnings };
  }
  function exportRows(accounts) {
    var list = sorted(accounts), byId = indexById(list);
    return list.map(function (account) {
      return [
        account.code,
        account.name,
        levelOf(account, byId),
        account.accountType,
        parentCode(account, byId)
      ];
    });
  }
  function detailRows(accounts) {
    var list = sorted(accounts), byId = indexById(list);
    return list.map(function (a) {
      return [
        a.code, a.name, a.nameEn, parentCode(a, byId), levelOf(a, byId), a.classification,
        a.accountType, a.group, a.analyticType, a.cashFlowType, a.nature, a.reportType,
        a.lastReconciliation, a.generalAccount, a.useCostCenters ? "نعم" : "لا",
        a.useProjects ? "نعم" : "لا", a.contractType, a.modeType, a.responsible, a.modeExtra, a.branch, a.locked ? "نعم" : "لا",
        a.productionLinked ? "نعم" : "لا", a.stopped ? "نعم" : "لا", a.notes,
        new Date(a.createdAt).toISOString(), new Date(a.updatedAt).toISOString()
      ];
    });
  }

  function organizationLayout(accounts, options) {
    options = options || {};
    var cardWidth = Math.max(180, Number(options.cardWidth) || 236);
    var cardHeight = Math.max(92, Number(options.cardHeight) || 122);
    var gapX = Math.max(18, Number(options.gapX) || 48);
    var gapY = Math.max(35, Number(options.gapY) || 82);
    var rootGap = Math.max(24, Number(options.rootGap) || 70);
    var margin = Math.max(24, Number(options.margin) || 58);
    var list = sorted(accounts), byId = indexById(list), children = new Map();
    list.forEach(function (account) {
      var parentId = account.parentId && byId.has(account.parentId) ? account.parentId : "";
      var siblings = children.get(parentId) || [];
      siblings.push(account);
      children.set(parentId, siblings);
    });
    var roots = children.get("") || [], visited = new Set(), depths = new Map(), postOrder = [];
    function visitFrom(rootAccount, rootDepth) {
      var stack = [{ account: rootAccount, depth: rootDepth, exit: false }];
      while (stack.length) {
        var frame = stack.pop(), account = frame.account;
        if (frame.exit) { postOrder.push(account); continue; }
        if (!account || visited.has(account.id)) continue;
        visited.add(account.id);
        depths.set(account.id, frame.depth);
        stack.push({ account: account, depth: frame.depth, exit: true });
        var nested = children.get(account.id) || [];
        for (var i = nested.length - 1; i >= 0; i--) {
          if (!visited.has(nested[i].id)) stack.push({ account: nested[i], depth: frame.depth + 1, exit: false });
        }
      }
    }
    roots.forEach(function (account) { visitFrom(account, 0); });
    // Keep malformed or disconnected legacy records visible as additional roots.
    list.forEach(function (account) {
      if (!visited.has(account.id)) {
        var existing = children.get(account.id) || [];
        if (account.parentId && byId.has(account.parentId)) {
          var parentChildren = children.get(account.parentId) || [];
          children.set(account.parentId, parentChildren.filter(function (item) { return item.id !== account.id; }));
        }
        children.set("", (children.get("") || []).concat([account]));
        visitFrom(account, 0);
      }
    });
    var widths = new Map();
    postOrder.forEach(function (account) {
      var nested = children.get(account.id) || [];
      var childrenWidth = nested.reduce(function (sum, child) {
        return sum + (widths.get(child.id) || cardWidth);
      }, 0) + Math.max(0, nested.length - 1) * gapX;
      widths.set(account.id, Math.max(cardWidth, childrenWidth));
    });
    roots = children.get("") || [];
    var rootWidth = roots.reduce(function (sum, account) {
      return sum + (widths.get(account.id) || cardWidth);
    }, 0) + Math.max(0, roots.length - 1) * rootGap;
    var placements = [], byPosition = new Map(), edges = [], maxDepth = 0;
    var rootStart = margin;
    roots.forEach(function (rootAccount) {
      var width = widths.get(rootAccount.id) || cardWidth;
      var stack = [{ account: rootAccount, start: rootStart, depth: 0 }];
      while (stack.length) {
        var frame = stack.pop(), account = frame.account;
        var span = widths.get(account.id) || cardWidth;
        var x = frame.start + (span - cardWidth) / 2;
        var y = margin + frame.depth * (cardHeight + gapY);
        var nested = children.get(account.id) || [];
        var placed = {
          id: account.id, code: account.code, name: account.name, nameEn: account.nameEn,
          parentId: account.parentId || "", accountType: account.accountType || "",
          modeType: account.modeType || "", responsible: account.responsible || "",
          modeExtra: account.modeExtra || "", branch: account.branch || "",
          notes: account.notes || "", level: frame.depth + 1,
          x: x, y: y, width: cardWidth, height: cardHeight,
          centerX: x + cardWidth / 2, centerY: y + cardHeight / 2,
          subtreeWidth: span, childrenCount: nested.length
        };
        placements.push(placed); byPosition.set(account.id, placed);
        maxDepth = Math.max(maxDepth, frame.depth);
        var childStart = frame.start;
        var childrenFrames = [];
        nested.forEach(function (child) {
          childrenFrames.push({ account: child, start: childStart, depth: frame.depth + 1 });
          childStart += (widths.get(child.id) || cardWidth) + gapX;
        });
        for (var j = childrenFrames.length - 1; j >= 0; j--) stack.push(childrenFrames[j]);
      }
      rootStart += width + rootGap;
    });
    placements.forEach(function (node) {
      var parent = byPosition.get(node.parentId);
      if (parent && parent.id !== node.id) edges.push({
        id: parent.id + "->" + node.id,
        from: parent.id, to: node.id,
        x1: parent.centerX, y1: parent.y + parent.height,
        x2: node.centerX, y2: node.y
      });
    });
    return {
      nodes: placements, edges: edges,
      width: Math.max(cardWidth + margin * 2, rootWidth + margin * 2),
      height: margin * 2 + (maxDepth + 1) * cardHeight + maxDepth * gapY,
      cardWidth: cardWidth, cardHeight: cardHeight,
      gapX: gapX, gapY: gapY, margin: margin
    };
  }

  function suggestNextCode(accounts, parentId) {
    var list = Array.isArray(accounts) ? accounts : [];
    var pid = text(parentId, 100);
    var byId = indexById(list);
    var siblings = list.filter(function (a) { return (a.parentId || "") === pid; });
    var parent = pid ? byId.get(pid) : null;
    var pCode = parent ? text(parent.code, 40) : "";
    if (!siblings.length) {
      if (!pCode) return "1";
      return /^\d+$/.test(pCode) ? pCode + "01" : pCode + "-01";
    }
    var numericSibs = siblings
      .map(function (a) { return text(a.code, 40); })
      .filter(function (c) { return /^\d+$/.test(c); });
    if (numericSibs.length) {
      numericSibs.sort(compareCode);
      var last = numericSibs[numericSibs.length - 1];
      var nextVal = BigInt(last) + 1n;
      var padded = String(nextVal);
      if (padded.length < last.length) padded = padded.padStart(last.length, "0");
      return padded;
    }
    return (pCode ? pCode + "-" : "") + String(siblings.length + 1).padStart(2, "0");
  }

  function makeTpl(items) {
    var codeToId = {};
    return items.map(function (it, idx) {
      var aid = "tpl_" + (idx + 1) + "_" + it.code;
      codeToId[it.code] = aid;
      return normalizeAccount({
        id: aid,
        code: it.code,
        name: it.name,
        nameEn: it.nameEn || "",
        parentId: it.parent ? (codeToId[it.parent] || "") : "",
        accountType: it.type,
        nature: it.nature || "none",
        reportType: it.report || "all",
        classification: it.cls || "other"
      });
    });
  }

  var STARTER_TEMPLATES = {
    commercial: {
      label: "دليل تجاري مبسط",
      accounts: makeTpl([
        { code: "1", name: "الأصول", nameEn: "Assets", type: "رئيسي", nature: "debit", report: "balance_sheet" },
        { code: "11", name: "الأصول المتداولة", nameEn: "Current Assets", parent: "1", type: "رئيسي", nature: "debit", report: "balance_sheet" },
        { code: "1101", name: "الصندوق والبنوك", nameEn: "Cash & Banks", parent: "11", type: "فرعي", nature: "debit", report: "balance_sheet" },
        { code: "1102", name: "العملاء والذمم المدينة", nameEn: "Receivables", parent: "11", type: "فرعي", nature: "debit", report: "balance_sheet" },
        { code: "1103", name: "مخزون البضاعة", nameEn: "Inventory", parent: "11", type: "فرعي", nature: "debit", report: "balance_sheet" },
        { code: "2", name: "الخصوم", nameEn: "Liabilities", type: "رئيسي", nature: "credit", report: "balance_sheet" },
        { code: "21", name: "الموردون والذمم الدائنة", nameEn: "Payables", parent: "2", type: "فرعي", nature: "credit", report: "balance_sheet" },
        { code: "3", name: "حقوق الملكية", nameEn: "Equity", type: "رئيسي", nature: "credit", report: "balance_sheet" },
        { code: "31", name: "رأس المال", nameEn: "Capital", parent: "3", type: "فرعي", nature: "credit", report: "balance_sheet" },
        { code: "4", name: "الإيرادات", nameEn: "Revenues", type: "رئيسي", nature: "credit", report: "income_statement" },
        { code: "41", name: "إيرادات المبيعات", nameEn: "Sales Revenue", parent: "4", type: "فرعي", nature: "credit", report: "income_statement" },
        { code: "5", name: "المصروفات", nameEn: "Expenses", type: "رئيسي", nature: "debit", report: "income_statement" },
        { code: "51", name: "تكلفة المبيعات", nameEn: "COGS", parent: "5", type: "فرعي", nature: "debit", report: "income_statement" },
        { code: "52", name: "المصروفات التشغيلية", nameEn: "Operating Expenses", parent: "5", type: "فرعي", nature: "debit", report: "income_statement" }
      ])
    },
    industrial: {
      label: "دليل صناعي مبسط",
      accounts: makeTpl([
        { code: "1", name: "الأصول", type: "رئيسي", nature: "debit", report: "balance_sheet" },
        { code: "11", name: "الأصول المتداولة", parent: "1", type: "رئيسي", nature: "debit", report: "balance_sheet" },
        { code: "1101", name: "النقدية بالصندوق والبنك", parent: "11", type: "فرعي", nature: "debit", report: "balance_sheet" },
        { code: "1102", name: "مخزون المواد الخام", parent: "11", type: "فرعي", nature: "debit", report: "balance_sheet" },
        { code: "1103", name: "الإنتاج تحت التشغيل", parent: "11", type: "فرعي", nature: "debit", report: "balance_sheet" },
        { code: "1104", name: "المنتجات تامة الصنع", parent: "11", type: "فرعي", nature: "debit", report: "balance_sheet" },
        { code: "12", name: "الأصول الثابتة", parent: "1", type: "رئيسي", nature: "debit", report: "balance_sheet" },
        { code: "1201", name: "الآلات والمعدات الصناعية", parent: "12", type: "فرعي", nature: "debit", report: "balance_sheet" },
        { code: "2", name: "الخصوم", type: "رئيسي", nature: "credit", report: "balance_sheet" },
        { code: "21", name: "موردو المواد الخام", parent: "2", type: "فرعي", nature: "credit", report: "balance_sheet" },
        { code: "4", name: "الإيرادات", type: "رئيسي", nature: "credit", report: "income_statement" },
        { code: "41", name: "مبيعات المنتجات المصنعة", parent: "4", type: "فرعي", nature: "credit", report: "income_statement" },
        { code: "5", name: "التكاليف والمصروفات", type: "رئيسي", nature: "debit", report: "income_statement" },
        { code: "51", name: "تكاليف التصنيع المباشرة", parent: "5", type: "فرعي", nature: "debit", report: "income_statement" },
        { code: "52", name: "الأجور والعمل الإضافي", parent: "5", type: "فرعي", nature: "debit", report: "income_statement" }
      ])
    },
    service: {
      label: "دليل خدمي مبسط",
      accounts: makeTpl([
        { code: "1", name: "الأصول", type: "رئيسي", nature: "debit", report: "balance_sheet" },
        { code: "11", name: "النقدية والذمم", parent: "1", type: "رئيسي", nature: "debit", report: "balance_sheet" },
        { code: "1101", name: "الحسابات البنكية", parent: "11", type: "فرعي", nature: "debit", report: "balance_sheet" },
        { code: "1102", name: "ذمم العملاء", parent: "11", type: "فرعي", nature: "debit", report: "balance_sheet" },
        { code: "2", name: "الخصوم", type: "رئيسي", nature: "credit", report: "balance_sheet" },
        { code: "21", name: "مصروفات مستحقة وموردون", parent: "2", type: "فرعي", nature: "credit", report: "balance_sheet" },
        { code: "3", name: "حقوق الملكية", type: "رئيسي", nature: "credit", report: "balance_sheet" },
        { code: "31", name: "رأس المال والأرباح المبقاة", parent: "3", type: "فرعي", nature: "credit", report: "balance_sheet" },
        { code: "4", name: "إيرادات الخدمات", type: "رئيسي", nature: "credit", report: "income_statement" },
        { code: "41", name: "أتعاب وعقود خدمات", parent: "4", type: "فرعي", nature: "credit", report: "income_statement" },
        { code: "5", name: "المصروفات العمومية", type: "رئيسي", nature: "debit", report: "income_statement" },
        { code: "51", name: "رواتب وأجور", parent: "5", type: "فرعي", nature: "debit", report: "income_statement" },
        { code: "52", name: "إيجارات ومرافق", parent: "5", type: "فرعي", nature: "debit", report: "income_statement" }
      ])
    }
  };

  function preExportAudit(accounts, mode) {
    var list = Array.isArray(accounts) ? accounts : [];
    var validation = validate(list, { mode: mode || "accounts" });
    var mainCount = 0, subCount = 0, missingNature = 0, missingReportType = 0;
    list.forEach(function (a) {
      if (!a) return;
      if (a.accountType === "رئيسي") mainCount += 1;
      else subCount += 1;
      if (!a.nature || a.nature === "none") missingNature += 1;
      if (!a.reportType || a.reportType === "all") missingReportType += 1;
    });
    return {
      total: list.length,
      mainCount: mainCount,
      subCount: subCount,
      missingNature: missingNature,
      missingReportType: missingReportType,
      errors: validation.errors.length,
      warnings: validation.warnings.length,
      valid: validation.valid
    };
  }

  function onyxProExport(accounts) {
    var list = sorted(accounts), byId = indexById(list);
    var headers = [
      "رقم الحساب", "اسم الحساب عربي", "اسم الحساب إنجليزي",
      "الحساب الأب", "المستوى", "نوع الحساب (1=رئيسي، 2=فرعي)",
      "طبيعة الحساب", "نوع التقرير الختامي"
    ];
    var rows = list.map(function (a) {
      return [
        a.code,
        a.name,
        a.nameEn || "",
        parentCode(a, byId),
        levelOf(a, byId),
        a.accountType === "رئيسي" ? 1 : 2,
        a.nature === "debit" ? "مدين" : (a.nature === "credit" ? "دائن" : "غير محدد"),
        a.reportType === "balance_sheet" ? "الميزانية" : (a.reportType === "income_statement" ? "قائمة الدخل" : "الكل")
      ];
    });
    return { headers: headers, rows: rows };
  }

  root.AccountTreeModel = {
    normalizeAccount: normalizeAccount,
    sorted: sorted,
    indexById: indexById,
    levelOf: levelOf,
    parentCode: parentCode,
    descendants: descendants,
    validate: validate,
    exportRows: exportRows,
    detailRows: detailRows,
    compareCode: compareCode,
    organizationLayout: organizationLayout,
    suggestNextCode: suggestNextCode,
    starterTemplates: STARTER_TEMPLATES,
    preExportAudit: preExportAudit,
    onyxProExport: onyxProExport
  };
})(typeof window !== "undefined" ? window : globalThis);
