"""قراءة XLSX/CSV إلى سجلات موحدة دون فقد صامت."""
import csv
import io
import re
from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import Decimal

import openpyxl

from .engine import KNOWN

SYN = {
    "currency": r"عمل[ةه]|currency",
    "date": r"تاريخ|date",
    "type": r"نوع الحركة|type",
    "cost_center": r"مركز (ال)?تكلف[ةه]|cost\s*cent(er|re)",
    "analytic_name": r"اسم التحليل|البيان التحليلي|اسم الحساب التحليلي|analytic\w*\s*(account\s*)?name",
    "analytic": r"تحليلي|الحساب الفرعي|كود التحليل|رمز التحليل|الكود الفرعي|الرمز الفرعي|analytic|sub[- ]?(account|code)",
    "account_name": r"اسم الحساب|account\s*name",
    "account": r"رقم الحساب|كود الحساب|رمز الحساب|^\s*(ال)?حساب\s*$|حساب (ال)?(مدين|دائن)|(رقم|رمز|كود) (ال)?دليل|(ال)?حساب (ال)?رئيسي|account",
    "debit": r"مدين|debit",
    "credit": r"دائن|credit",
    "amount": r"مبلغ|قيمة|قيمه|صافي|amount|value|\bnet\b",
    "ref": r"مرجع|فاتورة|السند|المستند|\bref|invoice|voucher|document|\bdoc\b",
    "name": r"اسم|name",
    "description": r"البيان|الوصف|التفاصيل|desc|detail|narrat",
}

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
    account_name: str = ""; analytic: str = ""; description: str = ""; cost_center: str = ""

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
STRICT = MONEY + ("date", "account", "analytic", "currency", "ref")
LABELS = {"ref": "المرجع", "account": "رقم الحساب", "account_name": "اسم الحساب",
          "analytic": "الرمز التحليلي", "analytic_name": "اسم التحليل", "cost_center": "مركز التكلفة",
          "name": "الاسم", "description": "الوصف", "date": "التاريخ", "currency": "العملة",
          "debit": "مدين", "credit": "دائن", "amount": "المبلغ", "type": "نوع الحركة"}

def roles(h):
    hit = [key for key, pattern in SYN.items() if re.search(pattern, h, re.I)]
    if not hit: return set()
    first = hit[0]
    if first in ("debit", "credit", "amount", "ref", "name", "description"):
        if "debit" in hit and "credit" in hit: return {"type"}
        if re.search("نوع|type", h, re.I): return set()
    return {first}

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

def plain(value, number_format=""):
    if isinstance(value, float) and value.is_integer(): value = int(value)
    if type(value) is int and value >= 0 and re.fullmatch(r"0{2,}", number_format or ""):
        return str(value).zfill(len(number_format))
    return value


def xls(data):
    import xlrd
    book = xlrd.open_workbook(file_contents=data, formatting_info=True)
    def cell(item):
        if item.ctype == 3: return xlrd.xldate_as_datetime(item.value, book.datemode)
        if item.ctype == 4: return bool(item.value)
        if item.ctype == 5: return xlrd.error_text_from_code.get(item.value, "#خطأ")
        if item.ctype == 2:
            number_format = book.format_map[book.xf_list[item.xf_index].format_key].format_str
            return plain(item.value, number_format)
        return item.value
    for ws in book.sheets():
        yield ws.name, [(number + 1, [cell(item) for item in ws.row(number)]) for number in range(ws.nrows)]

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
            value_rows = ws.iter_rows()
            formula_rows = formulas[ws.title].iter_rows(values_only=True)
            for number, (value_row, formula_row) in enumerate(zip(value_rows, formula_rows, strict=True), 1):
                row = []
                for cell, formula in zip(value_row, formula_row, strict=True):
                    if cell.value is None and str(formula).startswith("="):
                        row.append("صيغة غير محسوبة")
                    else:
                        row.append(plain(cell.value, cell.number_format))
                rows.append((number, row))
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

def column_values(body, index):
    return [row[index] for row in body if index < len(row) and text(row[index])]


def share(values, predicate):
    return sum(1 for value in values if predicate(value)) / len(values) if values else 0


