"""PDF extraction, conservative value parsing, and XLSX writing."""
from __future__ import annotations

import io
import math
import re
import statistics
from datetime import date
from decimal import Decimal, InvalidOperation
from typing import Any

import pdfplumber
import pytesseract
from openpyxl import Workbook
from openpyxl.comments import Comment
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

MAX_PDF_BYTES = 30 * 1024 * 1024
MAX_PDF_PAGES = 300
MAX_EXPORT_SHEETS = 20
MAX_EXPORT_ROWS = 250_000
MAX_EXPORT_COLUMNS = 200
MAX_CELL_LENGTH = 8_000
MAX_REVIEW_ROWS = 5_000
MAX_RASTER_PIXELS = 18_000_000

BIDI_RE = re.compile(r"[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff\u200b]")
ARABIC_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789")
CURRENCY_RE = re.compile(
    r"(?:USD|SAR|YER|AED|EUR|GBP|US\s*\$|S\.R\.|ر\.س\.?|ر\.ي\.?|"
    r"ريال(?:\s+سعودي|\s+يمني)?|دولار(?:\s+أمريكي)?|درهم|جنيه|€|£|\$)",
    re.IGNORECASE,
)
MONTHS = {
    "يناير": 1, "كانون الثاني": 1, "فبراير": 2, "شباط": 2,
    "مارس": 3, "آذار": 3, "أبريل": 4, "ابريل": 4, "نيسان": 4,
    "مايو": 5, "أيار": 5, "يونيو": 6, "حزيران": 6,
    "يوليو": 7, "تموز": 7, "أغسطس": 8, "اغسطس": 8, "آب": 8,
    "سبتمبر": 9, "أيلول": 9, "أكتوبر": 10, "اكتوبر": 10, "تشرين الأول": 10,
    "نوفمبر": 11, "تشرين الثاني": 11, "ديسمبر": 12, "كانون الأول": 12,
    "January": 1, "February": 2, "March": 3, "April": 4, "May": 5, "June": 6,
    "July": 7, "August": 8, "September": 9, "October": 10, "November": 11,
    "December": 12,
}
IDENTIFIER_HINTS = (
    "رقم الحساب", "الحساب رقم", "رقم الفاتورة", "رقم السند", "رقم المرجع",
    "رقم العملية", "رقم الصنف", "رقم الموظف", "رقم العميل", "رقم المستند",
    "كود", "معرف", "معرّف", "account no", "account number", "invoice no",
    "invoice number", "reference", "ref no", "document no", "voucher no",
    "customer id", "employee id", "item code", "serial no", " id",
)


def normalize_text(value: Any) -> str:
    text = str(value if value is not None else "")
    text = BIDI_RE.sub("", text).translate(ARABIC_DIGITS)
    return text.replace("\u00a0", " ").replace("\u202f", " ").strip()


def _valid_grouping(value: str, separator: str) -> bool:
    parts = value.split(separator)
    return (
        len(parts) >= 2
        and re.fullmatch(r"\d{1,3}", parts[0]) is not None
        and all(re.fullmatch(r"\d{3}", part) for part in parts[1:])
    )


def _review(reason: str) -> dict[str, Any]:
    return {"kind": "text", "value": None, "format": None, "review": reason}


def _date_value(raw: str, order: str) -> dict[str, Any] | None:
    text = normalize_text(raw)
    iso = re.fullmatch(r"(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})", text)
    if iso:
        year, month, day = map(int, iso.groups())
        try:
            return {"kind": "date", "value": date(year, month, day), "format": "yyyy/mm/dd"}
        except ValueError:
            return _review("تاريخ محتمل لكنه غير صالح تقويمياً؛ حُفظ كنص للمراجعة.")

    numeric = re.fullmatch(r"(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})", text)
    if numeric:
        first, second, year = numeric.groups()
        if len(year) == 2:
            return _review("السنة مكوّنة من رقمين؛ حُفظ التاريخ كنص لتجنب تخمين القرن.")
        a, b, y = int(first), int(second), int(year)
        chosen = order
        if chosen == "auto":
            if a > 12 >= b:
                chosen = "dmy"
            elif b > 12 >= a:
                chosen = "mdy"
            elif a == b and a <= 12:
                chosen = "dmy"
            elif a <= 12 and b <= 12:
                return _review("ترتيب اليوم والشهر ملتبس؛ اختر ترتيب التاريخ المعروف في المستند.")
            else:
                return _review("التاريخ غير صالح؛ حُفظ كنص للمراجعة.")
        day, month = (b, a) if chosen == "mdy" else (a, b)
        try:
            return {"kind": "date", "value": date(y, month, day), "format": "yyyy/mm/dd"}
        except ValueError:
            return _review("تاريخ محتمل لكنه غير صالح تقويمياً؛ حُفظ كنص للمراجعة.")

    named = re.fullmatch(r"(\d{1,2})\s+([A-Za-z\u0600-\u06ff]+)\s+(\d{2,4})", text)
    if named:
        day_text, month_text, year_text = named.groups()
        if len(year_text) == 2:
            return _review("السنة مكوّنة من رقمين؛ حُفظ التاريخ كنص لتجنب تخمين القرن.")
        month = MONTHS.get(month_text) or MONTHS.get(month_text.capitalize())
        if month:
            try:
                return {
                    "kind": "date",
                    "value": date(int(year_text), month, int(day_text)),
                    "format": "yyyy/mm/dd",
                }
            except ValueError:
                return _review("تاريخ محتمل لكنه غير صالح تقويمياً؛ حُفظ كنص للمراجعة.")
    return None


