"""Conservative opening-balance reconciliation for converted XLSX statements.

The parser deliberately refuses to guess a currency when a workbook does not
provide one unambiguously. Fuzzy name matches are suggestions for human review,
never automatic matches. Amount comparisons use debit and credit independently.
"""

from __future__ import annotations

import difflib
import io
import re
import unicodedata
import zipfile
from collections import defaultdict
from dataclasses import dataclass, field
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from typing import Any, BinaryIO

import openpyxl
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

ZERO = Decimal("0.00")
DEFAULT_TOLERANCE = Decimal("0.01")
MAX_SHEETS = 30
MAX_ROWS_PER_SHEET = 50_000
MAX_COLUMNS = 80
MAX_CELLS_PER_SHEET = 250_000
MAX_CELLS_PER_WORKBOOK = 250_000
MAX_RECORDS_PER_RECONCILIATION = 100_000
MAX_FUZZY_CANDIDATES_PER_OLD = 250
MAX_FUZZY_COMPARISONS = 500_000
MAX_XLSX_ENTRIES = 2_000
MAX_UNCOMPRESSED_BYTES = 100 * 1024 * 1024
MAX_COMPRESSION_RATIO = 250

CURRENCY_ALIASES = {
    "USD": ("USD", "US DOLLAR", "DOLLAR", "DOLLARS", "دولار", "دولار امريكي", "الدولار الامريكي", "$", "$$"),
    "SAR": ("SAR", "ر س", "ر.س", "رس", "ريال سعودي", "الريال السعودي"),
    "YER": ("YER", "ر ي", "ر.ي", "ري", "ريال يمني", "الريال اليمني"),
    "AED": ("AED", "درهم", "درهم اماراتي", "الدرهم الاماراتي"),
    "EUR": ("EUR", "EURO", "يورو", "€"),
    "EGP": ("EGP", "جنيه", "جنيه مصري"),
    "KWD": ("KWD", "د ك", "د.ك", "دينار كويتي"),
    "OMR": ("OMR", "ر ع", "ر.ع", "ريال عماني"),
    "QAR": ("QAR", "ر ق", "ر.ق", "ريال قطري"),
    "BHD": ("BHD", "د ب", "د.ب", "دينار بحريني"),
    "JOD": ("JOD", "د ا", "د.ا", "دينار اردني"),
}


