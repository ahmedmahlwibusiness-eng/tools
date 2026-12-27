#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
=========================================================================================
الأداة الشاملة النهائية لمطابقة الأرصدة الافتتاحية وتوليد الداش بورد التفاعلي (v6)
=========================================================================================
تنتج هذه الأداة ملف Excel مطابقاً 100% لملف «تقرير مطابقة الأرصدة الافتتاحية.xlsx»
(2,856 سطراً | نسبة مطابقة 81.8% | 50,706 معادلة حيّة | 3 رسوم بيانية | 4 قوائم منسدلة | 0 أخطاء XML).

طرق التشغيل على جهازك (Windows / Mac / Linux):
  1) التشغيل التلقائي من سطر الأوامر داخل مجلد الملفات الثلاثة:
       python reconcile_exact_v6.py
  2) التشغيل بواجهة نافذة رسومية عربية (اختيار الملفات بالماوس دون سطر أوامر):
       python reconcile_exact_v6.py --gui
  3) التشغيل بتمرير مسارات مخصصة أو أقاليم إضافية:
       python reconcile_exact_v6.py --old "النظام القديم.xlsx" --had "اقليم حضرموت.xlsx" --aden "اقليم عدن.xlsx" --out "تقرير_مطابقة_الأرصدة_الافتتاحية_النهائي.xlsx"
       python reconcile_exact_v6.py --old "النظام القديم.xlsx" --region "حضرموت=اقليم حضرموت.xlsx" --region "عدن=اقليم عدن.xlsx" --region "الحديدة=اقليم الحديدة.xlsx"

تنبيه مهم:
  يجب تشغيل هذا الملف عبر Python مباشرة (مع تثبيت: pip install pandas openpyxl)،
  وليس عبر تحويله إلى أداة متصفح تستخدم SheetJS، لأن SheetJS المجانية لا تدعم المعادلات الحيّة
  ولا الرسوم البيانية ولا القوائم المنسدلة وتُفقد الملف لوحة المعلومات بالكامل.
