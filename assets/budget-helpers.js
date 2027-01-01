(function (root) {
  "use strict";

  function round2(value) {
    var n = Number(value);
    if (!Number.isFinite(n)) return 0;
    return Math.round((n + Number.EPSILON) * 100) / 100;
  }

  function distributeEvenly(total, periodCount) {
    var count = Math.floor(Number(periodCount));
    if (!Number.isFinite(count) || count <= 0) return [];
    var roundedTotal = round2(total);
    var totalCents = Math.round(roundedTotal * 100);
    var baseCents = Math.floor(totalCents / count);
    var out = [];
    var running = 0;
    for (var i = 0; i < count; i += 1) {
      if (i === count - 1) {
        out.push(round2((totalCents - running) / 100));
      } else {
        out.push(round2(baseCents / 100));
        running += baseCents;
      }
    }
    return out;
  }

  function applyPercentAdjustment(amount, percent) {
    var base = Number(amount);
    var pct = Number(percent);
    if (!Number.isFinite(base)) return 0;
    if (!Number.isFinite(pct) || pct === 0) return round2(base);
    return round2(base * (1 + pct / 100));
  }

  function extractPostingAccountsFromTree(treeState) {
    try {
      var parsed = typeof treeState === "string" ? JSON.parse(treeState) : treeState;
      var list = Array.isArray(parsed)
        ? parsed
        : (parsed && Array.isArray(parsed.accounts) ? parsed.accounts : []);
      return list
        .filter(function (a) {
          return a && typeof a === "object" && a.accountType === "فرعي" && String(a.code || "").trim();
        })
        .map(function (a) {
          return {
            code: String(a.code || "").trim(),
            name: String(a.name || "").trim(),
            parentCode: ""
          };
        });
    } catch (err) {
      return [];
    }
  }

  function cloneBudgetAccounts(accounts, percent) {
    var list = Array.isArray(accounts) ? accounts : [];
    var pct = Number(percent);
    var hasPct = Number.isFinite(pct) && pct !== 0;
    return list.map(function (a) {
      var periods = Array.isArray(a.periodAmounts)
        ? a.periodAmounts.map(function (v) {
            return v === null || v === undefined || v === "" ? null : (hasPct ? applyPercentAdjustment(v, pct) : round2(v));
          })
        : [];
      var avg = a.monthlyAverage === null || a.monthlyAverage === undefined || a.monthlyAverage === ""
        ? null
        : (hasPct ? applyPercentAdjustment(a.monthlyAverage, pct) : round2(a.monthlyAverage));
      var total = a.totalAmount === null || a.totalAmount === undefined || a.totalAmount === ""
        ? null
        : (hasPct ? applyPercentAdjustment(a.totalAmount, pct) : round2(a.totalAmount));
      return Object.assign({}, a, {
        periodAmounts: periods,
        monthlyAverage: avg,
        totalAmount: total
      });
    });
  }

  root.BudgetHelpers = {
    round2: round2,
    distributeEvenly: distributeEvenly,
    applyPercentAdjustment: applyPercentAdjustment,
    extractPostingAccountsFromTree: extractPostingAccountsFromTree,
    cloneBudgetAccounts: cloneBudgetAccounts
  };
})(typeof window !== "undefined" ? window : globalThis);
