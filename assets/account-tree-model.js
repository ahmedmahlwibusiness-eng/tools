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
      accountType: text(raw.accountType, 20) || "فرعي",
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
      if (!account.id || ids.has(account.id)) errors.push({ id: account.id, field: "id", message: "معرّف الحساب مكرر أو فارغ." });
      ids.add(account.id);
      if (!text(account.code, 40)) errors.push({ id: account.id, field: "code", message: "رقم الحساب مطلوب." });
      if (!text(account.name, 140)) errors.push({ id: account.id, field: "name", message: "اسم الحساب مطلوب." });
      var code = text(account.code, 40);
      if (code && codes.has(code)) errors.push({ id: account.id, field: "code", message: "رقم الحساب " + code + " مستخدم لأكثر من حساب." });
      if (code) codes.set(code, account.id);
      if (account.parentId) {
        if (account.parentId === account.id) errors.push({ id: account.id, field: "parentId", message: "لا يمكن أن يكون الحساب أباً لنفسه." });
        else if (!byId.has(account.parentId)) errors.push({ id: account.id, field: "parentId", message: "الحساب الرئيسي المحدد غير موجود." });
        else {
          var parent = byId.get(account.parentId);
          if (code && parent.code && code.indexOf(parent.code) !== 0) warnings.push({ id: account.id, field: "code", message: "رقم الحساب لا يبدأ برقم الحساب الرئيسي؛ راجع تسلسل الدليل." });
        }
      }
    });
    list.forEach(function (account) {
      var visited = new Set(), cursor = account;
      while (cursor && cursor.parentId) {
        if (visited.has(cursor.id)) {
          errors.push({ id: account.id, field: "parentId", message: "يوجد ارتباط دائري في شجرة الحسابات." });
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
      var children = list.some(function (item) { return item.parentId === account.id; });
      return [
        account.code,
        account.name,
        levelOf(account, byId),
        children ? "رئيسي" : "فرعي",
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
        a.useProjects ? "نعم" : "لا", a.contractType, a.locked ? "نعم" : "لا",
        a.productionLinked ? "نعم" : "لا", a.stopped ? "نعم" : "لا", a.notes,
        new Date(a.createdAt).toISOString(), new Date(a.updatedAt).toISOString()
      ];
    });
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
    compareCode: compareCode
  };
})(typeof window !== "undefined" ? window : globalThis);
