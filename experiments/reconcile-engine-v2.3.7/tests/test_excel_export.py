# -*- coding: utf-8 -*-
"""
اختبارات الانحدار لتغطية السجلات وتصدير Excel وقيم الفروقات ومراجع المصدر — المحرك v2.3.7
تغطي البنود 15 و16 و17 من القسم 6 في تقرير مراجعة v2.3.7.
"""
from __future__ import annotations

import sys
import tempfile
import unittest
from decimal import Decimal
from pathlib import Path

import openpyxl

_THIS_DIR = Path(__file__).resolve().parent
for _cand in (_THIS_DIR, _THIS_DIR.parent):
    if str(_cand) not in sys.path:
        sys.path.insert(0, str(_cand))

import reconcile_engine_v2_3_7 as eng


def _rec(
    rid: str,
    side: str,
    *,
    code: str = "",
    name: str = "",
    debit: str = "0",
    credit: str = "0",
    currency: str = "SAR",
    branch: str = "عدن",
    category: str = "عملاء",
    company: str = "شركة أ",
    level: str = "standalone",
    row: int = 2,
    src_file: str | None = None,
    src_sheet: str = "كشف_1",
) -> eng.SourceRecord:
    d = Decimal(debit)
    c = Decimal(credit)
    r = eng.SourceRecord(
        record_id=rid, side=side,
        source_file=src_file or f"{side}.xlsx", source_sheet=src_sheet, source_row=row,
        company_id=eng.normalize_arabic(company), company_name=company,
        branch_id=eng.normalize_arabic(branch), branch_name=branch,
        category_raw=category, category=eng.canonicalize_category(category),
        currency_raw=currency, currency_code=currency, currency_status="ok",
        account_level=level,
        account_code=code, account_name=name, norm_name=eng.normalize_arabic(name or code),
        debit_raw=debit, credit_raw=credit,
        debit_decimal=d, credit_decimal=c, net_decimal=d - c,
        has_gross_dc=True, is_control_row=False, is_valid=True,
    )
    r.source_identity_key = eng.build_source_identity_key(r)
    return r


def _sheets_for(p1_v, p2_v):
    return [
        eng.SheetImportResult(
            side="P1", source_file="P1.xlsx", source_sheet="كشف_1", status="ingested",
            total_non_empty_rows=len(p1_v) + 1, ingested_valid_rows=len(p1_v), exception_rows=0, blocking=False,
            row_accounting=eng.RowAccounting(post_header_rows=len(p1_v), valid_rows=len(p1_v)),
        ),
        eng.SheetImportResult(
            side="P2", source_file="P2.xlsx", source_sheet="كشف_1", status="ingested",
            total_non_empty_rows=len(p2_v) + 1, ingested_valid_rows=len(p2_v), exception_rows=0, blocking=False,
            row_accounting=eng.RowAccounting(post_header_rows=len(p2_v), valid_rows=len(p2_v)),
        ),
    ]