def _normalise_text(value: Any) -> str:
    text = unicodedata.normalize("NFKC", str(value or ""))
    text = text.translate(str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789"))
    text = re.sub(r"[\u064B-\u065F\u0670\u0640]", "", text)
    text = re.sub(r"[أإآٱ]", "ا", text).replace("ة", "ه").replace("ى", "ي")
    text = text.replace("ؤ", "و").replace("ئ", "ي")
    text = re.sub(r"[^\w\s$€]", " ", text, flags=re.UNICODE)
    return re.sub(r"\s+", " ", text).strip().upper()


_CURRENCY_LOOKUP = {
    _normalise_text(alias): code
    for code, aliases in CURRENCY_ALIASES.items()
    for alias in aliases
}


def normalise_currency(value: Any) -> str | None:
    if value is None:
        return None
    token = _normalise_text(value)
    if token in _CURRENCY_LOOKUP:
        return _CURRENCY_LOOKUP[token]
    # Also recognise labels such as "العملة: ريال سعودي" without matching
    # a currency substring hidden inside an unrelated account name.
    matches = {
        code
        for alias, code in _CURRENCY_LOOKUP.items()
        if alias and (token == alias or token.endswith(" " + alias) or token.startswith(alias + " "))
    }
    return next(iter(matches)) if len(matches) == 1 else None


def parse_amount(value: Any) -> Decimal | None:
    """Parse common Arabic/European number formats without treating blanks as zero."""
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, Decimal):
        number = value
    elif isinstance(value, (int, float)):
        number = Decimal(str(value))
    else:
        text = str(value).strip()
        if not text or text in {"-", "—", "–"}:
            return None
        text = text.translate(str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789"))
        text = text.replace("٬", ",").replace("٫", ".").replace("،", ",")
        text = re.sub(r"[\u200e\u200f\u202a-\u202e\ufeff]", "", text)
        text = re.sub(r"\s+", "", text)
        negative = False
        if text.startswith("(") and text.endswith(")"):
            negative = True
            text = text[1:-1]
        text = re.sub(r"(?i)(SAR|YER|USD|AED|EUR|EGP|KWD|OMR|QAR|BHD|JOD)", "", text)
        text = text.replace("ر.س", "").replace("ر.ي", "").replace("$", "").replace("€", "")
        text = re.sub(r"(?i)(?:ريال سعودي|الريال السعودي|ريال يمني|الريال اليمني|دولار|درهم|يورو)$", "", text)
        text = text.rstrip(".")
        if text.endswith("-"):
            negative = not negative
            text = text[:-1]
        if text.startswith(('-', '−')):
            negative = not negative
            text = text[1:]
        if "," in text and "." in text:
            # The rightmost separator is decimal; the other is grouping.
            if text.rfind(",") > text.rfind("."):
                text = text.replace(".", "").replace(",", ".")
            else:
                text = text.replace(",", "")
        elif "," in text:
            tail = text.rsplit(",", 1)[1]
            text = text.replace(",", ".") if len(tail) in (1, 2) else text.replace(",", "")
        elif re.fullmatch(r"\d{1,3}(?:['’]\d{3})+(?:\.\d+)?", text):
            text = text.replace("'", "").replace("’", "")
        elif text.count(".") > 1:
            parts = text.split(".")
            if all(len(part) == 3 for part in parts[1:]):
                text = "".join(parts)
            else:
                text = "".join(parts[:-1]) + "." + parts[-1]
        elif text.count(".") == 1:
            head, tail = text.split(".")
            if len(tail) == 3 and len(head) in (1, 2, 3) and head != "0":
                text = head + tail
        if not re.fullmatch(r"\d+(?:\.\d+)?|\.\d+", text):
            return None
        try:
            number = Decimal(text)
        except InvalidOperation:
            return None
        if negative:
            number = -number
    if not number.is_finite():
        return None
    return number.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def normalise_name(value: Any) -> str:
    text = _normalise_text(value)
    return re.sub(r"[^\w\s]", " ", text, flags=re.UNICODE).strip()


def name_similarity(left: str, right: str) -> float:
    a, b = normalise_name(left), normalise_name(right)
    if not a or not b:
        return 0.0
    aw, bw = set(a.split()), set(b.split())
    jac = len(aw & bw) / len(aw | bw) if aw | bw else 0.0
    containment = len(aw & bw) / min(len(aw), len(bw)) if min(len(aw), len(bw)) >= 2 else 0.0
    sequence = difflib.SequenceMatcher(None, a, b, autojunk=False).ratio()
    return max(jac, 0.85 * containment, sequence)


@dataclass
class Statement:
    label: str
    records: list[dict[str, Any]] = field(default_factory=list)
    warnings: list[dict[str, Any]] = field(default_factory=list)
    printed_totals: dict[str, list[dict[str, Any]]] = field(default_factory=lambda: defaultdict(list))
    entity: str = "الحساب"


HEADER_ALIASES = {
    "currency": {"العملة", "عمله", "رمز العملة", "كود العملة", "العملة المحلية", "currency", "curr", "ccy", "currency code"},
    "name": {"الاسم", "اسم", "اسم الحساب", "اسم العميل", "اسم المورد", "الحساب", "account name", "name"},
    "account": {"رقم الحساب", "رقم", "كود الحساب", "رمز الحساب", "account no", "account number", "code"},
    "debit": {"مدين", "المدين", "debit", "dr", "debits"},
    "credit": {"دائن", "الدائن", "credit", "cr", "credits"},
}


def _header_field(value: Any) -> str | None:
    token = _normalise_text(value).lower()
    for field_name, aliases in HEADER_ALIASES.items():
        if token in {_normalise_text(x).lower() for x in aliases}:
            return field_name
    for field_name, pattern in (
        ("debit", r"^(?:(?:رصيد|اجمالي) )?(?:ال)?مدين|^debit(?:s)?|^dr\b"),
        ("credit", r"^(?:(?:رصيد|اجمالي) )?(?:ال)?داين|^credit(?:s)?|^cr\b"),
        ("name", r"^اسم (?:الحساب|العميل|المورد)\b|^account name\b"),
        ("account", r"^(?:رقم|كود|رمز) الحساب\b|^account (?:no|number)\b"),
    ):
        if re.search(pattern, token):
            return field_name
    return None


def _detect_header(row: tuple[Any, ...]) -> tuple[dict[str, int], set[str]]:
    mapping: dict[str, int] = {}
    duplicates: set[str] = set()
    for index, value in enumerate(row):
        field_name = _header_field(value)
        if not field_name:
            continue
        if field_name in mapping:
            duplicates.add(field_name)
        else:
            mapping[field_name] = index
    return mapping, duplicates


def _detect_currency_in_context(
    rows: list[tuple[Any, ...]], sheet_name: str, header_row: int, context_start: int = 0
) -> tuple[str | None, str]:
    # First table can use the sheet title; later tables inspect only the new
    # section so an earlier currency does not contaminate a repeated header.
    context = [sheet_name] if context_start == 0 else []
    for row in rows[max(context_start, header_row - 20):header_row + 1]:
        context.extend(str(v) for v in row if v is not None)
    found: set[str] = set()
    for value in context:
        # Search all aliases in each text fragment. Do not stop after the first
        # match: a preamble mentioning two currencies is ambiguous, not a hint
        # to select whichever alias happened to be encountered first.
        norm = _normalise_text(value)
        exact = normalise_currency(value)
        if exact:
            found.add(exact)
        for alias, currency in _CURRENCY_LOOKUP.items():
            if len(alias) >= 2 and re.search(rf"(?<!\w)(?:[وب])?{re.escape(alias)}(?!\w)", norm):
                found.add(currency)
    if len(found) == 1:
        return next(iter(found)), "inferred_from_header_context"
    if len(found) > 1:
        return None, "ambiguous_header_currency"
    has_currency_label = any(
        re.search(r"العمل\w*|\bcurrency\b|\bccy\b", _normalise_text(value), re.I)
        for value in context
    )
    if has_currency_label:
        return None, "unsupported_header_currency"
    return None, "missing_currency"


def _as_bytes(source: bytes | bytearray | BinaryIO) -> bytes:
    if isinstance(source, (bytes, bytearray)):
        return bytes(source)
    data = source.read()
    if not isinstance(data, bytes):
        raise ValueError("تعذّرت قراءة محتويات ملف Excel.")
    return data


def _validate_xlsx_package(data: bytes, label: str) -> None:
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            entries = archive.infolist()
            if len(entries) > MAX_XLSX_ENTRIES:
                raise ValueError(f"ملف Excel يحتوي عدداً غير معتاد من العناصر الداخلية: {label}")
            total_size = sum(item.file_size for item in entries)
            if total_size > MAX_UNCOMPRESSED_BYTES:
                raise ValueError(f"الحجم الداخلي غير المضغوط يتجاوز الحد الآمن: {label}")
            for item in entries:
                compressed = max(item.compress_size, 1)
                if item.file_size / compressed > MAX_COMPRESSION_RATIO:
                    raise ValueError(f"نسبة ضغط غير آمنة داخل ملف Excel: {label}")
            names = {item.filename for item in entries}
            if "[Content_Types].xml" not in names or "xl/workbook.xml" not in names:
                raise ValueError(f"الملف لا يبدو مصنف XLSX صالحاً: {label}")
    except zipfile.BadZipFile as exc:
        raise ValueError(f"الملف ليس مصنف XLSX صالحاً: {label}") from exc


def parse_statement(
    source: bytes | bytearray | BinaryIO,
    *,
    label: str,
    default_currency: str | None = None,
) -> Statement:
    data = _as_bytes(source)
    if not data:
        raise ValueError(f"الملف فارغ: {label}")
    _validate_xlsx_package(data, label)
    statement = Statement(label=label)
    override = normalise_currency(default_currency) if default_currency else None
    if default_currency and not override:
        raise ValueError(f"العملة الافتراضية غير معروفة في الملف: {label}")
    try:
        workbook_values = openpyxl.load_workbook(io.BytesIO(data), data_only=True, read_only=True)
        workbook_formulas = openpyxl.load_workbook(io.BytesIO(data), data_only=False, read_only=True)
    except Exception as exc:
        raise ValueError(f"الملف ليس Excel صالحاً أو تعذرت قراءته: {label}") from exc

    try:
        if len(workbook_values.sheetnames) > MAX_SHEETS:
            raise ValueError(f"عدد أوراق العمل يتجاوز الحد المسموح ({MAX_SHEETS}): {label}")
        workbook_cells = sum(ws.max_row * ws.max_column for ws in workbook_values.worksheets)
        if workbook_cells > MAX_CELLS_PER_WORKBOOK:
            raise ValueError(f"عدد الخلايا في مصنف Excel يتجاوز الحد الآمن: {label}")
        for ws in workbook_values.worksheets:
            if ws.sheet_state != "visible":
                statement.warnings.append(_warning(label, ws.title, None, "hidden_sheet_skipped",
                    "ورقة مخفية؛ تم استبعادها لتجنب احتساب بيانات غير ظاهرة دون قصد"))
                continue
            if (ws.max_row > MAX_ROWS_PER_SHEET or ws.max_column > MAX_COLUMNS
                    or ws.max_row * ws.max_column > MAX_CELLS_PER_SHEET):
                raise ValueError(f"حجم ورقة العمل يتجاوز الحدود المسموحة: {label} / {ws.title}")
            formula_ws = workbook_formulas[ws.title]
            rows = list(ws.iter_rows(values_only=True))
            formula_rows = list(formula_ws.iter_rows(values_only=True))
            header: dict[str, int] = {}
            sheet_currency = override
            sheet_currency_source = "user_override" if override else ""
            currency_context_start = 0
            saw_header = False

            for row_index, row in enumerate(rows):
                row_map, duplicate_fields = _detect_header(row)
                if {"name", "debit", "credit"}.issubset(row_map):
                    saw_header = True
                    if duplicate_fields:
                        header = {}
                        statement.warnings.append(_warning(label, ws.title, row_index + 1,
                            "ambiguous_header", "الترويسة تحتوي أعمدة مكررة لنفس الحقل؛ تم إيقاف قراءة هذا الجدول"))
                        continue
                    header = row_map
                    if not override:
                        inferred_currency, inferred_source = _detect_currency_in_context(
                            rows, ws.title, row_index, currency_context_start
                        )
                        if inferred_currency:
                            sheet_currency = inferred_currency
                            sheet_currency_source = inferred_source
                        elif inferred_source in {
                            "ambiguous_header_currency", "unsupported_header_currency"
                        } or not sheet_currency:
                            sheet_currency = None
                            sheet_currency_source = inferred_source
                    currency_context_start = row_index + 1
                    continue
                if not header:
                    continue

                nonempty = [str(v).strip() for v in row if v is not None and str(v).strip()]
                if not nonempty:
                    continue
                all_text = " ".join(nonempty)

                def cell(field_name: str, *, _header=header, _row=row) -> Any:
                    idx = _header.get(field_name)
                    return _row[idx] if idx is not None and idx < len(_row) else None

                name_index = header.get("name")
                non_name_text = " ".join(
                    str(value).strip() for index, value in enumerate(row)
                    if index != name_index and value is not None and str(value).strip()
                )
                name_text = _normalise_text(cell("name"))
                norm_non_name = _normalise_text(non_name_text)
                grand_marker = bool(re.search(
                    r"اجمالي الكلي|الاجمالي الكلي|TOTAL\s+GRAND|GRAND\s+TOTAL", norm_non_name, re.I
                )) or name_text in {"اجمالي الكلي", "الاجمالي الكلي", "GRAND TOTAL"}
                if grand_marker:
                    continue

                # Do not misclassify a customer called "Total Construction" as
                # a printed subtotal. Total markers in non-name cells are safe;
                # in the name cell accept only complete summary labels.
                total_marker = bool(re.search(r"اجمالي|المجموع|TOTAL|SUBTOTAL", norm_non_name, re.I))
                total_name_labels = {"اجمالي", "الاجمالي", "اجمالي حسب العمله", "المجموع", "TOTAL", "SUBTOTAL"}
                total_name_pattern = r"^(?:ال)?اجمالي(?: حسب العمله)?(?: [A-Z]{3})?$|^(?:GRAND )?TOTAL(?: [A-Z]{3})?$|^SUBTOTAL$"
                is_total = total_marker or name_text in total_name_labels or bool(re.fullmatch(total_name_pattern, name_text))
                if is_total:
                    raw_total_currency = cell("currency") if "currency" in header else None
                    currency = normalise_currency(raw_total_currency) if raw_total_currency not in (None, "") else None
                    if raw_total_currency not in (None, "") and not currency:
                        statement.warnings.append(_warning(label, ws.title, row_index + 1,
                            "unsupported_total_currency", "رمز عملة سطر الإجمالي غير معروف؛ لم يدخل في فحص الإجماليات"))
                        continue
                    currency = currency or normalise_currency(all_text) or sheet_currency
                    if currency:
                        total_debit_raw, total_credit_raw = cell("debit"), cell("credit")
                        total_debit, total_credit = parse_amount(total_debit_raw), parse_amount(total_credit_raw)
                        bad_total = (
                            (total_debit is None and str(total_debit_raw or "").strip() not in ("", "-"))
                            or (total_credit is None and str(total_credit_raw or "").strip() not in ("", "-"))
                        )
                        if bad_total:
                            statement.warnings.append(_warning(label, ws.title, row_index + 1,
                                "unread_total_amount", "تعذرت قراءة مبلغ المدين أو الدائن في سطر الإجمالي"))
                            continue
                        statement.printed_totals[currency].append({
                            "debit": total_debit if total_debit is not None else ZERO,
                            "credit": total_credit if total_credit is not None else ZERO,
                            "count": _extract_count(all_text),
                            "sheet": ws.title,
                            "row": row_index + 1,
                        })
                    continue

                name = cell("name")
                if name is None or not str(name).strip():
                    # A continuation row without currency may contain the tail of a
                    # split name. It is not safe to bind it to another account here.
                    if any(_normalise_text(x) for x in row if isinstance(x, str)):
                        statement.warnings.append(_warning(label, ws.title, row_index + 1,
                            "incomplete_row", "سطر بيانات لا يحتوي على اسم حساب؛ لم يُربط تلقائياً"))
                    continue

                raw_currency = cell("currency") if "currency" in header else None
                currency = normalise_currency(raw_currency) if raw_currency not in (None, "") else None
                if raw_currency not in (None, "") and not currency:
                    statement.warnings.append(_warning(label, ws.title, row_index + 1, "unsupported_currency",
                        f"رمز العملة غير معروف: {str(raw_currency)[:40]}؛ لم تُحتسب الحركة"))
                    continue
                if not currency:
                    currency = sheet_currency
                if not currency:
                    reason = {
                        "ambiguous_header_currency": "ambiguous_currency",
                        "unsupported_header_currency": "unsupported_currency",
                    }.get(sheet_currency_source, "missing_currency")
                    statement.warnings.append(_warning(label, ws.title, row_index + 1, reason,
                        "لم تُحتسب الحركة لأن عملة الكشف غير محددة أو غير مدعومة"))
                    continue

                debit_raw, credit_raw = cell("debit"), cell("credit")
                formula_row = formula_rows[row_index] if row_index < len(formula_rows) else ()
                formula_cols = [idx for idx in (header.get("debit"), header.get("credit"))
                                if idx is not None and idx < len(formula_row)
                                and isinstance(formula_row[idx], str) and formula_row[idx].startswith("=")]
                missing_formula_cache = [idx for idx in formula_cols if idx < len(row) and row[idx] is None]
                if missing_formula_cache:
                    statement.warnings.append(_warning(label, ws.title, row_index + 1,
                        "formula_without_cached_value", "توجد معادلة بلا قيمة محفوظة؛ أعد حفظ الملف من Excel"))
                    continue
                debit, credit = parse_amount(debit_raw), parse_amount(credit_raw)
                if debit is None and credit is None:
                    statement.warnings.append(_warning(label, ws.title, row_index + 1,
                        "unread_amount", "خلايا المبالغ فارغة أو غير رقمية"))
                    continue
                if debit is None and str(debit_raw or "").strip() not in ("", "-"):
                    statement.warnings.append(_warning(label, ws.title, row_index + 1, "unread_debit", "تعذرت قراءة مبلغ المدين"))
                    continue
                if credit is None and str(credit_raw or "").strip() not in ("", "-"):
                    statement.warnings.append(_warning(label, ws.title, row_index + 1, "unread_credit", "تعذرت قراءة مبلغ الدائن"))
                    continue
                account = cell("account")
                if isinstance(account, float) and account.is_integer():
                    account = int(account)
                account_text = str(account).strip() if account is not None else ""
                if isinstance(account, (int, float)) and account != 0 and len(str(abs(int(account)))) > 15:
                    statement.warnings.append(_warning(label, ws.title, row_index + 1,
                        "account_number_precision", "رقم الحساب طويل وقد تكون Excel قد فقدت بعض خاناته؛ راجع الرقم في المصدر"))
                statement.records.append({
                    "name": str(name).strip(),
                    "normalised_name": normalise_name(name),
                    "account": account_text,
                    "currency": currency,
                    "debit": debit if debit is not None else ZERO,
                    "credit": credit if credit is not None else ZERO,
                    "sheet": ws.title,
                    "row": row_index + 1,
                    "label": label,
                    "currency_source": "row" if raw_currency not in (None, "") and normalise_currency(raw_currency) else sheet_currency_source,
                })
            if not saw_header:
                statement.warnings.append(_warning(label, ws.title, None, "header_not_found",
                    "لم يتم العثور على ترويسة تتضمن الاسم والمدين والدائن"))
    finally:
        workbook_values.close()
        workbook_formulas.close()

    return statement


def _extract_count(text: str) -> int | None:
    match = re.search(r"(?:عدد\s*(?:السجلات|الحسابات|القيود)|count)\s*[:：]?\s*([0-9٠-٩]+)", text, re.I)
    if not match:
        return None
    digits = match.group(1).translate(str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789"))
    return int(digits)



def _warning(label: str, sheet: str, row: int | None, code: str, message: str) -> dict[str, Any]:
    return {"file": label, "sheet": sheet, "row": row, "code": code, "message": message}


def check_totals(statement: Statement, tolerance: Decimal = DEFAULT_TOLERANCE) -> list[dict[str, Any]]:
    computed: dict[str, dict[str, Any]] = defaultdict(lambda: {"debit": ZERO, "credit": ZERO, "count": 0})
    for record in statement.records:
        bucket = computed[record["currency"]]
        bucket["debit"] += record["debit"]
        bucket["credit"] += record["credit"]
        bucket["count"] += 1

    results = []
    currencies = set(computed) | set(statement.printed_totals)
    for currency in sorted(currencies):
        current = computed.get(currency, {"debit": ZERO, "credit": ZERO, "count": 0})
        totals = statement.printed_totals.get(currency, [])
        if not totals:
            results.append({"currency": currency, "status": "missing_printed_total", "computed": current,
                            "printed": None, "difference": None})
            continue
        unique = {(x["debit"], x["credit"]) for x in totals}
        if len(unique) < len(totals):
            results.append({"currency": currency, "status": "duplicate_or_repeated_totals", "computed": current,
                            "printed": totals, "difference": None})
            continue
        printed_debit = sum((x["debit"] for x in totals), ZERO)
        printed_credit = sum((x["credit"] for x in totals), ZERO)
        known_counts = [x["count"] for x in totals]
        printed_count = sum(known_counts) if known_counts and all(x is not None for x in known_counts) else None
        diff_debit = current["debit"] - printed_debit
        diff_credit = current["credit"] - printed_credit
        diff_count = current["count"] - printed_count if printed_count is not None else None
        ok = abs(diff_debit) <= tolerance and abs(diff_credit) <= tolerance and (diff_count in (None, 0))
        results.append({"currency": currency, "status": "ok" if ok else "mismatch", "computed": current,
                        "printed": {"debit": printed_debit, "credit": printed_credit, "count": printed_count},
                        "difference": {"debit": diff_debit, "credit": diff_credit, "count": diff_count}})
    return results


def _amounts_match(old: dict[str, Any], new_records: list[dict[str, Any]], tolerance: Decimal) -> bool:
    debit = sum((x["debit"] for x in new_records), ZERO)
    credit = sum((x["credit"] for x in new_records), ZERO)
    return abs(old["debit"] - debit) <= tolerance and abs(old["credit"] - credit) <= tolerance


def _make_result(old: dict[str, Any] | None, new_records: list[dict[str, Any]], status: str,
                 note: str, *, score: float | None = None, tolerance: Decimal = DEFAULT_TOLERANCE) -> dict[str, Any]:
    new_debit = sum((x["debit"] for x in new_records), ZERO)
    new_credit = sum((x["credit"] for x in new_records), ZERO)
    return {
        "old": old,
        "new": new_records,
        "currency": (old or (new_records[0] if new_records else {})).get("currency"),
        "status": status,
        "note": note,
        "score": score,
        "old_debit": old["debit"] if old else None,
        "old_credit": old["credit"] if old else None,
        "new_debit": new_debit if new_records else None,
        "new_credit": new_credit if new_records else None,
        "debit_difference": (old["debit"] - new_debit) if old and new_records else None,
        "credit_difference": (old["credit"] - new_credit) if old and new_records else None,
        "balanced": _amounts_match(old, new_records, tolerance) if old and new_records else False,
    }


def reconcile_records(old_records: list[dict[str, Any]], new_regions: dict[str, list[dict[str, Any]]],
                      *, similarity_threshold: float = 0.88,
                      tolerance: Decimal = DEFAULT_TOLERANCE) -> list[dict[str, Any]]:
    """Conservatively match account balances. Ambiguity is surfaced, never guessed."""
    if not 0.5 <= similarity_threshold <= 1.0:
        raise ValueError("حد تشابه الأسماء يجب أن يكون بين 0.5 و1")
    old = [dict(x) for x in old_records]
    new: list[dict[str, Any]] = []
    for region, records in new_regions.items():
        for source in records:
            item = dict(source)
            item["region"] = region
            new.append(item)

    old_buckets: dict[tuple[str, str], list[dict[str, Any]]] = defaultdict(list)
    new_buckets: dict[tuple[str, str], list[dict[str, Any]]] = defaultdict(list)
    for record in old:
        record["normalised_name"] = normalise_name(record.get("name", ""))
        record["_used"] = False
        old_buckets[(record.get("currency"), record["normalised_name"])].append(record)
    for record in new:
        record["normalised_name"] = normalise_name(record.get("name", ""))
        record["_used"] = False
        new_buckets[(record.get("currency"), record["normalised_name"])].append(record)
    for record in old + new:
        for amount_field in ("debit", "credit"):
            parsed = parse_amount(record.get(amount_field))
            record[amount_field] = parsed if parsed is not None else ZERO

    results: list[dict[str, Any]] = []
    for key, old_group in old_buckets.items():
        if not key[0] or not key[1]:
            continue
        new_group = new_buckets.get(key, [])
        if not new_group:
            continue
        if len(old_group) == 1 and len(new_group) == 1:
            o, n = old_group[0], new_group[0]
            o["_used"] = n["_used"] = True
            good = _amounts_match(o, [n], tolerance)
            results.append(_make_result(o, [n], "matched" if good else "balance_difference",
                "تطابق الاسم والعملة" if good else "الاسم والعملة متطابقان لكن المدين أو الدائن مختلف" , tolerance=tolerance))
            continue

        # Multiple new rows can be combined only when there is one row per
        # distinct region. A duplicate within a region or multiple old rows is
        # ambiguous (e.g. repeated customer names / duplicated accounts).
        regions = [normalise_name(x["region"]) for x in new_group]
        unique_regions = len(set(regions)) == len(regions)
        if len(old_group) == 1 and len(new_group) > 1 and unique_regions:
            o = old_group[0]
            all_balanced = _amounts_match(o, new_group, tolerance)
            o["_used"] = True
            for n in new_group:
                n["_used"] = True
            results.append(_make_result(o, new_group, "matched_multi_region" if all_balanced else "multi_region_difference",
                "جُمعت الأرصدة من أقاليم متعددة" if all_balanced else "حساب الاسم نفسه موزع على أقاليم متعددة مع وجود فرق في المدين أو الدائن",
                tolerance=tolerance))
            continue

        # Keep all collision rows together as a review item; do not assign pairs.
        for item in old_group:
            item["_used"] = True
        for item in new_group:
            item["_used"] = True
        results.append({"old": old_group, "new": new_group, "currency": key[0], "status": "ambiguous",
                        "note": "تكرر الاسم والعملة في أحد الطرفين أو كليهما؛ يلزم التحقق من أرقام الحسابات والتفاصيل",
                        "score": None, "old_debit": sum((x["debit"] for x in old_group), ZERO),
                        "old_credit": sum((x["credit"] for x in old_group), ZERO),
                        "new_debit": sum((x["debit"] for x in new_group), ZERO),
                        "new_credit": sum((x["credit"] for x in new_group), ZERO),
                        "debit_difference": sum((x["debit"] for x in old_group), ZERO) - sum((x["debit"] for x in new_group), ZERO),
                        "credit_difference": sum((x["credit"] for x in old_group), ZERO) - sum((x["credit"] for x in new_group), ZERO),
                        "balanced": False})

    # Fuzzy matches are suggestions only. Amounts deliberately do not increase
    # similarity because identical balances do not prove identical accounts.
    # Use an inverted token index instead of comparing every old row with every
    # new row. Broad/common-name clusters are capped and sent to manual review.
    remaining_old = [o for o in old if not o["_used"]]
    remaining_new = [n for n in new if not n["_used"]]
    token_index: dict[str, set[int]] = defaultdict(set)
    new_tokens: list[set[str]] = []
    for ni, item in enumerate(remaining_new):
        tokens = {token for token in item["normalised_name"].split() if len(token) > 1}
        new_tokens.append(tokens)
        for token in tokens:
            token_index[token].add(ni)

    edges: dict[int, list[tuple[int, float]]] = {}
    reverse_edges: dict[int, list[int]] = defaultdict(list)
    fuzzy_comparisons = 0
    for oi, o in enumerate(remaining_old):
        if not o.get("currency"):
            continue
        tokens = {token for token in o["normalised_name"].split() if len(token) > 1}
        candidate_indexes: set[int] = set()
        for token in tokens:
            candidate_indexes.update(token_index.get(token, set()))
        candidate_indexes = {
            ni for ni in candidate_indexes
            if remaining_new[ni]["currency"] == o["currency"]
        }
        if not candidate_indexes:
            continue
        if (len(candidate_indexes) > MAX_FUZZY_CANDIDATES_PER_OLD
                or fuzzy_comparisons + len(candidate_indexes) > MAX_FUZZY_COMPARISONS):
            # Do not spend unbounded CPU on generic names such as "عميل".
            preview = sorted(
                candidate_indexes,
                key=lambda ni: len(tokens & new_tokens[ni]),
                reverse=True,
            )[:20]
            o["_used"] = True
            results.append({
                "old": o, "new": [], "candidates": [remaining_new[ni] for ni in preview],
                "currency": o["currency"], "status": "ambiguous",
                "note": "عدد الأسماء المحتملة كبير؛ أوقف النظام المطابقة التقريبية الآلية لحماية الدقة والأداء",
                "score": None, "old_debit": o["debit"], "old_credit": o["credit"],
                "new_debit": None, "new_credit": None, "debit_difference": None,
                "credit_difference": None, "balanced": False,
            })
            continue
        fuzzy_comparisons += len(candidate_indexes)
        candidates = []
        for ni in sorted(candidate_indexes):
            n = remaining_new[ni]
            score = name_similarity(o["name"], n["name"])
            if score >= similarity_threshold:
                candidates.append((ni, score))
                reverse_edges[ni].append(oi)
        if candidates:
            edges[oi] = candidates

    visited_old: set[int] = set()
    for initial_old in edges:
        if initial_old in visited_old:
            continue
        component_old: set[int] = set()
        component_new: set[int] = set()
        pending_old = [initial_old]
        while pending_old:
            oi = pending_old.pop()
            if oi in component_old:
                continue
            component_old.add(oi)
            visited_old.add(oi)
            for ni, _score in edges.get(oi, []):
                if ni in component_new:
                    continue
                component_new.add(ni)
                pending_old.extend(reverse_edges.get(ni, []))
        old_group = [remaining_old[i] for i in sorted(component_old)]
        candidate_group = [remaining_new[i] for i in sorted(component_new)]
        best_score = max(score for oi in component_old for ni, score in edges[oi] if ni in component_new)
        clear_pair = len(old_group) == 1 and len(candidate_group) == 1
        for item in old_group:
            item["_used"] = True
        for item in candidate_group:
            item["_used"] = True
        results.append({
            "old": old_group[0] if clear_pair else old_group,
            "new": [], "candidates": candidate_group,
            "currency": old_group[0]["currency"],
            "status": "fuzzy_review" if clear_pair else "ambiguous",
            "note": "اقتراح تشابه اسم فقط؛ لا يعتمد دون مراجعة بشرية" if clear_pair else "توجد أسماء قديمة أو جديدة متداخلة في احتمالات المطابقة؛ يلزم التحديد اليدوي",
            "score": best_score, "old_debit": old_group[0]["debit"] if clear_pair else None,
            "old_credit": old_group[0]["credit"] if clear_pair else None,
            "new_debit": None, "new_credit": None, "debit_difference": None,
            "credit_difference": None, "balanced": False,
        })

    for o in old:
        if not o["_used"]:
            o["_used"] = True
            results.append(_make_result(o, [], "old_unmigrated",
                "رصيد قديم لم يظهر له حساب مطابق في الجديد", tolerance=tolerance))
    for n in new:
        if not n["_used"]:
            n["_used"] = True
            results.append(_make_result(None, [n], "new_only",
                "حساب موجود في الجديد فقط أو عملته مختلفة", tolerance=tolerance))

    for result in results:
        for record in (result.get("old") if isinstance(result.get("old"), list) else [result.get("old")]):
            if record:
                record.pop("_used", None)
        for field_name in ("new", "candidates"):
            for record in result.get(field_name, []):
                record.pop("_used", None)
    return results


STATUS_LABELS = {
    "matched": "مطابق",
    "balance_difference": "فرق في الرصيد",
    "matched_multi_region": "مطابق - موزع على عدة أقاليم",
    "multi_region_difference": "فرق في حساب موزع على عدة أقاليم",
    "fuzzy_review": "تشابه اسم - مراجعة يدوية",
    "ambiguous": "ملتبس - مراجعة يدوية",
    "old_unmigrated": "رصيد قديم لم يرحل",
    "new_only": "موجود في النظام الجديد فقط",
}


def _safe_excel_text(value: Any) -> Any:
    if not isinstance(value, str):
        return value
    stripped = value.lstrip()
    if stripped.startswith(("=", "+", "-", "@")):
        return "'" + value
    return value


def _excel_amount(value: Any) -> Any:
    """Keep values above Excel's 15-significant-digit precision as exact text."""
    if value is None:
        return None
    amount = value if isinstance(value, Decimal) else Decimal(str(value))
    if len(amount.copy_abs().as_tuple().digits) > 15:
        return _safe_excel_text(format(amount, "f"))
    return float(amount)


def build_report(statements: list[Statement], results: list[dict[str, Any]]) -> bytes:
    workbook = openpyxl.Workbook()
    summary = workbook.active
    summary.title = "ملخص"
    details = workbook.create_sheet("الخلاصة")
    warnings_ws = workbook.create_sheet("مراجعة القراءة")
    totals_ws = workbook.create_sheet("فحص الإجماليات")

    counts: dict[str, int] = defaultdict(int)
    for result in results:
        counts[result["status"]] += 1
    summary.append(["الحالة", "عدد الحسابات"])
    for status, count in sorted(counts.items()):
        summary.append([STATUS_LABELS.get(status, status), count])
    summary.append(["إجمالي النتائج", len(results)])
    summary.sheet_view.rightToLeft = True

    details_headers = ["الحالة", "العملة", "رقم الحساب القديم", "اسم الحساب القديم", "مدين قديم", "دائن قديم",
                       "الأقاليم الجديدة", "أرقام الحسابات الجديدة", "أسماء الحسابات الجديدة", "مدين جديد", "دائن جديد",
                       "فرق المدين", "فرق الدائن", "درجة التشابه", "ملاحظة"]
    details.append(details_headers)
    for item in results:
        old_value = item.get("old")
        old_records = old_value if isinstance(old_value, list) else ([old_value] if old_value else [])
        new_records = item.get("new", [])
        candidate_records = item.get("candidates", [])
        details.append([_safe_excel_text(value) for value in [
            STATUS_LABELS.get(item["status"], item["status"]), item.get("currency"), " / ".join(x.get("account", "") for x in old_records),
            " / ".join(x.get("name", "") for x in old_records),
            _excel_amount(item.get("old_debit")),
            _excel_amount(item.get("old_credit")),
            " / ".join(dict.fromkeys(x.get("region", x.get("label", "")) for x in (new_records or candidate_records))),
            " / ".join(x.get("account", "") for x in (new_records or candidate_records)),
            " / ".join(x.get("name", "") for x in new_records) or
                ("مرشح: " + " / ".join(x.get("name", "") for x in candidate_records) if candidate_records else ""),
            _excel_amount(item.get("new_debit")),
            _excel_amount(item.get("new_credit")),
            _excel_amount(item.get("debit_difference")),
            _excel_amount(item.get("credit_difference")),
            item.get("score"), item["note"],
        ]])
    details.sheet_view.rightToLeft = True
    details.freeze_panes = "A2"
    details.auto_filter.ref = details.dimensions
    for row_index in range(2, details.max_row + 1):
        details.cell(row_index, 14).number_format = "0.0%"

    warnings_ws.append(["الملف", "الورقة", "الصف", "نوع التنبيه", "التفصيل"])
    for statement in statements:
        for warning in statement.warnings:
            warnings_ws.append([_safe_excel_text(warning[key]) for key in ("file", "sheet", "row", "code", "message")])
    warnings_ws.sheet_view.rightToLeft = True
    warnings_ws.freeze_panes = "A2"
    warnings_ws.auto_filter.ref = warnings_ws.dimensions

    totals_ws.append(["الملف", "العملة", "الحالة", "مدين محسوب", "دائن محسوب", "عدد السجلات", "مدين مطبوع", "دائن مطبوع", "عدد مطبوع"])
    for statement in statements:
        for item in check_totals(statement):
            printed = item.get("printed")
            if isinstance(printed, list):
                printed_debit = sum((x["debit"] for x in printed), ZERO)
                printed_credit = sum((x["credit"] for x in printed), ZERO)
                printed_count = None
            else:
                printed_debit = printed.get("debit") if printed else None
                printed_credit = printed.get("credit") if printed else None
                printed_count = printed.get("count") if printed else None
            totals_ws.append([_safe_excel_text(statement.label), _safe_excel_text(item["currency"]), _safe_excel_text({
                    "ok": "مطابق مع الإجمالي المطبوع",
                    "mismatch": "لا يطابق الإجمالي المطبوع",
                    "missing_printed_total": "لا يوجد إجمالي مطبوع للتحقق",
                    "duplicate_or_repeated_totals": "إجماليات مكررة أو ملتبسة",
                }.get(item["status"], item["status"])),
                _excel_amount(item["computed"]["debit"]), _excel_amount(item["computed"]["credit"]), item["computed"]["count"],
                _excel_amount(printed_debit),
                _excel_amount(printed_credit), printed_count])
    totals_ws.sheet_view.rightToLeft = True
    totals_ws.freeze_panes = "A2"
    totals_ws.auto_filter.ref = totals_ws.dimensions

    for ws in workbook.worksheets:
        ws.sheet_view.showGridLines = False
        for cell in ws[1]:
            cell.font = Font(name="Arial", bold=True, color="FFFFFF")
            cell.fill = PatternFill("solid", fgColor="1D4799")
            cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        for col in ws.columns:
            width = min(60, max(12, max((len(str(c.value)) if c.value is not None else 0) for c in col) + 2))
            ws.column_dimensions[get_column_letter(col[0].column)].width = width
        for row in ws.iter_rows(min_row=2):
            for cell in row:
                cell.font = Font(name="Arial", size=10)
                if isinstance(cell.value, (int, float)) and cell.column >= 5:
                    cell.number_format = '#,##0.00;[Red]-#,##0.00;–'
    output = io.BytesIO()
    workbook.save(output)
    return output.getvalue()
