"""Optional Camelot 2.2 table extractor for text-based PDF pages.

The browser worker invokes this adapter only when pdfplumber cannot build a
usable table. It runs Camelot's text-only network/stream parsers; image-only
pages remain with the existing local OCR/AI paths.
"""
from __future__ import annotations

import math
import re
from collections import defaultdict
from typing import Any

ARABIC_RE = re.compile(r"[\u0600-\u06ff\u0750-\u077f\ufb50-\ufdff\ufe70-\ufeff]")
LATIN_RE = re.compile(r"[A-Za-z]")


def _cell_text(value: Any) -> str:
    if value is None:
        return ""
    try:
        if isinstance(value, float) and math.isnan(value):
            return ""
    except (TypeError, ValueError):
        pass
    text = str(value).replace("\u00a0", " ")
    if text.strip().lower() in {"nan", "none"}:
        return ""
    return re.sub(r"\s+", " ", text).strip()


def _table_rows(table: Any) -> list[list[str]]:
    frame = getattr(table, "df", None)
    if frame is None:
        return []
    try:
        raw_rows = frame.values.tolist()
    except Exception:
        return []
    rows: list[list[str]] = []
    for raw in raw_rows:
        row = [_cell_text(value) for value in raw]
        if any(row):
            rows.append(row)
    return rows


def _structure_score(rows: list[list[str]]) -> float:
    if len(rows) < 2:
        return 0.0
    width = max((len(row) for row in rows), default=0)
    if width < 2:
        return 0.0
    populated = [sum(bool(cell) for cell in row) for row in rows]
    useful_rows = sum(count >= 2 for count in populated)
    consistent_rows = sum(count >= max(2, width - 1) for count in populated)
    density = sum(populated) / max(1, len(rows) * width)
    return max(
        0.0,
        min(
            1.0,
            0.40 * useful_rows / len(rows)
            + 0.35 * consistent_rows / len(rows)
            + 0.25 * density,
        ),
    )


def _native_confidence(table: Any) -> float:
    try:
        value = float(getattr(table, "confidence"))
    except (AttributeError, TypeError, ValueError):
        value = 0.0
    try:
        report = getattr(table, "parsing_report", {}) or {}
    except Exception:
        report = {}
    if not value:
        try:
            value = float(report.get("confidence") or 0.0)
        except (TypeError, ValueError):
            value = 0.0
    if not value:
        try:
            accuracy = float(report.get("accuracy") or 0.0)
            whitespace = float(report.get("whitespace") or 100.0)
            value = (accuracy / 100.0) * (1.0 - whitespace / 100.0)
        except (TypeError, ValueError):
            value = 0.0
    if value > 1.0:
        value /= 100.0
    return max(0.0, min(1.0, value))

def _page_number(table: Any) -> int:
    value = getattr(table, "page", None)
    if value is None:
        try:
            value = (getattr(table, "parsing_report", {}) or {}).get("page")
        except Exception:
            value = None
    try:
        return int(value)
    except (TypeError, ValueError):
        return 0


def _is_rtl(rows: list[list[str]], direction: str) -> bool:
    if direction == "rtl":
        return True
    if direction == "ltr":
        return False
    text = " ".join(cell for row in rows for cell in row)
    return len(ARABIC_RE.findall(text)) > max(
        0, len(LATIN_RE.findall(text)) * 0.4
    )


def _candidate_for_flavor(
    tables: list[tuple[list[list[str]], float]], flavor: str
) -> dict[str, Any] | None:
    if not tables:
        return None
    rows: list[list[str]] = []
    weighted_confidence = 0.0
    total_weight = 0
    accepted_tables = 0
    for table_rows, confidence in tables:
        if len(table_rows) < 2 or max((len(row) for row in table_rows), default=0) < 2:
            continue
        if rows and any(any(cell for cell in row) for row in rows[-1:]):
            rows.append([])
        rows.extend(table_rows)
        weight = max(1, len(table_rows))
        weighted_confidence += confidence * weight
        total_weight += weight
        accepted_tables += 1
    if not rows:
        return None
    structure = _structure_score(rows)
    native = weighted_confidence / max(1, total_weight)
    return {
        "rows": rows,
        "tables": accepted_tables,
        "strategy": flavor,
        "confidence": round(native, 4),
        "structure_score": round(structure, 4),
        "quality": round(0.65 * native + 0.35 * structure, 4),
    }