def _number_value(raw: str, number_format: str) -> dict[str, Any] | None:
    text = normalize_text(raw).replace("،", ",").replace("٫", ".").replace("٬", ",")
    if not text:
        return None

    negative = False
    if text.startswith("(") and text.endswith(")"):
        negative = True
        text = text[1:-1].strip()
    sign = re.match(r"^([-+])\s*", text)
    if sign:
        negative = negative or sign.group(1) == "-"
        text = text[sign.end():].strip()

    text = CURRENCY_RE.sub("", text, count=1).strip()
    percent = text.endswith(("%", "٪"))
    if percent:
        text = text[:-1].strip()
    if text.startswith("-"):
        negative = True
        text = text[1:].strip()
    if text.endswith("-"):
        negative = True
        text = text[:-1].strip()
    text = text.removeprefix("+").strip()

    if not re.fullmatch(r"[\d.,\s']+", text) or not re.search(r"\d", text):
        return None
    if re.search(r"\s", text):
        parts = re.split(r"\s+", text.strip())
        if len(parts) > 1:
            first_ok = re.fullmatch(r"\d{1,3}", parts[0]) is not None
            middle_ok = all(re.fullmatch(r"\d{3}", item) for item in parts[1:-1])
            last_ok = re.fullmatch(r"\d{3}(?:[,.]\d+)?", parts[-1]) is not None
            if not (first_ok and middle_ok and last_ok):
                return _review("المسافات داخل الرقم لا تطابق نمط تجميع الآلاف المعروف.")
            text = "".join(parts)
    text = text.replace("'", "")

    comma_count, dot_count = text.count(","), text.count(".")
    decimal_separator: str | None = None
    group_separator: str | None = None
    if number_format == "dot":
        decimal_separator, group_separator = ".", ","
    elif number_format == "comma":
        decimal_separator, group_separator = ",", "."
    elif comma_count and dot_count:
        decimal_separator = "." if text.rfind(".") > text.rfind(",") else ","
        group_separator = "," if decimal_separator == "." else "."
    else:
        separator = "," if comma_count else "." if dot_count else None
        count = comma_count or dot_count
        if separator and count > 1:
            if _valid_grouping(text, separator):
                group_separator = separator
            else:
                last_part = text.split(separator)[-1]
                if re.fullmatch(r"\d{1,2}", last_part):
                    decimal_separator = separator
                else:
                    return _review("نمط الفواصل داخل الرقم غير واضح؛ حُفظت القيمة كنص.")
        elif separator:
            head, tail = text.split(separator)
            if not tail:
                return _review("يوجد فاصل لا يتبعه جزء رقمي؛ حُفظت القيمة كنص.")
            if re.fullmatch(r"\d{3}", tail) and re.fullmatch(r"\d{1,3}", head):
                return _review("قد يكون الفاصل فاصلة آلاف أو فاصلة عشرية؛ اختر تنسيق الأرقام.")
            if re.fullmatch(r"\d{1,2}", tail) or re.fullmatch(r"\d{4,}", tail):
                decimal_separator = separator
            else:
                return _review("لا يمكن تحديد وظيفة الفاصل بأمان؛ حُفظت القيمة كنص.")

    if decimal_separator and text.count(decimal_separator) > 1:
        return _review("صيغة الجزء العشري غير واضحة؛ حُفظت القيمة كنص.")
    has_decimal = bool(decimal_separator and decimal_separator in text)
    integer_part = text.rsplit(decimal_separator, 1)[0] if has_decimal else text
    fraction_part = text.rsplit(decimal_separator, 1)[1] if has_decimal else ""
    if group_separator and group_separator in integer_part:
        if not _valid_grouping(integer_part, group_separator):
            return _review("تجميع الآلاف غير منتظم؛ حُفظت القيمة كنص.")
        integer_part = integer_part.replace(group_separator, "")

    if (
        not re.fullmatch(r"\d+", integer_part)
        or (fraction_part and not re.fullmatch(r"\d+", fraction_part))
        or any(mark in integer_part + fraction_part for mark in ".,")
    ):
        return _review("صيغة الرقم لا تطابق التنسيق المختار؛ حُفظت القيمة كنص.")
    if len(integer_part) > 1 and integer_part.startswith("0"):
        return _review("قيمة تبدأ بأصفار؛ حُفظت كنص حتى لا تفقد دلالتها كمعرّف.")
    significant = len((integer_part + fraction_part).lstrip("0"))
    if not decimal_separator and not group_separator and len(integer_part) >= 12:
        return _review("عدد صحيح طويل قد يكون رقم حساب أو معرّفاً؛ حُفظ كنص.")
    if significant > 15:
        return _review("القيمة تتجاوز دقة Excel الرقمية؛ حُفظت كنص لمنع التقريب.")

    try:
        number = Decimal(integer_part + ("." + fraction_part if fraction_part else ""))
    except InvalidOperation:
        return _review("تعذّر تفسير القيمة رقمياً؛ حُفظت كما ظهرت.")
    if negative:
        number = -number
    if percent:
        number /= Decimal(100)
    if not number.is_finite():
        return _review("قيمة رقمية خارج النطاق؛ حُفظت كنص.")
    numeric_value: int | float = (
        int(number) if number == number.to_integral_value() else float(number)
    )
    fraction_digits = len(fraction_part)
    if percent:
        cell_format = "0" + ("." + "0" * fraction_digits if fraction_digits else "") + "%"
    else:
        cell_format = (
            ("#,##0" if group_separator else "0")
            + ("." + "0" * fraction_digits if fraction_digits else "")
        )
    return {"kind": "number", "value": numeric_value, "format": cell_format, "review": None}


def parse_cell(value: Any, number_format: str = "auto", date_order: str = "auto") -> dict[str, Any]:
    """Parse a cell conservatively while retaining its original representation."""
    if value is None or value == "":
        return {"kind": "blank", "value": None, "format": None, "review": None}
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        if isinstance(value, float) and not math.isfinite(value):
            return _review("قيمة رقمية غير صالحة؛ حُفظت كنص.")
        return {"kind": "number", "value": value, "format": None, "review": None}
    original = str(value)
    date_result = _date_value(original, date_order)
    if date_result:
        return {**date_result, "review": date_result.get("review")}
    number_result = _number_value(original, number_format)
    if number_result:
        return number_result
    return {"kind": "text", "value": original, "format": None, "review": None}


def _clean_row(row: list[Any]) -> list[str]:
    values = [str(item).strip() if item is not None else "" for item in row]
    while values and values[-1] == "":
        values.pop()
    return values