def clear_title(value):
    words = re.findall(r"[^\W\d_]+", re.sub(r"[\u064B-\u0652\u0640]", "", text(value).lower()).translate(
        str.maketrans("أإآةىئ", "اااهيي")))
    words = [re.sub(r"^و?ال", "", word) for word in words]
    known = set("""رقم كود رمز اسم تاريخ حساب تحليلي تحليل رييسي فرعي دليل مركز تكلفه عمله نوع حركه قيد سند مستند مرجع فاتوره
بيان وصف تفاصيل مدين داين مبلغ قيمه صافي عميل مورد account acc code no number name date ref reference invoice voucher
document doc description desc details narration debit credit amount value net currency type cost center centre analytic
sub main transaction""".split())
    return bool(words) and all(word in known for word in words)


def looks_like_data(row):
    for value in row:
        if isinstance(value, date): return True
        raw = text(value)
        if raw and (re.fullmatch(r"[-(]?\d[\d.,\s]*\)?", raw) or parses(to_date, raw)):
            return True
        if currency_of(value) in KNOWN: return True
    return False


def strong_header(row, cands, body):
    if looks_like_data(row): return False
    clear = {index: key for key, found in cands.items() for index in found if clear_title(row[index])}
    money_columns = [index for index, key in clear.items() if key in MONEY]
    values = [value for index in money_columns for value in column_values(body, index)
              if text(value) != text(row[index]) and not text(value).startswith("#")]
    return len(clear) >= 2 and bool(money_columns) and (
        not values or share(values, lambda value: parses(money, value)) >= 0.5
    )


def narrow(field, found, body):
    if len(found) < 2: return found
    def possible(index):
        values = [text(value) for value in column_values(body, index)]
        if field in MONEY + ("date",): return any(re.search(r"\d", value) for value in values)
        if field == "currency": return any(re.search(r"[^\W\d_]|\$", value) for value in values)
        return bool(values)
    keep = [index for index in found if possible(index)] or found
    unique = []
    for index in keep:
        duplicate = False
        for other in unique:
            if all((index >= len(row) or other >= len(row) or text(row[index]) == text(row[other])) for row in body):
                duplicate = True
                break
        if not duplicate: unique.append(index)
    return unique


def amount_is_debit_minus_credit(body, amount_index, debit_index, credit_index):
    seen = 0
    for row in body:
        values = [row[index] if index is not None and index < len(row) else None
                  for index in (amount_index, debit_index, credit_index)]
        if not any(text(value) for value in values): continue
        try: amount, debit, credit = map(money, values)
        except ValueError: return False
        if abs(amount) != abs(abs(debit) - abs(credit)): return False
        seen += 1
    return seen > 0


def from_content(header, body, used, want_date, want_money, want_currency):
    spare = [index for index in range(len(header)) if index not in used]
    out = {}
    if want_currency:
        out["currency"] = [index for index in spare if column_values(body, index) and
                           share(column_values(body, index), lambda value: currency_of(value) in KNOWN) == 1]
    dates = [index for index in spare if share(column_values(body, index), lambda value: parses(to_date, value)) > 0.8]
    if want_date: out["date"] = dates
    if want_money:
        nums = []
        for index in spare:
            values = column_values(body, index)
            if index in dates or share(values, lambda value: parses(money, value)) <= 0.8: continue
            parsed = [money(value) for value in values] if all(parses(money, value) for value in values) else []
            if len(parsed) > 1 and all(b - a == 1 for a, b in zip(parsed, parsed[1:], strict=False)): continue
            nums.append(index)
        out["amount"] = nums
    return out


def find_header(rows, chosen):
    positional = {value["row"] for value in chosen.values() if isinstance(value, dict) and "row" in value}
    for index, (number, _) in enumerate(rows):
        if number in positional: return index
    fields = {key: value for key, value in chosen.items() if key != "has_header"}
    for index, (number, row) in enumerate(rows[:50]):
        hits = candidates(row).keys() | mapped(number, row, fields).keys()
        if len(hits) >= 2 and set(MONEY) & hits: return index
    textual = [index for index, (_, row) in enumerate(rows[:50])
               if sum(isinstance(value, str) and bool(value.strip()) for value in row) >= 2]
    has_digits_next = lambda index: index + 1 < len(rows) and any(re.search(r"\d", text(value)) for value in rows[index + 1][1])
    return next((index for index in textual if has_digits_next(index)), textual[0] if textual else None)


