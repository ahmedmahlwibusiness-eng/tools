import importlib.util
import json
import tempfile
import unittest
import zipfile
from pathlib import Path

import openpyxl


ROOT = Path(__file__).resolve().parents[1]
MODULE_PATH = ROOT / "assets" / "opening-report-python.py"
SPEC = importlib.util.spec_from_file_location("opening_report_python", MODULE_PATH)
REPORT = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(REPORT)


class OpeningPythonReportTests(unittest.TestCase):
    def payload(self):
        old = [
            {
                "id": "O0", "category": "سلف وعهد الموظفين", "sheet": "السلف",
                "code": "OLD-1", "name": "فيصل علي أحمد باحجري", "currency": "SAR",
                "debit": 1890000, "credit": 0, "net": 1890000,
                "amountValid": True, "currencyKnown": True,
            },
            {
                "id": "O1", "category": "العملاء", "sheet": "العملاء",
                "code": "OLD-2", "name": "حساب تجريبي غير صالح", "currency": "XYZ",
                "debit": 0, "credit": 0, "net": 0,
                "amountValid": False, "currencyKnown": False,
            }
        ]
        fresh = [
            {
                "id": "N0", "category": "سلف وعهد الموظفين", "sheet": "السلف المؤقتة",
                "region": "عدن", "code": "NEW-1", "name": "فيصل علي أحمد باحجري",
                "currency": "SAR", "debit": 3000000, "credit": 0, "net": 3000000,
                "amountValid": True, "currencyKnown": True,
            },
            {
                "id": "N1", "category": "سلف وعهد الموظفين", "sheet": "السلف الدائمة",
                "region": "عدن", "code": "NEW-1", "name": "فيصل علي أحمد باحجري",
                "currency": "SAR", "debit": 0, "credit": 1110000, "net": -1110000,
                "amountValid": True, "currencyKnown": True,
            },
        ]
        return {
            "old": old,
            "fresh": fresh,
            "matches": [{
                "oldIds": ["O0"], "newIds": ["N0", "N1"],
                "status": "مطابق إجمالاً", "note": "اختبار تجميع مع حفظ المدين والدائن",
            }, {
                "oldIds": ["O1"], "newIds": [],
                "status": "لم يرحل", "note": "اختبار سجل غير صالح",
            }],
            "controls": [{
                "source": "إقليم عدن", "region": "عدن", "sheet": "ميزان",
                "code": "12025", "name": "حساب رقابي", "currency": "SAR",
                "mainDebit": 300000, "detailDebit": 300000, "debitDifference": 0,
                "mainCredit": 100000, "detailCredit": 100000, "creditDifference": 0,
                "mainNet": 200000, "detailNet": 200000, "difference": 0,
                "amountValid": True, "note": "اختبار",
            }],
            "coverage": {
                "ok": True, "oldAccounted": 2, "oldTotal": 2,
                "newAccounted": 2, "newTotal": 2,
                "duplicateOld": [], "duplicateNew": [], "missingOld": [], "missingNew": [],
            },
            "warnings": [],
            "reviews": [],
        }

    def test_native_dashboard_and_audit_sheets_are_generated(self):
        with tempfile.TemporaryDirectory() as temp:
            output = Path(temp) / "opening-v6.xlsx"
            result = json.loads(REPORT.build_report_from_payload(
                json.dumps(self.payload(), ensure_ascii=False), str(output)
            ))

            self.assertTrue(result["ok"])
            self.assertEqual(result["charts"], 3)
            self.assertEqual(result["validations"], 4)
            self.assertGreater(result["formulas"], 1000)
            self.assertTrue(output.exists())

            with zipfile.ZipFile(output) as archive:
                self.assertTrue(archive.testzip() is None)

            wb = openpyxl.load_workbook(output, data_only=False)
            self.assertEqual(len(wb["لوحة المعلومات"]._charts), 3)
            self.assertEqual(len(wb["لوحة المعلومات"].data_validations.dataValidation), 4)
            self.assertEqual(wb["الخلاصة"]["F3"].value, 18900)
            self.assertEqual(wb["الخلاصة"]["G3"].value, None)
            self.assertEqual(wb["الخلاصة"]["J3"].value, 30000)
            self.assertEqual(wb["الخلاصة"]["K3"].value, 11100)
            self.assertIn("متطابق صافياً فقط", wb["الخلاصة"]["N3"].value)
            safety_rows = list(wb["تقرير السلامة"].iter_rows(values_only=True))
            self.assertEqual(next(row[1] for row in safety_rows if row[0] == "مبالغ غير مقروءة"), 1)
            self.assertEqual(next(row[1] for row in safety_rows if row[0] == "عملات غير معروفة"), 1)
            balance_currencies = [row[0] for row in wb["تدقيق التوازن"].iter_rows(min_row=2, values_only=True)]
            self.assertNotIn("XYZ", balance_currencies)
            for name in (
                "تدقيق المدين والدائن", "تدقيق التوازن", "تقرير السلامة",
                "ملاحظات القراءة", "مرشحات للمراجعة", "حسابات_اللوحة",
            ):
                self.assertIn(name, wb.sheetnames)


if __name__ == "__main__":
    unittest.main()