def _words_to_rows(words: list[dict[str, Any]]) -> list[list[str]]:
    """Group positioned PDF words into visual lines and separated columns."""
    by_line: dict[int, list[dict[str, Any]]] = {}
    for word in words:
        by_line.setdefault(round(float(word.get("top", 0)) / 4), []).append(word)
    rows: list[list[str]] = []
    for line_words in by_line.values():
        line_words.sort(key=lambda word: float(word.get("x0", 0)))
        char_widths = [
            (float(word.get("x1", 0)) - float(word.get("x0", 0)))
            / max(1, len(str(word.get("text", ""))))
            for word in line_words
        ]
        median_char = statistics.median(char_widths) if char_widths else 5
        split_gap = max(16.0, median_char * 3.2)
        cells: list[str] = []
        current = ""
        previous_right: float | None = None
        for word in line_words:
            left = float(word.get("x0", 0))
            right = float(word.get("x1", left))
            if current and previous_right is not None and left - previous_right > split_gap:
                cells.append(current.strip())
                current = ""
            current += (" " if current else "") + str(word.get("text", "")).strip()
            previous_right = right
        if current.strip():
            cells.append(current.strip())
        if cells:
            rows.append(cells)
    return rows



def _extract_camelot_table_rows(
    data: bytes,
    page_number: int,
    flavor: str,
) -> tuple[list[list[str]], int, dict[str, Any]]:
    """Extract one page with Camelot and retain parser-quality diagnostics."""
    import camelot

    read_options: dict[str, Any] = {}
    if flavor in {"lattice", "hybrid"}:
        read_options.update(engine="combined", line_scale=40)
    tables = camelot.read_pdf(
        io.BytesIO(data),
        pages=str(page_number),
        flavor=flavor,
        **read_options,
    )
    used_line_engine = "combined" if flavor in {"lattice", "hybrid"} else None
    if not tables and flavor == "lattice":
        # Vector-only fallback is useful for statements whose grid is made of
        # thin PDF path strokes that are not strong enough in a raster render.
        tables = camelot.read_pdf(
            io.BytesIO(data),
            pages=str(page_number),
            flavor="lattice",
            engine="vector",
        )
        if tables:
            used_line_engine = "vector"
    candidates: list[tuple[float, int, list[list[str]], dict[str, Any]]] = []
    for table in tables:
        frame = getattr(table, "df", None)
        if frame is None:
            continue
        raw_rows = frame.fillna("").astype(str).values.tolist()
        rows = [_clean_row(list(row)) for row in raw_rows]
        rows = [row for row in rows if any(cell for cell in row)]
        width = max((len(row) for row in rows), default=0)
        if len(rows) < 2 or width < 2:
            continue
        report = getattr(table, "parsing_report", {}) or {}
        accuracy = float(report.get("accuracy", 0) or 0)
        whitespace = float(report.get("whitespace", 100) or 0)
        filled = sum(bool(cell) for row in rows for cell in row)
        multi_cell_rows = sum(sum(bool(cell) for cell in row) >= 2 for row in rows)
        score = accuracy - (whitespace * 0.18) + (filled * 0.35) + (multi_cell_rows * 1.5) + width
        candidates.append((score, len(rows), rows, {
            "accuracy": round(accuracy, 2),
            "whitespace": round(whitespace, 2),
            "page": page_number,
            "order": int(report.get("order", len(candidates) + 1) or len(candidates) + 1),
            "flavor": flavor,
            "line_engine": used_line_engine,
        }))

    if not candidates:
        return [], 0, {"flavor": flavor, "accuracy": None, "whitespace": None}

    best_candidate = max(candidates, key=lambda item: (item[0], item[1]))
    candidates.sort(key=lambda item: item[3].get("order", 0))
    output: list[list[str]] = []
    for _score, _row_count, rows, _report in candidates:
        if output:
            output.append([])
        output.extend(rows)
    best_report = best_candidate[3]
    return output, len(candidates), best_report


def _extract_table_rows(page: Any) -> list[list[str]]:
    candidates: list[list[list[str]]] = []
    settings_list = [
        None,
        {
            "vertical_strategy": "text",
            "horizontal_strategy": "text",
            "min_words_vertical": 2,
            "min_words_horizontal": 1,
            "intersection_tolerance": 5,
            "text_x_tolerance": 3,
            "text_y_tolerance": 3,
        },
    ]
    for settings in settings_list:
        try:
            tables = page.extract_tables(table_settings=settings) if settings else page.extract_tables()
        except Exception:
            tables = []
        for table in tables or []:
            rows = [_clean_row(row or []) for row in table]
            rows = [row for row in rows if any(cell for cell in row)]
            if rows:
                candidates.append(rows)
    if candidates:
        candidates.sort(
            key=lambda table: (
                sum(sum(bool(cell) for cell in row) for row in table),
                max((len(row) for row in table), default=0),
                len(table),
            ),
            reverse=True,
        )
        return candidates[0]

    try:
        text = page.extract_text(layout=True, x_tolerance=2, y_tolerance=3) or ""
    except Exception:
        text = ""
    rows: list[list[str]] = []
    for line in text.splitlines():
        line = line.strip()
        if not line:
            continue
        if "|" in line:
            cells = [part.strip() for part in line.strip("|").split("|")]
        elif "\t" in line:
            cells = [part.strip() for part in line.split("\t")]
        else:
            cells = [part.strip() for part in re.split(r"\s{2,}", line) if part.strip()]
        if cells:
            rows.append(cells)
    if rows:
        return rows
    try:
        words = page.extract_words(x_tolerance=2, y_tolerance=3, keep_blank_chars=False)
    except Exception:
        words = []
    return _words_to_rows(words)


