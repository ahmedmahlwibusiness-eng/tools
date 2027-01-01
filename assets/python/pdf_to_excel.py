"""Local Python value-review and XLSX engine for Pyodide.

The current browser UI keeps its proven PDF.js/Tesseract.js extraction and
coordinate-aware table layout, then sends only the resulting rows to
prepare_sheets() and write_xlsx(). process_pages() is an experimental pure
Python layout path with separate tests for future comparison. No document data
is uploaded to a server.
"""
from __future__ import annotations

import json
import os
import re
from datetime import date
from decimal import Decimal, InvalidOperation
from typing import Any

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

ARABIC_DIGITS = str.maketrans(
    "٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789"
)
BIDI_RE = re.compile(r"[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff\u200b]")
ARABIC_RE = re.compile(r"[\u0600-\u06ff\u0750-\u077f\ufb50-\ufdff\ufe70-\ufeff]")
LATIN_RE = re.compile(r"[A-Za-z]")
MONTHS = {
    "jan": 1, "january": 1, "feb": 2, "february": 2,
    "mar": 3, "march": 3, "apr": 4, "april": 4,
    "may": 5, "jun": 6, "june": 6, "jul": 7, "july": 7,
    "aug": 8, "august": 8, "sep": 9, "sept": 9, "september": 9,
    "oct": 10, "october": 10, "nov": 11, "november": 11,
    "dec": 12, "december": 12,
    "يناير": 1, "فبراير": 2, "مارس": 3, "ابريل": 4, "أبريل": 4,
    "مايو": 5, "يونيو": 6, "يوليو": 7, "اغسطس": 8, "أغسطس": 8,
    "سبتمبر": 9, "اكتوبر": 10, "أكتوبر": 10, "نوفمبر": 11,
    "ديسمبر": 12,
}
CURRENCY_RE = re.compile(
    r"(?:USD|SAR|YER|AED|EUR|GBP|US\s*\$|S\.R\.?|ر\.س\.?|ر\.ي\.?|"
    r"ريال(?:\s+سعودي|\s+يمني)?|دولار(?:\s+أمريكي)?|درهم|جنيه|"
    r"د\.ك\.?|ج\.م\.?|€|£|\$|¥|₪|₹|₺)",
    re.IGNORECASE,
)
MIRROR = {"(": ")", ")": "(", "[": "]", "]": "[", "{": "}", "}": "{", "<": ">", ">": "<"}
TOKEN_RE = re.compile(
    r"[+\-\u2212%]?(?:[A-Za-z0-9\u0660-\u0669\u06f0-\u06f9]+"
    r"(?:[.,:/\-\u066b\u066c][A-Za-z0-9\u0660-\u0669\u06f0-\u06f9]+)*)[+\-\u2212%]?"
)


def normalize_text(value: Any) -> str:
    text = str(value if value is not None else "")
    return BIDI_RE.sub("", text).translate(ARABIC_DIGITS).replace(
        "\u066b", "."
    ).replace("\u066c", ",").replace("\u00a0", " ").strip()


def _reverse_rtl_text(text: str) -> str:
    reversed_text = "".join(MIRROR.get(char, char) for char in reversed(text))

    def restore_token(match: re.Match[str]) -> str:
        token = match.group(0)
        return token[::-1] if re.search(r"[A-Za-z0-9\u0660-\u0669\u06f0-\u06f9]", token) else token

    return TOKEN_RE.sub(restore_token, reversed_text)


def _arabic_score(text: str) -> int:
    score = 0
    for word in text.split():
        word = re.sub(r"[^\u0621-\u064a]", "", word)
        if len(word) < 2:
            continue
        if word.startswith("ال") and len(word) >= 4:
            score += 3
        if word.startswith(("ة", "ى", "ء")):
            score -= 3
        if word.endswith("لا") and len(word) >= 5 and not word.startswith("ال"):
            score -= 3
        if word.endswith("ة"):
            score += 1
    return score


def _prepare_page_items(items: list[dict[str, Any]], fix_mode: str, scanned: bool) -> list[dict[str, Any]]:
    prepared: list[dict[str, Any]] = []
    events = 0
    for raw in items:
        value = str(raw.get("s") or "")
        if not value.strip():
            continue
        reversed_value = _reverse_rtl_text(value) if ARABIC_RE.search(value) else None
        delta = _arabic_score(reversed_value) - _arabic_score(value) if reversed_value is not None else 0
        if not scanned and abs(delta) >= 3:
            events += delta
        prepared.append({
            "s": value, "reversed": reversed_value, "delta": delta,
            "x": float(raw.get("x", 0) or 0), "y": float(raw.get("y", 0) or 0),
            "w": max(0.0, float(raw.get("w", 0) or 0)),
            "h": max(1.0, float(raw.get("h", 9) or 9)),
        })
    for item in prepared:
        text = item["s"]
        reverse = item["reversed"]
        if reverse is not None and not scanned and fix_mode != "none":
            if fix_mode == "rev":
                text = reverse
            elif abs(item["delta"]) >= 3:
                text = reverse if item["delta"] > 0 else text
            else:
                text = reverse if events >= 3 else text
        item["s"] = text
        item.pop("reversed", None)
        item.pop("delta", None)
    return prepared


