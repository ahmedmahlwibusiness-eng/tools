# -*- coding: utf-8 -*-
"""
اختبارات الانحدار لبوابات الاعتماد والحوكمة وقواعد الربط والأداء — المحرك v2.3.7
تغطي البند 18 من القسم 6 في تقرير مراجعة v2.3.7، إضافة لحوكمة القواعد وmanifest والأداء.
"""
from __future__ import annotations

import json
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
    main_code: str = "",
    is_control: bool = False,
    is_valid: bool = True,
    row: int = 2,
    currency_status: str = "ok",
) -> eng.SourceRecord:
    d = Decimal(debit)
    c = Decimal(credit)
    r = eng.SourceRecord(
        record_id=rid, side=side,
        source_file=f"{side}.xlsx", source_sheet="كشف_1", source_row=row,
        company_id=eng.normalize_arabic(company), company_name=company,
        branch_id=eng.normalize_arabic(branch), branch_name=branch,
        category_raw=category, category=eng.canonicalize_category(category),
        currency_raw=currency, currency_code=currency, currency_status=currency_status,
        account_level=level, main_account_code=main_code,
        account_code=code, account_name=name, norm_name=eng.normalize_arabic(name or code),
        debit_raw=debit, credit_raw=credit,
        debit_decimal=d, credit_decimal=c, net_decimal=d - c,
        has_gross_dc=True, is_control_row=is_control, is_valid=is_valid,
        import_warnings=[] if is_valid else ["استثناء تجريبي"],
    )
    r.source_identity_key = eng.build_source_identity_key(r)
    return r


def _sheets_for(p1_v, p2_v, p1_e=None, p2_e=None, break_row_acct: bool = False):
    p1_e = p1_e or []
    p2_e = p2_e or []
    p1_post = (len(p1_v) + len(p1_e) + 1) if break_row_acct else (len(p1_v) + len(p1_e))
    return [
        eng.SheetImportResult(
            side="P1", source_file="P1.xlsx", source_sheet="كشف_1", status="ingested",
            total_non_empty_rows=len(p1_v) + len(p1_e) + 1,
            ingested_valid_rows=len(p1_v), exception_rows=len(p1_e), blocking=False,
            row_accounting=eng.RowAccounting(post_header_rows=p1_post, valid_rows=len(p1_v), exception_rows=len(p1_e)),
        ),
        eng.SheetImportResult(
            side="P2", source_file="P2.xlsx", source_sheet="كشف_1", status="ingested",
            total_non_empty_rows=len(p2_v) + len(p2_e) + 1,
            ingested_valid_rows=len(p2_v), exception_rows=len(p2_e), blocking=False,
            row_accounting=eng.RowAccounting(post_header_rows=len(p2_v) + len(p2_e), valid_rows=len(p2_v), exception_rows=len(p2_e)),
        ),
    ]