def extract_camelot(payload: dict[str, Any]) -> dict[str, Any]:
    """Run Camelot's network/stream parsers on selected one-based pages."""
    try:
        import camelot
    except Exception as error:  # pragma: no cover - browser runtime dependency
        raise RuntimeError(
            "تعذّر تشغيل Camelot داخل المتصفح؛ سيستمر التحويل بالمحركات المحلية الأخرى."
        ) from error

    path = str(payload.get("path") or "")
    if not path:
        raise ValueError("مسار ملف PDF غير محدد لمحرك Camelot.")

    page_numbers: list[int] = []
    for value in payload.get("pages") or []:
        try:
            page_no = int(value)
        except (TypeError, ValueError):
            continue
        if 1 <= page_no <= 300 and page_no not in page_numbers:
            page_numbers.append(page_no)
    page_numbers.sort()
    if not page_numbers:
        return {
            "engine": "camelot",
            "version": getattr(camelot, "__version__", "unknown"),
            "pages": [],
            "notes": [],
        }

    direction = str(payload.get("direction") or "auto").lower()
    if direction not in {"auto", "rtl", "ltr"}:
        direction = "auto"

    requested = set(page_numbers)
    candidates: dict[int, dict[str, list[tuple[list[list[str]], float]]]] = defaultdict(
        lambda: defaultdict(list)
    )
    notes: list[str] = []
    page_spec = ",".join(str(page) for page in page_numbers)

    # Both methods read the PDF text layer and do not require page rasterization.
    for flavor in ("network", "stream"):
        try:
            found = camelot.read_pdf(
                path,
                pages=page_spec,
                flavor=flavor,
                suppress_stdout=True,
                parallel=False,
            )
        except Exception as error:
            notes.append(f"تعذّر مسار Camelot ({flavor}): {type(error).__name__}.")
            continue

        for table in found:
            page_no = _page_number(table)
            if page_no not in requested:
                continue
            rows = _table_rows(table)
            if len(rows) < 2 or max((len(row) for row in rows), default=0) < 2:
                continue
            candidates[page_no][flavor].append((rows, _native_confidence(table)))

    page_results: list[dict[str, Any]] = []
    for page_no in page_numbers:
        choices = []
        for flavor in ("network", "stream"):
            candidate = _candidate_for_flavor(
                candidates[page_no].get(flavor, []), flavor
            )
            if candidate:
                choices.append(candidate)
        if not choices:
            continue

        best = max(choices, key=lambda item: (item["quality"], len(item["rows"])))
        rows = [row[:] for row in best["rows"]]
        rtl = _is_rtl(rows, direction)
        if rtl:
            rows = [list(reversed(row)) for row in rows]

        page_results.append(
            {
                "page": page_no,
                "rows": rows,
                "tables": best["tables"],
                "strategy": best["strategy"],
                "rtl": rtl,
                "has_text": True,
                "heading_text": "",
                "confidence": best["confidence"],
                "structure_score": best["structure_score"],
                "quality": best["quality"],
                "source": "camelot",
            }
        )
        if best["confidence"] < 0.55:
            notes.append(
                f"الصفحة {page_no}: ثقة Camelot منخفضة نسبياً؛ راجع الخلايا والأرقام."
            )

    return {
        "engine": "camelot",
        "version": getattr(camelot, "__version__", "unknown"),
        "page_count": len(page_numbers),
        "pages": page_results,
        "notes": notes,
    }
