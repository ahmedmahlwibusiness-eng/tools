"""محرك المطابقة: المصدر الوحيد للحقيقة."""
import re
from bisect import bisect_left
from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import timedelta
from decimal import Decimal
from itertools import combinations

from rapidfuzz import fuzz

KNOWN = set("SAR YER USD EUR AED KWD QAR OMR BHD JOD IQD EGP GBP LBP SYP SDG LYD TND DZD MAD TRY CNY JPY CHF INR".split())

def components(links):
    """links: [(سجلات الأول، سجلات الثاني)]. يجمع كل الاحتمالات المتشابكة دون إسقاط أي سجل."""
    parent = {}
    def root(x):
        while parent.setdefault(x, x) is not x:
            parent[x] = parent[parent[x]]; x = parent[x]
        return x
    for a, b in links:
        first = root((a + b)[0])
        for r in a + b: parent[root(r)] = first
    out = {}
    for a, b in links:
        g = out.setdefault(root((a + b)[0]), ({}, {}, []))
        g[0].update(dict.fromkeys(a)); g[1].update(dict.fromkeys(b)); g[2].append((a, b))
    return [(list(a), list(b), linked_pairs) for a, b, linked_pairs in out.values()]

@dataclass
class Config:
    direction: str
    tolerance: Decimal = Decimal("0")
    days: int = 3
    max_group: int = 4
    name_score: int = 85
    aliases: dict | None = None
    def __post_init__(self):
        if self.direction not in ("same", "mirror"): raise ValueError("direction: same أو mirror")
        if not 2 <= self.max_group <= 6: raise ValueError("max_group بين 2 و6")
        self.tolerance = Decimal(str(self.tolerance))
        if not self.tolerance.is_finite() or not 0 <= self.tolerance <= 1000: raise ValueError("سماحية المبلغ رقم بين 0 و1000")
        if not 0 <= self.days <= 366: raise ValueError("سماحية الأيام بين 0 و366")
        if not 0 <= self.name_score <= 100: raise ValueError("درجة الاسم بين 0 و100")

def norm(s):
    s = re.sub(r"[\u064B-\u0652\u0640]", "", s.lower()).translate(str.maketrans("أإآةى", "اااهي"))
    return " ".join(w for w in re.findall(r"\w+", s) if w not in {"شركه", "موسسه", "مؤسسه", "co", "ltd"})

AR = dict(zip("بتثجحخدذرزسشصضطظغفقكلمنه", "bttjhkddrzsssdtzgfkklmnh", strict=True))
def bones(s):
    """الحروف الساكنة، لمقارنة الاسم العربي بكتابته اللاتينية."""
    if re.search("[a-z]", s):
        s = s.replace("kh", "k").replace("sh", "s").replace("th", "t")
        s = re.sub("[aeiouyw ]", "", s.translate(str.maketrans("cqpv", "kkbf")))
    else: s = "".join(AR.get(c, "") for c in re.sub(r"\bال", "", s))
    return re.sub(r"(.)\1+", r"\1", s)

def similarity(x, y):
    if not x or not y: return 0
    if bool(re.search("[a-z]", x)) != bool(re.search("[a-z]", y)):
        return 85 if len(bones(x)) > 2 and bones(x) == bones(y) else 0
    return fuzz.token_sort_ratio(x, y)

