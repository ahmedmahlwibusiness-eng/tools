# -*- coding: utf-8 -*-
"""
اختبارات الانحدار لمنطق المطابقة والنطاق والفهرسة والفروقات — المحرك v2.3.7
تغطي البنود 1 إلى 9 والبند 14 من القسم 6 في تقرير مراجعة v2.3.7.
"""
from __future__ import annotations

import sys
import unittest
from decimal import Decimal
from pathlib import Path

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
    row: int = 2,
    src_file: str | None = None,
    src_sheet: str = "كشف_1",
    currency_status: str = "ok",
) -> eng.SourceRecord:
    d = Decimal(debit)
    c = Decimal(credit)
    r = eng.SourceRecord(
        record_id=rid, side=side,
        source_file=src_file or f"{side}.xlsx", source_sheet=src_sheet, source_row=row,
        company_id=eng.normalize_arabic(company), company_name=company,
        branch_id=eng.normalize_arabic(branch), branch_name=branch,
        category_raw=category, category=eng.canonicalize_category(category),
        currency_raw=currency, currency_code=currency, currency_status=currency_status,
        account_level=level, main_account_code=main_code,
        account_code=code, account_name=name, norm_name=eng.normalize_arabic(name or code),
        debit_raw=debit, credit_raw=credit,
        debit_decimal=d, credit_decimal=c, net_decimal=d - c,
        has_gross_dc=True, is_control_row=is_control, is_valid=True,
    )
    r.source_identity_key = eng.build_source_identity_key(r)
    return r


def _sheets_for(p1_v, p2_v, p1_e=None, p2_e=None):
    p1_e = p1_e or []
    p2_e = p2_e or []
    return [
        eng.SheetImportResult(
            side="P1", source_file="P1.xlsx", source_sheet="كشف_1", status="ingested",
            total_non_empty_rows=len(p1_v) + len(p1_e) + 1,
            ingested_valid_rows=len(p1_v), exception_rows=len(p1_e), blocking=False,
            row_accounting=eng.RowAccounting(post_header_rows=len(p1_v) + len(p1_e), valid_rows=len(p1_v), exception_rows=len(p1_e)),
        ),
        eng.SheetImportResult(
            side="P2", source_file="P2.xlsx", source_sheet="كشف_1", status="ingested",
            total_non_empty_rows=len(p2_v) + len(p2_e) + 1,
            ingested_valid_rows=len(p2_v), exception_rows=len(p2_e), blocking=False,
            row_accounting=eng.RowAccounting(post_header_rows=len(p2_v) + len(p2_e), valid_rows=len(p2_v), exception_rows=len(p2_e)),
        ),
    ]


