"""Direct PDF table extraction with pdfplumber, executed locally in Pyodide.

The caller supplies a temporary in-memory filesystem path. No PDF bytes leave
the browser. The function tries line-based and text-based table strategies and
returns page-level tables so the UI can fall back per page to its existing
PDF.js/OCR pipeline when a page has no usable text table.
"""
from __future__ import annotations

import re
import statistics
import unicodedata
from typing import Any


ARABIC_CHARS = re.compile(r"[\u0600-\u06ff\u0750-\u077f\ufb50-\ufdff\ufe70-\ufeff]")
ARABIC_LETTERS = re.compile(
    r"[\u0621-\u064a\u066e-\u06d3\u06fa-\u06fc\u0750-\u077f"
    r"\ufb50-\ufdff\ufe70-\ufefc]"
)
LATIN_CHARS = re.compile(r"[A-Za-z]")
_TABLE_DATE_RE = re.compile(
    r"(?<!\d)(?:\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4})(?!\d)"
)
_TABLE_AMOUNT_RE = re.compile(
    r"(?<![\d/])[-−+]?(?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2}(?![\d/])"
)
_HEADER_ROLE_PATTERNS = {
    "date": re.compile(r"\bdate\b|تاريخ|التاريخ", re.I),
    "description": re.compile(
        r"\bdescription\b|\bdetails\b|\bparticulars\b|\bmemo\b|\bnarration\b|"
        r"بيان|البيان|وصف|التفاصيل",
        re.I,
    ),
    "reference": re.compile(r"\breference\b|\bref\b|مرجع|المرجع", re.I),
    "document": re.compile(r"\bdocument\b|\bvoucher\b|مستند|المستند", re.I),
    "debit": re.compile(r"\bdebit\b|مدين", re.I),
    "credit": re.compile(r"\bcredit\b|دائن", re.I),
    "balance": re.compile(r"\bbalance\b|رصيد|الرصيد", re.I),
    "amount": re.compile(r"\bamount\b|مبلغ|المبلغ", re.I),
    "currency": re.compile(r"\bcurrency\b|العملة|العمله", re.I),
}
_ARABIC_TEXT_FIELD_PATTERNS = {
    "description": _HEADER_ROLE_PATTERNS["description"],
    "document_type": re.compile(
        r"\btype\b|نوع\s*(?:المستند|الوثيقة|الحركة)", re.I
    ),
    "reference": _HEADER_ROLE_PATTERNS["reference"],
}
_NUMERIC_TOKEN_RE = re.compile(
    r"[0-9\u0660-\u0669\u06f0-\u06f9]+"
    r"(?:[.,:/+\-\u2212\u066b\u066c][0-9\u0660-\u0669\u06f0-\u06f9]+)*"
)


def _header_text_forms(value: Any) -> tuple[str, ...]:
    text = unicodedata.normalize("NFKC", str(value or "")).strip().casefold()
    if not text:
        return ()
    reversed_text = text[::-1]
    return (text,) if reversed_text == text else (text, reversed_text)


def _header_matches(value: Any, pattern: re.Pattern[str]) -> bool:
    return any(pattern.search(form) for form in _header_text_forms(value))


def _cell_text(value: Any) -> str:
    if value is None:
        return ""
    text = str(value).replace("\u00a0", " ")
    lines = [re.sub(r"[^\S\r\n]+", " ", line).strip() for line in text.splitlines()]
    return "\n".join(line for line in lines if line)


def _arabic_text_score(text: str) -> int:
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


def _text_content_signature(value: Any) -> tuple[str, ...]:
    """Return an order-independent signature of letters and digits in a cell.

    Geometry-based RTL reconstruction may reorder characters, but it must not
    silently remove or add source content when a cell box is clipped or
    extraction boundaries differ.
    """
    normalized = unicodedata.normalize("NFKC", str(value or "")).casefold()
    return tuple(sorted(char for char in normalized if char.isalnum()))


def _arabic_text_header_columns(
    rows: list[list[str]],
) -> dict[int, str]:
    header_start, header_end, date_columns, amount_columns, _ = _header_span(rows)
    if header_end < 0 or not date_columns or not amount_columns:
        return {}
    width = max((len(row) for row in rows[header_start:header_end + 1]), default=0)
    roles: dict[int, str] = {}
    for column_index in range(width):
        value = " ".join(
            str(row[column_index] or "").strip()
            for row in rows[header_start:header_end + 1]
            if column_index < len(row) and str(row[column_index] or "").strip()
        )
        for role, pattern in _ARABIC_TEXT_FIELD_PATTERNS.items():
            if _header_matches(value, pattern):
                roles[column_index] = role
                break
    return roles


def _visual_word_text(
    word: dict[str, Any],
    chars: list[dict[str, Any]],
) -> str:
    text = str(word.get("text") or "")
    if not ARABIC_LETTERS.search(text):
        return text

    x0 = float(word.get("x0", 0))
    top = float(word.get("top", 0))
    x1 = float(word.get("x1", 0))
    bottom = float(word.get("bottom", 0))
    word_chars = [
        char for char in chars
        if float(char.get("x0", 0)) >= x0 - 0.5
        and float(char.get("x1", 0)) <= x1 + 0.5
        and abs(float(char.get("top", 0)) - top) <= 2.5
        and float(char.get("bottom", 0)) <= bottom + 2.5
    ]
    if not word_chars:
        return text

    parts: list[str] = []
    ltr_run: list[str] = []
    for char in sorted(word_chars, key=lambda item: -float(item["x0"])):
        value = str(char.get("text") or "")
        if value and all(unicodedata.combining(item) for item in value) and parts:
            parts[-1] += value
            continue
        if value and all(
            item.isdigit() or (item.isascii() and item.isalnum())
            for item in value
        ):
            ltr_run.append(value)
            continue
        if ltr_run:
            parts.extend(reversed(ltr_run))
            ltr_run.clear()
        parts.append(value)
    if ltr_run:
        parts.extend(reversed(ltr_run))
    return "".join(parts)


def _visual_text_from_cell(
    words: list[dict[str, Any]],
    chars: list[dict[str, Any]],
    bbox: tuple[float, float, float, float],
) -> str:
    x0, top, x1, bottom = bbox
    cell_words = [
        word for word in words
        if float(word.get("x0", 0)) >= x0 - 1
        and float(word.get("x1", 0)) <= x1 + 1
        and float(word.get("top", 0)) >= top - 1
        and float(word.get("bottom", 0)) <= bottom + 1
    ]
    lines: list[tuple[float, list[dict[str, Any]]]] = []
    for word in sorted(cell_words, key=lambda item: (float(item["top"]), -float(item["x0"]))):
        word_top = float(word["top"])
        if not lines or abs(word_top - lines[-1][0]) > 3:
            lines.append((word_top, [word]))
        else:
            lines[-1][1].append(word)

    text_lines = []
    for _, line_words in lines:
        line_words.sort(key=lambda item: -float(item["x0"]))
        tokens = []
        for word in line_words:
            tokens.append(_visual_word_text(word, chars))
        text_lines.append(" ".join(tokens))
    return "\n".join(text_lines)