class TestCertificationAndGovernanceRegression(unittest.TestCase):
    """بوابات الاعتماد الصارمة، حوكمة القواعد، حوكمة manifest، الأب الرقابي، والأداء."""

    # البند 18: منع الاعتماد عند وجود مراجعات أو استثناءات أو تغطية غير مكتملة أو غياب الاستيعاب
    def test_18_certification_blocked_by_reviews_exceptions_missing_sheets_and_incomplete_fuzzy(self):
        p1 = [_rec("P1_1", "P1", code="101", name="صندوق", debit="500")]
        p2 = [_rec("P2_1", "P2", code="101", name="صندوق", debit="500")]

        # 1) الحالة المثالية -> معتمد بالكامل
        out_ok = eng.run_reconciliation_pipeline(p1, [], p2, [], sheet_import_results=_sheets_for(p1, p2))
        self.assertTrue(out_ok.report_certified)
        self.assertTrue(out_ok.fully_reconciled_zero_diff)

        # 2) غياب sheet_import_results -> يمنع الاعتماد (إغلاق ثغرة all([]))
        out_no_sh = eng.run_reconciliation_pipeline(p1, [], p2, [], sheet_import_results=[])
        self.assertFalse(out_no_sh.row_accounting_verified)
        self.assertFalse(out_no_sh.source_ingestion_verified)
        self.assertFalse(out_no_sh.report_certified)

        # 3) وجود استثناء استيراد -> يمنع الاعتماد
        exc1 = [_rec("P1_E1", "P1", code="199", name="صف تالف", debit="0", is_valid=False, row=3)]
        out_exc = eng.run_reconciliation_pipeline(p1, exc1, p2, [], sheet_import_results=_sheets_for(p1, p2, p1_e=exc1))
        self.assertTrue(out_exc.has_blocking_import_errors)
        self.assertFalse(out_exc.report_certified)

        # 4) فشل row_accounting -> يمنع الاعتماد حتى مع تفعيل PREVALIDATED_RECORDS_MODE
        fp = eng.compute_records_fingerprint(p1, p2)
        cfg_pre = {
            "PREVALIDATED_RECORDS_MODE": True,
            "REQUIRE_PREVALIDATED_RECORDS_HASH": True,
            "PREVALIDATED_RECORDS_MANIFEST": {
                "source": "Onyx ERP",
                "approved_by": "أحمد محلوي",
                "verified_at": "2026-12-28T23:30:00+03:00",
                "evidence_ref": fp,
                "records_sha256": fp,
            },
        }
        out_bad_ra = eng.run_reconciliation_pipeline(
            p1, [], p2, [], config=cfg_pre, sheet_import_results=_sheets_for(p1, p2, break_row_acct=True)
        )
        self.assertFalse(out_bad_ra.report_certified)
        self.assertFalse(out_bad_ra.prevalidated_match_certified)

        # 5) وجود مرشح مرفوض لتعارض النطاق -> يمنع الاعتماد
        p1_r = [_rec("P1_1", "P1", code="101", name="بنك", debit="500", branch="B1")]
        p2_r = [_rec("P2_1", "P2", code="101", name="بنك", debit="500", branch="B2")]
        out_rej = eng.run_reconciliation_pipeline(p1_r, [], p2_r, [], sheet_import_results=_sheets_for(p1_r, p2_r))
        self.assertTrue(out_rej.has_pending_reviews)
        self.assertFalse(out_rej.report_certified)

    def test_prevalidated_manifest_strict_validation(self):
        p1 = [_rec("P1_1", "P1", code="101", name="صندوق", debit="500")]
        p2 = [_rec("P2_1", "P2", code="101", name="صندوق", debit="500")]
        fp = eng.compute_records_fingerprint(p1, p2)

        # تاريخ خاطئ أو مرجع اعتباطي -> مرفوض
        cfg_bad = {
            "PREVALIDATED_RECORDS_MODE": True,
            "PREVALIDATED_RECORDS_MANIFEST": {
                "source": "foo", "approved_by": "mgr", "verified_at": "not-a-date", "evidence_ref": "totally-fake"
            },
        }
        out_bad = eng.run_reconciliation_pipeline(p1, [], p2, [], config=cfg_bad, sheet_import_results=[])
        self.assertFalse(out_bad.prevalidated_match_certified)
        self.assertFalse(out_bad.report_certified)

        # manifest سليم ومربوط ببصمة السجلات -> prevalidated_match_certified=True وreport_certified=False
        cfg_ok = {
            "PREVALIDATED_RECORDS_MODE": True,
            "REQUIRE_PREVALIDATED_RECORDS_HASH": True,
            "PREVALIDATED_RECORDS_MANIFEST": {
                "source": "Onyx Verified SQL",
                "approved_by": "أحمد محلوي",
                "verified_at": "2026-12-28T23:30:00+03:00",
                "evidence_ref": fp,
                "records_sha256": fp,
            },
        }
        out_pre = eng.run_reconciliation_pipeline(p1, [], p2, [], config=cfg_ok, sheet_import_results=[])
        self.assertTrue(out_pre.prevalidated_match_certified)
        self.assertTrue(out_pre.prevalidated_hash_bound)
        self.assertFalse(out_pre.report_certified)
        self.assertFalse(out_pre.source_ingestion_verified)

    def test_saved_rules_governance_scopes_partial_and_corrupt_json_resilience(self):
        # 1) متانة تحميل JSON يحتوي أنواعاً تالفة في p1_keys_norm وp2_keys_norm دون TypeError
        with tempfile.TemporaryDirectory() as td:
            rfile = Path(td) / "rules.json"
            rfile.write_text(json.dumps({
                "schema_version": "2.3.7",
                "rules": [
                    {
                        "rule_id": "R_BAD_TYPES", "scope_type": "branch_specific",
                        "scope": {"company": "شركه ا", "branch": "عدن", "category": "عملاء", "currency": "SAR", "account_level": "standalone"},
                        "p1_keys": ["101"], "p2_keys": ["201"],
                        "p1_keys_norm": ["101", {}], "p2_keys_norm": [1, None],
                        "approved_by": "أحمد", "reason": "تالف",
                    },
                    {
                        "rule_id": "R_CW_OK", "scope_type": "company_wide",
                        "scope": {"company": "شركه ا", "branch": "", "category": "عملاء", "currency": "SAR", "account_level": "standalone"},
                        "p1_keys": ["301"], "p2_keys": ["401"],
                        "p1_keys_norm": ["301"], "p2_keys_norm": ["401"],
                        "approved_by": "أحمد", "reason": "توحيد فروع الشركة",
                    },
                ],
            }, ensure_ascii=False), encoding="utf-8")
            reg = eng.SavedRulesRegistry.load_from_file(str(rfile))
            self.assertEqual(len(reg.suspended_rules), 1)
            self.assertEqual(len(reg.rules), 1)

            # تطبيق company_wide مع ALLOW_COMPANY_WIDE_RULES=True وALLOW_CROSS_BRANCH_MATCH=False
            p1 = [_rec("P1_1", "P1", code="301", name="حساب عدن", debit="500", company="شركة أ", branch="عدن")]
            p2 = [_rec("P2_1", "P2", code="401", name="حساب صنعاء", debit="500", company="شركة أ", branch="صنعاء")]
            out = eng.run_reconciliation_pipeline(
                p1, [], p2, [],
                config={"ALLOW_COMPANY_WIDE_RULES": True, "ALLOW_CROSS_BRANCH_MATCH": False},
                rules_registry=reg, sheet_import_results=_sheets_for(p1, p2),
            )
            self.assertEqual(out.results[0].status, "مطابق مؤكد")
            self.assertTrue(out.report_certified)

        # 2) منع عزل حساب أب عام بلا هوية شركة تلقائياً
        p1_ctrl = [
            _rec("P1_P", "P1", code="1200", main_code="1200", name="أب بلا شركة", debit="200", company="", branch="", level="main", is_control=True, row=2),
            _rec("P1_C", "P1", code="120001", main_code="1200", name="ابن بلا شركة", debit="200", company="", branch="", level="analytic", row=3),
        ]
        out_ctrl = eng.run_reconciliation_pipeline(p1_ctrl, [], [], [], config={"ALLOW_COMPANY_WIDE_CONTROL_PARENT": True})
        self.assertTrue(any(r.status == "فحص رقابي" for r in out_ctrl.results))
        self.assertFalse(out_ctrl.report_certified)

    def test_large_scale_6000_records_regression_and_export(self):
        p1 = [_rec(f"P1_R{i+1:06d}", "P1", code=f"C{i:05d}", name=f"عميل {i:05d}", debit="100", currency="USD", row=i + 2) for i in range(3000)]
        p2 = [_rec(f"P2_R{i+1:06d}", "P2", code=f"C{i:05d}", name=f"عميل {i:05d}", debit="100", currency="USD", row=i + 2) for i in range(3000)]
        out = eng.run_reconciliation_pipeline(p1, [], p2, [], sheet_import_results=_sheets_for(p1, p2))
        self.assertTrue(out.coverage_verified)
        self.assertTrue(out.report_certified)
        self.assertTrue(out.fully_reconciled_zero_diff)

        with tempfile.TemporaryDirectory() as td:
            xlsx = Path(td) / "perf_6000.xlsx"
            bd = eng.export_formatted_excel(out, eng.DEFAULT_CONFIG, str(xlsx))
            self.assertLess(bd["total_export_seconds"], 15.0)
            wb = openpyxl.load_workbook(xlsx, read_only=True, data_only=True)
            try:
                self.assertEqual(tuple(wb.sheetnames), eng.REPORT_SHEET_NAMES)
                r3 = next(wb["نتيجة المطابقة والفروقات"].iter_rows(min_row=3, max_row=3, values_only=True))
                self.assertEqual((r3[11], r3[12], r3[13]), (0.0, 0.0, 0.0))
            finally:
                wb.close()


if __name__ == "__main__":
    unittest.main(verbosity=2)