def _group_lines(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    ordered = sorted(items, key=lambda item: (item["y"], item["x"]))
    lines: list[dict[str, Any]] = []
    for item in ordered:
        line = lines[-1] if lines else None
        threshold = max(1.5, min(item["h"], line["h"]) * 0.45) if line else 0
        if line and abs(item["y"] - line["y"]) <= threshold:
            line["items"].append(item)
            count = len(line["items"])
            line["y"] = (line["y"] * (count - 1) + item["y"]) / count
            line["h"] = max(line["h"], item["h"])
        else:
            lines.append({"y": item["y"], "h": item["h"], "items": [item]})
    return lines


def _line_cells(line: dict[str, Any], gap_ratio: float) -> list[dict[str, Any]]:
    items = sorted(line["items"], key=lambda item: item["x"])
    cells: list[dict[str, Any]] = []
    threshold = max(line["h"], 6.0) * gap_ratio
    for item in items:
        cell = cells[-1] if cells else None
        if cell and item["x"] - cell["x1"] <= threshold:
            cell["parts"].append(item)
            cell["x1"] = max(cell["x1"], item["x"] + item["w"])
        else:
            cells.append({"x0": item["x"], "x1": item["x"] + item["w"], "parts": [item]})
    for cell in cells:
        rtl_cell = any(ARABIC_RE.search(part["s"]) for part in cell["parts"])
        parts = sorted(cell["parts"], key=lambda part: part["x"], reverse=rtl_cell)
        tokens: list[str] = []
        previous = None
        for part in parts:
            if previous is not None:
                distance = (
                    previous["x"] - (part["x"] + part["w"])
                    if rtl_cell else part["x"] - (previous["x"] + previous["w"])
                )
                if distance >= line["h"] * 0.1:
                    tokens.append(" ")
            tokens.append(part["s"].strip())
            previous = part
        cell["text"] = re.sub(r"\s+", " ", "".join(tokens)).strip()
    return [cell for cell in cells if cell["text"]]


def _column_bands(lines: list[dict[str, Any]]) -> list[dict[str, float]]:
    all_cells = [cell for line in lines for cell in line["cells"]]
    if not all_cells:
        return []
    min_x = min(cell["x0"] for cell in all_cells)
    max_x = max(cell["x1"] for cell in all_cells)
    width = max(1.0, max_x - min_x)
    usable = [cell for cell in all_cells if cell["x1"] - cell["x0"] <= width * 0.6]
    if len(usable) < len(all_cells) * 0.5:
        usable = all_cells
    columns: list[dict[str, float]] = []
    for cell in sorted(usable, key=lambda item: item["x0"]):
        column = columns[-1] if columns else None
        if column and cell["x0"] <= column["x1"] + 1:
            column["x1"] = max(column["x1"], cell["x1"])
        else:
            columns.append({"x0": cell["x0"], "x1": cell["x1"]})
    return columns


def _assign_column(cell: dict[str, Any], columns: list[dict[str, float]]) -> int:
    best_index, best_overlap = -1, 0.0
    for index, column in enumerate(columns):
        overlap = min(cell["x1"], column["x1"]) - max(cell["x0"], column["x0"])
        if overlap > best_overlap:
            best_index, best_overlap = index, overlap
    if best_index >= 0:
        return best_index
    center = (cell["x0"] + cell["x1"]) / 2
    return min(
        range(len(columns)),
        key=lambda index: abs(center - (columns[index]["x0"] + columns[index]["x1"]) / 2),
    )


def _build_page(items: list[dict[str, Any]], gap: float, rtl: bool, fix_mode: str, scanned: bool) -> tuple[list[list[str]], int]:
    prepared = _prepare_page_items(items, fix_mode, scanned)
    lines = _group_lines(prepared)
    for line in lines:
        line["cells"] = _line_cells(line, gap)
    lines = [line for line in lines if line["cells"]]
    if not lines:
        return [], 0
    columns = _column_bands(lines)
    multi_cell_lines = sum(1 for line in lines if len(line["cells"]) >= 2)
    table_count = 1 if multi_cell_lines >= 2 else 0
    rows: list[list[str]] = []
    previous_line = None
    for line in lines:
        if previous_line is not None and line["y"] - previous_line["y"] > max(line["h"], previous_line["h"]) * 2.2:
            if rows and rows[-1]:
                rows.append([])
        if not columns:
            row = [" ".join(cell["text"] for cell in line["cells"])]
        else:
            row = [""] * len(columns)
            for cell in line["cells"]:
                index = _assign_column(cell, columns)
                row[index] = (row[index] + " " + cell["text"]).strip()
            if rtl:
                row.reverse()
        rows.append(row)
        previous_line = line
    return rows, table_count


def _row_signature(row: list[Any]) -> str:
    normalized = []
    for value in row:
        text = normalize_text(value).lower()
        text = text.replace("ة", "ه").replace("أ", "ا").replace("إ", "ا").replace("آ", "ا").replace("ى", "ي")
        normalized.append(re.sub(r"\s+", " ", text).strip())
    return "|".join(normalized).strip("|")


def _trim_rows(rows: list[list[Any]]) -> list[list[Any]]:
    out: list[list[Any]] = []
    for row in rows:
        if not any(value not in (None, "") for value in row):
            if out and out[-1]:
                out.append([])
            continue
        out.append(list(row))
    while out and not out[0]:
        out.pop(0)
    while out and not out[-1]:
        out.pop()
    return out



def _sheet_header_text_forms(value: Any) -> tuple[str, ...]:
    text = normalize_text(value).casefold()
    if not text:
        return ()
    reversed_text = text[::-1]
    return (text,) if reversed_text == text else (text, reversed_text)


def _header_has(value: Any, pattern: re.Pattern[str]) -> bool:
    return any(pattern.search(form) for form in _sheet_header_text_forms(value))


_DATE_HEADER_RE = re.compile(r"\bdate\b|تاريخ|التاريخ", re.I)
_SHEET_DATE_VALUE_RE = re.compile(r"^\s*(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})\s*$")


def _date_columns_for_sheet(rows: list[list[Any]], header_index: int) -> list[int]:
    columns: set[int] = set()
    scan_end = max(1, min(len(rows), max(header_index + 1, 8)))
    for row in rows[:scan_end]:
        for column_index, value in enumerate(row):
            if _header_has(value, _DATE_HEADER_RE):
                columns.add(column_index)
    return sorted(columns)


def _infer_date_order(values: list[Any]) -> str | None:
    """Infer DMY/MDY only when at least one date proves the order."""
    evidence: set[str] = set()
    for raw in values:
        normalized = normalize_text(raw)
        match = _SHEET_DATE_VALUE_RE.fullmatch(normalized)
        if not match:
            continue
        # Parse the matched date without relying on capture-group indexes.
        # This stays safe even if a future runtime supplies a compatible
        # compiled pattern whose groups differ.
        parts = re.split(r"[-/.]", match.group(0).strip())
        if len(parts) != 3:
            continue
        first, second = int(parts[0]), int(parts[1])
        if first > 12 >= second:
            evidence.add("dmy")
        elif second > 12 >= first:
            evidence.add("mdy")
    if len(evidence) == 1:
        return next(iter(evidence))
    return None


def _currency_header_candidates(text: Any) -> list[str]:
    """Read currency codes only from an explicit currency-label line."""
    selected: list[str] = []
    fallback: list[str] = []
    for raw_line in str(text or "").splitlines():
        line = normalize_text(raw_line)
        forms = _sheet_header_text_forms(line)
        is_labelled = any(_CURRENCY_HEADER_RE.search(form) for form in forms)
        candidates = _currency_candidates_from_text(line)
        if is_labelled:
            selected.extend(candidates)
        fallback.extend(candidates)
    selected = sorted(set(selected))
    if selected:
        return selected
    fallback = sorted(set(fallback))
    return fallback if len(fallback) == 1 else []


def _assign_currency_to_rows(
    rows: list[list[Any]],
    currency: str,
    include_currency: bool,
) -> list[list[str]]:
    normalized = [
        ["" if value is None else str(value) for value in row]
        for row in rows if isinstance(row, (list, tuple))
    ]
    if not include_currency or not normalized:
        return normalized
    currency_col, header_index = _currency_column_index(normalized)
    if currency_col >= 0:
        for row_index, row in enumerate(normalized):
            while len(row) <= currency_col:
                row.append("")
            if row_index == header_index and not row[currency_col].strip():
                row[currency_col] = "العملة"
            elif row_index != header_index and not row[currency_col].strip():
                row[currency_col] = "" if currency == "متعددة" or _is_currency_banner_row(row) else currency
        return normalized
    currency_col = max((len(row) for row in normalized), default=0)
    if 0 <= header_index < len(normalized):
        while len(normalized[header_index]) < currency_col:
            normalized[header_index].append("")
        normalized[header_index].append("العملة")
    for row_index, row in enumerate(normalized):
        if not any(str(value).strip() for value in row):
            continue
        while len(row) < currency_col:
            row.append("")
        if row_index != header_index:
            row.append("" if _is_currency_banner_row(row) else currency)
    return normalized


def _valid_grouping(text: str, separator: str) -> bool:
    parts = text.split(separator)
    return (
        len(parts) >= 2
        and re.fullmatch(r"\d{1,3}", parts[0]) is not None
        and all(re.fullmatch(r"\d{3}", part) for part in parts[1:])
    )


def parse_date_or_number(
    raw: Any,
    number_format: str = "auto",
    date_order: str = "auto",
    allow_dates: bool = True,
) -> tuple[str, Any, str | None, str | None]:
    """Return (kind, value, Excel format, review-note); ambiguous values stay text."""
    text = normalize_text(raw).replace("،", ",")
    if not text:
        return "text", raw, None, None
    if allow_dates:
        iso = re.fullmatch(r"(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})", text)
        if iso:
            year, month, day = map(int, iso.groups())
            try:
                return "date", date(year, month, day), "yyyy/mm/dd", None
            except ValueError:
                return "text", raw, None, "تاريخ محتمل لكنه غير صالح تقويمياً؛ حُفظ كنص للمراجعة."
        numeric_date = re.fullmatch(r"(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})", text)
        if numeric_date:
            first_text, second_text, year_text = numeric_date.groups()
            if len(year_text) == 2:
                return "text", raw, None, "السنة مكوّنة من رقمين؛ حُفظ التاريخ كنص لتجنب تخمين القرن."
            first, second, year = int(first_text), int(second_text), int(year_text)
            order = date_order
            if order == "auto":
                if first > 12 >= second:
                    order = "dmy"
                elif second > 12 >= first:
                    order = "mdy"
                elif first == second and first <= 12:
                    order = "dmy"
                else:
                    return "text", raw, None, "ترتيب اليوم والشهر ملتبس؛ حُفظ التاريخ كنص للمراجعة."
            day, month = (second, first) if order == "mdy" else (first, second)
            try:
                return "date", date(year, month, day), "yyyy/mm/dd", None
            except ValueError:
                return "text", raw, None, "تاريخ محتمل لكنه غير صالح تقويمياً؛ حُفظ كنص للمراجعة."
        named_date = re.fullmatch(r"(\d{1,2})\s+([A-Za-z\u0600-\u06ff]+)\s+(\d{4})", text)
        if named_date:
            day_text, month_text, year_text = named_date.groups()
            month = MONTHS.get(month_text.lower()) or MONTHS.get(month_text)
            if month:
                try:
                    return "date", date(int(year_text), month, int(day_text)), "yyyy/mm/dd", None
                except ValueError:
                    return "text", raw, None, "تاريخ محتمل لكنه غير صالح تقويمياً؛ حُفظ كنص للمراجعة."


    negative = False
    value = text
    if value.startswith("(") and value.endswith(")"):
        negative, value = True, value[1:-1].strip()
    sign = re.match(r"^([-+])\s*", value)
    if sign:
        negative = negative or sign.group(1) == "-"
        value = value[sign.end():].strip()
    value = CURRENCY_RE.sub("", value, count=1).strip()
    percent = value.endswith(("%", "٪"))
    if percent:
        value = value[:-1].strip()
    if value.startswith("-"):
        negative, value = True, value[1:].strip()
    if value.endswith("-"):
        negative, value = True, value[:-1].strip()
    value = value.removeprefix("+").strip().replace("'", "")
    if not re.fullmatch(r"[\d.,\s]+", value) or not re.search(r"\d", value):
        return "text", raw, None, None
    if re.search(r"\s", value):
        chunks = value.split()
        if len(chunks) > 1:
            first_ok = re.fullmatch(r"\d{1,3}", chunks[0]) is not None
            middle_ok = all(re.fullmatch(r"\d{3}", item) for item in chunks[1:-1])
            last_ok = re.fullmatch(r"\d{3}(?:[,.]\d+)?", chunks[-1]) is not None
            if not (first_ok and middle_ok and last_ok):
                return "text", raw, None, "المسافات داخل الرقم غير واضحة؛ حُفظت القيمة كنص."
            value = "".join(chunks)
    comma_count, dot_count = value.count(","), value.count(".")
    decimal_sep = group_sep = None
    if number_format == "dot":
        decimal_sep, group_sep = ".", ","
    elif number_format == "comma":
        decimal_sep, group_sep = ",", "."
    elif comma_count and dot_count:
        decimal_sep = "." if value.rfind(".") > value.rfind(",") else ","
        group_sep = "," if decimal_sep == "." else "."
    else:
        sep = "," if comma_count else "." if dot_count else None
        count = comma_count or dot_count
        if sep and count > 1:
            if _valid_grouping(value, sep):
                group_sep = sep
            else:
                tail = value.split(sep)[-1]
                if re.fullmatch(r"\d{1,2}", tail):
                    decimal_sep = sep
                else:
                    return "text", raw, None, "نمط الفواصل داخل الرقم غير واضح؛ حُفظت القيمة كنص."
        elif sep:
            head, tail = value.split(sep)
            if not tail:
                return "text", raw, None, "يوجد فاصل لا يتبعه جزء رقمي؛ حُفظت القيمة كنص."
            if re.fullmatch(r"\d{3}", tail) and re.fullmatch(r"\d{1,3}", head):
                return "text", raw, None, "قد يكون الفاصل فاصلة آلاف أو فاصلة عشرية؛ اختر تنسيق الأرقام."
            if re.fullmatch(r"\d{1,2}", tail) or re.fullmatch(r"\d{4,}", tail):
                decimal_sep = sep
            else:
                return "text", raw, None, "لا يمكن تحديد وظيفة الفاصل بأمان؛ حُفظت القيمة كنص."
    if decimal_sep and value.count(decimal_sep) > 1:
        return "text", raw, None, "صيغة الجزء العشري غير واضحة؛ حُفظت القيمة كنص."
    has_decimal = bool(decimal_sep and decimal_sep in value)
    integer_part = value.rsplit(decimal_sep, 1)[0] if has_decimal else value
    fraction_part = value.rsplit(decimal_sep, 1)[1] if has_decimal else ""
    if group_sep and group_sep in integer_part:
        if not _valid_grouping(integer_part, group_sep):
            return "text", raw, None, "تجميع الآلاف غير منتظم؛ حُفظت القيمة كنص."
        integer_part = integer_part.replace(group_sep, "")
    if not re.fullmatch(r"\d+", integer_part) or (fraction_part and not re.fullmatch(r"\d+", fraction_part)):
        return "text", raw, None, None
    if len(integer_part) > 1 and integer_part.startswith("0"):
        return "text", raw, None, "قيمة تبدأ بأصفار؛ حُفظت كنص حتى لا تفقد دلالتها كمعرّف."
    significant = len((integer_part + fraction_part).lstrip("0"))
    if not decimal_sep and not group_sep and len(integer_part) >= 12:
        return "text", raw, None, "عدد صحيح طويل قد يكون رقم حساب أو معرّفاً؛ حُفظ كنص."
    if significant > 15:
        return "text", raw, None, "القيمة تتجاوز دقة Excel الرقمية؛ حُفظت كنص لمنع التقريب."
    try:
        number = Decimal(integer_part + ("." + fraction_part if fraction_part else ""))
    except InvalidOperation:
        return "text", raw, None, None
    if negative:
        number = -number
    if percent:
        number /= Decimal(100)
    numeric: int | Decimal = int(number) if number == number.to_integral_value() else number
    if percent:
        excel_format = "0" + ("." + "0" * len(fraction_part) if fraction_part else "") + "%"
    elif has_decimal:
        excel_format = ("#,##0" if group_sep else "0") + "." + "0" * len(fraction_part)
    else:
        excel_format = "#,##0" if group_sep else "0"
    return "number", numeric, excel_format, None



_IDENTIFIER_HEADER_RE = re.compile(
    r"\b(?:account|acct|customer|client|supplier|vendor|employee|staff|product|item|"
    r"reference|ref|document|voucher|invoice|transaction)\s*(?:no\.?|number|#|id|code)\b|"
    r"^\s*(?:reference|ref)\s*$|"
    r"رقم\s*(?:الحساب|المستند|المرجع|المورد|العميل|الصنف|الموظف|القيد|الفاتورة|السند|الحركة|"
    r"الطلب|التحليلي|مركز\s*التكلفة)|"
    r"(?:رمز|كود)\s*(?:الحساب|التحليلي|التحليل|المورد|العميل|الصنف|الموظف|مركز\s*التكلفة)|"
    r"رقم\s*مرجع|المرجع|"
    r"analytic\s*(?:code|no\.?|number|id)|cost\s*center\s*(?:code|no\.?|number|id)",
    re.I,
)


def _identifier_columns(rows: list[list[Any]], header_index: int) -> set[int]:
    """Return columns whose values are identifiers and must remain Excel text."""
    if not isinstance(rows, list) or header_index < 0 or header_index >= len(rows):
        return set()
    header_rows = rows[max(0, header_index - 1):header_index + 1]
    width = max((len(row) for row in header_rows if isinstance(row, list)), default=0)
    identifiers: set[int] = set()
    for column_index in range(width):
        value = " ".join(
            str(row[column_index] or "").strip()
            for row in header_rows
            if isinstance(row, list)
            and column_index < len(row)
            and str(row[column_index] or "").strip()
        )
        if any(
            _IDENTIFIER_HEADER_RE.search(form)
            for form in _sheet_header_text_forms(value)
        ):
            identifiers.add(column_index)
    return identifiers

def _find_header(rows: list[list[Any]]) -> int:
    header_words = re.compile(
        r"مدين|دائن|تاريخ|بيان|وصف|مبلغ|رصيد|debit|credit|date|description|amount|balance",
        re.IGNORECASE,
    )
    for index, row in enumerate(rows[:8]):
        if sum(1 for value in row if value and _header_has(value, header_words)) >= 2:
            return index
    for index, row in enumerate(rows[:8]):
        cells = [str(value).strip() for value in row if value not in (None, "")]
        if len(cells) >= 3 and all(parse_date_or_number(value)[0] == "text" for value in cells):
            return index
    return 0 if rows else -1


def _trim_rows(rows: list[list[Any]]) -> list[list[Any]]:
    out: list[list[Any]] = []
    for row in rows:
        if not any(value not in (None, "") for value in row):
            if out and out[-1]:
                out.append([])
            continue
        out.append(list(row))
    while out and not out[0]:
        out.pop(0)
    while out and not out[-1]:
        out.pop()
    return out


def process_pages(payload: dict[str, Any]) -> dict[str, Any]:
    """Convert raw PDF.js/Tesseract page items to editable worksheet rows."""
    pages = payload.get("pages") or []
    options = payload.get("options") or {}
    if not isinstance(pages, list) or len(pages) > 300:
        raise ValueError("ملف PDF يتجاوز الحد المسموح لعدد الصفحات (300).")
    item_count = sum(len(page.get("items") or []) for page in pages)
    if item_count > 120000:
        raise ValueError("ملف PDF يحتوي على عناصر نصية كثيرة جدًا للمعالجة الآمنة في المتصفح.")
    gap = min(2.0, max(0.3, float(options.get("gap", 0.9) or 0.9)))
    fix_mode = options.get("fix", "auto")
    if fix_mode not in {"auto", "rev", "none"}:
        fix_mode = "auto"
    direction = options.get("dir", "auto")
    text_chars = sum(len(str(item.get("s") or "")) for page in pages for item in (page.get("items") or []))
    arabic_chars = sum(len(ARABIC_RE.findall(str(item.get("s") or ""))) for page in pages for item in (page.get("items") or []))
    latin_chars = sum(len(LATIN_RE.findall(str(item.get("s") or ""))) for page in pages for item in (page.get("items") or []))
    rtl = direction == "rtl" if direction in {"rtl", "ltr"} else bool(text_chars and arabic_chars > latin_chars * 0.4)

    page_rows: list[list[list[str]]] = []
    total_tables = 0
    scanned_pages = 0
    notes = list(payload.get("notes") or [])
    for page in pages:
        if page.get("scanned"):
            scanned_pages += 1
        rows, table_count = _build_page(
            page.get("items") or [], gap, rtl, fix_mode, bool(page.get("scanned"))
        )
        page_rows.append(_trim_rows(rows))
        total_tables += table_count

    mode = options.get("mode", "one")
    clean = bool(options.get("clean", True))
    header_mode = options.get("hdr", "once")
    page_mark = options.get("mark", "none")
    if mode == "page":
        sheets = [
            {"name": f"صفحة {index + 1}", "rows": rows, "header": _find_header(rows)}
            for index, rows in enumerate(page_rows) if rows
        ]
    else:
        if clean and len(page_rows) > 1:
            first_signatures = {
                _row_signature(row) for row in page_rows[0][:12] if sum(1 for value in row if value) >= 2
            }
            edge_counts: dict[str, int] = {}
            for rows in page_rows:
                edge = rows[:10] + rows[-3:]
                seen_on_page = {_row_signature(row) for row in edge if _row_signature(row)}
                for signature in seen_on_page:
                    edge_counts[signature] = edge_counts.get(signature, 0) + 1
            for page_index in range(1, len(page_rows)):
                current = page_rows[page_index]
                filtered = []
                for row_index, row in enumerate(current):
                    signature = _row_signature(row)
                    is_edge = row_index < 10 or row_index >= max(0, len(current) - 3)
                    repeated_header = header_mode == "once" and signature in first_signatures
                    repeated_edge = is_edge and edge_counts.get(signature, 0) >= 2
                    if signature and (repeated_header or repeated_edge):
                        continue
                    filtered.append(row)
                page_rows[page_index] = _trim_rows(filtered)
        width = max((len(row) for page in page_rows for row in page), default=0)
        combined: list[list[str]] = []
        for page_index, rows in enumerate(page_rows):
            first_written = False
            for row in rows:
                output = list(row) + [""] * (width - len(row))
                if page_mark == "first":
                    output.append(f"صفحة {page_index + 1}" if not first_written else "")
                elif page_mark == "all":
                    output.append(str(page_index + 1) if any(value not in (None, "") for value in row) else "")
                if any(value not in (None, "") for value in row):
                    first_written = True
                combined.append(output)
        if page_mark in {"first", "all"} and combined:
            header_row = next((index for index, row in enumerate(combined) if sum(1 for value in row[:width] if value) >= 3), None)
            if header_row is not None and not combined[header_row][width]:
                combined[header_row][width] = "رقم الصفحة"
        combined = _trim_rows(combined)
        sheets = [{"name": "البيانات", "rows": combined, "header": _find_header(combined)}] if combined else []

    return {
        "sheets": sheets,
        "rtl": rtl,
        "tables": total_tables,
        "scanned_pages": scanned_pages,
        "page_count": len(pages),
        "notes": list(payload.get("notes") or []),
        "lowconf": list(payload.get("lowconf") or []),
    }





_UNIVERSAL_ARABIC_RE = re.compile(r"[\u0600-\u06FF]")


def _universal_cell_text(value: Any) -> str:
    if value is None:
        return ""
    return re.sub(r"\s+", " ", str(value)).strip()


def _universal_row_signature(row: list[Any]) -> tuple[str, ...]:
    trimmed = [_universal_cell_text(cell).lower() for cell in row]
    while trimmed and trimmed[-1] == "":
        trimmed.pop()
    return tuple(trimmed)


def _sheets_contain_arabic(sheets: list[dict[str, Any]]) -> bool:
    for sheet in sheets:
        if _UNIVERSAL_ARABIC_RE.search(str(sheet.get("name") or "")):
            return True
        for row in (sheet.get("rows") or [])[:40]:
            if isinstance(row, list) and any(_UNIVERSAL_ARABIC_RE.search(str(c or "")) for c in row):
                return True
    return False


def apply_universal_export_options(
    sheets: list[dict[str, Any]],
    options: dict[str, Any] | None = None,
) -> tuple[list[dict[str, Any]], list[str]]:
    """Apply document-agnostic sheet_mode and strip_headers options to generic tables."""
    opts = options or {}
    sheet_mode = str(opts.get("sheet_mode") or "auto").strip().lower()
    if sheet_mode not in {"auto", "single_sheet", "per_page"}:
        sheet_mode = "auto"
    strip_headers = bool(opts.get("strip_headers", sheet_mode == "single_sheet"))
    notes: list[str] = []

    if not sheets or not isinstance(sheets, list):
        return sheets, notes

    if sheet_mode == "single_sheet":
        if len(sheets) == 1:
            return sheets, notes
        primary_header: list[Any] | None = None
        primary_sig: tuple[str, ...] | None = None
        merged_rows: list[list[Any]] = []
        removed_headers = 0
        merged_date_cols: set[int] = set()
        merged_date_order = "auto"

        for sheet_idx, sheet in enumerate(sheets):
            rows = sheet.get("rows") or []
            if not isinstance(rows, list) or not rows:
                continue
            raw_header = sheet.get("header")
            try:
                header_idx = int(raw_header) if raw_header is not None else _find_header(rows)
            except (TypeError, ValueError):
                header_idx = _find_header(rows)
            if header_idx < 0 or header_idx >= len(rows):
                header_idx = 0

            for col in (sheet.get("date_columns") or []):
                try:
                    merged_date_cols.add(int(col))
                except (TypeError, ValueError):
                    pass
            if merged_date_order == "auto" and sheet.get("date_order") in {"dmy", "mdy"}:
                merged_date_order = sheet["date_order"]

            if primary_header is None:
                primary_header = list(rows[header_idx])
                primary_sig = _universal_row_signature(primary_header)
                merged_rows.append(primary_header)
                for r_idx, row in enumerate(rows):
                    if r_idx == header_idx or not isinstance(row, list):
                        continue
                    sig = _universal_row_signature(row)
                    if not sig:
                        continue
                    if strip_headers and primary_sig and sig == primary_sig:
                        removed_headers += 1
                        continue
                    merged_rows.append(list(row))
            else:
                for r_idx, row in enumerate(rows):
                    if not isinstance(row, list):
                        continue
                    sig = _universal_row_signature(row)
                    if not sig:
                        continue
                    if strip_headers and (
                        (primary_sig and sig == primary_sig)
                        or (r_idx == header_idx and primary_sig and sig == primary_sig)
                    ):
                        removed_headers += 1
                        continue
                    merged_rows.append(list(row))

        if merged_rows:
            is_ar = _sheets_contain_arabic(sheets)
            merged_name = "البيانات المدمجة" if is_ar else "Merged Data"
            merged_sheet: dict[str, Any] = {
                "name": merged_name,
                "rows": merged_rows,
                "header": 0,
                "flags": {},
                "date_columns": sorted(merged_date_cols),
                "date_order": merged_date_order,
            }
            if removed_headers:
                notes.append(f"تم دمج {len(sheets)} أوراق في ورقة واحدة وإزالة {removed_headers} صف ترويسة مكرر.")
            else:
                notes.append(f"تم دمج {len(sheets)} أوراق في ورقة واحدة.")
            return [merged_sheet], notes

    if sheet_mode == "per_page":
        renamed: list[dict[str, Any]] = []
        is_ar = _sheets_contain_arabic(sheets)
        for idx, sheet in enumerate(sheets, 1):
            copy_sheet = dict(sheet)
            if not str(copy_sheet.get("name") or "").strip():
                copy_sheet["name"] = f"صفحة {idx}" if is_ar else f"Page {idx}"
            renamed.append(copy_sheet)
        return renamed, notes

    return sheets, notes


def prepare_sheets(payload: dict[str, Any]) -> dict[str, Any]:
    """Validate existing browser-built rows and report values that must remain text."""
    sheets = payload.get("sheets") or []
    options = payload.get("options") or {}
    if not isinstance(sheets, list) or not sheets or len(sheets) > 20:
        raise ValueError("لا توجد أوراق صالحة أو تجاوز العدد الحد المسموح (20 ورقة).")

    total_rows = 0
    total_cells = 0
    review_count = 0
    review_notes: list[str] = []
    clean_sheets: list[dict[str, Any]] = []
    convert_numbers = options.get("num") is not False
    number_format = options.get("number_format", "auto")
    date_order = options.get("date_order", "auto")

    for sheet_index, raw_sheet in enumerate(sheets, 1):
        if not isinstance(raw_sheet, dict):
            raise ValueError("بنية إحدى أوراق المعاينة غير صالحة.")
        name = str(raw_sheet.get("name") or f"ورقة {sheet_index}")[:120]
        rows = raw_sheet.get("rows") or []
        if not isinstance(rows, list):
            raise ValueError(f"صفوف الورقة «{name}» غير صالحة.")
        total_rows += len(rows)
        if total_rows > 250_000:
            raise ValueError("عدد الصفوف يتجاوز الحد المسموح في المعاينة (250,000).")
        width = max((len(row) for row in rows if isinstance(row, list)), default=0)
        if width > 200:
            raise ValueError(f"عدد الأعمدة في الورقة «{name}» يتجاوز الحد المسموح (200).")

        cloned_rows: list[list[Any]] = []
        header = raw_sheet.get("header")
        try:
            header_index = int(header) if header is not None else _find_header(rows)
        except (TypeError, ValueError):
            header_index = _find_header(rows)
        if header_index < 0 or header_index >= len(rows):
            header_index = _find_header(rows)
        date_columns = _date_columns_for_sheet(rows, header_index)
        inferred_date_order = raw_sheet.get("date_order") or date_order
        if inferred_date_order not in {"dmy", "mdy"}:
            date_values = [
                row[column]
                for row_index, row in enumerate(rows)
                if isinstance(row, list) and row_index != header_index
                for column in date_columns if column < len(row) and row[column] not in (None, "")
            ]
            inferred_date_order = _infer_date_order(date_values)

        for row_index, raw_row in enumerate(rows):
            if not isinstance(raw_row, list):
                raise ValueError(f"أحد الصفوف في الورقة «{name}» ليس صفاً صالحاً.")
            cloned_row: list[Any] = []
            for col_index, raw_value in enumerate(raw_row):
                total_cells += 1
                if total_cells > 500_000:
                    raise ValueError("حجم المعاينة أكبر من الحد الآمن للمعالجة المحلية.")
                if raw_value is None:
                    cloned_row.append("")
                    continue
                text = str(raw_value)
                if len(text) > 8_000:
                    raise ValueError(f"إحدى الخلايا في الورقة «{name}» أطول من الحد المسموح.")
                cloned_row.append(text)
                if convert_numbers and row_index != header_index and text.strip():
                    cell_date_order = (
                        inferred_date_order
                        if col_index in date_columns and inferred_date_order
                        else "auto"
                    )
                    kind, _value, _format, review = parse_date_or_number(
                        text,
                        number_format,
                        cell_date_order,
                        allow_dates=col_index in date_columns,
                    )
                    if kind == "text" and review:
                        review_count += 1
                        if len(review_notes) < 100:
                            cell_name = f"{get_column_letter(col_index + 1)}{row_index + 1}"
                            review_notes.append(
                                f"الورقة «{name}» — الخلية {cell_name}: {review}"
                            )
            cloned_rows.append(cloned_row)

        clean_sheets.append({
            "name": name,
            "rows": cloned_rows,
            "header": header_index,
            "flags": raw_sheet.get("flags") or {},
            "date_columns": date_columns,
            "date_order": inferred_date_order or "auto",
        })

    notes = [str(note)[:1000] for note in (payload.get("notes") or []) if str(note).strip()]
    if review_count:
        notes.append(
            f"وجد Python محلياً {review_count} قيمة رقمية أو تاريخية ملتبسة؛ أبقاها نصاً "
            "حتى لا يخمّن تنسيقها. راجع الأمثلة التالية:"
        )
        notes.extend(review_notes)
        if review_count > len(review_notes):
            notes.append(f"توجد {review_count - len(review_notes)} قيمة إضافية لم تُعرض هنا.")
    clean_sheets, universal_notes = apply_universal_export_options(clean_sheets, options)
    notes.extend(universal_notes)
    return {
        "sheets": clean_sheets,
        "notes": notes,
        "review_count": review_count,
        "rtl": bool(payload.get("rtl")) or _sheets_contain_arabic(clean_sheets),
    }


def write_xlsx(payload: dict[str, Any], output_path: str = "/tmp/pdf-to-excel.xlsx") -> dict[str, Any]:
    """Write XLSX to a temporary in-memory worker file; PDF content is not persisted."""
    sheets = payload.get("sheets") or []
    if len(sheets) > 20:
        raise ValueError("عدد أوراق Excel يتجاوز الحد المسموح.")
    export_opts = {
        "sheet_mode": payload.get("sheet_mode") or (payload.get("options") or {}).get("sheet_mode") or "auto",
        "strip_headers": payload.get("strip_headers") if "strip_headers" in payload else (payload.get("options") or {}).get("strip_headers", True),
    }
    sheets, _universal_notes = apply_universal_export_options(sheets, export_opts)
    rtl = bool(payload.get("rtl")) or _sheets_contain_arabic(sheets)
    convert_numbers = payload.get("num") is not False
    number_format = payload.get("number_format", "auto")
    date_order = payload.get("date_order", "auto")
    creator = str(payload.get("creator") or "مركز الأدوات الذكية")[:120]
    title = str(payload.get("title") or payload.get("file_name") or "تحويل PDF")[:240]

    workbook = Workbook()
    workbook.creator = creator
    workbook.lastModifiedBy = creator
    workbook.title = title
    header_fill = PatternFill("solid", fgColor="FF1E3A5F")
    warning_fill = PatternFill("solid", fgColor="FFFFE2E1")
    zebra_fill = PatternFill("solid", fgColor="FFF8FAFC")
    white_fill = PatternFill("solid", fgColor="FFFFFFFF")
    thin = Side(style="thin", color="FFCBD5E0")
    header_border = Border(top=thin, bottom=thin, left=thin, right=thin)
    grid_border = Border(left=thin, right=thin, top=thin, bottom=thin)
    used_names: set[str] = set()

    for sheet_index, sheet in enumerate(sheets):
        base_name = re.sub(r"[\\/?*:\[\]]", " ", str(sheet.get("name") or f"ورقة {sheet_index + 1}"))[:31].strip() or f"ورقة {sheet_index + 1}"
        name, suffix = base_name, 2
        while name in used_names:
            tag = f" {suffix}"
            name = base_name[:31 - len(tag)] + tag
            suffix += 1
        used_names.add(name)
        ws = workbook.active if sheet_index == 0 else workbook.create_sheet()
        ws.title = name
        ws.sheet_view.rightToLeft = rtl
        ws.sheet_view.showGridLines = False
        ws.page_setup.orientation = "landscape"
        ws.page_setup.paperSize = ws.PAPERSIZE_A4
        ws.sheet_properties.pageSetUpPr.fitToPage = True
        ws.page_setup.fitToWidth = 1
        ws.page_setup.fitToHeight = 0
        rows = sheet.get("rows") or []
        flags = sheet.get("flags") or {}
        header = int(sheet.get("header", -1))
        date_columns = {int(value) for value in (sheet.get("date_columns") or [])}
        identifier_columns = _identifier_columns(rows, header)
        sheet_date_order = sheet.get("date_order") or date_order
        if 0 <= header < 6:
            ws.freeze_panes = f"A{header + 2}"
            ws.print_title_rows = f"{header + 1}:{header + 1}"
        max_columns = max((len(row) for row in rows), default=0)
        if max_columns > 200 or len(rows) > 250000:
            raise ValueError("حجم جدول Excel يتجاوز الحدود المسموحة.")
        widths = [8] * (max_columns + (1 if flags else 0))
        for row_index, row in enumerate(rows):
            flag_value = (
                flags.get(str(row_index), flags.get(row_index))
                if isinstance(flags, dict) else None
            )
            row_lines = 1
            for col_index in range(max_columns):
                raw = row[col_index] if col_index < len(row) else None
                cell = ws.cell(row=row_index + 1, column=col_index + 1)
                cell.border = grid_border
                if row_index == header:
                    cell.font = Font(name="Arial", size=11, bold=True, color="FFFFFFFF")
                    cell.fill = header_fill
                    cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
                else:
                    cell.font = Font(name="Arial", size=11)
                    cell.fill = warning_fill if flag_value else (zebra_fill if row_index % 2 else white_fill)
                    cell.alignment = Alignment(
                        horizontal=("right" if rtl else "left"),
                        vertical="center",
                        wrap_text=True,
                    )
                if raw is None or raw == "":
                    continue
                text = str(raw)[:8000]
                row_lines = max(row_lines, text.count("\n") + 1, (len(text) + 59) // 60)
                if convert_numbers and row_index != header and col_index not in identifier_columns:
                    cell_date_order = sheet_date_order if col_index in date_columns else "auto"
                    kind, value, number_fmt, _review_note = parse_date_or_number(
                        text,
                        number_format,
                        cell_date_order,
                        allow_dates=col_index in date_columns,
                    )
                else:
                    kind, value, number_fmt = "text", text, None
                cell.value = value
                if kind == "text":
                    cell.data_type = "s"
                if number_fmt:
                    cell.number_format = number_fmt
                if kind != "text":
                    cell.alignment = Alignment(horizontal="right", vertical="center", wrap_text=True)
                widths[col_index] = min(60, max(widths[col_index], len(text) + 2))
            if flag_value:
                flag_cell = ws.cell(row=row_index + 1, column=max_columns + 1)
                flag_cell.value = str(flag_value)[:8000]
                flag_cell.data_type = "s"
                flag_cell.font = Font(name="Arial", size=10, color="FFB91C1C")
                flag_cell.fill = warning_fill
                flag_cell.border = grid_border
                flag_cell.alignment = Alignment(horizontal="right" if rtl else "left", vertical="center", wrap_text=True)
                widths[max_columns] = 70
                row_lines = max(row_lines, (len(str(flag_value)) + 59) // 60)
            ws.row_dimensions[row_index + 1].height = min(72, max(21, row_lines * 16 + 5))
        if flags and 0 <= header < len(rows):
            flag_header = ws.cell(row=header + 1, column=max_columns + 1)
            flag_header.value = "ملاحظة التحقق"
            flag_header.data_type = "s"
            flag_header.font = Font(name="Arial", size=11, bold=True, color="FFFFFFFF")
            flag_header.fill = header_fill
            flag_header.border = header_border
            flag_header.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        for index, width in enumerate(widths, 1):
            ws.column_dimensions[get_column_letter(index)].width = min(70, max(8, width))
        filter_columns = max_columns + (1 if flags else 0)
        if 0 <= header < len(rows) and len(rows) > header + 1 and filter_columns:
            ws.auto_filter.ref = f"A{header + 1}:{get_column_letter(filter_columns)}{len(rows)}"
            ws.freeze_panes = f"A{header + 2}"

    notes = [str(note)[:1000] for note in (payload.get("notes") or []) if str(note).strip()]
    if notes:
        note_name = "ملاحظات التحقق"
        suffix = 2
        while note_name in used_names:
            note_name = f"ملاحظات التحقق {suffix}"
            suffix += 1
        note_ws = workbook.create_sheet(note_name)
        note_ws.sheet_view.rightToLeft = rtl
        note_ws.sheet_view.showGridLines = False
        note_ws.freeze_panes = "A2"
        note_ws.append(["ملاحظات التحقق"])
        note_ws["A1"].font = Font(name="Arial", size=11, bold=True, color="FFFFFFFF")
        note_ws["A1"].fill = header_fill
        note_ws["A1"].border = header_border
        note_ws["A1"].alignment = Alignment(horizontal="center", vertical="center")
        for note_index, note in enumerate(notes[:5000], 2):
            note_ws.append([note])
            cell = note_ws.cell(row=note_index, column=1)
            cell.font = Font(name="Arial", size=10)
            cell.fill = zebra_fill if note_index % 2 == 0 else white_fill
            cell.border = grid_border
            cell.alignment = Alignment(horizontal="right" if rtl else "left", vertical="top", wrap_text=True)
            note_ws.row_dimensions[note_index].height = min(60, max(21, ((len(note) + 89) // 90) * 16 + 5))
        note_ws.column_dimensions["A"].width = 100
        if notes:
            note_ws.auto_filter.ref = f"A1:A{min(len(notes) + 1, 5001)}"
    if not sheets:
        raise ValueError("لا توجد بيانات لإنشاء ملف Excel.")
    workbook.save(output_path)
    return {"size": os.path.getsize(output_path), "sheets": len(workbook.worksheets)}



# Currency context is resolved locally from text above each page's table.
_CURRENCY_PATTERNS = {
    "SAR": re.compile(r"(?<![A-Z0-9])(?:SAR|S\.?\s*R\.?|SR)(?![A-Z0-9])|ريال\s+سعودي|Saudi\s+Riyal|(?<![\u0621-\u064a])ر\.?\s*س(?![\u0621-\u064a])\.?", re.I),
    "YER": re.compile(r"(?<![A-Z0-9])(?:YER|Y\.?\s*R\.?)(?![A-Z0-9])|ريال\s+يمني|Yemeni\s+Rial|(?<![\u0621-\u064a])ر\.?\s*ي(?![\u0621-\u064a])\.?", re.I),
    "USD": re.compile(r"(?<![A-Z0-9])USD(?![A-Z0-9])|US\s*\$|دولار\s*(?:أمريكي|امريكي)|US\s+Dollars?", re.I),
    "AED": re.compile(r"(?<![A-Z0-9])AED(?![A-Z0-9])|درهم\s+(?:إماراتي|اماراتي)|UAE\s+Dirham", re.I),
    "EUR": re.compile(r"(?<![A-Z0-9])EUR(?![A-Z0-9])|€|يورو", re.I),
    "GBP": re.compile(r"(?<![A-Z0-9])GBP(?![A-Z0-9])|£|جنيه\s+إسترليني|جنيه\s+استرليني", re.I),
    "EGP": re.compile(r"(?<![A-Z0-9])EGP(?![A-Z0-9])|جنيه\s+مصري", re.I),
    "KWD": re.compile(r"(?<![A-Z0-9])KWD(?![A-Z0-9])|دينار\s+كويتي", re.I),
}
_CURRENCY_HEADER_RE = re.compile(r"currency|العملة|العمله|نوع\s+العملة|رمز\s+العملة", re.I)
_TABLE_HEADER_TERMS = (
    "date", "description", "details", "particulars", "debit", "credit",
    "balance", "amount", "transaction", "reference", "التاريخ", "البيان",
    "التفاصيل", "مدين", "دائن", "الرصيد", "المبلغ", "الحركة", r"رقم\s+المستند",
)


def _currency_candidates_from_text(value: Any) -> list[str]:
    text = normalize_text(value)
    forms = _sheet_header_text_forms(text)
    return sorted({
        code
        for code, pattern in _CURRENCY_PATTERNS.items()
        if any(pattern.search(form) for form in forms)
    })


def _page_heading_text(page: dict[str, Any]) -> str:
    direct = str(page.get("heading_text") or "").strip()
    if direct:
        return direct

    items = page.get("items") or []
    usable = []
    for item in items:
        if not isinstance(item, dict) or not str(item.get("s") or "").strip():
            continue
        try:
            usable.append({
                "s": str(item.get("s") or ""),
                "x": float(item.get("x", 0) or 0),
                "y": float(item.get("y", 0) or 0),
                "w": max(0.0, float(item.get("w", 0) or 0)),
                "h": max(1.0, float(item.get("h", 9) or 9)),
            })
        except (TypeError, ValueError):
            continue
    if not usable:
        return ""

    lines = _group_lines(usable)
    line_texts = [
        " ".join(part["s"].strip() for part in sorted(line["items"], key=lambda part: part["x"])).strip()
        for line in lines
    ]
    header_index = -1
    for index, line in enumerate(line_texts):
        normalized = normalize_text(line).lower()
        hits = sum(1 for term in _TABLE_HEADER_TERMS if re.search(term, normalized, re.I))
        if hits >= 2:
            header_index = index
            break
    if header_index >= 0:
        return "\n".join(line_texts[:header_index])
    # When the header is not legible, limit the evidence to the upper part
    # of the page rather than searching transaction descriptions for currencies.
    height = float(page.get("height") or page.get("h") or 0)
    if height > 0:
        top_lines = [
            line_text for line_text, line in zip(line_texts, lines)
            if float(line.get("y") or 0) <= height * 0.38
        ]
        return "\n".join(top_lines[:10])
    return "\n".join(line_texts[:6])


def _currency_column_index(rows: list[list[Any]]) -> tuple[int, int]:
    header_index = _find_header(rows)
    if header_index < 0 or header_index >= len(rows):
        return -1, header_index
    for col_index, value in enumerate(rows[header_index]):
        if _CURRENCY_HEADER_RE.search(normalize_text(value)):
            return col_index, header_index
    return -1, header_index


def _currency_codes_from_column(
    rows: list[list[Any]],
    currency_column: int,
    header_index: int,
) -> list[str]:
    """Collect explicit currency codes from data cells in a currency column."""
    codes: set[str] = set()
    for row_index, row in enumerate(rows):
        if row_index == header_index or not isinstance(row, (list, tuple)):
            continue
        if currency_column >= len(row):
            continue
        codes.update(_currency_candidates_from_text(row[currency_column]))
    return sorted(codes)



def _is_currency_banner_row(row: list[Any]) -> bool:
    text = " ".join(str(value or "").strip() for value in row if value not in (None, ""))
    forms = _sheet_header_text_forms(text)
    has_label = any(_CURRENCY_HEADER_RE.search(form) for form in forms)
    return has_label and bool(_currency_candidates_from_text(text))


def _table_currency_label_evidence(rows: list[list[Any]]) -> str:
    """Find an explicit currency label in the first table rows, not transaction text."""
    if not isinstance(rows, list):
        return ""
    header_index = _find_header(rows)
    for row_index, row in enumerate(rows[:8]):
        if not isinstance(row, (list, tuple)):
            continue
        row_text = " ".join(str(value or "").strip() for value in row if value not in (None, ""))
        if not row_text:
            continue
        # A currency column stores a value per transaction. Its first value
        # must not be mistaken for a table-wide currency banner.
        if row_index == header_index and any(
            _CURRENCY_HEADER_RE.fullmatch(normalize_text(value))
            for value in row if value not in (None, "")
        ):
            continue
        forms = _sheet_header_text_forms(row_text)
        if not any(_CURRENCY_HEADER_RE.search(form) for form in forms):
            continue
        evidence = [row_text]
        if not _currency_candidates_from_text(row_text) and row_index + 1 < min(len(rows), 8):
            next_row = rows[row_index + 1]
            if isinstance(next_row, (list, tuple)):
                next_text = " ".join(
                    str(value or "").strip()
                    for value in next_row
                    if value not in (None, "")
                )
                if _currency_candidates_from_text(next_text):
                    evidence.append(next_text)
        return "\n".join(evidence)
    return ""


def assign_page_currencies(payload: dict[str, Any]) -> dict[str, Any]:
    """Assign currencies per extracted table, falling back to page context only when safe.

    Some ERP PDFs print several currencies in a report preamble or on adjacent pages.
    Resolve each table from its closest currency label before using page-level
    fallback. Preserve row-source alignment and excluded summary records.
    """
    raw_pages = payload.get("pages") or []
    include_currency = payload.get("include_currency") is not False
    if not isinstance(raw_pages, list) or len(raw_pages) > 300:
        raise ValueError("عدد صفحات العملة يتجاوز الحد المسموح (300 صفحة).")

    previous_currency: str | None = None
    pages: list[dict[str, Any]] = []
    notes: list[str] = []
    all_detected: list[str] = []

    def resolve_currency(
        heading: str,
        ai_currency: str,
        current_currency: str | None,
        page_number: int,
        table_number: int | None,
    ) -> tuple[str, str, list[str], str]:
        candidates = _currency_header_candidates(heading)
        ai_code = str(ai_currency or "").strip().upper()
        location = f"الصفحة {page_number}" + (f"، الجدول {table_number}" if table_number else "")
        is_labelled = any(_CURRENCY_HEADER_RE.search(form) for form in _sheet_header_text_forms(heading))
        if is_labelled and not candidates:
            notes.append(
                f"{location}: وُجد عنوان للعملة داخل الكشف لكن رمز العملة غير واضح؛ لم يتم استخدام العملة السابقة."
            )
            return "غير محددة", "unknown", [], heading[:500]
        if len(candidates) == 1 and ai_code in _CURRENCY_PATTERNS and ai_code != candidates[0]:
            notes.append(
                f"{location}: تعارضت قراءة العملة المحلية ({candidates[0]}) مع مراجعة Gemini ({ai_code})؛ لم تُعتمد أي منهما تلقائياً."
            )
            return "غير محددة", "conflict", candidates, heading[:500]
        if len(candidates) > 1:
            notes.append(
                f"{location}: وُجد أكثر من رمز عملة في سطر عنوان العملة ({'، '.join(candidates)}). لم يتم التخمين."
            )
            return "غير محددة", "ambiguous", candidates, heading[:500]
        if len(candidates) == 1:
            return candidates[0], "explicit", candidates, heading[:500]
        if ai_code in _CURRENCY_PATTERNS:
            notes.append(
                f"{location}: العملة {ai_code} واردة من مراجعة Gemini دون عنوان محلي صريح؛ تُحفظ للمراجعة البصرية."
            )
            return ai_code, "ai_visual_review", [], heading[:500]
        if current_currency:
            return current_currency, "inherited", [], heading[:500]
        notes.append(f"{location}: لم يُعثر على عنوان عملة واضح؛ حُفظت العملة «غير محددة» دون تخمين.")
        return "غير محددة", "unknown", [], heading[:500]

    for page_index, raw_page in enumerate(raw_pages, 1):
        page = dict(raw_page or {})
        page_heading = str(page.get("heading_text") or "")
        ai_currency = str(page.get("ai_currency") or "").strip().upper()
        table_data = [dict(table or {}) for table in (page.get("table_data") or [])]

        if table_data:
            flattened_rows: list[list[str]] = []
            flattened_sources: list[list[dict[str, Any]]] = []
            page_table_currencies: list[str] = []
            page_statuses: list[str] = []
            page_excluded: list[dict[str, Any]] = []

            for table_index, table in enumerate(table_data, 1):
                table_heading = str(table.get("heading_text") or "")
                table_rows_raw = table.get("rows") or []
                table_candidates = _currency_header_candidates(table_heading)
                table_heading_labelled = any(
                    _CURRENCY_HEADER_RE.search(form)
                    for form in _sheet_header_text_forms(table_heading)
                )
                row_currency_evidence = _table_currency_label_evidence(table_rows_raw)
                currency_column, _currency_header = _currency_column_index(table_rows_raw)
                has_currency_column = currency_column >= 0
                if has_currency_column:
                    # Transaction-level currency values outrank any page title
                    # or inherited currency context.
                    previous_currency = None
                if has_currency_column and not row_currency_evidence:
                    candidates = _currency_codes_from_column(
                        table_rows_raw, currency_column, _currency_header
                    )
                    if len(candidates) > 1:
                        currency = "متعددة"
                        status = "row_scoped"
                        currency_evidence = "عمود العملة: " + "، ".join(candidates)
                    elif len(candidates) == 1:
                        currency = candidates[0]
                        status = "row_scoped"
                        currency_evidence = "عمود العملة: " + candidates[0]
                    else:
                        currency = "غير محددة"
                        status = "unknown"
                        currency_evidence = "عمود العملة موجود لكن لم تُقرأ رموز واضحة."
                else:
                    evidence = (
                        row_currency_evidence if row_currency_evidence
                        else "" if has_currency_column
                        else table_heading if table_candidates or table_heading_labelled
                        else page_heading
                    )
                    currency, status, candidates, currency_evidence = resolve_currency(
                        evidence,
                        ai_currency if evidence == page_heading and not has_currency_column else "",
                        None if has_currency_column else previous_currency,
                        page_index,
                        table_index,
                    )
                if status in {"explicit", "ai_visual_review"}:
                    previous_currency = currency
                elif status in {"ambiguous", "conflict"}:
                    previous_currency = None

                table_rows = _assign_currency_to_rows(
                    table.get("rows") or [], currency, include_currency
                )
                table["rows"] = table_rows
                table["currency"] = currency
                table["currency_status"] = status
                table["currency_candidates"] = candidates
                table["currency_evidence"] = currency_evidence
                table_data[table_index - 1] = table

                page_table_currencies.append(currency)
                page_statuses.append(status)
                raw_sources = table.get("row_sources") or []
                sources = [list(group or []) for group in raw_sources]
                if len(sources) < len(table_rows):
                    sources.extend([[] for _ in range(len(table_rows) - len(sources))])
                else:
                    sources = sources[:len(table_rows)]
                if table_index > 1 and flattened_rows:
                    flattened_rows.append([])
                    flattened_sources.append([])
                flattened_rows.extend(table_rows)
                flattened_sources.extend(sources)

                for raw_excluded in table.get("excluded_rows") or []:
                    excluded = dict(raw_excluded or {})
                    excluded["currency"] = currency
                    excluded["page"] = page_index
                    page_excluded.append(excluded)

            page["table_data"] = table_data
            page["rows"] = flattened_rows
            page["row_sources"] = flattened_sources
            page["excluded_rows"] = page_excluded
            unique_currencies = sorted(set(page_table_currencies))
            page["currency"] = (
                unique_currencies[0] if len(unique_currencies) == 1
                else "متعددة" if unique_currencies else "غير محددة"
            )
            page["currency_status"] = (
                page_statuses[0] if len(set(page_statuses)) == 1 else "table_scoped"
            )
            page["currency_candidates"] = sorted({
                code for table in table_data
                for code in (table.get("currency_candidates") or [])
            })
            page["currency_evidence"] = " | ".join(
                str(table.get("currency_evidence") or "")
                for table in table_data if table.get("currency_evidence")
            )[:500]
            detected_table_codes = set(unique_currencies)
            for table in table_data:
                detected_table_codes.update(table.get("currency_candidates") or [])
            for code in sorted(detected_table_codes):
                if code in _CURRENCY_PATTERNS and code not in all_detected:
                    all_detected.append(code)
            pages.append(page)
            continue

        # Legacy path for PDF.js/OCR pages without table-level metadata.
        raw_rows = page.get("rows") or []
        rows = [
            ["" if value is None else str(value) for value in row]
            for row in raw_rows if isinstance(row, (list, tuple))
        ]
        preamble = ""
        if rows:
            header_index = _find_header(rows)
            if header_index > 0:
                preamble = "\n".join(
                    " ".join(str(value) for value in row if value not in (None, ""))
                    for row in rows[:header_index]
                )
        evidence = "\n".join(part for part in (page_heading, preamble) if part)
        currency, status, candidates, currency_evidence = resolve_currency(
            evidence, ai_currency, previous_currency, page_index, None
        )
        if status in {"explicit", "ai_visual_review"}:
            previous_currency = currency
        elif status in {"ambiguous", "conflict"}:
            previous_currency = None
        page["rows"] = _assign_currency_to_rows(rows, currency, include_currency)
        page["currency"] = currency
        page["currency_status"] = status
        page["currency_candidates"] = candidates
        page["currency_evidence"] = currency_evidence
        if currency in _CURRENCY_PATTERNS and currency not in all_detected:
            all_detected.append(currency)
        pages.append(page)

    return {
        "pages": pages,
        "notes": notes,
        "currencies": all_detected,
        "include_currency": include_currency,
    }

