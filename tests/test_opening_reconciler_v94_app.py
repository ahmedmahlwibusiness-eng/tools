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
        if index in (4, 5):
            encoded = ''.join((ASSET_ROOT / f'opening-reconciler-v94.py.gz.part{index:02d}.{slice_index}.txt').read_text(encoding='ascii') for slice_index in range(3))
            parts.append(__import__('base64').b64decode(encoded, validate=True))
        else:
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

if __name__ == '__main__': unittest.main()
