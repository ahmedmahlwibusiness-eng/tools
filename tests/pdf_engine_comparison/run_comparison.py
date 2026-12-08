#!/usr/bin/env python3
"""Synthetic Arabic PDF table comparison; never uses real financial records."""

from __future__ import annotations

import argparse
import json
import re
import sys
import unicodedata
from pathlib import Path
from typing import Any

import arabic_reshaper
import camelot
import pdfplumber
from bidi.algorithm import get_display
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas


ROOT = Path(__file__).resolve().parents[2]
DEFAULT_PDF = ROOT / "artifacts" / "synthetic-arabic-ledger.pdf"
DEFAULT_REPORT = ROOT / "reports" / "pdf-engine-comparison.json"

EXPECTED_ACCOUNTS = [
    "100100",
    "100200",
    "100300",
    "100400",
    "100500",
    "100600",
]
EXPECTED_AMOUNTS = [
    "1250.00",
    "175000.00",
    "875.50",
    "528902.50",
    "1308.22",
    "183150.00",
]
EXPECTED_LAYOUT = {
    "100100": ("USD", "1250.00", ""),
    "100200": ("YER", "", "175000.00"),
    "100300": ("USD", "", "875.50"),
    "100400": ("YER", "528902.50", ""),
    "100500": ("USD", "1308.22", ""),
    "100600": ("YER", "", "183150.00"),
}

RECORDS = [
    ["100100", "توريد حديد تسليح", "USD", "1,250.00", ""],
    ["100200", "مصروف نقل محلي", "YER", "", "175,000.00"],
    ["100300", "دفعة مورد مواد خام", "USD", "", "875.50"],
    ["100400", "رسوم تخليص جمركي", "YER", "528,902.50", ""],
    ["100500", "مصاريف شحن بحري", "USD", "1,308.22", ""],
    ["100600", "تسوية حساب المورد", "YER", "", "183,150.00"],
]

ARABIC_RE = re.compile(r"[\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff\ufb50-\ufdff\ufe70-\ufeff]")
ACCOUNT_RE = re.compile(r"(?<!\d)(100100|100200|100300|100400|100500|100600)(?!\d)")
AMOUNT_RE = re.compile(r"(?<!\d)(?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2}(?!\d)")


def find_arabic_font() -> Path:
    candidates = [
        Path("/usr/share/fonts/truetype/noto/NotoNaskhArabic-Regular.ttf"),
        Path("/usr/share/fonts/truetype/noto/NotoSansArabic-Regular.ttf"),
        Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
    ]
    for candidate in candidates:
        if candidate.exists():
            return candidate
    raise FileNotFoundError(
        "Arabic font not found. On Ubuntu install it with: "
        "sudo apt-get install -y fonts-noto-core"
    )


def display_text(value: str) -> str:
    if ARABIC_RE.search(value):
        return get_display(arabic_reshaper.reshape(value))
    return value


def draw_fitted_text(
    pdf: canvas.Canvas,
    value: str,
    left: float,
    right: float,
    baseline: float,
    font_name: str,
    max_size: float = 9.0,
) -> None:
    raw_text = str(value)
    is_arabic = bool(ARABIC_RE.search(raw_text))
    display = display_text(raw_text)
    selected_font = font_name if is_arabic else "Helvetica"
    size = max_size
    max_width = max(8.0, right - left - 8.0)
    while size > 6.0 and pdfmetrics.stringWidth(display, selected_font, size) > max_width:
        size -= 0.25
    pdf.setFont(selected_font, size)
    pdf.drawCentredString((left + right) / 2, baseline, display)


