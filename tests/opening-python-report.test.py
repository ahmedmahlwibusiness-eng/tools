import importlib.util
import json
import tempfile
import unittest
import zipfile
import hashlib
from unittest.mock import patch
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
                "glCode": "12025", "glName": "سلف مؤقتة للموظف",
                "amountValid": True, "currencyKnown": True,
            },
            {
                "id": "N1", "category": "سلف وعهد الموظفين", "sheet": "السلف الدائمة",
                "region": "عدن", "code": "NEW-1", "name": "فيصل علي أحمد باحجري",
                "currency": "SAR", "debit": 0, "credit": 1110000, "net": -1110000,
                "glCode": "12025", "glName": "سلف دائمة للموظف",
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

    def test_browser_record_preserves_subcent_raw_amounts(self):
        item = {
            "id": "SUBCENT", "category": "مشاريع", "sheet": "مشاريع",
            "code": "P-1", "name": "مبلغ كسري", "currency": "YER",
            "debit": 0, "credit": 0, "net": 0,
            "debitRaw": 0.00135, "creditRaw": 0.0, "netRaw": 0.00135,
            "amountValid": True, "currencyKnown": True,
        }
        record = REPORT._browser_record(item, "old", 0)
        self.assertAlmostEqual(record["dr_raw"], 0.00135, places=9)
        self.assertAlmostEqual(record["net_raw"], 0.00135, places=9)
        self.assertEqual(record["dr"], 0.0)
        self.assertEqual(record["net_r"], 0.0)

    def test_python_matcher_ignores_stale_javascript_pairs(self):
        payload = self.payload()
        payload["matches"] = [{
            "oldIds": ["O0"], "newIds": ["N0"],
            "status": "مطابق تماماً", "note": "نتيجة JS قديمة وخاطئة",
        }]
        result = json.loads(REPORT.match_payload_json(json.dumps(payload, ensure_ascii=False)))
        self.assertTrue(result["ok"])
        self.assertEqual(result["matcher"], "Python v6")
        self.assertEqual(result["summary"]["matched"], 1)
        self.assertEqual(result["summary"]["results"], 2)
        group = next(row for row in result["matches"] if row["oldIds"] == ["O0"])
        self.assertEqual(group["newIds"], ["N0", "N1"])
        self.assertEqual(group["status"], "مطابق إجمالاً")
        invalid = next(row for row in result["matches"] if row["oldIds"] == ["O1"])
        self.assertEqual(invalid["status"], "لم يرحل")

    def test_python_matcher_uses_raw_precision_for_split_advance_totals(self):
        payload = {
            "old": [{
                "id": "O0", "category": "سلف وعهد الموظفين", "sheet": "سلف",
                "code": "OLD-1", "name": "فيصل علي أحمد باحجري", "currency": "SAR",
                "debit": 1890001, "credit": 0, "net": 1890001,
                "debitRaw": 18900.006, "creditRaw": 0.0, "netRaw": 18900.006,
                "amountValid": True, "currencyKnown": True,
            }],
            "fresh": [],
        }
        for index in range(5):
            payload["fresh"].append({
                "id": f"N{index}", "category": "سلف وعهد الموظفين", "sheet": "ذمم الموظفين",
                "region": "عدن", "code": "NEW-1",
                "name": "فيصل علي أحمد باحجري", "currency": "SAR",
                "debit": 1000001, "credit": 0, "net": 1000001,
                "debitRaw": 10000.006, "creditRaw": 0.0, "netRaw": 10000.006,
                "glCode": "12025", "glName": "سلف مؤقتة للموظف",
                "amountValid": True, "currencyKnown": True,
            })
        payload["fresh"].append({
            "id": "N5", "category": "سلف وعهد الموظفين", "sheet": "ذمم الموظفين",
            "region": "عدن", "code": "NEW-1",
            "name": "فيصل علي أحمد باحجري", "currency": "SAR",
            "debit": 0, "credit": 3110002, "net": -3110002,
            "debitRaw": 0.0, "creditRaw": 31100.024, "netRaw": -31100.024,
            "glCode": "12025", "glName": "سلف دائمة للموظف",
            "amountValid": True, "currencyKnown": True,
        })
        result = json.loads(REPORT.match_payload_json(json.dumps(payload, ensure_ascii=False)))
        self.assertTrue(result["ok"])
        self.assertEqual(result["summary"]["matched"], 1)
        self.assertEqual(result["summary"]["results"], 1)
        self.assertEqual(result["matches"][0]["status"], "مطابق إجمالاً")
        self.assertEqual(result["matches"][0]["oldIds"], ["O0"])
        self.assertEqual(result["matches"][0]["newIds"], [f"N{i}" for i in range(6)])

    def test_name_similarity_upper_bound_never_hides_a_valid_match(self):
        samples = [
            ("صلاح محمد عوض رمضان", "صلاح محمد عوض بارمضان"),
            ("سلفة مشتريات - أحمد علي", "سلف مشتريات احمد علي"),
            ("ورشة الخليدي - حازم أحمد قائد", "حازم احمد قائد الخليدي"),
            ("مخزون المصنع", "مصنع الخاوي"),
            ("عبدالرحمن سنان دربع", "دعبس سنان دربع علي الجابري"),
        ]
        for left, right in samples:
            self.assertGreaterEqual(
                REPORT.name_sim_upper_bound(left, right),
                REPORT.name_sim(left, right),
            )

    def test_generic_source_export_reuses_existing_matches_without_rematching(self):
        payload = self.payload()
        source_name = "كشف_مقارنة_مخزون"
        for record in payload["fresh"]:
            record["region"] = source_name
        payload["controls"][0]["region"] = source_name
        payload["matcherSummary"] = {"elapsedMs": 2450.5}

        with tempfile.TemporaryDirectory() as temp:
            output = Path(temp) / "generic-source.xlsx"
            with patch.object(REPORT, "run_matching", side_effect=AssertionError("export reran matching")):
                result = json.loads(REPORT.build_report_from_payload(
                    json.dumps(payload, ensure_ascii=False), str(output)
                ))

            self.assertTrue(result["ok"])
            self.assertEqual(result["sources"], [source_name])
            self.assertEqual(result["matcherElapsedMs"], 2450.5)
            self.assertEqual(result["regionRows"], {source_name: 2})
            self.assertEqual(result["sourceSheetNames"], {source_name: "ملف " + source_name})
            workbook = openpyxl.load_workbook(output, data_only=False)
            self.assertIn("ملف " + source_name, workbook.sheetnames)
            self.assertEqual(workbook["ملف " + source_name].max_row, 3)
            self.assertEqual(workbook["الخلاصة"].max_row - 3, 2)

    def test_native_dashboard_and_audit_sheets_are_generated(self):
        with tempfile.TemporaryDirectory() as temp:
            output = Path(temp) / "opening-v6.xlsx"
            result = json.loads(REPORT.build_report_from_payload(
                json.dumps(self.payload(), ensure_ascii=False), str(output)
            ))

            self.assertTrue(result["ok"])
            self.assertEqual(result["matcher"], "Python v6")
            self.assertEqual(result["matched"], 1)
            self.assertEqual(result["results"], 2)
            self.assertEqual(result["matchRate"], 50.0)
            self.assertEqual(result["charts"], 3)
            self.assertEqual(result["validations"], 4)
            self.assertEqual(result["activeSheet"], "لوحة المعلومات")
            self.assertEqual(result["oldRows"], 2)
            self.assertEqual(result["newRows"], 2)
            self.assertEqual(result["summaryRows"], 2)
            self.assertEqual(result["regionRows"], {"عدن": 2})
            self.assertGreater(result["formulas"], 1000)
            self.assertTrue(output.exists())
            generated = output.read_bytes()
            self.assertEqual(result["bytes"], len(generated))
            self.assertEqual(result["sha256"], hashlib.sha256(generated).hexdigest())
            self.assertGreaterEqual(result["packageEntries"], 20)

            with zipfile.ZipFile(output) as archive:
                self.assertTrue(archive.testzip() is None)

            wb = openpyxl.load_workbook(output, data_only=False)
            self.assertEqual(len(wb["لوحة المعلومات"]._charts), 3)
            self.assertEqual(len(wb["لوحة المعلومات"].data_validations.dataValidation), 4)
            summary_rows = list(wb["الخلاصة"].iter_rows(values_only=True))
            grouped = next(row for row in summary_rows if row[3] == "OLD-1")
            self.assertEqual(grouped[5], 18900)
            self.assertEqual(grouped[6], None)
            self.assertEqual(grouped[7], "NEW-1 + NEW-1")
            # The original v6 engine represents a multi-line match by its algebraic net.
            self.assertEqual(grouped[9], 18900)
            self.assertEqual(grouped[10], None)
            self.assertEqual(grouped[14], "مطابق إجمالاً")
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