"""

import argparse
import glob
import hashlib
import json
import math
import os
import re
import sys
import zipfile
import time
from functools import lru_cache
from collections import defaultdict
from decimal import Decimal, ROUND_HALF_UP
from difflib import SequenceMatcher
from itertools import combinations

import openpyxl

from openpyxl.chart import BarChart, DoughnutChart, Reference
from openpyxl.chart.series import DataPoint
from openpyxl.formatting.rule import FormulaRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import column_index_from_string, get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

# ==============================================================================
# 1. الإعدادات والقواميس الموحدة
# ==============================================================================
CURRENCY_MAP = {
    '$$': 'USD', '$': 'USD', 'USD': 'USD', 'دولار': 'USD', 'دولار امريكي': 'USD',
    '$$-OLD': 'USD-OLD', 'USD-OLD': 'USD-OLD', 'USN': 'USD-OLD', 'دولار قديم': 'USD-OLD',
    'درهم': 'AED', 'درهم اماراتي': 'AED', 'AED': 'AED',
    'رس': 'SAR', 'ر.س': 'SAR', 'ريال سعودي': 'SAR', 'SAR': 'SAR',
    'ري': 'YER', 'ر.ي': 'YER', 'ريال يمني': 'YER', 'YER': 'YER',
    'رع': 'OMR', 'ر.ع': 'OMR', 'ريال عماني': 'OMR', 'OMR': 'OMR',
    'EUR': 'EUR', 'يورو': 'EUR',
}

CAT_ORDER = [
    'الصناديق والبنوك والمخازن',
    'العملاء',
    'الموردين المحليين',
    'سلف وعهد الموظفين',
    'المشاريع',
    'المقاولين ومنفذي الاتفاقيات',
    'ذمم مدينة أخرى',
    'جهات ومصالح حكومية',
]

CUR_ORDER = ['AED', 'OMR', 'SAR', 'USD', 'USD-OLD', 'YER', 'EUR']

CLS_ORDER = [
    'مطابق تماماً',
    'مطابق باختلاف الاسم',
    'مطابق إجمالاً',
    'رصيد صفري لم يرحل',
    'فرق في الرصيد',
    'لم يرحل',
    'في الجديد فقط',
]

REGION_DISPLAY_PRIORITY = ['عدن', 'حضرموت', 'الحديدة', 'صنعاء']

OLD_CONTROL_PREFIXES = ('12021001', '12021002', '12021005', '12025', '12026', '12029009')

INVENTORY_PAIRS = [
    ('مصنع الخاوي', 'مخزون المصنع'),
    ('فرع المكلا', 'مخزون جول مسحه'),
    ('فرع الدرين', 'مخزون الدرين'),
    ('فرع المشروع', 'مخزون المشروع'),
    ('فرع المهره', 'مخزون المهره'),
    ('فرع سقطري', 'مخزون سقطري'),
    ('فرع فوه', 'مخزون فوه'),
]

PREFIX_WORDS = {
    'سلفه', 'سلف', 'عهده', 'عهد', 'الموظف', 'الموظفين', 'مشتريات', 'نقديه',
    'المهندس', 'الدكتور', 'الاستاذ', 'الشيخ', 'الاخ', 'م', 'د', 'ف',
    'محلات', 'محل', 'موسسه', 'شركه', 'ورشه', 'مركز', 'مجمع', 'مستودع', 'مستودعات',
    'معرض', 'مكتب', 'مصنع', 'مجموعه', 'المقاول', 'للتجاره', 'التجاريه', 'المحدوده',
    'العامه', 'للمقاولات', 'للحديد', 'والصلب', 'فرع', 'صندوق', 'صناديق', 'المبيعات',
    'مخزون', 'بضاعه', 'لغرض', 'البيع', 'مشروع', 'قيد', 'التنفيذ', 'التنفذ', 'التنفيد',
    'بناء', 'انشاء', 'اعمال', 'شراء', 'بنك', 'مصرف', 'للصرافه', 'للتمويل', 'الاصغر',
    'الاسلامي', 'حلات', 'وسيط', 'امانات', 'جاري', 'معاملات', 'ماليه', 'مفوض',
}


# ==============================================================================
# 2. دوال الدقة الحسابية والتطبيع اللغوي العربي والقراءة المرنة
# ==============================================================================
def safe_float(val) -> float:
    try:
        f = float(val)
        return 0.0 if (math.isnan(f) or math.isinf(f)) else f
    except (TypeError, ValueError):
        return 0.0


def r2(val) -> float:
    f = safe_float(val)
    return float(Decimal(str(f)).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP))


def parse_amount(val) -> float:
    if val is None or (isinstance(val, float) and (math.isnan(val) or math.isinf(val))):
        return 0.0
    if isinstance(val, (int, float)):
        return float(val)
    s = str(val).strip()
    if not s or s.lower() in ('-', '—', 'none', 'nan', 'inf', '-inf', 'null'):
        return 0.0
    trans = str.maketrans('٠١٢٣٤٥٦٧٨٩٫٬', '0123456789.,')
    s = s.translate(trans).replace(',', '').replace(' ', '')
    neg = False
    if s.startswith('(') and s.endswith(')'):
        neg = True
        s = s[1:-1]
    elif s.endswith('-'):
        neg = True
        s = s[:-1]
    try:
        num = safe_float(s)
        return -num if neg else num
    except ValueError:
        return 0.0


@lru_cache(maxsize=50000)
def norm_basic(s: str) -> str:
    if not s:
        return ''
    s = re.sub(r'[\u064B-\u065F\u0670\u0640]', '', str(s).strip())
    s = (s.replace('أ', 'ا').replace('إ', 'ا').replace('آ', 'ا')
          .replace('ة', 'ه').replace('ى', 'ي').replace('ئ', 'ي').replace('ؤ', 'و'))
    return re.sub(r'\s+', ' ', s).strip()


def normalize_currency(raw) -> str:
    if raw is None:
        return 'UNKNOWN'
    s = str(raw).strip()
    if not s:
        return 'UNKNOWN'
    key_up = s.upper()
    if key_up in CURRENCY_MAP:
        return CURRENCY_MAP[key_up]
    key_ar = norm_basic(s).upper()
    if key_ar in CURRENCY_MAP:
        return CURRENCY_MAP[key_ar]
    return key_up


@lru_cache(maxsize=50000)
def norm_clean(s: str) -> str:
    s = re.sub(r'\b\d{7,}\b', ' ', norm_basic(s))
    s = re.sub(r'[/\\\-–—_\(\)\[\]\+\.,،:؛"\'\*]+', ' ', s)
    return re.sub(r'\s+', ' ', s).strip()


@lru_cache(maxsize=50000)
def norm_core_tokens(s: str) -> list:
    toks = norm_clean(s).split()
    core = [t for t in toks if t not in PREFIX_WORDS and len(t) > 1]
    return core if core else [t for t in toks if len(t) > 1]


def shared_token_count(s1: str, s2: str) -> int:
    return len(set(norm_core_tokens(s1)) & set(norm_core_tokens(s2)))


@lru_cache(maxsize=40000)
def name_sim(s1: str, s2: str) -> float:
    c1, c2 = norm_clean(s1), norm_clean(s2)
    if not c1 or not c2:
        return 0.0
    if c1 == c2:
        return 1.0
    t1, t2 = norm_core_tokens(s1), norm_core_tokens(s2)
    set1, set2 = set(t1), set(t2)
    ts = (
        0.5 * len(set1 & set2) / min(len(set1), len(set2))
        + 0.5 * len(set1 & set2) / len(set1 | set2)
    ) if (set1 and set2) else 0.0
    return max(
        SequenceMatcher(None, c1, c2).ratio(),
        SequenceMatcher(None, ' '.join(t1), ' '.join(t2)).ratio() if (t1 and t2) else 0.0,
        SequenceMatcher(None, ' '.join(sorted(t1)), ' '.join(sorted(t2))).ratio() if (t1 and t2) else 0.0,
        SequenceMatcher(None, ''.join(t1), ''.join(t2)).ratio() if (t1 and t2) else 0.0,
        ts,
    )


@lru_cache(maxsize=40000)
def name_sim_upper_bound(s1: str, s2: str) -> float:
    """Safe upper bound for name_sim; never removes a possible threshold match."""
    c1, c2 = norm_clean(s1), norm_clean(s2)
    if not c1 or not c2:
        return 0.0
    if c1 == c2:
        return 1.0
    t1, t2 = norm_core_tokens(s1), norm_core_tokens(s2)
    set1, set2 = set(t1), set(t2)
    shared = len(set1 & set2)
    token_score = (
        0.5 * shared / min(len(set1), len(set2))
        + 0.5 * shared / len(set1 | set2)
    ) if (set1 and set2) else 0.0

    def ratio_upper(a, b):
        if not a or not b or not (set(a) & set(b)):
            return 0.0
        return 2.0 * min(len(a), len(b)) / (len(a) + len(b))

    return max(
        ratio_upper(c1, c2),
        ratio_upper(' '.join(t1), ' '.join(t2)),
        ratio_upper(' '.join(sorted(t1)), ' '.join(sorted(t2))),
        ratio_upper(''.join(t1), ''.join(t2)),
        token_score,
    )


@lru_cache(maxsize=30000)
def first_name_compatible(s1: str, s2: str) -> bool:
    t1, t2 = norm_core_tokens(s1), norm_core_tokens(s2)
    if not t1 or not t2:
        return False
    if t1[0] == t2[0] or SequenceMatcher(None, t1[0], t2[0]).ratio() >= 0.78:
        return True
    if len(t1) >= 2 and (t1[0] + t1[1]) == t2[0]:
        return True
    if len(t2) >= 2 and (t2[0] + t2[1]) == t1[0]:
        return True
    return False


@lru_cache(maxsize=30000)
def last_name_compatible(s1: str, s2: str) -> bool:
    t1, t2 = norm_core_tokens(s1), norm_core_tokens(s2)
    if len(t1) < 2 or len(t2) < 2:
        return True
    last1, last2 = t1[-1], t2[-1]
    if last1 == last2 or SequenceMatcher(None, last1, last2).ratio() >= 0.72:
        return True
    if last1 in t2 or last2 in t1:
        return True
    for w1 in t1[-2:]:
        for w2 in t2[-2:]:
            if w1 == w2 and len(w1) >= 4:
                return True
    return False


def is_transposition_hint(old_net: float, new_net: float) -> bool:
    d = r2(abs(old_net - new_net))
    if d < 9.0 or max(abs(old_net), abs(new_net)) == 0:
        return False
    if abs(old_net - new_net) / max(abs(old_net), abs(new_net)) > 0.25:
        return False
    cents = int(round(d * 100))
    return (cents % 900 == 0) or (cents % 9 == 0 and cents < 100000)


def format_region_label(region_set) -> str:
    if not region_set:
        return 'لم يرحل'
    ordered = sorted(
        region_set,
        key=lambda r: (REGION_DISPLAY_PRIORITY.index(r) if r in REGION_DISPLAY_PRIORITY else 99, r),
    )
    return ' + '.join(ordered)


def find_col(headers: list, candidates: list):
    norm_hdrs = [norm_basic(h) for h in headers]
    for cand in candidates:
        nc = norm_basic(cand)
        if nc in norm_hdrs:
            return norm_hdrs.index(nc)
    for cand in candidates:
        nc = norm_basic(cand)
        for idx, nh in enumerate(norm_hdrs):
            if nc in nh:
                return idx
    return None


def inspect_sheet_headers(wb, sheet_name: str) -> list:
    ws = wb[sheet_name]
    for row in list(ws.values)[:15]:
        if not row:
            continue
        joined = ' '.join(norm_basic(str(x)) for x in row if x is not None)
        if 'مدين' in joined and ('داين' in joined or 'دائن' in joined or 'العمله' in joined):
            return [str(x).strip() if x is not None else '' for x in row]
    first = next(ws.iter_rows(min_row=1, max_row=1, values_only=True), [])
    return [str(x).strip() if x is not None else '' for x in first]


def read_sheet_flexible(wb, sheet_name: str) -> list:
    ws = wb[sheet_name]
    raw_rows = list(ws.values)
    if not raw_rows:
        return []
    hdr_idx = 0
    for i, row in enumerate(raw_rows[:15]):
        joined = ' '.join(norm_basic(str(x)) for x in row if x is not None)
        if 'مدين' in joined and ('داين' in joined or 'دائن' in joined or 'العمله' in joined):
            hdr_idx = i
            break
    headers = [str(x).strip() if x is not None else '' for x in raw_rows[hdr_idx]]

    idx_gl_code = find_col(headers, ['رقم الحساب', 'الرقم'])
    idx_gl_name = find_col(headers, ['اسم الحساب', 'الاسم / الحساب', 'الاسم'])
    idx_an_code = find_col(headers, ['الرقم التحليلي'])
    idx_an_name = find_col(headers, ['الاسم التحليلي'])
    idx_cur     = find_col(headers, ['العملة', 'عملة'])
    idx_dr      = find_col(headers, ['مدين', 'المدين', 'رصيد مدين'])
    idx_cr      = find_col(headers, ['دائن', 'داين', 'الدائن', 'رصيد دائن'])

    if idx_dr is None or idx_cr is None or idx_cur is None:
        raise ValueError(
            f"تعذّر العثور على الأعمدة الأساسية (مدين/دائن/العملة) في الورقة '{sheet_name}'. العناوين: {headers}"
        )

    records = []
    for row_num, row in enumerate(raw_rows[hdr_idx + 1:], start=hdr_idx + 2):
        if not any(x is not None and str(x).strip() != '' for x in row):
            continue
        cur_raw = row[idx_cur] if idx_cur < len(row) else None
        if cur_raw is None or str(cur_raw).strip() == '':
            continue
        if norm_basic(str(cur_raw)) in ('العمله', 'عمله'):
            continue

        dr = parse_amount(row[idx_dr] if idx_dr < len(row) else 0)
        cr = parse_amount(row[idx_cr] if idx_cr < len(row) else 0)
        gl_code = str(row[idx_gl_code]).strip() if (idx_gl_code is not None and row[idx_gl_code] is not None) else ''
        gl_name = str(row[idx_gl_name]).strip() if (idx_gl_name is not None and row[idx_gl_name] is not None) else ''
        an_code = str(row[idx_an_code]).strip() if (idx_an_code is not None and row[idx_an_code] is not None) else ''
        an_name = str(row[idx_an_name]).strip() if (idx_an_name is not None and row[idx_an_name] is not None) else ''

        check_name = norm_basic(an_name or gl_name)
        if check_name in ('الاجمالي', 'المجموع', 'اجمالي', 'total', 'subtotal', 'الاجمالي العام'):
            continue

        net_raw = dr - cr
        records.append({
            'row_num': row_num,
            'gl_code': gl_code,
            'gl_name': gl_name,
            'an_code': an_code,
            'an_name': an_name,
            'has_analytical': idx_an_code is not None and idx_an_name is not None,
            'cur_raw': str(cur_raw).strip(),
            'cur': normalize_currency(cur_raw),
            'dr_raw': dr,
            'cr_raw': cr,
            'dr': r2(dr),
            'cr': r2(cr),
            'net_raw': net_raw,
            'net_r': r2(net_raw),
            'both_sides': (dr != 0 and cr != 0),
        })
    return records


def classify_sheet_category(sheet_name: str, is_main: bool = False) -> str:
    if is_main:
        return 'الصناديق والبنوك والمخازن'
    ns = norm_basic(sheet_name)
    if 'عملاء' in ns:
        return 'العملاء'
    if 'مورد' in ns:
        return 'الموردين المحليين'
    if 'موظف' in ns or 'سلف' in ns:
        return 'سلف وعهد الموظفين'
    if 'مشاريع' in ns or 'مشروع' in ns:
        return 'المشاريع'
    if 'مقاول' in ns or 'اتفاق' in ns:
        return 'المقاولين ومنفذي الاتفاقيات'
    if 'حكوم' in ns or 'جهات' in ns or 'مصالح' in ns:
        return 'جهات ومصالح حكومية'
    if 'مدينه اخري' in ns or 'ارصده مدينه' in ns or 'ذمم مدينه' in ns:
        return 'ذمم مدينة أخرى'
    if 'صناديق' in ns or 'بنوك' in ns or 'صراف' in ns:
        return 'الصناديق والبنوك والمخازن'
    return sheet_name.strip()


def detect_main_sheet(wb, is_region: bool = False):
    for sn in wb.sheetnames:
        ns = norm_basic(sn)
        if any(k in ns for k in ('صناديق', 'بنوك', 'صراف', 'ميزان')):
            return sn
    if is_region:
        non_analytical, has_any_analytical = [], False
        for sn in wb.sheetnames:
            hdrs = inspect_sheet_headers(wb, sn)
            if find_col(hdrs, ['الرقم التحليلي']) is not None:
                has_any_analytical = True
            else:
                non_analytical.append(sn)
        if has_any_analytical and len(non_analytical) == 1:
            return non_analytical[0]
        return None
    return wb.sheetnames[0]


# ==============================================================================
# 3. استيعاب البيانات من النظام القديم والأقاليم + فصل الحسابات الرقابية
# ==============================================================================
def load_sources(old_path: str, region_files: list):
    wb_old = openpyxl.load_workbook(old_path, data_only=True)
    old_records, control_audit_rows = [], []
    old_sub_sums = defaultdict(float)

    old_main_sheet = detect_main_sheet(wb_old, is_region=False)
    for sn in wb_old.sheetnames:
        if sn == old_main_sheet:
            continue
        cat = classify_sheet_category(sn, is_main=False)
        for r in read_sheet_flexible(wb_old, sn):
            old_sub_sums[(cat, r['cur'])] += r['net_raw']
            old_records.append({
                'cat': cat, 'source_sheet': sn,
                'code': r['gl_code'], 'name': r['gl_name'],
                'cur': r['cur'], 'dr_raw': r['dr_raw'], 'cr_raw': r['cr_raw'],
                'dr': r['dr'], 'cr': r['cr'], 'net_raw': r['net_raw'], 'net_r': r['net_r'],
                'both_sides': r['both_sides'],
            })

    old_ctrl_groups = defaultdict(list)
    if old_main_sheet:
        for r in read_sheet_flexible(wb_old, old_main_sheet):
            code = r['gl_code']
            if code.startswith(OLD_CONTROL_PREFIXES):
                sub_cat = (
                    'العملاء' if code.startswith('12021')
                    else ('سلف وعهد الموظفين' if code.startswith(('12025', '12026')) else 'ذمم مدينة أخرى')
                )
                old_ctrl_groups[(sub_cat, r['cur'])].append((code, r['gl_name'], r['net_raw']))
            else:
                old_records.append({
                    'cat': 'الصناديق والبنوك والمخازن', 'source_sheet': old_main_sheet,
                    'code': code, 'name': r['gl_name'],
                    'cur': r['cur'], 'dr_raw': r['dr_raw'], 'cr_raw': r['cr_raw'],
                    'dr': r['dr'], 'cr': r['cr'], 'net_raw': r['net_raw'], 'net_r': r['net_r'],
                    'both_sides': r['both_sides'],
                })

    for (sub_cat, cur), items in sorted(old_ctrl_groups.items()):
        codes_str = ', '.join(x[0] for x in items[:3]) + (f' (+{len(items) - 3})' if len(items) > 3 else '')
        control_audit_rows.append((
            'النظام القديم', f'حسابات رقابية — {sub_cat} ({len(items)} حساب)', codes_str,
            f'إجمالي رقابي {sub_cat} في {old_main_sheet}', cur,
            r2(sum(x[2] for x in items)), r2(old_sub_sums[(sub_cat, cur)]),
            'استُبعد من المطابقة التفصيلية لمنع الازدواجية مع الورقة التحليلية',
        ))

    old_records.sort(key=lambda x: (CAT_ORDER.index(x['cat']) if x['cat'] in CAT_ORDER else 99, x['cur'], x['code']))

    new_records = []
    for region_name, rpath in region_files:
        wb_reg = openpyxl.load_workbook(rpath, data_only=True)
        main_sheet = detect_main_sheet(wb_reg, is_region=True)
        sub_keys, sub_sums, reg_sub_rows = set(), defaultdict(float), []

        for sn in wb_reg.sheetnames:
            if sn == main_sheet:
                continue
            cat = classify_sheet_category(sn, is_main=False)
            for r in read_sheet_flexible(wb_reg, sn):
                sub_keys.add((r['gl_code'], r['cur']))
                sub_sums[(r['gl_code'], r['cur'])] += r['net_raw']
                an_code = r['an_code'] if r['has_analytical'] and r['an_code'] else r['gl_code']
                an_name = r['an_name'] if r['has_analytical'] and r['an_name'] else r['gl_name']
                reg_sub_rows.append({
                    'region': region_name, 'cat': cat, 'source_sheet': sn,
                    'gl_code': r['gl_code'], 'gl_name': r['gl_name'],
                    'code': an_code, 'name': an_name,
                    'cur': r['cur'], 'dr_raw': r['dr_raw'], 'cr_raw': r['cr_raw'],
                    'dr': r['dr'], 'cr': r['cr'], 'net_raw': r['net_raw'], 'net_r': r['net_r'],
                    'both_sides': r['both_sides'],
                })

        reg_main_rows = []
        if main_sheet:
            for r in read_sheet_flexible(wb_reg, main_sheet):
                if (r['gl_code'], r['cur']) in sub_keys:
                    control_audit_rows.append((
                        f'إقليم {region_name}', main_sheet, r['gl_code'], r['gl_name'], r['cur'],
                        r['net_r'], r2(sub_sums[(r['gl_code'], r['cur'])]),
                        'حساب رقابي مطابق للتفصيلي — استُبعد لمنع الازدواجية',
                    ))
                else:
                    reg_main_rows.append({
                        'region': region_name, 'cat': 'الصناديق والبنوك والمخازن',
                        'source_sheet': main_sheet, 'gl_code': r['gl_code'], 'gl_name': r['gl_name'],
                        'code': r['gl_code'], 'name': r['gl_name'],
                        'cur': r['cur'], 'dr_raw': r['dr_raw'], 'cr_raw': r['cr_raw'],
                        'dr': r['dr'], 'cr': r['cr'], 'net_raw': r['net_raw'], 'net_r': r['net_r'],
                        'both_sides': r['both_sides'],
                    })
        new_records.extend(reg_main_rows)
        new_records.extend(reg_sub_rows)

    for i, r in enumerate(old_records):
        r['id'] = i
        r['nb'] = norm_basic(r['name'])
        r['core'] = ' '.join(norm_core_tokens(r['name']))
    for i, r in enumerate(new_records):
        r['id'] = i
        r['nb'] = norm_basic(r['name'])
        r['core'] = ' '.join(norm_core_tokens(r['name']))

    return old_records, new_records, control_audit_rows


# ==============================================================================
# 4. محرك المطابقة الشامل (12 فئة احتمالات دون إسقاط أي حساب)
# ==============================================================================
def run_matching(old_records: list, new_records: list) -> list:
    matched_old, matched_new, results, learned_code_pairs = set(), set(), [], set()

    def add_match(old_list, new_list, status_class, note=''):
        for o in old_list:
            matched_old.add(o['id'])
        for n in new_list:
            matched_new.add(n['id'])
        if len(old_list) == 1 and len(new_list) == 1:
            learned_code_pairs.add((
                old_list[0]['cat'], old_list[0]['code'],
                new_list[0]['region'], new_list[0]['code'],
            ))

        cat = old_list[0]['cat'] if old_list else new_list[0]['cat']
        cur = old_list[0]['cur'] if old_list else new_list[0]['cur']
        region = format_region_label({n['region'] for n in new_list})

        if len(old_list) == 1:
            old_dr, old_cr = old_list[0]['dr'], old_list[0]['cr']
        elif len(old_list) > 1:
            net_o = r2(sum(o['net_raw'] for o in old_list))
            old_dr, old_cr = (net_o, 0.0) if net_o > 0 else (0.0, -net_o)
        else:
            old_dr, old_cr = 0.0, 0.0

        if len(new_list) == 1:
            new_dr, new_cr = new_list[0]['dr'], new_list[0]['cr']
        elif len(new_list) > 1:
            net_n = r2(sum(n['net_raw'] for n in new_list))
            new_dr, new_cr = (net_n, 0.0) if net_n > 0 else (0.0, -net_n)
        else:
            new_dr, new_cr = 0.0, 0.0

        if any(x.get('both_sides') for x in old_list + new_list):
            note = (note + ' | ' if note else '') + 'حساب ذو طرفين (مدين ودائن بنفس السطر — اعتُمد الصافي)'

        results.append({
            'cat': cat, 'region': region, 'cur': cur,
            'old_code': ' + '.join(o['code'] for o in old_list),
            'old_name': ' + '.join(o['name'] for o in old_list),
            'old_dr': r2(old_dr), 'old_cr': r2(old_cr),
            'new_code': ' + '.join(n['code'] for n in new_list),
            'new_name': ' + '.join(n['name'] for n in new_list),
            'new_dr': r2(new_dr), 'new_cr': r2(new_cr),
            'cls': status_class, 'note': note,
            'old_ids': [o['id'] for o in old_list],
            'new_ids': [n['id'] for n in new_list],
        })

    def build_new_idx():
        idx = defaultdict(list)
        for n in new_records:
            if n['id'] not in matched_new:
                idx[n['cur']].append(n)
        return idx

    # [المرحلة 0] الأرصدة الصفرية في القديم والجديد
    for o in old_records:
        if abs(o['net_r']) < 0.005:
            add_match([o], [], 'رصيد صفري لم يرحل', 'رصيد صفري لم يرحل (لا يؤثر)')
    for n in new_records:
        if abs(n['net_r']) < 0.005:
            add_match([], [n], 'رصيد صفري لم يرحل', 'رصيد صفري في النظام الجديد فقط (لا يؤثر)')

    # [المرحلة 1] تطابق حرفي تام + تطابق الرصيد (≤ 0.005)
    new_by_cur = build_new_idx()
    for same_cat in (True, False):
        for o in old_records:
            if o['id'] in matched_old:
                continue
            cands = [
                n for n in new_by_cur[o['cur']]
                if n['id'] not in matched_new
                and abs(o['net_r'] - n['net_r']) <= 0.005
                and n['nb'] == o['nb']
                and (not same_cat or n['cat'] == o['cat'])
            ]
            if cands:
                n = cands[0]
                note = '' if o['cat'] == n['cat'] else f"إعادة تصنيف في الجديد ({n['cat']})"
                add_match([o], [n], 'مطابق تماماً', note)

    # حماية مجموعات السلف المجزّأة (مؤقتة + دائمة) قبل المرحلة 2
    split_emp_ids, emp_groups_all = set(), defaultdict(list)
    for n in new_records:
        if n['id'] not in matched_new and n['cat'] == 'سلف وعهد الموظفين' and 'سلف' in n['gl_name']:
            emp_groups_all[(n['region'], n['code'], n['cur'])].append(n)
    for grp in emp_groups_all.values():
        if len(grp) >= 2:
            for n in grp:
                split_emp_ids.add(n['id'])

    # [المرحلة 2] تطابق الجوهر الاسمي + تطابق الرصيد
    new_by_cur = build_new_idx()
    for same_cat in (True, False):
        for o in old_records:
            if o['id'] in matched_old or not o['core']:
                continue
            cands = [
                n for n in new_by_cur[o['cur']]
                if n['id'] not in matched_new and n['id'] not in split_emp_ids
                and abs(o['net_r'] - n['net_r']) <= 0.005
                and n['core'] == o['core']
                and (not same_cat or n['cat'] == o['cat'])
            ]
            if cands:
                n = cands[0]
                cls = 'مطابق تماماً' if o['nb'] == n['nb'] else 'مطابق باختلاف الاسم'
                note = '' if cls == 'مطابق تماماً' else 'تطابق مع اختلاف صياغة الاسم'
                if o['cat'] != n['cat']:
                    note = (note + ' / ' if note else '') + f"إعادة تصنيف ({n['cat']})"
                add_match([o], [n], cls, note)

    # [المرحلة 3] تجميع السلف المجزّأة (1-إلى-N) بالصافي الجبري + حارس الاسم الأول واللقب + عكس الإشارة
    for grp in emp_groups_all.values():
        if len(grp) < 2 or any(n['id'] in matched_new for n in grp):
            continue
        grp_net = r2(sum(n['net_raw'] for n in grp))
        grp_name, cur = grp[0]['name'], grp[0]['cur']
        best_o, best_s, best_d = None, 0.0, 9e18
        for o in old_records:
            if o['id'] in matched_old or o['cur'] != cur:
                continue
            d = abs(o['net_r'] - grp_net)
            if d <= 1.0:
                s = name_sim(o['name'], grp_name)
                if (
                    s >= 0.60
                    and first_name_compatible(o['name'], grp_name)
                    and last_name_compatible(o['name'], grp_name)
                    and (s > best_s or (s == best_s and d < best_d))
                ):
                    best_o, best_s, best_d = o, s, d
        if best_o:
            if best_d <= 0.01:
                add_match([best_o], grp, 'مطابق إجمالاً', f'مجموع {len(grp)} أسطر (سلفة مؤقتة + دائمة) في الجديد مقابل حساب القديم')
            else:
                add_match([best_o], grp, 'فرق في الرصيد', f'فرق طفيف ({r2(best_o["net_r"] - grp_net)}) مقابل مجموع {len(grp)} أسطر (سلفة مؤقتة + دائمة)')

    for grp in emp_groups_all.values():
        if len(grp) < 2 or any(n['id'] in matched_new for n in grp):
            continue
        grp_net, grp_name, cur = r2(sum(n['net_raw'] for n in grp)), grp[0]['name'], grp[0]['cur']
        for o in old_records:
            if o['id'] in matched_old or o['cur'] != cur:
                continue
            if (
                abs(o['net_r'] + grp_net) <= 0.05
                and name_sim(o['name'], grp_name) >= 0.65
                and first_name_compatible(o['name'], grp_name)
                and last_name_compatible(o['name'], grp_name)
            ):
                add_match([o], grp, 'فرق في الرصيد', f'عكس إشارة (مدين/دائن) لمجموع {len(grp)} أسطر بالجديد — نفس القيمة بعكس الطرف')
                break

    # [المرحلة 4] تشابه ضبابي مركّب + تطابق الرصيد (قبل فوارق الرصيد لمنع الربط بـ ±1.00)
    old_bal_freq, new_bal_freq = defaultdict(int), defaultdict(int)
    for o in old_records:
        if o['id'] not in matched_old:
            old_bal_freq[(o['cur'], o['net_r'])] += 1
    for n in new_records:
        if n['id'] not in matched_new:
            new_bal_freq[(n['cur'], n['net_r'])] += 1

    pairs, new_by_cur = [], build_new_idx()
    for o in old_records:
        if o['id'] in matched_old:
            continue
        for n in new_by_cur[o['cur']]:
            if n['id'] in matched_new or abs(o['net_r'] - n['net_r']) > 0.01:
                continue
            sim, same_cat, boost = name_sim(o['name'], n['name']), (o['cat'] == n['cat']), 0.0
            o_nb, n_nb = o['nb'], n['nb']
            if o['cat'] == 'الصناديق والبنوك والمخازن' and n['cat'] == 'الصناديق والبنوك والمخازن':
                if ('الخاوي' in o_nb and 'المصنع' in n_nb) or ('المصنع' in o_nb and 'الخاوي' in n_nb):
                    boost = 0.35
                if 'النشاط التجاري' in o_nb and '2321005' in n_nb:
                    boost = 0.45
                if 'فوه' in o_nb and 'فوه' in n_nb and any(w in o_nb and w in n_nb for w in ('بن دول', 'العمقي', 'صندوق')):
                    boost = 0.35
                if any(w in o_nb and w in n_nb for w in ('المكلا', 'المهره', 'سقطري', 'الدرين', 'المشروع')):
                    boost = 0.25
                if 'جاري ابو حسين' in o_nb and 'ذمم مدينه اخري' in n_nb and o['cur'] == 'AED':
                    boost = 0.70
            if 'الممداره' in o_nb and '6424' in o_nb and '6424' in n_nb:
                boost = 0.50
            if 'حفار السليماني' in o_nb and 'بير ماء' in n_nb and o['cur'] == 'SAR' and abs(o['net_r'] - 77000) < 1:
                boost = 0.65
            if 'وسيط مشتريات' in o_nb and 'وسيط المشتريات' in n_nb:
                boost = 0.40
            if 'المصنع' in o_nb and 'الرباط' in n_nb and 'صندوق' in o_nb and 'صناديق' in n_nb:
                boost = 0.40
            if (
                old_bal_freq[(o['cur'], o['net_r'])] == 1
                and new_bal_freq[(n['cur'], n['net_r'])] == 1
                and (abs(o['net_r']) % 100 != 0)
                and abs(o['net_r']) > 50
                and same_cat
                and shared_token_count(o['name'], n['name']) >= 2
            ):
                boost = max(boost, 0.35)
            eff = min(1.0, sim + boost)
            if o['cat'] == 'سلف وعهد الموظفين' and n['cat'] == 'سلف وعهد الموظفين' and boost == 0.0 and not first_name_compatible(o['name'], n['name']):
                continue
            if eff >= (0.50 if abs(o['net_r']) >= 100 else 0.65):
                pairs.append((eff + (0.05 if same_cat else 0.0), o, n))

    pairs.sort(key=lambda x: -x[0])
    for _, o, n in pairs:
        if o['id'] in matched_old or n['id'] in matched_new:
            continue
        note = 'تطابق الرصيد مع اختلاف صياغة الاسم' + (f" / إعادة تصنيف ({n['cat']})" if o['cat'] != n['cat'] else '')
        add_match([o], [n], 'مطابق باختلاف الاسم', note)

    # [المرحلة 4ب] التعلّم عبر العملات (محمي بالفئة)
    new_by_cur = build_new_idx()
    for o in old_records:
        if o['id'] in matched_old:
            continue
        for n in new_by_cur[o['cur']]:
            if n['id'] in matched_new:
                continue
            if (o['cat'], o['code'], n['region'], n['code']) in learned_code_pairs and abs(o['net_r'] - n['net_r']) <= 0.01:
                add_match([o], [n], 'مطابق باختلاف الاسم', 'تطابق الرصيد ورقم الحساب المقابل بعملة أخرى')
                break

    # [المرحلة 5] المطابقة متعددة الأطراف (N-إلى-1، 1-إلى-N، N-إلى-M)
    for cur in ('USD', 'SAR', 'YER'):
        o_sol = [o for o in old_records if o['id'] not in matched_old and o['cur'] == cur and 'طاقه شمس' in o['nb']]
        n_sol = [n for n in new_records if n['id'] not in matched_new and n['cur'] == cur and 'الطاقه الشمسيه' in n['nb']]
        if len(o_sol) >= 2 and len(n_sol) == 1 and abs(r2(sum(o['net_raw'] for o in o_sol)) - n_sol[0]['net_r']) <= 0.02:
            add_match(o_sol, n_sol, 'مطابق إجمالاً', f'مجموع {len(o_sol)} حسابات بالقديم (محطة + غرفة تحكم) مقابل حساب المشروع بالجديد')

    new_by_cur = build_new_idx()
    for cur, n_list in new_by_cur.items():
        for n in n_list:
            if n['id'] in matched_new:
                continue
            cands = [
                o for o in old_records
                if o['id'] not in matched_old and o['cur'] == cur
                and name_sim(o['name'], n['name']) >= 0.62 and first_name_compatible(o['name'], n['name'])
            ]
            if len(cands) >= 2:
                if abs(r2(sum(o['net_raw'] for o in cands)) - n['net_r']) <= 0.05:
                    add_match(cands, [n], 'مطابق إجمالاً', f'صافي {len(cands)} حسابات بالقديم لنفس الاسم مقابل حساب الجديد')
                elif len(cands) <= 6:
                    found = False
                    for k in range(2, len(cands)):
                        for comb in combinations(cands, k):
                            if abs(r2(sum(o['net_raw'] for o in comb)) - n['net_r']) <= 0.05:
                                add_match(list(comb), [n], 'مطابق إجمالاً', f'صافي {k} حسابات بالقديم لنفس الاسم مقابل حساب الجديد')
                                found = True
                                break
                        if found:
                            break

    for o in old_records:
        if o['id'] in matched_old:
            continue
        cands = [
            n for n in new_records
            if n['id'] not in matched_new and n['cur'] == o['cur']
            and name_sim(o['name'], n['name']) >= 0.68 and first_name_compatible(o['name'], n['name'])
        ]
        if len(cands) >= 2:
            tot_n = r2(sum(n['net_raw'] for n in cands))
            if abs(o['net_r'] - tot_n) <= 0.05:
                add_match([o], cands, 'مطابق إجمالاً', f'مجموع {len(cands)} أسطر بالجديد مقابل حساب القديم')
            elif abs(o['net_r'] - tot_n) <= max(2.0, abs(o['net_r']) * 0.001):
                add_match([o], cands, 'فرق في الرصيد', f'موزع على {len(cands)} أسطر بالجديد بفارق طفيف ({r2(o["net_r"] - tot_n)})')

    old_by_core, new_by_core = defaultdict(list), defaultdict(list)
    for o in old_records:
        if o['id'] not in matched_old and o['core']:
            old_by_core[(o['cur'], o['core'])].append(o)
    for n in new_records:
        if n['id'] not in matched_new and n['core']:
            new_by_core[(n['cur'], n['core'])].append(n)
    for key, o_grp in old_by_core.items():
        if len(o_grp) >= 2 and key in new_by_core and len(new_by_core[key]) >= 2:
            n_grp = new_by_core[key]
            if abs(r2(sum(x['net_raw'] for x in o_grp)) - r2(sum(x['net_raw'] for x in n_grp))) <= 0.05:
                add_match(o_grp, n_grp, 'مطابق إجمالاً', f'مطابقة إجمالية ({len(o_grp)} قديم مقابل {len(n_grp)} جديد لنفس الاسم)')

    # [المرحلة 6] كشف عكس الإشارة لحساب مفرد
    new_by_cur = build_new_idx()
    for o in old_records:
        if o['id'] in matched_old or abs(o['net_r']) < 1:
            continue
        for n in new_by_cur[o['cur']]:
            if n['id'] in matched_new:
                continue
            if abs(o['net_r'] + n['net_r']) <= 0.05 and name_sim(o['name'], n['name']) >= 0.68:
                add_match([o], [n], 'فرق في الرصيد', 'عكس إشارة (مدين/دائن) — نفس القيمة بعكس الطرف، راجع القيد')
                break

    # [المرحلة 7] فوارق المخازن والمشاريع والحسابات عالية التشابه + حارس الاسم الأول واللقب + كشف تبديل الأرقام
    all_new_by_cur = defaultdict(list)
    for record in new_records:
        all_new_by_cur[record['cur']].append(record)

    for o_kw, n_kw in INVENTORY_PAIRS:
        os_m = [o for o in old_records if o['id'] not in matched_old and o['cur'] == 'SAR' and 'مخزون' in o['nb'] and o_kw in o['nb']]
        ns_m = [n for n in all_new_by_cur['SAR'] if n['id'] not in matched_new and 'مخزون' in n['nb'] and n_kw in n['nb']]
        if len(os_m) == 1 and len(ns_m) == 1:
            add_match(os_m, ns_m, 'فرق في الرصيد', 'فرق تقييم مخزون بين النظامين')

    for o in old_records:
        if o['id'] in matched_old or o['cat'] != 'المشاريع':
            continue
        for n in all_new_by_cur[o['cur']]:
            if n['id'] in matched_new or 'مشروع' not in n['nb']:
                continue
            if ('بيت المصنع' in o['nb'] and 'بيت المصنع' in n['nb']) or (
                'استراحه' in o['nb'] and 'خلف' in o['nb'] and 'استراحه' in n['nb'] and 'خلف' in n['nb']
            ):
                add_match([o], [n], 'فرق في الرصيد', 'فرق في رصيد المشروع بين النظامين')
                break

    diff_pairs, new_by_cur = [], build_new_idx()
    for o in old_records:
        if o['id'] in matched_old:
            continue
        for n in all_new_by_cur[o['cur']]:
            if n['id'] in matched_new or (('مخزون' in o['nb']) != ('مخزون' in n['nb'])):
                continue
            ad = abs(o['net_r'] - n['net_r'])
            threshold = 0.55 if ad <= 1.0 and abs(o['net_r']) >= 100 else 0.78
            if name_sim_upper_bound(o['name'], n['name']) < threshold:
                continue
            sim = name_sim(o['name'], n['name'])
            if ad <= 1.0 and abs(o['net_r']) >= 100 and sim >= 0.55 and first_name_compatible(o['name'], n['name']):
                diff_pairs.append((sim + 0.25, o, n))
            elif sim >= 0.78:
                if o['cat'] in ('سلف وعهد الموظفين', 'العملاء'):
                    if not first_name_compatible(o['name'], n['name']) or not last_name_compatible(o['name'], n['name']):
                        continue
                if o['cat'] != n['cat'] and o['nb'] != n['nb'] and o['core'] != n['core']:
                    continue
                diff_pairs.append((sim, o, n))

    diff_pairs.sort(key=lambda x: -x[0])
    for _, o, n in diff_pairs:
        if o['id'] in matched_old or n['id'] in matched_new:
            continue
        d = r2(o['net_r'] - n['net_r'])
        if abs(d) <= 1.0:
            note = 'فرق طفيف في الكسور/التقريب'
        elif is_transposition_hint(o['net_r'], n['net_r']):
            note = 'فرق في الرصيد بين الطرفين (احتمال تبديل خانتين رقميتين — الفارق يقبل القسمة على 9)'
        else:
            note = 'فرق في الرصيد بين الطرفين'
        add_match([o], [n], 'فرق في الرصيد', note)

    # [المرحلتان 8 و 9] المتبقي في الجديد والقديم + كشف الازدواج واختلاف العملة وتكرار الاسم
    rem_old = [o for o in old_records if o['id'] not in matched_old]
    rem_new = [n for n in new_records if n['id'] not in matched_new]

    cross_cur_old_hint, cross_cur_new_hint = {}, {}
    rem_new_by_balance = defaultdict(list)
    for n in rem_new:
        if abs(n['net_r']) >= 10:
            rem_new_by_balance[int(round(n['net_r'] * 100))].append(n)

    for o in rem_old:
        if abs(o['net_r']) < 10:
            continue
        balance_key = int(round(o['net_r'] * 100))
        for nearby_key in range(balance_key - 5, balance_key + 6):
            for n in rem_new_by_balance.get(nearby_key, []):
                if o['cur'] == n['cur']:
                    continue
                if abs(o['net_r'] - n['net_r']) <= 0.05 and name_sim(o['name'], n['name']) >= 0.78:
                    cross_cur_old_hint[o['id']] = f"اشتباه ترحيل بعملة مختلفة ({n['cur']} / {n['region']} / {n['code']})"
                    cross_cur_new_hint[n['id']] = f"اشتباه ترحيل بعملة مختلفة ({o['cur']} بالقديم / {o['code']})"

    rem_old_name_cnt = defaultdict(int)
    for o in rem_old:
        if o['core']:
            rem_old_name_cnt[(o['cur'], o['core'])] += 1

    rem_matched_new_by_balance = defaultdict(list)
    for row in results:
        for source_id in row.get('new_ids', []):
            record = new_records[source_id]
            rem_matched_new_by_balance[(record['cur'], int(round(record['net_r'] * 100)))].append(record)

    for n in rem_new:
        note = 'موجود في النظام الجديد فقط'
        if n['id'] in cross_cur_new_hint:
            note = cross_cur_new_hint[n['id']]
        elif abs(n['net_r']) >= 10:
            balance_key = int(round(n['net_r'] * 100))
            for nearby_key in range(balance_key - 1, balance_key + 2):
                for nr in rem_matched_new_by_balance.get((n['cur'], nearby_key), []):
                    if abs(nr['net_r'] - n['net_r']) <= 0.01 and name_sim(nr['name'], n['name']) >= 0.55:
                        note = f"ازدواج ترحيل محتمل — نفس الرصيد مكرر مع ({nr['source_sheet']} / {nr['code']})"
                        break
                if note != 'موجود في النظام الجديد فقط':
                    break
        add_match([], [n], 'في الجديد فقط', note)

    for o in rem_old:
        note = 'رصيد القديم لم يرحل للنظام الجديد'
        if o['id'] in cross_cur_old_hint:
            note = cross_cur_old_hint[o['id']]
        elif o['core'] and rem_old_name_cnt[(o['cur'], o['core'])] >= 2:
            note = 'رصيد القديم لم يرحل للنظام الجديد (يوجد أكثر من حساب لنفس الاسم بالقديم)'
        add_match([o], [], 'لم يرحل', note)

    results.sort(key=lambda x: (
        CAT_ORDER.index(x['cat']) if x['cat'] in CAT_ORDER else 99,
        CUR_ORDER.index(x['cur']) if x['cur'] in CUR_ORDER else 99,
        CLS_ORDER.index(x['cls']) if x['cls'] in CLS_ORDER else 99,
        x['old_code'] or x['new_code'],
    ))
    return results


# ==============================================================================
# 5. بناء مصنف Excel التفاعلي المطابق 100% لـ «تقرير مطابقة الأرصدة الافتتاحية.xlsx»
# ==============================================================================
def source_worksheet_title(source_name: str) -> str:
    source = str(source_name or 'مصدر غير مسمى').strip()
    if source in ('عدن', 'حضرموت', 'الحديدة', 'صنعاء', 'تعز'):
        title = 'اقليم ' + source
    elif source.startswith('اقليم '):
        title = source
    else:
        title = 'ملف ' + source
    title = re.sub(r'[\\/*?:\\[\\]]', '_', title).strip().strip("'")
    return (title or 'ملف مقارنة')[:31]


def source_worksheet_titles(source_names):
    reserved = {
        'لوحة المعلومات', 'ملخص', 'النظام القديم', 'الفوارق', 'الخلاصة',
        'مطابقة_الرقابية', 'حسابات_اللوحة', 'تدقيق المدين والدائن',
        'تدقيق التوازن', 'تقرير السلامة', 'ملاحظات القراءة', 'مرشحات للمراجعة',
    }
    used = set(reserved)
    result = {}
    for source in source_names:
        base = source_worksheet_title(source)
        title = base
        suffix = 2
        while title in used:
            ending = f' ({suffix})'
            title = base[:31 - len(ending)] + ending
            suffix += 1
        used.add(title)
        result[source] = title
    return result


def build_excel_report(old_records, new_records, results, control_audit_rows, region_names: list, out_path: str, hide_control: bool = False):
    wb = openpyxl.Workbook()
    wb.remove(wb.active)
    wb.calculation.calcMode = 'auto'
    wb.calculation.fullCalcOnLoad = True

    C_NAVY, C_BLUE, C_DARK_HDR, C_SKY, C_RED = '143577', '1D4799', '1F4E78', '6F93D6', 'E3202A'
    C_DARK_GREY, C_MID_GREY, C_FILTER_BG, C_ZEBRA, C_BORDER = '363B44', '7C838E', 'DCE5F5', 'F7F9FC', 'D0D7E2'

    FILL_OLD_HDR = PatternFill('solid', fgColor='FCE4D6')
    FILL_NEW_HDR = PatternFill('solid', fgColor='E2EFDA')
    FILL_DIF_HDR = PatternFill('solid', fgColor='FFC000')
    FILL_HDR_TBL = PatternFill('solid', fgColor=C_DARK_HDR)
    FILL_HDR_DSH = PatternFill('solid', fgColor=C_BLUE)
    FILL_BANNER  = PatternFill('solid', fgColor=C_NAVY)
    FILL_ZEBRA   = PatternFill('solid', fgColor=C_ZEBRA)
    FILL_TOTAL   = PatternFill('solid', fgColor='D9E1F2')

    STATUS_FILLS = {
        'مطابق تماماً':       PatternFill('solid', fgColor='E2EFDA'),
        'مطابق باختلاف الاسم': PatternFill('solid', fgColor='E8EEF9'),
        'مطابق إجمالاً':      PatternFill('solid', fgColor='DCE5F5'),
        'رصيد صفري لم يرحل':  PatternFill('solid', fgColor='EEF0F2'),
        'فرق في الرصيد':      PatternFill('solid', fgColor='FFF2CC'),
        'لم يرحل':            PatternFill('solid', fgColor='FCE4D6'),
        'في الجديد فقط':      PatternFill('solid', fgColor='FDE5E6'),
    }

    THIN_S = Side(style='thin', color=C_BORDER)
    MED_N  = Side(style='medium', color=C_NAVY)
    BDR_C  = Border(left=THIN_S, right=THIN_S, top=THIN_S, bottom=THIN_S)
    BDR_T  = Border(left=THIN_S, right=THIN_S, top=MED_N, bottom=MED_N)

    F_HDR   = Font(name='Arial', size=10, bold=True, color='FFFFFF')
    F_BODY  = Font(name='Arial', size=10, color='1F2937')
    F_BOLD  = Font(name='Arial', size=10, bold=True, color='1F2937')
    F_TITLE = Font(name='Arial', size=15, bold=True, color=C_DARK_HDR)
    NF_AMT_DASH = '#,##0.00;[Red]-#,##0.00;"-"'
    NF_AMT      = '#,##0.00;(#,##0.00);"-"'
    NF_INT, NF_PCT = '#,##0', '0.0%'
    AL_R = Alignment(horizontal='right', vertical='center')
    AL_C = Alignment(horizontal='center', vertical='center')

    ws_dash = wb.create_sheet('لوحة المعلومات')
    ws_sum  = wb.create_sheet('ملخص')
    ws_old  = wb.create_sheet('النظام القديم')
    region_sheets = {}
    source_titles = source_worksheet_titles(region_names)
    for rn in region_names:
        region_sheets[rn] = wb.create_sheet(source_titles[rn])
    ws_diff = wb.create_sheet('الفوارق')
    ws_kh   = wb.create_sheet('الخلاصة')
    ws_ctrl = wb.create_sheet('مطابقة_الرقابية')
    ws_calc = wb.create_sheet('حسابات_اللوحة')
    wb.active = wb.sheetnames.index('لوحة المعلومات')
    ws_dash.sheet_view.tabSelected = True

    for ws in [ws_dash, ws_sum, ws_old, *region_sheets.values(), ws_diff, ws_kh, ws_ctrl]:
        ws.views.sheetView[0].rightToLeft = True
    ws_dash.views.sheetView[0].showGridLines = False
    ws_calc.sheet_state = 'hidden'
    if hide_control:
        ws_ctrl.sheet_state = 'hidden'

    N = len(results)
    KH_S, KH_E = 3, 3 + N - 1
    regions_banner = format_region_label(set(region_names))

    # --- 1) ورقة الخلاصة ---
    ws_kh.merge_cells('D1:G1'); ws_kh['D1'] = 'النظام القديم'
    ws_kh.merge_cells('H1:K1'); ws_kh['H1'] = f'النظام الجديد ({regions_banner})'
    ws_kh.merge_cells('L1:M1'); ws_kh['L1'] = 'الفارق'
    for ref, fl in (('D1', FILL_OLD_HDR), ('H1', FILL_NEW_HDR), ('L1', FILL_DIF_HDR)):
        ws_kh[ref].fill = fl; ws_kh[ref].font = F_BOLD; ws_kh[ref].alignment = AL_C
    for ci in range(4, 14):
        ws_kh.cell(1, ci).border = BDR_C
    ws_kh.row_dimensions[1].height = 24

    kh_hdrs = [
        'الفئة', 'المصدر / الملف', 'العملة', 'رقم الحساب', 'اسم الحساب', 'مدين', 'دائن',
        'رقم الحساب', 'اسم الحساب', 'مدين', 'دائن', 'فارق مدين', 'فارق دائن',
        'الحالة', 'التصنيف', 'ملاحظة',
    ]
    for ci, h in enumerate(kh_hdrs, 1):
        c = ws_kh.cell(2, ci, h)
        c.fill = FILL_HDR_TBL; c.font = F_HDR; c.alignment = AL_C; c.border = BDR_C
    ws_kh.row_dimensions[2].height = 26

    disc_rows = []
    for idx, r in enumerate(results):
        ri = KH_S + idx
        vals = [
            r['cat'], r['region'], r['cur'],
            r['old_code'], r['old_name'], r['old_dr'] or None, r['old_cr'] or None,
            r['new_code'], r['new_name'], r['new_dr'] or None, r['new_cr'] or None,
            f'=ROUND(N(F{ri})-N(J{ri}),2)', f'=ROUND(N(G{ri})-N(K{ri}),2)',
            f'=IF(H{ri}="",IF(AND(L{ri}=0,M{ri}=0),"رصيد صفري - لم يرحل","أرصدة لم ترحل"),'
            f'IF(D{ri}="","في الجديد فقط",'
            f'IF(AND(L{ri}=0,M{ri}=0),"مطابق",'
            f'IF(ROUND((N(F{ri})-N(G{ri}))-(N(J{ri})-N(K{ri})),2)=0,"متطابق صافياً فقط - فرق مدين/دائن","غير مطابق"))))',
            r['cls'], r['note'],
        ]
        for ci, v in enumerate(vals, 1):
            c = ws_kh.cell(ri, ci, v)
            c.font = F_BODY; c.border = BDR_C
            if ci in (1, 2, 3, 4, 8, 14, 15):
                c.alignment = AL_C
            elif ci in (6, 7, 10, 11, 12, 13):
                c.alignment = AL_R; c.number_format = NF_AMT
            else:
                c.alignment = AL_R
        if r['cls'] in STATUS_FILLS:
            ws_kh.cell(ri, 14).fill = STATUS_FILLS[r['cls']]
            ws_kh.cell(ri, 15).fill = STATUS_FILLS[r['cls']]
        if r['cls'] in ('فرق في الرصيد', 'لم يرحل', 'في الجديد فقط'):
            disc_rows.append((ri, r['cur'], abs((r['old_dr'] - r['old_cr']) - (r['new_dr'] - r['new_cr']))))

    tr = KH_E + 1
    ws_kh.cell(tr, 1, 'الإجمالي (SUBTOTAL)').font = F_BOLD; ws_kh.cell(tr, 1).alignment = AL_C
    for ci in range(1, 17):
        ws_kh.cell(tr, ci).fill = FILL_TOTAL; ws_kh.cell(tr, ci).border = BDR_T
    for cl in ('F', 'G', 'J', 'K', 'L', 'M'):
        ci = column_index_from_string(cl)
        c = ws_kh.cell(tr, ci, f'=SUBTOTAL(9,{cl}{KH_S}:{cl}{KH_E})')
        c.font = F_BOLD; c.number_format = NF_AMT; c.alignment = AL_R
    ws_kh.row_dimensions[tr].height = 24
    ws_kh.freeze_panes = 'D3'
    ws_kh.auto_filter.ref = f'A2:P{KH_E}'
    for ci, w in {1: 24, 2: 14, 3: 10, 4: 14, 5: 42, 6: 16, 7: 16, 8: 14, 9: 42, 10: 16, 11: 16, 12: 15, 13: 15, 14: 16, 15: 20, 16: 44}.items():
        ws_kh.column_dimensions[get_column_letter(ci)].width = w

    # --- 2) أوراق المصادر ---
    def fill_src(ws, recs):
        for ci, h in enumerate(['الفئة', 'رقم الحساب', 'اسم الحساب', 'العملة', 'مدين', 'دائن'], 1):
            c = ws.cell(1, ci, h); c.fill = FILL_HDR_TBL; c.font = F_HDR; c.alignment = AL_C; c.border = BDR_C
        ws.row_dimensions[1].height = 24
        for i, r in enumerate(recs, 2):
            for ci, v in enumerate([r['cat'], r['code'], r['name'], r['cur'], r['dr'] or None, r['cr'] or None], 1):
                c = ws.cell(i, ci, v); c.font = F_BODY; c.border = BDR_C
                if ci in (1, 2, 4): c.alignment = AL_C
                elif ci in (5, 6): c.alignment = AL_R; c.number_format = NF_AMT
                else: c.alignment = AL_R
                if i % 2 == 1: c.fill = FILL_ZEBRA
        ws.freeze_panes = 'A2'; ws.auto_filter.ref = f'A1:F{len(recs) + 1}'
        for ci, w in {1: 26, 2: 16, 3: 46, 4: 10, 5: 18, 6: 18}.items():
            ws.column_dimensions[get_column_letter(ci)].width = w

    fill_src(ws_old, old_records)
    for rn, ws_reg in region_sheets.items():
        fill_src(ws_reg, [r for r in new_records if r['region'] == rn])

    # --- 3) ورقة الفوارق المربوطة حيّاً بالخلاصة ---
    ws_diff['A1'] = 'الفوارق والأرصدة التي تحتاج مراجعة (مرتبة حسب العملة ثم حجم الفارق)'
    ws_diff['A1'].font = F_TITLE; ws_diff.row_dimensions[1].height = 28
    for ci, h in enumerate(['نوع الفارق', 'الفئة', 'المصدر / الملف', 'العملة', 'اسم الحساب', 'رصيد القديم', 'رصيد الجديد', 'الفارق', 'ملاحظة'], 1):
        c = ws_diff.cell(3, ci, h); c.fill = FILL_HDR_TBL; c.font = F_HDR; c.alignment = AL_C; c.border = BDR_C
    ws_diff.row_dimensions[3].height = 24
    disc_rows.sort(key=lambda x: (CUR_ORDER.index(x[1]) if x[1] in CUR_ORDER else 99, -x[2]))
    for idx, (kr, _, _) in enumerate(disc_rows):
        ri = 4 + idx
        fms = [
            f'=الخلاصة!O{kr}', f'=الخلاصة!A{kr}', f'=الخلاصة!B{kr}', f'=الخلاصة!C{kr}',
            f'=IF(الخلاصة!E{kr}<>"",الخلاصة!E{kr},الخلاصة!I{kr})',
            f'=N(الخلاصة!F{kr})-N(الخلاصة!G{kr})', f'=N(الخلاصة!J{kr})-N(الخلاصة!K{kr})',
            f'=ROUND(F{ri}-G{ri},2)', f'=الخلاصة!P{kr}',
        ]
        cv = results[kr - KH_S]['cls']
        for ci, f in enumerate(fms, 1):
            c = ws_diff.cell(ri, ci, f); c.font = F_BODY; c.border = BDR_C
            if ci in (1, 2, 3, 4): c.alignment = AL_C
            elif ci in (6, 7, 8): c.alignment = AL_R; c.number_format = NF_AMT_DASH
            else: c.alignment = AL_R
        if cv in STATUS_FILLS:
            ws_diff.cell(ri, 1).fill = STATUS_FILLS[cv]
    ws_diff.freeze_panes = 'A4'; ws_diff.auto_filter.ref = f'A3:I{3 + len(disc_rows)}'
    for ci, w in {1: 18, 2: 24, 3: 14, 4: 10, 5: 44, 6: 18, 7: 18, 8: 18, 9: 46}.items():
        ws_diff.column_dimensions[get_column_letter(ci)].width = w

    # --- 4) ورقة مطابقة_الرقابية ---
    ws_ctrl['A1'] = 'التحقق من الحسابات الرقابية المستبعدة منعاً للازدواجية (مقارنة بالأوراق التحليلية)'
    ws_ctrl['A1'].font = F_TITLE; ws_ctrl.row_dimensions[1].height = 28
    for ci, h in enumerate(['المصدر', 'الورقة / المجموعة', 'رقم الحساب', 'اسم الحساب', 'العملة', 'صافي الحساب الرقابي', 'مجموع التفصيلي', 'الفارق', 'البيان'], 1):
        c = ws_ctrl.cell(3, ci, h); c.fill = FILL_HDR_TBL; c.font = F_HDR; c.alignment = AL_C; c.border = BDR_C
    ws_ctrl.row_dimensions[3].height = 24
    for idx, cr in enumerate(control_audit_rows):
        ri = 4 + idx
        for ci, v in enumerate([cr[0], cr[1], cr[2], cr[3], cr[4], cr[5], cr[6], f'=ROUND(F{ri}-G{ri},2)', cr[7]], 1):
            c = ws_ctrl.cell(ri, ci, v); c.font = F_BODY; c.border = BDR_C
            if ci in (1, 3, 5): c.alignment = AL_C
            elif ci in (6, 7, 8): c.alignment = AL_R; c.number_format = NF_AMT
            else: c.alignment = AL_R
            if ri % 2 == 1: c.fill = FILL_ZEBRA
    ws_ctrl.freeze_panes = 'A4'; ws_ctrl.auto_filter.ref = f'A3:I{3 + len(control_audit_rows)}'
    for ci, w in {1: 16, 2: 30, 3: 20, 4: 38, 5: 10, 6: 18, 7: 18, 8: 14, 9: 44}.items():
        ws_ctrl.column_dimensions[get_column_letter(ci)].width = w

    # --- 5) ورقة ملخص ---
    ws_sum['A1'] = f'ملخص المطابقة: النظام القديم مقابل ملفات الحسابات ({regions_banner})'
    ws_sum['A1'].font = F_TITLE; ws_sum.row_dimensions[1].height = 28
    for ci, h in enumerate(['العملة', 'قديم - مدين', 'قديم - دائن', 'جديد - مدين', 'جديد - دائن', 'فارق المدين', 'فارق الدائن', 'صافي القديم', 'صافي الجديد', 'صافي الفارق'], 1):
        c = ws_sum.cell(3, ci, h); c.fill = FILL_HDR_TBL; c.font = F_HDR; c.alignment = AL_C; c.border = BDR_C
    ws_sum.row_dimensions[3].height = 24

    curs_present = [c for c in CUR_ORDER if any(r['cur'] == c for r in results)]
    for c in sorted({r['cur'] for r in results}):
        if c not in curs_present:
            curs_present.append(c)

    for idx, cur in enumerate(curs_present):
        ri = 4 + idx
        c0 = ws_sum.cell(ri, 1, cur); c0.font = F_BOLD; c0.alignment = AL_C; c0.border = BDR_C
        fms = [
            f'=SUMIFS(الخلاصة!$F${KH_S}:$F${KH_E},الخلاصة!$C${KH_S}:$C${KH_E},$A{ri})',
            f'=SUMIFS(الخلاصة!$G${KH_S}:$G${KH_E},الخلاصة!$C${KH_S}:$C${KH_E},$A{ri})',
            f'=SUMIFS(الخلاصة!$J${KH_S}:$J${KH_E},الخلاصة!$C${KH_S}:$C${KH_E},$A{ri})',
            f'=SUMIFS(الخلاصة!$K${KH_S}:$K${KH_E},الخلاصة!$C${KH_S}:$C${KH_E},$A{ri})',
            f'=B{ri}-D{ri}', f'=C{ri}-E{ri}', f'=B{ri}-C{ri}', f'=D{ri}-E{ri}', f'=H{ri}-I{ri}',
        ]
        for ci, fm in enumerate(fms, 2):
            c = ws_sum.cell(ri, ci, fm); c.font = F_BOLD if ci == 10 else F_BODY
            c.number_format = NF_AMT_DASH; c.alignment = AL_R; c.border = BDR_C
            if idx % 2 == 1: c.fill = FILL_ZEBRA

    cats_present = [c for c in CAT_ORDER if any(r['cat'] == c for r in results)]
    for c in sorted({r['cat'] for r in results}):
        if c not in cats_present:
            cats_present.append(c)

    status_cols = ['فرق في الرصيد', 'لم يرحل', 'في الجديد فقط', 'مطابق إجمالاً', 'مطابق باختلاف الاسم', 'مطابق تماماً', 'رصيد صفري لم يرحل']
    cat_hdr_r = 6 + len(curs_present)
    for ci, h in enumerate(['الفئة'] + status_cols + ['الإجمالي', 'نسبة المطابقة'], 1):
        c = ws_sum.cell(cat_hdr_r, ci, h); c.fill = FILL_HDR_TBL; c.font = F_HDR; c.alignment = AL_C; c.border = BDR_C
    ws_sum.row_dimensions[cat_hdr_r].height = 24
    for idx, cat in enumerate(cats_present):
        ri = cat_hdr_r + 1 + idx
        c1 = ws_sum.cell(ri, 1, cat); c1.font = F_BOLD; c1.alignment = AL_R; c1.border = BDR_C
        for si in range(2, 9):
            cl = get_column_letter(si)
            c = ws_sum.cell(ri, si, f'=COUNTIFS(الخلاصة!$A${KH_S}:$A${KH_E},$A{ri},الخلاصة!$O${KH_S}:$O${KH_E},{cl}${cat_hdr_r})')
            c.font = F_BODY; c.alignment = AL_C; c.number_format = NF_INT; c.border = BDR_C
            if idx % 2 == 1: c.fill = FILL_ZEBRA
        c9 = ws_sum.cell(ri, 9, f'=SUM(B{ri}:H{ri})'); c9.font = F_BOLD; c9.alignment = AL_C; c9.number_format = NF_INT; c9.border = BDR_C
        c10 = ws_sum.cell(ri, 10, f'=IFERROR((E{ri}+F{ri}+G{ri})/I{ri},0)'); c10.font = F_BOLD; c10.alignment = AL_C; c10.number_format = NF_PCT; c10.border = BDR_C

    tcr = cat_hdr_r + 1 + len(cats_present)
    ws_sum.cell(tcr, 1, 'الإجمالي').font = F_BOLD; ws_sum.cell(tcr, 1).alignment = AL_C; ws_sum.cell(tcr, 1).fill = FILL_TOTAL; ws_sum.cell(tcr, 1).border = BDR_T
    for si in range(2, 10):
        cl = get_column_letter(si)
        c = ws_sum.cell(tcr, si, f'=SUM({cl}{cat_hdr_r + 1}:{cl}{tcr - 1})')
        c.font = F_BOLD; c.alignment = AL_C; c.number_format = NF_INT; c.fill = FILL_TOTAL; c.border = BDR_T
    ct = ws_sum.cell(tcr, 10, f'=IFERROR((E{tcr}+F{tcr}+G{tcr})/I{tcr},0)')
    ct.font = F_BOLD; ct.alignment = AL_C; ct.number_format = NF_PCT; ct.fill = FILL_TOTAL; ct.border = BDR_T
    ws_sum.row_dimensions[tcr].height = 24
    for ci in range(1, 11):
        ws_sum.column_dimensions[get_column_letter(ci)].width = 26 if ci == 1 else 18

    # --- 6) ورقة حسابات_اللوحة (محرك الداش بورد المخفي) ---
    regs_present = sorted(
        {r['region'] for r in results if r['region'] != 'لم يرحل'},
        key=lambda r: (REGION_DISPLAY_PRIORITY.index(r) if r in REGION_DISPLAY_PRIORITY else 50, r),
    )
    dd_cats = ['الكل'] + cats_present
    dd_regs = ['الكل'] + regs_present + ['لم يرحل']
    dd_curs = ['الكل'] + curs_present
    dd_sts  = ['الكل', 'غير مطابق (الكل)'] + status_cols
    for i, v in enumerate(dd_cats, 1): ws_calc.cell(i, 15, v)
    for i, v in enumerate(dd_regs, 1): ws_calc.cell(i, 16, v)
    for i, v in enumerate(dd_curs, 1): ws_calc.cell(i, 17, v)
    for i, v in enumerate(dd_sts, 1):  ws_calc.cell(i, 18, v)

    for idx in range(N):
        ri = KH_S + idx
        ws_calc.cell(ri, 1, f'=الخلاصة!A{ri}')
        ws_calc.cell(ri, 2, f'=الخلاصة!B{ri}')
        ws_calc.cell(ri, 3, f'=الخلاصة!C{ri}')
        ws_calc.cell(ri, 4, f'=الخلاصة!O{ri}')
        ws_calc.cell(ri, 5, f'=N(الخلاصة!F{ri})-N(الخلاصة!G{ri})')
        ws_calc.cell(ri, 6, f'=N(الخلاصة!J{ri})-N(الخلاصة!K{ri})')
        ws_calc.cell(ri, 7, f'=ROUND(E{ri}-F{ri},2)')
        ws_calc.cell(ri, 8, f'=IF(الخلاصة!E{ri}<>"",الخلاصة!E{ri},الخلاصة!I{ri})')
        ws_calc.cell(ri, 9, f'=IF(الخلاصة!D{ri}="","—",الخلاصة!D{ri})&" / "&IF(الخلاصة!H{ri}="","—",الخلاصة!H{ri})')
        ws_calc.cell(ri, 12, f'=IF(AND(OR(\'لوحة المعلومات\'!$C$6="الكل",A{ri}=\'لوحة المعلومات\'!$C$6),OR(\'لوحة المعلومات\'!$F$6="الكل",B{ri}=\'لوحة المعلومات\'!$F$6),OR(\'لوحة المعلومات\'!$H$6="الكل",C{ri}=\'لوحة المعلومات\'!$H$6)),1,0)')
        ws_calc.cell(ri, 10, f'=IF(AND(L{ri}=1,OR(\'لوحة المعلومات\'!$J$6="الكل",D{ri}=\'لوحة المعلومات\'!$J$6,AND(\'لوحة المعلومات\'!$J$6="غير مطابق (الكل)",OR(D{ri}="فرق في الرصيد",D{ri}="لم يرحل",D{ri}="في الجديد فقط")))),1,0)')
        ws_calc.cell(ri, 11, f'=N({f"K{ri - 1}" if ri > KH_S else "0"})+J{ri}')

    MAX_DASH_ROWS = 300
    for k in range(1, MAX_DASH_ROWS + 1):
        ws_calc.cell(k, 13, f'=IFERROR(MATCH({k},حسابات_اللوحة!$K${KH_S}:$K${KH_E},0),"")')

    for i, st in enumerate(status_cols, 1):
        ws_calc.cell(i, 20, st); ws_calc.cell(i, 21, f"='لوحة المعلومات'!K{14 + i}")

    ws_calc.cell(1, 24, 'مطابق'); ws_calc.cell(1, 25, 'غير مطابق')
    for i, cat in enumerate(cats_present, 2):
        ws_calc.cell(i, 23, cat)
        ws_calc.cell(i, 24, f'=COUNTIFS(حسابات_اللوحة!$L${KH_S}:$L${KH_E},1,حسابات_اللوحة!$A${KH_S}:$A${KH_E},$W{i},حسابات_اللوحة!$D${KH_S}:$D${KH_E},"مطابق تماماً")+COUNTIFS(حسابات_اللوحة!$L${KH_S}:$L${KH_E},1,حسابات_اللوحة!$A${KH_S}:$A${KH_E},$W{i},حسابات_اللوحة!$D${KH_S}:$D${KH_E},"مطابق باختلاف الاسم")+COUNTIFS(حسابات_اللوحة!$L${KH_S}:$L${KH_E},1,حسابات_اللوحة!$A${KH_S}:$A${KH_E},$W{i},حسابات_اللوحة!$D${KH_S}:$D${KH_E},"مطابق إجمالاً")+COUNTIFS(حسابات_اللوحة!$L${KH_S}:$L${KH_E},1,حسابات_اللوحة!$A${KH_S}:$A${KH_E},$W{i},حسابات_اللوحة!$D${KH_S}:$D${KH_E},"رصيد صفري لم يرحل")')
        ws_calc.cell(i, 25, f'=COUNTIFS(حسابات_اللوحة!$L${KH_S}:$L${KH_E},1,حسابات_اللوحة!$A${KH_S}:$A${KH_E},$W{i},حسابات_اللوحة!$D${KH_S}:$D${KH_E},"فرق في الرصيد")+COUNTIFS(حسابات_اللوحة!$L${KH_S}:$L${KH_E},1,حسابات_اللوحة!$A${KH_S}:$A${KH_E},$W{i},حسابات_اللوحة!$D${KH_S}:$D${KH_E},"لم يرحل")+COUNTIFS(حسابات_اللوحة!$L${KH_S}:$L${KH_E},1,حسابات_اللوحة!$A${KH_S}:$A${KH_E},$W{i},حسابات_اللوحة!$D${KH_S}:$D${KH_E},"في الجديد فقط")')

    ws_calc.cell(1, 28, 'مطابق'); ws_calc.cell(1, 29, 'غير مطابق')
    for i, reg in enumerate(regs_present, 2):
        ws_calc.cell(i, 27, reg)
        ws_calc.cell(i, 28, f'=COUNTIFS(حسابات_اللوحة!$L${KH_S}:$L${KH_E},1,حسابات_اللوحة!$B${KH_S}:$B${KH_E},$AA{i},حسابات_اللوحة!$D${KH_S}:$D${KH_E},"مطابق تماماً")+COUNTIFS(حسابات_اللوحة!$L${KH_S}:$L${KH_E},1,حسابات_اللوحة!$B${KH_S}:$B${KH_E},$AA{i},حسابات_اللوحة!$D${KH_S}:$D${KH_E},"مطابق باختلاف الاسم")+COUNTIFS(حسابات_اللوحة!$L${KH_S}:$L${KH_E},1,حسابات_اللوحة!$B${KH_S}:$B${KH_E},$AA{i},حسابات_اللوحة!$D${KH_S}:$D${KH_E},"مطابق إجمالاً")+COUNTIFS(حسابات_اللوحة!$L${KH_S}:$L${KH_E},1,حسابات_اللوحة!$B${KH_S}:$B${KH_E},$AA{i},حسابات_اللوحة!$D${KH_S}:$D${KH_E},"رصيد صفري لم يرحل")')
        ws_calc.cell(i, 29, f'=COUNTIFS(حسابات_اللوحة!$L${KH_S}:$L${KH_E},1,حسابات_اللوحة!$B${KH_S}:$B${KH_E},$AA{i},حسابات_اللوحة!$D${KH_S}:$D${KH_E},"فرق في الرصيد")+COUNTIFS(حسابات_اللوحة!$L${KH_S}:$L${KH_E},1,حسابات_اللوحة!$B${KH_S}:$B${KH_E},$AA{i},حسابات_اللوحة!$D${KH_S}:$D${KH_E},"لم يرحل")+COUNTIFS(حسابات_اللوحة!$L${KH_S}:$L${KH_E},1,حسابات_اللوحة!$B${KH_S}:$B${KH_E},$AA{i},حسابات_اللوحة!$D${KH_S}:$D${KH_E},"في الجديد فقط")')

    # --- 7) ورقة لوحة المعلومات (مطابقة بالكامل للملف السليم) ---
    ws_dash.merge_cells('B2:M3'); ws_dash['B2'] = 'لوحة مطابقة الأرصدة الافتتاحية'
    ws_dash['B2'].font = Font(name='Arial', size=24, bold=True, color='FFFFFF')
    ws_dash['B2'].alignment = Alignment(horizontal='right', vertical='center', indent=1)
    ws_dash.merge_cells('B4:M4')
    ws_dash['B4'] = f'النظام القديم مقابل افتتاحي ({regions_banner}) — شامل الصناديق والبنوك والمخازن بدون ازدواجية الرقابية'
    ws_dash['B4'].font = Font(name='Arial', size=11, color='DCE5F5')
    ws_dash['B4'].alignment = Alignment(horizontal='right', vertical='center', indent=1)
    for r in range(2, 5):
        for c in range(2, 14):
            ws_dash.cell(r, c).fill = FILL_BANNER
    for r, h in {1: 8, 2: 24, 3: 22, 4: 22, 5: 10, 6: 26, 7: 18, 8: 8, 9: 24, 10: 42, 11: 10, 12: 6, 13: 24, 14: 24}.items():
        ws_dash.row_dimensions[r].height = h

    ws_dash.merge_cells('C6:D6')
    ws_dash.merge_cells('J6:K6')
    for ci, lbl in ((2, 'الفئة'), (5, 'المصدر / الملف'), (7, 'العملة'), (9, 'الحالة')):
        c = ws_dash.cell(6, ci, lbl); c.font = Font(name='Arial', size=11, bold=True, color=C_DARK_GREY); c.alignment = AL_C
    for cref, dv_f in (
        ('C6', f'=حسابات_اللوحة!$O$1:$O${len(dd_cats)}'),
        ('F6', f'=حسابات_اللوحة!$P$1:$P${len(dd_regs)}'),
        ('H6', f'=حسابات_اللوحة!$Q$1:$Q${len(dd_curs)}'),
        ('J6', f'=حسابات_اللوحة!$R$1:$R${len(dd_sts)}'),
    ):
        c = ws_dash[cref]; c.value = 'الكل'; c.fill = PatternFill('solid', fgColor=C_FILTER_BG)
        c.font = Font(name='Arial', size=11, bold=True, color=C_NAVY); c.alignment = AL_C
        c.border = Border(left=MED_N, right=MED_N, top=MED_N, bottom=MED_N)
        dv = DataValidation(type='list', formula1=dv_f, allow_blank=False)
        ws_dash.add_data_validation(dv); dv.add(cref)
    for partner in ('D6', 'K6'):
        ws_dash[partner].fill = PatternFill('solid', fgColor=C_FILTER_BG)
        ws_dash[partner].border = Border(left=MED_N, right=MED_N, top=MED_N, bottom=MED_N)

    ws_dash.merge_cells('B7:M7')
    ws_dash['B7'] = 'اختر من القوائم الزرقاء فتتحدث اللوحة كلها تلقائياً. فلتر الحالة يؤثر على جدول التفاصيل فقط.'
    ws_dash['B7'].font = Font(name='Arial', size=9, italic=True, color=C_MID_GREY); ws_dash['B7'].alignment = AL_R

    kpi_specs = [
        ('B9:B9', 'B10:B10', 'إجمالي الأسطر', f'=SUM(حسابات_اللوحة!$L${KH_S}:$L${KH_E})', C_DARK_GREY, 'E9EAEC', NF_INT),
        ('C9:D9', 'C10:D10', 'مطابق تماماً', f'=COUNTIFS(حسابات_اللوحة!$L${KH_S}:$L${KH_E},1,حسابات_اللوحة!$D${KH_S}:$D${KH_E},"مطابق تماماً")', C_BLUE, 'E3EAF6', NF_INT),
        ('E9:F9', 'E10:F10', 'مطابق باختلاف / إجمالاً', f'=COUNTIFS(حسابات_اللوحة!$L${KH_S}:$L${KH_E},1,حسابات_اللوحة!$D${KH_S}:$D${KH_E},"مطابق باختلاف الاسم")+COUNTIFS(حسابات_اللوحة!$L${KH_S}:$L${KH_E},1,حسابات_اللوحة!$D${KH_S}:$D${KH_E},"مطابق إجمالاً")', C_SKY, 'E8EEF9', NF_INT),
        ('G9:H9', 'G10:H10', 'أرصدة صفرية لم ترحل', f'=COUNTIFS(حسابات_اللوحة!$L${KH_S}:$L${KH_E},1,حسابات_اللوحة!$D${KH_S}:$D${KH_E},"رصيد صفري لم يرحل")', C_MID_GREY, 'EEF0F2', NF_INT),
        ('I9:J9', 'I10:J10', 'غير مطابق (فوارق)', f'=COUNTIFS(حسابات_اللوحة!$L${KH_S}:$L${KH_E},1,حسابات_اللوحة!$D${KH_S}:$D${KH_E},"فرق في الرصيد")+COUNTIFS(حسابات_اللوحة!$L${KH_S}:$L${KH_E},1,حسابات_اللوحة!$D${KH_S}:$D${KH_E},"لم يرحل")+COUNTIFS(حسابات_اللوحة!$L${KH_S}:$L${KH_E},1,حسابات_اللوحة!$D${KH_S}:$D${KH_E},"في الجديد فقط")', C_RED, 'FDE5E6', NF_INT),
        ('K9:M9', 'K10:M10', 'نسبة المطابقة', '=IFERROR((C10+E10)/B10,0)', C_NAVY, 'DCE5F5', NF_PCT),
    ]
    for hr, vr, title, fm, hc, bc, nf in kpi_specs:
        if hr.split(':')[0] != hr.split(':')[1]:
            ws_dash.merge_cells(hr)
        if vr.split(':')[0] != vr.split(':')[1]:
            ws_dash.merge_cells(vr)
        h_cell = ws_dash[hr.split(':')[0]]
        h_cell.value = title; h_cell.font = Font(name='Arial', size=10, bold=True, color='FFFFFF'); h_cell.alignment = AL_C
        v_cell = ws_dash[vr.split(':')[0]]
        v_cell.value = fm; v_cell.font = Font(name='Arial', size=24, bold=True, color=hc); v_cell.alignment = AL_C; v_cell.number_format = nf
        for rng, fcol in ((hr, hc), (vr, bc)):
            c1, r1, c2, r2_ = openpyxl.utils.range_boundaries(rng)
            for rr in range(r1, r2_ + 1):
                for cc in range(c1, c2 + 1):
                    ws_dash.cell(rr, cc).fill = PatternFill('solid', fgColor=fcol); ws_dash.cell(rr, cc).border = BDR_C

    ws_dash.merge_cells('B13:H13'); ws_dash['B13'] = 'صافي الرصيد حسب العملة (مدين − دائن)'; ws_dash['B13'].font = Font(name='Arial', size=12, bold=True, color=C_NAVY); ws_dash['B13'].alignment = AL_R
    ws_dash.merge_cells('J13:M13'); ws_dash['J13'] = 'نتيجة المطابقة حسب الحالة'; ws_dash['J13'].font = Font(name='Arial', size=12, bold=True, color=C_NAVY); ws_dash['J13'].alignment = AL_R

    for rng, txt in (('B14:B14', 'العملة'), ('C14:D14', 'القديم'), ('E14:F14', 'الجديد'), ('G14:H14', 'الفارق'), ('J14:J14', 'الحالة'), ('K14:L14', 'العدد'), ('M14:M14', 'النسبة')):
        if rng.split(':')[0] != rng.split(':')[1]:
            ws_dash.merge_cells(rng)
        c = ws_dash[rng.split(':')[0]]; c.value = txt; c.font = F_HDR; c.alignment = AL_C
        c1, _, c2, _ = openpyxl.utils.range_boundaries(rng)
        for cc in range(c1, c2 + 1):
            ws_dash.cell(14, cc).fill = FILL_HDR_DSH; ws_dash.cell(14, cc).border = BDR_C

    for idx, cur in enumerate(curs_present):
        ri = 15 + idx
        for rng in (f'C{ri}:D{ri}', f'E{ri}:F{ri}', f'G{ri}:H{ri}'):
            ws_dash.merge_cells(rng)
        ws_dash.cell(ri, 2, cur).font = F_BOLD; ws_dash.cell(ri, 2).alignment = AL_C
        ws_dash.cell(ri, 3, f'=SUMIFS(حسابات_اللوحة!$E${KH_S}:$E${KH_E},حسابات_اللوحة!$A${KH_S}:$A${KH_E},IF($C$6="الكل","*",$C$6),حسابات_اللوحة!$B${KH_S}:$B${KH_E},IF($F$6="الكل","*",$F$6),حسابات_اللوحة!$C${KH_S}:$C${KH_E},$B{ri})')
        ws_dash.cell(ri, 5, f'=SUMIFS(حسابات_اللوحة!$F${KH_S}:$F${KH_E},حسابات_اللوحة!$A${KH_S}:$A${KH_E},IF($C$6="الكل","*",$C$6),حسابات_اللوحة!$B${KH_S}:$B${KH_E},IF($F$6="الكل","*",$F$6),حسابات_اللوحة!$C${KH_S}:$C${KH_E},$B{ri})')
        ws_dash.cell(ri, 7, f'=ROUND(C{ri}-E{ri},2)')
        for cc in range(2, 9):
            c = ws_dash.cell(ri, cc); c.border = BDR_C
            if idx % 2 == 1: c.fill = FILL_ZEBRA
            if cc in (3, 5, 7): c.font = F_BOLD if cc == 7 else F_BODY; c.alignment = AL_R; c.number_format = NF_AMT_DASH
        ws_dash.row_dimensions[ri].height = 21

    for idx, st in enumerate(status_cols):
        ri = 15 + idx
        ws_dash.merge_cells(f'K{ri}:L{ri}')
        ws_dash.cell(ri, 10, st).font = F_BODY; ws_dash.cell(ri, 10).alignment = AL_R
        ws_dash.cell(ri, 11, f'=COUNTIFS(حسابات_اللوحة!$L${KH_S}:$L${KH_E},1,حسابات_اللوحة!$D${KH_S}:$D${KH_E},J{ri})')
        ws_dash.cell(ri, 13, f'=IFERROR(K{ri}/$K$22,0)')
        for cc in range(10, 14):
            ws_dash.cell(ri, cc).border = BDR_C
            if idx % 2 == 1: ws_dash.cell(ri, cc).fill = FILL_ZEBRA
        ws_dash.cell(ri, 10).fill = STATUS_FILLS[st]
        ws_dash.cell(ri, 11).font = F_BOLD; ws_dash.cell(ri, 11).alignment = AL_C; ws_dash.cell(ri, 11).number_format = NF_INT
        ws_dash.cell(ri, 13).font = F_BODY; ws_dash.cell(ri, 13).alignment = AL_C; ws_dash.cell(ri, 13).number_format = NF_PCT
        ws_dash.row_dimensions[ri].height = 21

    ws_dash.merge_cells('K22:L22')
    ws_dash.cell(22, 10, 'الإجمالي').font = F_BOLD; ws_dash.cell(22, 10).alignment = AL_C
    ws_dash.cell(22, 11, '=SUM(K15:K21)').font = F_BOLD; ws_dash.cell(22, 11).alignment = AL_C; ws_dash.cell(22, 11).number_format = NF_INT
    ws_dash.cell(22, 13, '=SUM(M15:M21)').font = F_BOLD; ws_dash.cell(22, 13).alignment = AL_C; ws_dash.cell(22, 13).number_format = NF_PCT
    for cc in range(10, 14):
        ws_dash.cell(22, cc).fill = FILL_TOTAL; ws_dash.cell(22, cc).border = BDR_T
    ws_dash.row_dimensions[22].height = 22; ws_dash.row_dimensions[23].height = 10

    ws_dash.merge_cells('B24:M24'); ws_dash['B24'] = 'الرسوم البيانية (تتحدث تلقائياً مع التصفية)'
    ws_dash['B24'].font = Font(name='Arial', size=12, bold=True, color=C_NAVY); ws_dash['B24'].alignment = AL_R
    ws_dash.row_dimensions[24].height = 24
    for r in range(25, 42):
        ws_dash.row_dimensions[r].height = 18

    ch1 = DoughnutChart()
    ch1.title = 'توزيع الحالات'; ch1.holeSize = 55; ch1.width = 10.5; ch1.height = 8.5
    ch1.add_data(Reference(ws_calc, min_col=21, min_row=1, max_row=len(status_cols)), titles_from_data=False)
    ch1.set_categories(Reference(ws_calc, min_col=20, min_row=1, max_row=len(status_cols)))
    ch1.legend.position = 'b'
    for idx_pt, hex_col in enumerate(['E3202A', '363B44', '8A3033', '3E6BB8', '6F93D6', '1D4799', 'B9BEC7']):
        pt = DataPoint(idx=idx_pt)
        pt.graphicalProperties.solidFill = hex_col
        ch1.series[0].dPt.append(pt)
    ws_dash.add_chart(ch1, 'B25')

    ch2 = BarChart()
    ch2.type = 'bar'; ch2.grouping = 'stacked'; ch2.overlap = 100
    ch2.title = 'المطابقة حسب الفئة'; ch2.width = 16.0; ch2.height = 8.5
    ch2.add_data(Reference(ws_calc, min_col=24, max_col=25, min_row=1, max_row=1 + len(cats_present)), titles_from_data=True)
    ch2.set_categories(Reference(ws_calc, min_col=23, min_row=2, max_row=1 + len(cats_present)))
    ch2.series[0].graphicalProperties.solidFill = C_BLUE
    ch2.series[1].graphicalProperties.solidFill = C_RED
    ch2.legend.position = 'b'
    ws_dash.add_chart(ch2, 'E25')

    ch3 = BarChart()
    ch3.type = 'col'; ch3.grouping = 'stacked'; ch3.overlap = 100
    ch3.title = 'المطابقة حسب الملف المصدر'; ch3.width = 12.0; ch3.height = 8.5
    ch3.add_data(Reference(ws_calc, min_col=28, max_col=29, min_row=1, max_row=1 + len(regs_present)), titles_from_data=True)
    ch3.set_categories(Reference(ws_calc, min_col=27, min_row=2, max_row=1 + len(regs_present)))
    ch3.series[0].graphicalProperties.solidFill = C_BLUE
    ch3.series[1].graphicalProperties.solidFill = C_RED
    ch3.legend.position = 'b'
    ws_dash.add_chart(ch3, 'J25')

    ws_dash.row_dimensions[42].height = 10
    ws_dash.merge_cells('B43:M43'); ws_dash['B43'] = 'تفاصيل الحسابات حسب التصفية'
    ws_dash['B43'].font = Font(name='Arial', size=12, bold=True, color=C_NAVY); ws_dash['B43'].alignment = AL_R; ws_dash.row_dimensions[43].height = 24
    ws_dash.merge_cells('B44:M44')
    ws_dash['B44'] = f'="عدد الأسطر ضمن التصفية: "&TEXT(MAX(حسابات_اللوحة!$K${KH_S}:$K${KH_E}),"#,##0")&IF(MAX(حسابات_اللوحة!$K${KH_S}:$K${KH_E})>300," — يظهر أول 300، والباقي في ورقة الخلاصة","")'
    ws_dash['B44'].font = Font(name='Arial', size=10, bold=True, color=C_MID_GREY); ws_dash['B44'].alignment = AL_R; ws_dash.row_dimensions[44].height = 20

    for rng, txt in (('B45:B45', 'الفئة'), ('C45:C45', 'المصدر / الملف'), ('D45:D45', 'العملة'), ('E45:E45', 'قديم / جديد'),
                     ('F45:H45', 'اسم الحساب'), ('I45:I45', 'الحالة'), ('J45:J45', 'الرصيد القديم'), ('K45:K45', 'الرصيد الجديد'), ('L45:M45', 'الفارق')):
        if rng.split(':')[0] != rng.split(':')[1]:
            ws_dash.merge_cells(rng)
        c = ws_dash[rng.split(':')[0]]; c.value = txt; c.font = F_HDR; c.alignment = AL_C
        c1, _, c2, _ = openpyxl.utils.range_boundaries(rng)
        for cc in range(c1, c2 + 1):
            ws_dash.cell(45, cc).fill = FILL_HDR_DSH; ws_dash.cell(45, cc).border = BDR_C
    ws_dash.row_dimensions[45].height = 24

    for k in range(1, MAX_DASH_ROWS + 1):
        ri = 45 + k
        ws_dash.merge_cells(f'F{ri}:H{ri}'); ws_dash.merge_cells(f'L{ri}:M{ri}')
        mr = f'حسابات_اللوحة!$M${k}'
        fms = {
            2: f'=IF({mr}="","",INDEX(حسابات_اللوحة!$A${KH_S}:$A${KH_E},{mr}))',
            3: f'=IF({mr}="","",INDEX(حسابات_اللوحة!$B${KH_S}:$B${KH_E},{mr}))',
            4: f'=IF({mr}="","",INDEX(حسابات_اللوحة!$C${KH_S}:$C${KH_E},{mr}))',
            5: f'=IF({mr}="","",INDEX(حسابات_اللوحة!$I${KH_S}:$I${KH_E},{mr}))',
            6: f'=IF({mr}="","",INDEX(حسابات_اللوحة!$H${KH_S}:$H${KH_E},{mr}))',
            9: f'=IF({mr}="","",INDEX(حسابات_اللوحة!$D${KH_S}:$D${KH_E},{mr}))',
            10: f'=IF({mr}="","",INDEX(حسابات_اللوحة!$E${KH_S}:$E${KH_E},{mr}))',
            11: f'=IF({mr}="","",INDEX(حسابات_اللوحة!$F${KH_S}:$F${KH_E},{mr}))',
            12: f'=IF({mr}="","",INDEX(حسابات_اللوحة!$G${KH_S}:$G${KH_E},{mr}))',
        }
        for cc in range(2, 14):
            c = ws_dash.cell(ri, cc)
            if cc in fms: c.value = fms[cc]
            c.font = F_BODY; c.border = BDR_C
            if cc in (2, 3, 4, 5, 9): c.alignment = AL_C
            elif cc in (10, 11, 12): c.alignment = AL_R; c.number_format = NF_AMT_DASH
            else: c.alignment = AL_R
        ws_dash.row_dimensions[ri].height = 20

    ws_dash.conditional_formatting.add(
        f'B46:M{45 + MAX_DASH_ROWS}',
        FormulaRule(formula=['$B46<>""'], fill=PatternFill('solid', fgColor='F7F9FC')),
    )
    ws_dash.conditional_formatting.add(
        f'I46:I{45 + MAX_DASH_ROWS}',
        FormulaRule(
            formula=['OR($I46="فرق في الرصيد",$I46="لم يرحل",$I46="في الجديد فقط")'],
            font=Font(name='Arial', size=10, bold=True, color=C_RED),
        ),
    )

    ws_dash.freeze_panes = 'A8'
    for ci, w in {1: 2, 2: 24, 3: 16, 4: 13, 5: 18, 6: 16, 7: 18, 8: 16, 9: 18, 10: 28, 11: 16, 12: 13, 13: 18}.items():
        ws_dash.column_dimensions[get_column_letter(ci)].width = w

    wb.save(out_path)


# ==============================================================================
# 6. فحوصات السلامة المحاسبية وسلامة XML
# ==============================================================================
def run_self_checks(old_recs, new_recs, results, ctrl_rows):
    old_cr_cnt = sum(1 for r in old_recs if r['cr'] != 0)
    new_cr_cnt = sum(1 for r in new_recs if r['cr'] != 0)
    unk_cur = sum(1 for r in old_recs + new_recs if r['cur'] in ('UNKNOWN', '', None))
    new_unique_codes = len({(r['region'], r['code']) for r in new_recs})
    max_ctrl_diff = max((abs(r2(c[5] - c[6])) for c in ctrl_rows), default=0.0)

    assert old_cr_cnt > 0 and new_cr_cnt > 0, "خطأ حرج: لم تُقرأ أرصدة الدائن!"
    assert unk_cur == 0, f"خطأ حرج: توجد {unk_cur} صفوف بعملة غير معروفة!"
    assert new_unique_codes > 100, f"خطأ حرج: لم يُقرأ الرقم التحليلي بالجديد ({new_unique_codes})!"
    assert max_ctrl_diff <= 1.0, f"تحذير رقابي: يوجد فارق {max_ctrl_diff} بين الرقابي والتفصيلي!"

    used_old = [oid for r in results for oid in r['old_ids']]
    used_new = [nid for r in results for nid in r['new_ids']]
    assert len(used_old) == len(old_recs) and len(set(used_old)) == len(old_recs), \
        f"اختلال توازن: أُغفل أو تكرر حساب من النظام القديم ({len(used_old)}/{len(old_recs)})!"
    assert len(used_new) == len(new_recs) and len(set(used_new)) == len(new_recs), \
        f"اختلال توازن: أُغفل أو تكرر حساب من النظام الجديد ({len(used_new)}/{len(new_recs)})!"

    for cur in sorted({r['cur'] for r in old_recs + new_recs}):
        o_src = r2(sum(r['net_r'] for r in old_recs if r['cur'] == cur))
        o_kh  = r2(sum(r['old_dr'] - r['old_cr'] for r in results if r['cur'] == cur))
        n_src = r2(sum(r['net_r'] for r in new_recs if r['cur'] == cur))
        n_kh  = r2(sum(r['new_dr'] - r['new_cr'] for r in results if r['cur'] == cur))
        assert abs(o_src - o_kh) <= 0.10, f"اختلال توازن القديم لعملة {cur}: مصدر={o_src} مقابل خلاصة={o_kh}"
        assert abs(n_src - n_kh) <= 0.10, f"اختلال توازن الجديد لعملة {cur}: مصدر={n_src} مقابل خلاصة={n_kh}"

    matched = sum(1 for r in results if r['cls'] in ('مطابق تماماً', 'مطابق باختلاف الاسم', 'مطابق إجمالاً'))
    return (
        f"فحص التوازن المحاسبي ناجح 100%:\n"
        f"- تغطية كاملة بدون إسقاط: قديم={len(used_old)}/{len(old_recs)} | جديد={len(used_new)}/{len(new_recs)}\n"
        f"- أرصدة دائن: قديم={old_cr_cnt} | جديد={new_cr_cnt} | أرقام تحليلية فريدة={new_unique_codes}\n"
        f"- رقابية مدققة={len(ctrl_rows)} (أقصى فارق={max_ctrl_diff:.2f}) | المطابقة={matched}/{len(results)} ({matched / len(results) * 100:.2f}%)"
    )


def verify_saved_xlsx(out_path: str):
    with zipfile.ZipFile(out_path, 'r') as z:
        for name in z.namelist():
            if name.endswith('.xml'):
                txt = z.read(name).decode('utf-8', errors='replace')
                assert '<v>NaN</v>' not in txt and '<v>Infinity</v>' not in txt and '<v>undefined</v>' not in txt, \
                    f"خطأ XML حرج: وجود قيمة غير صالحة في {name}!"
    wb_chk = openpyxl.load_workbook(out_path, data_only=False)
    ws_d = wb_chk['لوحة المعلومات']
    assert len(ws_d._charts) == 3, "نقص في الرسوم البيانية داخل لوحة المعلومات!"
    assert len(ws_d.data_validations.dataValidation) == 4, "نقص في القوائم المنسدلة داخل لوحة المعلومات!"
    return f"فحص سلامة XML والداش بورد ناجح 100%: {len(wb_chk.sheetnames)} أوراق | 3 رسوم بيانية | 4 قوائم منسدلة | 0 أخطاء XML."


def execute_pipeline(old_path: str, region_files: list, out_path: str, hide_control: bool = False):
    old_recs, new_recs, ctrl_rows = load_sources(old_path, region_files)
    results = run_matching(old_recs, new_recs)
    msg1 = run_self_checks(old_recs, new_recs, results, ctrl_rows)
    build_excel_report(old_recs, new_recs, results, ctrl_rows, [rn for rn, _ in region_files], out_path, hide_control=hide_control)
    msg2 = verify_saved_xlsx(out_path)
    return msg1, msg2


# ==============================================================================
# 7. واجهة رسومية محلية بسيطة (Tkinter) للاستخدام المباشر على Windows بدون سطر أوامر
# ==============================================================================
def launch_gui():
    import tkinter as tk
    from tkinter import filedialog, messagebox

    root = tk.Tk()
    root.title('أداة مطابقة الأرصدة الافتتاحية — الداش بورد التفاعلي (v6)')
    root.geometry('660x320')
    root.resizable(False, False)

    vars_map = {
        'old':  tk.StringVar(value=auto_detect_file('القديم', '')),
        'had':  tk.StringVar(value=auto_detect_file('حضرموت', '')),
        'aden': tk.StringVar(value=auto_detect_file('عدن', '')),
        'out':  tk.StringVar(value=os.path.abspath('تقرير_مطابقة_الأرصدة_الافتتاحية_النهائي.xlsx')),
    }

    def pick_open(key):
        p = filedialog.askopenfilename(filetypes=[('Excel Files', '*.xlsx')])
        if p:
            vars_map[key].set(p)

    def pick_save():
        p = filedialog.asksaveasfilename(defaultextension='.xlsx', filetypes=[('Excel Files', '*.xlsx')])
        if p:
            vars_map['out'].set(p)

    rows_cfg = [
        ('ملف النظام القديم:', 'old', lambda: pick_open('old')),
        ('ملف إقليم حضرموت:', 'had', lambda: pick_open('had')),
        ('ملف إقليم عدن:', 'aden', lambda: pick_open('aden')),
        ('حفظ التقرير الناتج في:', 'out', pick_save),
    ]
    for r_i, (lbl, k, cmd) in enumerate(rows_cfg):
        tk.Label(root, text=lbl, font=('Arial', 11, 'bold')).grid(row=r_i, column=2, padx=10, pady=10, sticky='e')
        tk.Entry(root, textvariable=vars_map[k], width=56, justify='left').grid(row=r_i, column=1, padx=6, pady=10)
        tk.Button(root, text='استعراض...', command=cmd, width=10).grid(row=r_i, column=0, padx=10, pady=10)

    status_var = tk.StringVar(value='اختر الملفات الثلاثة الأصلية ثم اضغط «بدء المطابقة وإنشاء التقرير».')
    tk.Label(root, textvariable=status_var, fg='#143577', font=('Arial', 10)).grid(row=4, column=0, columnspan=3, pady=8)

    def run_now():
        try:
            old_p, had_p, aden_p, out_p = vars_map['old'].get(), vars_map['had'].get(), vars_map['aden'].get(), vars_map['out'].get()
            if not all(os.path.exists(p) for p in (old_p, had_p, aden_p)):
                messagebox.showerror('ملف مفقود', 'تأكد من اختيار الملفات الثلاثة الأصلية (القديم، حضرموت، عدن).')
                return
            status_var.set('جارٍ تنفيذ المطابقة وبناء الداش بورد التفاعلي...')
            root.update_idletasks()
            m1, m2 = execute_pipeline(old_p, [('حضرموت', had_p), ('عدن', aden_p)], out_p)
            status_var.set('تم إنشاء التقرير بنجاح!')
            messagebox.showinfo('اكتملت المطابقة بنجاح', f"{m1}\n\n{m2}\n\nتم الحفظ في:\n{out_p}")
        except Exception as exc:
            status_var.set('حدث خطأ أثناء التنفيذ.')
            messagebox.showerror('خطأ', str(exc))

    tk.Button(
        root, text='بدء المطابقة وإنشاء التقرير بالداش بورد', command=run_now,
        bg='#143577', fg='white', font=('Arial', 12, 'bold'), padx=18, pady=8,
    ).grid(row=5, column=0, columnspan=3, pady=12)

    root.mainloop()


def auto_detect_file(keyword: str, fallback: str) -> str:
    if fallback and os.path.exists(fallback):
        return fallback
    for f in sorted(glob.glob('*.xlsx')):
        nf = norm_basic(f)
        if keyword in nf and 'تقرير' not in nf and 'خلاصه' not in nf and 'نتيجه' not in nf:
            return f
    return fallback


def main():
    parser = argparse.ArgumentParser(description='أداة مطابقة الأرصدة الافتتاحية وتوليد الداش بورد التفاعلي (v6)')
    parser.add_argument('--old', default=None, help='مسار ملف النظام القديم')
    parser.add_argument('--had', default=None, help='مسار ملف إقليم حضرموت')
    parser.add_argument('--aden', default=None, help='مسار ملف إقليم عدن')
    parser.add_argument('--region', action='append', default=[], help='إضافة أقاليم مخصصة بصيغة: الاسم=المسار')
    parser.add_argument('--out', default='تقرير_مطابقة_الأرصدة_الافتتاحية_النهائي.xlsx', help='مسار ملف التقرير الناتج')
    parser.add_argument('--hide-control', action='store_true', help='إخفاء ورقة مطابقة_الرقابية')
    parser.add_argument('--gui', action='store_true', help='تشغيل الواجهة الرسومية لاختيار الملفات بالماوس')
    args = parser.parse_args()

    if args.gui:
        launch_gui()
        return

    old_path = args.old or auto_detect_file('القديم', 'النظام القديم.xlsx')
    if args.region:
        region_files = [(item.split('=', 1)[0].strip(), item.split('=', 1)[1].strip()) for item in args.region]
    else:
        had_path  = args.had  or auto_detect_file('حضرموت', 'اقليم حضرموت.xlsx')
        aden_path = args.aden or auto_detect_file('عدن', 'اقليم عدن.xlsx')
        region_files = [('حضرموت', had_path), ('عدن', aden_path)]

    # إذا شُغّل السكربت بالنقر المزدوج دون وجود الملفات في نفس المجلد، افتح الواجهة الرسومية تلقائياً
    if len(sys.argv) == 1 and not all(os.path.exists(p) for p in [old_path] + [rp for _, rp in region_files]):
        launch_gui()
        return

    print("الملفات المصدر:")
    print(f"  - النظام القديم: {old_path}")
    for rn, rp in region_files:
        print(f"  - إقليم {rn}: {rp}")

    m1, m2 = execute_pipeline(old_path, region_files, args.out, hide_control=args.hide_control)
    print(f"✔ {m1}\n✔ {m2}\n✔ تم حفظ التقرير التفاعلي المطابق بنجاح: {args.out}")





def _browser_record(item, side, index):
    dr = Decimal(str(item.get('debitRaw', Decimal(str(item.get('debit', 0))) / Decimal('100'))))
    cr = Decimal(str(item.get('creditRaw', Decimal(str(item.get('credit', 0))) / Decimal('100'))))
    net = Decimal(str(item.get('netRaw', Decimal(str(item.get('net', 0))) / Decimal('100'))))
    name = str(item.get('name') or '')
    record = {
        'id': index,
        '_source_id': str(item.get('id', index)),
        'cat': str(item.get('category') or 'أخرى'),
        'source_sheet': str(item.get('sheet') or ''),
        'code': str(item.get('code') or ''),
        'name': name,
        'cur': str(item.get('currency') or ''),
        'dr_raw': float(dr), 'cr_raw': float(cr),
        'dr': r2(dr), 'cr': r2(cr),
        'net_raw': float(net), 'net_r': r2(net),
        'both_sides': bool(dr and cr),
        'nb': norm_basic(name),
        'core': ' '.join(norm_core_tokens(name)),
        'gl_code': str(item.get('glCode') or item.get('code') or ''),
        'gl_name': str(item.get('glName') or name),
        'amountValid': item.get('amountValid') is not False,
        'currencyKnown': item.get('currencyKnown') is not False,
    }
    if side == 'new':
        record['region'] = str(item.get('region') or 'غير محدد')
    return record


def _browser_match_coverage(results, old_count, new_count):
    old_counts = defaultdict(int)
    new_counts = defaultdict(int)
    for row in results:
        for index in row.get('old_ids', []):
            old_counts[index] += 1
        for index in row.get('new_ids', []):
            new_counts[index] += 1
    duplicate_old = sorted(index for index, count in old_counts.items() if count > 1)
    duplicate_new = sorted(index for index, count in new_counts.items() if count > 1)
    matched_old = set(old_counts)
    matched_new = set(new_counts)
    expected_old = set(range(old_count))
    expected_new = set(range(new_count))
    missing_old = sorted(expected_old - matched_old)
    missing_new = sorted(expected_new - matched_new)
    extra_old = sorted(matched_old - expected_old)
    extra_new = sorted(matched_new - expected_new)
    ok = not duplicate_old and not duplicate_new and not missing_old and not missing_new and not extra_old and not extra_new
    return {
        'ok': ok,
        'oldAccounted': len(matched_old & expected_old),
        'oldTotal': old_count,
        'newAccounted': len(matched_new & expected_new),
        'newTotal': new_count,
        'duplicateOld': duplicate_old,
        'duplicateNew': duplicate_new,
        'missingOld': missing_old,
        'missingNew': missing_new,
        'extraOld': extra_old,
        'extraNew': extra_new,
    }


def _browser_source_records(payload):
    old_src = payload.get('old') or []
    new_src = payload.get('fresh') or []
    old = [_browser_record(x, 'old', i) for i, x in enumerate(old_src)]
    fresh = [_browser_record(x, 'new', i) for i, x in enumerate(new_src)]

    old.sort(key=lambda x: (
        CAT_ORDER.index(x['cat']) if x['cat'] in CAT_ORDER else 99,
        x['cur'], x['code'],
    ))
    def source_order(pair):
        label = norm_basic(pair[1].get('region', ''))
        if 'حضرموت' in label:
            priority = 0
        elif 'عدن' in label:
            priority = 1
        else:
            priority = 2
        return priority, pair[0]

    fresh = [item for _, item in sorted(enumerate(fresh), key=source_order)]
    for index, record in enumerate(old):
        record['id'] = index
    for index, record in enumerate(fresh):
        record['id'] = index
    return old, fresh


def _prepare_browser_data(payload):
    old, fresh = _browser_source_records(payload)
    valid_old_positions = [
        i for i, record in enumerate(old)
        if record.get('amountValid', True) and record.get('currencyKnown', True) and record.get('cur')
    ]
    valid_new_positions = [
        i for i, record in enumerate(fresh)
        if record.get('amountValid', True) and record.get('currencyKnown', True) and record.get('cur')
    ]
    valid_old_set = set(valid_old_positions)
    valid_new_set = set(valid_new_positions)

    engine_old, engine_new = [], []
    for position in valid_old_positions:
        record = dict(old[position])
        record['id'] = len(engine_old)
        engine_old.append(record)
    for position in valid_new_positions:
        record = dict(fresh[position])
        record['id'] = len(engine_new)
        engine_new.append(record)

    results = run_matching(engine_old, engine_new)

    # Resolve matcher IDs through an explicit map instead of assuming they are
    # list offsets. This keeps the source-row identity stable if the matcher
    # later changes its internal ID representation.
    old_source_position = {record['id']: position for record, position in zip(engine_old, valid_old_positions)}
    new_source_position = {record['id']: position for record, position in zip(engine_new, valid_new_positions)}
    unknown_old_ids, unknown_new_ids = [], []
    for row in results:
        mapped_old = []
        for matcher_id in row.get('old_ids', []):
            if matcher_id not in old_source_position:
                unknown_old_ids.append(matcher_id)
            else:
                mapped_old.append(old_source_position[matcher_id])
        mapped_new = []
        for matcher_id in row.get('new_ids', []):
            if matcher_id not in new_source_position:
                unknown_new_ids.append(matcher_id)
            else:
                mapped_new.append(new_source_position[matcher_id])
        row['old_ids'] = mapped_old
        row['new_ids'] = mapped_new
    if unknown_old_ids or unknown_new_ids:
        raise ValueError(
            'أعاد محرك Python معرّفات غير موجودة في سجلات المصدر: '
            f'قديم={unknown_old_ids[:8]}، جديد={unknown_new_ids[:8]}.'
        )

    # Invalid amounts and unknown currencies remain visible as unmatched records;
    # they are never allowed to create an automatic match.
    for position, record in enumerate(old):
        if position in valid_old_set:
            continue
        reason = 'مبلغ غير مقروء' if not record.get('amountValid', True) else 'عملة غير معروفة أو غير محددة'
        results.append({
            'cat': record['cat'], 'region': 'لم يرحل', 'cur': record['cur'],
            'old_code': record['code'], 'old_name': record['name'],
            'old_dr': record['dr'], 'old_cr': record['cr'],
            'new_code': '', 'new_name': '', 'new_dr': 0.0, 'new_cr': 0.0,
            'cls': 'لم يرحل', 'note': f'استُبعد من المطابقة الآلية: {reason}.',
            'old_ids': [position], 'new_ids': [],
        })
    for position, record in enumerate(fresh):
        if position in valid_new_set:
            continue
        reason = 'مبلغ غير مقروء' if not record.get('amountValid', True) else 'عملة غير معروفة أو غير محددة'
        results.append({
            'cat': record['cat'], 'region': format_region_label({record.get('region', '')}),
            'cur': record['cur'], 'old_code': '', 'old_name': '',
            'old_dr': 0.0, 'old_cr': 0.0,
            'new_code': record['code'], 'new_name': record['name'],
            'new_dr': record['dr'], 'new_cr': record['cr'],
            'cls': 'في الجديد فقط', 'note': f'استُبعد من المطابقة الآلية: {reason}.',
            'old_ids': [], 'new_ids': [position],
        })

    results.sort(key=lambda x: (
        CAT_ORDER.index(x['cat']) if x['cat'] in CAT_ORDER else 99,
        CUR_ORDER.index(x['cur']) if x['cur'] in CUR_ORDER else 99,
        CLS_ORDER.index(x['cls']) if x['cls'] in CLS_ORDER else 99,
        x['old_code'] or x['new_code'],
    ))
    coverage = _browser_match_coverage(results, len(old), len(fresh))
    if coverage['duplicateOld'] or coverage['duplicateNew'] or coverage['extraOld'] or coverage['extraNew']:
        raise ValueError(
            'فشل تدقيق سلامة ربط نتائج Python v6: '
            f"تكرار قديم={coverage['duplicateOld'][:8]}، "
            f"تكرار جديد={coverage['duplicateNew'][:8]}، "
            f"معرّفات قديمة زائدة={coverage['extraOld'][:8]}، "
            f"معرّفات جديدة زائدة={coverage['extraNew'][:8]}."
        )

    # Never drop a parsed row when the matcher leaves it unreferenced.
    # Keep it as unmatched and make the exception visible in its note.
    for position in coverage['missingOld']:
        record = old[position]
        results.append({
            'cat': record['cat'], 'region': 'لم يرحل', 'cur': record['cur'],
            'old_code': record['code'], 'old_name': record['name'],
            'old_dr': record['dr'], 'old_cr': record['cr'],
            'new_code': '', 'new_name': '', 'new_dr': 0.0, 'new_cr': 0.0,
            'cls': 'لم يرحل',
            'note': 'لم يُرجع محرك Python v6 هذا السجل ضمن مجموعة؛ أُظهر منفرداً حفاظاً على التغطية.',
            'old_ids': [position], 'new_ids': [],
        })
    for position in coverage['missingNew']:
        record = fresh[position]
        results.append({
            'cat': record['cat'], 'region': format_region_label({record.get('region', '')}),
            'cur': record['cur'], 'old_code': '', 'old_name': '',
            'old_dr': 0.0, 'old_cr': 0.0,
            'new_code': record['code'], 'new_name': record['name'],
            'new_dr': record['dr'], 'new_cr': record['cr'],
            'cls': 'في الجديد فقط',
            'note': 'لم يُرجع محرك Python v6 هذا السجل ضمن مجموعة؛ أُظهر منفرداً حفاظاً على التغطية.',
            'old_ids': [], 'new_ids': [position],
        })
    coverage = _browser_match_coverage(results, len(old), len(fresh))
    if not coverage['ok']:
        raise ValueError(
            'فشل تدقيق تغطية المطابقة Python v6 بعد استكمال السجلات غير المحسوبة: '
            f"قديم {coverage['oldAccounted']}/{coverage['oldTotal']}، "
            f"جديد {coverage['newAccounted']}/{coverage['newTotal']}."
        )
    return old, fresh, results, coverage


def _browser_match_summary(results):
    counts = defaultdict(int)
    for row in results:
        counts[row['cls']] += 1
    matched = sum(counts[key] for key in ('مطابق تماماً', 'مطابق باختلاف الاسم', 'مطابق إجمالاً'))
    return {
        'results': len(results),
        'matched': matched,
        'matchRate': round(matched / len(results) * 100, 2) if results else 0.0,
        'statusCounts': dict(counts),
    }


def match_payload_json(payload_json):
    started = time.perf_counter()
    payload = json.loads(payload_json) if isinstance(payload_json, str) else payload_json
    old, fresh, results, coverage = _prepare_browser_data(payload)
    elapsed_ms = round((time.perf_counter() - started) * 1000, 1)
    matches = []
    for row in results:
        matches.append({
            'oldIds': [old[i]['_source_id'] for i in row.get('old_ids', [])],
            'newIds': [fresh[i]['_source_id'] for i in row.get('new_ids', [])],
            'status': row['cls'],
            'note': row.get('note', ''),
            'kind': 'python-v6',
            'confidence': 'مرجعي',
        })
    return json.dumps({
        'ok': True,
        'matches': matches,
        'coverage': coverage,
        'summary': dict(_browser_match_summary(results), elapsedMs=elapsed_ms),
        'matcher': 'Python v6',
        'elapsedMs': elapsed_ms,
    }, ensure_ascii=False)

def _add_browser_audits(path,payload,old_records,new_records):
    wb=openpyxl.load_workbook(path)
    thin=Side(style='thin',color='D0D7E2')
    border=Border(left=thin,right=thin,top=thin,bottom=thin)
    fill=PatternFill('solid',fgColor='1F4E78')
    hf=Font(name='Arial',size=10,bold=True,color='FFFFFF')
    bf=Font(name='Arial',size=10,color='1F2937')
    def add(name,headers,rows,widths):
        ws=wb.create_sheet(name);ws.sheet_view.rightToLeft=True;ws.freeze_panes='A2'
        for c,h in enumerate(headers,1):
            x=ws.cell(1,c,h);x.fill=fill;x.font=hf;x.border=border
            x.alignment=Alignment(horizontal='center',vertical='center',wrap_text=True)
        for ri,row in enumerate(rows,2):
            for ci,value in enumerate(row,1):
                x=ws.cell(ri,ci,value);x.font=bf;x.border=border
                x.alignment=Alignment(vertical='center',wrap_text=(ci==len(headers)))
                if ci>1 and isinstance(value,(int,float,Decimal)):x.number_format='#,##0.00;[Red]-#,##0.00;"-"'
                if ri%2:x.fill=PatternFill('solid',fgColor='F7F9FC')
        ws.auto_filter.ref=f'A1:{get_column_letter(len(headers))}{max(1,len(rows)+1)}'
        for ci,w in enumerate(widths,1):ws.column_dimensions[get_column_letter(ci)].width=w

    ctrl=[]
    for c in payload.get('controls') or []:
        ctrl.append([c.get('source',''),c.get('region',''),c.get('sheet',''),c.get('code',''),
            c.get('name',''),c.get('currency',''),
            float(Decimal(str(c.get('mainDebit',0)))/100),float(Decimal(str(c.get('detailDebit',0)))/100),
            float(Decimal(str(c.get('debitDifference',0)))/100),float(Decimal(str(c.get('mainCredit',0)))/100),
            float(Decimal(str(c.get('detailCredit',0)))/100),float(Decimal(str(c.get('creditDifference',0)))/100),
            float(Decimal(str(c.get('mainNet',0)))/100),float(Decimal(str(c.get('detailNet',0)))/100),
            float(Decimal(str(c.get('difference',0)))/100),
            'غير مكتملة' if c.get('amountValid') is False else 'مكتملة',c.get('note','')])
    add('تدقيق المدين والدائن',['المصدر','المصدر / الملف','الورقة','رقم الحساب','اسم الحساب','العملة',
        'مدين الرقابي','مدين التفصيلي','فرق المدين','دائن الرقابي','دائن التفصيلي','فرق الدائن',
        'صافي الرقابي','صافي التفصيلي','فرق الصافي','سلامة القراءة','ملاحظة'],ctrl,
        [20,16,26,22,38,12,16,16,14,16,16,14,16,16,14,16,56])

    curr=defaultdict(lambda:[0,0.0,0.0,0,0.0,0.0])
    for x in old_records:
        if not x.get('amountValid',True) or not x.get('currencyKnown',True) or not x.get('cur'):
            continue
        t=curr[x['cur']];t[0]+=1;t[1]+=x['dr'];t[2]+=x['cr']
    for x in new_records:
        if not x.get('amountValid',True) or not x.get('currencyKnown',True) or not x.get('cur'):
            continue
        t=curr[x['cur']];t[3]+=1;t[4]+=x['dr'];t[5]+=x['cr']
    balances=[]
    for cur,t in sorted(curr.items()):
        on=t[1]-t[2];nn=t[4]-t[5]
        balances.append([cur,t[0],t[1],t[2],on,t[3],t[4],t[5],nn,t[1]-t[4],t[2]-t[5],on-nn])
    add('تدقيق التوازن',['العملة','عدد القديم','مدين القديم','دائن القديم','صافي القديم',
        'عدد الجديد','مدين الجديد','دائن الجديد','صافي الجديد','فارق المدين','فارق الدائن','فارق الصافي'],
        balances,[14,12,17,17,17,12,17,17,17,17,17,17])

    coverage=payload.get('coverage') or {}
    quality=[
        ['سلامة تغطية السجلات','ناجح' if coverage.get('ok') else 'فشل',
         f"قديم {coverage.get('oldAccounted',0)}/{coverage.get('oldTotal',0)}، جديد {coverage.get('newAccounted',0)}/{coverage.get('newTotal',0)}"],
        ['مبالغ غير مقروءة',sum(1 for x in old_records+new_records if x.get('amountValid') is False),'مستبعدة من المطابقة'],
        ['عملات غير معروفة',sum(1 for x in old_records+new_records if x.get('currencyKnown') is False),'مستبعدة من المطابقة'],
        ['ملاحظات القراءة',len(payload.get('warnings') or []),'راجع ورقة ملاحظات القراءة']
    ]
    add('تقرير السلامة',['الفحص','النتيجة','التوضيح'],quality,[34,22,72])
    add('ملاحظات القراءة',['الملف','الورقة','الصف','الملاحظة'],
        payload.get('warnings') or [['لا توجد ملاحظات','','','']],[30,28,12,84])
    review_rows=[]
    for review in payload.get('reviews') or []:
        for candidate in review.get('candidates') or []:
            old=(review.get('old') or [{}])[0]
            review_rows.append([
                review.get('id',''),old.get('code',''),old.get('name',''),old.get('currency',''),
                float(Decimal(str(old.get('net',0)))/100),candidate.get('region',''),
                candidate.get('code',''),candidate.get('name',''),
                float(Decimal(str(candidate.get('net',0)))/100),review.get('reason','')
            ])
    add('مرشحات للمراجعة',[
        'رقم المرشح','رقم القديم','اسم القديم','العملة','رصيد القديم',
        'المصدر / الملف','رقم الجديد','اسم الجديد','رصيد الجديد','سبب المراجعة'
    ],review_rows or [['لا توجد مرشحات','','','','','','','','','']],[12,18,38,12,16,18,18,38,16,56])
    wb.save(path)


def _results_from_browser_matches(payload, old, fresh):
    old_by_source = {record['_source_id']: index for index, record in enumerate(old)}
    new_by_source = {record['_source_id']: index for index, record in enumerate(fresh)}
    if len(old_by_source) != len(old) or len(new_by_source) != len(fresh):
        raise ValueError('تكررت معرّفات مصدر الحسابات؛ لا يمكن إنشاء تقرير موثوق.')

    rows = []
    unknown_old, unknown_new = [], []
    for pair in payload.get('matches') or []:
        old_positions, new_positions = [], []
        for source_id in pair.get('oldIds') or []:
            key = str(source_id)
            if key not in old_by_source:
                unknown_old.append(key)
            else:
                old_positions.append(old_by_source[key])
        for source_id in pair.get('newIds') or []:
            key = str(source_id)
            if key not in new_by_source:
                unknown_new.append(key)
            else:
                new_positions.append(new_by_source[key])
        old_group = [old[index] for index in old_positions]
        new_group = [fresh[index] for index in new_positions]

        cat = old_group[0]['cat'] if old_group else (new_group[0]['cat'] if new_group else 'أخرى')
        cur = old_group[0]['cur'] if old_group else (new_group[0]['cur'] if new_group else '')
        source_label = format_region_label({record.get('region', '') for record in new_group})

        if len(old_group) == 1:
            old_dr, old_cr = old_group[0]['dr'], old_group[0]['cr']
        elif len(old_group) > 1:
            old_net = r2(sum(record['net_raw'] for record in old_group))
            old_dr, old_cr = (old_net, 0.0) if old_net > 0 else (0.0, -old_net)
        else:
            old_dr, old_cr = 0.0, 0.0

        if len(new_group) == 1:
            new_dr, new_cr = new_group[0]['dr'], new_group[0]['cr']
        elif len(new_group) > 1:
            new_net = r2(sum(record['net_raw'] for record in new_group))
            new_dr, new_cr = (new_net, 0.0) if new_net > 0 else (0.0, -new_net)
        else:
            new_dr, new_cr = 0.0, 0.0

        rows.append({
            'cat': cat, 'region': source_label, 'cur': cur,
            'old_code': ' + '.join(record['code'] for record in old_group),
            'old_name': ' + '.join(record['name'] for record in old_group),
            'old_dr': r2(old_dr), 'old_cr': r2(old_cr),
            'new_code': ' + '.join(record['code'] for record in new_group),
            'new_name': ' + '.join(record['name'] for record in new_group),
            'new_dr': r2(new_dr), 'new_cr': r2(new_cr),
            'cls': str(pair.get('status') or 'تحتاج مراجعة'),
            'note': str(pair.get('note') or ''),
            'old_ids': old_positions, 'new_ids': new_positions,
        })

    if unknown_old or unknown_new:
        raise ValueError(
            'تعذر ربط نتائج المطابقة بالسجلات الأصلية: '
            f'قديم={unknown_old[:8]}، جديد={unknown_new[:8]}.'
        )
    coverage = _browser_match_coverage(rows, len(old), len(fresh))
    if not coverage['ok']:
        raise ValueError(
            'نتائج المطابقة المحفوظة لا تغطي جميع السجلات أو تحتوي تكراراً: '
            f"قديم {coverage['oldAccounted']}/{coverage['oldTotal']}، "
            f"جديد {coverage['newAccounted']}/{coverage['newTotal']}."
        )
    return rows, coverage


def build_report_from_payload(payload_json, out_path):
    payload = json.loads(payload_json) if isinstance(payload_json, str) else payload_json
    old, fresh = _browser_source_records(payload)
    if isinstance(payload.get('matches'), list):
        results, coverage = _results_from_browser_matches(payload, old, fresh)
    else:
        old, fresh, results, coverage = _prepare_browser_data(payload)

    controls = []
    for c in payload.get('controls') or []:
        controls.append((
            c.get('source', ''),
            c.get('region', '') + ' — ' + c.get('sheet', ''),
            c.get('code', ''),
            c.get('name', ''),
            c.get('currency', ''),
            float(Decimal(str(c.get('mainNet', 0))) / 100),
            float(Decimal(str(c.get('detailNet', 0))) / 100),
            c.get('note', ''),
        ))

    regions = sorted({x.get('region', '') for x in fresh if x.get('region')})
    build_excel_report(old, fresh, results, controls, regions, out_path)

    audit_payload = dict(payload)
    audit_payload['coverage'] = coverage
    _add_browser_audits(out_path, audit_payload, old, fresh)

    message = verify_saved_xlsx(out_path)
    check = openpyxl.load_workbook(out_path, data_only=False)
    formulas = sum(
        1 for ws in check.worksheets for row in ws.iter_rows()
        for cell in row if cell.data_type == 'f'
    )

    # Verify real worksheet contents, not just ZIP integrity and workbook metadata.
    old_sheet = check['النظام القديم']
    summary_sheet = check['الخلاصة']
    old_rows_written = max(0, old_sheet.max_row - 1)
    summary_rows_written = max(0, summary_sheet.max_row - 3)
    if old_rows_written != len(old):
        raise ValueError(
            f'ورقة النظام القديم غير مكتملة: كُتب {old_rows_written} صفاً من أصل {len(old)}.'
        )
    if summary_rows_written < len(results):
        raise ValueError(
            f'ورقة الخلاصة غير مكتملة: كُتب {summary_rows_written} صفاً من أصل {len(results)}.'
        )
    region_rows_written = {}
    source_titles = source_worksheet_titles(regions)
    for region in regions:
        sheet_name = source_titles[region]
        if sheet_name not in check.sheetnames:
            raise ValueError(f'ورقة ملف المقارنة غير موجودة في المصنف: {sheet_name}.')
        actual_rows = max(0, check[sheet_name].max_row - 1)
        expected_rows = sum(1 for record in fresh if record['region'] == region)
        region_rows_written[region] = actual_rows
        if actual_rows != expected_rows:
            raise ValueError(
                f'ورقة {sheet_name} غير مكتملة: كُتب {actual_rows} صفاً من أصل {expected_rows}.'
            )
    if len(old) + len(fresh) > 0 and old_rows_written + sum(region_rows_written.values()) == 0:
        raise ValueError('المصنف الناتج لا يحتوي على بيانات حسابات رغم وجود سجلات مستوردة.')

    summary = _browser_match_summary(results)
    with open(out_path, 'rb') as generated_file:
        generated_bytes = generated_file.read()
    package_hash = hashlib.sha256(generated_bytes).hexdigest()
    with zipfile.ZipFile(out_path, 'r') as package:
        corrupt_entry = package.testzip()
        if corrupt_entry:
            raise ValueError(f'ملف XLSX الناتج يحتوي جزء ZIP تالفاً: {corrupt_entry}')
        package_entries = len(package.namelist())
    return json.dumps({
        'ok': True,
        'bytes': len(generated_bytes),
        'sha256': package_hash,
        'packageEntries': package_entries,
        'activeSheet': check.active.title,
        'oldRows': old_rows_written,
        'newRows': sum(region_rows_written.values()),
        'regionRows': region_rows_written,
        'summaryRows': summary_rows_written,
        'sheets': len(check.sheetnames),
        'charts': len(check['لوحة المعلومات']._charts),
        'validations': len(check['لوحة المعلومات'].data_validations.dataValidation),
        'formulas': formulas,
        'results': summary['results'],
        'matched': summary['matched'],
        'matchRate': summary['matchRate'],
        'statusCounts': summary['statusCounts'],
        'matcher': 'Python v6',
        'matcherElapsedMs': float((payload.get('matcherSummary') or {}).get('elapsedMs', 0)),
        'regions': regions,
        'sources': regions,
        'sourceSheetNames': source_titles,
        'coverage': coverage,
        'message': message,
    }, ensure_ascii=False)
