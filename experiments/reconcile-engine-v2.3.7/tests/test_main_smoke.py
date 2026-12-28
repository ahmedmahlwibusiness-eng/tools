from __future__ import annotations

import tempfile
import unittest
from decimal import Decimal
from pathlib import Path

import openpyxl

import reconcile_engine_v2_3_7 as eng


def _record(record_id: str, side: str) -> eng.SourceRecord:
    company = "شركة الاختبار"
    branch = "عدن"
    name = "حساب العملاء"
    amount = Decimal("125.75")
    record = eng.SourceRecord(
        record_id=record_id,
        side=side,
        source_file=f"{side}.xlsx",
        source_sheet="العملاء",
        source_row=2,
        company_id=eng.normalize_arabic(company),
        company_name=company,
        branch_id=eng.normalize_arabic(branch),
        branch_name=branch,
        category_raw="عملاء",
        category=eng.canonicalize_category("عملاء"),
        currency_raw="YER",
        currency_code="YER",
        currency_status="ok",
        account_level="standalone",
        main_account_code="",
        account_code="1001",
        account_name=name,
        norm_name=eng.normalize_arabic(name),
        debit_raw=str(amount),
        credit_raw="0",
        debit_decimal=amount,
        credit_decimal=Decimal("0"),
        net_decimal=amount,
        has_gross_dc=True,
        is_control_row=False,
        is_valid=True,
    )
    record.source_identity_key = eng.build_source_identity_key(record)
    return record


def _sheet_result(side: str) -> eng.SheetImportResult:
    return eng.SheetImportResult(
        side=side,
        source_file=f"{side}.xlsx",
        source_sheet="العملاء",
        status="ingested",
        total_non_empty_rows=2,
        ingested_valid_rows=1,
        exception_rows=0,
        blocking=False,
        row_accounting=eng.RowAccounting(
            post_header_rows=1,
            valid_rows=1,
            exception_rows=0,
        ),
    )


class ReconciliationEngineV237SmokeTests(unittest.TestCase):
    def test_engine_version_and_decimal_number_parsing(self):
        self.assertEqual(eng.ENGINE_VERSION, "2.3.7")
        parsed = eng.parse_number("1,234.50", policy="auto_strict")
        self.assertEqual(parsed.status, "ok")
        self.assertEqual(parsed.value, Decimal("1234.50"))

    def test_financial_comparison_checks_debit_credit_and_net(self):
        result = eng.compare_financials(
            Decimal("100"), Decimal("20"),
            Decimal("100"), Decimal("20"),
            mirror_mode=False,
            tol=Decimal("0.01"),
        )
        self.assertEqual(result.outcome, "exact_match")
        self.assertEqual(result.diff_debit, Decimal("0.00"))
        self.assertEqual(result.diff_credit, Decimal("0.00"))
        self.assertEqual(result.diff_net, Decimal("0.00"))

    def test_pipeline_and_five_sheet_excel_export(self):
        p1 = [_record("P1_1", "P1")]
        p2 = [_record("P2_1", "P2")]
        output = eng.run_reconciliation_pipeline(
            p1,
            [],
            p2,
            [],
            sheet_import_results=[_sheet_result("P1"), _sheet_result("P2")],
        )
        self.assertEqual(len(output.results), 1)
        self.assertEqual(output.results[0].status, "مطابق مؤكد")
        self.assertTrue(output.coverage_verified)

        with tempfile.TemporaryDirectory() as temp_dir:
            report_path = Path(temp_dir) / "reconcile-v237.xlsx"
            summary = eng.export_formatted_excel(
                output,
                eng.DEFAULT_CONFIG,
                str(report_path),
            )
            self.assertTrue(report_path.exists())
            self.assertGreater(report_path.stat().st_size, 0)
            workbook = openpyxl.load_workbook(report_path, data_only=True)
            try:
                self.assertEqual(
                    workbook.sheetnames,
                    [
                        "لوحة المعلومات",
                        "الملخص والخلاصة",
                        "بيانات الملفات",
                        "نتيجة المطابقة والفروقات",
                        "سجل المراجعة والتدقيق",
                    ],
                )
            finally:
                workbook.close()
            self.assertTrue(summary)


if __name__ == "__main__":
    unittest.main()
