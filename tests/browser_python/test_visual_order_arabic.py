"""Visual-order Arabic statements: cell text rebuild and spacer columns."""
import importlib.util
from pathlib import Path

import pytest

pytest.importorskip("bidi")
ENGINE = Path(__file__).resolve().parents[2] / "assets" / "python" / "pdfplumber_engine.py"
spec = importlib.util.spec_from_file_location("visual_order_engine", ENGINE)
engine = importlib.util.module_from_spec(spec)
spec.loader.exec_module(engine)


def _chars(visual):
    return [{"text": c, "x0": i, "x1": i + 1, "top": 0, "bottom": 8} for i, c in enumerate(visual)]


def test_visual_order_cell_is_rebuilt_with_numbers_intact():
    from bidi.algorithm import get_display
    assert engine._logical_cell_text(_chars("٦٢٩ مقر"), get_display) == "رقم ٦٢٩"


def test_logical_order_tables_are_left_alone():
    assert engine._rebuild_visual_order_rows(None, None, [["التاريخ", "البيان"]]) is None


def test_spacer_column_is_removed_without_losing_totals_text():
    rows = [
        ["التاريخ", "", "البيان", "الرصيد"],
        ["01/01/2026", "", "دفعة", "1.00"],
        ["", "إجمالي", "", "1.00"],
    ]
    assert engine._drop_spacer_columns(rows) == [
        ["التاريخ", "البيان", "الرصيد"],
        ["01/01/2026", "دفعة", "1.00"],
        ["إجمالي", "", "1.00"],
    ]


def test_debit_column_empty_on_a_page_is_not_treated_as_spacer():
    rows = [
        ["التاريخ", "المبلغ", "", "الرصيد"],
        ["", "مدين", "دائن", ""],
        ["01/01/2026", "", "5.00", "-5.00"],
    ]
    assert engine._drop_spacer_columns(rows) == rows


@pytest.mark.parametrize("label,code", [
    ("العملة : SAR ريال سعودي", "SAR"),
    ("العملة : USD الدولار الأمريكي", "USD"),
    ("العملة : ر.ي", "YER"),
    ("العملة : ر.س", "SAR"),
])
def test_currency_abbreviations_do_not_match_inside_words(label, code):
    converter_path = ENGINE.with_name("pdf_to_excel.py")
    converter_spec = importlib.util.spec_from_file_location("currency_converter", converter_path)
    converter = importlib.util.module_from_spec(converter_spec)
    converter_spec.loader.exec_module(converter)
    assert converter._currency_header_candidates(label) == [code]
