"""قراءة XLSX/CSV إلى سجلات موحدة دون فقد صامت."""
import csv
import io
import re
from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import Decimal

import openpyxl

from .engine import KNOWN

SYN = {"account": r"رقم الحساب|الحساب التحليلي|الرمز التحليلي|كود الحساب|account\s*(no|code|number)",
       "name": r"اسم|البيان|الوصف|name|desc", "ref": r"مرجع|فاتورة|السند|ref|invoice|voucher",
       "date": r"تاريخ|date", "currency": r"عمل[ةه]|currency", "debit": r"مدين|debit",
       "credit": r"دائن|credit", "type": r"نوع الحركة|type",
       "amount": r"مبلغ|قيمة|قيمه|صافي|amount|value|\bnet\b"}
CUR = {"ر.س": "SAR", "ريال سعودي": "SAR", "ر.ي": "YER", "ريال يمني": "YER", "دولار": "USD",
       "$": "USD", "يورو": "EUR", "د.إ": "AED", "د.ك": "KWD"}
TOTAL = re.compile(r"^\s*((الإجمالي|الاجمالي|المجموع|إجمالي)( الكلي| العام)?|(grand )?total)\s*:?\s*$", re.I)
AR = str.maketrans("٠١٢٣٤٥٦٧٨٩٫٬", "0123456789.,")

@dataclass(eq=False)
class Record:
    side: str; file: str; sheet: str; row: int
    ref: str = ""; account: str = ""; name: str = ""; date: "date | None" = None
    currency: str = ""; amount: Decimal = Decimal(0)
    errors: list = field(default_factory=list); raw: list = field(default_factory=list); columns: str = ""

def text(v): return "" if v is None else str(v).translate(AR).strip()

def letter(i):
    s, i = "", i + 1
    while i: i, m = divmod(i - 1, 26); s = chr(65 + m) + s
    return s

def money(v):
    if isinstance(v, bool): raise ValueError(f"مبلغ غير مقروء: {v}")
    if v is None or text(v) == "": return Decimal(0)
    if isinstance(v, (int, float, Decimal)):
        d = Decimal(str(v))
        if not d.is_finite(): raise ValueError(f"مبلغ غير محدود: {v}")
        return d
    s = re.sub(r"\s", "", text(v)); neg = s.startswith("(") and s.endswith(")")
    s = s.strip("()")
    if re.fullmatch(r"-?\d{1,3}\.\d{3}", s): raise ValueError(f"مبلغ ملتبس: {s}")
    if not re.fullmatch(r"-?(\d+|\d{1,3}(,\d{3})+)(\.\d+)?", s): raise ValueError(f"مبلغ غير مقروء: {s}")
    d = Decimal(s.replace(",", "")); return -d if neg else d

def to_date(v):
    if isinstance(v, datetime): return v.date()
    if isinstance(v, date): return v
    s = text(v)
    if not s: return None
    for f in ("%Y-%m-%d", "%d/%m/%Y", "%Y/%m/%d", "%d-%m-%Y"):
        try: return datetime.strptime(s, f).date()
        except ValueError: pass
    raise ValueError(f"تاريخ غير مقروء: {s}")

MONEY = ("amount", "debit", "credit")
STRICT = MONEY + ("date", "account", "currency")
LABELS = {"ref": "المرجع", "account": "رقم الحساب", "name": "الاسم", "date": "التاريخ", "currency": "العملة",
          "debit": "مدين", "credit": "دائن", "amount": "المبلغ", "type": "نوع الحركة"}

def roles(h):
    hit = {k for k, p in SYN.items() if re.search(p, h, re.I)}
    for k in ("currency", "date", "type", "account"):
        if k in hit: return {k}
    if {"debit", "credit"} <= hit: return {"type"}
    for k in ("debit", "credit", "amount"):
        if k in hit: return {k}
    return hit

def candidates(header):
    out = {}
    for i, h in enumerate(header):
        for k in roles(text(h)): out.setdefault(k, []).append(i)
    return out

def detect(header):
    cols = {}
    for k, found in candidates(header).items():
        free = [i for i in found if i not in cols.values()]
        if free and (len(found) == 1 or k not in STRICT): cols[k] = free[0]
    return cols