def generate_pdf(path: Path, draw_grid: bool = True) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    font_path = find_arabic_font()
    font_name = "SyntheticArabic"
    if font_name not in pdfmetrics.getRegisteredFontNames():
        pdfmetrics.registerFont(TTFont(font_name, str(font_path)))

    page_width, page_height = landscape(A4)
    pdf = canvas.Canvas(str(path), pagesize=(page_width, page_height), pageCompression=1)
    pdf.setTitle("Synthetic Arabic Ledger - Test Only")
    pdf.setAuthor("PDF Engine Comparison Harness")
    pdf.setSubject("Synthetic data; not a real financial document")

    x_positions = [28, 148, 445, 540, 665, page_width - 28]
    # Draw Arabic logical columns right-to-left: visual PDF order is credit ... account.
    headers = ["دائن", "مدين", "العملة", "البيان", "رقم الحساب"]
    row_height = 37.0
    table_top = page_height - 92.0

    for page_index in range(2):
        page_rows = RECORDS[page_index * 4 : (page_index + 1) * 4]
        pdf.setFont("Helvetica-Bold", 11)
        pdf.drawCentredString(
            page_width / 2,
            page_height - 34,
            "SYNTHETIC TEST ONLY - NOT A REAL FINANCIAL RECORD",
        )
        draw_fitted_text(
            pdf,
            "تقرير حسابات تجريبي - بيانات اصطناعية للاختبار",
            30,
            page_width - 30,
            page_height - 60,
            font_name,
            12,
        )

        table_rows = [headers] + [list(reversed(row)) for row in page_rows]
        for row_index, row in enumerate(table_rows):
            top = table_top - row_index * row_height
            bottom = top - row_height

            if draw_grid:
                if row_index == 0:
                    pdf.setFillColor(colors.HexColor("#E8EDF3"))
                    pdf.rect(
                        x_positions[0],
                        bottom,
                        x_positions[-1] - x_positions[0],
                        row_height,
                        stroke=0,
                        fill=1,
                    )

                pdf.setStrokeColor(colors.HexColor("#303030"))
                pdf.setLineWidth(0.65)
                pdf.line(x_positions[0], top, x_positions[-1], top)
                pdf.line(x_positions[0], bottom, x_positions[-1], bottom)

                for x in x_positions:
                    pdf.line(x, bottom, x, top)

            for col_index, value in enumerate(row):
                draw_fitted_text(
                    pdf,
                    str(value),
                    x_positions[col_index],
                    x_positions[col_index + 1],
                    bottom + 13.0,
                    font_name,
                    8.6 if row_index else 8.8,
                )

        pdf.setFont("Helvetica", 8)
        pdf.drawCentredString(page_width / 2, 24, f"Page {page_index + 1} of 2")
        pdf.showPage()

    pdf.save()


def clean_cell(value: Any) -> str:
    if value is None:
        return ""
    text = unicodedata.normalize("NFKC", str(value))
    return re.sub(r"\s+", " ", text).strip()


def collect_metrics(
    extractor_name: str,
    page_tables: list[list[list[list[Any]]]],
    error: str | None = None,
) -> dict[str, Any]:
    all_rows: list[list[str]] = []
    page_table_counts: list[int] = []
    for page_tables_for_page in page_tables:
        page_table_counts.append(len(page_tables_for_page))
        for table in page_tables_for_page:
            for row in table:
                # pdfplumber/Camelot return cells left-to-right; normalize to Arabic logical order.
                all_rows.append(list(reversed([clean_cell(cell) for cell in row])))

    joined = "\n".join(cell for row in all_rows for cell in row)
    found_accounts = sorted(set(ACCOUNT_RE.findall(joined)))
    found_amounts = sorted(
        {token.replace(",", "") for token in AMOUNT_RE.findall(joined)}
        & set(EXPECTED_AMOUNTS)
    )
    arabic_characters = len(ARABIC_RE.findall(joined))

    actual_layout: dict[str, tuple[str, list[str], list[str]]] = {}
    for row in all_rows:
        if len(row) < 5:
            continue
        account_match = ACCOUNT_RE.search(row[0])
        if not account_match:
            continue
        account = account_match.group(1)
        if account not in EXPECTED_LAYOUT:
            continue
        debit = sorted(token.replace(",", "") for token in AMOUNT_RE.findall(row[3]))
        credit = sorted(token.replace(",", "") for token in AMOUNT_RE.findall(row[4]))
        currency = re.sub(r"\s+", "", row[2]).upper()
        actual_layout[account] = (currency, debit, credit)

    correctly_placed_rows = []
    column_mismatches = {}
    for account, (currency, debit, credit) in EXPECTED_LAYOUT.items():
        actual = actual_layout.get(account)
        expected = (
            currency,
            [debit] if debit else [],
            [credit] if credit else [],
        )
        if actual == expected:
            correctly_placed_rows.append(account)
        else:
            column_mismatches[account] = {
                "expected": {
                    "currency": currency,
                    "debit": debit,
                    "credit": credit,
                },
                "actual": {
                    "currency": actual[0] if actual else None,
                    "debit": actual[1] if actual else None,
                    "credit": actual[2] if actual else None,
                },
            }

    return {
        "extractor": extractor_name,
        "tables_total": sum(page_table_counts),
        "tables_per_page": page_table_counts,
        "rows_total": len(all_rows),
        "account_ids_found": found_accounts,
        "account_ids_count": len(found_accounts),
        "expected_account_ids_count": len(EXPECTED_ACCOUNTS),
        "amounts_found": found_amounts,
        "amounts_count": len(found_amounts),
        "expected_amounts_count": len(EXPECTED_AMOUNTS),
        "correct_account_currency_debit_credit_rows": len(correctly_placed_rows),
        "expected_account_currency_debit_credit_rows": len(EXPECTED_LAYOUT),
        "correctly_placed_account_ids": correctly_placed_rows,
        "column_mismatches": column_mismatches,
        "arabic_characters_extracted": arabic_characters,
        "sample_rows": all_rows[:8],
        "error": error,
    }