def _ocr_page(
    pdfium_document: Any,
    page_index: int,
    language: str,
) -> tuple[list[list[str]], list[dict[str, Any]]]:
    """Render one PDF page with bounded pixels and group Tesseract word boxes."""
    page = pdfium_document[page_index]
    try:
        width, height = page.get_size()
        scale = min(2.2, math.sqrt(MAX_RASTER_PIXELS / max(1.0, width * height)))
        scale = max(0.1, scale)
        bitmap = page.render(scale=scale)
        image = bitmap.to_pil().convert("RGB")
        if image.width * image.height > MAX_RASTER_PIXELS:
            ratio = math.sqrt(MAX_RASTER_PIXELS / (image.width * image.height))
            image = image.resize(
                (max(1, int(image.width * ratio)), max(1, int(image.height * ratio)))
            )
    finally:
        page.close()

    data = pytesseract.image_to_data(
        image,
        lang=language,
        config="--oem 1 --psm 6",
        output_type=pytesseract.Output.DICT,
    )
    groups: dict[tuple[int, int, int], list[dict[str, Any]]] = {}
    low_confidence: list[dict[str, Any]] = []
    for index, raw_text in enumerate(data.get("text", [])):
        token = str(raw_text or "").strip()
        if not token:
            continue
        try:
            confidence = float(data["conf"][index])
        except (KeyError, TypeError, ValueError):
            confidence = 0
        if confidence < 15:
            continue
        item = {
            "text": token,
            "confidence": confidence,
            "left": int(data["left"][index]),
            "width": int(data["width"][index]),
        }
        key = (
            int(data.get("block_num", [0])[index]),
            int(data.get("par_num", [0])[index]),
            int(data.get("line_num", [0])[index]),
        )
        groups.setdefault(key, []).append(item)
        if confidence < 60 and re.search(r"\d", normalize_text(token)) and len(low_confidence) < 200:
            low_confidence.append({"text": token, "conf": round(confidence)})

    rows: list[list[str]] = []
    for line in groups.values():
        line.sort(key=lambda item: item["left"])
        char_widths = [item["width"] / max(1, len(item["text"])) for item in line]
        median_char = statistics.median(char_widths) if char_widths else 8
        split_gap = max(28, median_char * 3.5)
        cells: list[str] = []
        current = ""
        previous_right: int | None = None
        for item in line:
            if current and previous_right is not None and item["left"] - previous_right > split_gap:
                cells.append(current.strip())
                current = ""
            current += (" " if current else "") + item["text"]
            previous_right = item["left"] + item["width"]
        if current:
            cells.append(current.strip())
        if cells:
            rows.append(cells)
    return rows, low_confidence


def _guess_header(rows: list[list[str]]) -> int:
    for index, row in enumerate(rows[:6]):
        nonempty = [cell.strip() for cell in row if cell and cell.strip()]
        if len(nonempty) >= 2 and all(
            parse_cell(cell)["kind"] in {"text", "blank"} for cell in nonempty
        ):
            return index
    return 0 if rows else -1


def _rtl_for_rows(rows: list[list[str]]) -> bool:
    text = " ".join(cell for row in rows[:100] for cell in row)
    letters = re.findall(r"[A-Za-z\u0600-\u06ff]", text)
    if not letters:
        return True
    arabic = re.findall(r"[\u0600-\u06ff]", text)
    return len(arabic) / max(1, len(letters)) >= 0.35


CURRENCY_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("SR", re.compile(
        r"(?<![A-Z0-9])(?:SAR|SR|S\.?\s*R\.?)(?![A-Z0-9])|"
        r"ريال\s*(?:السعودي|سعودي)|Saudi\s+Riyal",
        re.IGNORECASE,
    )),
    ("USD", re.compile(
        r"(?<![A-Z0-9])USD(?![A-Z0-9])|US\s*\$|"
        r"دولار\s*(?:أمريكي|امريكي)|US\s+Dollars?",
        re.IGNORECASE,
    )),
    ("YER", re.compile(
        r"(?<![A-Z0-9])YER(?![A-Z0-9])|"
        r"ريال\s*(?:اليمني|يمني)|Yemeni\s+Rials?",
        re.IGNORECASE,
    )),
    ("AED", re.compile(
        r"(?<![A-Z0-9])AED(?![A-Z0-9])|درهم\s*(?:إماراتي|اماراتي)",
        re.IGNORECASE,
    )),
    ("EUR", re.compile(r"(?<![A-Z0-9])EUR(?![A-Z0-9])|€|يورو", re.IGNORECASE)),
    ("GBP", re.compile(r"(?<![A-Z0-9])GBP(?![A-Z0-9])|£|جنيه\s*إسترليني", re.IGNORECASE)),
)


def _currency_codes_in_text(text: str) -> list[str]:
    normalized = normalize_text(text)
    return [code for code, pattern in CURRENCY_PATTERNS if pattern.search(normalized)]


def _page_currency_context(page: Any, digital_text: str, ocr_rows: list[list[str]]) -> str:
    """Read currency labels above the page's first table, not only inside table cells."""
    words: list[dict[str, Any]] = []
    try:
        words = page.extract_words(keep_blank_chars=False, use_text_flow=False) or []
    except Exception:
        words = []

    if words:
        table_top: float | None = None
        try:
            tables = page.find_tables() or []
            tops = [
                float(table.bbox[1])
                for table in tables
                if getattr(table, "bbox", None) and len(table.bbox) >= 4
            ]
            if tops:
                table_top = min(tops)
        except Exception:
            table_top = None

        # When pdfplumber cannot find a ruled table, use the first recognisable
        # table-header line as the boundary. This prevents transaction cells
        # from being misread as page-level currency headings.
        if table_top is None:
            grouped: dict[int, list[dict[str, Any]]] = {}
            for word in words:
                key = round(float(word.get("top", 0)) / 4)
                grouped.setdefault(key, []).append(word)
            header_terms = (
                "التاريخ", "البيان", "مدين", "دائن", "الرصيد", "العملة",
                "date", "description", "debit", "credit", "balance", "currency",
                "document", "voucher", "reference", "amount",
            )
            header_tops: list[float] = []
            for items in grouped.values():
                line_text = normalize_text(" ".join(str(item.get("text", "")) for item in items)).casefold()
                score = sum(term in line_text for term in header_terms)
                if score >= 2:
                    header_tops.append(min(float(item.get("top", 0)) for item in items))
            if header_tops:
                table_top = min(header_tops)

        if table_top is not None:
            limit = table_top - 1.0
        else:
            limit = float(getattr(page, "height", 0) or 0) * 0.22

        visible = [word for word in words if float(word.get("top", 0)) <= limit]
        lines: dict[int, list[dict[str, Any]]] = {}
        for word in visible:
            key = round(float(word.get("top", 0)) / 4)
            lines.setdefault(key, []).append(word)
        context_lines = []
        for line in sorted(lines):
            items = sorted(lines[line], key=lambda item: float(item.get("x0", 0)))
            context_lines.append(" ".join(str(item.get("text", "")) for item in items))
        context = "\n".join(context_lines).strip()
        if context:
            return context

    if digital_text.strip():
        lines = digital_text.splitlines()
    else:
        lines = [" ".join(row) for row in ocr_rows]
    header_terms = (
        "التاريخ", "البيان", "مدين", "دائن", "الرصيد", "العملة",
        "date", "description", "debit", "credit", "balance", "currency",
        "document", "voucher", "reference", "amount",
    )
    for index, line in enumerate(lines):
        normalized = normalize_text(line).casefold()
        if sum(term in normalized for term in header_terms) >= 2:
            return "\n".join(lines[:index])
    return "\n".join(lines[:5])