def _normalize_arabic_table_text(
    page: Any,
    table: Any,
    source_rows: list[dict[str, Any]],
    table_rows: list[list[str]],
    original_rows: list[list[str]],
    page_words: list[dict[str, Any]] | None,
    page_chars: list[dict[str, Any]] | None,
) -> tuple[
    list[list[str]],
    list[dict[str, Any]],
    list[dict[str, Any]] | None,
    list[dict[str, Any]] | None,
]:
    text_columns = _arabic_text_header_columns(original_rows)
    if not text_columns or not table_rows or not any(
        column_index < len(row) and ARABIC_LETTERS.search(row[column_index])
        for row in table_rows
        for column_index in text_columns
    ):
        return table_rows, [], page_words, page_chars

    if page_words is None:
        page_words = page.extract_words(x_tolerance=1, y_tolerance=2)
    if page_chars is None:
        page_chars = page.chars

    # Text-only rows at the very top of a page may be the continuation of the
    # previous page's last movement. They have no date or amount, so include this
    # leading fragment region in visual RTL correction as well. Reordering is
    # permitted only when the character/digit signature is identical.
    header_index, date_columns, amount_columns, _description_columns = _header_columns(table_rows)
    first_financial_index = next(
        (
            index for index, row in enumerate(table_rows)
            if index > header_index
            and _row_has_anchor(row, date_columns)
            and _row_has_anchor(row, amount_columns)
        ),
        len(table_rows),
    )

    candidates: dict[tuple[int, int], tuple[str, int, str]] = {}
    reverse_votes = 0
    forward_votes = 0
    for row_index, (row, source) in enumerate(zip(table_rows, source_rows)):
        joined_row = " ".join(row)
        has_date = bool(_TABLE_DATE_RE.search(joined_row)) or _row_has_anchor(row, date_columns)
        has_amount = bool(_TABLE_AMOUNT_RE.search(joined_row)) or _row_has_anchor(row, amount_columns)
        is_financial_row = has_date and has_amount
        is_leading_text_fragment = (
            header_index < row_index < first_financial_index
            and not has_date
            and not has_amount
            and any(
                column_index < len(row) and bool(str(row[column_index] or "").strip())
                for column_index in text_columns
            )
        )
        if not is_financial_row and not is_leading_text_fragment:
            continue
        source_row_index = int(source.get("row", 0)) - 1
        if source_row_index < 0 or source_row_index >= len(table.rows):
            continue
        cell_bboxes = table.rows[source_row_index].cells
        for column_index, field in text_columns.items():
            if (
                column_index >= len(row)
                or column_index >= len(cell_bboxes)
                or not cell_bboxes[column_index]
                or not ARABIC_LETTERS.search(row[column_index])
            ):
                continue
            candidate = _visual_text_from_cell(
                page_words,
                page_chars,
                tuple(float(value) for value in cell_bboxes[column_index]),
            )
            if (
                not candidate
                or sorted(_NUMERIC_TOKEN_RE.findall(candidate))
                != sorted(_NUMERIC_TOKEN_RE.findall(row[column_index]))
                or _text_content_signature(candidate)
                != _text_content_signature(row[column_index])
            ):
                # Only reorder source characters; never replace a cell with a
                # shorter geometric fragment or newly assembled text.
                continue
            delta = _arabic_text_score(candidate) - _arabic_text_score(row[column_index])
            if delta >= 3:
                reverse_votes += 1
            elif delta <= -3:
                forward_votes += 1
            candidates[(row_index, column_index)] = (candidate, delta, field)

    # A strong cell-level visual candidate is safe to reorder when it preserves
    # the exact source character/digit signature and materially improves Arabic
    # reading order. Do not require three unrelated cells to vote first.
    strong_votes = reverse_votes + forward_votes
    if reverse_votes == 0:
        return table_rows, [], page_words, page_chars

    normalized_rows = [row[:] for row in table_rows]
    corrections: list[dict[str, Any]] = []
    for (row_index, column_index), (candidate, delta, field) in candidates.items():
        is_leading_fragment = header_index < row_index < first_financial_index
        # Once the page-level vote proves that Arabic table text is being read
        # in reversed visual order, reorder the top-of-page orphan fragments too.
        # These short fragments (e.g. "رقم 100 A4") may not independently gain
        # three Arabic-score points, even though the cell geometry preserves the
        # exact same source characters and digit tokens.
        needs_correction = delta >= 3 or (
            is_leading_fragment
            and strong_votes >= 3
            and reverse_votes / strong_votes >= 0.8
        )
        if not needs_correction or candidate == normalized_rows[row_index][column_index]:
            continue
        original = normalized_rows[row_index][column_index]
        normalized_rows[row_index][column_index] = candidate
        corrections.append({
            "row": source_rows[row_index].get("row"),
            "column": column_index + 1,
            "field": field,
            "source": dict(source_rows[row_index]),
            "original": original,
            "corrected": candidate,
        })
    return normalized_rows, corrections, page_words, page_chars



# Header words as they come out of PDFs that store Arabic glyphs in visual
# (left-to-right) order, e.g. "Microsoft: Print To PDF" ERP statements.
_VISUAL_ORDER_MARKERS = ("خيراتلا", "ديصرلا", "نايبلا", "باسحلا")


def _logical_cell_text(chars: list[dict[str, Any]], get_display: Any) -> str:
    """Rebuild one ruled cell in logical reading order from its characters."""
    lines: list[list[dict[str, Any]]] = []
    for char in sorted(chars, key=lambda item: float(item["top"])):
        if lines and float(char["top"]) - float(lines[-1][0]["top"]) < 3:
            lines[-1].append(char)
        else:
            lines.append([char])

    result = []
    for line in lines:
        parts = []
        for char in sorted(line, key=lambda item: float(item["x0"])):
            value = str(char.get("text") or "")
            # NFKC already expanded ligatures (lam-alef, rial sign) in logical
            # order; flip them so the line-level reordering restores them.
            if len(value) > 1 and ARABIC_CHARS.search(value):
                value = value[::-1]
            parts.append(value)
        text = "".join(parts).strip()
        if ARABIC_CHARS.search(text):
            text = get_display(text, base_dir="R")
        # Currency codes printed against Arabic text need a word boundary.
        text = re.sub(r"(?<=[A-Z]{3})(?=[\u0600-\u06ff])", " ", text)
        # The rial sign decomposes with a Persian yeh.
        result.append(" ".join(text.replace("\u06cc", "\u064a").split()))
    return "\n".join(line for line in result if line)


def _rebuild_visual_order_rows(
    page: Any, table: Any, raw_rows: list[list[Any]]
) -> list[list[str]] | None:
    """Return corrected rows for visual-order Arabic tables, otherwise None."""
    joined = " ".join(str(cell or "") for row in raw_rows for cell in row)
    if not any(marker in joined for marker in _VISUAL_ORDER_MARKERS):
        return None
    try:
        from bidi.algorithm import get_display
    except ImportError:  # keep the previous behaviour without the package
        return None

    chars = page.chars
    rows: list[list[str]] = []
    for table_row in table.rows:
        cells = []
        for box in table_row.cells:
            if not box:
                cells.append("")
                continue
            x0, top, x1, bottom = box
            # Assign by glyph centre so text overflowing a border stays whole.
            inside = [
                char for char in chars
                if x0 <= (char["x0"] + char["x1"]) / 2 < x1
                and top <= (char["top"] + char["bottom"]) / 2 < bottom
            ]
            cells.append(_logical_cell_text(inside, get_display))
        rows.append(cells)
    return rows


def _drop_spacer_columns(rows: list[list[str]]) -> list[list[str]]:
    """Remove columns that stray rulings add beside the real ones.

    A spacer is empty in the header row and in every dated row. Totals rows may
    still write into it, so that text moves to the neighbouring cell.
    """
    anchors = [
        row for row in rows
        if any(marker in " ".join(row) for marker in ("التاريخ", "تاريخ"))
        and "الرصيد" in " ".join(row)
        or any(cell in ("مدين", "دائن") for cell in row)  # sub-header
        or any(_TABLE_DATE_RE.search(cell) for cell in row[:1] + row[-1:])
    ]
    if not anchors:
        return rows
    width = max(len(row) for row in rows)
    spacers = [
        index for index in range(width)
        if not any(index < len(row) and row[index].strip() for row in anchors)
    ]
    result = [row[:] for row in rows]
    for row in result:
        for index in reversed(spacers):
            if index >= len(row):
                continue
            text = row.pop(index)
            if text and row:
                neighbour = max(index - 1, 0)
                row[neighbour] = " ".join(part for part in (row[neighbour], text) if part)
    return result


def _is_rtl(text: str, direction: str) -> bool:
    if direction == "rtl":
        return True
    if direction == "ltr":
        return False
    arabic = len(ARABIC_CHARS.findall(text))
    latin = len(LATIN_CHARS.findall(text))
    return arabic > 0 and (latin == 0 or arabic > latin * 0.4)


def _clean_table(raw_table: Any) -> list[list[str]]:
    if not isinstance(raw_table, list):
        return []
    rows: list[list[str]] = []
    for raw_row in raw_table:
        if not isinstance(raw_row, (list, tuple)):
            continue
        row = [_cell_text(value) for value in raw_row]
        if any(row):
            rows.append(row)
    return rows