def run_pdfplumber(pdf_path: Path) -> tuple[dict[str, Any], int]:
    page_tables: list[list[list[list[Any]]]] = []
    errors: list[str] = []
    with pdfplumber.open(str(pdf_path)) as pdf:
        page_count = len(pdf.pages)
        settings = {
            "vertical_strategy": "lines",
            "horizontal_strategy": "lines",
            "snap_tolerance": 4,
            "join_tolerance": 4,
            "intersection_tolerance": 4,
        }
        for page_number, page in enumerate(pdf.pages, start=1):
            try:
                tables = page.extract_tables(table_settings=settings) or []
                page_tables.append(tables)
            except Exception as exc:
                page_tables.append([])
                errors.append(f"page {page_number}: {type(exc).__name__}: {exc}")
    return collect_metrics("pdfplumber", page_tables, "; ".join(errors) or None), page_count


def run_pdfplumber_text(pdf_path: Path) -> tuple[dict[str, Any], int]:
    page_text: list[str] = []
    with pdfplumber.open(str(pdf_path)) as pdf:
        for page in pdf.pages:
            page_text.append(page.extract_text(layout=False) or "")
    joined = "\n".join(page_text)
    found_accounts = sorted(set(ACCOUNT_RE.findall(joined)))
    found_amounts = sorted(
        {token.replace(",", "") for token in AMOUNT_RE.findall(joined)}
        & set(EXPECTED_AMOUNTS)
    )
    return {
        "extractor": "pdfplumber_text_borderless",
        "pages": len(page_text),
        "words": sum(len(page.split()) for page in page_text),
        "account_ids_found": found_accounts,
        "account_ids_count": len(found_accounts),
        "expected_account_ids_count": len(EXPECTED_ACCOUNTS),
        "amounts_found": found_amounts,
        "amounts_count": len(found_amounts),
        "expected_amounts_count": len(EXPECTED_AMOUNTS),
        "arabic_characters_extracted": len(ARABIC_RE.findall(joined)),
        "note": "Text-layer presence only; this metric does not assert table column structure.",
    }, len(page_text)


