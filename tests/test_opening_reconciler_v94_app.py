import gzip
import json
import tempfile
import unittest
from pathlib import Path
import openpyxl

ROOT = Path(__file__).resolve().parents[1]
ASSET_ROOT = ROOT / 'assets' / 'python'

def load_bundle():
    parts = []
    for index in range(9):
        parts.append((ASSET_ROOT / f'opening-reconciler-v94.py.gz.part{index:02d}').read_bytes())
    source = gzip.decompress(b''.join(parts)).decode('utf-8')
    module = {}
    exec(compile(source, 'opening_reconciler_v94_browser.py', 'exec'), module)
    return module

MODULE = load_bundle()

class OpeningReconcilerV94BrowserAdapterTests(unittest.TestCase):
    def make_book(self, path, sheet_name, rows):
        wb = openpyxl.Workbook()
        ws = wb.active; ws.title = sheet_name
        for row in rows: ws.append(row)
        wb.save(path); wb.close()

    def test_two_independent_groups_and_dashboard_xlsx(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp); left = root / 'left.xlsx'; right = root / 'right.xlsx'; report = root / 'report.xlsx'
            headers = ['رقم الحساب', 'اسم الحساب', 'العملة', 'مدين', 'دائن']
            self.make_book(left, 'الصندوق', [headers, ['1101', 'الصندوق الرئيسي', 'USD', 1000, 0]])
            self.make_book(right, 'الصندوق', [headers, ['1101', 'الصندوق الرئيسي', 'USD', 1000, 0]])
            payload = {'left': [{'path': str(left), 'name': 'left.xlsx'}], 'right': [{'path': str(right), 'name': 'right.xlsx'}],
                       'leftLabel': 'المجموعة الأولى', 'rightLabel': 'المجموعة الثانية'}
            output = json.loads(MODULE['tg_opening_run_files'](json.dumps(payload, ensure_ascii=False), str(report)))
            self.assertTrue(output['ok']); self.assertEqual(output['version'], '9.4')
            self.assertEqual(output['old'][0]['sourceFile'], 'left.xlsx'); self.assertEqual(output['fresh'][0]['sourceFile'], 'right.xlsx')
            wb = openpyxl.load_workbook(report, data_only=False)
            try:
                self.assertEqual(wb.sheetnames, list(MODULE['REPORT_SHEETS']))
                dash = wb['لوحة المعلومات']; self.assertEqual(len(dash._charts), 3); self.assertEqual(len(dash.data_validations.dataValidation), 4)
                meta = json.loads(MODULE['tg_opening_report_metadata'](str(report)))
                self.assertEqual((meta['sheets'], meta['charts'], meta['validations']), (5, 3, 4))
                self.assertTrue(meta['coverage'])
            finally: wb.close()

    def test_app_category_profile_preserves_opening_tool_taxonomy(self):
        policy = MODULE['_tg_opening_app_policy']()
        expected = {'العملاء','الموردين المحليين','سلف وعهد الموظفين','المشاريع','المقاولين ومنفذي الاتفاقيات','ذمم مدينة أخرى','جهات ومصالح حكومية','الصناديق والبنوك والمخازن'}
        self.assertEqual(set(policy['category_keywords']), expected)
        for name in ['الموردين المحليين','سلف وعهد الموظفين','المشاريع','المقاولين ومنفذي الاتفاقيات']:
            self.assertEqual(MODULE['classify_sheet_category'](name, policy), name)

    def test_manual_review_approval_exports_new_report_and_keeps_unselected_candidates(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp); left = root / 'left.xlsx'; right = root / 'right.xlsx'; report = root / 'report.xlsx'
            headers = ['رقم الحساب', 'اسم الحساب', 'العملة', 'مدين', 'دائن']
            self.make_book(left, 'حسابات', [headers, ['L-1', 'صندوق فرع المكلا', 'USD', 1000, 0]])
            self.make_book(right, 'حسابات', [headers, ['R-1', 'صندوق فرع المكلا', 'USD', 1000, 0], ['R-2', 'صندوق فرع المكلا', 'USD', 1000, 0]])
            payload = {'left': [{'path': str(left), 'name': 'left.xlsx'}], 'right': [{'path': str(right), 'name': 'right.xlsx'}]}
            result = json.loads(MODULE['tg_opening_run_files'](json.dumps(payload), str(report)))
            item = next((x for x in result['review'] if len(x['old']) == 1 and len(x['candidates']) >= 2), None)
            self.assertIsNotNone(item)
            approved = json.loads(MODULE['tg_opening_apply_review'](json.dumps({'matchId': item['v94Id'], 'candidateUid': item['candidates'][0]['recordUid']}), str(report)))
            self.assertFalse(approved['review'])
            self.assertTrue(any(m['status'] == 'في الجديد فقط' for m in approved['matches']))
            wb = openpyxl.load_workbook(report)
            try: self.assertEqual(wb.sheetnames, list(MODULE['REPORT_SHEETS']))
            finally: wb.close()

    def test_legacy_currency_aliases_and_flat_code_header_are_supported(self):
        policy = MODULE['load_policy']()
        aliases = [('ري', 'YER'), ('رس', 'SAR'), ('رع', 'OMR'), ('درهم', 'AED'), ('$', 'USD'), ('$-old', 'USD-OLD')]
        for raw, canonical in aliases:
            self.assertEqual(MODULE['norm_currency'](raw, policy), (canonical, True))
        self.assertIn('الرقم', MODULE['HEADER_SYNONYMS']['main_code'])

    def test_legacy_flat_rows_match_new_analytic_rows_by_exact_name_and_currency(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            left = root / 'legacy.xlsx'
            right = root / 'new.xlsx'
            headers_left = ['الرقم', 'الاسم / الحساب', 'العملة', 'مدين', 'دائن']
            headers_right = ['رقم الحساب الرئيسي', 'اسم الحساب الرئيسي', 'الرقم التحليلي', 'الاسم التحليلي', 'العملة', 'مدين', 'دائن']
            self.make_book(left, 'كشف قديم', [
                headers_left,
                ['12011011', 'صندوق فرع الاختبار', 'ري', 1250, 0],
                ['12012007', 'شركة البسيري للصرافة', '$', 12.8, 0],
                ['12012008', 'بنك تجريبي سعودي', 'رس', 0, 250],
                ['12012009', 'بنك تجريبي عماني', 'رع', 0, 75],
                ['12012010', 'صندوق تجريبي درهم', 'درهم', 20, 0],
            ])
            self.make_book(right, 'كشف جديد', [
                headers_right,
                ['1201', 'حسابات اختبارية', '901', 'صندوق فرع الاختبار', 'YER', 1250, 0],
                ['1201', 'حسابات اختبارية', '902', 'شركة البسيري للصرافة', 'USD', 12.8, 0],
                ['2101', 'حسابات اختبارية', '903', 'بنك تجريبي سعودي', 'SAR', 0, 250],
                ['2101', 'حسابات اختبارية', '904', 'بنك تجريبي عماني', 'OMR', 0, 75],
                ['1201', 'حسابات اختبارية', '905', 'صندوق تجريبي درهم', 'AED', 20, 0],
            ])
            result = json.loads(MODULE['tg_opening_run_files'](json.dumps({
                'left': [{'path': str(left), 'name': 'legacy.xlsx'}],
                'right': [{'path': str(right), 'name': 'new.xlsx'}],
            }, ensure_ascii=False), str(root / 'report.xlsx')))
            self.assertTrue(result['coverage']['ok'])
            self.assertEqual(len(result['old']), 5)
            self.assertEqual(len(result['fresh']), 5)
            self.assertEqual(len(result['review']), 0)
            self.assertEqual(len(result['matches']), 5)
            self.assertTrue(all(m['status'] == 'مطابق تماماً' for m in result['matches']))

    def test_duplicate_analytic_names_remain_in_manual_review(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            left = root / 'legacy.xlsx'
            right = root / 'new.xlsx'
            self.make_book(left, 'كشف قديم', [
                ['الرقم', 'الاسم / الحساب', 'العملة', 'مدين', 'دائن'],
                ['501', 'عميل مكرر الاسم', 'رس', 100, 0],
            ])
            self.make_book(right, 'كشف جديد', [
                ['رقم الحساب الرئيسي', 'اسم الحساب الرئيسي', 'الرقم التحليلي', 'الاسم التحليلي', 'العملة', 'مدين', 'دائن'],
                ['1201', 'العملاء', '801', 'عميل مكرر الاسم', 'SAR', 100, 0],
                ['1201', 'العملاء', '802', 'عميل مكرر الاسم', 'SAR', 100, 0],
            ])
            result = json.loads(MODULE['tg_opening_run_files'](json.dumps({
                'left': [{'path': str(left), 'name': 'legacy.xlsx'}],
                'right': [{'path': str(right), 'name': 'new.xlsx'}],
            }, ensure_ascii=False), str(root / 'report.xlsx')))
            self.assertTrue(result['coverage']['ok'])
            self.assertTrue(any(
                item.get('resolved') is False and len(item.get('candidates', [])) == 2
                for item in result['review']
            ), 'ambiguous duplicate names must remain unresolved for human review')
            self.assertTrue(any(
                item['status'] == 'مرشح محتمل يحتاج مراجعة'
                and 'تعدد مرشحين' in item.get('note', '')
                for item in result['matches']
            ), 'the comparison row must be marked as a potential match, not confirmed')
            self.assertFalse(any(item['status'] == 'مطابق تماماً' for item in result['matches']))

if __name__ == '__main__': unittest.main()