def _header_span(
    rows: list[list[str]],
) -> tuple[int, int, set[int], set[int], set[int]]:
    """Find a one- or two-level financial header by combining adjacent rows.

    ERP reports often place Date/Description/account fields on the upper row
    and currency groups with Debit/Credit on the row below. Looking at each
    row independently misses that layout and prevents continuation detection.
    The returned end index is the last header row, so data processing starts
    only after the complete header block.
    """
    date_header = re.compile(r"\bdate\b|تاريخ|التاريخ", re.I)
    amount_header = re.compile(
        r"\bamount\b|\bdebit\b|\bcredit\b|\bbalance\b|مبلغ|المبلغ|مدين|دائن|رصيد|الرصيد",
        re.I,
    )
    description_header = re.compile(
        r"\bdescription\b|\bdetails\b|\bparticulars\b|\bmemo\b|\bnarration\b|"
        r"بيان|البيان|وصف|التفاصيل|شرح",
        re.I,
    )
    if not rows:
        return -1, -1, set(), set(), set()

    candidates: list[tuple[tuple[int, int, int], int, int, set[int], set[int], set[int]]] = []
    search_end = min(8, len(rows))
    for end_index in range(search_end):
        # Two levels cover the common ERP grouped-currency header while
        # avoiding accidental absorption of transaction rows.
        for start_index in range(max(0, end_index - 1), end_index + 1):
            header_rows = rows[start_index:end_index + 1]
            width = max((len(row) for row in header_rows), default=0)
            combined = [
                " ".join(
                    str(row[column_index] or "").strip()
                    for row in header_rows
                    if column_index < len(row) and str(row[column_index] or "").strip()
                )
                for column_index in range(width)
            ]
            dates = {
                index for index, value in enumerate(combined)
                if _header_matches(value, date_header)
            }
            amounts = {
                index for index, value in enumerate(combined)
                if _header_matches(value, amount_header)
            }
            if not dates or not amounts:
                continue
            descriptions = {
                index for index, value in enumerate(combined)
                if _header_matches(value, description_header)
            }
            span = end_index - start_index + 1
            score = len(dates) * 4 + len(amounts) * 3 + len(descriptions) * 2
            # Prefer the narrowest complete header, then the earliest one.
            rank = (score, -span, -end_index)
            candidates.append((rank, start_index, end_index, dates, amounts, descriptions))

    if not candidates:
        return -1, -1, set(), set(), set()
    _rank, start_index, end_index, dates, amounts, descriptions = max(
        candidates, key=lambda candidate: candidate[0]
    )
    return start_index, end_index, dates, amounts, descriptions


def _header_columns(rows: list[list[str]]) -> tuple[int, set[int], set[int], set[int]]:
    """Return the last row of a complete header block and its logical columns."""
    _start, end, dates, amounts, descriptions = _header_span(rows)
    return end, dates, amounts, descriptions


_SUMMARY_LABELS = (
    re.compile(
        r"^(?:grand\s+total|sub\s*total|total(?:\s+(?:debits?|credits?|amount|balance|transactions?))?)$",
        re.I,
    ),
    re.compile(
        r"^(?:opening|beginning|closing|ending)\s+balance|"
        r"^(?:balance\s+(?:brought|carried)\s+forward|brought\s+forward|carried\s+forward)$",
        re.I,
    ),
    re.compile(
        r"^(?:الرصيد\s+(?:الافتتاحي|الختامي|النهائي)|رصيد\s+(?:افتتاحي|ختامي|نهائي)|"
        r"رصيد\s+(?:أول|بداية|آخر)\s+المدة)"
        r"(?:\s*(?:بعملة\s*)?[:：()\[\]–—-]*\s*"
        r"(?:USD|YER|SAR|AED|EUR|GBP|EGP|KWD|"
        r"الدولار(?:\s+الأمريكي)?|دولار(?:\s+أمريكي)?|"
        r"الريال(?:\s+(?:اليمني|السعودي))?|ريال(?:\s+(?:يمني|سعودي))?|"
        r"الدرهم(?:\s+الإماراتي)?|درهم(?:\s+إماراتي)?|"
        r"اليورو|يورو|الجنيه|جنيه|الدينار|دينار)"
        r"[\s()\[\]]*)?$",
        re.I,
    ),
    re.compile(
        r"^(?:الإجمالي(?:\s+النهائي)?|الاجمالي(?:\s+النهائي)?|"
        r"إجمالي(?:\s+نهائي)?|اجمالي(?:\s+نهائي)?|المجموع(?:\s+(?:الفرعي|النهائي))?|مجموع\s+فرعي|"
        r"رصيد\s+منقول|منقول\s+من)$",
        re.I,
    ),
)
_DATE_VALUE_RE = re.compile(
    r"(?<!\d)(?:\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}|\d{1,2}\s+[A-Za-z]{3,}\s+\d{2,4})(?!\d)"
)


def _summary_reason(row: list[str], date_columns: set[int]) -> str | None:
    if any(index < len(row) and row[index].strip() for index in date_columns):
        return None
    if any(_DATE_VALUE_RE.search(value) for value in row if value):
        return None
    for value in row:
        for form in _header_text_forms(value):
            normalized = re.sub(r"\s+", " ", form).strip(" :؛،,-").casefold()
            if normalized and any(pattern.fullmatch(normalized) for pattern in _SUMMARY_LABELS):
                if normalized in {"total", "الإجمالي", "الاجمالي", "المجموع", "مجموع"}:
                    return "total"
                if re.search(r"sub\s*total|المجموع\s+الفرعي|مجموع\s+فرعي", normalized, re.I):
                    return "subtotal"
                if re.search(r"opening|beginning|الافتتاحي|افتتاحي|أول\s+المدة|بداية", normalized, re.I):
                    return "opening_balance"
                if re.search(r"closing|ending|الختامي|ختامي|النهائي|نهائي|آخر\s+المدة", normalized, re.I):
                    return "closing_balance"
                return "total"

            if re.search(
                r"(?:إجمالي|اجمالي|الإجمالي|الاجمالي|المجموع|مجموع)\s+"
                r"(?:العمليات|المعاملات|الحركات|المدين|الدائن)|"
                r"(?:total\s+transactions?|number\s+of\s+transactions?)",
                normalized,
                re.I,
            ):
                return "total"
            if re.search(
                r"(?:إجمالي|اجمالي|الإجمالي|الاجمالي)\s+الرصيد|"
                r"(?:closing|ending)\s+balance",
                normalized,
                re.I,
            ):
                return "closing_balance"
    return None


def _is_header_row(row: list[str]) -> bool:
    text_forms = _header_text_forms(" ".join(row))
    terms = (
        "date", "description", "amount", "debit", "credit",
        "التاريخ", "البيان", "المبلغ", "مدين", "دائن",
    )
    return sum(any(term in form for form in text_forms) for term in terms) >= 2


def _row_has_anchor(row: list[str], columns: set[int]) -> bool:
    return any(index < len(row) and bool(row[index].strip()) for index in columns)


def _continuation_sources_are_adjacent(
    previous: dict[str, Any],
    current: dict[str, Any],
) -> bool:
    """Require consecutive source rows in the same page and table to merge text.

    Filtered summary rows and extraction gaps must not be bridged: a description-only
    row after such a gap may be an independent record or note, not a continuation.
    """
    if not isinstance(previous, dict) or not isinstance(current, dict):
        return False
    for key in ("page", "table"):
        if key not in previous or key not in current or previous[key] != current[key]:
            return False
    try:
        previous_row = int(previous.get("row"))
        current_row = int(current.get("row"))
    except (TypeError, ValueError):
        return False
    return current_row == previous_row + 1


def _merge_continuation_rows(
    rows: list[list[str]],
    row_sources: list[dict[str, Any]],
) -> tuple[list[list[str]], list[list[dict[str, Any]]], dict[int, str]]:
    header_index, date_columns, amount_columns, description_columns = _header_columns(rows)
    anchor_columns = date_columns | amount_columns
    if header_index < 0 or not anchor_columns:
        return rows, [[source] for source in row_sources], {}

    merged_rows: list[list[str]] = []
    merged_sources: list[list[dict[str, Any]]] = []
    unmerged_continuations: dict[int, str] = {}
    non_description_columns = (
        set(range(max((len(row) for row in rows), default=0))) - description_columns
    )
    for row_index, row in enumerate(rows):
        has_expected_prefix = (
            row_index > header_index >= 0
            and not _row_has_anchor(row, anchor_columns)
            and bool(merged_rows)
            and not _is_header_row(merged_rows[-1])
            and _row_has_anchor(merged_rows[-1], anchor_columns)
        )
        if not description_columns:
            if has_expected_prefix and any(value.strip() for value in row):
                unmerged_continuations[row_index] = "description_column_unknown"
            merged_rows.append(row[:])
            merged_sources.append([row_sources[row_index]])
            continue

        has_description_text = any(
            index < len(row) and row[index].strip()
            for index in description_columns
        )
        is_continuation = has_expected_prefix and has_description_text
        if not is_continuation:
            merged_rows.append(row[:])
            merged_sources.append([row_sources[row_index]])
            continue
        previous_source = merged_sources[-1][-1] if merged_sources and merged_sources[-1] else {}
        if not _continuation_sources_are_adjacent(previous_source, row_sources[row_index]):
            unmerged_continuations[row_index] = "source_discontinuity"
            merged_rows.append(row[:])
            merged_sources.append([row_sources[row_index]])
            continue
        if any(index < len(row) and row[index].strip() for index in non_description_columns):
            unmerged_continuations[row_index] = "other_column_data"
            merged_rows.append(row[:])
            merged_sources.append([row_sources[row_index]])
            continue

        target = merged_rows[-1]
        while len(target) < len(row):
            target.append("")
        for column_index in description_columns:
            if column_index >= len(row) or not row[column_index].strip():
                continue
            target[column_index] = (
                target[column_index].rstrip() + "\n" + row[column_index].strip()
            ).strip()
        merged_sources[-1].append(row_sources[row_index])
    return merged_rows, merged_sources, unmerged_continuations


