# -*- coding: utf-8 -*-
"""
اختبارات الانحدار لاستيعاب الملفات والأوراق والأرقام والعملات والصيغ — المحرك v2.3.7
تغطي البنود 10 إلى 13 من القسم 6 في تقرير مراجعة v2.3.7.
"""
from __future__ import annotations

import sys
import tempfile
import unittest
from decimal import Decimal
from pathlib import Path

import openpyxl
import pandas as pd

_THIS_DIR = Path(__file__).resolve().parent
for _cand in (_THIS_DIR, _THIS_DIR.parent):
    if str(_cand) not in sys.path:
        sys.path.insert(0, str(_cand))

import reconcile_engine_v2_3_7 as eng


class TestIngestionRegression(unittest.TestCase):
    """اختبارات الاستيعاب متعدد الملفات والشيتات، الترويسات، الأرقام، الصيغ، والعملات."""

    # البند 10: استيراد ملفين أو أكثر، وكل ملف يحتوي على عدة شيتات
    def test_10_multi_file_multi_sheet_ingestion_and_consolidation(self):
        with tempfile.TemporaryDirectory() as td:
            p1_dir = Path(td) / "p1"
            p2_dir = Path(td) / "p2"
            p1_dir.mkdir()
            p2_dir.mkdir()

            # P1: ملفان، الأول به شيتان والثاني به شيت يكمّل رصيد حساب 1101 (400 + 600 = 1000)
            wb1a = openpyxl.Workbook()
            ws1a = wb1a.active; ws1a.title = "العملاء"
            ws1a.append(["الشركة", "الفرع", "الفئة", "المستوى", "رقم الحساب", "اسم الحساب", "مدين", "دائن", "العملة"])
            ws1a.append(["عالم الصلب", "عدن", "عملاء", "تحليلي", "1101", "مؤسسة الأفق", "400.00", "0", "SAR"])
            ws1b = wb1a.create_sheet("البنوك")
            ws1b.append(["الشركة", "الفرع", "الفئة", "المستوى", "رقم الحساب", "اسم الحساب", "مدين", "دائن", "العملة"])
            ws1b.append(["عالم الصلب", "عدن", "بنوك", "تحليلي", "1201", "بنك التضامن", "2500.00", "0", "USD"])
            wb1a.save(p1_dir / "p1_file1.xlsx"); wb1a.close()

            wb1b = openpyxl.Workbook()
            ws1c = wb1b.active; ws1c.title = "ملحق_العملاء"
            ws1c.append(["العملة", "دائن", "مدين", "اسم الحساب", "رقم الحساب", "المستوى", "الفئة", "الفرع", "الشركة"])
            ws1c.append(["رس", "0", "600.00", "مؤسسة الأفق", "1101", "تحليلي", "عملاء", "عدن", "عالم الصلب"])
            wb1b.save(p1_dir / "p1_file2.xlsx"); wb1b.close()

            # P2: ملفان بشيتين لكل منهما (مع ورقة فارغة غير حاجبة)
            wb2a = openpyxl.Workbook()
            ws2a = wb2a.active; ws2a.title = "ذمم"
            ws2a.append(["الشركة", "الفرع", "الفئة", "المستوى", "رقم الحساب", "اسم الحساب", "مدين", "دائن", "العملة"])
            ws2a.append(["عالم الصلب", "عدن", "عملاء", "تحليلي", "1101", "مؤسسة الأفق", "1000.00", "0", "SAR"])
            wb2a.create_sheet("ورقة_فارغة")
            wb2a.save(p2_dir / "p2_file1.xlsx"); wb2a.close()

            wb2b = openpyxl.Workbook()
            ws2b = wb2b.active; ws2b.title = "نقدية_وبنوك"
            ws2b.append(["الشركة", "الفرع", "الفئة", "المستوى", "رقم الحساب", "اسم الحساب", "مدين", "دائن", "العملة"])
            ws2b.append(["عالم الصلب", "عدن", "بنوك", "تحليلي", "1201", "بنك التضامن", "2500.00", "0", "$$"])
            wb2b.save(p2_dir / "p2_file2.xlsx"); wb2b.close()

            cfg = {**eng.DEFAULT_CONFIG, "NUMBER_FORMAT_POLICY": "dot"}
            logs = []
            p1_v, p1_e, p1_sh = eng.load_party_folder(str(p1_dir), "P1", cfg, logs)
            p2_v, p2_e, p2_sh = eng.load_party_folder(str(p2_dir), "P2", cfg, logs)
            out = eng.run_reconciliation_pipeline(
                p1_v, p1_e, p2_v, p2_e, config=cfg, audit_logs=logs, sheet_import_results=p1_sh + p2_sh
            )

            self.assertEqual(out.ingestion_summary["files_read"], 4)
            self.assertEqual(out.ingestion_summary["total_sheets"], 6)
            self.assertEqual(out.ingestion_summary["empty_sheets"], 1)
            self.assertTrue(out.source_ingestion_verified)
            self.assertTrue(out.row_accounting_verified)
            self.assertTrue(out.report_certified)
            self.assertTrue(out.fully_reconciled_zero_diff)
            r1101 = [r for r in out.results if r.p1_no == "1101"][0]
            self.assertIn("p1_file1.xlsx", r1101.p1_sources)
            self.assertIn("p1_file2.xlsx", r1101.p1_sources)

    # البند 11: أوراق فارغة، ترويسات غير موجودة أو ملتبسة، صفوف الإجمالي، والصفوف اليتيمة
    def test_11_empty_missing_ambiguous_headers_total_rows_and_orphan_rows(self):
        cfg = {**eng.DEFAULT_CONFIG, "NUMBER_FORMAT_POLICY": "dot"}
        logs = []

        # أ) ورقة فارغة -> empty_sheet وغير حاجبة
        _, _, sh_empty, _ = eng.ingest_dataframe_as_records(pd.DataFrame(), "P1", "f.xlsx", "Empty", cfg, logs)
        self.assertEqual(sh_empty.status, "empty_sheet")
        self.assertFalse(sh_empty.blocking)

        # ب) ورقة غير فارغة دون ترويسة محاسبية -> header_not_found وحاجبة
        df_no_hdr = pd.DataFrame([["ملاحظة عامة", "نص فقط"], ["سطر ثان", "بلا أعمدة مالية"]])
        _, _, sh_no_hdr, _ = eng.ingest_dataframe_as_records(df_no_hdr, "P1", "f.xlsx", "NoHdr", cfg, logs)
        self.assertEqual(sh_no_hdr.status, "header_not_found")
        self.assertTrue(sh_no_hdr.blocking)

        # ج) ترويسة ملتبسة (عمودا مدين متطابقان) -> header_ambiguous وحاجبة
        df_amb = pd.DataFrame([
            ["رقم الحساب", "اسم الحساب", "مدين", "مدين", "دائن", "العملة"],
            ["101", "صندوق", "100", "200", "0", "SAR"],
        ])
        _, _, sh_amb, _ = eng.ingest_dataframe_as_records(df_amb, "P1", "f.xlsx", "Amb", cfg, logs)
        self.assertEqual(sh_amb.status, "header_ambiguous")
        self.assertTrue(sh_amb.blocking)

        # د) صفوف الإجمالي + الصفوف اليتيمة (بمبلغ غير صفري -> استثناء | نصية بلا مبلغ -> مصنفة أخرى)
        df_rows = pd.DataFrame([
            ["الشركة", "الفرع", "الفئة", "المستوى", "رقم الحساب", "اسم الحساب", "مدين", "دائن", "العملة"],
            ["شركة أ", "عدن", "عملاء", "مستقل", "101", "حساب سليم", "500", "0", "SAR"],
            ["", "", "", "", "", "", "125", "0", "SAR"],               # صف يتيم بمبلغ -> استثناء
            ["", "", "", "", "", "", "0", "0", "SAR"],                 # صف صفري بلا هوية -> استثناء افتراضياً
            ["ملاحظة تذييل فقط", "", "", "", "", "", "", "", ""],       # صف نصي غير مالي -> مصنف أخرى
            ["", "", "", "", "", "الإجمالي", "625", "0", "SAR"],        # صف إجمالي -> مستبعد وموثق
        ])
        v, exc, sh_rows, _ = eng.ingest_dataframe_as_records(df_rows, "P1", "f.xlsx", "Data", cfg, logs)
        self.assertTrue(sh_rows.row_accounting.verified)
        self.assertEqual(len(v), 1)
        self.assertEqual(len(exc), 2)
        self.assertEqual(sh_rows.row_accounting.excluded_total_rows, 1)
        self.assertEqual(sh_rows.row_accounting.classified_other_rows, 1)

    # البند 12: الأرقام السالبة، الفواصل العشرية والآلاف، القيم الملتبسة، والصيغ غير المحسوبة
    def test_12_numbers_negative_separators_ambiguous_and_uncached_formulas(self):
        # أرقام سالبة وعربية وفواصل
        self.assertEqual(eng.parse_number("-1,234.56", policy="auto_strict").value, Decimal("-1234.56"))
        self.assertEqual(eng.parse_number("(1,234.56)", policy="auto_strict").value, Decimal("-1234.56"))
        self.assertEqual(eng.parse_number("1234.56-", policy="auto_strict").value, Decimal("-1234.56"))
        self.assertEqual(eng.parse_number("١٬٢٣٤٫٥٦", policy="auto_strict").value, Decimal("1234.56"))
        self.assertEqual(eng.parse_number("1.234,56", policy="auto_strict").value, Decimal("1234.56"))
        self.assertEqual(eng.parse_number("1,5", policy="auto_strict").status, "ambiguous")
        self.assertEqual(eng.parse_number("1,200", policy="auto_strict").status, "ambiguous")
        self.assertEqual(eng.parse_number("1.2.3", policy="auto_strict").status, "invalid")
        self.assertEqual(eng.parse_number(eng.UncachedFormulaCell("=SUM(A1:A5)")).status, "uncached_formula")

        # صيغ Excel غير محسوبة في المبالغ وفي حقول النطاق (لا تتحول لصفر ولا تُستبدل بـ IMPORT_PROFILE)
        with tempfile.TemporaryDirectory() as td:
            xlsx = Path(td) / "formulas.xlsx"
            wb = openpyxl.Workbook()
            ws = wb.active; ws.title = "بيانات"
            ws.append(["الشركة", "الفرع", "الفئة", "المستوى", "رقم الحساب", "اسم الحساب", "مدين", "دائن", "العملة"])
            ws.append(["شركة أ", "عدن", "عملاء", "مستقل", "101", "صيغة مدين", "=100+50", 0, "SAR"])
            ws.append(["=A1", "عدن", "عملاء", "مستقل", "102", "صيغة شركة", 100, 0, "SAR"])
            ws.append(["شركة أ", "=B1", "عملاء", "مستقل", "103", "صيغة فرع", 100, 0, "SAR"])
            ws.append([None, None, None, None, "104", "خلايا فارغة فعلياً", 100, 0, "SAR"])
            wb.save(xlsx); wb.close()

            cfg = {
                **eng.DEFAULT_CONFIG,
                "IMPORT_PROFILE": {
                    "default_company": "عالم الصلب",
                    "default_branch": "الحديدة",
                    "sheet_category_map": {"بيانات": "عملاء"},
                    "side_default_account_level": {"P1": "standalone"},
                },
            }
            logs = []
            df = eng.read_xlsx_sheet_safely(str(xlsx), "بيانات", logs)
            v, exc, sh, _ = eng.ingest_dataframe_as_records(df, "P1", xlsx.name, "بيانات", cfg, logs)
            self.assertTrue(sh.row_accounting.verified)
            self.assertEqual(len(exc), 3)
            self.assertEqual(len(v), 1)
            by_code = {r.effective_code: r for r in exc}
            self.assertEqual(by_code["101"].formula_sources.get("debit"), "=100+50")
            self.assertEqual(by_code["102"].company_source, "column:uncached_formula")
            self.assertEqual(by_code["102"].company_name, "")
            self.assertEqual(by_code["103"].branch_source, "column:uncached_formula")
            self.assertEqual(v[0].company_name, "عالم الصلب")
            self.assertEqual(v[0].company_source, "profile")

    # البند 13: العملات المفقودة والمجهولة والمتعارضة والعملات المخصصة
    def test_13_missing_unknown_conflicting_and_custom_currencies(self):
        # قياسية ومجهولة
        for raw, code in [("ري", "YER"), ("رس", "SAR"), ("رع", "OMR"), ("درهم إماراتي", "AED"), ("$$", "USD"), ("$$-OLD", "USD-OLD")]:
            res = eng.normalize_currency(raw)
            self.assertEqual((res.code, res.status), (code, "ok"))
        self.assertEqual(eng.normalize_currency("USN").status, "unknown")
        self.assertEqual(eng.normalize_currency("").status, "missing")

        # تعارض الخلية مع اسم الملف + عملة مفقودة + عملة مجهولة + override بلا approved_by
        df_bad = pd.DataFrame([
            ["الشركة", "الفرع", "الفئة", "المستوى", "رقم الحساب", "اسم الحساب", "مدين", "دائن", "العملة"],
            ["شركة أ", "عدن", "عملاء", "مستقل", "101", "مفقودة", "100", "0", ""],
            ["شركة أ", "عدن", "عملاء", "مستقل", "102", "مجهولة", "100", "0", "XYZ"],
            ["شركة أ", "عدن", "عملاء", "مستقل", "103", "متعارضة", "100", "0", "SAR"],
            ["شركة أ", "عدن", "عملاء", "مستقل", "104", "override بلا معتمد", "100", "0", "USN"],
        ])
        cfg_bad = {
            **eng.DEFAULT_CONFIG,
            "ALLOW_FILENAME_CURRENCY_INFERENCE": True,
            "IMPORT_PROFILE": {"currency_overrides": {"USN": {"code": "USD", "reason": "توحيد"}}},
        }
        logs = []
        v_bad, exc_bad, _, _ = eng.ingest_dataframe_as_records(df_bad, "P1", "كشف USD.xlsx", "Data", cfg_bad, logs)
        # 101 استُنتجت من اسم الملف USD لأن ALLOW_FILENAME_CURRENCY_INFERENCE=True، أما 102/103/104 فاستثناءات
        self.assertEqual(len(v_bad), 1)
        self.assertEqual(v_bad[0].currency_source, "inferred:filename")
        by_c = {r.effective_code: r for r in exc_bad}
        self.assertEqual(by_c["102"].currency_source, "column:unknown")
        self.assertEqual(by_c["103"].currency_source, "column:conflict")
        self.assertEqual(by_c["104"].currency_source, "profile:invalid_override")

        # عملة مخصصة معتمدة USD-NEW + override معتمد بـ approved_by وreason
        cfg_custom = {
            **eng.DEFAULT_CONFIG,
            "CUSTOM_CURRENCIES": {
                "USD-NEW": {"display_name": "دولار جديد", "approved_by": "مدير الحسابات", "reason": "عملة معتمدة"}
            },
            "IMPORT_PROFILE": {
                "currency_overrides": {
                    "USN": {"code": "USD-NEW", "approved_by": "مدير الحسابات", "reason": "تأكيد مالك البيانات"}
                }
            },
        }
        df_ok = pd.DataFrame([
            ["الشركة", "الفرع", "الفئة", "المستوى", "رقم الحساب", "اسم الحساب", "مدين", "دائن", "العملة"],
            ["شركة أ", "عدن", "عملاء", "مستقل", "105", "حساب مخصص", "250", "0", "USN"],
        ])
        v_ok, exc_ok, _, _ = eng.ingest_dataframe_as_records(df_ok, "P1", "f.xlsx", "Data", cfg_custom, logs)
        self.assertEqual(len(exc_ok), 0)
        self.assertEqual(v_ok[0].currency_code, "USD-NEW")
        self.assertEqual(v_ok[0].currency_source, "profile:override(USN)")


if __name__ == "__main__":
    unittest.main(verbosity=2)

