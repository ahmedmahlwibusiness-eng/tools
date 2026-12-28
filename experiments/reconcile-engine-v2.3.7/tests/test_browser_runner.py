from __future__ import annotations

import importlib.util
import json
import sys
import tempfile
import unittest
from pathlib import Path

from openpyxl import Workbook, load_workbook

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))
import reconcile_engine_v2_3_7 as engine

RUNNER_PATH = ROOT / "browser_runner.py"
spec = importlib.util.spec_from_file_location("reconcile_v237_browser_runner_test", RUNNER_PATH)
runner = importlib.util.module_from_spec(spec)
assert spec.loader is not None
spec.loader.exec_module(runner)


def write_ledger(path: Path, amount: str = "125.75") -> None:
    workbook = Workbook()
    sheet = workbook.active
    sheet.title = "العملاء"
    sheet.append([
        "الشركة", "الفرع", "الفئة", "مستوى الحساب", "رقم الحساب",
        "اسم الحساب", "العملة", "مدين", "دائن",
    ])
    sheet.append([
        "شركة الاختبار", "عدن", "عملاء", "مستقل", "1001",
        "حساب العملاء", "YER", amount, "0",
    ])
    second = workbook.create_sheet("ورقة إضافية")
    second.append([
        "الشركة", "الفرع", "الفئة", "مستوى الحساب", "رقم الحساب",
        "اسم الحساب", "العملة", "مدين", "دائن",
    ])
    workbook.save(path)


class BrowserRunnerRegressionTests(unittest.TestCase):
    def test_browser_runner_exports_five_sheets_and_keeps_file_sheet_row_sources(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            p1, p2 = root / "P1", root / "P2"
            p1.mkdir(); p2.mkdir()
            write_ledger(p1 / "primary.xlsx")
            write_ledger(p2 / "comparison.xlsx")
            report = root / "report.xlsx"
            request = {
                "folders": {"P1": str(p1), "P2": str(p2)},
                "settings": {"target_period": "closing", "tolerance": "0.05"},
            }
            result = json.loads(runner.run_reconciliation(json.dumps(request), str(report)))
            self.assertEqual(result["engine_version"], "2.3.7")
            self.assertTrue(result["summary"]["report_certified"])
            self.assertTrue(result["summary"]["coverage_verified"])
            self.assertIn(result["summary"]["fuzzy_backend"], {"RapidFuzz", "SequenceMatcher (browser fallback)"})
            self.assertEqual(result["summary"]["matched"], 1)
            self.assertEqual(
                result["report_sheets"],
                [
                    "لوحة المعلومات",
                    "الملخص والخلاصة",
                    "بيانات الملفات",
                    "نتيجة المطابقة والفروقات",
                    "سجل المراجعة والتدقيق",
                ],
            )
            self.assertEqual({row["file"] for row in result["sheets"]}, {"primary.xlsx", "comparison.xlsx"})
            self.assertEqual({row["sheet"] for row in result["sheets"]}, {"العملاء", "ورقة إضافية"})
            self.assertTrue(report.exists() and report.stat().st_size > 0)
            workbook = load_workbook(report, read_only=True, data_only=True)
            try:
                self.assertEqual(workbook.sheetnames, result["report_sheets"])
            finally:
                workbook.close()

    def test_browser_runner_rejects_invalid_period_and_tolerance(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            p1, p2 = root / "P1", root / "P2"
            p1.mkdir(); p2.mkdir()
            write_ledger(p1 / "primary.xlsx")
            write_ledger(p2 / "comparison.xlsx")
            base = {"folders": {"P1": str(p1), "P2": str(p2)}}
            for settings in (
                {"target_period": "other", "tolerance": "0.05"},
                {"target_period": "closing", "tolerance": "-0.01"},
                {"target_period": "closing", "tolerance": "bad"},
            ):
                request = {**base, "settings": settings}
                with self.assertRaises(ValueError):
                    runner.run_reconciliation(json.dumps(request), str(root / "invalid.xlsx"))


if __name__ == "__main__":
    unittest.main()