def _currency_column_index(header: list[Any]) -> int | None:
    for index, value in enumerate(header):
        label = normalize_text(value).casefold()
        if any(term in label for term in ("العملة", "عمله", "currency", "ccy", "curr.")):
            return index
    return None


def _currency_from_existing_column(rows: list[list[str]]) -> tuple[str | None, list[str]]:
    if not rows:
        return None, []
    header_index = _guess_header(rows)
    if header_index < 0:
        return None, []
    column = _currency_column_index(rows[header_index])
    if column is None:
        return None, []
    codes: set[str] = set()
    for index, row in enumerate(rows):
        if index == header_index or column >= len(row):
            continue
        codes.update(_currency_codes_in_text(str(row[column] or "")))
    found = sorted(codes)
    return (found[0] if len(found) == 1 else None), found


def _apply_page_currency(rows: list[list[str]], currency: str | None) -> list[list[str]]:
    """Attach the page/section currency to every table row without overwriting a source currency column."""
    if not rows:
        return rows
    output = [list(row) for row in rows]
    header_index = _guess_header(output)
    if header_index < 0:
        header_index = 0
    header = output[header_index]
    existing_column = _currency_column_index(header)
    if existing_column is not None:
        for index, row in enumerate(output):
            while len(row) <= existing_column:
                row.append("")
            if index != header_index and not str(row[existing_column] or "").strip():
                row[existing_column] = currency or "غير محددة"
        return output

    for index, row in enumerate(output):
        if not any(str(cell or "").strip() for cell in row):
            row.append("")
        elif index == header_index:
            row.append("العملة")
        else:
            row.append(currency or "غير محددة")
    return output


def _merge_page_rows(
    page_results: list[dict[str, Any]],
    clean: bool,
    mark: str,
    header_mode: str,
    rtl: bool,
) -> list[list[str]]:
    """Merge pages while independently honoring header repetition and page cleanup."""
    def signature(row: list[Any]) -> tuple[str, ...]:
        return tuple(
            re.sub(r"\s+", " ", normalize_text(cell)).casefold()
            for cell in row
        )

    populated = [item for item in page_results if item.get("rows")]
    first_header: tuple[str, ...] | None = None
    first_page_number: int | None = None
    if populated:
        first_rows = populated[0]["rows"]
        header_index = _guess_header(first_rows)
        if 0 <= header_index < len(first_rows):
            first_header = signature(first_rows[header_index])
            first_page_number = int(populated[0]["page"])

    edge_pages: dict[tuple[str, ...], set[int]] = {}
    if clean and len(populated) > 1:
        for page_result in populated:
            rows = page_result["rows"]
            edge_indexes = set(range(min(3, len(rows))))
            edge_indexes.update(range(max(0, len(rows) - 3), len(rows)))
            for index in edge_indexes:
                sig = signature(rows[index])
                if sig and any(sig):
                    edge_pages.setdefault(sig, set()).add(int(page_result["page"]))

    merged: list[list[str]] = []
    for page_result in page_results:
        page_number = int(page_result["page"])
        rows = [row[:] for row in page_result["rows"]]
        if not rows:
            continue
        kept: list[list[str]] = []
        for index, row in enumerate(rows):
            sig = signature(row)
            repeated_table_header = (
                header_mode == "once"
                and page_number != first_page_number
                and first_header is not None
                and sig == first_header
            )
            is_edge = index < 3 or index >= max(0, len(rows) - 3)
            nonempty_cells = [str(cell).strip() for cell in row if str(cell).strip()]
            contains_numeric_value = any(re.search(r"\d", normalize_text(cell)) for cell in nonempty_cells)
            repeated_page_edge = (
                clean
                and is_edge
                and sig != first_header
                and len(nonempty_cells) <= 2
                and not contains_numeric_value
                and len(edge_pages.get(sig, set())) >= 2
            )
            if repeated_table_header or repeated_page_edge:
                continue
            kept.append(row)

        if rtl:
            kept = [list(reversed(row)) for row in kept]

        if mark in {"first", "all"}:
            first_nonempty = next(
                (index for index, row in enumerate(kept) if any(str(cell).strip() for cell in row)),
                None,
            )
            for index, row in enumerate(kept):
                has_data = any(str(cell).strip() for cell in row)
                if mark == "all" and has_data:
                    row.insert(0, str(page_number))
                elif mark == "first" and index == first_nonempty:
                    row.insert(0, str(page_number))

        merged.extend(kept)
    return merged