_SEMANTIC_HEADER_ROLE_PATTERNS = {
    "date": re.compile(r"\bdate\b|تاريخ|التاريخ", re.I),
    "document_type": re.compile(r"document\s*type|نوع\s*(?:المستند|الوثيقة|الحركة)", re.I),
    "document_number": re.compile(r"document\s*(?:no|number)|رقم\s*المستند", re.I),
    "description": _HEADER_ROLE_PATTERNS["description"],
    "reference": _HEADER_ROLE_PATTERNS["reference"],
    "debit": _HEADER_ROLE_PATTERNS["debit"],
    "credit": _HEADER_ROLE_PATTERNS["credit"],
    "balance": _HEADER_ROLE_PATTERNS["balance"],
    "amount": _HEADER_ROLE_PATTERNS["amount"],
    "currency": _HEADER_ROLE_PATTERNS["currency"],
    "account_number": re.compile(r"\\baccount\\s*(?:no\\.?|number|code)\\b|رقم\\s*الحساب", re.I),
    "analytic_code": re.compile(r"\\banalytic\\s*(?:code|no\\.?|number|id)\\b|(?:رمز|كود)\\s*(?:التحليل|التحليلي)|الكود\\s+التحليلي", re.I),
    "analytic_name": re.compile(r"\\banalytic\\s*name\\b|اسم\\s*(?:التحليل|التحليلي)|الاسم\\s+التحليلي", re.I),
    "cost_center": re.compile(r"\\bcost\\s*center\\b|مركز\\s+التكلفة", re.I),
    "supplier_number": re.compile(r"\\bsupplier\\s*(?:no\\.?|number|code)\\b|رقم\\s*المورد", re.I),
}


def _header_role_columns(rows: list[list[str]]) -> dict[str, set[int]]:
    """Map semantic header roles to local column indexes, independent of blank columns."""
    header_start, header_end, *_ = _header_span(rows)
    if header_end < 0:
        return {}
    width = max((len(row) for row in rows[header_start:header_end + 1]), default=0)
    roles: dict[str, set[int]] = {}
    for column_index in range(width):
        value = " ".join(
            str(row[column_index] or "").strip()
            for row in rows[header_start:header_end + 1]
            if column_index < len(row) and str(row[column_index] or "").strip()
        )
        forms = _header_text_forms(value)
        for role, pattern in _SEMANTIC_HEADER_ROLE_PATTERNS.items():
            if any(pattern.search(form) for form in forms):
                roles.setdefault(role, set()).add(column_index)
    return roles


def _semantic_column_map(
    source_rows: list[list[str]],
    destination_rows: list[list[str]],
) -> dict[int, int]:
    """Map source table columns to destination columns by unique header role."""
    source_roles = _header_role_columns(source_rows)
    destination_roles = _header_role_columns(destination_rows)
    mapping: dict[int, int] = {}
    for role, source_columns in source_roles.items():
        destination_columns = destination_roles.get(role) or set()
        if len(source_columns) == 1 and len(destination_columns) == 1:
            mapping[next(iter(source_columns))] = next(iter(destination_columns))
    return mapping


def _cross_page_header_info(
    rows: list[list[str]],
) -> tuple[int, tuple[str, ...], set[int], set[int], set[int]] | None:
    """Return a semantic header signature and local anchor indexes."""
    _start, header_end, date_columns, amount_columns, description_columns = _header_span(rows)
    if header_end < 0 or not date_columns or not amount_columns or not description_columns:
        return None
    roles = _header_role_columns(rows)
    if not roles.get("date") or not roles.get("description"):
        return None
    signature = tuple(
        f"{role}:{len(columns)}" for role, columns in sorted(roles.items())
    )
    return header_end, signature, date_columns, amount_columns, description_columns


def _normalized_cell_key(value: Any) -> str:
    return re.sub(
        r"\s+", " ", unicodedata.normalize("NFKC", str(value or "")).strip()
    ).casefold()


def _is_document_type_continuation(existing: Any, incoming: Any) -> bool:
    """Allow a document-type cell to continue only after an explicit trailing dash.

    On the Onyx ledger, a wrapped document type is printed as
    ``قيد يومية قيد يومية -`` followed by the city (for example ``الحديدة``)
    on the next visual line. This exception is intentionally narrow: the
    destination column must already be identified as document type, the prior
    value must end in a dash, and the incoming fragment must be Arabic text
    without date/amount/reference digits. Other conflicting columns still abort.
    """
    previous_text = unicodedata.normalize("NFKC", str(existing or "")).rstrip()
    incoming_text = unicodedata.normalize("NFKC", str(incoming or "")).strip()
    if not previous_text or not incoming_text:
        return False
    if not re.search(r"[-‐‑‒–—−]\s*$", previous_text):
        return False
    if not ARABIC_LETTERS.search(incoming_text):
        return False
    if _TABLE_DATE_RE.search(incoming_text) or _TABLE_AMOUNT_RE.search(incoming_text):
        return False
    if _NUMERIC_TOKEN_RE.search(incoming_text):
        return False
    return True


def _flatten_page_tables(page: dict[str, Any]) -> None:
    """Keep the page-level compatibility arrays aligned with table_data."""
    rows: list[list[str]] = []
    sources: list[list[dict[str, Any]]] = []
    for table_index, table in enumerate(page.get("table_data") or [], 1):
        if table_index > 1:
            rows.append([])
            sources.append([])
        rows.extend(table.get("rows") or [])
        sources.extend(table.get("row_sources") or [])
    page["rows"] = rows
    page["row_sources"] = sources