def run_camelot(
    pdf_path: Path,
    flavor: str,
    suffix: str = "",
    flavor_kwargs: dict[str, Any] | None = None,
) -> dict[str, Any]:
    page_tables: list[list[list[list[Any]]]] = []
    try:
        read_options = {
            "pages": "all",
            "flavor": flavor,
            "suppress_stdout": True,
        }
        if flavor_kwargs:
            read_options.update(flavor_kwargs)
        tables = camelot.read_pdf(str(pdf_path), **read_options)
        grouped: dict[int, list[list[list[Any]]]] = {}
        for table in tables:
            page_number = int(getattr(table, "page", 1))
            grouped.setdefault(page_number, []).append(
                table.df.fillna("").astype(str).values.tolist()
            )
        page_tables = [grouped.get(page, []) for page in range(1, 3)]
        metrics = collect_metrics(f"camelot_{flavor}{suffix}", page_tables)
        metrics["parsing_reports"] = [
            {
                "page": int(getattr(table, "page", 1)),
                "accuracy": getattr(table, "parsing_report", {}).get("accuracy"),
                "whitespace": getattr(table, "parsing_report", {}).get("whitespace"),
            }
            for table in tables
        ]
        return metrics
    except Exception as exc:
        return collect_metrics(
            f"camelot_{flavor}{suffix}",
            [[], []],
            f"{type(exc).__name__}: {exc}",
        )


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pdf", type=Path, default=DEFAULT_PDF)
    parser.add_argument("--output", type=Path, default=DEFAULT_REPORT)
    args = parser.parse_args()

    borderless_pdf = args.pdf.with_name(args.pdf.stem + "-borderless" + args.pdf.suffix)
    generate_pdf(args.pdf, draw_grid=True)
    generate_pdf(borderless_pdf, draw_grid=False)

    pdfplumber_result, ruled_page_count = run_pdfplumber(args.pdf)
    results = [pdfplumber_result]
    for flavor in ("lattice", "stream", "network", "hybrid"):
        results.append(run_camelot(args.pdf, flavor))

    pdfplumber_text_result, borderless_page_count = run_pdfplumber_text(borderless_pdf)
    results.append(pdfplumber_text_result)
    for flavor in ("lattice", "stream", "network", "hybrid"):
        options = (
            {
                "row_tol": 4,
                "table_areas": ["28,503,813,318"],
                "columns": ["148,445,540,665"],
                "split_text": True,
            }
            if flavor == "stream"
            else None
        )
        results.append(
            run_camelot(
                borderless_pdf,
                flavor,
                suffix="_borderless",
                flavor_kwargs=options,
            )
        )

    required_results = {
        "pdfplumber": len(EXPECTED_ACCOUNTS),
        "camelot_lattice": len(EXPECTED_ACCOUNTS),
        "camelot_stream_borderless": len(EXPECTED_ACCOUNTS),
    }
    baseline_results: dict[str, Any] = {}
    for name, expected_count in required_results.items():
        item = next((entry for entry in results if entry["extractor"] == name), None)
        baseline_results[name] = {
            "all_account_ids_found": bool(item and item["account_ids_count"] == expected_count),
            "all_amounts_found": bool(item and item["amounts_count"] == len(EXPECTED_AMOUNTS)),
            "all_amounts_in_correct_debit_credit_columns": bool(
                item and item.get("correct_account_currency_debit_credit_rows") == len(EXPECTED_LAYOUT)
            ),
        }

    baseline_results["pdfplumber_text_borderless"] = {
        "all_account_ids_found": (
            pdfplumber_text_result["account_ids_count"] == len(EXPECTED_ACCOUNTS)
        ),
        "all_amounts_found": (
            pdfplumber_text_result["amounts_count"] == len(EXPECTED_AMOUNTS)
        ),
        "note": "Text presence only; no borderless table-column assertion.",
    }

    report = {
        "scope": "synthetic-only",
        "fixtures": {
            "ruled": {
                "path": str(args.pdf.relative_to(ROOT)) if args.pdf.is_relative_to(ROOT) else args.pdf.name,
                "page_count": ruled_page_count,
                "expected_page_count": 2,
            },
            "borderless": {
                "path": str(borderless_pdf.relative_to(ROOT)) if borderless_pdf.is_relative_to(ROOT) else borderless_pdf.name,
                "page_count": borderless_page_count,
                "expected_page_count": 2,
            },
            "expected_account_ids": EXPECTED_ACCOUNTS,
            "expected_amounts": EXPECTED_AMOUNTS,
        },
        "extractors": results,
        "baseline_acceptance": baseline_results,
        "notes": [
            "A passing result validates only these generated fixtures.",
            "The ruled fixture is the primary pdfplumber-lines and Camelot-lattice test.",
            "The borderless fixture evaluates Camelot-stream with row_tol=4; pdfplumber is measured for text-layer recovery only.",
            "Arabic text is rendered with an embedded system font; this test does not certify Arabic reading order for real-world PDFs.",
            "No real financial files are read, uploaded, or stored.",
            "Other Camelot flavors are diagnostic and are not mandatory pass criteria in this initial harness.",
        ],
    }

    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(
        json.dumps(report, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    print(json.dumps(report, ensure_ascii=False, indent=2))

    failures: list[str] = []
    if ruled_page_count != 2:
        failures.append(f"Expected 2 ruled PDF pages, found {ruled_page_count}")
    if borderless_page_count != 2:
        failures.append(f"Expected 2 borderless PDF pages, found {borderless_page_count}")

    for required in ("pdfplumber", "camelot_lattice", "camelot_stream_borderless"):
        result = next((item for item in results if item["extractor"] == required), None)
        if result is None:
            failures.append(f"Missing required result: {required}")
            continue
        if result["account_ids_count"] != len(EXPECTED_ACCOUNTS):
            failures.append(
                f"{required}: recovered {result['account_ids_count']}/"
                f"{len(EXPECTED_ACCOUNTS)} account IDs"
            )
        if result["amounts_count"] != len(EXPECTED_AMOUNTS):
            failures.append(
                f"{required}: recovered {result['amounts_count']}/"
                f"{len(EXPECTED_AMOUNTS)} expected amounts"
            )
        if result.get("correct_account_currency_debit_credit_rows") != len(EXPECTED_LAYOUT):
            failures.append(
                f"{required}: placed "
                f"{result.get('correct_account_currency_debit_credit_rows', 0)}/"
                f"{len(EXPECTED_LAYOUT)} rows in the correct account/currency/debit/credit columns"
            )

    if pdfplumber_text_result["account_ids_count"] != len(EXPECTED_ACCOUNTS):
        failures.append(
            "pdfplumber_text_borderless: did not recover all account IDs from the text layer"
        )
    if pdfplumber_text_result["amounts_count"] != len(EXPECTED_AMOUNTS):
        failures.append(
            "pdfplumber_text_borderless: did not recover all expected amounts from the text layer"
        )

    if failures:
        print("\nBASELINE CHECK FAILED:", file=sys.stderr)
        for failure in failures:
            print(f"- {failure}", file=sys.stderr)
        return 1

    print(
        "\nBASELINE CHECK PASSED: ruled pdfplumber/Camelot lattice and "
        "borderless Camelot stream recovered all expected rows and values."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