def run(records, cfg, progress=lambda p: None):
    results = []
    free = {s: [r for r in records if r.side == s and not r.errors] for s in "AB"}
    value = lambda r: -r.amount if r.side == "B" and cfg.direction == "mirror" else r.amount
    total = lambda rs: sum((value(r) for r in rs), Decimal(0))
    alias = {norm(k): norm(v) for k, v in (cfg.aliases or {}).items()}
    name = lambda r: alias.get(norm(r.name), norm(r.name))
    score = lambda a, b: similarity(name(a), name(b))
    agree = lambda first, second: not (first and second) or first == second
    same_acc = lambda a, b: agree(a.account, b.account) and agree(a.analytic, b.analytic)
    code = lambda record: record.analytic or record.account

    def emit(status, a, b, reason):
        cur = {r.currency for r in a + b}
        if status == "MATCHED" and not cur <= KNOWN: status, reason = "REVIEW_REQUIRED", reason + "؛ العملة غير معروفة"
        results.append(dict(status=status, a=a, b=b, reason=reason, currency="/".join(sorted(cur)),
                            difference=total(a) - total(b)))
        for r in a: free["A"].remove(r)
        for r in b: free["B"].remove(r)

    def one_to_one(rule, reason, confident):
        index = defaultdict(list)
        for position, b in enumerate(free["B"]):
            index[b.currency].append((value(b), position, b))
        for rows in index.values(): rows.sort()
        links = []
        for n, a in enumerate(free["A"]):
            if n % 200 == 0: progress(0)
            rows, v = index.get(a.currency, []), value(a)
            for i in range(bisect_left(rows, (v - cfg.tolerance,)), len(rows)):
                amount, _, b = rows[i]
                if amount > v + cfg.tolerance: break
                if (a.date is None and b.date is None or a.date and b.date and abs((a.date - b.date).days) <= cfg.days) and rule(a, b):
                    links.append(([a], [b]))
        for a, b, found in components(links):
            unique = len(found) == 1
            ok = unique and confident(a[0], b[0]) and same_acc(a[0], b[0])
            note = f"؛ تشابه الاسم {score(a[0], b[0]):.0f}%" if unique else f"؛ أكثر من مرشح ({len(a)} مقابل {len(b)})"
            emit("MATCHED" if ok else "REVIEW_REQUIRED", a, b, reason + note)

    progress(10)
    keys = defaultdict(lambda: {"A": [], "B": []})
    for side in "AB":
        for record in free[side]:
            if record.ref: keys[record.currency, record.ref][side].append(record)
    for group in keys.values():
        a, b = group["A"], group["B"]
        if not a or not b or len(a) + len(b) <= 2 or sorted(map(value, a)) == sorted(map(value, b)): continue
        split = (min(len(a), len(b)) == 1 and max(len(a), len(b)) <= cfg.max_group and abs(total(a) - total(b)) <= cfg.tolerance
                 and all((x.date is None and y.date is None or x.date and y.date and abs((x.date - y.date).days) <= cfg.days) and same_acc(x, y) for x in a for y in b))
        emit("MATCHED" if split else "REVIEW_REQUIRED", a, b,
             "مجموعة بنفس المرجع" if split else f"مرجع مكرر: إجمالي الأول {total(a)}، إجمالي الثاني {total(b)}")
    one_to_one(lambda a, b: a.ref and a.ref == b.ref, "المرجع", lambda a, b: True)
    progress(30)
    zeros = lambda a, b: a.ref and b.ref and a.ref != b.ref and a.ref.lstrip("0") == b.ref.lstrip("0")
    one_to_one(zeros, "المرجعان يختلفان في أصفار بادئة", lambda a, b: False)
    one_to_one(lambda a, b: same_acc(a, b) and bool(code(a)) and
               (code(a) == code(b) or bool(a.account) and a.account == b.account),
               "رقم الحساب والمبلغ",
               lambda a, b: code(a) == code(b) or bool(a.analytic) == bool(b.analytic))
    inside = lambda x, y: len(x.ref) >= 4 and x.ref in re.findall(r"[\w-]+", f"{y.name} {y.description}")
    one_to_one(lambda a, b: inside(a, b) or inside(b, a), "المرجع داخل البيان", lambda a, b: True)
    one_to_one(lambda a, b: score(a, b) >= cfg.name_score, "الاسم والمبلغ والتاريخ",
               lambda a, b: not (a.ref and b.ref and a.ref != b.ref))
    progress(50)
    bare = lambda a, b: not (a.name or code(a) or b.name or code(b))
    one_to_one(bare, "المبلغ والتاريخ فقط", lambda a, b: False)
    links, unchecked = {}, set()
    for one_side, many_side in (("A", "B"), ("B", "A")):
        index = defaultdict(list)
        for record in free[many_side]: index[record.currency, record.date].append(record)
        for one in free[one_side]:
            progress(60)
            dates = [None] if one.date is None else [one.date + timedelta(d) for d in range(-cfg.days, cfg.days + 1)]
            candidates = [record for day in dates for record in index.get((one.currency, day), [])
                          if same_acc(one, record) and value(record) * value(one) > 0
                          and abs(value(record)) <= abs(value(one)) + cfg.tolerance]
            if len(candidates) > 30: unchecked.update(map(id, [one, *candidates])); continue
            found = []
            for size in range(2, cfg.max_group + 1):
                for i, combo in enumerate(combinations(candidates, size)):
                    if i % 20000 == 0: progress(0)
                    if abs(total(combo) - value(one)) <= cfg.tolerance: found.append(list(combo))
                    if len(found) > 20: break
                if len(found) > 20: break
            if len(found) > 20: found = [candidates]
            for combo in found:
                a, b = ([one], combo) if one_side == "A" else (combo, [one])
                links[frozenset(a), frozenset(b)] = (a, b)
    for a, b, found in components(list(links.values())):
        one, many = (a[0], b) if len(a) == 1 else (b[0], a)
        strong = (len(found) == 1 and min(len(a), len(b)) == 1 and abs(total(a) - total(b)) <= cfg.tolerance
                  and all(score(one, r) >= cfg.name_score or (code(one) and code(one) == code(r)) for r in many))
        emit("MATCHED" if strong else "REVIEW_REQUIRED", a, b,
             "مجموعة وحيدة" if len(found) == 1 else "تعدد التركيبات المحتملة")
    for normalized_name, currency in sorted({(name(r), r.currency) for r in free["A"] if name(r)}):
        a = [r for r in free["A"] if name(r) == normalized_name and r.currency == currency]
        b = [r for r in free["B"] if name(r) == normalized_name and r.currency == currency]
        if len(a) > 1 and len(b) > 1 and abs(total(a) - total(b)) <= cfg.tolerance and all(
            (x.date is None and y.date is None or x.date and y.date and abs((x.date - y.date).days) <= cfg.days)
            and same_acc(x, y) for x in a for y in b
        ):
            emit("REVIEW_REQUIRED", a, b, f"مجموعة بمجموعة: {len(a)} مقابل {len(b)}")
    progress(70)
    one_to_one(lambda a, b: True, "المبلغ والتاريخ فقط", lambda a, b: False)
    by_ref = defaultdict(list)
    for record in free["B"]: by_ref[record.currency, record.ref].append(record)
    for a in free["A"][:]:
        b = [record for record in by_ref.get((a.currency, a.ref), []) if a.ref and record in free["B"]]
        if len(b) == 1: emit("UNMATCHED", [a], b, "نفس المرجع مع اختلاف المبلغ أو التاريخ أو الاتجاه")
    for side in "AB":
        for record in [record for record in free[side] if id(record) in unchecked]:
            emit("NOT_CHECKED", [record] if side == "A" else [], [record] if side == "B" else [], "لم تُفحص كمجموعة: المرشحون أكثر من 30")
    for a in free["A"][:]: emit("MISSING_IN_B", [a], [], "غير موجود في الطرف الثاني")
    for b in free["B"][:]: emit("MISSING_IN_A", [], [b], "غير موجود في الطرف الأول")
    for record in records:
        if record.errors:
            results.append(dict(status="DATA_ERROR", a=[record] if record.side == "A" else [],
                                b=[record] if record.side == "B" else [], reason="؛ ".join(record.errors),
                                currency=record.currency, difference=None))
    key = lambda r: (r.side, r.currency, r.ref, norm(r.name), r.date)
    seen = Counter((key(r), r.amount) for r in records if not r.errors)
    for result in results:
        for record in result["a"] + result["b"]:
            if seen[key(record), record.amount] > 1: result["reason"] += f"؛ صف {record.row} مكرر محتمل"
            if record.amount and seen[key(record), -record.amount]: result["reason"] += f"؛ صف {record.row} له قيد عكسي محتمل"
    progress(90)
    return results