def _merge_page_boundary_continuations(
    pages: list[dict[str, Any]],
) -> tuple[list[str], set[str]]:
    """Attach a verified top-of-page text fragment to the prior page's last movement.

    This is deliberately stricter than ordinary within-table continuation merging:
    the page numbers, complete header, horizontal table geometry, source-row order,
    and both page-edge positions must agree. Non-description cells are copied only
    into empty cells (or accepted when they duplicate the existing value), so an
    unrelated reference/currency/location value can never be overwritten.
    """
    notes: list[str] = []
    suppressed_note_prefixes: set[str] = set()

    for previous_page, current_page in zip(pages, pages[1:]):
        try:
            previous_page_number = int(previous_page.get("page"))
            current_page_number = int(current_page.get("page"))
            previous_height = float(previous_page.get("_page_height") or 0)
            current_height = float(current_page.get("_page_height") or 0)
        except (TypeError, ValueError):
            continue
        if (
            current_page_number != previous_page_number + 1
            or previous_height <= 0
            or current_height <= 0
        ):
            continue

        previous_tables = previous_page.get("table_data") or []
        current_tables = current_page.get("table_data") or []
        if not previous_tables or not current_tables:
            continue
        previous_table = previous_tables[-1]
        current_table = current_tables[0]
        # Match the financial header semantically below. Physical column counts
        # are not stable when an ERP page exposes an extra blank cell.
        previous_rows = previous_table.get("rows") or []
        current_rows = current_table.get("rows") or []
        previous_sources = previous_table.get("row_sources") or []
        current_sources = current_table.get("row_sources") or []
        previous_warnings = previous_table.get("row_warnings") or []
        current_warnings = current_table.get("row_warnings") or []
        if (
            not previous_rows
            or not current_rows
            or len(previous_sources) != len(previous_rows)
            or len(current_sources) != len(current_rows)
        ):
            continue

        previous_header = _cross_page_header_info(previous_rows)
        current_header = _cross_page_header_info(current_rows)
        if not previous_header or not current_header:
            continue
        (
            previous_header_index,
            previous_signature,
            previous_date_columns,
            previous_amount_columns,
            previous_description_columns,
        ) = previous_header
        (
            current_header_index,
            current_signature,
            current_date_columns,
            current_amount_columns,
            current_description_columns,
        ) = current_header
        if previous_signature != current_signature:
            continue
        column_map = _semantic_column_map(current_rows, previous_rows)
        if not column_map:
            continue

        previous_table_bbox = previous_table.get("bbox") or []
        current_table_bbox = current_table.get("bbox") or []
        if len(previous_table_bbox) != 4 or len(current_table_bbox) != 4:
            continue
        try:
            same_horizontal_layout = (
                abs(float(previous_table_bbox[0]) - float(current_table_bbox[0])) <= 20
                and abs(float(previous_table_bbox[2]) - float(current_table_bbox[2])) <= 20
            )
        except (TypeError, ValueError):
            same_horizontal_layout = False
        if not same_horizontal_layout:
            continue

        # The previous page must end with a complete movement, not an orphan note.
        previous_last_index = max(
            (index for index, row in enumerate(previous_rows) if any(value.strip() for value in row)),
            default=-1,
        )
        if previous_last_index <= previous_header_index:
            continue
        previous_row = previous_rows[previous_last_index]
        if (
            not _row_has_anchor(previous_row, previous_date_columns)
            or not _row_has_anchor(previous_row, previous_amount_columns)
            or not _row_has_anchor(previous_row, previous_description_columns)
            or (
                previous_last_index < len(previous_warnings)
                and previous_warnings[previous_last_index] is not None
            )
        ):
            continue
        previous_group = previous_sources[previous_last_index]
        if not previous_group:
            continue
        previous_last_source = previous_group[-1]
        if (
            previous_last_source.get("page") != previous_page_number
            or previous_last_source.get("table") != previous_table.get("table_index")
        ):
            continue
        previous_source_bbox = previous_last_source.get("bbox") or []
        if len(previous_source_bbox) != 4:
            continue
        try:
            if float(previous_source_bbox[3]) < previous_height * 0.80:
                continue
        except (TypeError, ValueError):
            continue

        # Only leading text-only rows, immediately after the repeated header,
        # can qualify. A dated/amount-bearing row ends the candidate region.
        fragment_indices: list[int] = []
        expected_source_row: int | None = None
        header_sources = current_sources[current_header_index]
        if not header_sources:
            continue
        try:
            expected_source_row = int(header_sources[-1].get("row")) + 1
        except (TypeError, ValueError):
            continue

        for row_index in range(current_header_index + 1, len(current_rows)):
            row = current_rows[row_index]
            if _row_has_anchor(row, current_date_columns | current_amount_columns):
                break
            if not any(
                column_index < len(row) and row[column_index].strip()
                for column_index in current_description_columns
            ):
                break
            source_group = current_sources[row_index]
            if not source_group:
                fragment_indices = []
                break
            source_rows: list[int] = []
            valid_sources = True
            for source in source_group:
                try:
                    source_row = int(source.get("row"))
                    source_page = int(source.get("page"))
                except (TypeError, ValueError):
                    valid_sources = False
                    break
                if (
                    source_page != current_page_number
                    or source.get("table") != current_table.get("table_index")
                    or source_row != expected_source_row
                ):
                    valid_sources = False
                    break
                bbox = source.get("bbox") or []
                if len(bbox) != 4:
                    valid_sources = False
                    break
                try:
                    if float(bbox[1]) > current_height * 0.32:
                        valid_sources = False
                        break
                except (TypeError, ValueError):
                    valid_sources = False
                    break
                source_rows.append(source_row)
                expected_source_row += 1
            if not valid_sources:
                fragment_indices = []
                break
            fragment_indices.append(row_index)

        if not fragment_indices:
            continue
        # Usually another movement follows the fragment. A currency section can
        # instead end with an excluded printed total/closing balance block; allow
        # that terminal pattern while keeping all other no-following-row cases out.
        next_movement_index = fragment_indices[-1] + 1
        has_next_movement = any(
            _row_has_anchor(row, current_date_columns | current_amount_columns)
            for row in current_rows[next_movement_index:]
        )
        has_terminal_summary = any(
            str(item.get("reason") or "") in {"total", "subtotal", "closing_balance"}
            for item in (current_table.get("excluded_rows") or [])
        )
        if not has_next_movement and not has_terminal_summary:
            continue

        # Prepare a copy first. Conflicting values in any other column abort the
        # whole merge; no partial cell changes are allowed. One narrow exception
        # is a document-type cell whose previous value ends with a dash: on this
        # ledger the next page can contain its wrapped city suffix in that same
        # column (e.g. "الحديدة").
        previous_text_roles = _arabic_text_header_columns(previous_rows)
        merged_row = previous_row[:]
        target_width = max(len(merged_row), max(column_map.values(), default=-1) + 1)
        while len(merged_row) < target_width:
            merged_row.append("")
        safe_to_merge = True
        for fragment_index in fragment_indices:
            fragment_row = current_rows[fragment_index]
            for source_column_index, incoming_value in enumerate(fragment_row):
                incoming = _cell_text(incoming_value)
                if not incoming:
                    continue
                target_column_index = column_map.get(source_column_index)
                if target_column_index is None or target_column_index >= len(merged_row):
                    safe_to_merge = False
                    break
                existing = _cell_text(merged_row[target_column_index])
                if target_column_index in previous_description_columns:
                    if not existing:
                        merged_row[target_column_index] = incoming
                    elif _normalized_cell_key(existing) != _normalized_cell_key(incoming):
                        merged_row[target_column_index] = existing.rstrip() + "\n" + incoming
                elif existing and _normalized_cell_key(existing) != _normalized_cell_key(incoming):
                    if (
                        previous_text_roles.get(target_column_index) == "document_type"
                        and _is_document_type_continuation(existing, incoming)
                    ):
                        merged_row[target_column_index] = existing.rstrip() + "\n" + incoming
                    else:
                        safe_to_merge = False
                        break
                elif not existing:
                    merged_row[target_column_index] = incoming
            if not safe_to_merge:
                break
        if not safe_to_merge:
            conflict_note = (
                f"الصفحة {current_page_number}: وُجد نص في بداية الجدول قد يكون امتدادًا "
                f"لوصف الصفحة {previous_page_number}، لكن لم يُدمج بسبب تعارض قيمة في "
                "عمود آخر؛ حُفظ الصف مستقلاً للمراجعة دون تغيير أي قيمة."
            )
            for fragment_index in fragment_indices:
                if fragment_index < len(current_warnings):
                    warning = current_warnings[fragment_index]
                    if warning:
                        warning["continuation_reason"] = "page_boundary_other_column_conflict"
                        warning["message"] += (
                            " بدا امتدادًا من الصفحة السابقة، لكنه حُفظ مستقلاً لوجود "
                            "قيمة متعارضة في عمود آخر."
                        )
            current_page.setdefault("notes", []).append(conflict_note)
            notes.append(conflict_note)
            continue

        previous_rows[previous_last_index] = merged_row
        merged_source_group = list(previous_group)
        for fragment_index in fragment_indices:
            merged_source_group.extend(current_sources[fragment_index])
        previous_sources[previous_last_index] = merged_source_group
        if previous_last_index < len(previous_warnings) and previous_warnings[previous_last_index]:
            previous_warnings[previous_last_index]["source"] = merged_source_group

        removed_sources: list[dict[str, Any]] = []
        for fragment_index in fragment_indices:
            removed_sources.extend(current_sources[fragment_index])
        keep_indices = [
            index for index in range(len(current_rows))
            if index not in set(fragment_indices)
        ]
        current_table["rows"] = [current_rows[index] for index in keep_indices]
        current_table["row_sources"] = [current_sources[index] for index in keep_indices]
        if len(current_warnings) == len(current_rows):
            current_table["row_warnings"] = [current_warnings[index] for index in keep_indices]

        # The old incomplete-row notes are no longer accurate once the source
        # fragment has been attached to the complete movement.
        removed_source_row_numbers = [str(source.get("row")) for source in removed_sources]
        source_numbers = ", ".join(removed_source_row_numbers)
        current_table_index = current_table.get("table_index", 1)
        warning_prefix = (
            f"الصفحة {current_page_number}، الجدول {current_table_index}، "
            f"المصدر {source_numbers}:"
        )
        suppressed_note_prefixes.add(warning_prefix)
        current_page["notes"] = [
            note for note in current_page.get("notes") or []
            if not note.startswith(warning_prefix)
        ]

        _flatten_page_tables(previous_page)
        _flatten_page_tables(current_page)
        source_label = ", ".join(
            f"{source.get('page')}/{source.get('table')}/{source.get('row')}"
            for source in removed_sources
        )
        notes.append(
            f"الصفحة {current_page_number}: أُلحق امتداد وصف من المصدر {source_label} "
            f"بحركة الصفحة {previous_page_number} بعد تطابق رأس الجدول وموضع المصدر؛ "
            "حُفظت مراجع المصدرين والبيانات الموجودة في الأعمدة الأخرى."
        )
        current_page.setdefault("notes", []).append(notes[-1])

    return notes, suppressed_note_prefixes


