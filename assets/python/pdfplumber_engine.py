"""Direct PDF table extraction with pdfplumber, executed locally in Pyodide.

The caller supplies a temporary in-memory filesystem path. No PDF bytes leave
the browser. The function tries line-based and text-based table strategies and
returns page-level tables so the UI can fall back per page to its existing
PDF.js/OCR pipeline when a page has no usable text table.
"""
from __future__ import annotations

import re
from typing import Any


ARABIC_CHARS = re.compile(r"[\u0600-\u06ff\u0750-\u077f\ufb50-\ufdff\ufe70-\ufeff]")
LATIN_CHARS = re.compile(r"[A-Za-z]")


def _cell_text(value: Any) -> str:
    if value is None:
        return ""
    text = str(value).replace("\u00a0", " ")
    return re.sub(r"\s+", " ", text).strip()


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


def _tables_score(tables: list[list[list[str]]]) -> float:
    score = 0.0
    for rows in tables:
        if len(rows) < 2:
            continue
        width = max((len(row) for row in rows), default=0)
        if width < 2:
            continue
        filled = [sum(bool(cell) for cell in row) for row in rows]
        useful_rows = sum(count >= 2 for count in filled)
        useful_cells = sum(filled)
        consistent_rows = sum(count >= max(2, width - 1) for count in filled)
        score += useful_cells * 2 + useful_rows * 4 + consistent_rows * 3 + width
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
            strategy_errors: list[str] = []

            for strategy_name, settings in strategies:
                try:
                    found_tables = page.find_tables(table_settings=settings) or []
                    cleaned = []
                    boxes = []
                    for table in found_tables:
                        try:
                            rows = _clean_table(table.extract())
                        except Exception:
                            continue
                        if len(rows) >= 2 and max((len(row) for row in rows), default=0) >= 2:
                            cleaned.append(rows)
                            boxes.append(tuple(float(value) for value in table.bbox))
                    score = _tables_score(cleaned)
                    # Earlier strategies win exact ties: ruled lines are preferred
                    # when they provide the same amount of usable structure.
                    if score > best_score:
                        best_score = score
                        best_tables = cleaned
                        best_boxes = boxes
                        best_strategy = strategy_name
                except Exception as error:
                    strategy_errors.append(
                        f"{strategy_name}: {type(error).__name__}"
                    )

            page_rows: list[list[str]] = []
            for table_index, rows in enumerate(best_tables):
                if table_index:
                    page_rows.append([])
                for row in rows:
                    logical_row = list(reversed(row)) if rtl else list(row)
                    page_rows.append(logical_row)

            total_tables += len(best_tables)
            note = None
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

            page_results.append(
                {
                    "page": page_index,
                    "rows": page_rows,
                    "tables": len(best_tables),
                    "strategy": best_strategy,
                    "rtl": rtl,
                    "has_text": bool(page_text.strip()),
                    "heading_text": _extract_heading_text(page, best_boxes),
                }
            )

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