def infer(header, body, cols):
    cache = {}
    def parsed(i, fn):
        if (i, fn) not in cache:
            out, count = [], 0
            for r in body:
                if i < len(r) and text(r[i]):
                    count += 1
                    try: out.append(fn(r[i]))
                    except ValueError: pass
            cache[i, fn] = (out, len(out) / count if count else 0)
        return cache[i, fn]
    share = lambda i, fn: parsed(i, fn)[1]
    added = {}
    free = lambda: [i for i in range(len(header)) if i not in cols.values()]
    dates = [i for i in free() if share(i, to_date) > 0.8]
    if "date" not in cols and len(dates) == 1: cols["date"] = added["date"] = dates[0]
    if not {"amount", "debit", "credit"} & cols.keys():
        nums = []
        for i in free():
            if i in dates or share(i, money) <= 0.8: continue
            v = parsed(i, money)[0] if share(i, money) == 1 else []
            if len(v) > 1 and all(y - x == 1 for x, y in zip(v, v[1:], strict=False)): continue
            nums.append(i)
        if len(nums) == 1: cols["amount"] = added["amount"] = nums[0]
    return added

def xls(data):
    import xlrd
    book = xlrd.open_workbook(file_contents=data)
    def cell(c):
        if c.ctype == 3: return xlrd.xldate_as_datetime(c.value, book.datemode)
        if c.ctype == 4: return bool(c.value)
        if c.ctype == 5: return xlrd.error_text_from_code.get(c.value, "#خطأ")
        return c.value
    for ws in book.sheets():
        yield ws.name, [(n + 1, [cell(c) for c in ws.row(n)]) for n in range(ws.nrows)]

def sheets(filename, data):
    if filename.lower().endswith(".csv"):
        for enc in ("utf-8-sig", "cp1256"):
            try: s = data.decode(enc); break
            except UnicodeDecodeError: continue
        else: raise ValueError("ترميز غير مدعوم")
        yield "", list(enumerate(csv.reader(io.StringIO(s), strict=True), 1))
    elif filename.lower().endswith(".xlsx"):
        values = openpyxl.load_workbook(io.BytesIO(data), data_only=True)
        formulas = openpyxl.load_workbook(io.BytesIO(data))
        for ws in values:
            rows = []
            pairs = zip(ws.iter_rows(values_only=True), formulas[ws.title].iter_rows(values_only=True), strict=True)
            for n, (vr, fr) in enumerate(pairs, 1):
                rows.append((n, ["صيغة غير محسوبة" if v is None and str(f).startswith("=") else v for v, f in zip(vr, fr, strict=True)]))
            yield ws.title, rows
    elif filename.lower().endswith(".xls"): yield from xls(data)
    else: raise ValueError("الصيغ المدعومة: xlsx و xls و csv")

def positive_int(v): return type(v) is int and v > 0

def mapped(row_number, r, chosen):
    names = [text(h) for h in r]
    out = {}
    for key, v in chosen.items():
        if isinstance(v, str):
            if v in names: out[key] = names.index(v)
        elif (v.get("row", row_number) == row_number and v["column"] <= len(names)
              and names[v["column"] - 1] == v.get("header", names[v["column"] - 1])):
            out[key] = v["column"] - 1
    return out

def has_number(r):
    for v in r:
        if isinstance(v, date) or not text(v): continue
        try: to_date(v); continue
        except ValueError: pass
        if re.search(r"\d", text(v)): return True
    return False

class NeedsMapping(ValueError):
    def __init__(self, issues):
        self.issues = issues
        super().__init__("المطابقة لم تبدأ، عيّن الأعمدة: " + " ؛ ".join(
            f"{x['file']} {x['sheet']}: {x['message']}" for x in issues))

