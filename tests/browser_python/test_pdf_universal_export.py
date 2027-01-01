import os
import sys
import tempfile
import unittest
from pathlib import Path

from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "assets" / "python"))

import pdf_to_excel  # noqa: E402


class TestPdfUniversalExport(unittest.TestCase):
    def test_single_sheet_merges_generic_multipage_table_and_strips_repeated_headers(self):
        # Generic non-Onyx multi-page inventory/invoice rows (Arabic + numbers)
        sheets = [
            {
                "name": "صفحة 1",
                "header": 0,
                "rows": [
                    ["كود الصنف", "البيان", "الكمية", "السعر"],
                    ["INV-01", "كابل شبكة CAT6", "10", "25.5"],
                    ["INV-02", "موصل كهربائي", "5", "40"],
                ],
            },
            {
                "name": "صفحة 2",
                "header": 0,
                "rows": [
                    ["كود الصنف", "البيان", "الكمية", "السعر"],  # repeated header
                    ["INV-03", "لوحة مفاتيح", "3", "120"],
                    ["INV-04", "شاشة 24 بوصة", "2", "650"],
                ],
            },
            {
                "name": "صفحة 3",
                "header": 0,
                "rows": [
                    ["كود الصنف", "البيان", "الكمية", "السعر"],  # repeated header
                    ["INV-05", "طابعة ليزر", "1", "980"],
                ],
            },
        ]

        merged, notes = pdf_to_excel.apply_universal_export_options(
            sheets,
            {"sheet_mode": "single_sheet", "strip_headers": True},
        )
        self.assertEqual(len(merged), 1)
        self.assertEqual(merged[0]["header"], 0)
        # 1 header + 5 unique data rows = 6 rows (2 duplicate headers dropped)
        self.assertEqual(len(merged[0]["rows"]), 6)
        self.assertEqual(merged[0]["rows"][0][0], "كود الصنف")
        codes = [row[0] for row in merged[0]["rows"][1:]]
        self.assertEqual(codes, ["INV-01", "INV-02", "INV-03", "INV-04", "INV-05"])
        self.assertTrue(any("2 صف ترويسة مكرر" in n for n in notes))

        with tempfile.TemporaryDirectory() as tmp:
            out_path = os.path.join(tmp, "universal_test.xlsx")
            result = pdf_to_excel.write_xlsx(
                {
                    "sheets": sheets,
                    "sheet_mode": "single_sheet",
                    "strip_headers": True,
                    "num": True,
                },
                out_path,
            )
            self.assertGreater(result["size"], 0)
            self.assertTrue(os.path.exists(out_path))

            wb = load_workbook(out_path)
            ws = wb.active
            self.assertEqual(ws.title, "البيانات المدمجة")
            self.assertTrue(ws.sheet_view.rightToLeft)
            self.assertEqual(ws.freeze_panes, "A2")
            self.assertIsNotNone(ws.auto_filter.ref)
            self.assertEqual(ws.max_row, 6)
            # Numeric values preserved
            self.assertEqual(ws.cell(row=2, column=3).value, 10)
            self.assertEqual(ws.cell(row=2, column=4).value, 25.5)
            wb.close()

    def test_single_sheet_keeps_repeated_headers_when_strip_disabled(self):
        sheets = [
            {"name": "Page 1", "header": 0, "rows": [["Item", "Qty"], ["Pen", "12"]]},
            {"name": "Page 2", "header": 0, "rows": [["Item", "Qty"], ["Book", "4"]]},
        ]
        merged, _ = pdf_to_excel.apply_universal_export_options(
            sheets,
            {"sheet_mode": "single_sheet", "strip_headers": False},
        )
        self.assertEqual(len(merged), 1)
        self.assertEqual(len(merged[0]["rows"]), 4)


if __name__ == "__main__":
    unittest.main()