class TestMatchingAndScopeRegression(unittest.TestCase):
    """اختبارات المطابقة، تعارض الاسم، الأسماء البديلة، النطاق، الفهرسة، والفروقات."""

    # البند 1: تطابق رقم الحساب مع اسم مطابق أو اختلاف إملائي مقبول
    def test_01_code_match_exact_and_acceptable_spelling_variation(self):
        p1 = [
            _rec("P1_1", "P1", code="1001", name="شركة الأفق للتجارة", debit="1000", row=2),
            _rec("P1_2", "P1", code="1002", name="مؤسسة الساحل الحديثة للمقاولات", debit="500", row=3),
        ]
        p2 = [
            _rec("P2_1", "P2", code="1001", name="شركه الافق للتجاره", debit="1000", row=2),
            _rec("P2_2", "P2", code="1002", name="موسسة الساحل الحديثه للمقاولات", debit="500", row=3),
        ]
        out = eng.run_reconciliation_pipeline(p1, [], p2, [], sheet_import_results=_sheets_for(p1, p2))
        self.assertEqual(len(out.results), 2)
        self.assertTrue(all(r.status == "مطابق مؤكد" for r in out.results))
        self.assertTrue(out.report_certified)
        self.assertTrue(out.fully_reconciled_zero_diff)

    # البند 2: تطابق رقم الحساب مع اسم مختلف جوهرياً
    def test_02_code_match_with_substantially_different_name_routed_to_review(self):
        p1 = [_rec("P1_1", "P1", code="1001", name="عميل صنعاء التجاري", debit="1000")]
        p2 = [_rec("P2_1", "P2", code="1001", name="موردون عدن", debit="1000")]
        out = eng.run_reconciliation_pipeline(p1, [], p2, [], sheet_import_results=_sheets_for(p1, p2))

        self.assertEqual(len(out.results), 1)
        row = out.results[0]
        self.assertEqual(row.status, "تطابق رقم مع تعارض اسم – مراجعة")
        self.assertEqual(row.p1_no, "1001")
        self.assertEqual(row.p2_no, "1001")
        self.assertIsNone(row.diff_debit)
        self.assertIsNone(row.diff_net)
        self.assertFalse(out.report_certified)

    # البند 3: الاسم البديل المصرح به مقابل الاسم غير المصرح به
    def test_03_authorized_alias_rule_vs_unauthorized_alias(self):
        p1 = [_rec("P1_1", "P1", code="1001", name="العميل القديم س", debit="750")]
        p2 = [_rec("P2_1", "P2", code="1001", name="المسمى الجديد ص", debit="750")]

        # بدون قاعدة معتمدة -> يمنع الاعتماد الآلي
        out_unauth = eng.run_reconciliation_pipeline(p1, [], p2, [], sheet_import_results=_sheets_for(p1, p2))
        self.assertEqual(out_unauth.results[0].status, "تطابق رقم مع تعارض اسم – مراجعة")
        self.assertFalse(out_unauth.report_certified)

        # مع قاعدة ربط موثقة ومعتمدة -> يعتمد آلياً مع توثيق القاعدة
        reg = eng.SavedRulesRegistry()
        reg.approve_and_add_rule(
            rule_id="R_ALIAS_OK", p1_keys=["1001"], p2_keys=["1001"],
            currency="SAR", category="عملاء", account_level="standalone",
            scope_type="branch_specific", company="شركة أ", branch="عدن",
            approved_by="مدير المراجعة", reason="إعادة تسمية معتمدة في الدليل الجديد",
        )
        out_auth = eng.run_reconciliation_pipeline(p1, [], p2, [], rules_registry=reg, sheet_import_results=_sheets_for(p1, p2))
        self.assertEqual(len(out_auth.results), 1)
        self.assertEqual(out_auth.results[0].status, "مطابق مؤكد")
        self.assertIn("R_ALIAS_OK", out_auth.results[0].match_key_used)
        self.assertTrue(out_auth.report_certified)

    # البند 4: اختلاف الشركة والفرع والفئة ومستوى الحساب
    def test_04_company_branch_category_and_account_level_mismatches(self):
        # أ) اختلاف الشركة -> صف رفض 1:1 متقابل بلا فروقات
        p1_co = [_rec("P1_1", "P1", code="201", name="صندوق عدن", debit="400", company="شركة أ", branch="عدن")]
        p2_co = [_rec("P2_1", "P2", code="201", name="صندوق عدن", debit="400", company="شركة ب", branch="عدن")]
        out_co = eng.run_reconciliation_pipeline(p1_co, [], p2_co, [], sheet_import_results=_sheets_for(p1_co, p2_co))
        self.assertEqual(len(out_co.results), 1)
        self.assertEqual(out_co.results[0].status, "مرشح موجود – مرفوض بسبب تعارض النطاق")
        self.assertEqual(out_co.results[0].classification, "تعارض الشركة [1:1]")
        self.assertIsNone(out_co.results[0].diff_net)

        # ب) اختلاف الفرع -> صف رفض 1:1 متقابل بلا فروقات مع B1 ≠ B2
        p1_br = [_rec("P1_1", "P1", code="202", name="بنك عدن", debit="600", branch="B1")]
        p2_br = [_rec("P2_1", "P2", code="202", name="بنك عدن", debit="600", branch="B2")]
        out_br = eng.run_reconciliation_pipeline(p1_br, [], p2_br, [], sheet_import_results=_sheets_for(p1_br, p2_br))
        self.assertEqual(len(out_br.results), 1)
        self.assertEqual(out_br.results[0].status, "مرشح موجود – مرفوض بسبب تعارض النطاق")
        self.assertEqual(out_br.results[0].classification, "تعارض الفرع/الإقليم [1:1]")
        self.assertEqual(out_br.results[0].region, "B1 ≠ B2")
        self.assertIsNone(out_br.results[0].diff_net)

        # ج) اختلاف الفئة (عملاء مقابل موردين) -> مراجعة 1:1 بلا اعتماد آلي
        p1_cat = [_rec("P1_1", "P1", code="203", name="شركة السلام", debit="300", category="عملاء")]
        p2_cat = [_rec("P2_1", "P2", code="203", name="شركة السلام", debit="300", category="موردين")]
        out_cat = eng.run_reconciliation_pipeline(p1_cat, [], p2_cat, [], sheet_import_results=_sheets_for(p1_cat, p2_cat))
        self.assertEqual(len(out_cat.results), 1)
        self.assertEqual(out_cat.results[0].status, "يحتاج مراجعة")
        self.assertIn("تعارض الفئة", out_cat.results[0].scope_compatibility)
        self.assertFalse(out_cat.report_certified)

        # د) اختلاف مستوى الحساب (analytic مقابل standalone) -> مراجعة 1:1 بلا اعتماد آلي
        p1_lv = [_rec("P1_1", "P1", code="204", name="حساب نقدية", debit="300", level="analytic")]
        p2_lv = [_rec("P2_1", "P2", code="204", name="حساب نقدية", debit="300", level="standalone")]
        out_lv = eng.run_reconciliation_pipeline(p1_lv, [], p2_lv, [], sheet_import_results=_sheets_for(p1_lv, p2_lv))
        self.assertEqual(len(out_lv.results), 1)
        self.assertEqual(out_lv.results[0].status, "يحتاج مراجعة")
        self.assertIn("مستوى الحساب", out_lv.results[0].scope_compatibility)
        self.assertFalse(out_lv.report_certified)

    # البند 5: نقص بيانات النطاق في طرف واحد أو الطرفين
    def test_05_missing_scope_in_one_or_both_sides_blocks_auto_match(self):
        cases = [
            # نقص الشركة في طرف واحد
            (_rec("P1_1", "P1", code="301", name="صندوق", debit="100", company=""),
             _rec("P2_1", "P2", code="301", name="صندوق", debit="100", company="شركة أ")),
            # نقص الفرع في طرف واحد حتى مع تفعيل ALLOW_CROSS_BRANCH_MATCH=True
            (_rec("P1_1", "P1", code="302", name="صندوق", debit="100", branch=""),
             _rec("P2_1", "P2", code="302", name="صندوق", debit="100", branch="عدن")),
            # نقص الفئة في الطرفين
            (_rec("P1_1", "P1", code="303", name="صندوق", debit="100", category=""),
             _rec("P2_1", "P2", code="303", name="صندوق", debit="100", category="")),
            # مستوى غير محدد (unknown)
            (_rec("P1_1", "P1", code="304", name="صندوق", debit="100", level="unknown"),
             _rec("P2_1", "P2", code="304", name="صندوق", debit="100", level="standalone")),
        ]
        cfg = {"ALLOW_CROSS_BRANCH_MATCH": True}
        for r1, r2 in cases:
            out = eng.run_reconciliation_pipeline([r1], [], [r2], [], config=cfg, sheet_import_results=_sheets_for([r1], [r2]))
            self.assertEqual(out.results[0].status, "يحتاج مراجعة", f"Failed for code={r1.effective_code}")
            self.assertFalse(out.report_certified)

    # البند 6: عملتان مختلفتان مع رقم حساب واحد
    def test_06_different_currencies_same_account_code_stay_separated(self):
        p1 = [_rec("P1_1", "P1", code="401", name="بنك الكريمي", debit="1000", currency="USD")]
        p2 = [_rec("P2_1", "P2", code="401", name="بنك الكريمي", debit="500000", currency="YER")]
        out = eng.run_reconciliation_pipeline(p1, [], p2, [], sheet_import_results=_sheets_for(p1, p2))

        self.assertEqual(len(out.rejected_candidates), 1)
        self.assertEqual(out.rejected_candidates[0].conflict_type, "تعارض العملة")
        self.assertEqual(len(out.results), 2)
        self.assertEqual({r.currency for r in out.results}, {"USD", "YER"})
        self.assertTrue(all(r.diff_net is None for r in out.results))
        self.assertEqual(out.currency_totals["USD"]["p1_debit"], Decimal("1000"))
        self.assertEqual(out.currency_totals["YER"]["p2_debit"], Decimal("500000"))

    # البند 7: 1:1 و1:N وN:M ومنع اختلاق المقابلات الفردية
    def test_07_one_to_one_one_to_many_and_many_to_many_without_fabricated_pairs(self):
        # 1:N في رفض النطاق
        p1_1n = [_rec("P1_1", "P1", code="501", name="عميل متعدد", debit="500", branch="عدن")]
        p2_1n = [
            _rec("P2_1", "P2", code="501", name="عميل متعدد", debit="200", branch="صنعاء", row=2),
            _rec("P2_2", "P2", code="501", name="عميل متعدد", debit="300", branch="تعز", row=3),
        ]
        out_1n = eng.run_reconciliation_pipeline(p1_1n, [], p2_1n, [], sheet_import_results=_sheets_for(p1_1n, p2_1n))
        self.assertEqual(len(out_1n.results), 3)
        self.assertTrue(all((r.p1_no == "" or r.p2_no == "") for r in out_1n.results))

        # N:M (2:2) في تعدد مرشحي نفس الكود -> 4 صفوف منفصلة مرتبطة بنفس معرف المجموعة
        p1_nm = [
            _rec("P1_1", "P1", code="502", name="حساب أ", debit="100", row=2),
            _rec("P1_2", "P1", code="502", name="حساب ب", debit="200", row=3),
        ]
        p2_nm = [
            _rec("P2_1", "P2", code="502", name="حساب ج", debit="100", row=2),
            _rec("P2_2", "P2", code="502", name="حساب د", debit="200", row=3),
        ]
        out_nm = eng.run_reconciliation_pipeline(p1_nm, [], p2_nm, [], sheet_import_results=_sheets_for(p1_nm, p2_nm))
        self.assertEqual(len(out_nm.review_groups), 1)
        self.assertEqual(len(out_nm.results), 4)
        self.assertEqual(len({r.review_group_id for r in out_nm.results}), 1)
        self.assertTrue(all("مقارنة جماعية (2 مقابل 2) وليست مطابقة فردية" in r.note for r in out_nm.results))
        self.assertTrue(all((r.p1_no == "" or r.p2_no == "") for r in out_nm.results))

        # 1:N مقترح تجميعي بالمبلغ
        p1_sub = [_rec("P1_1", "P1", code="503", name="مجمع فواتير", debit="1000")]
        p2_sub = [
            _rec("P2_1", "P2", code="601", name="فاتورة أولى", debit="400", row=2),
            _rec("P2_2", "P2", code="602", name="فاتورة ثانية", debit="600", row=3),
        ]
        out_sub = eng.run_reconciliation_pipeline(p1_sub, [], p2_sub, [], sheet_import_results=_sheets_for(p1_sub, p2_sub))
        self.assertEqual(len(out_sub.review_groups), 1)
        self.assertIn("تجميعية", out_sub.review_groups[0].stage)
        self.assertEqual(len(out_sub.results), 3)

    # البندان 8 و 9: الفهرسة الضبابية الكاملة والجزئية وحدود fallback ومنع «طرف واحد» عند عدم الاكتمال
    def test_08_and_09_fuzzy_full_vs_partial_fallback_and_no_one_sided_when_incomplete(self):
        p1 = [
            _rec("P1_1", "P1", code="A1", name="مؤسسة الشرق الأولى", debit="111", row=2),
            _rec("P1_2", "P1", code="A2", name="شركة الغرب الثانية", debit="237", row=3),
        ]
        p2 = [
            _rec("P2_1", "P2", code="B1", name="منشأة الشمال الثالثة", debit="589", row=2),
            _rec("P2_2", "P2", code="B2", name="مجمع الجنوب الرابعة", debit="941", row=3),
        ]

        # أ) فحص كامل (exact scan) -> يسمح بـ «موجود في طرف واحد» مع اكتمال الفحص = نعم
        out_full = eng.run_reconciliation_pipeline(p1, [], p2, [], sheet_import_results=_sheets_for(p1, p2))
        self.assertTrue(out_full.fuzzy_full_coverage_verified)
        self.assertEqual(len(out_full.incomplete_search_records), 0)
        self.assertTrue(all(r.status == "موجود في طرف واحد" and r.search_completed == "نعم" for r in out_full.results))

        # ب) blocking مع fallback كافٍ (fallback_limit=10 >= 4) -> يفحص كامل الأزواج وتبقى التغطية مكتملة
        cfg_fb_ok = {"FUZZY_BLOCKING_ENABLED": True, "FUZZY_EXACT_SCAN_LIMIT": 1, "FUZZY_FALLBACK_MAX_PAIRS": 10}
        out_fb_ok = eng.run_reconciliation_pipeline(p1, [], p2, [], config=cfg_fb_ok, sheet_import_results=_sheets_for(p1, p2))
        self.assertTrue(out_fb_ok.fuzzy_full_coverage_verified)
        self.assertEqual(out_fb_ok.performance["fuzzy_unscanned_pairs"], 0)
        self.assertEqual(len(out_fb_ok.incomplete_search_records), 0)

        # ج) blocking مع تعطيل fallback (0) -> يُمنع «موجود في طرف واحد» وتظهر «لم يكتمل البحث عن مقابل»
        cfg_fb_zero = {"FUZZY_BLOCKING_ENABLED": True, "FUZZY_EXACT_SCAN_LIMIT": 1, "FUZZY_FALLBACK_MAX_PAIRS": 0}
        out_inc = eng.run_reconciliation_pipeline(p1, [], p2, [], config=cfg_fb_zero, sheet_import_results=_sheets_for(p1, p2))
        self.assertFalse(out_inc.fuzzy_full_coverage_verified)
        self.assertEqual(out_inc.performance["fuzzy_unscanned_pairs"], 4)
        self.assertEqual(len(out_inc.incomplete_search_records), 4)
        self.assertTrue(all(r.status == "لم يكتمل البحث عن مقابل" for r in out_inc.results))
        self.assertTrue(all(r.status != "موجود في طرف واحد" for r in out_inc.results))
        self.assertFalse(out_inc.report_certified)

        # د) انتقال عدم الاكتمال إلى مجموعة مراجعة تساوي المبلغ وإلى صف رفض النطاق 1:1
        p1_eq = [
            _rec("P1_1", "P1", code="X1", name="مصرف الساحل", debit="500", branch="B1", row=2),
            _rec("P1_2", "P1", code="X2", name="شركة مستقلة أ", debit="500", branch="B1", row=3),
        ]
        p2_eq = [
            _rec("P2_1", "P2", code="X1", name="مصرف الساحل", debit="500", branch="B2", row=2),
            _rec("P2_2", "P2", code="Y2", name="منشأة مستقلة ب", debit="500", branch="B1", row=3),
        ]
        out_prop = eng.run_reconciliation_pipeline(p1_eq, [], p2_eq, [], config=cfg_fb_zero, sheet_import_results=_sheets_for(p1_eq, p2_eq))
        self.assertFalse(out_prop.fuzzy_full_coverage_verified)
        self.assertEqual(len(out_prop.incomplete_search_records), 4)
        self.assertTrue(all(r.search_completed.startswith("لا") for r in out_prop.results))

    # البند 14: فروقات المدين والدائن والصافي ووضع MIRROR_MODE والتسامح TOLERANCE
    def test_14_debit_credit_net_diffs_mirror_mode_and_tolerance(self):
        # أ) تساوي الصافي (100) مع اختلاف المدين/الدائن (200/100 مقابل 100/0)
        p1_dc = [_rec("P1_1", "P1", code="801", name="حساب جاري", debit="200", credit="100")]
        p2_dc = [_rec("P2_1", "P2", code="801", name="حساب جاري", debit="100", credit="0")]
        out_dc = eng.run_reconciliation_pipeline(p1_dc, [], p2_dc, [], sheet_import_results=_sheets_for(p1_dc, p2_dc))
        r_dc = out_dc.results[0]
        self.assertEqual(r_dc.status, "تساوي الصافي مع اختلاف المدين/الدائن")
        self.assertEqual(r_dc.diff_debit, Decimal("100.00"))
        self.assertEqual(r_dc.diff_credit, Decimal("100.00"))
        self.assertEqual(r_dc.diff_net, Decimal("0.00"))

        # ب) وضع المرآة MIRROR_MODE=True (مدين P1=500 يقابل دائن P2=500 -> مطابق مؤكد)
        p1_mir = [_rec("P1_1", "P1", code="802", name="جاري الشركة الأم", debit="500", credit="0")]
        p2_mir = [_rec("P2_1", "P2", code="802", name="جاري الشركة الأم", debit="0", credit="500")]
        out_mir = eng.run_reconciliation_pipeline(
            p1_mir, [], p2_mir, [], config={"MIRROR_MODE": True}, sheet_import_results=_sheets_for(p1_mir, p2_mir)
        )
        self.assertEqual(out_mir.results[0].status, "مطابق مؤكد")
        self.assertEqual(out_mir.results[0].diff_net, Decimal("0.00"))

        # ج) التسامح TOLERANCE=0.05 (فرق 0.04 يُطابق، وفرق 0.25 يظهر كفرق رصيد)
        p1_tol = [
            _rec("P1_1", "P1", code="803", name="عميل سماحية", debit="100.04", row=2),
            _rec("P1_2", "P1", code="804", name="عميل فرق", debit="100.25", row=3),
        ]
        p2_tol = [
            _rec("P2_1", "P2", code="803", name="عميل سماحية", debit="100.00", row=2),
            _rec("P2_2", "P2", code="804", name="عميل فرق", debit="100.00", row=3),
        ]
        out_tol = eng.run_reconciliation_pipeline(
            p1_tol, [], p2_tol, [], config={"TOLERANCE": Decimal("0.05")}, sheet_import_results=_sheets_for(p1_tol, p2_tol)
        )
        by_no = {r.p1_no: r for r in out_tol.results}
        self.assertEqual(by_no["803"].status, "مطابق مؤكد")
        self.assertEqual(by_no["803"].diff_debit, Decimal("0.00"))
        self.assertEqual(by_no["804"].status, "فرق رصيد")
        self.assertEqual(by_no["804"].diff_debit, Decimal("0.25"))


if __name__ == "__main__":
    unittest.main(verbosity=2)