def virtual_header(rows):
    return [(0, [""] * max(len(row) for _, row in rows))] + rows


def analyze(rows, chosen):
    has_header = chosen.get("has_header")
    fields_chosen = {key: value for key, value in chosen.items() if key != "has_header"}
    head = 0 if has_header is False else find_header(rows, fields_chosen)
    if head is None: return None, {}, [], {}, {}, []
    number, row = rows[head]
    header, body = [text(value) for value in row], [values for _, values in rows[head + 1:]]
    user = mapped(number, row, fields_chosen)
    missing = [key for key, value in fields_chosen.items() if isinstance(value, dict) and key not in user]
    if missing: raise ValueError(f"العمود المعين غير موجود ({'، '.join(LABELS.get(key, key) for key in missing)})")
    cands = candidates(header)
    issue_list, field_confidence, warnings = [], {}, []
    name = lambda index: f"{letter(index)} {header[index] or '(بلا عنوان)'}"
    describe = lambda indexes: "، ".join(map(name, indexes))
    cols = dict(user)

    def issue(field, message, confidence="low"):
        issue_list.append(dict(field=field, message=message, confidence=confidence))

    def put(field, index, confidence, reason):
        cols[field] = index
        field_confidence[field] = dict(confidence=confidence, reason=reason)

    for key, index in user.items(): put(key, index, "high", "تعيين المستخدم")
    for key, value in fields_chosen.items():
        if isinstance(value, str) and header.count(value) > 1:
            cols.pop(key, None)
            field_confidence.pop(key, None)
            issue(key, f"{LABELS[key]}: العنوان «{value}» مكرر، اختر العمود بموضعه")

    narrowed = {key: narrow(key, found, body) if key in STRICT else found for key, found in cands.items()}
    skip = set()
    manual_split = {"debit", "credit"} & user.keys()
    if "amount" in user and not manual_split: skip = {"debit", "credit"}
    elif manual_split and "amount" not in user: skip = {"amount"}
    elif "amount" in user: issue("amount", "عُيّن المبلغ مع مدين أو دائن، اختر أحدهما")
    elif cands.get("amount") and (cands.get("debit") or cands.get("credit")):
        amount, debit, credit = (narrowed.get(key, []) for key in MONEY)
        if len(amount) == 1 and len(debit) <= 1 and len(credit) <= 1 and amount_is_debit_minus_credit(
            body, amount[0], (debit or [None])[0], (credit or [None])[0]
        ):
            skip = {"amount"}
            warnings.append(f"المبلغ ({name(amount[0])}) يساوي مدين ناقص دائن في كل الصفوف؛ اعتُمد المدين والدائن")
        else:
            issue("amount", "يوجد عمود مبلغ مع عمود مدين أو دائن، حدد أيهما يُعتمد")
            skip = set(MONEY)

    flagged = {item["field"] for item in issue_list}
    for key, found in narrowed.items():
        if key in cols or key in skip or key in flagged: continue
        free = [index for index in found if index not in cols.values()]
        if key in STRICT and len(found) > 1:
            issue(key, f"{LABELS[key]}: أكثر من مرشح ({describe(found)})")
        elif free:
            index = free[0]
            values = column_values(body, index)
            test = money if key in MONEY else to_date if key == "date" else None
            if test and len(values) >= 5 and share(values, lambda value: parses(test, value)) < 0.5:
                issue(key, f"{LABELS[key]}: عنوان العمود {name(index)} لكن أغلب قيمه لا تُقرأ، تحقق منه")
                continue
            put(key, index, "high", "عنوان واضح")

    known = lambda key: key in cols or key in cands or key in fields_chosen
    money_known = any(known(key) for key in MONEY)
    used = set(cols.values()) | {index for found in cands.values() for index in found}
    guessed = from_content(header, body, used, not known("date"), not money_known, not known("currency"))
    for key in ("currency", "date", "amount"):
        found = [index for index in narrow(key, guessed.get(key, []), body) if index not in cols.values()]
        if len(found) > 1:
            issue(key, f"{LABELS[key]}: أكثر من عمود محتمل ({describe(found)})")
        elif found and key == "currency":
            put(key, found[0], "high", "كل القيم رموز عملات معروفة")
        elif found:
            put(key, found[0], "medium", "استنتاج من محتوى الخلايا")
            issue(key, f"{LABELS[key]}: استُنتج من المحتوى ({name(found[0])})؛ أكّده قبل المطابقة", "medium")

    uses_money = set(MONEY) & cols.keys() or any(item["field"] in MONEY for item in issue_list)
    if has_header is None and uses_money and not strong_header(row, cands, body):
        issue_list.insert(0, dict(field="header", confidence="low",
                                  message=f"الصف {number} قد يكون حركة لا عنواناً؛ حدد هل يحتوي الملف على صف عناوين"))
    if has_header is False or set(MONEY) & cols.keys() or any(item["field"] in MONEY + ("header",) for item in issue_list):
        return head, cols, issue_list, {}, field_confidence, warnings
    return None, cols, issue_list, {}, field_confidence, warnings


