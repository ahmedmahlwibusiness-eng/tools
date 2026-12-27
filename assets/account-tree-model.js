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
  function validate(accounts) {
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
    organizationLayout: organizationLayout
  };
})(typeof window !== "undefined" ? window : globalThis);