class TestExcelExportAndTraceabilityRegression(unittest.TestCase):
    """التحقق من تغطية record_id، قيم الفروقات الرقمية، صيغة التحقق المساعدة، ومراجع المصدر."""

    # البنود 15 و 16 و 17
    def test_15_16_17_full_record_id_coverage_numeric_diffs_helper_formula_and_sources(self):
        p1 = [
            _rec("P1_R000001", "P1", code="1001", name="شركة الأفق", debit="125.75", credit="0", row=5, src_file="عدن_قديم.xlsx", src_sheet="العملاء"),
            _rec("P1_R000002", "P1", code="1002", name="بنك الخليج", debit="500.00", credit="0", branch="B1", row=8, src_file="عدن_قديم.xlsx", src_sheet="البنوك"),
            _rec("P1_R000003", "P1", code="1003", name="عميل صنعاء", debit="300.00", credit="0", row=11, src_file="عدن_قديم.xlsx", src_sheet="العملاء"),
            _rec("P1_R000004", "P1", code="1004", name="حساب منفرد", debit="90.00", credit="0", row=15, src_file="عدن_قديم.xlsx", src_sheet="متنوعة"),
        ]
        p2 = [
            _rec("P2_R000001", "P2", code="1001", name="شركة الأفق", debit="100.00", credit="0", row=14, src_file="عدن_جديد.xlsx", src_sheet="كشف_العملاء"),
            _rec("P2_R000002", "P2", code="1002", name="بنك الخليج", debit="500.00", credit="0", branch="B2", row=19, src_file="عدن_جديد.xlsx", src_sheet="كشف_البنوك"),
            _rec("P2_R000003", "P2", code="1003", name="موردون عدن", debit="300.00", credit="0", row=22, src_file="عدن_جديد.xlsx", src_sheet="كشف_العملاء"),
        ]
        out = eng.run_reconciliation_pipeline(p1, [], p2, [], sheet_import_results=_sheets_for(p1, p2))
        self.assertTrue(out.coverage_verified)

        # البند 15: عدم تكرار أو فقدان أي record_id في النتائج
        expected_ids = {r.record_id for r in p1 + p2}
        seen_in_results = [rid for row in out.results for rid in (row.p1_record_ids + row.p2_record_ids)]
        self.assertEqual(len(seen_in_results), len(expected_ids))
        self.assertEqual(set(seen_in_results), expected_ids)

        with tempfile.TemporaryDirectory() as td:
            xlsx = Path(td) / "report_v237.xlsx"
            eng.export_formatted_excel(out, eng.DEFAULT_CONFIG, str(xlsx))

            # القراءة بـ data_only=True للتحقق من القيم الرقمية الثابتة للفروقات (البند 16)
            wb_val = openpyxl.load_workbook(xlsx, data_only=True)
            try:
                self.assertEqual(tuple(wb_val.sheetnames), eng.REPORT_SHEET_NAMES)
                self.assertEqual(wb_val.sheetnames, [
                    "لوحة المعلومات",
                    "الملخص والخلاصة",
                    "بيانات الملفات",
                    "نتيجة المطابقة والفروقات",
                    "سجل المراجعة والتدقيق",
                ])

                # التحقق من ورقة بيانات الملفات تحتوي جميع record_id السبعة بلا فقدان أو تكرار
                ws_raw = wb_val["بيانات الملفات"]
                raw_ids = [ws_raw.cell(r, 1).value for r in range(2, ws_raw.max_row + 1)]
                self.assertEqual(len(raw_ids), len(expected_ids))
                self.assertEqual(set(raw_ids), expected_ids)

                ws_res = wb_val["نتيجة المطابقة والفروقات"]
                self.assertTrue(ws_res.views.sheetView[0].rightToLeft)
                self.assertEqual(ws_res.freeze_panes, "A3")

                rows_by_p1 = {ws_res.cell(r, 4).value: (r, [ws_res.cell(r, c).value for c in range(1, 27)]) for r in range(3, ws_res.max_row + 1)}

                # 1001: فرق 25.75 كقيمة رقمية صريحة (ليست None) + مصدري الطرفين (البند 17)
                r1001_idx, v1001 = rows_by_p1["1001"]
                self.assertIsInstance(v1001[11], (int, float))
                self.assertAlmostEqual(v1001[11], 25.75, places=4)
                self.assertAlmostEqual(v1001[12], 0.0, places=4)
                self.assertAlmostEqual(v1001[13], 25.75, places=4)
                self.assertEqual(v1001[22], "عدن_قديم.xlsx | العملاء | صف 5")
                self.assertEqual(v1001[23], "عدن_جديد.xlsx | كشف_العملاء | صف 14")

                # 1002: رفض نطاق 1:1 متقابل (B1 ≠ B2) بلا فروقات + مصدري الطرفين
                _, v1002 = rows_by_p1["1002"]
                self.assertEqual(v1002[1], "B1 ≠ B2")
                self.assertEqual(v1002[7], "1002")
                self.assertIsNone(v1002[11])
                self.assertIsNone(v1002[13])
                self.assertEqual(v1002[22], "عدن_قديم.xlsx | البنوك | صف 8")
                self.assertEqual(v1002[23], "عدن_جديد.xlsx | كشف_البنوك | صف 19")

                # 1004: موجود في طرف واحد بفرق 90.0 ومصدر P1 فقط
                _, v1004 = rows_by_p1["1004"]
                self.assertAlmostEqual(v1004[13], 90.0, places=4)
                self.assertEqual(v1004[22], "عدن_قديم.xlsx | متنوعة | صف 15")
                self.assertIn(v1004[23], ("", None))
            finally:
                wb_val.close()

            # القراءة بـ data_only=False للتحقق من عمود الصيغة المساعدة المنفصل وتفعيل fullCalcOnLoad (البند 16)
            wb_frm = openpyxl.load_workbook(xlsx, data_only=False)
            try:
                self.assertTrue(wb_frm.calculation.fullCalcOnLoad)
                self.assertTrue(wb_frm.calculation.forceFullCalc)
                ws_f = wb_frm["نتيجة المطابقة والفروقات"]
                helper_val = ws_f.cell(r1001_idx, 26).value
                self.assertIsInstance(helper_val, str)
                self.assertTrue(helper_val.startswith("=IF(ABS("))
            finally:
                wb_frm.close()

            # قارئ مؤشرات لوحة المعلومات يعيد المفاتيح المعتمدة فقط
            ind = eng.read_summary_indicators_from_xlsx(str(xlsx))
            self.assertEqual(set(ind.keys()), set(eng.SUMMARY_INDICATOR_KEYS))
            self.assertEqual(ind["schema_version"], "2.3.7")
            self.assertEqual(ind["coverage_verified"], "نعم")
            self.assertEqual(ind["scope_rejected_candidates_count"], "1")


if __name__ == "__main__":
    unittest.main(verbosity=2)