def reconcile(records, results, cfg, excluded=()):
    used = Counter(id(r) for res in results for r in res["a"] + res["b"])
    complete = len(used) == len(records) and all(v == 1 for v in used.values())
    sign = -1 if cfg.direction == "mirror" else 1
    add = lambda rs: sum((r.amount for r in rs), Decimal(0))
    out = {}
    pending = Counter(x[7] for x in excluded if x[6] == "unresolved")
    nameless = sum(not r.currency for r in records)
    for c in sorted({r.currency for r in records} | {k for k in pending if k}):
        good = [r for r in records if r.currency == c and not r.errors]
        a = add(r for r in good if r.side == "A")
        b = sign * add(r for r in good if r.side == "B")
        explained = sum((add(x for x in res["a"] if x.currency == c) - sign * add(x for x in res["b"] if x.currency == c)
                         for res in results if res["status"] != "DATA_ERROR"), Decimal(0))
        errors = sum(bool(r.errors) for r in records if r.currency == c)
        row = dict(total_a=a, total_b=b, difference=a - b, balanced=a == b, currency_ok=c in KNOWN,
                   traced=complete and explained == a - b, errors=errors, unresolved=pending[c] if c else 0,
                   unresolved_general=pending[""], no_currency=nameless)
        settled = all(res["status"] == "MATCHED" for res in results if c in res["currency"].split("/"))
        row["approvable"] = bool(row["balanced"] and row["currency_ok"] and row["traced"] and settled and not errors
                                  and not row["unresolved"] and not row["unresolved_general"] and not nameless)
        out[c] = row
    return out