def _review_warning_for_row(
    row: list[str],
    row_index: int,
    header_index: int,
    date_columns: set[int],
    amount_columns: set[int],
) -> dict[str, Any] | None:
    if row_index == header_index or not any(value.strip() for value in row):
        return None
    missing: list[str] = []
    if date_columns and not _row_has_anchor(row, date_columns):
        missing.append("التاريخ")
    if amount_columns and not _row_has_anchor(row, amount_columns):
        missing.append("المبلغ")
    if not missing:
        return None
    return {
        "reason": "incomplete_financial_fields",
        "missing_fields": missing,
        "message": "لم يُحذف الصف؛ تعذّر تحديد " + " و".join(missing) + " بوضوح.",
    }


def _row_bbox(table: Any, row_index: int, fallback: tuple[float, float, float, float]) -> list[float]:
    try:
        cells = table.rows[row_index].cells
        boxes = [cell for cell in cells if cell]
        if boxes:
            return [
                min(float(cell[0]) for cell in boxes),
                min(float(cell[1]) for cell in boxes),
                max(float(cell[2]) for cell in boxes),
                max(float(cell[3]) for cell in boxes),
            ]
    except (AttributeError, IndexError, TypeError, ValueError):
        pass
    return list(fallback)


def _text_in_table_heading_band(
    page: Any,
    box: tuple[float, float, float, float],
    previous_box: tuple[float, float, float, float] | None,
) -> str:
    try:
        words = page.extract_words() or []
    except Exception:
        return ""
    x0, top, x1, _bottom = box
    lower_bound = 0.0
    if previous_box:
        prev_x0, prev_top, prev_x1, prev_bottom = previous_box
        horizontally_overlaps = prev_x0 < x1 and prev_x1 > x0
        if horizontally_overlaps and prev_top < top - 3:
            lower_bound = prev_bottom
    heading_words = [
        word for word in words
        if float(word.get("bottom", word.get("top", 0)) or 0) <= top + 1.5
        and float(word.get("top", 0) or 0) >= lower_bound - 1.5
        and float(word.get("x1", word.get("x0", 0)) or 0) >= x0 - 8
        and float(word.get("x0", 0) or 0) <= x1 + 8
    ]
    heading_words.sort(key=lambda word: (float(word.get("top", 0) or 0), float(word.get("x0", 0) or 0)))

    lines: list[dict[str, Any]] = []
    for word in heading_words:
        word_top = float(word.get("top", 0) or 0)
        line = lines[-1] if lines and abs(word_top - lines[-1]["top"]) <= 3.0 else None
        if line is None:
            lines.append({"top": word_top, "words": [word]})
        else:
            line["words"].append(word)
    return "\n".join(
        " ".join(str(word.get("text") or "") for word in sorted(line["words"], key=lambda item: float(item.get("x0", 0) or 0))).strip()
        for line in lines
    ).strip()


def _currency_heading_is_explicit(text: str) -> bool:
    return bool(re.search(
        r"(?<![A-Z0-9])(?:SAR|S\.?\s*R\.?|SR|YER|Y\.?\s*R\.?|USD|AED|EUR|GBP|EGP|KWD)(?![A-Z0-9])|"
        r"ريال|دولار|درهم|يورو|جنيه|دينار|ر\.?\s*[سي]\.?|[$€£]",
        text,
        re.I,
    ))


def _continuation_profile(
    table: Any,
    rows: list[list[str]],
    page_width: float,
) -> dict[str, Any] | None:
    """Build a stable table geometry profile, even when header cells are merged.

    ``pdfplumber`` exposes the text header as logical columns, but the physical
    header row may contain merged cells (for example, grouped currency headings).
    In that case, derive the x-edges from the most frequently repeated body-row
    grid rather than assuming the final logical header row has one cell per column.
    A tied set of different grids is intentionally rejected instead of guessed.
    """
    header_start, header_index, *_ = _header_span(rows)
    if header_index < 0 or page_width <= 0:
        return None
    width = max((len(row) for row in rows[header_start:header_index + 1]), default=0)
    if width < 2:
        return None
    header = tuple(
        re.sub(
            r"\s+", " ",
            " ".join(
                str(row[column_index] or "").strip()
                for row in rows[header_start:header_index + 1]
                if column_index < len(row) and str(row[column_index] or "").strip()
            ),
        ).strip().casefold()
        for column_index in range(width)
    )

    try:
        geometry_candidates: dict[
            tuple[tuple[float, float], ...], list[tuple[tuple[float, float], ...]]
        ] = {}
        for physical_row in table.rows:
            cells = [cell for cell in physical_row.cells if cell]
            boxes = sorted(
                (float(cell[0]), float(cell[2]))
                for cell in cells
            )
            if len(boxes) != width:
                continue
            if any(right <= left for left, right in boxes):
                continue
            # Quantize to 0.1% of page width for grouping; the final cross-page
            # comparison still applies the stricter existing 3.5% tolerance.
            normalized = tuple(
                (left / page_width, right / page_width)
                for left, right in boxes
            )
            key = tuple(
                (round(left, 3), round(right, 3))
                for left, right in normalized
            )
            geometry_candidates.setdefault(key, []).append(normalized)
    except (AttributeError, IndexError, TypeError, ValueError):
        return None

    if not geometry_candidates:
        return None
    highest_frequency = max(len(candidates) for candidates in geometry_candidates.values())
    winners = [
        candidates
        for candidates in geometry_candidates.values()
        if len(candidates) == highest_frequency
    ]
    if len(winners) != 1:
        return None

    # The median coordinates damp tiny extraction jitter between repeated rows.
    winning_candidates = winners[0]
    columns = tuple(
        (
            statistics.median(candidate[index][0] for candidate in winning_candidates),
            statistics.median(candidate[index][1] for candidate in winning_candidates),
        )
        for index in range(width)
    )
    return {
        "header": header,
        "columns": columns,
        "bbox": tuple(float(value) for value in table.bbox),
    }


def _is_table_continuation(
    previous: dict[str, Any] | None,
    current: dict[str, Any] | None,
    page_height: float,
    page_heading: str,
    table_heading: str,
) -> bool:
    if not previous or not current or page_height <= 0:
        return False
    if (
        page_heading.strip()
        and not _is_header_row([page_heading])
    ) or (
        table_heading.strip()
        and not _is_header_row([table_heading])
    ):
        return False
    previous_bbox = previous["bbox"]
    current_bbox = current["bbox"]
    if previous_bbox[3] < page_height * 0.68 or current_bbox[1] > page_height * 0.32:
        return False
    if previous["header"] != current["header"]:
        return False
    if len(previous["columns"]) != len(current["columns"]):
        return False
    if any(
        abs(previous_edge - current_edge) > 0.035
        for previous_column, current_column in zip(previous["columns"], current["columns"])
        for previous_edge, current_edge in zip(previous_column, current_column)
    ):
        return False
    return (
        abs(previous_bbox[0] - current_bbox[0]) <= 20
        and abs(previous_bbox[2] - current_bbox[2]) <= 20
    )


def _header_profile(rows: list[list[str]]) -> tuple[set[str], set[int]]:
    best_roles: set[str] = set()
    description_columns: set[int] = set()
    header_start, header_end, *_ = _header_span(rows)
    if header_end >= 0:
        header_rows = rows[header_start:header_end + 1]
        width = max((len(row) for row in header_rows), default=0)
        combined = [
            " ".join(
                str(row[column_index] or "").strip()
                for row in header_rows
                if column_index < len(row) and str(row[column_index] or "").strip()
            )
            for column_index in range(width)
        ]
        for column_index, value in enumerate(combined):
            forms = _header_text_forms(value)
            for role, pattern in _HEADER_ROLE_PATTERNS.items():
                if any(pattern.search(form) for form in forms):
                    best_roles.add(role)
                    if role == "description":
                        description_columns.add(column_index)
        if best_roles:
            return best_roles, description_columns

    # Preserve the broader legacy scan for non-financial tables that may still
    # be useful as candidates to the fallback reader.
    for row in rows[:12]:
        roles: set[str] = set()
        row_description_columns: set[int] = set()
        for column_index, value in enumerate(row):
            forms = _header_text_forms(value)
            for role, pattern in _HEADER_ROLE_PATTERNS.items():
                if any(pattern.search(form) for form in forms):
                    roles.add(role)
                    if role == "description":
                        row_description_columns.add(column_index)
        if len(roles) > len(best_roles):
            best_roles = roles
            description_columns = row_description_columns
    return best_roles, description_columns