def extract_pdf(
    data: bytes,
    filename: str,
    *,
    mode: str = "one",
    clean: bool = True,
    mark: str = "none",
    ocr_enabled: bool = True,
    ocr_all: bool = False,
    ocr_language: str = "ara+eng",
    direction: str = "auto",
    header_mode: str = "once",
    number_format: str = "auto",
    date_order: str = "auto",
    extraction_engine: str = "camelot",
    camelot_flavor: str = "auto",
    include_currency: bool = True,
) -> dict[str, Any]:
    """Extract PDF pages as editable raw cell strings for the browser preview."""
    if not data or len(data) > MAX_PDF_BYTES:
        raise ValueError("حجم ملف PDF فارغ أو تجاوز الحد المسموح (30 ميغابايت).")
    if b"%PDF-" not in data[:1024]:
        raise ValueError("الملف المحدد لا يبدو ملف PDF صالحاً.")
    if mode not in {"one", "page"}:
        raise ValueError("طريقة توزيع الصفحات غير صالحة.")
    if mark not in {"none", "first", "all"}:
        raise ValueError("خيار رقم الصفحة غير صالح.")
    if ocr_language not in {"ara+eng", "ara", "eng"}:
        raise ValueError("لغة OCR غير مدعومة.")
    if header_mode not in {"once", "keep"}:
        raise ValueError("إعداد تكرار عناوين الصفحات غير صالح.")
    if number_format not in {"auto", "dot", "comma"} or date_order not in {"auto", "dmy", "mdy"}:
        raise ValueError("إعدادات الأرقام أو التواريخ غير صالحة.")
    if extraction_engine not in {"camelot", "pdfplumber"}:
        raise ValueError("محرك استخراج الجداول غير مدعوم.")
    if camelot_flavor not in {"auto", "lattice", "stream", "network", "hybrid"}:
        raise ValueError("طريقة Camelot غير مدعومة.")
    if direction not in {"auto", "rtl", "ltr"}:
        raise ValueError("اتجاه الجدول غير مدعوم.")

    notes: list[str] = []
    low_confidence: list[dict[str, Any]] = []
    page_results: list[dict[str, Any]] = []
    current_currency: str | None = None
    pdfium_document = None
    try:
        pdf = pdfplumber.open(io.BytesIO(data))
    except Exception as exc:
        if "password" in str(exc).lower() or "encrypt" in str(exc).lower():
            raise ValueError("ملف PDF محمي بكلمة مرور أو مشفّر؛ أزل الحماية ثم أعد المحاولة.") from exc
        raise ValueError("تعذّر فتح ملف PDF؛ قد يكون تالفاً أو غير مدعوم.") from exc

    try:
        page_count = len(pdf.pages)
        if page_count < 1:
            raise ValueError("ملف PDF لا يحتوي صفحات.")
        if page_count > MAX_PDF_PAGES:
            raise ValueError("عدد الصفحات يتجاوز الحد المسموح (300 صفحة).")

        if ocr_enabled:
            try:
                import pypdfium2 as pdfium
                pdfium_document = pdfium.PdfDocument(data)
            except Exception:
                notes.append("تعذّر تجهيز محرك عرض الصفحات الممسوحة؛ استمر استخراج النص الرقمي فقط.")

        for page_index, page in enumerate(pdf.pages):
            page_number = page_index + 1
            note_start = len(notes)
            try:
                digital_text = page.extract_text() or ""
                has_digital_text = bool(digital_text.strip())
                extractor = "pdfplumber"
                page_table_count = 0
                parser_report: dict[str, Any] = {}
                rows: list[list[str]] = []

                if extraction_engine == "camelot" and has_digital_text:
                    try:
                        rows, page_table_count, parser_report = _extract_camelot_table_rows(
                            data, page_number, camelot_flavor
                        )
                        if rows:
                            extractor = "camelot"
                        else:
                            rows = _extract_table_rows(page)
                            page_table_count = 1 if rows else 0
                    except Exception as error:
                        notes.append(
                            f"الصفحة {page_number}: تعذّر Camelot ({type(error).__name__})؛ "
                            "تمت تجربة pdfplumber كمسار احتياطي."
                        )
                        rows = _extract_table_rows(page)
                        page_table_count = 1 if rows else 0
                else:
                    rows = _extract_table_rows(page)
                    page_table_count = 1 if rows else 0

                should_ocr = ocr_enabled and pdfium_document is not None and (
                    ocr_all or not has_digital_text or not rows or len(rows) <= 1
                )
                scanned = False
                if should_ocr:
                    try:
                        ocr_rows, page_low_conf = _ocr_page(
                            pdfium_document, page_index, ocr_language
                        )
                        if ocr_rows and (not rows or len(ocr_rows) > len(rows)):
                            rows = ocr_rows
                            extractor = "tesseract"
                            page_table_count = 1
                            scanned = True
                        for item in page_low_conf:
                            if len(low_confidence) < 500:
                                low_confidence.append({"page": page_number, **item})
                        if page_low_conf:
                            notes.append(
                                f"الصفحة {page_number}: توجد كلمات رقمية قُرئت بثقة OCR منخفضة؛ راجعها قبل الاعتماد."
                            )
                    except Exception:
                        notes.append(
                            f"الصفحة {page_number}: تعذّر إكمال OCR؛ احتُفظ بما أمكن استخراجه من النص."
                        )
                if not rows and not has_digital_text:
                    notes.append(
                        f"الصفحة {page_number}: لا توجد طبقة نص قابلة للاستخراج؛ "
                        + ("راجع إعدادات OCR." if ocr_enabled else "لم يتم تفعيل OCR.")
                    )
                elif not rows:
                    notes.append(
                        f"الصفحة {page_number}: وُجد نص لكن لم يتم التعرف على جدول؛ راجع الصفحة الأصلية."
                    )
                currency_ocr_rows = ocr_rows if scanned and "ocr_rows" in locals() else []
                currency_context = _page_currency_context(page, digital_text, currency_ocr_rows)
                heading_codes = _currency_codes_in_text(currency_context)
                header_index_for_currency = _guess_header(rows) if rows else -1
                existing_currency_column = (
                    _currency_column_index(rows[header_index_for_currency])
                    if 0 <= header_index_for_currency < len(rows)
                    else None
                )
                row_currency, row_currency_codes = _currency_from_existing_column(rows)

                page_currency: str | None = None
                currency_status = "not_detected"
                if len(heading_codes) == 1:
                    page_currency = heading_codes[0]
                    current_currency = page_currency
                    currency_status = "detected"
                elif len(heading_codes) > 1:
                    current_currency = None
                    currency_status = "ambiguous"
                elif existing_currency_column is not None and len(row_currency_codes) > 1:
                    current_currency = None
                    currency_status = "per_row"
                elif row_currency:
                    page_currency = row_currency
                    current_currency = row_currency
                    currency_status = "table_column"
                elif current_currency:
                    page_currency = current_currency
                    currency_status = "inherited"

                page_results.append(
                    {
                        "page": page_number,
                        "rows": rows,
                        "scanned": scanned,
                        "extractor": "tesseract" if scanned else extractor,
                        "tables": page_table_count if rows else 0,
                        "camelot_report": parser_report,
                        "ocr_attempted": should_ocr,
                        "currency": page_currency,
                        "currency_status": currency_status,
                        "has_currency_column": existing_currency_column is not None,
                        "currency_candidates": heading_codes or row_currency_codes,
                        "notes": notes[note_start:],
                    }
                )
            except Exception:
                notes.append(f"الصفحة {page_number}: تعذّرت قراءتها؛ لم يتم إسقاط بقية صفحات الملف.")
                page_results.append(
                    {"page": page_number, "rows": [], "scanned": False, "extractor": "none", "tables": 0, "camelot_report": {}, "ocr_attempted": False, "notes": notes[note_start:]}
                )
    finally:
        pdf.close()
        if pdfium_document is not None:
            try:
                pdfium_document.close()
            except Exception:
                pass

    if include_currency:
        has_any_currency = any(
            result.get("currency")
            or result.get("has_currency_column")
            or result.get("currency_status") == "ambiguous"
            for result in page_results
        )
        if has_any_currency:
            for result in page_results:
                result["rows"] = _apply_page_currency(
                    result["rows"], result.get("currency")
                )
                status = result.get("currency_status")
                page_number = result["page"]
                if status == "ambiguous":
                    candidates = "، ".join(result.get("currency_candidates") or [])
                    notes.append(
                        f"الصفحة {page_number}: ظهر أكثر من رمز عملة في عنوان الصفحة ({candidates})؛ "
                        "لم يختر النظام عملة بالتخمين، وتم وضع «غير محددة» للحركات التي لا تحمل عملة داخل الجدول."
                    )
                elif status == "not_detected":
                    notes.append(
                        f"الصفحة {page_number}: لم يُعثر على عنوان عملة واضح ولم توجد عملة سابقة يمكن توريثها؛ راجع عمود العملة."
                    )
        elif page_results:
            notes.append(
                "لم يتم التعرف على رمز عملة واضح في عناوين الصفحات؛ لم يضف النظام عمود عملة بتخمين."
            )

    all_rows = [row for result in page_results for row in result["rows"]]
    rtl = _rtl_for_rows(all_rows)
    if direction == "rtl":
        rtl = True
    elif direction == "ltr":
        rtl = False

    sheets: list[dict[str, Any]] = []
    if mode == "page":
        for result in page_results:
            rows = [row[:] for row in result["rows"]]
            if rtl:
                rows = [list(reversed(row)) for row in rows]
            if rows and mark in {"first", "all"}:
                first_nonempty = next(
                    (index for index, row in enumerate(rows) if any(str(cell).strip() for cell in row)),
                    None,
                )
                for index, row in enumerate(rows):
                    has_data = any(str(cell).strip() for cell in row)
                    if mark == "all" and has_data:
                        row.insert(0, str(result["page"]))
                    elif mark == "first" and index == first_nonempty:
                        row.insert(0, str(result["page"]))
            if rows:
                sheets.append(
                    {"name": f"صفحة {result['page']}", "rows": rows, "header": _guess_header(rows)}
                )
    else:
        rows = _merge_page_rows(page_results, clean, mark, header_mode, rtl)
        if rows:
            sheets.append({"name": "البيانات", "rows": rows, "header": _guess_header(rows)})

    review_sample: list[dict[str, Any]] = []
    review_count = 0
    for sheet in sheets:
        header_index = int(sheet.get("header", -1))
        identifier_columns = (
            _identifier_columns(sheet["rows"][header_index])
            if 0 <= header_index < len(sheet["rows"])
            else set()
        )
        for row_index, row in enumerate(sheet["rows"]):
            if row_index == header_index:
                continue
            for column_index, value in enumerate(row):
                if column_index in identifier_columns:
                    continue
                parsed = parse_cell(value, number_format, date_order)
                if parsed.get("review"):
                    review_count += 1
                    if len(review_sample) < 100:
                        review_sample.append({
                            "sheet": sheet["name"],
                            "row": row_index + 1,
                            "column": column_index + 1,
                            "raw": str(value),
                            "reason": parsed["review"],
                        })

    return {
        "name": re.sub(r"\.pdf$", "", filename, flags=re.IGNORECASE)[:120] or "PDF",
        "page_count": len(page_results),
        "tables": sum(int(result.get("tables", 0)) for result in page_results),
        "scanned_pages": sum(1 for result in page_results if result["scanned"]),
        "ocr_attempted_pages": sum(1 for result in page_results if result.get("ocr_attempted")),
        "rtl": rtl,
        "engine": extraction_engine,
        "camelot_flavor": camelot_flavor if extraction_engine == "camelot" else None,
        "extraction_engines": sorted({str(result.get("extractor")) for result in page_results if result.get("extractor") and result.get("extractor") != "none"}),
        "pages": [
            {
                "page": result["page"],
                "extractor": result.get("extractor", "none"),
                "tables": result.get("tables", 0),
                "camelot_report": result.get("camelot_report", {}),
                "currency": result.get("currency"),
                "currency_status": result.get("currency_status", "not_detected"),
                "currency_candidates": result.get("currency_candidates", []),
            }
            for result in page_results
        ],
        "sheets": sheets,
        "notes": notes,
        "lowconf": low_confidence,
        "review_count": review_count,
        "review_sample": review_sample,
    }