def analyze(rows, chosen):
    positional = {k: v for k, v in chosen.items() if isinstance(v, dict)}
    fixed = {v["row"] for v in positional.values() if "row" in v}
    head = next((i for i, (n, _) in enumerate(rows) if n in fixed), None)
    if head is None:
        def fits(n, r):
            keys = candidates(r).keys() | mapped(n, r, chosen).keys()
            return len(keys) >= 2 and set(MONEY) & keys
        head = next((i for i, (n, r) in enumerate(rows[:20]) if fits(n, r)), None)
    if head is None:
        head = next((i for i, (_, r) in enumerate(rows[:20]) if sum(isinstance(v, str) and bool(v.strip()) for v in r) >= 2), None)
    if head is None: return None, {}, [], {}
    number, row = rows[head]
    header, body = [text(h) for h in row], [r for _, r in rows[head + 1:]]
    user = mapped(number, row, chosen)
    missing = [k for k in positional if k not in user]
    if missing: raise ValueError(f"العمود المعين غير موجود ({'، '.join(LABELS[k] for k in missing)})")
    cands, issues = candidates(header), []
    name = lambda i: f"{letter(i)} {header[i] or '(بلا عنوان)'}"
    issue = lambda field, message: issues.append(dict(field=field, message=message))
    cols = dict(user)
    for k, v in chosen.items():
        if isinstance(v, str) and header.count(v) > 1:
            cols.pop(k, None); issue(k, f"{LABELS[k]}: العنوان «{v}» مكرر، اختر العمود بموضعه")
    skip = set()
    if "amount" in user and not {"debit", "credit"} & user.keys(): skip = {"debit", "credit"}
    elif {"debit", "credit"} & user.keys() and "amount" not in user: skip = {"amount"}
    elif "amount" in user: issue("amount", "عُيّن المبلغ مع مدين أو دائن، اختر أحدهما")
    elif cands.get("amount") and (cands.get("debit") or cands.get("credit")):
        issue("amount", "يوجد عمود مبلغ مع عمود مدين أو دائن، حدد أيهما يُعتمد")
        skip = set(MONEY)
    flagged = {x["field"] for x in issues}
    for k, found in cands.items():
        if k in cols or k in skip or k in flagged: continue
        free = [i for i in found if i not in cols.values()]
        if k in STRICT and len(found) > 1:
            issue(k, f"{LABELS[k]}: أكثر من مرشح ({'، '.join(map(name, found))})")
        elif free: cols[k] = free[0]
    inferred = {}
    known = lambda k: k in cols or k in cands or k in chosen
    money_known = any(map(known, MONEY))
    if not money_known or not known("date"):
        probe = dict(cols)
        for k in set(cands) - set(probe): probe[k] = cands[k][0]
        added = infer(header, body, probe)
        for k, i in added.items():
            if (k == "amount" and money_known) or (k == "date" and known("date")): continue
            cols[k] = inferred[k] = i
            issue(k, f"{LABELS[k]}: استُنتج من المحتوى ({name(i)})، أكّده")
        share = lambda i, fn: sum(1 for r in body if i < len(r) and text(r[i]) and parses(fn, r[i])) > 0.8 * max(
            1, sum(1 for r in body if i < len(r) and text(r[i])))
        spare = [i for i in range(len(header)) if i not in probe.values()]
        dates = [i for i in spare if share(i, to_date)]
        if not known("date") and "date" not in cols and len(dates) > 1:
            issue("date", f"التاريخ: أكثر من عمود تواريخ ({'، '.join(map(name, dates))})")
        nums = [i for i in spare if i not in dates and share(i, money)]
        if not money_known and "amount" not in cols and len(nums) > 1:
            issue("amount", f"المبلغ: أكثر من عمود رقمي ({'، '.join(map(name, nums))})")
    if not set(MONEY) & cols.keys() and not any(x["field"] in MONEY for x in issues): head = None
    return head, cols, issues, inferred

def parses(fn, v):
    try: fn(v); return True
    except ValueError: return False

def chosen_for(side, filename, sheet, mapping):
    chosen = {k: v for k, v in (mapping or {}).items() if k in SYN and isinstance(v, str)}
    for key in ("*", filename, f"{side}:{filename}", f"{side}:{filename}:{sheet}"):
        chosen.update((mapping or {}).get(key, {}))
    for k, v in chosen.items():
        if k not in SYN or not (isinstance(v, str) or isinstance(v, dict) and positive_int(v.get("column"))):
            raise ValueError(f"تعيين أعمدة غير صالح: {k}")
    return chosen

def preview(filename, data, mapping=None, side=""):
    out = []
    for sheet, rows in sheets(filename, data):
        rows = [(n, list(r)) for n, r in rows if any(text(v) for v in r)]
        if not rows: continue
        head, cols, issues, _ = analyze(rows, chosen_for(side, filename, sheet, mapping))
        shown = head if head is not None else 0
        width = max(i + 1 for _, r in rows for i, v in enumerate(r) if text(v))
        titles = [text(v) for v in rows[shown][1]] + [""] * width
        sample = lambda i: [str(r[i]) for _, r in rows[shown + 1:] if i < len(r) and text(r[i])][:3]
        out.append(dict(file=filename, sheet=sheet, header_row=rows[shown][0], issues=issues,
                        columns=[dict(column_index=i + 1, column_key=letter(i), header=titles[i], sample=sample(i)) for i in range(width)],
                        detected={k: i + 1 for k, i in cols.items()} if head is not None else {}))
    return out

def currency_of(value):
    c = text(value); return CUR.get(c, c.upper())

def total_check(r, cols, segments):
    cell = lambda row, i: row[i] if i < len(row) else None
    keys = [k for k in MONEY if k in cols and text(cell(r, cols[k]))]
    currency = text(cell(r, cols["currency"])) if "currency" in cols else ""
    for seg in segments:
        if "currency" in cols:
            kinds = {text(cell(x, cols["currency"])) for x in seg}
            if currency in kinds: seg = [x for x in seg if text(x[cols["currency"]]) == currency]
            elif len(kinds) > 1: continue
        try:
            if keys and seg and all(money(cell(r, cols[k])) == sum((money(cell(x, cols[k])) for x in seg), Decimal(0)) for k in keys):
                return True
        except ValueError: pass
    return False