def _tables_score(
    tables: list[list[list[str]]],
    table_objects: list[tuple[Any, Any]] | None = None,
    page_width: float = 0.0,
    page_height: float = 0.0,
) -> float:
    """Prefer tables with coherent financial structure over extra text rows."""
    score = 0.0
    for table_index, rows in enumerate(tables):
        if len(rows) < 2:
            continue
        width = max((len(row) for row in rows), default=0)
        if width < 2:
            continue

        header_roles, description_columns = _header_profile(rows)
        date_rows: list[list[int]] = []
        amount_column_counts: dict[int, int] = {}
        financial_rows = 0
        multiline_descriptions = 0
        for row in rows:
            row_date_columns = [
                index for index, value in enumerate(row)
                if _TABLE_DATE_RE.search(value)
            ]
            row_amount_columns = [
                index for index, value in enumerate(row)
                if _TABLE_AMOUNT_RE.search(value)
            ]
            if row_date_columns:
                date_rows.append(row_date_columns)
            if row_date_columns and row_amount_columns:
                financial_rows += 1
                description_cells = (
                    [row[index] for index in description_columns if index < len(row)]
                    if description_columns else row
                )
                if any("\n" in value for value in description_cells):
                    multiline_descriptions += 1
            for column_index in row_amount_columns:
                amount_column_counts[column_index] = (
                    amount_column_counts.get(column_index, 0) + 1
                )

        financial_ratio = financial_rows / len(rows)
        date_column_counts = {
            column_index: sum(
                column_index in row_columns for row_columns in date_rows
            )
            for column_index in range(width)
        }
        date_consistency = (
            max(date_column_counts.values(), default=0) / len(date_rows)
            if date_rows else 0.0
        )
        amount_count = sum(amount_column_counts.values())
        amount_consistency = (
            sum(sorted(amount_column_counts.values(), reverse=True)[:3]) / amount_count
            if amount_count else 0.0
        )
        multiline_ratio = (
            multiline_descriptions / financial_rows if financial_rows else 0.0
        )

        geometry_deviations: list[float] = []
        table = (
            table_objects[table_index][0]
            if table_objects and table_index < len(table_objects)
            else None
        )
        if table is not None and page_width > 0:
            for column_index in range(width):
                edges = [
                    (float(row.cells[column_index][0]), float(row.cells[column_index][2]))
                    for row in table.rows
                    if column_index < len(row.cells) and row.cells[column_index]
                ]
                if len(edges) < 2:
                    continue
                median_left = statistics.median(edge[0] for edge in edges)
                median_right = statistics.median(edge[1] for edge in edges)
                geometry_deviations.append(
                    statistics.mean(
                        (abs(left - median_left) + abs(right - median_right)) / 2
                        for left, right in edges
                    ) / page_width
                )
        geometry_consistency = (
            max(0.0, 1.0 - statistics.mean(geometry_deviations) / 0.03)
            if geometry_deviations else 0.0
        )

        populated_columns = [
            sum(bool(row[index].strip()) for row in rows if index < len(row)) / len(rows)
            for index in range(width)
        ]
        sparse_column_score = 1.0 - (
            sum(population < 0.03 for population in populated_columns) / width
        )

        boundary_score = 0.0
        if table is not None and page_height > 0:
            top_margin = max(0.0, float(table.bbox[1])) / page_height
            bottom_margin = max(0.0, page_height - float(table.bbox[3])) / page_height
            boundary_score = min(top_margin / 0.1, 1.0) * min(
                bottom_margin / 0.06, 1.0
            )

        score += (
            financial_rows * 4
            + financial_ratio * 70
            + len(header_roles) * 12
            + date_consistency * 22
            + amount_consistency * 18
            + multiline_ratio * 28
            + geometry_consistency * 18
            + boundary_score * 20
            + sparse_column_score * 12
        )
    return score



def _extract_heading_text(page: Any, table_boxes: list[tuple[float, float, float, float]]) -> str:
    """Read only text positioned above the first detected table."""
    try:
        words = page.extract_words() or []
    except Exception:
        return ""
    if not words:
        return ""

    if table_boxes:
        cutoff = min(float(box[1]) for box in table_boxes)
    else:
        # No reliable table box: use the upper 35% as a conservative heading area.
        cutoff = float(getattr(page, "height", 0) or 0) * 0.35

    heading_words = [
        word for word in words
        if float(word.get("bottom", word.get("top", 0)) or 0) <= cutoff + 1.5
    ]
    heading_words.sort(key=lambda word: (float(word.get("top", 0) or 0), float(word.get("x0", 0) or 0)))

    lines: list[dict[str, Any]] = []
    for word in heading_words:
        top = float(word.get("top", 0) or 0)
        line = lines[-1] if lines and abs(top - lines[-1]["top"]) <= 3.0 else None
        if line is None:
            lines.append({"top": top, "words": [word]})
        else:
            line["words"].append(word)

    return "\n".join(
        " ".join(str(word.get("text") or "") for word in sorted(line["words"], key=lambda item: float(item.get("x0", 0) or 0))).strip()
        for line in lines
    ).strip()