def _identifier_columns(headers: list[Any]) -> set[int]:
    found: set[int] = set()
    for index, raw_header in enumerate(headers):
        header = normalize_text(raw_header).casefold()
        if any(hint in header for hint in IDENTIFIER_HINTS):
            found.add(index)
    return found


def _safe_sheet_name(name: Any, index: int, used: set[str]) -> str:
    cleaned = re.sub(r"[\[\]:*?/\\]", " ", str(name or f"ورقة {index + 1}")).strip()
    cleaned = cleaned[:31] or f"ورقة {index + 1}"
    candidate = cleaned
    suffix = 2
    while candidate.casefold() in used:
        ending = f" {suffix}"
        candidate = cleaned[: 31 - len(ending)] + ending
        suffix += 1
    used.add(candidate.casefold())
    return candidate


def create_workbook(payload: dict[str, Any]) -> bytes:
    """Build an XLSX from user-edited preview rows, with a review sheet."""
    raw_sheets = payload.get("sheets")
    if not isinstance(raw_sheets, list) or not raw_sheets or len(raw_sheets) > MAX_EXPORT_SHEETS:
        raise ValueError("لا توجد أوراق صالحة للتصدير أو تجاوز العدد الحد المسموح.")
    number_format = str(payload.get("number_format", "auto"))
    date_order = str(payload.get("date_order", "auto"))
    if number_format not in {"auto", "dot", "comma"} or date_order not in {"auto", "dmy", "mdy"}:
        raise ValueError("إعدادات تفسير الأرقام أو التواريخ غير صالحة.")
    convert_numbers = payload.get("convert_numbers", True) is not False
    rtl = payload.get("rtl", True) is True
    notes = payload.get("notes") if isinstance(payload.get("notes"), list) else []

    total_rows = 0
    workbook = Workbook()
    workbook.remove(workbook.active)
    used_names: set[str] = set()
    review_rows: list[list[Any]] = []
    header_fill = PatternFill("solid", fgColor="DCEAF7")
    flagged_fill = PatternFill("solid", fgColor="FCE4D6")
    header_font = Font(name="Arial", bold=True, color="17365D")
    regular_font = Font(name="Arial", size=10)

    for sheet_index, item in enumerate(raw_sheets):
        if not isinstance(item, dict) or not isinstance(item.get("rows"), list):
            raise ValueError("توجد ورقة Excel ببيانات غير صالحة.")
        rows = item["rows"]
        total_rows += len(rows)
        if total_rows > MAX_EXPORT_ROWS:
            raise ValueError("عدد الصفوف يتجاوز الحد المسموح للتصدير.")
        if any(not isinstance(row, list) or len(row) > MAX_EXPORT_COLUMNS for row in rows):
            raise ValueError("عدد الأعمدة أو شكل أحد الصفوف غير صالح.")
        if any(
            len(str(cell)) > MAX_CELL_LENGTH
            for row in rows
            for cell in row
            if cell is not None
        ):
            raise ValueError("توجد خلية نصية أطول من الحد المسموح.")

        sheet_name = _safe_sheet_name(item.get("name"), sheet_index, used_names)
        worksheet = workbook.create_sheet(sheet_name)
        worksheet.sheet_view.rightToLeft = rtl
        header_index = item.get("header", -1)
        if not isinstance(header_index, int) or header_index < 0 or header_index >= len(rows):
            header_index = -1
        header_values = rows[header_index] if header_index >= 0 else []
        identifier_columns = _identifier_columns(header_values)
        flags = item.get("flags") if isinstance(item.get("flags"), dict) else {}
        width = max((len(row) for row in rows), default=0)

        for row_index, row in enumerate(rows):
            has_flag = str(row_index) in flags
            for column_index in range(width):
                raw_value = row[column_index] if column_index < len(row) else ""
                if raw_value is None:
                    raw_value = ""
                cell = worksheet.cell(row=row_index + 1, column=column_index + 1)
                is_header = row_index == header_index
                is_identifier = column_index in identifier_columns
                if is_header or not convert_numbers or is_identifier:
                    cell.value = str(raw_value)
                    cell.data_type = "s"
                else:
                    parsed = parse_cell(raw_value, number_format, date_order)
                    if parsed.get("review") and len(review_rows) < MAX_REVIEW_ROWS:
                        review_rows.append(
                            [
                                sheet_name,
                                row_index + 1,
                                column_index + 1,
                                str(raw_value),
                                parsed["review"],
                            ]
                        )
                    if parsed["kind"] in {"number", "date"}:
                        cell.value = parsed["value"]
                        if parsed.get("format"):
                            cell.number_format = parsed["format"]
                    else:
                        cell.value = str(raw_value)
                        cell.data_type = "s"
                cell.font = header_font if is_header else regular_font
                cell.alignment = Alignment(
                    vertical="center",
                    horizontal="right" if rtl else "left",
                    wrap_text=True,
                )
                if is_header:
                    cell.fill = header_fill
                elif has_flag:
                    cell.fill = flagged_fill
                    if column_index == 0:
                        cell.comment = Comment(str(flags[str(row_index)])[:1000], "مراجع")

        if width and header_index >= 0:
            worksheet.freeze_panes = f"A{header_index + 2}"
            worksheet.auto_filter.ref = (
                f"A{header_index + 1}:{get_column_letter(width)}{len(rows)}"
            )
        for column_index in range(width):
            values = [
                len(str(row[column_index]))
                for row in rows[:5000]
                if column_index < len(row) and row[column_index] is not None
            ]
            worksheet.column_dimensions[get_column_letter(column_index + 1)].width = max(
                8, min(55, max(values, default=8) + 2)
            )

    for note in notes[:500]:
        review_rows.append(["ملاحظة", "", "", "", str(note)[:1000]])
    if review_rows:
        review_sheet = workbook.create_sheet(
            _safe_sheet_name("مراجعة التحويل", len(workbook.worksheets), used_names)
        )
        review_sheet.sheet_view.rightToLeft = True
        review_sheet.append(["الورقة", "الصف", "العمود", "القيمة الأصلية", "سبب المراجعة"])
        for cell in review_sheet[1]:
            cell.font = header_font
            cell.fill = header_fill
        for row in review_rows:
            review_sheet.append(row)
        review_sheet.freeze_panes = "A2"
        review_sheet.auto_filter.ref = f"A1:E{review_sheet.max_row}"
        for column, width in {"A": 22, "B": 10, "C": 10, "D": 30, "E": 70}.items():
            review_sheet.column_dimensions[column].width = width

    workbook.properties.creator = str(payload.get("creator") or "مركز الأدوات الذكية")[:120]
    workbook.properties.title = str(payload.get("title") or "تحويل PDF إلى Excel")[:200]
    output = io.BytesIO()
    workbook.save(output)
    return output.getvalue()