def parses(fn, v):
    try: fn(v); return True
    except ValueError: return False

def chosen_for(side, filename, sheet, mapping):
    chosen = {key: value for key, value in (mapping or {}).items() if key in SYN and isinstance(value, str)}
    for key in ("*", filename, f"{side}:{filename}", f"{side}:{filename}:{sheet}"):
        chosen.update((mapping or {}).get(key, {}))
    for key, value in chosen.items():
        if key == "has_header" and type(value) is bool: continue
        if key not in SYN or not (isinstance(value, str) or isinstance(value, dict) and positive_int(value.get("column"))):
            raise ValueError(f"تعيين أعمدة غير صالح: {key}")
    return chosen

def preview(filename, data, mapping=None, side=""):
    out = []
    for sheet, rows in sheets(filename, data):
        rows = [(number, list(values)) for number, values in rows if any(text(value) for value in values)]
        if not rows: continue
        chosen = chosen_for(side, filename, sheet, mapping)
        if chosen.get("has_header") is False: rows = virtual_header(rows)
        head, cols, issues, _, fields, warnings = analyze(rows, chosen)
        shown = head if head is not None else 0
        width = max(index + 1 for _, values in rows for index, value in enumerate(values) if text(value))
        titles = ([text(value) for value in rows[shown][1]] + [""] * width)[:width]
        sample = lambda index: [str(values[index]) for _, values in rows[shown + 1:]
                                if index < len(values) and text(values[index])][:3]
        out.append(dict(file=filename, sheet=sheet, header_row=rows[shown][0], issues=issues, warnings=warnings,
                        fields=fields,
                        columns=[dict(column_index=index + 1, column_key=letter(index), header=titles[index],
                                      sample=sample(index)) for index in range(width)],
                        detected={key: index + 1 for key, index in cols.items()} if head is not None else {}))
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
        no_header = chosen.get("has_header") is False
        if no_header: rows = virtual_header(rows)
        try: head, cols, found, inferred, detected_fields, warnings = analyze(rows, chosen)
        except ValueError as e: raise ValueError(f"{filename} {sheet}: {e}") from e
        if found:
            issues += [dict(x, side=side, file=filename, sheet=sheet) for x in found]; continue
        if head is None:
            if any(isinstance(v, dict) for v in chosen.values()): raise ValueError(f"{filename} {sheet}: لم يُقرأ عمود مالي")
            for n, r in rows: skip(sheet, n, "لم يُعثر على عناوين", show(r), "unresolved")
            continue
        header = [text(h) for h in rows[head][1]]
        if blank: skip(sheet, blank[0], "صفوف فارغة", f"عددها {len(blank)}", "blank")
        if no_header:
            skip(sheet, 0, "تنبيه التعرف", "ملف دون عناوين بقرار المستخدم", "info")
        else:
            skip(sheet, rows[head][0], "صف العناوين", show(rows[head][1]), "header")
        for warning in warnings:
            skip(sheet, rows[head][0], "تنبيه التعرف", warning, "info")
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
            values = {key: text(get(key)) for key in ("ref", "account", "account_name", "analytic", "description", "cost_center")}
            party = next((text(get(key)) for key in ("analytic_name", "account_name", "name", "description")
                          if text(get(key))), "")
            rec = Record(side, filename, sheet, n, name=party, raw=raw, columns=columns, **values)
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