def extract_pdfplumber(payload: dict[str, Any]) -> dict[str, Any]:
    """Extract digital tables directly from a PDF file using pdfplumber."""
    try:
        import pdfplumber
    except Exception as error:  # pragma: no cover - runtime dependency
        raise RuntimeError(
            "تعذّر تحميل pdfplumber داخل المتصفح. تحقق من الاتصال ثم أعد المحاولة."
        ) from error

    path = str(payload.get("path") or "")
    if not path:
        raise ValueError("مسار ملف PDF المؤقت غير محدد.")
    direction = str(payload.get("direction") or "auto").lower()
    if direction not in {"auto", "rtl", "ltr"}:
        direction = "auto"

    strategies = [
        (
            "lines",
            {
                "vertical_strategy": "lines",
                "horizontal_strategy": "lines",
                "snap_tolerance": 3,
                "join_tolerance": 3,
                "intersection_tolerance": 3,
                "edge_min_length": 3,
            },
        ),
        (
            "lines_strict",
            {
                "vertical_strategy": "lines_strict",
                "horizontal_strategy": "lines_strict",
                "snap_tolerance": 3,
                "join_tolerance": 3,
                "intersection_tolerance": 3,
                "edge_min_length": 3,
            },
        ),
        (
            "text",
            {
                "vertical_strategy": "text",
                "horizontal_strategy": "text",
                "min_words_vertical": 2,
                "min_words_horizontal": 1,
                "text_x_tolerance": 2,
                "text_y_tolerance": 3,
                "snap_tolerance": 3,
                "join_tolerance": 3,
            },
        ),
    ]

    page_results: list[dict[str, Any]] = []
    all_notes: list[str] = []
    total_tables = 0
    previous_page_profiles: list[dict[str, Any] | None] = []

    with pdfplumber.open(path, unicode_norm="NFKC", raise_unicode_errors=False) as pdf:
        if len(pdf.pages) > 300:
            raise ValueError("عدد الصفحات يتجاوز الحد المسموح لمحرك pdfplumber (300 صفحة).")

        for page_index, page in enumerate(pdf.pages, 1):
            try:
                page_text = page.extract_text() or ""
            except Exception:
                page_text = ""
            rtl = _is_rtl(page_text, direction)
            best_tables: list[list[list[str]]] = []
            best_strategy = "none"
            best_score = 0.0
            best_boxes: list[tuple[float, float, float, float]] = []
            best_table_objects: list[Any] = []
            strategy_errors: list[str] = []
            visual_tables: set[int] = set()

            for strategy_name, settings in strategies:
                try:
                    found_tables = page.find_tables(table_settings=settings) or []
                    cleaned = []
                    boxes = []
                    table_objects = []
                    for table in found_tables:
                        try:
                            raw_rows = table.extract()
                            rebuilt = _rebuild_visual_order_rows(page, table, raw_rows)
                            if rebuilt is not None:
                                raw_rows = _drop_spacer_columns(rebuilt)
                                visual_tables.add(id(table))
                            rows = _clean_table(raw_rows)
                        except Exception:
                            continue
                        if len(rows) >= 2 and max((len(row) for row in rows), default=0) >= 2:
                            cleaned.append(rows)
                            boxes.append(tuple(float(value) for value in table.bbox))
                            table_objects.append((table, raw_rows))
                    score = _tables_score(
                        cleaned,
                        table_objects,
                        float(page.width),
                        float(page.height),
                    )
                    # Keep an earlier ruled strategy when text only scores marginally
                    # higher; text must offer a materially better table to replace it.
                    if score > best_score * 1.05:
                        best_score = score
                        best_tables = cleaned
                        best_boxes = boxes
                        best_table_objects = table_objects
                        best_strategy = strategy_name
                except Exception as error:
                    strategy_errors.append(
                        f"{strategy_name}: {type(error).__name__}"
                    )

            page_rows: list[list[str]] = []
            page_row_sources: list[list[dict[str, Any]]] = []
            page_table_data: list[dict[str, Any]] = []
            page_table_profiles: list[dict[str, Any] | None] = []
            page_excluded_rows: list[dict[str, Any]] = []
            notes: list[str] = []
            page_words: list[dict[str, Any]] | None = None
            page_chars: list[dict[str, Any]] | None = None
            ordered_tables = sorted(
                zip(best_tables, best_boxes, best_table_objects),
                key=lambda item: (item[1][1], item[1][0]),
            )
            for table_index, (rows, box, table_and_rows) in enumerate(ordered_tables, 1):
                table, raw_rows = table_and_rows
                cleaned_source_indexes = [
                    index for index, raw_row in enumerate(raw_rows or [])
                    if isinstance(raw_row, (list, tuple))
                    and any(_cell_text(value) for value in raw_row)
                ]
                row_sources = [
                    {
                        "page": page_index,
                        "table": table_index,
                        "row": source_index + 1,
                        "bbox": _row_bbox(table, source_index, box),
                    }
                    for source_index in cleaned_source_indexes
                ]
                table_rows: list[list[str]] = []
                source_records: list[dict[str, Any]] = []
                excluded_rows: list[dict[str, Any]] = []
                _header_index, date_columns, _amount_columns, _description_columns = _header_columns(rows)
                for row_index, row in enumerate(rows):
                    reason = _summary_reason(row, date_columns)
                    if reason:
                        source = row_sources[row_index] if row_index < len(row_sources) else {
                            "page": page_index, "table": table_index, "row": row_index + 1,
                            "bbox": list(box),
                        }
                        excluded = {
                            "row": list(reversed(row)) if rtl else row[:],
                            "reason": reason,
                            "classification": "explicit_summary_label",
                            "source": source,
                        }
                        excluded_rows.append(excluded)
                        page_excluded_rows.append(excluded)
                        if len(notes) < 100:
                            notes.append(
                                f"الصفحة {page_index}، الجدول {table_index}، الصف {source['row']}: "
                                f"استُبعد صف «{' '.join(row)}» من الحركات وصُنّف {reason}؛ "
                                "حُفظ الصف ومصدره للمراجعة."
                            )
                        continue
                    table_rows.append(row)
                    if row_index < len(row_sources):
                        source_records.append(row_sources[row_index])

                if id(table) in visual_tables:
                    text_corrections = []  # already rebuilt cell by cell
                else:
                    table_rows, text_corrections, page_words, page_chars = _normalize_arabic_table_text(
                        page,
                        table,
                        source_records,
                        table_rows,
                        rows,
                        page_words,
                        page_chars,
                    )
                table_rows, table_row_sources, unmerged_continuations = _merge_continuation_rows(
                    table_rows,
                    source_records,
                )

                logical_rows = [
                    list(reversed(row)) if rtl else row[:]
                    for row in table_rows
                ]
                table_row_sources = [
                    [
                        dict(source, logical_row=logical_index + 1)
                        for source in source_group
                    ]
                    for logical_index, source_group in enumerate(table_row_sources)
                ]
                row_header, row_date_columns, row_amount_columns, _ = _header_columns(table_rows)
                row_warnings: list[dict[str, Any] | None] = []
                for row_index, row in enumerate(table_rows):
                    warning = _review_warning_for_row(
                        row, row_index, row_header, row_date_columns, row_amount_columns
                    )
                    continuation_reason = unmerged_continuations.get(row_index)
                    if continuation_reason:
                        if continuation_reason == "description_column_unknown":
                            continuation_message = (
                                "بدا السطر كمتابعة محتملة، لكن لم يُدمج لعدم وجود عمود وصف صريح في رأس الجدول."
                            )
                        elif continuation_reason == "source_discontinuity":
                            continuation_message = (
                                "بدا السطر كمتابعة محتملة، لكن لم يُدمج لأن مصدره لا يلي مصدر السطر السابق مباشرة في الصفحة والجدول؛ حُفظ مستقلاً لتجنب ربط نص بسجل غير مؤكد."
                            )
                        else:
                            continuation_message = (
                                "بدا السطر كمتابعة محتملة، لكن حُفظ مستقلاً لوجود بيانات في عمود غير الوصف."
                            )
                        if warning:
                            warning["continuation_reason"] = continuation_reason
                            warning["message"] += " " + continuation_message
                        else:
                            warning = {
                                "reason": "possible_continuation_not_merged",
                                "continuation_reason": continuation_reason,
                                "message": continuation_message,
                            }
                    if warning:
                        warning["row"] = row_index + 1
                        warning["source"] = (
                            table_row_sources[row_index]
                            if row_index < len(table_row_sources) else []
                        )
                        if len(notes) < 100:
                            source_rows = ", ".join(
                                str(source.get("row"))
                                for source in warning["source"]
                                if source.get("row") is not None
                            )
                            notes.append(
                                f"الصفحة {page_index}، الجدول {table_index}، المصدر {source_rows or row_index + 1}: "
                                f"{warning['message']} حُفظ الصف للمراجعة."
                            )
                    row_warnings.append(warning)
                table_heading = _text_in_table_heading_band(
                    page,
                    box,
                    ordered_tables[table_index - 2][1] if table_index > 1 else None,
                )
                if id(table) in visual_tables:
                    # These statements print the currency in a banner row
                    # inside the ruled table rather than above it.
                    banner = next(
                        (cell for row in rows[:3] for cell in row if "العملة" in cell), ""
                    )
                    if banner:
                        table_heading = banner
                table_profile = _continuation_profile(table, rows, float(page.width))
                page_table_profiles.append(table_profile)
                table_currency_scope = (
                    "table"
                    if _currency_heading_is_explicit(table_heading)
                    else None
                )
                page_table_data.append(
                    {
                        "table_index": table_index,
                        "bbox": list(box),
                        "heading_text": table_heading,
                        **({"currency_scope": table_currency_scope} if table_currency_scope else {}),
                        "rows": logical_rows,
                        "row_sources": table_row_sources,
                        "row_warnings": row_warnings,
                        "excluded_rows": excluded_rows,
                        "strategy": best_strategy,
                        "_boundary_profile": table_profile,
                        **({"text_corrections": text_corrections} if text_corrections else {}),
                    }
                )
                if table_index > 1:
                    page_rows.append([])
                    page_row_sources.append([])
                page_rows.extend(logical_rows)
                page_row_sources.extend(table_row_sources)

            page_heading = _extract_heading_text(page, best_boxes)
            if (
                page_table_profiles
                and previous_page_profiles
                and _is_table_continuation(
                    previous_page_profiles[-1],
                    page_table_profiles[0],
                    float(page.height),
                    page_heading,
                    str(page_table_data[0].get("heading_text") or ""),
                )
            ):
                page_table_data[0]["continues_previous_table"] = True
            previous_page_profiles = page_table_profiles

            total_tables += len(best_tables)
            if not page_rows:
                if not page_text.strip():
                    note = (
                        f"الصفحة {page_index}: لا توجد طبقة نص قابلة للاستخراج؛ "
                        "ستُترك لمسار OCR الحالي."
                    )
                else:
                    note = (
                        f"الصفحة {page_index}: لم يعثر pdfplumber على جدول واضح؛ "
                        "سيُستخدم محرك الموقع الحالي لهذه الصفحة."
                    )
                if strategy_errors:
                    note += " تعذّر بعض أنماط القراءة: " + "، ".join(strategy_errors[:2])
                all_notes.append(note)
            all_notes.extend(notes)

            page_results.append(
                {
                    "page": page_index,
                    "_page_height": float(page.height),
                    "rows": page_rows,
                    "tables": len(best_tables),
                    "table_data": page_table_data,
                    "row_sources": page_row_sources,
                    "excluded_rows": page_excluded_rows,
                    "strategy": best_strategy,
                    "rtl": rtl,
                    "has_text": bool(page_text.strip()),
                    "heading_text": page_heading,
                    "notes": notes,
                }
            )

    page_boundary_notes, suppressed_note_prefixes = _merge_page_boundary_continuations(
        page_results
    )
    if suppressed_note_prefixes:
        all_notes = [
            note for note in all_notes
            if not any(note.startswith(prefix) for prefix in suppressed_note_prefixes)
        ]
    all_notes.extend(page_boundary_notes)
    for page_result in page_results:
        page_result.pop("_page_height", None)
        for table_result in page_result.get("table_data") or []:
            table_result.pop("_boundary_profile", None)

    all_text_rtl = direction == "rtl" or (
        direction == "auto"
        and any(page["rtl"] for page in page_results)
    )
    if direction == "ltr":
        all_text_rtl = False

    return {
        "engine": "pdfplumber",
        "page_count": len(page_results),
        "tables": total_tables,
        "rtl": all_text_rtl,
        "pages": page_results,
        "notes": all_notes,
        "pdfplumber_version": getattr(pdfplumber, "__version__", "unknown"),
    }