def read(side, filename, data, mapping=None, confirmed=(), transactions=()):
    records, excluded, issues = [], [], []
    confirmed, transactions = set(confirmed), set(transactions)
    def skip(sheet, n, why, content, kind, currency=""):
        if kind == "unresolved" and (side, filename, sheet, n) in confirmed: kind = "confirmed"
        excluded.append((filename, sheet, n, why, content, side, kind, currency))
    show = lambda r: " | ".join(f"{letter(j)}={v}" for j, v in enumerate(r) if text(v))
    for sheet, rows in sheets(filename, data):
        blank = [n for n, r in rows if not any(text(v) for v in r)]
        rows = [(n, list(r)) for n, r in rows if any(text(v) for v in r)]
        if not rows: continue
        chosen = chosen_for(side, filename, sheet, mapping)
        try: head, cols, found, inferred = analyze(rows, chosen)
        except ValueError as e: raise ValueError(f"{filename} {sheet}: {e}") from e
        if found:
            issues += [dict(x, side=side, file=filename, sheet=sheet) for x in found]; continue
        if head is None:
            if any(isinstance(v, dict) for v in chosen.values()): raise ValueError(f"{filename} {sheet}: لم يُقرأ عمود مالي")
            for n, r in rows: skip(sheet, n, "لم يُعثر على عناوين", show(r), "unresolved")
            continue
        header = [text(h) for h in rows[head][1]]
        if blank: skip(sheet, blank[0], "صفوف فارغة", f"عددها {len(blank)}", "blank")
        skip(sheet, rows[head][0], "صف العناوين", show(rows[head][1]), "header")
        columns = "، ".join(f"{k}={letter(i)}" for k, i in cols.items())
        segment, everything = [], []
        for i, (n, r) in enumerate(rows):
            if i == head: continue
            get = lambda k: r[cols[k]] if k in cols and cols[k] < len(r) else None
            if i < head:
                skip(sheet, n, "قبل العناوين", show(r), "unresolved" if has_number(r) else "metadata"); continue
            if [text(v) for v in r] == header:
                skip(sheet, n, "عناوين مكررة", show(r), "header"); continue
            row_currency = currency_of(get("currency"))
            if row_currency not in KNOWN: row_currency = ""
            exact = any(isinstance(v, str) and TOTAL.match(v) for v in r)
            bare = not any(text(get(k)) for k in ("date", "ref", "account"))
            partial = bare and any(isinstance(v, str) and re.search(r"الإجمالي|الاجمالي|إجمالي|اجمالي|المجموع|مجموع|\btotal\b", v, re.I) for v in r)
            if (exact or partial) and (side, filename, sheet, n) not in transactions:
                if exact and bare and total_check(r, cols, (segment, everything)):
                    skip(sheet, n, "صف إجمالي: يساوي مجموع ما قبله", show(r), "total", row_currency); segment = []
                else:
                    skip(sheet, n, "يشبه صف إجمالي ولم يثبت", show(r), "unresolved", row_currency)
                continue
            if exact or partial:
                skip(sheet, n, "صف يشبه الإجمالي أعاده المستخدم حركة", show(r), "restored", row_currency)
            segment.append(r); everything.append(r)
            raw = [dict(column_index=j + 1, column=letter(j), header=header[j] if j < len(header) else "",
                        value="" if j >= len(r) or r[j] is None else str(r[j])) for j in range(max(len(header), len(r)))]
            rec = Record(side, filename, sheet, n, ref=text(get("ref")), account=text(get("account")),
                         name=text(get("name")), raw=raw, columns=columns)
            rec.currency = currency_of(get("currency"))
            def parse(k, fn):
                try: return fn(get(k))
                except ValueError as e: rec.errors.append(f"{e} (العمود {letter(cols[k])})")
            rec.date = parse("date", to_date) if "date" in cols else None
            if "debit" in cols or "credit" in cols:
                dr, cr = (parse(k, money) if k in cols else Decimal(0) for k in ("debit", "credit"))
                if dr is not None and cr is not None: rec.amount = abs(dr) - abs(cr)
                empty = not text(get("debit")) and not text(get("credit"))
            else:
                amount = parse("amount", money) if "amount" in cols else Decimal(0)
                if amount is not None: rec.amount = amount
                empty = not text(get("amount"))
                kind = text(get("type")).lower()
                if kind:
                    if kind not in ("مدين", "دائن", "debit", "credit", "dr", "cr"):
                        rec.errors.append(f"نوع حركة غير معروف: {kind} (العمود {letter(cols['type'])})")
                    else: rec.amount = abs(rec.amount) * (-1 if kind in ("دائن", "credit", "cr") else 1)
            if empty: rec.errors.append("المبلغ فارغ")
            records.append(rec)
    if issues: raise NeedsMapping(issues)
    return records, excluded
