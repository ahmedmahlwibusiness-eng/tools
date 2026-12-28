# -*- coding: utf-8 -*-
"""
محرك المطابقة المحاسبية المطوّر — الإصدار v2.3.7
إغلاق ملاحظات مراجعة v2.3.6:
- 5.1: دمج المرشح المرفوض بسبب تعارض النطاق في حالة 1:1 (ضمن نفس العملة) في صف متقابل واحد داخل ورقة «نتيجة المطابقة والفروقات» دون احتساب الفروقات ودون تغيير قرار الرفض، مع إظهار تعارض الفرع/الفئة في عمودي الإقليم والفئة، والإبقاء على الفصل في حالات تعدد المرشحين (1:N / N:M) وفي تعارض العملة لمنع خلط العملات في الإجماليات.
- 5.2: إرفاق حزمة اختبارات Regression مستقلة ودائمة تعمل مباشرةً بـ unittest القياسية وبـ pytest لتغطية جميع محاور المحرك (الاسم، الكود، النطاق، تعدد الشيتات والملفات، الأرقام والعملات، الفروقات، البحث غير المكتمل، قواعد الربط، واعتماد التقرير).
نسخة معزولة تماماً ولا تستبدل محرك v9.6.
"""
from __future__ import annotations

import copy
import hashlib
import itertools
import json
import os
import re
import tempfile
import time
import tracemalloc
from collections import defaultdict, deque
from dataclasses import dataclass, field
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Any, Dict, FrozenSet, List, Optional, Set, Tuple

import openpyxl
import pandas as pd
from openpyxl.cell import WriteOnlyCell
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

ENGINE_VERSION = "2.3.7"

APPROVED_ACCOUNT_LEVELS: FrozenSet[str] = frozenset({"main", "analytic", "standalone"})

try:
    from rapidfuzz import fuzz

    def _token_set_sim(a: str, b: str) -> float:
        return float(fuzz.token_set_ratio(a, b)) if (a and b) else 0.0

    def _token_sort_sim(a: str, b: str) -> float:
        return float(fuzz.token_sort_ratio(a, b)) if (a and b) else 0.0

    def _ordered_sim(a: str, b: str) -> float:
        return float(fuzz.ratio(a, b)) if (a and b) else 0.0
except ImportError:
    from difflib import SequenceMatcher

    def _token_set_sim(a: str, b: str) -> float:
        if not a or not b:
            return 0.0
        ta = " ".join(sorted(set(a.split())))
        tb = " ".join(sorted(set(b.split())))
        return SequenceMatcher(None, ta, tb).ratio() * 100.0

    def _token_sort_sim(a: str, b: str) -> float:
        if not a or not b:
            return 0.0
        ta = " ".join(sorted(a.split()))
        tb = " ".join(sorted(b.split()))
        return SequenceMatcher(None, ta, tb).ratio() * 100.0

    def _ordered_sim(a: str, b: str) -> float:
        return SequenceMatcher(None, a, b).ratio() * 100.0 if (a and b) else 0.0


# ==============================================================================
# 1. السياسات والإعدادات الصريحة
# ==============================================================================
DEFAULT_CONFIG: Dict[str, Any] = {
    "PARTY1_DIR": "party_1",
    "PARTY2_DIR": "party_2",
    "PARTY1_LABEL": "الطرف الأول",
    "PARTY2_LABEL": "الطرف الثاني",
    "OUTPUT_FILE": "نتيجة_المطابقة_v2_3_7.xlsx",
    "RULES_FILE": "saved_mapping_rules.json",
    # سياسة الأرقام: "dot" | "comma" | "auto_strict"
    "NUMBER_FORMAT_POLICY": "auto_strict",
    "SINGLE_SEP_3DIGITS_POLICY": "ambiguous",
    "ALLOW_DASH_AS_ZERO": True,
    "ALLOW_CURRENCY_SYMBOL_IN_AMOUNT": False,
    "TOLERANCE": Decimal("0.05"),
    "MIRROR_MODE": False,
    # سياسة العملات
    "ALLOW_MISSING_CURRENCY": False,
    "ALLOW_FILENAME_CURRENCY_INFERENCE": False,
    # الفترة المطلوبة: "closing" | "opening" | "movement"
    "TARGET_PERIOD": "closing",
    # سياسة التجميع: "same_identity_only" | "strict_no_merge"
    "CONSOLIDATION_POLICY": "same_identity_only",
    "ALLOW_CROSS_BRANCH_MATCH": False,
    "ALLOW_LEVEL_MISMATCH_MATCH": False,
    # P1-1: سياسة مستقلة لنقص الفرع في طرف واحد فقط (لا تتأثر بـ ALLOW_CROSS_BRANCH_MATCH)
    "ALLOW_ONE_SIDED_MISSING_BRANCH": False,
    # السياسات الصريحة لغياب الشركة والفرع والفئة والمستوى (الافتراضي المحاسبي الآمن: False)
    "ALLOW_AUTO_MATCH_WITHOUT_COMPANY": False,
    "ALLOW_AUTO_MATCH_WITHOUT_BRANCH": False,
    "ALLOW_AUTO_MATCH_WITHOUT_CATEGORY": False,
    "ALLOW_AUTO_MATCH_UNKNOWN_LEVEL": False,
    # سياسات عزل الحساب الأب الرقابي (P1-2: لا عزل تلقائي عند غياب الشركة)
    "ALLOW_COMPANY_WIDE_CONTROL_PARENT": False,
    "ALLOW_MIXED_BRANCH_CONTROL_PARENT": False,
    "ALLOW_CONTROL_PARENT_WITHOUT_COMPANY": False,
    # سياسات إدارية صريحة لقواعد الربط المحفوظة
    "ALLOW_COMPANY_WIDE_RULES": False,
    "ALLOW_BRANCH_GLOBAL_RULES": False,
    "ALLOW_PARTIAL_SAVED_RULES": False,
    # سياسة تعدد الحسابات في القاعدة الجزئية (القسم 5):
    # "group_aggregation" (تجميع جزئي M:N مع إظهار العددين) | "strict_equal_side_counts" (فرض تساوي عدد الحسابات بين الطرفين)
    "PARTIAL_RULE_CARDINALITY_MODE": "group_aggregation",
    # P1-2 & P1-3: وضع السجلات المحققة مسبقاً — حصري عند غياب sheet_import_results ويتطلب manifest صارماً
    # الحقول الإلزامية داخل PREVALIDATED_RECORDS_MANIFEST:
    # {"source": "...", "approved_by": "...", "verified_at": "2026-12-28T10:00:00Z", "evidence_ref": "sha256:<64hex>|https://...|file://...", "records_sha256": "sha256:<64hex>" (اختياري/إلزامي)}
    "PREVALIDATED_RECORDS_MODE": False,
    "PREVALIDATED_RECORDS_MANIFEST": {},
    "REQUIRE_PREVALIDATED_RECORDS_HASH": False,
    "PREVALIDATED_VERIFY_LOCAL_EVIDENCE_EXISTS": True,
    "PREVALIDATED_RECORDS_SOURCE": "",  # حقل وصفي قديم غير كافٍ وحده للاعتماد بدون PREVALIDATED_RECORDS_MANIFEST
    # P1-3: سجل العملات المخصصة المعتمدة صراحة
    # مثال: {"USD-NEW": {"display_name": "دولار جديد", "approved_by": "مدير الحسابات", "reason": "عملة معتمدة"}}
    "CUSTOM_CURRENCIES": {},
    # ملف تعريف الاستيراد الصريح (يعوّض الخلايا الفارغة فعلياً فقط، ولا يستبدل الصيغ غير المحسوبة)
    "IMPORT_PROFILE": {},
    # سياسة الصف الصفري بلا هوية: "exception" | "classified_skip"
    "ZERO_WITHOUT_IDENTITY_POLICY": "exception",
    # سياسة الحسابات الرقابية: "explicit_column" | "none"
    "HIERARCHY_MODE": "explicit_column",
    "EXCLUDE_ZERO_FROM_ACTIVE_MATCH": True,
    # P0-1: عتبة توافق الاسم المطلوبة لاعتماد تطابق رقم الحساب آلياً (تعارض الاسم يُحال للمراجعة)
    "CODE_MATCH_NAME_SIMILARITY_THRESHOLD": 80.0,
    # P1-1: إضافة عمود صيغة تحقق مساعد منفصل مع إبقاء أعمدة الفروقات الرئيسية بقيم محسوبة ثابتة
    "INCLUDE_DIFF_FORMULA_HELPER_COL": True,
    # ضوابط التشابه الضبابي والفهرسة متعددة الإشارات
    "FUZZY_CANDIDATE_THRESHOLD": 75.0,
    "FUZZY_AMBIGUITY_MARGIN": 12.0,
    "FUZZY_BLOCKING_ENABLED": True,
    "FUZZY_EXACT_SCAN_LIMIT": 50000,
    "FUZZY_FALLBACK_MAX_PAIRS": 10000,
    "FUZZY_NGRAM_SIZE": 4,
    "MAX_SUBSET_SIZE": 3,
    "MAX_SUBSET_POOL": 25,
    # منع الاعتماد النهائي عند وجود استثناءات استيراد
    "ALLOW_FINAL_WITH_UNPARSED_AMOUNTS": False,
    # قواعد إعادة التصنيف المصرح بها صراحة
    "ALLOWED_RECLASSIFICATIONS": [],
}


# ==============================================================================
# 2. كائنات صيغ Excel (P0-1) — بدون أي تقييم غير آمن
# ==============================================================================
@dataclass(frozen=True)
class UncachedFormulaCell:
    """يمثل خلية تحتوي على صيغة Excel دون قيمة مخزنة (cached value)."""
    formula: str

    def __str__(self) -> str:
        return f"[صيغة غير محسوبة: {self.formula}]"


def _extract_formula_text(val: Any) -> Optional[str]:
    """يستخرج نص الصيغة من خلية openpyxl دون تنفيذها أبداً."""
    if val is None:
        return None
    if isinstance(val, str) and val.startswith("="):
        return val
    # دعم ArrayFormula / DataTableFormula في openpyxl
    if hasattr(val, "text") and isinstance(getattr(val, "text"), str):
        txt = getattr(val, "text")
        if txt.startswith("="):
            return txt
    return None


# ==============================================================================
# 3. تطبيع النصوص وحارس الأسماء المركبة والفهرسة متعددة الإشارات (P1-1)
# ==============================================================================
ARABIC_TO_WESTERN_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789")

STOP_WORDS: Set[str] = {
    "حساب", "حسابات", "شركه", "مؤسسه", "مكتب", "محل", "محلات", "فرع", "صندوق",
    "بنك", "مصرف", "ذمم", "جاري", "مصروف", "مصاريف", "ايراد", "ايرادات",
    "للصرافه", "التجاريه", "التجاري", "للتجاره", "التجاره", "تجاره", "للصناعات", "للمقاولات",
    "العام", "العامه", "الخاص", "الخاصه", "المحدوده", "رقم", "النشاط",
    "الفرع", "الرئيسي", "فرعي", "اخري", "اخرى", "متنوعه", "ح", "م",
    "مجمع", "محطه", "مركز", "معرض", "ورشه", "مصنع", "مخزن", "مستودع", "بقاله",
}

ENTITY_KEYWORDS: Set[str] = {
    "شركه", "شركات", "مؤسسه", "مؤسسات", "مجمع", "محطه", "مركز", "معرض",
    "ورشه", "مصنع", "مكتب", "فرع", "محل", "محلات", "بقاله", "مخزن",
    "مستودع", "صرافه", "للصرافه", "مطعم", "فندق", "مستشفي", "عياده",
    "صيدليه", "مجموعه", "سوق", "بنك", "مصرف", "صندوق", "التجاريه",
    "التجاري", "للتجاره", "للصناعات", "للمقاولات", "للاستيراد", "للتصدير",
    "جاري", "ذمم", "حساب",
}

TRAILING_BUSINESS_WORDS: Set[str] = {
    "التجاريه", "التجاري", "للتجاره", "للصناعات", "للصرافه", "للمقاولات",
    "العامه", "العام", "المحدوده", "للاستيراد", "والتصدير", "الدوليه",
}

TOTAL_ROW_PATTERNS = [
    r"^\s*(ال)?[اإأ]جمالي(\s|$)",
    r"^\s*(ال)?مجموع(\s|$)",
    r"^\s*صافي\s+الرصيد(\s|$)",
    r"^\s*total\b",
    r"^\s*sub\s*total\b",
    r"^\s*grand\s*total\b",
    r"^\s*الاجمالى(\s|$)",
]


def normalize_arabic(text: Any) -> str:
    if text is None or isinstance(text, UncachedFormulaCell) or (isinstance(text, float) and pd.isna(text)):
        return ""
    s = str(text).translate(ARABIC_TO_WESTERN_DIGITS).strip()
    s = re.sub(r"[\u200e\u200f\u202a-\u202e\ufeff]", "", s)
    s = re.sub(r"[\u064B-\u065F\u0670\u0640]", "", s)
    s = re.sub(r"[أإآٱ]", "ا", s)
    s = s.replace("ة", "ه").replace("ى", "ي")
    s = re.sub(r"[^\w\s]", " ", s)
    s = re.sub(r"\s+", " ", s).strip().lower()
    return s


def extract_embedded_ids(text: str) -> Set[str]:
    if not text or isinstance(text, UncachedFormulaCell):
        return set()
    cleaned = str(text).translate(ARABIC_TO_WESTERN_DIGITS)
    return set(re.findall(r"\b\d{6,}\b", cleaned))


def split_compound_name(raw_name: str) -> Tuple[str, List[str]]:
    if not raw_name or isinstance(raw_name, UncachedFormulaCell) or (isinstance(raw_name, float) and pd.isna(raw_name)):
        return "", []
    cleaned = re.sub(r"[\u200e\u200f\u202a-\u202e\ufeff]", "", str(raw_name)).strip()
    cleaned = cleaned.translate(ARABIC_TO_WESTERN_DIGITS)

    raw_segments = [seg.strip() for seg in re.split(r"\s*[-–—|/\\:]\s*|[()]", cleaned) if seg.strip()]
    segments_norm = [normalize_arabic(seg) for seg in raw_segments if normalize_arabic(seg)]
    if not segments_norm:
        return "", []

    if len(segments_norm) >= 2:
        entity_segs: List[str] = []
        person_segs: List[List[str]] = []
        for seg in segments_norm:
            toks = [t for t in seg.split() if t and not t.isdigit()]
            if not toks:
                continue
            is_entity = (toks[0] in ENTITY_KEYWORDS) or any(t in ENTITY_KEYWORDS for t in toks)
            if is_entity:
                entity_segs.append(seg)
            elif len(toks) >= 2:
                person_segs.append(toks)
        entity_text = " ".join(sorted(entity_segs))
        person_tokens = max(person_segs, key=len) if person_segs else []
        return entity_text, person_tokens

    single_toks = [t for t in segments_norm[0].split() if t and not t.isdigit()]
    if len(single_toks) >= 3 and single_toks[0] in ENTITY_KEYWORDS:
        entity_prefix = single_toks[0]
        rest = single_toks[1:]
        while rest and rest[-1] in TRAILING_BUSINESS_WORDS:
            rest = rest[:-1]
        if len(rest) >= 2:
            return entity_prefix, rest
    return segments_norm[0], []


@dataclass(frozen=True)
class PreparedNameFeatures:
    norm: str
    distinct_str: str
    distinct_tokens: Tuple[str, ...]
    embedded_ids: FrozenSet[str]
    entity_part: str
    person_tokens: Tuple[str, ...]
    token_keys: FrozenSet[str]
    ngram_keys: FrozenSet[str]
    blocking_keys: FrozenSet[str]


def prepare_name_features(raw_name: str, ngram_size: int = 4) -> PreparedNameFeatures:
    """
    إعداد خصائص الاسم وفهرسة متعددة الإشارات (P1-1):
    - مفاتيح كلمات كاملة (T:)، أسماء أشخاص (N:)، معرفات مضمنة (ID:)
    - مقاطع أحرف متداخلة (overlapping character n-grams: G4 / G3 / G2) لتغطية الكلمات الطويلة
      والأخطاء الإملائية الوسطية والاختلافات في البداية والنهاية معاً.
    """
    norm = normalize_arabic(raw_name)
    toks = tuple(t for t in norm.split() if t not in STOP_WORDS and len(t) > 1)
    distinct_str = " ".join(toks)
    emb = frozenset(extract_embedded_ids(raw_name))
    ent, per = split_compound_name(raw_name)

    token_keys: Set[str] = set()
    ngram_keys: Set[str] = set()

    source_toks = toks if toks else tuple(t for t in norm.split() if len(t) > 1)
    n = max(2, int(ngram_size))

    for t in source_toks:
        token_keys.add(f"T:{t}")
        if len(t) >= n:
            for i in range(0, len(t) - n + 1):
                ngram_keys.add(f"G{n}:{t[i:i + n]}")
        elif len(t) == 3:
            ngram_keys.add(f"G3:{t}")
            ngram_keys.add(f"G2:{t[:2]}")
            ngram_keys.add(f"G2:{t[1:]}")
        elif len(t) == 2:
            ngram_keys.add(f"G2:{t}")

    # مقاطع متداخلة عبر النص الموحّد بدون مسافات لاكتشاف اندماج/انفصال الكلمات
    compact = "".join(source_toks)
    if len(compact) >= n and len(source_toks) > 1:
        # خطوة 2 لتقليل التكرار مع الإبقاء على مقاطع الجسور بين الكلمات
        for i in range(0, len(compact) - n + 1, 2):
            ngram_keys.add(f"C{n}:{compact[i:i + n]}")

    for p in per:
        if len(p) >= 2:
            token_keys.add(f"N:{p}")
    for eid in emb:
        token_keys.add(f"ID:{eid}")

    all_keys = frozenset(token_keys | ngram_keys)
    return PreparedNameFeatures(
        norm=norm,
        distinct_str=distinct_str,
        distinct_tokens=toks,
        embedded_ids=emb,
        entity_part=ent,
        person_tokens=tuple(per),
        token_keys=frozenset(token_keys),
        ngram_keys=frozenset(ngram_keys),
        blocking_keys=all_keys,
    )


def evaluate_prepared_name_match(f1: PreparedNameFeatures, f2: PreparedNameFeatures) -> Tuple[float, float, List[str]]:
    flags: List[str] = []
    if not f1.norm or not f2.norm:
        return 0.0, 0.0, flags

    if f1.embedded_ids and f2.embedded_ids and f1.embedded_ids.isdisjoint(f2.embedded_ids):
        flags.append(
            f"تعارض معرفات/أرقام مضمنة ({','.join(sorted(f1.embedded_ids))} ≠ {','.join(sorted(f2.embedded_ids))})"
        )

    if f1.person_tokens and f2.person_tokens:
        first_sim = _ordered_sim(f1.person_tokens[0], f2.person_tokens[0])
        full_p_sim = _ordered_sim(" ".join(f1.person_tokens), " ".join(f2.person_tokens))
        if first_sim < 80.0:
            flags.append(f"اختلاف الاسم الأول للشخص ({f1.person_tokens[0]} ≠ {f2.person_tokens[0]})")
        elif full_p_sim < 75.0:
            flags.append(f"اختلاف هوية الشخص ({' '.join(f1.person_tokens)} ≠ {' '.join(f2.person_tokens)})")

        if not flags and f1.entity_part and f2.entity_part:
            ent_sim = _ordered_sim(f1.entity_part, f2.entity_part)
            comp_sim = round(0.45 * ent_sim + 0.55 * full_p_sim, 2)
            return comp_sim, comp_sim, flags

    if f1.norm == f2.norm and not flags:
        return 100.0, 100.0, flags

    base_set = _token_set_sim(f1.norm, f2.norm)
    base_sort = _token_sort_sim(f1.norm, f2.norm)
    if f1.distinct_str and f2.distinct_str:
        dist_set = _token_set_sim(f1.distinct_str, f2.distinct_str)
        dist_sort = _token_sort_sim(f1.distinct_str, f2.distinct_str)
        raw_score = round(0.20 * base_set + 0.20 * base_sort + 0.30 * dist_set + 0.30 * dist_sort, 2)
    else:
        raw_score = round(0.50 * base_set + 0.50 * base_sort, 2)

    eff_score = min(raw_score, 55.0) if flags else raw_score
    return eff_score, raw_score, flags


def evaluate_name_match(name1: str, name2: str) -> Tuple[float, float, List[str]]:
    return evaluate_prepared_name_match(prepare_name_features(name1), prepare_name_features(name2))


def generate_blocking_candidates(
    feats1: Dict[str, PreparedNameFeatures],
    feats2: Dict[str, PreparedNameFeatures],
) -> Tuple[List[Tuple[str, str]], Set[str], Set[str]]:
    """
    توليد مرشحي الفهرسة متعددة الإشارات:
    - إشارة قوية (token / person / embedded ID) تُنتج مرشحاً مباشرة.
    - إشارة n-grams المتداخلة تُنتج مرشحاً عند تقاطع >= 2 مقطع (أو 1 للأسماء القصيرة جداً <= 2 مقطع).
    يعيد: (candidate_pairs, unindexed_p1_uids, unindexed_p2_uids).
    """
    inv_tokens: Dict[str, List[str]] = defaultdict(list)
    inv_ngrams: Dict[str, List[str]] = defaultdict(list)

    for u2, f2 in feats2.items():
        for tk in f2.token_keys:
            inv_tokens[tk].append(u2)
        for ng in f2.ngram_keys:
            inv_ngrams[ng].append(u2)

    candidate_pairs: List[Tuple[str, str]] = []
    indexed_p1: Set[str] = set()
    indexed_p2: Set[str] = set()

    for u1, f1 in feats1.items():
        strong_hits: Set[str] = set()
        for tk in f1.token_keys:
            if tk in inv_tokens:
                strong_hits.update(inv_tokens[tk])

        ngram_counts: Dict[str, int] = defaultdict(int)
        for ng in f1.ngram_keys:
            if ng in inv_ngrams:
                for u2 in inv_ngrams[ng]:
                    if u2 not in strong_hits:
                        ngram_counts[u2] += 1

        min_ng_required = 1 if len(f1.ngram_keys) <= 2 else 2
        cands2 = set(strong_hits)
        for u2, cnt in ngram_counts.items():
            req = 1 if len(feats2[u2].ngram_keys) <= 2 else min_ng_required
            if cnt >= req:
                cands2.add(u2)

        if cands2:
            indexed_p1.add(u1)
            indexed_p2.update(cands2)
            for u2 in sorted(cands2):
                candidate_pairs.append((u1, u2))

    unindexed_p1 = set(feats1.keys()) - indexed_p1
    unindexed_p2 = set(feats2.keys()) - indexed_p2
    return candidate_pairs, unindexed_p1, unindexed_p2


def measure_blocking_recall(
    names1: List[str],
    names2: List[str],
    threshold: float = 75.0,
    ngram_size: int = 4,
) -> Dict[str, Any]:
    """أداة قياس رسمية لمقارنة استرجاع blocking مقابل exact scan على عينة مرجعية."""
    f1 = {f"P1_{i}": prepare_name_features(n, ngram_size) for i, n in enumerate(names1)}
    f2 = {f"P2_{j}": prepare_name_features(n, ngram_size) for j, n in enumerate(names2)}

    exact_matches: Set[Tuple[str, str]] = set()
    for u1, feat1 in f1.items():
        for u2, feat2 in f2.items():
            eff, raw, fl = evaluate_prepared_name_match(feat1, feat2)
            if eff >= threshold or (fl and raw >= threshold):
                exact_matches.add((u1, u2))

    cand_pairs, unidx1, unidx2 = generate_blocking_candidates(f1, f2)
    cand_set = set(cand_pairs)
    retrieved = exact_matches.intersection(cand_set)
    missed = exact_matches - cand_set
    recall = (len(retrieved) / len(exact_matches)) if exact_matches else 1.0

    return {
        "total_possible_pairs": len(f1) * len(f2),
        "blocking_candidate_pairs": len(cand_pairs),
        "exact_positive_pairs": len(exact_matches),
        "blocking_retrieved_positives": len(retrieved),
        "missed_positive_pairs": len(missed),
        "fuzzy_candidate_recall": round(recall, 4),
        "unindexed_p1_count": len(unidx1),
        "unindexed_p2_count": len(unidx2),
    }


# ==============================================================================
# 4. تطبيع العملات الصارم
# ==============================================================================
UNKNOWN_CURRENCY = "غير محدد"

EXACT_SYMBOL_AND_CODE_CURRENCIES: Dict[str, str] = {
    "$$-OLD": "USD-OLD", "USD-OLD": "USD-OLD", "USD_OLD": "USD-OLD", "USD OLD": "USD-OLD", "$-OLD": "USD-OLD",
    "$$": "USD", "$": "USD", "US$": "USD", "USD": "USD",
    "€": "EUR", "EUR": "EUR", "£": "GBP", "GBP": "GBP",
    "YER": "YER", "SAR": "SAR", "AED": "AED", "OMR": "OMR",
    "KWD": "KWD", "QAR": "QAR", "BHD": "BHD", "EGP": "EGP",
    "ر.ي": "YER", "ر.س": "SAR", "ر.ع": "OMR", "د.إ": "AED", "د.ا": "AED",
}

ARABIC_EXACT_CURRENCIES: Dict[str, str] = {
    "ري": "YER", "ر ي": "YER", "ريال يمني": "YER", "يمني": "YER",
    "رس": "SAR", "ر س": "SAR", "ريال سعودي": "SAR", "سعودي": "SAR",
    "رع": "OMR", "ر ع": "OMR", "ريال عماني": "OMR", "عماني": "OMR",
    "د ا": "AED", "درهم": "AED", "درهم اماراتي": "AED", "اماراتي": "AED",
    "دولار قديم": "USD-OLD", "دولار امريكي قديم": "USD-OLD",
    "دولار": "USD", "دولار امريكي": "USD",
    "يورو": "EUR", "جنيه استرليني": "GBP", "استرليني": "GBP",
    "دينار كويتي": "KWD", "ريال قطري": "QAR", "دينار بحريني": "BHD", "جنيه مصري": "EGP",
}

assert all(k.strip() for k in EXACT_SYMBOL_AND_CODE_CURRENCIES)
assert all(normalize_arabic(k) for k in ARABIC_EXACT_CURRENCIES)

STANDARD_CURRENCY_CODES: FrozenSet[str] = frozenset(EXACT_SYMBOL_AND_CODE_CURRENCIES.values())
CUSTOM_CURRENCY_CODE_RE = re.compile(r"^[A-Z]{3}(?:[-_][A-Z0-9]{1,8})?$")


def build_approved_custom_currencies(
    config: Optional[Dict[str, Any]],
    audit_logs: Optional[List[Dict[str, str]]] = None,
) -> Dict[str, Dict[str, str]]:
    """
    P1-3: التحقق الصارم من سجل العملات المخصصة المعتمدة (CUSTOM_CURRENCIES أو IMPORT_PROFILE.custom_currencies).
    يرفض أي رمز لا يطابق التنسيق المعياري، أو يتصادم مع العملات القياسية، أو يفتقر لاسم العرض/المعتمد/السبب.
    """
    if not config:
        return {}
    raw_sources: List[Dict[str, Any]] = []
    if isinstance(config.get("CUSTOM_CURRENCIES"), dict):
        raw_sources.append(config["CUSTOM_CURRENCIES"])
    prof = config.get("IMPORT_PROFILE") or {}
    if isinstance(prof.get("custom_currencies"), dict):
        raw_sources.append(prof["custom_currencies"])

    approved: Dict[str, Dict[str, str]] = {}
    for src_map in raw_sources:
        for raw_code, meta in src_map.items():
            code = str(raw_code).strip().upper()
            if not CUSTOM_CURRENCY_CODE_RE.fullmatch(code):
                raise ValueError(f"رمز العملة المخصصة '{raw_code}' غير صالح الصيغة (المتوقع مثل USD-NEW أو USN).")
            if code in STANDARD_CURRENCY_CODES:
                raise ValueError(f"رمز العملة المخصصة '{code}' يتصادم مع عملة قياسية قائمة.")
            if code in approved:
                raise ValueError(f"تكرار تعريف العملة المخصصة '{code}'.")
            if not isinstance(meta, dict):
                raise ValueError(f"تعريف العملة المخصصة '{code}' يجب أن يكون قاموساً يحتوي display_name وapproved_by وreason.")
            display_name = str(meta.get("display_name", "")).strip()
            approved_by = str(meta.get("approved_by", "")).strip()
            reason = str(meta.get("reason", "")).strip()
            if not display_name or not approved_by or not reason:
                raise ValueError(
                    f"العملة المخصصة '{code}' تتطلب تحديد display_name وapproved_by وreason غير فارغة."
                )
            approved[code] = {
                "code": code,
                "display_name": display_name,
                "approved_by": approved_by,
                "reason": reason,
                "approved_at": str(meta.get("approved_at", "")).strip(),
            }
            if audit_logs is not None:
                audit_logs.append({
                    "المصدر": f"عملة مخصصة ({code})",
                    "النوع": "تسجيل عملة مخصصة معتمدة",
                    "التفاصيل": f"الاسم={display_name} | المعتمد={approved_by} | السبب={reason}",
                })
    return approved

_PUNCT_ONLY_RE = re.compile(r"^[\s\-\._/\\*#@!?:;,+=~`^|()\[\]{}]+$")
_BOUNDED_ISO_CODES = ["YER", "SAR", "USD", "AED", "OMR", "EUR", "GBP", "KWD", "QAR", "BHD", "EGP"]
_BOUNDED_ARABIC_PHRASES: List[Tuple[str, str]] = [
    ("دولار امريكي قديم", "USD-OLD"), ("دولار قديم", "USD-OLD"),
    ("ريال يمني", "YER"), ("ريال سعودي", "SAR"), ("ريال عماني", "OMR"),
    ("درهم اماراتي", "AED"), ("دولار امريكي", "USD"),
    ("دينار كويتي", "KWD"), ("ريال قطري", "QAR"), ("دينار بحريني", "BHD"), ("جنيه مصري", "EGP"),
]


@dataclass
class CurrencyResult:
    code: str
    status: str  # "ok" | "inferred" | "missing" | "unknown" | "conflict" | "ambiguous"
    warning: str = ""


def _detect_currency_from_text(text: Any, allow_substring_phrases: bool = False) -> Tuple[Optional[str], bool]:
    if text is None or isinstance(text, UncachedFormulaCell) or (isinstance(text, float) and pd.isna(text)):
        return None, False
    raw = re.sub(r"[\u200e\u200f\u202a-\u202e\ufeff]", "", str(text)).strip()
    if not raw or raw.lower() in ("nan", "none"):
        return None, False
    if _PUNCT_ONLY_RE.match(raw):
        return None, False

    upper = re.sub(r"\s+", " ", raw).upper()
    if upper in EXACT_SYMBOL_AND_CODE_CURRENCIES:
        return EXACT_SYMBOL_AND_CODE_CURRENCIES[upper], False
    if raw in EXACT_SYMBOL_AND_CODE_CURRENCIES:
        return EXACT_SYMBOL_AND_CODE_CURRENCIES[raw], False

    norm = normalize_arabic(raw)
    if norm and norm in ARABIC_EXACT_CURRENCIES:
        return ARABIC_EXACT_CURRENCIES[norm], False

    if not allow_substring_phrases:
        return None, False

    found: Set[str] = set()
    work_up = upper
    old_pat = re.compile(r"(?<![A-Z0-9_-])(?:USD[-_]OLD|\$\$-OLD|\$-OLD)(?![A-Z0-9_-])")
    if old_pat.search(work_up):
        found.add("USD-OLD")
        work_up = old_pat.sub(" ", work_up)

    for code in _BOUNDED_ISO_CODES:
        if re.search(rf"(?<![A-Z0-9_-]){code}(?![A-Z0-9_-])", work_up):
            found.add(code)

    work_norm = f" {norm} "
    for phrase, code in _BOUNDED_ARABIC_PHRASES:
        tok = f" {phrase} "
        if tok in work_norm:
            found.add(code)
            work_norm = work_norm.replace(tok, " ")

    if len(found) == 1:
        return next(iter(found)), False
    if len(found) > 1:
        return None, True
    return None, False


def normalize_currency(
    raw_val: Any,
    fallback_text: str = "",
    allow_filename_inference: bool = False,
    approved_custom_currencies: Optional[Set[str]] = None,
) -> CurrencyResult:
    if isinstance(raw_val, UncachedFormulaCell):
        return CurrencyResult(UNKNOWN_CURRENCY, "unknown", f"صيغة Excel غير محسوبة في خلية العملة: {raw_val.formula}")

    raw_str = "" if (raw_val is None or (isinstance(raw_val, float) and pd.isna(raw_val))) else str(raw_val).strip()
    cell_empty = (not raw_str) or raw_str.lower() in ("nan", "none")

    cell_code, cell_ambig = _detect_currency_from_text(raw_val, allow_substring_phrases=False)
    if not cell_code and not cell_ambig and not cell_empty and approved_custom_currencies:
        upper_key = re.sub(r"\s+", " ", raw_str).upper()
        if upper_key in approved_custom_currencies:
            cell_code = upper_key
    hint_code, hint_ambig = (
        _detect_currency_from_text(fallback_text, allow_substring_phrases=True)
        if (allow_filename_inference and fallback_text)
        else (None, False)
    )

    if cell_ambig:
        return CurrencyResult(UNKNOWN_CURRENCY, "ambiguous", f"عملة الخلية ملتبسة: '{raw_str}'")
    if cell_code:
        if allow_filename_inference and hint_code and hint_code != cell_code:
            return CurrencyResult(UNKNOWN_CURRENCY, "conflict", f"تعارض العملة بين الخلية ({cell_code}) والمصدر ({hint_code})")
        return CurrencyResult(cell_code, "ok", "")
    if not cell_empty:
        return CurrencyResult(UNKNOWN_CURRENCY, "unknown", f"عملة غير معروفة في الخلية: '{raw_str}'")

    if allow_filename_inference:
        if hint_ambig:
            return CurrencyResult(UNKNOWN_CURRENCY, "ambiguous", f"تعذر استنتاج عملة وحيدة من المصدر: '{fallback_text}'")
        if hint_code:
            return CurrencyResult(hint_code, "inferred", f"تم استنتاج العملة ({hint_code}) من اسم الملف/الورقة")

    return CurrencyResult(UNKNOWN_CURRENCY, "missing", "العملة مفقودة في المصدر — تمنع الاعتماد النهائي")


# ==============================================================================
# 5. تحليل الأرقام بدقة Decimal مع رفض صيغ Excel غير المحسوبة (P0-1)
# ==============================================================================
@dataclass
class ParseAmountResult:
    value: Optional[Decimal]
    status: str  # "ok" | "blank_zero" | "ambiguous" | "invalid" | "uncached_formula"
    warning: str = ""


def _is_cell_blank(val: Any) -> bool:
    if isinstance(val, UncachedFormulaCell):
        return False
    if val is None or (isinstance(val, float) and pd.isna(val)):
        return True
    s = re.sub(r"[\u200e\u200f\u202a-\u202e\ufeff]", "", str(val)).strip()
    return (not s) or s.lower() in ("nan", "none")


def parse_number(
    raw_val: Any,
    policy: str = "auto_strict",
    allow_dash_as_zero: bool = True,
    single_sep_3digits_policy: str = "ambiguous",
    allow_currency_symbol: bool = False,
) -> ParseAmountResult:
    if policy not in ("dot", "comma", "auto_strict"):
        raise ValueError(f"سياسة تنسيق الأرقام غير صالحة: {policy}")
    if single_sep_3digits_policy not in ("ambiguous", "us_dot_decimal", "eu_comma_decimal"):
        raise ValueError(f"سياسة الفاصل المفرد بثلاث خانات غير صالحة: {single_sep_3digits_policy}")

    # P0-1: صيغة Excel بدون قيمة مخزنة لا تتحول إلى صفر أبداً
    if isinstance(raw_val, UncachedFormulaCell):
        return ParseAmountResult(
            None,
            "uncached_formula",
            f"صيغة Excel غير محسوبة (بدون cached value): '{raw_val.formula}' — يمنع تحويلها إلى صفر",
        )

    if raw_val is None or (isinstance(raw_val, float) and pd.isna(raw_val)):
        return ParseAmountResult(Decimal("0.00"), "blank_zero", "")
    if isinstance(raw_val, Decimal):
        if raw_val.is_nan() or raw_val.is_infinite():
            return ParseAmountResult(None, "invalid", f"قيمة Decimal غير صالحة: {raw_val}")
        return ParseAmountResult(raw_val, "ok", "")
    if isinstance(raw_val, bool):
        return ParseAmountResult(None, "invalid", f"قيمة منطقية في حقل مالي: {raw_val}")
    if isinstance(raw_val, int):
        return ParseAmountResult(Decimal(raw_val), "ok", "")
    if isinstance(raw_val, float):
        if pd.isna(raw_val) or raw_val in (float("inf"), float("-inf")):
            return ParseAmountResult(None, "invalid", f"قيمة عائمة غير صالحة: {raw_val}")
        return ParseAmountResult(Decimal(str(raw_val)), "ok", "")

    orig = str(raw_val)
    s = re.sub(r"[\u200e\u200f\u202a-\u202e\ufeff]", "", orig).strip()
    if not s or s.lower() in ("nan", "none"):
        return ParseAmountResult(Decimal("0.00"), "blank_zero", "")
    if s.startswith("="):
        return ParseAmountResult(
            None,
            "uncached_formula",
            f"صيغة Excel نصية غير محسوبة: '{orig}' — لا يُسمح بتقييمها يدوياً أو تحويلها إلى صفر",
        )
    if s in ("-", "--", "—", "–"):
        if allow_dash_as_zero:
            return ParseAmountResult(Decimal("0.00"), "blank_zero", "")
        return ParseAmountResult(None, "invalid", f"الشرطة '{orig}' غير مصرح بتحويلها إلى صفر")

    warn_msg = ""
    if allow_currency_symbol:
        sym_match = re.match(r"^([$€£])\s*(.+)$", s) or re.match(r"^(.+?)\s*([$€£])$", s)
        if sym_match:
            if sym_match.group(1) in ("$", "€", "£"):
                stripped_sym, s = sym_match.group(1), sym_match.group(2).strip()
            else:
                s, stripped_sym = sym_match.group(1).strip(), sym_match.group(2)
            warn_msg = f"تمت إزالة رمز العملة '{stripped_sym}' وفق السياسة المعلنة"

    has_arabic_dec = "٫" in s
    s = s.translate(ARABIC_TO_WESTERN_DIGITS)
    if has_arabic_dec:
        s = s.replace("٬", ",").replace("٫", ".")
        eff_policy = "dot"
    else:
        s = s.replace("٬", ",")
        eff_policy = policy

    negative = False
    if s.startswith("(") and s.endswith(")"):
        negative = True
        s = s[1:-1].strip()
    elif s.startswith("-"):
        negative = True
        s = s[1:].strip()
    elif s.endswith("-"):
        negative = True
        s = s[:-1].strip()
    elif s.startswith("+"):
        s = s[1:].strip()

    if not s or not re.fullmatch(r"[0-9.,]+", s) or not re.search(r"\d", s):
        return ParseAmountResult(None, "invalid", f"نص غير رقمي صالح: '{orig}'")

    clean_str: Optional[str] = None
    if eff_policy == "dot":
        if re.fullmatch(r"\d+(?:\.\d+)?", s) or re.fullmatch(r"\.\d+", s):
            clean_str = s
        elif re.fullmatch(r"\d{1,3}(?:,\d{3})+(?:\.\d+)?", s):
            clean_str = s.replace(",", "")
        else:
            return ParseAmountResult(None, "invalid", f"رقم غير متوافق مع سياسة النقطة العشرية: '{orig}'")
    elif eff_policy == "comma":
        if re.fullmatch(r"\d+(?:,\d+)?", s) or re.fullmatch(r",\d+", s):
            clean_str = s.replace(",", ".")
        elif re.fullmatch(r"\d{1,3}(?:\.\d{3})+(?:,\d+)?", s):
            clean_str = s.replace(".", "").replace(",", ".")
        else:
            return ParseAmountResult(None, "invalid", f"رقم غير متوافق مع سياسة الفاصلة العشرية: '{orig}'")
    else:  # auto_strict
        has_dot, has_comma = ("." in s), ("," in s)
        if has_dot and has_comma:
            if s.rfind(".") > s.rfind(",") and re.fullmatch(r"\d{1,3}(?:,\d{3})+\.\d+", s):
                clean_str = s.replace(",", "")
            elif s.rfind(",") > s.rfind(".") and re.fullmatch(r"\d{1,3}(?:\.\d{3})+,\d+", s):
                clean_str = s.replace(".", "").replace(",", ".")
            else:
                return ParseAmountResult(None, "invalid", f"تنسيق فواصل مشوّه أو متعارض: '{orig}'")
        elif has_comma:
            if re.fullmatch(r"\d{1,3}(?:,\d{3}){2,}", s):
                clean_str = s.replace(",", "")
            elif re.fullmatch(r"\d+,\d{1,2}", s):
                return ParseAmountResult(None, "ambiguous", f"قيمة ملتبسة '{orig}' في auto_strict")
            elif re.fullmatch(r"[1-9]\d{0,2},\d{3}", s):
                if single_sep_3digits_policy == "us_dot_decimal":
                    clean_str = s.replace(",", "")
                elif single_sep_3digits_policy == "eu_comma_decimal":
                    clean_str = s.replace(",", ".")
                else:
                    return ParseAmountResult(None, "ambiguous", f"قيمة ذات فاصل مفرد وثلاث خانات '{orig}' ملتبسة في auto_strict")
            else:
                return ParseAmountResult(None, "invalid", f"تنسيق فاصلة غير صالح: '{orig}'")
        elif has_dot:
            if re.fullmatch(r"0\.\d+", s) or re.fullmatch(r"\.\d+", s) or re.fullmatch(r"\d+\.\d{1,2}", s) or re.fullmatch(r"\d+\.\d{4,}", s):
                clean_str = s
            elif re.fullmatch(r"[1-9]\d{0,2}\.\d{3}", s):
                if single_sep_3digits_policy == "us_dot_decimal":
                    clean_str = s
                elif single_sep_3digits_policy == "eu_comma_decimal":
                    clean_str = s.replace(".", "")
                else:
                    return ParseAmountResult(None, "ambiguous", f"قيمة ذات نقطة مفردة وثلاث خانات '{orig}' ملتبسة في auto_strict")
            elif re.fullmatch(r"\d{4,}\.\d{3}", s):
                clean_str = s
            elif re.fullmatch(r"\d{1,3}(?:\.\d{3}){2,}", s):
                clean_str = s.replace(".", "")
            else:
                return ParseAmountResult(None, "invalid", f"رقم مشوّه يحتوي نقاطاً متعددة: '{orig}'")
        else:
            clean_str = s

    try:
        dec = Decimal(clean_str)
        return ParseAmountResult(-dec if negative else dec, "ok", warn_msg)
    except InvalidOperation:
        return ParseAmountResult(None, "invalid", f"تعذر تحويل القيمة إلى Decimal: '{orig}'")


def clean_code(val: Any) -> str:
    if val is None or isinstance(val, UncachedFormulaCell) or (isinstance(val, float) and pd.isna(val)):
        return ""
    s = str(val).translate(ARABIC_TO_WESTERN_DIGITS).strip()
    if re.fullmatch(r"\d+\.0+", s):
        s = s.split(".")[0]
    s = re.sub(r"\s+", "", s)
    return "" if s.lower() in ("nan", "none", "-") else s


def is_total_row(code_str: str, name_str: str) -> bool:
    if not code_str and not name_str:
        return False
    for pat in TOTAL_ROW_PATTERNS:
        if re.search(pat, name_str or "", flags=re.IGNORECASE) or re.search(pat, code_str or "", flags=re.IGNORECASE):
            return True
    return False


def _format_raw_cell(val: Any) -> Any:
    if isinstance(val, UncachedFormulaCell):
        return str(val)
    if val is None or (isinstance(val, float) and pd.isna(val)):
        return ""
    return val


# ==============================================================================
# 6. نماذج البيانات والمحاسبة الصفّية
# ==============================================================================
@dataclass
class RowAccounting:
    post_header_rows: int = 0
    valid_rows: int = 0
    exception_rows: int = 0
    excluded_total_rows: int = 0
    blank_rows: int = 0
    classified_other_rows: int = 0

    @property
    def verified(self) -> bool:
        return self.post_header_rows == (
            self.valid_rows
            + self.exception_rows
            + self.excluded_total_rows
            + self.blank_rows
            + self.classified_other_rows
        )


@dataclass
class SheetImportResult:
    side: str
    source_file: str
    source_sheet: str
    status: str  # "ingested" | "empty_sheet" | "header_only" | "header_not_found" | "header_ambiguous"
    total_non_empty_rows: int
    ingested_valid_rows: int
    exception_rows: int
    blocking: bool
    reason: str = ""
    row_accounting: RowAccounting = field(default_factory=RowAccounting)


@dataclass
class SourceRecord:
    record_id: str
    side: str
    source_file: str
    source_sheet: str
    source_row: int
    company_id: str = ""
    company_name: str = ""
    branch_id: str = ""
    branch_name: str = ""
    category_raw: str = ""
    category: str = ""
    currency_raw: Any = None
    currency_code: str = UNKNOWN_CURRENCY
    currency_status: str = "ok"
    account_level: str = "unknown"  # "main" | "analytic" | "standalone" | "unknown"
    main_account_code: str = ""
    main_account_name: str = ""
    analytic_code: str = ""
    analytic_name: str = ""
    account_code: str = ""
    account_name: str = ""
    norm_name: str = ""
    debit_raw: Any = None
    credit_raw: Any = None
    balance_raw: Any = None
    debit_decimal: Decimal = Decimal("0.00")
    credit_decimal: Decimal = Decimal("0.00")
    net_decimal: Decimal = Decimal("0.00")
    has_gross_dc: bool = True
    is_control_row: bool = False
    is_valid: bool = True
    has_formula_source: bool = False
    formula_sources: Dict[str, str] = field(default_factory=dict)
    company_source: str = "missing"
    branch_source: str = "missing"
    category_source: str = "missing"
    level_source: str = "missing"
    currency_source: str = "missing"
    control_status: str = "نشط"
    import_warnings: List[str] = field(default_factory=list)
    source_identity_key: str = ""

    @property
    def effective_code(self) -> str:
        return self.analytic_code or self.account_code or self.main_account_code

    @property
    def effective_name(self) -> str:
        return self.analytic_name or self.account_name or self.main_account_name or self.effective_code


@dataclass
class ConsolidatedAccount:
    account_uid: str
    side: str
    company_id: str
    company_name: str
    branch_id: str
    branch_name: str
    category: str
    category_raw: str
    currency_code: str
    currency_status: str
    account_level: str
    main_account_code: str
    main_account_name: str
    analytic_code: str
    analytic_name: str
    account_code: str
    account_name: str
    norm_name: str
    debit_decimal: Decimal
    credit_decimal: Decimal
    net_decimal: Decimal
    has_gross_dc: bool
    source_record_ids: List[str]
    source_refs: List[str]
    identity_key: str

    @property
    def effective_code(self) -> str:
        return self.analytic_code or self.account_code or self.main_account_code

    @property
    def effective_name(self) -> str:
        return self.analytic_name or self.account_name or self.main_account_name or self.effective_code


@dataclass
class ReconciliationRow:
    category: str
    region: str
    currency: str
    p1_no: str
    p1_name: str
    p1_debit: Decimal
    p1_credit: Decimal
    p2_no: str
    p2_name: str
    p2_debit: Decimal
    p2_credit: Decimal
    diff_debit: Optional[Decimal]
    diff_credit: Optional[Decimal]
    diff_net: Optional[Decimal]
    status: str
    classification: str
    note: str
    p1_record_ids: List[str] = field(default_factory=list)
    p2_record_ids: List[str] = field(default_factory=list)
    p1_sources: str = ""
    p2_sources: str = ""
    review_group_id: str = ""
    match_key_used: str = ""
    name_compatibility: str = ""
    scope_compatibility: str = ""
    decision_mode: str = ""
    search_completed: str = "نعم"


@dataclass
class ReviewGroup:
    group_id: str
    currency: str
    reason: str
    stage: str
    p1_accounts: List[ConsolidatedAccount]
    p2_accounts: List[ConsolidatedAccount]
    details: str


@dataclass
class RejectedCandidate:
    """سجل ربط تشخيصي لحسابين متشابهين رُفض ربطهما بسبب تعارض النطاق (P0-2)."""
    rejection_id: str
    conflict_type: str
    match_signal: str
    reason: str
    name_similarity: float
    p1_account: ConsolidatedAccount
    p2_account: ConsolidatedAccount


@dataclass
class IncompleteSearchRecord:
    """توثيق موحد وفريد لحساب لم يكتمل فحص جميع مرشحيه بسبب حدود الفهرسة أو التجميع (P1)."""
    side: str
    account_uid: str
    currency: str
    account_code: str
    account_name: str
    scanned_candidates: int
    unscanned_candidates: int
    total_candidates: int
    reason: str
    source_ref: str
    review_group_id: str = ""
    current_disposition: str = ""


# ==============================================================================
# 7. المقارنة المالية المستقلة (مدين + دائن + صافي)
# ==============================================================================
@dataclass
class FinancialComparison:
    diff_debit: Decimal
    diff_credit: Decimal
    diff_net: Decimal
    outcome: str  # "exact_match" | "net_equal_dc_mismatch" | "balance_diff"


def compare_financials(
    d1: Decimal, c1: Decimal, d2: Decimal, c2: Decimal, mirror_mode: bool, tol: Decimal
) -> FinancialComparison:
    if mirror_mode:
        raw_dd, raw_dc, raw_dn = d1 - c2, c1 - d2, (d1 - c1) - (c2 - d2)
    else:
        raw_dd, raw_dc, raw_dn = d1 - d2, c1 - c2, (d1 - c1) - (d2 - c2)

    dd = Decimal("0.00") if abs(raw_dd) <= tol else raw_dd
    dc = Decimal("0.00") if abs(raw_dc) <= tol else raw_dc
    dn = Decimal("0.00") if abs(raw_dn) <= tol else raw_dn

    if dd == 0 and dc == 0:
        outcome = "exact_match"
    elif dn == 0:
        outcome = "net_equal_dc_mismatch"
    else:
        outcome = "balance_diff"
    return FinancialComparison(diff_debit=dd, diff_credit=dc, diff_net=dn, outcome=outcome)


# ==============================================================================
# 8. حارس الفئة والنطاق المركزي — إصلاح P1-2
# ==============================================================================
CATEGORY_CANONICAL_MAP: Dict[str, str] = {
    "عملاء": "عملاء", "العملاء": "عملاء", "ذمم عملاء": "عملاء", "مدينون": "عملاء",
    "customers": "عملاء", "receivables": "عملاء",
    "ذمم مدينه": "ذمم مدينة", "ذمم مدينه اخري": "ذمم مدينة",
    "موردين": "موردين", "موردون": "موردين", "الموردين": "موردين", "الموردون": "موردين",
    "ذمم موردين": "موردين", "دائنون": "موردين", "suppliers": "موردين", "vendors": "موردين", "payables": "موردين",
    "الصناديق والبنوك والمخازن": "الصناديق والبنوك والمخازن",
    "صناديق وبنوك": "نقدية وبنوك", "الصناديق والبنوك": "نقدية وبنوك", "بنوك": "نقدية وبنوك",
    "صناديق": "نقدية وبنوك", "نقديه": "نقدية وبنوك", "cash": "نقدية وبنوك", "banks": "نقدية وبنوك",
    "مخازن": "مخزون", "مخزون": "مخزون", "المخازن": "مخزون", "inventory": "مخزون",
    "اصول ثابته": "أصول ثابتة", "الاصول الثابته": "أصول ثابتة", "معدات": "أصول ثابتة", "fixed assets": "أصول ثابتة",
    "مصروفات": "مصروفات", "مصاريف": "مصروفات", "expenses": "مصروفات",
    "ايرادات": "إيرادات", "مبيعات": "إيرادات", "revenues": "إيرادات",
}


def canonicalize_category(raw_cat: Any) -> str:
    if raw_cat is None or isinstance(raw_cat, UncachedFormulaCell) or (isinstance(raw_cat, float) and pd.isna(raw_cat)):
        return ""
    norm = normalize_arabic(raw_cat)
    return CATEGORY_CANONICAL_MAP.get(norm, norm) if norm else ""


class ScopeAndCategoryGuard:
    """حارس مركزي يمنع الاعتماد الآلي عند تعارض أو نقص الشركة/الفرع/الفئة/المستوى."""

    def __init__(self, config: Dict[str, Any]):
        self.allow_cross_branch = bool(config.get("ALLOW_CROSS_BRANCH_MATCH", False))
        self.allow_one_sided_missing_branch = bool(config.get("ALLOW_ONE_SIDED_MISSING_BRANCH", False))
        self.allow_level_mismatch = bool(config.get("ALLOW_LEVEL_MISMATCH_MATCH", False))
        self.allow_without_company = bool(config.get("ALLOW_AUTO_MATCH_WITHOUT_COMPANY", False))
        self.allow_without_branch = bool(config.get("ALLOW_AUTO_MATCH_WITHOUT_BRANCH", False))
        self.allow_without_category = bool(config.get("ALLOW_AUTO_MATCH_WITHOUT_CATEGORY", False))
        self.allow_unknown_level = bool(config.get("ALLOW_AUTO_MATCH_UNKNOWN_LEVEL", False))
        self.reclass_rules: List[Dict[str, str]] = []
        for r in config.get("ALLOWED_RECLASSIFICATIONS", []):
            self.reclass_rules.append({
                "from": canonicalize_category(r.get("from_category", "")),
                "to": canonicalize_category(r.get("to_category", "")),
                "company": normalize_arabic(r.get("company", "")),
                "reason": str(r.get("reason", "إعادة تصنيف مصرح بها")),
            })

    def check_pair(
        self,
        a1: ConsolidatedAccount,
        a2: ConsolidatedAccount,
        *,
        allow_rule_cross_branch: bool = False,
        allow_rule_cross_company: bool = False,
    ) -> Tuple[bool, bool, str]:
        """
        يعيد: (is_compatible_for_auto, is_reviewable_conflict, reason).
        - allow_rule_cross_branch وallow_rule_cross_company استثناءات محصورة بقاعدة ربط معتمدة
          فقط (company_wide أو branch_global) ولا تعدّل الحارس العام أبداً (P1-1).
        """
        # 1. العملة (مانع مطلق لا يُتجاوز أبداً)
        if a1.currency_code != a2.currency_code or a1.currency_code == UNKNOWN_CURRENCY:
            return False, False, f"تعارض أو عدم تحديد العملة ({a1.currency_code} ≠ {a2.currency_code})"

        approved_override_notes: List[str] = []

        # 2. الشركة: اختلاف معروف = مانع صلب ما لم يُصرّح بتجاوزه ضمن قاعدة branch_global معتمدة فقط
        if a1.company_id and a2.company_id and a1.company_id != a2.company_id:
            if not allow_rule_cross_company:
                return False, False, f"تعارض الشركة ({a1.company_name} ≠ {a2.company_name})"
            approved_override_notes.append(
                f"تجاوز اختلاف الشركة ضمن قاعدة branch_global معتمدة ({a1.company_name} ↔ {a2.company_name})"
            )

        # 3. الفرع/الإقليم: فصل تام بين اختلاف فرعين معروفين وبين غياب الفرع
        if a1.branch_id and a2.branch_id and a1.branch_id != a2.branch_id:
            if not (self.allow_cross_branch or allow_rule_cross_branch):
                return False, False, f"تعارض الفرع/الإقليم ({a1.branch_name} ≠ {a2.branch_name})"
            if allow_rule_cross_branch and not self.allow_cross_branch:
                approved_override_notes.append(
                    f"تجاوز اختلاف الفرع ضمن قاعدة company_wide معتمدة ({a1.branch_name} ↔ {a2.branch_name})"
                )

        review_reasons: List[str] = []

        # نقص الشركة في أحد الطرفين أو كليهما
        if bool(a1.company_id) != bool(a2.company_id):
            review_reasons.append(f"نقص بيانات الشركة في أحد الطرفين ({a1.company_name or 'مفقود'} مقابل {a2.company_name or 'مفقود'})")
        elif not a1.company_id and not a2.company_id and not self.allow_without_company:
            review_reasons.append("بيانات الشركة مفقودة في الطرفين — يتطلب مراجعة أو تفعيل ALLOW_AUTO_MATCH_WITHOUT_COMPANY")

        # P1-1: غياب الفرع يُفحص باستقلال تام عن ALLOW_CROSS_BRANCH_MATCH
        if bool(a1.branch_id) != bool(a2.branch_id):
            if not self.allow_one_sided_missing_branch:
                review_reasons.append(
                    f"نقص بيانات الفرع/الإقليم في أحد الطرفين ({a1.branch_name or 'مفقود'} مقابل {a2.branch_name or 'مفقود'})"
                )
        elif not a1.branch_id and not a2.branch_id:
            if not self.allow_without_branch:
                review_reasons.append(
                    "بيانات الفرع/الإقليم مفقودة في الطرفين — يتطلب مراجعة أو تفعيل ALLOW_AUTO_MATCH_WITHOUT_BRANCH"
                )

        # 4. مستوى الحساب
        if a1.account_level == "unknown" or a2.account_level == "unknown":
            if not self.allow_unknown_level:
                review_reasons.append(
                    f"مستوى الحساب غير محدد ({a1.account_level} مقابل {a2.account_level}) — يتطلب مراجعة أو سياسة صريحة"
                )
        elif not self.allow_level_mismatch and a1.account_level != a2.account_level:
            review_reasons.append(f"اختلاف مستوى الحساب ({a1.account_level} ≠ {a2.account_level})")

        # 5. الفئة المحاسبية
        c1, c2 = a1.category, a2.category
        reclass_note = ""
        if not c1 and not c2:
            if not self.allow_without_category:
                review_reasons.append("الفئة المحاسبية مفقودة في الطرفين — يتطلب مراجعة أو سياسة صريحة")
        elif bool(c1) != bool(c2):
            review_reasons.append(f"نقص بيانات الفئة المحاسبية في أحد الطرفين ({c1 or 'مفقود'} مقابل {c2 or 'مفقود'})")
        elif c1 != c2:
            matched_reclass = None
            for rule in self.reclass_rules:
                company_ok = (not rule["company"]) or (rule["company"] == a1.company_id)
                if company_ok and rule["from"] == c1 and rule["to"] == c2:
                    matched_reclass = rule
                    break
            if matched_reclass:
                reclass_note = f"إعادة تصنيف مصرح بها ({c1} -> {c2}): {matched_reclass['reason']}"
            else:
                review_reasons.append(f"تعارض الفئة المحاسبية ({c1} ≠ {c2}) — يمنع الاعتماد الآلي")

        if review_reasons:
            return False, True, "؛ ".join(review_reasons)
        if reclass_note:
            approved_override_notes.append(reclass_note)
        return True, False, "؛ ".join(approved_override_notes)


# ==============================================================================
# 9. قراءة Excel المزدوجة (data_only=True و False) واكتشاف الأعمدة — إصلاح P0-1
# ==============================================================================
EXACT_COLUMN_KEYWORDS: Dict[str, List[str]] = {
    "main_account_code": ["رقم الحساب الرئيسي", "كود الحساب الرئيسي", "رمز الرئيسي", "الحساب الرئيسي رقم", "main account code", "main account no"],
    "main_account_name": ["اسم الحساب الرئيسي", "الحساب الرئيسي", "main account name", "main account"],
    "analytic_code": ["رقم التحليلي", "كود التحليلي", "رقم الحساب التحليلي", "رقم الحساب الفرعي", "كود الفرعي", "analytic code", "sub account code", "sub account no"],
    "analytic_name": ["اسم التحليلي", "الحساب التحليلي", "اسم الحساب التحليلي", "اسم الحساب الفرعي", "analytic name", "sub account name"],
    "account_code": ["رقم الحساب", "كود الحساب", "رمز الحساب", "account no", "account code", "acct code", "acc no"],
    "account_name": ["اسم الحساب", "الحساب", "البيان", "الوصف", "account name", "description"],
    "opening_debit": ["مدين افتتاحي", "افتتاحي مدين", "رصيد اول المده مدين", "opening debit"],
    "opening_credit": ["دائن افتتاحي", "افتتاحي دائن", "رصيد اول المده دائن", "opening credit"],
    "opening_balance": ["رصيد افتتاحي", "اول المده", "opening balance"],
    "movement_debit": ["حركه مدينه", "حركه مدين", "مجموع مدين", "movement debit", "period debit"],
    "movement_credit": ["حركه دائنه", "حركه دائن", "مجموع دائن", "movement credit", "period credit"],
    "closing_debit": ["رصيد ختامي مدين", "ختامي مدين", "مدين ختامي", "الرصيد المدين", "رصيد مدين", "closing debit", "ending debit"],
    "closing_credit": ["رصيد ختامي دائن", "ختامي دائن", "دائن ختامي", "الرصيد الدائن", "رصيد دائن", "closing credit", "ending credit"],
    "closing_balance": ["الرصيد الختامي", "رصيد ختامي", "صافي الرصيد", "closing balance", "ending balance"],
    "debit": ["مدين", "debit", "dr"],
    "credit": ["دائن", "credit", "cr"],
    "balance": ["الرصيد", "رصيد", "المبلغ", "balance", "net", "amount"],
    "currency": ["العمله", "عمله", "currency", "curr", "ccy"],
    "company": ["الشركه", "شركه", "company", "entity"],
    "branch": ["الاقليم", "اقليم", "الفرع", "فرع", "المنطقه", "branch", "region"],
    "category": ["الفئه", "فئه", "التصنيف", "المجموعه", "category", "account class"],
    "level": ["المستوي", "مستوي الحساب", "نوع الحساب", "account level", "level"],
}

ALLOWED_VERTICAL_FILL_HEADERS = {
    "الفئه", "فئه", "التصنيف", "الاقليم", "اقليم", "الفرع", "فرع", "العمله", "عمله", "الشركه", "شركه",
    "category", "region", "branch", "currency", "company",
}


def read_xlsx_sheet_safely(filepath: str, sheet_name: str, audit_logs: List[Dict[str, str]]) -> pd.DataFrame:
    """
    P0-1: فتح المصنف مرتين (data_only=True و data_only=False) بضمان الإغلاق عبر try/finally:
    - إذا احتوت الخلية على صيغة دون cached value -> تُستبدل بـ UncachedFormulaCell(formula) لمنع قراءتها كـ None/صفر.
    - إذا احتوت الصيغة على cached value صالح -> يُستخدم مع حفظ الصيغة في df.attrs["formula_cells"].
    - لا يتم تقييم أي صيغة يدوياً عبر eval أبداً.
    """
    wb_val = openpyxl.load_workbook(filepath, data_only=True)
    wb_frm = openpyxl.load_workbook(filepath, data_only=False)
    try:
        ws_val = wb_val[sheet_name]
        ws_frm = wb_frm[sheet_name]
        merged_ranges = list(ws_val.merged_cells.ranges)

        val_grid = [[cell.value for cell in row] for row in ws_val.iter_rows()]
        frm_grid = [[cell.value for cell in row] for row in ws_frm.iter_rows()]
        if not val_grid and not frm_grid:
            return pd.DataFrame()

        n_rows = max(len(val_grid), len(frm_grid))
        n_cols = max(
            max((len(r) for r in val_grid), default=0),
            max((len(r) for r in frm_grid), default=0),
        )
        grid: List[List[Any]] = []
        formula_cells: Dict[Tuple[int, int], str] = {}

        for r_i in range(n_rows):
            row_out: List[Any] = []
            for c_i in range(n_cols):
                v = val_grid[r_i][c_i] if (r_i < len(val_grid) and c_i < len(val_grid[r_i])) else None
                f_raw = frm_grid[r_i][c_i] if (r_i < len(frm_grid) and c_i < len(frm_grid[r_i])) else None
                formula_str = _extract_formula_text(f_raw)
                if formula_str is not None:
                    formula_cells[(r_i, c_i)] = formula_str
                    if v is None:
                        row_out.append(UncachedFormulaCell(formula=formula_str))
                    else:
                        row_out.append(v)
                else:
                    row_out.append(v)
            grid.append(row_out)

        allowed_cols: Set[int] = set()
        for r_idx in range(min(15, len(grid))):
            for c_idx, val in enumerate(grid[r_idx]):
                if normalize_arabic(val) in ALLOWED_VERTICAL_FILL_HEADERS:
                    allowed_cols.add(c_idx)

        for mrange in merged_ranges:
            min_r, min_c = mrange.min_row - 1, mrange.min_col - 1
            max_r, max_c = mrange.max_row - 1, mrange.max_col - 1
            top_val = grid[min_r][min_c]
            is_vertical_only = (max_r > min_r) and (max_c == min_c)

            audit_logs.append({
                "المصدر": f"{Path(filepath).name} [{sheet_name}]",
                "النوع": "خلية مدمجة",
                "التفاصيل": f"النطاق {mrange.coord} | القيمة: '{top_val}' | عمودي فقط: {is_vertical_only}",
            })

            if is_vertical_only and (min_c in allowed_cols):
                is_numeric_like = isinstance(top_val, (int, float, Decimal, UncachedFormulaCell)) or (
                    isinstance(top_val, str) and bool(re.fullmatch(r"[\d.,\-() ]+", top_val.translate(ARABIC_TO_WESTERN_DIGITS).strip()))
                )
                if not is_numeric_like and top_val is not None:
                    for r in range(min_r, min(max_r + 1, len(grid))):
                        grid[r][min_c] = top_val

        df = pd.DataFrame(grid)
        df.attrs["formula_cells"] = formula_cells
        return df
    finally:
        wb_val.close()
        wb_frm.close()


def _count_non_empty_rows(df: pd.DataFrame) -> int:
    if df.empty:
        return 0
    return sum(1 for _, row in df.iterrows() if any(not _is_cell_blank(v) for v in row.tolist()))


def detect_header_and_map_columns(
    raw_df: pd.DataFrame, target_period: str = "closing"
) -> Tuple[Optional[int], Dict[str, int], Dict[str, Any]]:
    if raw_df.empty or _count_non_empty_rows(raw_df) == 0:
        return None, {}, {"status": "empty_sheet", "error": "الورقة فارغة"}

    max_scan = min(20, len(raw_df))
    best_row_idx: Optional[int] = None
    best_score = -1
    best_mapping: Dict[str, int] = {}
    best_report: Dict[str, Any] = {}

    for r in range(max_scan):
        row_vals = [normalize_arabic(v) for v in raw_df.iloc[r].tolist()]
        prev_vals = [normalize_arabic(v) for v in raw_df.iloc[r - 1].tolist()] if r > 0 else [""] * len(row_vals)

        propagated_prev: List[str] = []
        last_non_empty = ""
        for pv in prev_vals:
            if pv:
                last_non_empty = pv
            propagated_prev.append(last_non_empty)

        col_texts = []
        for idx, val in enumerate(row_vals):
            p_ctx = propagated_prev[idx] if propagated_prev[idx] != val else ""
            combined = f"{p_ctx} {val}".strip() if (p_ctx and val) else val
            col_texts.append((idx, val, combined))

        mapping: Dict[str, int] = {}
        used_cols: Set[int] = set()
        ambiguities: List[str] = []
        field_scores: Dict[str, int] = {}

        field_order = [
            "main_account_code", "main_account_name",
            "analytic_code", "analytic_name",
            "account_code", "account_name",
            "opening_debit", "opening_credit", "opening_balance",
            "movement_debit", "movement_credit",
            "closing_debit", "closing_credit", "closing_balance",
            "debit", "credit", "balance",
            "currency", "company", "branch", "category", "level",
        ]

        for field_name in field_order:
            kws = [normalize_arabic(k) for k in EXACT_COLUMN_KEYWORDS[field_name]]
            candidates: List[Tuple[int, int]] = []
            for idx, val, combined in col_texts:
                if idx in used_cols or not val:
                    continue
                col_best = 0
                for kw in kws:
                    if not kw:
                        continue
                    if val == kw:
                        col_best = max(col_best, 100)
                    elif combined == kw:
                        col_best = max(col_best, 95)
                    elif len(kw.split()) >= 2 and (kw in val or kw in combined):
                        col_best = max(col_best, 85)
                if col_best > 0:
                    candidates.append((col_best, idx))

            if candidates:
                candidates.sort(key=lambda x: x[0], reverse=True)
                if len(candidates) >= 2 and abs(candidates[0][0] - candidates[1][0]) <= 5:
                    if field_name in ("account_code", "account_name", "debit", "credit", "balance",
                                      f"{target_period}_debit", f"{target_period}_credit", f"{target_period}_balance"):
                        ambiguities.append(f"تعارض أعمدة مرشحة للحقل '{field_name}': {[c[1] for c in candidates[:2]]}")
                mapping[field_name] = candidates[0][1]
                used_cols.add(candidates[0][1])
                field_scores[field_name] = candidates[0][0]

        p_deb, p_cred, p_bal = f"{target_period}_debit", f"{target_period}_credit", f"{target_period}_balance"
        active_money: Dict[str, int] = {}
        if p_deb in mapping or p_cred in mapping:
            if p_deb in mapping:
                active_money["active_debit"] = mapping[p_deb]
            if p_cred in mapping:
                active_money["active_credit"] = mapping[p_cred]
        elif p_bal in mapping:
            active_money["active_balance"] = mapping[p_bal]
        else:
            other_periods = any(
                k in mapping for k in ("opening_debit", "opening_credit", "movement_debit", "movement_credit", "closing_debit", "closing_credit")
            )
            if not other_periods:
                if "debit" in mapping:
                    active_money["active_debit"] = mapping["debit"]
                if "credit" in mapping:
                    active_money["active_credit"] = mapping["credit"]
                if "balance" in mapping:
                    active_money["active_balance"] = mapping["balance"]

        has_id = any(k in mapping for k in ("account_code", "account_name", "main_account_code", "analytic_code", "analytic_name"))
        if has_id and active_money:
            total_score = sum(field_scores.values()) + len(active_money) * 50
            if total_score > best_score:
                best_score = total_score
                best_row_idx = r
                best_mapping = {**mapping, **active_money}
                best_report = {
                    "status": "ingested",
                    "header_row": r + 1,
                    "confidence_score": total_score,
                    "field_scores": field_scores,
                    "ambiguities": ambiguities,
                    "target_period": target_period,
                }

    if best_row_idx is None:
        return None, {}, {"status": "header_not_found", "error": "ورقة غير فارغة دون ترويسة محاسبية مطابقة للفترة المطلوبة"}
    if best_report.get("ambiguities"):
        return None, {}, {"status": "header_ambiguous", "error": "التباس في تحديد الأعمدة يتطلب تعييناً صريحاً", "ambiguities": best_report["ambiguities"]}

    return best_row_idx, best_mapping, best_report


# ==============================================================================
# 10. استيعاب جدول/ملفات الطرف مع المحاسبة الصفّية وتوثيق الصيغ (P0-1)
# ==============================================================================
def build_source_identity_key(rec: SourceRecord) -> str:
    return "|".join([
        f"CO:{rec.company_id}",
        f"BR:{rec.branch_id}",
        f"CU:{rec.currency_code}",
        f"CA:{rec.category}",
        f"LV:{rec.account_level}",
        f"MA:{rec.main_account_code}",
        f"AN:{rec.analytic_code}",
        f"AC:{rec.account_code}",
        f"NM:{rec.norm_name if not rec.effective_code else ''}",
    ])


def ingest_dataframe_as_records(
    raw_df: pd.DataFrame,
    side: str,
    source_file: str,
    source_sheet: str,
    config: Dict[str, Any],
    audit_logs: List[Dict[str, str]],
    record_counter_start: int = 1,
    explicit_col_map: Optional[Dict[str, int]] = None,
    explicit_header_row: Optional[int] = None,
) -> Tuple[List[SourceRecord], List[SourceRecord], SheetImportResult, int]:
    non_empty_rows = _count_non_empty_rows(raw_df)
    if non_empty_rows == 0:
        res = SheetImportResult(
            side=side, source_file=source_file, source_sheet=source_sheet,
            status="empty_sheet", total_non_empty_rows=0,
            ingested_valid_rows=0, exception_rows=0, blocking=False,
            reason="ورقة فارغة فعلياً — موثقة دون حجب إذا وُجدت ورقة بيانات ناجحة أخرى للطرف",
        )
        audit_logs.append({"المصدر": f"{side} | {source_file} [{source_sheet}]", "النوع": "ورقة فارغة", "التفاصيل": res.reason})
        return [], [], res, record_counter_start

    if explicit_col_map is not None and explicit_header_row is not None:
        header_idx, col_map = explicit_header_row, explicit_col_map
        detect_report = {"status": "ingested", "mode": "explicit"}
    else:
        header_idx, col_map, detect_report = detect_header_and_map_columns(raw_df, config["TARGET_PERIOD"])

    if header_idx is None:
        st = detect_report.get("status", "header_not_found")
        reason = detect_report.get("error", "تعذر اكتشاف الترويسة")
        if detect_report.get("ambiguities"):
            reason += " | " + "؛ ".join(detect_report["ambiguities"])
        res = SheetImportResult(
            side=side, source_file=source_file, source_sheet=source_sheet,
            status=st, total_non_empty_rows=non_empty_rows,
            ingested_valid_rows=0, exception_rows=non_empty_rows, blocking=True,
            reason=reason,
        )
        audit_logs.append({
            "المصدر": f"{side} | {source_file} [{source_sheet}]",
            "النوع": "استثناء استيراد ورقة — مانع للاعتماد",
            "التفاصيل": f"{st} ({non_empty_rows} صف غير فارغ): {reason}",
        })
        return [], [], res, record_counter_start

    formula_cells: Dict[Tuple[int, int], str] = raw_df.attrs.get("formula_cells", {}) if hasattr(raw_df, "attrs") else {}
    approved_custom_currencies = build_approved_custom_currencies(config, audit_logs=audit_logs)
    approved_currency_codes: Set[str] = set(STANDARD_CURRENCY_CODES) | set(approved_custom_currencies.keys())

    profile: Dict[str, Any] = config.get("IMPORT_PROFILE") or {}
    sheet_cat_map_norm: Dict[str, str] = {
        normalize_arabic(k): str(v) for k, v in (profile.get("sheet_category_map") or {}).items()
    }
    raw_curr_overrides: Dict[str, Any] = {
        str(ck).strip().upper(): cv for ck, cv in (profile.get("currency_overrides") or {}).items()
    }

    valid_records: List[SourceRecord] = []
    exception_records: List[SourceRecord] = []
    fallback_hint = f"{Path(source_file).stem} {source_sheet}"
    counter = record_counter_start
    acct = RowAccounting()

    p_kwargs = {
        "policy": config["NUMBER_FORMAT_POLICY"],
        "allow_dash_as_zero": config["ALLOW_DASH_AS_ZERO"],
        "single_sep_3digits_policy": config["SINGLE_SEP_3DIGITS_POLICY"],
        "allow_currency_symbol": config["ALLOW_CURRENCY_SYMBOL_IN_AMOUNT"],
    }

    for rel_idx in range(header_idx + 1, len(raw_df)):
        acct.post_header_rows += 1
        excel_row_num = rel_idx + 1
        row = raw_df.iloc[rel_idx]
        row_list = row.tolist()

        if all(_is_cell_blank(v) for v in row_list):
            acct.blank_rows += 1
            continue

        def get_cell(fname: str) -> Any:
            idx = col_map.get(fname)
            return row.iloc[idx] if (idx is not None and idx < len(row)) else None

        def get_formula(fname: str) -> Optional[str]:
            idx = col_map.get(fname)
            if idx is None:
                return None
            return formula_cells.get((rel_idx, idx))

        def get_col_coord(fname: str) -> str:
            idx = col_map.get(fname)
            return f"{get_column_letter(idx + 1)}{excel_row_num}" if idx is not None else "?"

        def clean_str_field(fname: str) -> str:
            v = get_cell(fname)
            if isinstance(v, UncachedFormulaCell) or _is_cell_blank(v):
                return ""
            return str(v).strip()

        main_code = clean_code(get_cell("main_account_code"))
        main_name = clean_str_field("main_account_name")
        ana_code = clean_code(get_cell("analytic_code"))
        ana_name = clean_str_field("analytic_name")
        acc_code = clean_code(get_cell("account_code"))
        acc_name = clean_str_field("account_name")

        eff_code = ana_code or acc_code or main_code
        eff_name = ana_name or acc_name or main_name

        if is_total_row(eff_code, eff_name):
            acct.excluded_total_rows += 1
            audit_logs.append({
                "المصدر": f"{side} | {source_file} [{source_sheet}:صف {excel_row_num}]",
                "النوع": "تجاهل صف إجمالي",
                "التفاصيل": f"تم استبعاد صف الإجمالي الموثق: '{eff_code} {eff_name}'",
            })
            continue

        deb_raw = get_cell("active_debit")
        cred_raw = get_cell("active_credit")
        bal_raw = get_cell("active_balance")
        has_dc_cols = ("active_debit" in col_map) or ("active_credit" in col_map)
        any_money_cell_filled = any(not _is_cell_blank(x) for x in (deb_raw, cred_raw, bal_raw))

        warnings: List[str] = []
        formula_sources: Dict[str, str] = {}
        is_valid = True
        debit_dec = Decimal("0.00")
        credit_dec = Decimal("0.00")
        has_gross = False
        money_parse_failed = False

        # P0-3: فحص UncachedFormulaCell صراحةً في جميع حقول الهوية والنطاق قبل تطبيق IMPORT_PROFILE
        uncached_meta_fields: Set[str] = set()
        all_meta_and_id_fields = (
            "company", "branch", "category", "level", "currency",
            "account_code", "account_name",
            "main_account_code", "main_account_name",
            "analytic_code", "analytic_name",
        )
        for m_field in all_meta_and_id_fields:
            m_cell = get_cell(m_field)
            m_frm = get_formula(m_field)
            if isinstance(m_cell, UncachedFormulaCell):
                is_valid = False
                uncached_meta_fields.add(m_field)
                formula_sources[m_field] = m_cell.formula
                warnings.append(
                    f"صيغة غير محسوبة في الحقل '{m_field}' ({source_file} | {source_sheet} | خلية {get_col_coord(m_field)}): "
                    f"{m_cell.formula} — يمنع استبدالها بقيمة افتراضية"
                )
            elif m_frm:
                formula_sources[m_field] = m_frm

        if has_dc_cols:
            has_gross = True
            d_res = parse_number(deb_raw, **p_kwargs) if "active_debit" in col_map else ParseAmountResult(Decimal("0.00"), "blank_zero")
            c_res = parse_number(cred_raw, **p_kwargs) if "active_credit" in col_map else ParseAmountResult(Decimal("0.00"), "blank_zero")

            d_frm = get_formula("active_debit")
            c_frm = get_formula("active_credit")
            if d_frm:
                formula_sources["debit"] = d_frm
            if c_frm:
                formula_sources["credit"] = c_frm

            if d_res.status == "uncached_formula":
                is_valid = False
                money_parse_failed = True
                warnings.append(
                    f"مدين ({source_file} | {source_sheet} | خلية {get_col_coord('active_debit')}): {d_res.warning}"
                )
            elif d_res.status in ("invalid", "ambiguous"):
                is_valid = False
                money_parse_failed = True
                warnings.append(f"مدين: {d_res.warning}")
            else:
                if d_res.warning:
                    warnings.append(f"مدين: {d_res.warning}")
                debit_dec = d_res.value if d_res.value is not None else Decimal("0.00")
                if d_frm:
                    audit_logs.append({
                        "المصدر": f"{side} | {source_file} [{source_sheet}:{get_col_coord('active_debit')}]",
                        "النوع": "قيمة محفوظة من صيغة Excel",
                        "التفاصيل": f"استُوردت القيمة المخزنة للمدين ({debit_dec:,.2f}) من الصيغة: {d_frm}",
                    })

            if c_res.status == "uncached_formula":
                is_valid = False
                money_parse_failed = True
                warnings.append(
                    f"دائن ({source_file} | {source_sheet} | خلية {get_col_coord('active_credit')}): {c_res.warning}"
                )
            elif c_res.status in ("invalid", "ambiguous"):
                is_valid = False
                money_parse_failed = True
                warnings.append(f"دائن: {c_res.warning}")
            else:
                if c_res.warning:
                    warnings.append(f"دائن: {c_res.warning}")
                credit_dec = c_res.value if c_res.value is not None else Decimal("0.00")
                if c_frm:
                    audit_logs.append({
                        "المصدر": f"{side} | {source_file} [{source_sheet}:{get_col_coord('active_credit')}]",
                        "النوع": "قيمة محفوظة من صيغة Excel",
                        "التفاصيل": f"استُوردت القيمة المخزنة للدائن ({credit_dec:,.2f}) من الصيغة: {c_frm}",
                    })
        elif "active_balance" in col_map:
            b_res = parse_number(bal_raw, **p_kwargs)
            b_frm = get_formula("active_balance")
            if b_frm:
                formula_sources["balance"] = b_frm

            if b_res.status == "uncached_formula":
                is_valid = False
                money_parse_failed = True
                warnings.append(
                    f"رصيد ({source_file} | {source_sheet} | خلية {get_col_coord('active_balance')}): {b_res.warning}"
                )
            elif b_res.status in ("invalid", "ambiguous"):
                is_valid = False
                money_parse_failed = True
                warnings.append(f"رصيد: {b_res.warning}")
            else:
                if b_res.warning:
                    warnings.append(f"رصيد: {b_res.warning}")
                bv = b_res.value if b_res.value is not None else Decimal("0.00")
                debit_dec = bv if bv > 0 else Decimal("0.00")
                credit_dec = abs(bv) if bv < 0 else Decimal("0.00")
                if b_frm:
                    audit_logs.append({
                        "المصدر": f"{side} | {source_file} [{source_sheet}:{get_col_coord('active_balance')}]",
                        "النوع": "قيمة محفوظة من صيغة Excel",
                        "التفاصيل": f"استُوردت القيمة المخزنة للرصيد ({bv:,.2f}) من الصيغة: {b_frm}",
                    })

        net_dec = debit_dec - credit_dec

        missing_identity = (not eff_code) and (not eff_name)
        if missing_identity:
            has_nonzero_money = (debit_dec != 0) or (credit_dec != 0) or money_parse_failed or bool(uncached_meta_fields)
            if has_nonzero_money:
                is_valid = False
                warnings.insert(0, "صف مالي يحتوي على مبلغ دون رقم حساب أو اسم حساب — استثناء مانع للاعتماد")
            elif any_money_cell_filled:
                if config.get("ZERO_WITHOUT_IDENTITY_POLICY", "exception") == "classified_skip":
                    acct.classified_other_rows += 1
                    audit_logs.append({
                        "المصدر": f"{side} | {source_file} [{source_sheet}:صف {excel_row_num}]",
                        "النوع": "صف صفري دون هوية (مصنف)",
                        "التفاصيل": f"تخطي موثق وفق السياسة: مدين={deb_raw} دائن={cred_raw} رصيد={bal_raw}",
                    })
                    continue
                is_valid = False
                warnings.insert(0, "صف بقيمة صفرية صريحة دون رقم حساب أو اسم حساب")
            else:
                acct.classified_other_rows += 1
                non_empty_preview = " | ".join(str(v).strip() for v in row_list if not _is_cell_blank(v))[:120]
                audit_logs.append({
                    "المصدر": f"{side} | {source_file} [{source_sheet}:صف {excel_row_num}]",
                    "النوع": "صف نصي غير مالي بلا هوية (مصنف)",
                    "التفاصيل": f"محتوى الصف: '{non_empty_preview}'",
                })
                continue

        # مستوى الحساب (P0-3: لا يُستبدل بملف التعريف عند وجود صيغة غير محسوبة)
        is_control = False
        if "level" in uncached_meta_fields:
            acc_level, level_source = "unknown", "column:uncached_formula"
        else:
            level_raw = normalize_arabic(get_cell("level"))
            if level_raw in ("رئيسي", "اب", "مجموعه", "main", "parent", "control"):
                acc_level, level_source = "main", "column"
                is_control = True
            elif level_raw in ("تحليلي", "فرعي", "analytic", "sub", "leaf"):
                acc_level, level_source = "analytic", "column"
            elif level_raw in ("مستقل", "مفرد", "standalone", "single"):
                acc_level, level_source = "standalone", "column"
            elif ana_code or ana_name:
                acc_level, level_source = "analytic", "inferred:analytic_col"
            elif main_code and not acc_code:
                acc_level, level_source = "main", "inferred:main_col"
            else:
                side_lvl_map = profile.get("side_default_account_level") or {}
                prof_lvl = str(side_lvl_map.get(side, "")).strip().lower()
                if prof_lvl in APPROVED_ACCOUNT_LEVELS:
                    acc_level, level_source = prof_lvl, f"profile:side_default({side})"
                    if acc_level == "main":
                        is_control = True
                else:
                    acc_level, level_source = "unknown", "missing"

        # العملة (P0-3, P1-3, P2-2)
        curr_raw = get_cell("currency")
        if "currency" in uncached_meta_fields:
            curr_res = CurrencyResult(UNKNOWN_CURRENCY, "unknown", "")
            currency_source = "column:uncached_formula"
        else:
            curr_raw_key = "" if _is_cell_blank(curr_raw) else str(curr_raw).strip().upper()
            if curr_raw_key and curr_raw_key in raw_curr_overrides:
                ov_raw = raw_curr_overrides[curr_raw_key]
                ov_code = str(ov_raw.get("code", "")).strip().upper() if isinstance(ov_raw, dict) else ""
                ov_reason = str(ov_raw.get("reason", "")).strip() if isinstance(ov_raw, dict) else ""
                ov_by = str(ov_raw.get("approved_by", "")).strip() if isinstance(ov_raw, dict) else ""
                ov_at = str(ov_raw.get("approved_at", "")).strip() if isinstance(ov_raw, dict) else ""
                if (not ov_code) or (ov_code not in approved_currency_codes) or (not ov_reason) or (not ov_by):
                    missing_ov_parts = []
                    if (not ov_code) or (ov_code not in approved_currency_codes):
                        missing_ov_parts.append(f"الرمز '{ov_code}' غير مسجل في العملات القياسية/المخصصة المعتمدة")
                    if not ov_reason:
                        missing_ov_parts.append("سبب التعيين (reason) مفقود")
                    if not ov_by:
                        missing_ov_parts.append("اسم المعتمد (approved_by) إلزامي ومفقود")
                    err_detail = (
                        f"تعيين currency_overrides مرفوض ({curr_raw_key} -> '{ov_code}'): "
                        + "؛ ".join(missing_ov_parts)
                    )
                    curr_res = CurrencyResult(UNKNOWN_CURRENCY, "unknown", err_detail)
                    currency_source = "profile:invalid_override"
                    audit_logs.append({
                        "المصدر": f"{side} | {source_file} [{source_sheet}:صف {excel_row_num}]",
                        "النوع": "رفض تعيين عملة غير معتمد",
                        "التفاصيل": err_detail,
                    })
                else:
                    at_txt = f" | التاريخ: {ov_at}" if ov_at else ""
                    curr_res = CurrencyResult(
                        ov_code, "ok",
                        f"تعيين عملة صريح معتمد ({curr_raw_key} -> {ov_code}): {ov_reason} [المعتمد: {ov_by}{at_txt}]",
                    )
                    currency_source = f"profile:override({curr_raw_key})"
                    audit_logs.append({
                        "المصدر": f"{side} | {source_file} [{source_sheet}:صف {excel_row_num}]",
                        "النوع": "تطبيق تعيين عملة معتمد",
                        "التفاصيل": curr_res.warning,
                    })
            else:
                curr_res = normalize_currency(
                    curr_raw,
                    fallback_text=fallback_hint,
                    allow_filename_inference=config["ALLOW_FILENAME_CURRENCY_INFERENCE"],
                    approved_custom_currencies=set(approved_custom_currencies.keys()),
                )
                # P2-2: توثيق دقيق لكل حالة عملة وعدم وصف unknown/conflict/ambiguous بأنها missing
                if curr_res.status == "ok":
                    currency_source = "column"
                elif curr_res.status == "inferred":
                    currency_source = "inferred:filename"
                elif curr_res.status == "unknown":
                    currency_source = "column:unknown"
                elif curr_res.status == "conflict":
                    currency_source = "column:conflict"
                elif curr_res.status == "ambiguous":
                    currency_source = "column:ambiguous"
                else:
                    currency_source = "missing"

        if curr_res.warning:
            warnings.append(curr_res.warning)

        bad_curr_statuses = {"unknown", "conflict", "ambiguous"}
        if not config.get("ALLOW_MISSING_CURRENCY", False):
            bad_curr_statuses.add("missing")
        if curr_res.status in bad_curr_statuses:
            is_valid = False

        # الشركة والفرع والفئة (P0-3: ملف التعريف يعوّض الخلية الفارغة فعلياً فقط)
        if "company" in uncached_meta_fields:
            comp_raw = ""
            company_source = "column:uncached_formula"
        else:
            comp_raw = clean_str_field("company")
            if comp_raw:
                company_source = "column"
            else:
                side_comp = (profile.get("side_default_company") or {}).get(side)
                prof_comp = str(side_comp or profile.get("default_company") or "").strip()
                if prof_comp:
                    comp_raw = prof_comp
                    company_source = "profile"
                else:
                    company_source = "missing"

        if "branch" in uncached_meta_fields:
            branch_raw = ""
            branch_source = "column:uncached_formula"
        else:
            branch_raw = clean_str_field("branch")
            if branch_raw:
                branch_source = "column"
            else:
                side_br = (profile.get("side_default_branch") or {}).get(side)
                prof_br = str(side_br or profile.get("default_branch") or "").strip()
                if prof_br:
                    branch_raw = prof_br
                    branch_source = "profile"
                else:
                    branch_source = "missing"

        if "category" in uncached_meta_fields:
            cat_raw = ""
            category_source = "column:uncached_formula"
        else:
            cat_raw = clean_str_field("category")
            if cat_raw:
                category_source = "column"
            else:
                norm_sheet = normalize_arabic(source_sheet)
                mapped_cat = (profile.get("sheet_category_map") or {}).get(source_sheet) or sheet_cat_map_norm.get(norm_sheet)
                if mapped_cat:
                    cat_raw = str(mapped_cat).strip()
                    category_source = f"profile:sheet_map({source_sheet})"
                else:
                    category_source = "missing"

        rec = SourceRecord(
            record_id=f"{side}_R{counter:06d}",
            side=side,
            source_file=source_file,
            source_sheet=source_sheet,
            source_row=excel_row_num,
            company_id=normalize_arabic(comp_raw),
            company_name=comp_raw,
            branch_id=normalize_arabic(branch_raw),
            branch_name=branch_raw,
            category_raw=cat_raw,
            category=canonicalize_category(cat_raw),
            currency_raw=curr_raw,
            currency_code=curr_res.code,
            currency_status=curr_res.status,
            account_level=acc_level,
            main_account_code=main_code,
            main_account_name=main_name,
            analytic_code=ana_code,
            analytic_name=ana_name,
            account_code=acc_code,
            account_name=acc_name,
            norm_name=normalize_arabic(eff_name or eff_code),
            debit_raw=deb_raw,
            credit_raw=cred_raw,
            balance_raw=bal_raw,
            debit_decimal=debit_dec,
            credit_decimal=credit_dec,
            net_decimal=net_dec,
            has_gross_dc=has_gross,
            is_control_row=is_control,
            is_valid=is_valid,
            has_formula_source=bool(formula_sources),
            formula_sources=formula_sources,
            company_source=company_source,
            branch_source=branch_source,
            category_source=category_source,
            level_source=level_source,
            currency_source=currency_source,
            control_status="نشط" if is_valid else "استثناء استيراد",
            import_warnings=warnings,
        )
        rec.source_identity_key = build_source_identity_key(rec)
        counter += 1

        if is_valid:
            valid_records.append(rec)
            acct.valid_rows += 1
        else:
            exception_records.append(rec)
            acct.exception_rows += 1

    assert acct.verified, f"فشل تطابق المحاسبة الصفّية في {source_file} [{source_sheet}]!"

    if acct.valid_rows == 0 and acct.exception_rows == 0 and acct.excluded_total_rows == 0:
        sh_status = "header_only"
        sh_reason = f"ورقة تحتوي على ترويسة فقط (صف {header_idx + 1}) دون أي صفوف بيانات محاسبية"
    else:
        sh_status = "ingested"
        sh_reason = f"صف الترويسة={header_idx + 1} | صالح={acct.valid_rows} | استثناء={acct.exception_rows} | إجماليات مستبعدة={acct.excluded_total_rows}"

    sheet_res = SheetImportResult(
        side=side, source_file=source_file, source_sheet=source_sheet,
        status=sh_status, total_non_empty_rows=non_empty_rows,
        ingested_valid_rows=acct.valid_rows, exception_rows=acct.exception_rows,
        blocking=False, reason=sh_reason, row_accounting=acct,
    )
    return valid_records, exception_records, sheet_res, counter


def load_party_folder(
    folder_path: str, side: str, config: Dict[str, Any], audit_logs: List[Dict[str, str]]
) -> Tuple[List[SourceRecord], List[SourceRecord], List[SheetImportResult]]:
    folder = Path(folder_path)
    if not folder.exists():
        folder.mkdir(parents=True, exist_ok=True)
        raise FileNotFoundError(f"تم إنشاء المجلد '{folder_path}'. ضع الملفات بداخله ثم أعد التشغيل.")

    files = [
        f for f in sorted(folder.iterdir())
        if f.is_file() and not f.name.startswith("~$") and f.suffix.lower() in (".xlsx", ".xlsm", ".xls", ".csv")
    ]
    if not files:
        raise FileNotFoundError(f"المجلد '{folder_path}' فارغ.")

    all_valid: List[SourceRecord] = []
    all_exceptions: List[SourceRecord] = []
    all_sheets: List[SheetImportResult] = []
    counter = 1

    for fpath in files:
        ext = fpath.suffix.lower()
        sheets: Dict[str, pd.DataFrame] = {}
        if ext == ".csv":
            try:
                sheets["CSV"] = pd.read_csv(fpath, header=None, dtype=str, encoding="utf-8-sig")
            except UnicodeDecodeError:
                sheets["CSV"] = pd.read_csv(fpath, header=None, dtype=str, encoding="cp1256")
        elif ext in (".xlsx", ".xlsm"):
            wb_meta = openpyxl.load_workbook(fpath, read_only=True)
            try:
                sheet_names = list(wb_meta.sheetnames)
            finally:
                wb_meta.close()
            for sh in sheet_names:
                sheets[sh] = read_xlsx_sheet_safely(str(fpath), sh, audit_logs)
        elif ext == ".xls":
            sheets = pd.read_excel(fpath, sheet_name=None, header=None, dtype=str)

        for sh_name, raw_df in sheets.items():
            v_recs, e_recs, sh_res, counter = ingest_dataframe_as_records(
                raw_df, side, fpath.name, sh_name, config, audit_logs, counter
            )
            all_valid.extend(v_recs)
            all_exceptions.extend(e_recs)
            all_sheets.append(sh_res)

    return all_valid, all_exceptions, all_sheets


# ==============================================================================
# 11. الحسابات الرقابية (دعم الأب الفرعي والأب العام بلا فرع — P1-3) والتجميع الآمن
# ==============================================================================
def separate_control_records(
    records: List[SourceRecord],
    hierarchy_mode: str,
    tolerance: Decimal,
    audit_logs: List[Dict[str, str]],
    allow_company_wide_control_parent: bool = False,
    allow_mixed_branch_control_parent: bool = False,
    allow_control_parent_without_company: bool = False,
) -> Tuple[List[SourceRecord], List[SourceRecord], List[Tuple[SourceRecord, str, str]]]:
    """
    P1-3 (v2.3.1):
    - الأب المرتبط بفرع (branch_id != "") يقارن بأبنائه داخل نفس الفرع فقط.
    - الأب العام (branch_id == "") يحصر دائماً **جميع** أبنائه ضمن (الشركة، الفئة، العملة، main_account_code)
      بما في ذلك الأبناء بلا فرع وأبناء الفروع معاً، ولا يعتمد أبداً على عينة جزئية (subset):
      1. جميع الأبناء بلا فرع: فحص المدين والدائن والصافي على كامل المجموعة.
      2. جميع الأبناء بفروع: فحص رقابي افتراضياً، ولا يُعزل كموثق إلا عند تفعيل ALLOW_COMPANY_WIDE_CONTROL_PARENT وتطابق المدين والدائن والصافي.
      3. مزيج أبناء بلا فرع وأبناء بفروع: فحص رقابي افتراضياً مع حساب المجموع الكلي لجميع الأبناء؛
         ولا يُعزل كموثق إلا عند تفعيل ALLOW_COMPANY_WIDE_CONTROL_PARENT وALLOW_MIXED_BRANCH_CONTROL_PARENT معاً وتطابق المدين والدائن والصافي لجميع الأبناء.
    """
    if hierarchy_mode == "none" or not records:
        return records, [], []

    active: List[SourceRecord] = []
    verified_controls: List[SourceRecord] = []
    review_controls: List[Tuple[SourceRecord, str, str]] = []

    parent_rows = [r for r in records if r.is_control_row]
    non_parent_rows = [r for r in records if not r.is_control_row]

    if not parent_rows:
        return list(records), [], []

    active.extend(non_parent_rows)

    children_by_branch_scope: Dict[Tuple[str, str, str, str, str], List[SourceRecord]] = defaultdict(list)
    children_by_company_scope: Dict[Tuple[str, str, str, str], List[SourceRecord]] = defaultdict(list)

    for ch in non_parent_rows:
        if ch.main_account_code:
            children_by_branch_scope[(ch.company_id, ch.branch_id, ch.category, ch.currency_code, ch.main_account_code)].append(ch)
            children_by_company_scope[(ch.company_id, ch.category, ch.currency_code, ch.main_account_code)].append(ch)

    for p in parent_rows:
        p_code = p.main_account_code or p.account_code

        if p.branch_id:
            same_branch_children = children_by_branch_scope.get((p.company_id, p.branch_id, p.category, p.currency_code, p_code), [])
            if not same_branch_children:
                active.append(p)
                continue
            children = same_branch_children
            ch_debit = sum((c.debit_decimal for c in children), Decimal("0.00"))
            ch_credit = sum((c.credit_decimal for c in children), Decimal("0.00"))
            ch_net = sum((c.net_decimal for c in children), Decimal("0.00"))

            d_ok = abs(p.debit_decimal - ch_debit) <= tolerance
            c_ok = abs(p.credit_decimal - ch_credit) <= tolerance
            n_ok = abs(p.net_decimal - ch_net) <= tolerance

            if (not p.company_id) and (not allow_control_parent_without_company):
                p.control_status = "فحص رقابي"
                detail = (
                    f"الحساب الأب ({p_code}) يفتقر لهوية الشركة (company_id فارغ) — يمنع العزل الرقابي التلقائي "
                    f"إلا عبر مراجعة أو تفعيل ALLOW_CONTROL_PARENT_WITHOUT_COMPANY صراحة"
                )
                review_controls.append((p, "فحص رقابي", detail))
                audit_logs.append({"المصدر": f"{p.source_file} [{p.source_sheet}:صف {p.source_row}]", "النوع": "منع عزل أب بلا شركة", "التفاصيل": detail})
            elif d_ok and c_ok and n_ok:
                p.control_status = "رقابي موثق"
                verified_controls.append(p)
                audit_logs.append({
                    "المصدر": f"{p.source_file} [{p.source_sheet}:صف {p.source_row}]",
                    "النوع": "عزل سجل رقابي موثق",
                    "التفاصيل": f"الأب ({p_code} | فرع {p.branch_name}) يطابق {len(children)} أبناء في المدين ({ch_debit:,.2f}) والدائن ({ch_credit:,.2f}) والصافي ({ch_net:,.2f})",
                })
            elif n_ok:
                p.control_status = "فروق رقابية داخلية"
                detail = (
                    f"تساوي الصافي ({p.net_decimal:,.2f}) مع اختلاف المدين/الدائن: "
                    f"الأب ({p.debit_decimal:,.2f}/{p.credit_decimal:,.2f}) ≠ الأبناء ({ch_debit:,.2f}/{ch_credit:,.2f})"
                )
                review_controls.append((p, "فروق رقابية داخلية", detail))
                audit_logs.append({"المصدر": f"{p.source_file} [{p.source_sheet}:صف {p.source_row}]", "النوع": "فروق رقابية داخلية", "التفاصيل": detail})
            else:
                p.control_status = "فحص رقابي"
                detail = f"تعارض الأب ({p_code}: صافي {p.net_decimal:,.2f}) مع مجموع {len(children)} أبناء (صافي {ch_net:,.2f})"
                review_controls.append((p, "فحص رقابي", detail))
                audit_logs.append({"المصدر": f"{p.source_file} [{p.source_sheet}:صف {p.source_row}]", "النوع": "فحص رقابي يحتاج مراجعة", "التفاصيل": detail})
        else:
            # أب عام بلا فرع (P1-3): حصر جميع الأبناء عبر كامل نطاق الشركة بلا استثناء
            all_children = children_by_company_scope.get((p.company_id, p.category, p.currency_code, p_code), [])
            if not all_children:
                active.append(p)
                continue

            branchless_children = [c for c in all_children if not c.branch_id]
            branched_children = [c for c in all_children if c.branch_id]
            has_branchless = len(branchless_children) > 0
            has_branched = len(branched_children) > 0
            is_mixed = has_branchless and has_branched

            ch_debit = sum((c.debit_decimal for c in all_children), Decimal("0.00"))
            ch_credit = sum((c.credit_decimal for c in all_children), Decimal("0.00"))
            ch_net = sum((c.net_decimal for c in all_children), Decimal("0.00"))
            branches_list = sorted({c.branch_name or "بلا فرع" for c in all_children})

            d_ok = abs(p.debit_decimal - ch_debit) <= tolerance
            c_ok = abs(p.credit_decimal - ch_credit) <= tolerance
            n_ok = abs(p.net_decimal - ch_net) <= tolerance

            # P1-2: يمنع العزل التلقائي للأب العام عند غياب هوية الشركة (company_id فارغ)
            if (not p.company_id) and (not allow_control_parent_without_company):
                p.control_status = "فحص رقابي"
                detail = (
                    f"حساب أب عام ({p_code}) وأبناؤه ({len(all_children)}) بلا هوية شركة (company_id فارغ) — "
                    f"يمنع العزل التلقائي حتى لو تساوت الأرصدة (الأب {p.debit_decimal:,.2f}/{p.credit_decimal:,.2f} مقابل "
                    f"الأبناء {ch_debit:,.2f}/{ch_credit:,.2f})؛ يتطلب مراجعة أو تفعيل ALLOW_CONTROL_PARENT_WITHOUT_COMPANY"
                )
                review_controls.append((p, "فحص رقابي", detail))
                audit_logs.append({"المصدر": f"{p.source_file} [{p.source_sheet}:صف {p.source_row}]", "النوع": "منع عزل أب عام بلا شركة", "التفاصيل": detail})
            # حالة المزيج (أبناء بلا فرع + أبناء بفروع): يمنع الاعتماد على subset إطلاقاً
            elif is_mixed and not (allow_company_wide_control_parent and allow_mixed_branch_control_parent):
                p.control_status = "فحص رقابي"
                detail = (
                    f"حساب أب عام بلا فرع ({p_code}) يجمع مزيجاً من {len(branchless_children)} ابن بلا فرع و{len(branched_children)} "
                    f"ابن بفروع ({', '.join(branches_list)}) | الأب (مدين {p.debit_decimal:,.2f}/دائن {p.credit_decimal:,.2f}/صافي {p.net_decimal:,.2f}) "
                    f"مقابل مجموع جميع الأبناء (مدين {ch_debit:,.2f}/دائن {ch_credit:,.2f}/صافي {ch_net:,.2f}) — يتطلب مراجعة رقابية"
                )
                review_controls.append((p, "فحص رقابي", detail))
                audit_logs.append({"المصدر": f"{p.source_file} [{p.source_sheet}:صف {p.source_row}]", "النوع": "فحص رقابي لأب عام مختلط الأبناء", "التفاصيل": detail})
            elif has_branched and not is_mixed and not allow_company_wide_control_parent:
                p.control_status = "فحص رقابي"
                match_note = (
                    "الأرصدة الإجمالية متساوية"
                    if (d_ok and c_ok and n_ok)
                    else f"فروق: مدين الأب {p.debit_decimal:,.2f} مقابل {ch_debit:,.2f}، دائن {p.credit_decimal:,.2f} مقابل {ch_credit:,.2f}"
                )
                detail = (
                    f"حساب أب عام بلا فرع ({p_code}) مرتبط بـ {len(all_children)} أبناء موزعين على فروع ({', '.join(branches_list)}) "
                    f"— لم يُترك نشطاً لمنع الازدواجية ويحتاج مراجعة أو تفعيل ALLOW_COMPANY_WIDE_CONTROL_PARENT ({match_note})"
                )
                review_controls.append((p, "فحص رقابي", detail))
                audit_logs.append({"المصدر": f"{p.source_file} [{p.source_sheet}:صف {p.source_row}]", "النوع": "فحص رقابي لأب عام عبر الفروع", "التفاصيل": detail})
            elif d_ok and c_ok and n_ok:
                if is_mixed:
                    p.control_status = "رقابي موثق (أب عام مختلط الفروع)"
                elif has_branched:
                    p.control_status = "رقابي موثق (على مستوى الشركة)"
                else:
                    p.control_status = "رقابي موثق"
                verified_controls.append(p)
                audit_logs.append({
                    "المصدر": f"{p.source_file} [{p.source_sheet}:صف {p.source_row}]",
                    "النوع": "عزل سجل رقابي موثق",
                    "التفاصيل": f"الأب العام ({p_code}) يطابق جميع الأبناء ({len(all_children)}) عبر ({', '.join(branches_list)}) في المدين ({ch_debit:,.2f}) والدائن ({ch_credit:,.2f}) والصافي ({ch_net:,.2f})",
                })
            elif n_ok:
                p.control_status = "فروق رقابية داخلية"
                detail = (
                    f"تساوي صافي الأب العام ({p.net_decimal:,.2f}) مع اختلاف المدين/الدائن لجميع الأبناء ({len(all_children)}) عبر ({', '.join(branches_list)}): "
                    f"الأب ({p.debit_decimal:,.2f}/{p.credit_decimal:,.2f}) ≠ الأبناء ({ch_debit:,.2f}/{ch_credit:,.2f})"
                )
                review_controls.append((p, "فروق رقابية داخلية", detail))
                audit_logs.append({"المصدر": f"{p.source_file} [{p.source_sheet}:صف {p.source_row}]", "النوع": "فروق رقابية داخلية", "التفاصيل": detail})
            else:
                p.control_status = "فحص رقابي"
                detail = (
                    f"تعارض الأب العام ({p_code}: مدين {p.debit_decimal:,.2f}/دائن {p.credit_decimal:,.2f}/صافي {p.net_decimal:,.2f}) "
                    f"مع مجموع جميع الأبناء ({len(all_children)}) عبر ({', '.join(branches_list)}) "
                    f"(مدين {ch_debit:,.2f}/دائن {ch_credit:,.2f}/صافي {ch_net:,.2f})"
                )
                review_controls.append((p, "فحص رقابي", detail))
                audit_logs.append({"المصدر": f"{p.source_file} [{p.source_sheet}:صف {p.source_row}]", "النوع": "فحص رقابي يحتاج مراجعة", "التفاصيل": detail})

    return active, verified_controls, review_controls


def consolidate_records(
    records: List[SourceRecord], policy: str, side: str, audit_logs: List[Dict[str, str]]
) -> List[ConsolidatedAccount]:
    if not records:
        return []

    buckets: Dict[str, List[SourceRecord]] = defaultdict(list)
    for rec in records:
        if policy == "strict_no_merge" or rec.currency_code == UNKNOWN_CURRENCY:
            key = f"{rec.source_identity_key}|ROW:{rec.record_id}"
        else:
            key = f"{rec.source_identity_key}|EXACT_NM:{rec.norm_name}"
        buckets[key].append(rec)

    consolidated: List[ConsolidatedAccount] = []
    for idx, (key, grp) in enumerate(buckets.items(), start=1):
        first = grp[0]
        total_debit = sum((r.debit_decimal for r in grp), Decimal("0.00"))
        total_credit = sum((r.credit_decimal for r in grp), Decimal("0.00"))
        total_net = total_debit - total_credit
        has_gross = all(r.has_gross_dc for r in grp)

        if len(grp) > 1:
            refs = ", ".join(f"{r.source_file}:{r.source_sheet}:R{r.source_row}" for r in grp)
            audit_logs.append({
                "المصدر": f"{side} | {first.effective_code or first.effective_name}",
                "النوع": "تجميع سجلات متطابقة الهوية",
                "التفاصيل": f"{len(grp)} صفوف ({refs}) | مدين={total_debit:,.2f} دائن={total_credit:,.2f} صافي={total_net:,.2f}",
            })

        consolidated.append(
            ConsolidatedAccount(
                account_uid=f"{side}_ACC_{idx:05d}",
                side=side,
                company_id=first.company_id,
                company_name=first.company_name,
                branch_id=first.branch_id,
                branch_name=first.branch_name,
                category=first.category,
                category_raw=first.category_raw,
                currency_code=first.currency_code,
                currency_status=first.currency_status,
                account_level=first.account_level,
                main_account_code=first.main_account_code,
                main_account_name=first.main_account_name,
                analytic_code=first.analytic_code,
                analytic_name=first.analytic_name,
                account_code=first.account_code,
                account_name=first.account_name,
                norm_name=first.norm_name,
                debit_decimal=total_debit,
                credit_decimal=total_credit,
                net_decimal=total_net,
                has_gross_dc=has_gross,
                source_record_ids=[r.record_id for r in grp],
                source_refs=[f"{r.source_file} | {r.source_sheet} | صف {r.source_row}" for r in grp],
                identity_key=key,
            )
        )
    return consolidated


# ==============================================================================
# 12. قواعد الربط المحفوظة — إصلاح P0-2 و P2-1
# ==============================================================================
def _scopes_overlap(s1: Dict[str, str], s2: Dict[str, str]) -> bool:
    for k in ("currency", "company", "branch", "category", "account_level"):
        v1, v2 = s1.get(k, ""), s2.get(k, "")
        if v1 and v2 and v1 != v2:
            return False
    return True


def _derive_normalized_keys_strict(raw_keys: Any, field_name: str) -> Tuple[Optional[List[str]], str]:
    """
    P0-2 & P2-1 (v2.3.3):
    - التحقق أن المفاتيح قائمة فعلية من النصوص واشتقاق المفاتيح المعيارية من الخام فقط.
    - رفض أي تكرار في المفاتيح الخام أو بعد التطبيع (مثل ['101', '101'] أو ['101', '١٠١'])
      بدلاً من إزالة التكرار بصمت.
    """
    if not isinstance(raw_keys, list) or len(raw_keys) == 0:
        return None, f"الحقل '{field_name}' يجب أن يكون قائمة (list) غير فارغة من النصوص وليس {type(raw_keys).__name__}"
    norm_list: List[str] = []
    norm_to_raw: Dict[str, List[str]] = defaultdict(list)
    for item in raw_keys:
        if not isinstance(item, str):
            return None, f"عنصر غير نصي داخل '{field_name}': {type(item).__name__}"
        normed = normalize_arabic(item)
        if not normed:
            return None, f"مفتاح فارغ بعد التطبيع داخل '{field_name}': '{item}'"
        norm_list.append(normed)
        norm_to_raw[normed].append(item)
    if len(norm_list) != len(norm_to_raw):
        dup_desc = [f"'{k}' <- {raws}" for k, raws in norm_to_raw.items() if len(raws) > 1]
        return (
            None,
            f"تكرار مفاتيح داخل '{field_name}' (خام أو بعد التطبيع): {'؛ '.join(dup_desc)} — يمنع إزالة التكرار بصمت",
        )
    return sorted(norm_list), ""


def _validate_stored_normalized_keys_safe(stored: Any, derived: List[str], field_name: str) -> Tuple[bool, str]:
    """
    P1-1 (v2.3.4): فحص آمن تماماً لـ p1_keys_norm وp2_keys_norm قبل أي استدعاء لـ set() أو sorted().
    يرفض العناصر غير النصية (dict/list/int/None ومزيج الأنواع) برسالة واضحة دون رفع TypeError.
    """
    if not isinstance(stored, list):
        return False, f"الحقل '{field_name}' يجب أن يكون قائمة (list) وليس {type(stored).__name__}"
    if len(stored) == 0:
        return False, f"الحقل '{field_name}' فارغ ولا يطابق المفاتيح المشتقة ({derived})"
    for idx, item in enumerate(stored):
        if not isinstance(item, str):
            return (
                False,
                f"عنصر غير نصي أو مركب في '{field_name}[{idx}]' من النوع {type(item).__name__} — تعارض سلامة المفاتيح",
            )
        if not normalize_arabic(item):
            return False, f"عنصر فارغ بعد التطبيع في '{field_name}[{idx}]': '{item}'"
    if len(stored) != len(set(stored)):
        return False, f"تكرار مفاتيح داخل '{field_name}' المخزنة ({stored})"
    if sorted(stored) != derived:
        return False, f"تعارض سلامة المفاتيح: {field_name} المخزنة ({stored}) لا تطابق المشتقة من المفاتيح الخام ({derived})"
    return True, ""


def _validate_rule_structure(
    rule: Any,
    approved_custom_currencies: Optional[Set[str]] = None,
) -> Tuple[bool, str, List[str], List[str]]:
    """
    P0-2 & P1-1 (v2.3.4):
    - p1_keys و p2_keys الخام هما المصدر الوحيد للحقيقة.
    - فحص آمن لأنواع بيانات JSON يمنع توقف تحميل القواعد بـ TypeError عند وجود بنية تالفة.
    """
    if not isinstance(rule, dict):
        return False, "بنية القاعدة ليست قاموساً صالحاً", [], []

    scope = rule.get("scope")
    if not isinstance(scope, dict):
        return False, "حقل النطاق (scope) مفقود أو غير صالح", [], []

    for sf in ("currency", "company", "branch", "category", "account_level"):
        sv = scope.get(sf, "")
        if sv is not None and not isinstance(sv, str):
            return False, f"قيمة غير نصية داخل scope.{sf}: {type(sv).__name__}", [], []

    scope_type = rule.get("scope_type", "")
    if not isinstance(scope_type, str) or scope_type not in ("branch_specific", "company_wide", "branch_global"):
        return False, f"نوع النطاق (scope_type) غير محدد صراحة: '{scope_type}'", [], []

    curr_raw = scope.get("currency") or ""
    curr_res = normalize_currency(curr_raw, approved_custom_currencies=approved_custom_currencies)
    if curr_res.status != "ok" or curr_res.code == UNKNOWN_CURRENCY:
        return False, f"رمز العملة في القاعدة غير صالح: '{curr_raw}'", [], []

    if scope_type == "branch_specific":
        if not (scope.get("company") or "").strip() or not (scope.get("branch") or "").strip():
            return False, "القاعدة الفرعية (branch_specific) تتطلب تحديد الشركة (company) والفرع (branch) معاً صراحة", [], []
    elif scope_type == "company_wide":
        if not (scope.get("company") or "").strip():
            return False, "القاعدة على مستوى الشركة (company_wide) تتطلب تحديد الشركة (company) صراحة", [], []
    elif scope_type == "branch_global":
        if not (scope.get("branch") or "").strip():
            return False, "القاعدة العالمية على مستوى الفرع (branch_global) تتطلب تحديد الفرع (branch) صراحة", [], []
        if (scope.get("company") or "").strip():
            return False, "القاعدة من نوع branch_global يجب ألا تحدد شركة معينة (استخدم branch_specific بدلاً منها)", [], []

    if not (scope.get("category") or "").strip():
        return False, "الفئة المحاسبية إلزامية في نطاق القاعدة", [], []

    lvl = (scope.get("account_level") or "").strip()
    if lvl not in APPROVED_ACCOUNT_LEVELS:
        return False, f"مستوى الحساب '{lvl}' غير مسموح به لقاعدة معتمدة (يُمنع unknown)", [], []

    derived_p1, err1 = _derive_normalized_keys_strict(rule.get("p1_keys"), "p1_keys")
    if err1 or derived_p1 is None:
        return False, err1, [], []
    derived_p2, err2 = _derive_normalized_keys_strict(rule.get("p2_keys"), "p2_keys")
    if err2 or derived_p2 is None:
        return False, err2, [], []

    # P1-1: فحص آمن لأنواع p1_keys_norm وp2_keys_norm دون إمكانية رفع TypeError
    if "p1_keys_norm" in rule:
        ok_n1, err_n1 = _validate_stored_normalized_keys_safe(rule.get("p1_keys_norm"), derived_p1, "p1_keys_norm")
        if not ok_n1:
            return False, err_n1, [], []
    if "p2_keys_norm" in rule:
        ok_n2, err_n2 = _validate_stored_normalized_keys_safe(rule.get("p2_keys_norm"), derived_p2, "p2_keys_norm")
        if not ok_n2:
            return False, err_n2, [], []

    p_card_mode = rule.get("partial_cardinality_mode")
    if p_card_mode is not None and p_card_mode not in ("group_aggregation", "strict_equal_side_counts"):
        return False, f"قيمة partial_cardinality_mode غير صالحة: '{p_card_mode}'", [], []

    approved_by = rule.get("approved_by")
    reason = rule.get("reason")
    if not isinstance(approved_by, str) or not approved_by.strip() or not isinstance(reason, str) or not reason.strip():
        return False, "اسم المعتمد وسبب الربط النصيان إلزاميان", [], []

    return True, "", derived_p1, derived_p2


class SavedRulesRegistry:
    """إدارة قواعد الربط المعتمدة والمعلقة مع deep copy وحفظ ذري وأثر تدقيقي (P0-2, P2-1)."""

    def __init__(
        self,
        rules: Optional[List[Dict[str, Any]]] = None,
        suspended_rules: Optional[List[Dict[str, Any]]] = None,
        audit_logs: Optional[List[Dict[str, str]]] = None,
        approved_custom_currencies: Optional[Set[str]] = None,
    ):
        self.approved_custom_currencies: Set[str] = {str(c).strip().upper() for c in (approved_custom_currencies or set())}
        self.rules: List[Dict[str, Any]] = []
        self.suspended_rules: List[Dict[str, Any]] = [copy.deepcopy(sr) for sr in (suspended_rules or [])]

        for raw_r in (rules or []):
            r_copy = copy.deepcopy(raw_r)
            try:
                ok, reason, d_p1, d_p2 = _validate_rule_structure(r_copy, approved_custom_currencies=self.approved_custom_currencies)
            except Exception as exc:
                ok, reason, d_p1, d_p2 = False, f"استثناء أثناء التحقق من بنية القاعدة ({type(exc).__name__}): {exc}", [], []
            if ok:
                # إعادة ضبط المفاتيح المعيارية من الخام دائماً
                r_copy["p1_keys_norm"] = d_p1
                r_copy["p2_keys_norm"] = d_p2
                self.rules.append(r_copy)
            else:
                susp = {
                    **(r_copy if isinstance(r_copy, dict) else {"raw_rule": r_copy}),
                    "_suspension_reason": reason,
                    "_suspended_at": datetime.now(timezone.utc).isoformat(),
                }
                self.suspended_rules.append(susp)
                if audit_logs is not None:
                    audit_logs.append({
                        "المصدر": f"قاعدة ربط ({susp.get('rule_id', 'بدون معرف')})",
                        "النوع": "تعليق قاعدة ربط غير صالحة/متعارضة",
                        "التفاصيل": reason,
                    })

    @classmethod
    def load_from_file(
        cls,
        filepath: str,
        audit_logs: Optional[List[Dict[str, str]]] = None,
        approved_custom_currencies: Optional[Set[str]] = None,
    ) -> "SavedRulesRegistry":
        if not os.path.exists(filepath):
            return cls([], [], audit_logs=audit_logs, approved_custom_currencies=approved_custom_currencies)
        try:
            with open(filepath, "r", encoding="utf-8") as f:
                data = json.load(f)
        except Exception as exc:
            raise ValueError(f"ملف قواعد الربط '{filepath}' تالف أو غير صالح: {exc}") from exc

        if not isinstance(data, dict) or not isinstance(data.get("rules"), list):
            raise ValueError(f"بنية ملف قواعد الربط '{filepath}' غير متوافقة مع المخطط القياسي (يجب وجود قائمة rules).")

        prior_suspended = data.get("suspended_rules", [])
        if not isinstance(prior_suspended, list):
            raise ValueError(f"الحقل suspended_rules في '{filepath}' يجب أن يكون قائمة.")

        return cls(
            rules=data["rules"],
            suspended_rules=prior_suspended,
            audit_logs=audit_logs,
            approved_custom_currencies=approved_custom_currencies,
        )

    def approve_and_add_rule(
        self,
        *,
        rule_id: str,
        p1_keys: List[str],
        p2_keys: List[str],
        currency: str,
        category: str,
        account_level: str,
        approved_by: str,
        reason: str,
        scope_type: str = "branch_specific",
        company: str = "",
        branch: str = "",
        partial_allowed: bool = False,
        partial_cardinality_mode: Optional[str] = None,
        audit_logs: Optional[List[Dict[str, str]]] = None,
    ) -> Dict[str, Any]:
        if not rule_id or not isinstance(rule_id, str) or not rule_id.strip():
            raise ValueError("معرف القاعدة (rule_id) إلزامي.")
        if any(r.get("rule_id") == rule_id for r in self.rules):
            raise ValueError(f"معرف القاعدة '{rule_id}' مكرر بالفعل.")

        derived_p1, err1 = _derive_normalized_keys_strict(p1_keys, "p1_keys")
        if err1 or derived_p1 is None:
            raise ValueError(err1)
        derived_p2, err2 = _derive_normalized_keys_strict(p2_keys, "p2_keys")
        if err2 or derived_p2 is None:
            raise ValueError(err2)

        curr_res = normalize_currency(currency, approved_custom_currencies=self.approved_custom_currencies)
        if curr_res.status != "ok" or curr_res.code == UNKNOWN_CURRENCY:
            raise ValueError(f"رمز العملة '{currency}' غير صالح لقاعدة معتمدة.")

        canon_cat = canonicalize_category(category)
        lvl = str(account_level).strip().lower()
        if lvl not in APPROVED_ACCOUNT_LEVELS:
            raise ValueError(f"مستوى الحساب '{account_level}' غير معتمد؛ القيم المسموحة: {sorted(APPROVED_ACCOUNT_LEVELS)}")

        scope = {
            "company": normalize_arabic(company),
            "branch": normalize_arabic(branch),
            "category": canon_cat,
            "currency": curr_res.code.upper(),
            "account_level": lvl,
        }
        now_iso = datetime.now(timezone.utc).isoformat()
        candidate_rule = {
            "rule_id": rule_id.strip(),
            "scope_type": scope_type,
            "scope": scope,
            "p1_keys": list(p1_keys),
            "p2_keys": list(p2_keys),
            "p1_keys_norm": derived_p1,
            "p2_keys_norm": derived_p2,
            "partial_allowed": bool(partial_allowed),
            **({"partial_cardinality_mode": partial_cardinality_mode} if partial_cardinality_mode is not None else {}),
            "approved_by": str(approved_by).strip(),
            "reason": str(reason).strip(),
            "created_at": now_iso,
            "updated_at": now_iso,
        }
        ok, err, _, _ = _validate_rule_structure(candidate_rule, approved_custom_currencies=self.approved_custom_currencies)
        if not ok:
            raise ValueError(err)

        for existing in self.rules:
            if _scopes_overlap(existing.get("scope", {}), scope):
                ex_p1, _ = _derive_normalized_keys_strict(existing.get("p1_keys"), "p1_keys")
                ex_p2, _ = _derive_normalized_keys_strict(existing.get("p2_keys"), "p2_keys")
                if set(ex_p1 or []).intersection(derived_p1) or set(ex_p2 or []).intersection(derived_p2):
                    raise ValueError(f"تصادم القاعدة '{rule_id}' مع القاعدة القائمة '{existing.get('rule_id')}'")

        self.rules.append(copy.deepcopy(candidate_rule))
        if audit_logs is not None:
            audit_logs.append({
                "المصدر": f"قاعدة ربط ({rule_id})",
                "النوع": "اعتماد قاعدة ربط جديدة",
                "التفاصيل": f"المعتمد={approved_by} | النوع={scope_type} | النطاق={scope} | السبب={reason} | الوقت={now_iso}",
            })
        return copy.deepcopy(candidate_rule)

    def save_to_file(self, filepath: str, audit_logs: Optional[List[Dict[str, str]]] = None) -> str:
        """P2-1: حفظ ذري يحفظ القواعد الفعالة والمعلقة معاً دون حذف المعلقة بصمت."""
        target = Path(filepath).resolve()
        target.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            "schema_version": ENGINE_VERSION,
            "saved_at": datetime.now(timezone.utc).isoformat(),
            "rules": self.rules,
            "suspended_rules": self.suspended_rules,
        }
        tmp_path: Optional[str] = None
        try:
            with tempfile.NamedTemporaryFile(
                mode="w", encoding="utf-8", dir=str(target.parent), prefix=".rules_tmp_", suffix=".json", delete=False
            ) as tmp:
                json.dump(payload, tmp, ensure_ascii=False, indent=2)
                tmp.flush()
                os.fsync(tmp.fileno())
                tmp_path = tmp.name
            os.replace(tmp_path, str(target))
        except Exception:
            if tmp_path and os.path.exists(tmp_path):
                try:
                    os.remove(tmp_path)
                except OSError:
                    pass
            raise

        if audit_logs is not None:
            audit_logs.append({
                "المصدر": str(target.name),
                "النوع": "حفظ ملف قواعد الربط",
                "التفاصيل": f"تم حفظ {len(self.rules)} قاعدة فعالة و {len(self.suspended_rules)} قاعدة معلقة بطريقة ذرية",
            })
        return str(target)


# ==============================================================================
# 13. محرك المطابقة المتدرج — إصلاح P0-2, P1-1, P1-2
# ==============================================================================
def _build_reconcile_row(
    p1_items: List[ConsolidatedAccount],
    p2_items: List[ConsolidatedAccount],
    status: str,
    classification: str,
    note: str,
    currency: str,
    config: Dict[str, Any],
    review_group_id: str = "",
    compute_diffs: bool = True,
    match_key_used: str = "",
    name_compatibility: str = "",
    scope_compatibility: str = "",
    decision_mode: str = "",
    search_completed: str = "نعم",
) -> ReconciliationRow:
    def agg(items: List[ConsolidatedAccount]):
        if not items:
            return "", "", "", "", Decimal("0.00"), Decimal("0.00"), [], ""
        cats = list(dict.fromkeys(x.category_raw or x.category for x in items if (x.category_raw or x.category)))
        regs = list(dict.fromkeys(x.branch_name for x in items if x.branch_name))
        nos = [x.effective_code for x in items if x.effective_code]
        names = [x.effective_name for x in items if x.effective_name]
        deb = sum((x.debit_decimal for x in items), Decimal("0.00"))
        cred = sum((x.credit_decimal for x in items), Decimal("0.00"))
        rids = [rid for x in items for rid in x.source_record_ids]
        srcs = " ; ".join(dict.fromkeys(s for x in items for s in x.source_refs))
        return " + ".join(cats), " + ".join(regs), " + ".join(nos), " + ".join(names), deb, cred, rids, srcs

    cat1, reg1, no1, name1, d1, c1, rids1, srcs1 = agg(p1_items)
    cat2, reg2, no2, name2, d2, c2, rids2, srcs2 = agg(p2_items)

    if compute_diffs:
        fc = compare_financials(d1, c1, d2, c2, config["MIRROR_MODE"], config["TOLERANCE"])
        dd, dc, dn = fc.diff_debit, fc.diff_credit, fc.diff_net
    else:
        dd, dc, dn = None, None, None

    if not decision_mode:
        if status in ("مطابق مؤكد", "فرق رصيد", "تساوي الصافي مع اختلاف المدين/الدائن"):
            decision_mode = "آلي"
        elif status == "موجود في طرف واحد":
            decision_mode = "آلي – طرف واحد"
        elif status == "غير صالح للاستيراد":
            decision_mode = "استثناء استيراد"
        else:
            decision_mode = "يتطلب مراجعة"

    eff_cat = f"{cat1} ≠ {cat2}" if (cat1 and cat2 and cat1 != cat2) else (cat1 or cat2)
    eff_reg = f"{reg1} ≠ {reg2}" if (reg1 and reg2 and reg1 != reg2) else (reg1 or reg2)

    return ReconciliationRow(
        category=eff_cat, region=eff_reg, currency=currency,
        p1_no=no1, p1_name=name1, p1_debit=d1, p1_credit=c1,
        p2_no=no2, p2_name=name2, p2_debit=d2, p2_credit=c2,
        diff_debit=dd, diff_credit=dc, diff_net=dn,
        status=status, classification=classification, note=note,
        p1_record_ids=rids1, p2_record_ids=rids2,
        p1_sources=srcs1, p2_sources=srcs2, review_group_id=review_group_id,
        match_key_used=match_key_used,
        name_compatibility=name_compatibility,
        scope_compatibility=scope_compatibility,
        decision_mode=decision_mode,
        search_completed=search_completed,
    )


def _accounts_match_rule_scope(acc: ConsolidatedAccount, scope: Dict[str, str], scope_type: str = "branch_specific") -> bool:
    if scope.get("currency") and acc.currency_code != scope["currency"]:
        return False
    if scope_type in ("branch_specific", "company_wide"):
        if not scope.get("company") or acc.company_id != scope["company"]:
            return False
    if scope_type in ("branch_specific", "branch_global"):
        if not scope.get("branch") or acc.branch_id != scope["branch"]:
            return False
    if scope.get("category") and acc.category != scope["category"]:
        return False
    if scope.get("account_level") and acc.account_level != scope["account_level"]:
        return False
    return True


def _classify_scope_conflict_type(reason: str) -> str:
    """تحديد نوع تعارض النطاق المحاسبي بصورة مستقلة وواضحة (P0-2)."""
    if "العملة" in reason:
        return "تعارض العملة"
    if "الشركة" in reason:
        return "تعارض الشركة"
    if "الفرع" in reason or "الإقليم" in reason:
        return "تعارض الفرع/الإقليم"
    if "الفئة" in reason:
        return "تعارض الفئة"
    if "مستوى الحساب" in reason:
        return "اختلاف مستوى الحساب"
    return "تعارض النطاق"


def _account_has_descriptive_name(acc: ConsolidatedAccount) -> bool:
    raw_nm = acc.analytic_name or acc.account_name or acc.main_account_name
    if not raw_nm or not raw_nm.strip():
        return False
    norm_nm = normalize_arabic(raw_nm)
    norm_cd = normalize_arabic(acc.effective_code)
    return bool(norm_nm) and (norm_nm != norm_cd)


def reconcile_currency_accounts(
    p1_accounts: List[ConsolidatedAccount],
    p2_accounts: List[ConsolidatedAccount],
    currency: str,
    config: Dict[str, Any],
    rules_registry: SavedRulesRegistry,
    audit_logs: List[Dict[str, str]],
    telemetry: Dict[str, Any],
) -> Tuple[List[ReconciliationRow], List[ReviewGroup], Dict[str, Any]]:
    """
    تنفيذ المراحل 1 إلى 6 لعملة واحدة وإعادة الحسابات المتبقية مع بيانات اكتمال الفحص
    ومرشحي التعارض الصلب لتشخيصها الموحد (داخل العملة وعبر العملات) في المرحلة 7.
    """
    empty_leftovers: Dict[str, Any] = {
        "rem1": {},
        "rem2": {},
        "incomplete_p1": {},
        "incomplete_p2": {},
        "subset_exceeded_p1": {},
        "subset_exceeded_p2": {},
        "incomplete_registry": {},
    }

    if currency == UNKNOWN_CURRENCY:
        rows: List[ReconciliationRow] = []
        for a1 in p1_accounts:
            rows.append(_build_reconcile_row(
                [a1], [], status="يحتاج مراجعة",
                classification="عملة غير محددة — للعرض فقط",
                note=f"العملة غير محددة ({a1.currency_status}) — يمنع الاعتماد والمطابقة",
                currency=currency, config=config, compute_diffs=False,
                match_key_used="بلا", name_compatibility="غير قابل للمقارنة",
                scope_compatibility="تعارض العملة (غير محددة)", decision_mode="يتطلب مراجعة",
                search_completed="غير مطبق",
            ))
        for a2 in p2_accounts:
            rows.append(_build_reconcile_row(
                [], [a2], status="يحتاج مراجعة",
                classification="عملة غير محددة — للعرض فقط",
                note=f"العملة غير محددة ({a2.currency_status}) — يمنع الاعتماد والمطابقة",
                currency=currency, config=config, compute_diffs=False,
                match_key_used="بلا", name_compatibility="غير قابل للمقارنة",
                scope_compatibility="تعارض العملة (غير محددة)", decision_mode="يتطلب مراجعة",
                search_completed="غير مطبق",
            ))
        return rows, [], empty_leftovers

    guard = ScopeAndCategoryGuard(config)
    tol: Decimal = config["TOLERANCE"]
    mirror: bool = bool(config["MIRROR_MODE"])
    sign_mult = Decimal("-1") if mirror else Decimal("1")
    code_name_thresh = float(config.get("CODE_MATCH_NAME_SIMILARITY_THRESHOLD", 80.0))

    rem1: Dict[str, ConsolidatedAccount] = {a.account_uid: a for a in p1_accounts}
    rem2: Dict[str, ConsolidatedAccount] = {a.account_uid: a for a in p2_accounts}
    results: List[ReconciliationRow] = []
    review_groups: List[ReviewGroup] = []
    rg_counter = 1

    # P1: خرائط تتبع عدم اكتمال الفحص مرفوعة قبل register_review_group لضمان انتقالها لكل المراحل
    incomplete_p1: Dict[str, Tuple[int, int, int, str]] = {}
    incomplete_p2: Dict[str, Tuple[int, int, int, str]] = {}
    subset_limit_exceeded_p1: Dict[str, str] = {}
    subset_limit_exceeded_p2: Dict[str, str] = {}
    currency_incomplete_registry: Dict[Tuple[str, str], IncompleteSearchRecord] = {}

    def _inspect_and_record_incomplete(
        side: str, acc: ConsolidatedAccount, ref_id: str, disposition: str
    ) -> Tuple[bool, str, str]:
        """فحص حالة اكتمال البحث للحساب وتسجيل سجل تشخيصي فريد دون تكرار (P1)."""
        inc_map = incomplete_p1 if side == "P1" else incomplete_p2
        sub_map = subset_limit_exceeded_p1 if side == "P1" else subset_limit_exceeded_p2
        uid = acc.account_uid
        if uid in inc_map:
            sc, unsc, tot_c, rsn = inc_map[uid]
            key = (side, uid)
            if key not in currency_incomplete_registry:
                currency_incomplete_registry[key] = IncompleteSearchRecord(
                    side=side, account_uid=uid, currency=acc.currency_code,
                    account_code=acc.effective_code, account_name=acc.effective_name,
                    scanned_candidates=sc, unscanned_candidates=unsc, total_candidates=tot_c,
                    reason=rsn, source_ref=" ; ".join(acc.source_refs),
                    review_group_id=ref_id, current_disposition=disposition,
                )
            elif ref_id and not currency_incomplete_registry[key].review_group_id:
                currency_incomplete_registry[key].review_group_id = ref_id
                currency_incomplete_registry[key].current_disposition = disposition
            return True, f"لا — غير مفحوص {unsc:,}/{tot_c:,}", f"تنبيه: بحث ضبابي جزئي ({unsc:,}/{tot_c:,} مرشح غير مفحوص)"
        if uid in sub_map:
            rsn = sub_map[uid]
            key = (side, uid)
            if key not in currency_incomplete_registry:
                currency_incomplete_registry[key] = IncompleteSearchRecord(
                    side=side, account_uid=uid, currency=acc.currency_code,
                    account_code=acc.effective_code, account_name=acc.effective_name,
                    scanned_candidates=0, unscanned_candidates=0, total_candidates=0,
                    reason=rsn, source_ref=" ; ".join(acc.source_refs),
                    review_group_id=ref_id, current_disposition=disposition,
                )
            return True, "لا — توقف البحث التجميعي", "تنبيه: لم يُستكمل البحث التجميعي"
        return False, "نعم", ""

    def register_review_group(
        ids1: List[str],
        ids2: List[str],
        stage: str,
        reason: str,
        details: str,
        *,
        match_key_used: str = "",
        name_compatibility: str = "",
        scope_compatibility: str = "",
        row_status: str = "يحتاج مراجعة",
    ) -> None:
        nonlocal rg_counter
        items1 = sorted([rem1.pop(k) for k in ids1 if k in rem1], key=lambda a: (a.effective_code, a.norm_name, a.account_uid))
        items2 = sorted([rem2.pop(k) for k in ids2 if k in rem2], key=lambda a: (a.effective_code, a.norm_name, a.account_uid))
        if not items1 and not items2:
            return
        gid = f"RG_{currency}_{rg_counter:04d}"
        rg_counter += 1

        disp_lbl = f"{row_status} ({stage})"
        p1_inc_flags = {a.account_uid: _inspect_and_record_incomplete("P1", a, gid, disp_lbl) for a in items1}
        p2_inc_flags = {a.account_uid: _inspect_and_record_incomplete("P2", a, gid, disp_lbl) for a in items2}
        any_incomplete = any(v[0] for v in p1_inc_flags.values()) or any(v[0] for v in p2_inc_flags.values())

        rg_details = details
        if any_incomplete:
            rg_details += " | تنبيه: أحد الحسابات أو أكثر لم يكتمل فحص جميع مرشحيه (انظر قسم الحسابات المتأثرة بعدم اكتمال الفحص)"

        review_groups.append(
            ReviewGroup(group_id=gid, currency=currency, reason=reason, stage=stage, p1_accounts=items1, p2_accounts=items2, details=rg_details)
        )

        # P2: في حالات المراجعة الفردية (1:1)، عرض الطرفين جنباً إلى جنب في صف واحد لسهولة المراجعة البصرية
        if len(items1) == 1 and len(items2) == 1:
            a1, a2 = items1[0], items2[0]
            inc1, sc_txt1, warn1 = p1_inc_flags[a1.account_uid]
            inc2, sc_txt2, warn2 = p2_inc_flags[a2.account_uid]
            if inc1 and inc2:
                pair_search = f"لا — غير مفحوص (P1: {sc_txt1.replace('لا — ', '')} | P2: {sc_txt2.replace('لا — ', '')})"
            elif inc1:
                pair_search = f"لا — P1: {sc_txt1.replace('لا — ', '')}"
            elif inc2:
                pair_search = f"لا — P2: {sc_txt2.replace('لا — ', '')}"
            else:
                pair_search = "نعم"

            warn_parts = [w for w in (warn1, warn2) if w]
            pair_note = f"[{gid}] {reason} — عرض متقابل (1:1) للمراجعة"
            if warn_parts:
                pair_note += " | " + "؛ ".join(dict.fromkeys(warn_parts))
            pair_note += " | راجع ورقة سجل المراجعة والتدقيق للتفاصيل"

            results.append(_build_reconcile_row(
                [a1], [a2],
                status=row_status,
                classification=f"مجموعة مراجعة ({stage}) [1:1]",
                note=pair_note,
                currency=currency, config=config,
                review_group_id=gid, compute_diffs=False,
                match_key_used=match_key_used or stage,
                name_compatibility=name_compatibility or "يتطلب مراجعة",
                scope_compatibility=scope_compatibility or "يتطلب مراجعة",
                decision_mode="يتطلب مراجعة",
                search_completed=pair_search,
            ))
            return

        # P2: في حالات المجموعات الجماعية (1:N أو N:M)، عرض صفوف مترابطة بنفس معرف المجموعة دون اختلاق مقابلات فردية
        group_tag = f"مقارنة جماعية ({len(items1)} مقابل {len(items2)}) وليست مطابقة فردية"
        for a1 in items1:
            inc1, sc_txt1, warn1 = p1_inc_flags[a1.account_uid]
            note1 = f"[{gid}] {reason} — {group_tag}"
            if warn1:
                note1 += f" | {warn1}"
            note1 += " | راجع ورقة سجل المراجعة والتدقيق للتفاصيل"
            results.append(_build_reconcile_row(
                [a1], [], status=row_status, classification=f"مجموعة مراجعة ({stage}) [{len(items1)}:{len(items2)}]",
                note=note1, currency=currency, config=config,
                review_group_id=gid, compute_diffs=False,
                match_key_used=match_key_used or stage,
                name_compatibility=name_compatibility or "يتطلب مراجعة",
                scope_compatibility=scope_compatibility or "يتطلب مراجعة",
                decision_mode="يتطلب مراجعة",
                search_completed=sc_txt1,
            ))
        for a2 in items2:
            inc2, sc_txt2, warn2 = p2_inc_flags[a2.account_uid]
            note2 = f"[{gid}] {reason} — {group_tag}"
            if warn2:
                note2 += f" | {warn2}"
            note2 += " | راجع ورقة سجل المراجعة والتدقيق للتفاصيل"
            results.append(_build_reconcile_row(
                [], [a2], status=row_status, classification=f"مجموعة مراجعة ({stage}) [{len(items1)}:{len(items2)}]",
                note=note2, currency=currency, config=config,
                review_group_id=gid, compute_diffs=False,
                match_key_used=match_key_used or stage,
                name_compatibility=name_compatibility or "يتطلب مراجعة",
                scope_compatibility=scope_compatibility or "يتطلب مراجعة",
                decision_mode="يتطلب مراجعة",
                search_completed=sc_txt2,
            ))

    def finalize_confirmed_pair(
        items1: List[ConsolidatedAccount],
        items2: List[ConsolidatedAccount],
        basis_label: str,
        extra_note: str = "",
        *,
        match_key_used: str = "",
        name_compatibility: str = "",
        scope_compatibility: str = "متوافق بالكامل",
    ) -> None:
        d1 = sum((x.debit_decimal for x in items1), Decimal("0.00"))
        c1 = sum((x.credit_decimal for x in items1), Decimal("0.00"))
        d2 = sum((x.debit_decimal for x in items2), Decimal("0.00"))
        c2 = sum((x.credit_decimal for x in items2), Decimal("0.00"))
        fc = compare_financials(d1, c1, d2, c2, mirror, tol)

        if fc.outcome == "exact_match":
            st, cls = "مطابق مؤكد", f"مطابق ({basis_label})"
            note = "تطابق تام في المدين والدائن ضمن النطاق المتوافق"
        elif fc.outcome == "net_equal_dc_mismatch":
            st, cls = "تساوي الصافي مع اختلاف المدين/الدائن", f"اختلاف إجماليات ({basis_label})"
            note = f"الصافي متساوٍ لكن إجمالي المدين/الدائن مختلف (فارق مدين: {fc.diff_debit:,.2f}، فارق دائن: {fc.diff_credit:,.2f})"
        else:
            st, cls = "فرق رصيد", f"فرق رصيد ({basis_label})"
            note = f"تطابق الهوية مع وجود فرق رصيد (فارق صافي: {fc.diff_net:,.2f})"

        if extra_note:
            note += f" | {extra_note}"
        results.append(_build_reconcile_row(
            items1, items2, st, cls, note, currency, config, compute_diffs=True,
            match_key_used=match_key_used or basis_label,
            name_compatibility=name_compatibility or "متوافق",
            scope_compatibility=scope_compatibility,
            decision_mode="آلي",
            search_completed="نعم",
        ))

    # ------------------------------------------------------------------
    # المرحلة 1: قواعد الربط المحفوظة والمعتمدة (تسمح بالأسماء البديلة المعتمدة صراحة فقط)
    # ------------------------------------------------------------------
    approved_custom_set = set(build_approved_custom_currencies(config).keys()) | set(rules_registry.approved_custom_currencies)
    for rule in rules_registry.rules:
        ok_rule, rule_err, derived_p1, derived_p2 = _validate_rule_structure(rule, approved_custom_currencies=approved_custom_set)
        if not ok_rule:
            audit_logs.append({"المصدر": f"قاعدة ({rule.get('rule_id', 'بدون معرف')})", "النوع": "تعليق قاعدة غير صالحة أثناء التشغيل", "التفاصيل": rule_err})
            continue

        scope = rule["scope"]
        if scope.get("currency") != currency:
            continue

        k1_req = set(derived_p1)
        k2_req = set(derived_p2)
        r_scope_type = rule.get("scope_type", "branch_specific")

        p1_by_key: Dict[str, List[str]] = defaultdict(list)
        p2_by_key: Dict[str, List[str]] = defaultdict(list)
        p1_uid_to_keys: Dict[str, List[str]] = defaultdict(list)
        p2_uid_to_keys: Dict[str, List[str]] = defaultdict(list)

        for u, a in rem1.items():
            if not _accounts_match_rule_scope(a, scope, r_scope_type):
                continue
            code_n = normalize_arabic(a.effective_code)
            matched_keys = sorted({k for k in k1_req if k == code_n or k == a.norm_name})
            for mk in matched_keys:
                p1_by_key[mk].append(u)
                p1_uid_to_keys[u].append(mk)

        for u, a in rem2.items():
            if not _accounts_match_rule_scope(a, scope, r_scope_type):
                continue
            code_n = normalize_arabic(a.effective_code)
            matched_keys = sorted({k for k in k2_req if k == code_n or k == a.norm_name})
            for mk in matched_keys:
                p2_by_key[mk].append(u)
                p2_uid_to_keys[u].append(mk)

        m1 = sorted(p1_uid_to_keys.keys())
        m2 = sorted(p2_uid_to_keys.keys())
        if not m1 or not m2:
            continue

        missing_p1 = sorted(k1_req - set(p1_by_key.keys()))
        missing_p2 = sorted(k2_req - set(p2_by_key.keys()))
        dup_p1 = {k: uids for k, uids in p1_by_key.items() if len(uids) > 1}
        dup_p2 = {k: uids for k, uids in p2_by_key.items() if len(uids) > 1}
        multi_key_uid_p1 = {u: ks for u, ks in p1_uid_to_keys.items() if len(ks) > 1}
        multi_key_uid_p2 = {u: ks for u, ks in p2_uid_to_keys.items() if len(ks) > 1}

        hard_blocked: List[str] = []
        review_conflicts: List[str] = []
        guard_notes: List[str] = []

        rule_cross_branch = False
        rule_cross_company = False

        if r_scope_type == "company_wide":
            if config.get("ALLOW_COMPANY_WIDE_RULES", False):
                rule_cross_branch = True
            else:
                review_conflicts.append("القاعدة على مستوى الشركة كلها (company_wide) وسياسة ALLOW_COMPANY_WIDE_RULES غير مفعلة")

        if r_scope_type == "branch_global":
            if config.get("ALLOW_BRANCH_GLOBAL_RULES", False):
                rule_cross_company = True
            else:
                review_conflicts.append("القاعدة من نوع branch_global عبر الشركات وسياسة ALLOW_BRANCH_GLOBAL_RULES غير مفعلة")

        for u1 in m1:
            for u2 in m2:
                ok, rev, rsn = guard.check_pair(
                    rem1[u1], rem2[u2],
                    allow_rule_cross_branch=rule_cross_branch,
                    allow_rule_cross_company=rule_cross_company,
                )
                if not ok:
                    (review_conflicts if rev else hard_blocked).append(rsn)
                elif rsn:
                    guard_notes.append(rsn)

        if hard_blocked:
            audit_logs.append({
                "المصدر": f"قاعدة ({rule.get('rule_id')})",
                "النوع": "منع قاعدة ربط لتعارض نطاق صلب",
                "التفاصيل": "؛ ".join(dict.fromkeys(hard_blocked)),
            })
            continue
        if review_conflicts:
            register_review_group(
                m1, m2, "قواعد الربط", f"القاعدة ({rule.get('rule_id')}) تحتاج مراجعة", "؛ ".join(dict.fromkeys(review_conflicts)),
                match_key_used=f"قاعدة ({rule.get('rule_id')})", scope_compatibility="؛ ".join(dict.fromkeys(review_conflicts)),
            )
            continue

        if dup_p1 or dup_p2:
            dup_parts = []
            if dup_p1:
                dup_parts.append(f"مفاتيح مكررة بالطرف الأول: {sorted(dup_p1.keys())}")
            if dup_p2:
                dup_parts.append(f"مفاتيح مكررة بالطرف الثاني: {sorted(dup_p2.keys())}")
            register_review_group(
                m1, m2, "قواعد الربط",
                f"القاعدة ({rule.get('rule_id')}) التقطت أكثر من حساب لنفس المفتاح — لا اعتماد آلي",
                " | ".join(dup_parts),
                match_key_used=f"قاعدة ({rule.get('rule_id')})", scope_compatibility="متوافق",
            )
            continue

        found_keys_p1_cnt = len(p1_by_key)
        found_keys_p2_cnt = len(p2_by_key)
        if multi_key_uid_p1 or multi_key_uid_p2 or (len(m1) != found_keys_p1_cnt) or (len(m2) != found_keys_p2_cnt):
            collision_parts = []
            if multi_key_uid_p1:
                desc1 = [f"{rem1[u].effective_code or rem1[u].effective_name} -> {ks}" for u, ks in multi_key_uid_p1.items()]
                collision_parts.append(f"حسابات تمثل أكثر من مفتاح بالطرف الأول: {'؛ '.join(desc1)}")
            if multi_key_uid_p2:
                desc2 = [f"{rem2[u].effective_code or rem2[u].effective_name} -> {ks}" for u, ks in multi_key_uid_p2.items()]
                collision_parts.append(f"حسابات تمثل أكثر من مفتاح بالطرف الثاني: {'؛ '.join(desc2)}")
            if not collision_parts:
                collision_parts.append(
                    f"عدم تساوي عدد الحسابات الفريدة بعدد المفاتيح الموجودة داخل الطرف "
                    f"(P1: {len(m1)} حساب مقابل {found_keys_p1_cnt} مفتاح | P2: {len(m2)} حساب مقابل {found_keys_p2_cnt} مفتاح)"
                )
            register_review_group(
                m1, m2, "قواعد الربط",
                f"القاعدة ({rule.get('rule_id')}) أخلّت بأحادية المفتاح-الحساب داخل الطرف — يمنع الاعتماد الآلي",
                " | ".join(collision_parts),
                match_key_used=f"قاعدة ({rule.get('rule_id')})", scope_compatibility="متوافق",
            )
            continue

        partial_note = ""
        basis_lbl = "قاعدة معتمدة"
        if missing_p1 or missing_p2:
            miss_parts = []
            if missing_p1:
                miss_parts.append(f"مفاتيح مفقودة بالطرف الأول: {missing_p1}")
            if missing_p2:
                miss_parts.append(f"مفاتيح مفقودة بالطرف الثاني: {missing_p2}")
            miss_summary = " | ".join(miss_parts)
            partial_permitted = bool(config.get("ALLOW_PARTIAL_SAVED_RULES", False)) and bool(rule.get("partial_allowed", False))
            if not partial_permitted:
                register_review_group(
                    m1, m2, "قواعد الربط",
                    f"القاعدة ({rule.get('rule_id')}) غير مكتملة المفاتيح — يمنع الاعتماد الجزئي",
                    miss_summary,
                    match_key_used=f"قاعدة ({rule.get('rule_id')})", scope_compatibility="متوافق",
                )
                continue

            card_mode = rule.get("partial_cardinality_mode") or config.get("PARTIAL_RULE_CARDINALITY_MODE", "group_aggregation")
            if card_mode == "strict_equal_side_counts" and len(m1) != len(m2):
                register_review_group(
                    m1, m2, "قواعد الربط",
                    f"القاعدة الجزئية ({rule.get('rule_id')}) تفرض تساوي عدد الحسابات بين الطرفين (strict_equal_side_counts)",
                    f"عدد الحسابات غير متساوٍ ({len(m1)} بالطرف الأول مقابل {len(m2)} بالطرف الثاني) | {miss_summary}",
                    match_key_used=f"قاعدة ({rule.get('rule_id')})", scope_compatibility="متوافق",
                )
                continue

            basis_lbl = f"قاعدة تجميع جزئي ({len(m1)} مقابل {len(m2)})"
            partial_note = f"تجميع جزئي مصرح به إدارياً ({len(m1)} حساب مقابل {len(m2)} حساب | النمط: {card_mode} | {miss_summary})"
            audit_logs.append({
                "المصدر": f"قاعدة ({rule.get('rule_id')})",
                "النوع": "تطبيق تجميع جزئي مصرح به لقاعدة ربط",
                "التفاصيل": partial_note,
            })
        elif len(m1) > 1 or len(m2) > 1:
            basis_lbl = f"قاعدة تجميع معتمدة ({len(m1)} مقابل {len(m2)})"

        if r_scope_type == "branch_global" and rule_cross_company:
            p1_cos = sorted({rem1[u].company_name for u in m1 if rem1[u].company_name})
            p2_cos = sorted({rem2[u].company_name for u in m2 if rem2[u].company_name})
            audit_logs.append({
                "المصدر": f"قاعدة ({rule.get('rule_id')})",
                "النوع": "تطبيق قاعدة branch_global بإذن إداري",
                "التفاصيل": f"الفرع={scope.get('branch')} | شركات P1={p1_cos} ↔ شركات P2={p2_cos} | المعتمد={rule.get('approved_by')} | السبب={rule.get('reason')}",
            })
        elif r_scope_type == "company_wide" and rule_cross_branch:
            p1_brs = sorted({rem1[u].branch_name for u in m1 if rem1[u].branch_name})
            p2_brs = sorted({rem2[u].branch_name for u in m2 if rem2[u].branch_name})
            audit_logs.append({
                "المصدر": f"قاعدة ({rule.get('rule_id')})",
                "النوع": "تطبيق قاعدة company_wide بإذن إداري",
                "التفاصيل": f"الشركة={scope.get('company')} | فروع P1={p1_brs} ↔ فروع P2={p2_brs} | المعتمد={rule.get('approved_by')} | السبب={rule.get('reason')}",
            })

        items1 = [rem1.pop(k) for k in m1]
        items2 = [rem2.pop(k) for k in m2]
        rnote = f"قاعدة ({rule.get('rule_id')}) [{r_scope_type}] معتمدة بواسطة {rule.get('approved_by')}: {rule.get('reason')}"
        if guard_notes:
            rnote += " | " + "؛ ".join(dict.fromkeys(guard_notes))
        if partial_note:
            rnote += f" | {partial_note}"
        scope_lbl = "متوافق بالكامل" if not guard_notes else "؛ ".join(dict.fromkeys(guard_notes))
        finalize_confirmed_pair(
            items1, items2, basis_lbl, rnote,
            match_key_used=f"قاعدة معتمدة ({rule.get('rule_id')})",
            name_compatibility="اسم بديل/ربط معتمد بقاعدة موثقة",
            scope_compatibility=scope_lbl,
        )

    # ------------------------------------------------------------------
    # المرحلتان 2 و 3: تطابق الكود (مع فحص توافق الاسم الإلزامي — P0-1) ثم الاسم الموحّد
    # ------------------------------------------------------------------
    def run_exact_key_stage(key_fn, stage_label: str, basis_label: str, verify_name_on_code_match: bool = False) -> None:
        p1_map: Dict[str, List[str]] = defaultdict(list)
        p2_map: Dict[str, List[str]] = defaultdict(list)
        for uid, a in rem1.items():
            k = key_fn(a)
            if k:
                p1_map[k].append(uid)
        for uid, a in rem2.items():
            k = key_fn(a)
            if k:
                p2_map[k].append(uid)

        for key in sorted(set(p1_map).intersection(set(p2_map))):
            u1s = [u for u in p1_map[key] if u in rem1]
            u2s = [u for u in p2_map[key] if u in rem2]
            if not u1s or not u2s:
                continue

            adj: Dict[Tuple[str, str], List[Tuple[Tuple[str, str], bool, str]]] = defaultdict(list)
            for u1 in u1s:
                for u2 in u2s:
                    ok, rev, rsn = guard.check_pair(rem1[u1], rem2[u2])
                    if ok or rev:
                        adj[("P1", u1)].append((("P2", u2), ok, rsn))
                        adj[("P2", u2)].append((("P1", u1), ok, rsn))

            visited: Set[Tuple[str, str]] = set()
            for start in sorted(adj.keys()):
                if start in visited:
                    continue
                comp_p1, comp_p2, all_ok, reasons = [], [], True, []
                q = deque([start])
                visited.add(start)
                while q:
                    node = q.popleft()
                    (comp_p1 if node[0] == "P1" else comp_p2).append(node[1])
                    for nxt, is_ok, rsn in adj[node]:
                        if not is_ok:
                            all_ok = False
                        if rsn:
                            reasons.append(rsn)
                        if nxt not in visited:
                            visited.add(nxt)
                            q.append(nxt)

                uniq_reasons = list(dict.fromkeys(reasons))
                if len(comp_p1) == 1 and len(comp_p2) == 1 and all_ok:
                    a1_cand = rem1[comp_p1[0]]
                    a2_cand = rem2[comp_p2[0]]
                    scope_lbl = "متوافق بالكامل" if not uniq_reasons else "؛ ".join(uniq_reasons)

                    # P0-1: فحص توافق الاسم الإلزامي عند تطابق رقم الحساب
                    if verify_name_on_code_match:
                        has_nm1 = _account_has_descriptive_name(a1_cand)
                        has_nm2 = _account_has_descriptive_name(a2_cand)
                        if has_nm1 and has_nm2:
                            eff_sim, raw_sim, name_flags = evaluate_name_match(a1_cand.effective_name, a2_cand.effective_name)
                            if name_flags or eff_sim < code_name_thresh:
                                flag_txt = f" | تحذيرات الهوية: {'؛ '.join(name_flags)}" if name_flags else ""
                                detail_txt = (
                                    f"تطابق رقم الحساب ({key}) لكن الاسم مختلف جوهرياً بين "
                                    f"«{a1_cand.effective_name}» و«{a2_cand.effective_name}» "
                                    f"(تشابه فعلي {eff_sim:.1f}%، خام {raw_sim:.1f}%، الحد المطلوب {code_name_thresh:.0f}%){flag_txt}"
                                )
                                audit_logs.append({
                                    "المصدر": f"{currency} | كود {key}",
                                    "النوع": "تطابق رقم مع تعارض اسم – مراجعة",
                                    "التفاصيل": detail_txt,
                                })
                                register_review_group(
                                    comp_p1, comp_p2,
                                    "تطابق رقم مع تعارض اسم – مراجعة",
                                    f"تطابق رقم الحساب ({key}) مع تعارض اسم الحساب ({eff_sim:.0f}%)",
                                    detail_txt,
                                    match_key_used="رقم الحساب",
                                    name_compatibility=f"متعارض ({eff_sim:.0f}%)",
                                    scope_compatibility=scope_lbl,
                                    row_status="تطابق رقم مع تعارض اسم – مراجعة",
                                )
                                continue
                            name_comp_lbl = f"متطابق ({eff_sim:.0f}%)" if eff_sim >= 99.5 else f"متوافق ({eff_sim:.0f}%)"
                            extra_n = f"توافق الاسم {eff_sim:.0f}%" + (f" | {scope_lbl}" if uniq_reasons else "")
                            finalize_confirmed_pair(
                                [rem1.pop(comp_p1[0])], [rem2.pop(comp_p2[0])], basis_label, extra_n,
                                match_key_used="رقم الحساب + توافق الاسم",
                                name_compatibility=name_comp_lbl,
                                scope_compatibility=scope_lbl,
                            )
                        elif has_nm1 != has_nm2:
                            detail_txt = (
                                f"تطابق رقم الحساب ({key}) لكن الاسم الوصفي مفقود في أحد الطرفين "
                                f"(«{a1_cand.effective_name}» مقابل «{a2_cand.effective_name}») — يحتاج مراجعة"
                            )
                            register_review_group(
                                comp_p1, comp_p2,
                                "تطابق رقم مع تعارض اسم – مراجعة",
                                f"تطابق رقم الحساب ({key}) مع غياب الاسم الوصفي في أحد الطرفين",
                                detail_txt,
                                match_key_used="رقم الحساب",
                                name_compatibility="مفقود في أحد الطرفين",
                                scope_compatibility=scope_lbl,
                                row_status="تطابق رقم مع تعارض اسم – مراجعة",
                            )
                        else:
                            extra_n = "مطابقة برقم الحساب (كلا الطرفين بلا اسم وصفي)" + (f" | {scope_lbl}" if uniq_reasons else "")
                            finalize_confirmed_pair(
                                [rem1.pop(comp_p1[0])], [rem2.pop(comp_p2[0])], basis_label, extra_n,
                                match_key_used="رقم الحساب",
                                name_compatibility="بلا اسم وصفي في الطرفين",
                                scope_compatibility=scope_lbl,
                            )
                    else:
                        finalize_confirmed_pair(
                            [rem1.pop(comp_p1[0])], [rem2.pop(comp_p2[0])], basis_label, "؛ ".join(uniq_reasons),
                            match_key_used="الاسم الموحّد",
                            name_compatibility="متطابق (100%)",
                            scope_compatibility=scope_lbl,
                        )
                else:
                    rsn_txt = "؛ ".join(uniq_reasons) if uniq_reasons else f"تعدد المرشحين لنفس المفتاح ({key})"
                    register_review_group(
                        comp_p1, comp_p2, stage_label, f"{stage_label} ({key}) يتطلب مراجعة", rsn_txt,
                        match_key_used=basis_label,
                        name_compatibility="متطابق" if not verify_name_on_code_match else "يتطلب مراجعة",
                        scope_compatibility="؛ ".join(uniq_reasons) if uniq_reasons else "تعدد مرشحين",
                    )

    run_exact_key_stage(lambda a: a.effective_code, "تطابق الكود", "رقم الحساب", verify_name_on_code_match=True)
    run_exact_key_stage(lambda a: a.norm_name, "تطابق الاسم الموحّد", "الاسم الموحّد", verify_name_on_code_match=False)

    # ------------------------------------------------------------------
    # المرحلة 4: التشابه الضبابي مع تتبع اكتمال الفحص على مستوى كل حساب (P0-3)
    # ------------------------------------------------------------------
    t_fuzzy = time.perf_counter()
    fuzzy_thresh = float(config["FUZZY_CANDIDATE_THRESHOLD"])
    ambig_margin = float(config["FUZZY_AMBIGUITY_MARGIN"])
    ngram_size = int(config["FUZZY_NGRAM_SIZE"])
    stage4_p1_total = len(rem1)
    stage4_p2_total = len(rem2)
    total_possible = stage4_p1_total * stage4_p2_total
    telemetry["fuzzy_total_possible_pairs"] += total_possible

    feats1 = {u: prepare_name_features(a.effective_name, ngram_size) for u, a in rem1.items()}
    feats2 = {u: prepare_name_features(a.effective_name, ngram_size) for u, a in rem2.items()}

    use_blocking = bool(config["FUZZY_BLOCKING_ENABLED"]) and (total_possible > int(config["FUZZY_EXACT_SCAN_LIMIT"]))
    candidate_pairs: List[Tuple[str, str]] = []
    scanned_p2_by_p1: Dict[str, Set[str]] = defaultdict(set)
    scanned_p1_by_p2: Dict[str, Set[str]] = defaultdict(set)

    if use_blocking:
        telemetry["fuzzy_blocking_used"] = True
        cand_pairs, unidx1, unidx2 = generate_blocking_candidates(feats1, feats2)
        cand_set = set(cand_pairs)

        fallback_limit = int(config["FUZZY_FALLBACK_MAX_PAIRS"])
        fallback_needed_1 = len(unidx1) * len(rem2)
        fallback_needed_2 = len(unidx2) * len(rem1)

        if unidx1:
            if fallback_needed_1 <= fallback_limit:
                for u1 in sorted(unidx1):
                    for u2 in sorted(rem2.keys()):
                        cand_set.add((u1, u2))
                telemetry["fuzzy_fallback_pairs"] += fallback_needed_1
            else:
                telemetry["fuzzy_unindexed_records"] += len(unidx1)

        if unidx2:
            if fallback_needed_2 <= fallback_limit:
                for u2 in sorted(unidx2):
                    for u1 in sorted(rem1.keys()):
                        cand_set.add((u1, u2))
                telemetry["fuzzy_fallback_pairs"] += fallback_needed_2
            else:
                telemetry["fuzzy_unindexed_records"] += len(unidx2)

        candidate_pairs = sorted(cand_set)
        for u1, u2 in candidate_pairs:
            scanned_p2_by_p1[u1].add(u2)
            scanned_p1_by_p2[u2].add(u1)

        unscanned = max(0, total_possible - len(candidate_pairs))
        telemetry["fuzzy_unscanned_pairs"] += unscanned
        if unscanned > 0:
            telemetry["fuzzy_full_coverage_verified"] = False
            # P0-3: تسجيل عدم اكتمال الفحص لكل حساب لم يُفحص جميع مرشحيه المقابلين
            for u1 in rem1:
                sc = len(scanned_p2_by_p1.get(u1, set()))
                if sc < stage4_p2_total:
                    incomplete_p1[u1] = (
                        sc,
                        stage4_p2_total - sc,
                        stage4_p2_total,
                        "لم يُفحص كامل المرشحين المقابلين بسبب حدود الفهرسة الضبابية التقريبية",
                    )
            for u2 in rem2:
                sc = len(scanned_p1_by_p2.get(u2, set()))
                if sc < stage4_p1_total:
                    incomplete_p2[u2] = (
                        sc,
                        stage4_p1_total - sc,
                        stage4_p1_total,
                        "لم يُفحص كامل المرشحين المقابلين بسبب حدود الفهرسة الضبابية التقريبية",
                    )
            audit_logs.append({
                "المصدر": f"المرحلة 4 ({currency})",
                "النوع": "تفعيل الفهرسة الضبابية التقريبية",
                "التفاصيل": (
                    f"إجمالي الأزواج={total_possible:,} | أزواج الفهرسة={len(candidate_pairs):,} | "
                    f"أزواج لم تُفحص={unscanned:,} | حسابات متأثرة بعدم اكتمال الفحص={len(incomplete_p1) + len(incomplete_p2)}"
                ),
            })
    else:
        for u1 in rem1:
            for u2 in rem2:
                candidate_pairs.append((u1, u2))

    telemetry["fuzzy_pairs_after_blocking"] += len(candidate_pairs)

    edges_p1: Dict[str, List[Tuple[float, float, str, List[str], bool, str]]] = defaultdict(list)
    edges_p2: Dict[str, List[Tuple[float, float, str, List[str], bool, str]]] = defaultdict(list)

    for u1, u2 in candidate_pairs:
        a1, a2 = rem1[u1], rem2[u2]
        ok, rev, guard_reason = guard.check_pair(a1, a2)
        if not ok and not rev:
            _, raw_s, _ = evaluate_prepared_name_match(feats1[u1], feats2[u2])
            if raw_s >= fuzzy_thresh:
                audit_logs.append({
                    "المصدر": f"{currency} | {a1.effective_name} ↔ {a2.effective_name}",
                    "النوع": "منع مرشح ضبابي لتعارض نطاق صلب",
                    "التفاصيل": f"تشابه {raw_s:.0f}% لكن الحارس منع الربط: {guard_reason}",
                })
            continue

        telemetry["fuzzy_pairs_after_guard"] += 1
        eff_sim, raw_sim, name_flags = evaluate_prepared_name_match(feats1[u1], feats2[u2])
        if eff_sim >= fuzzy_thresh or (name_flags and raw_sim >= fuzzy_thresh):
            edges_p1[u1].append((raw_sim, eff_sim, u2, name_flags, ok, guard_reason))
            edges_p2[u2].append((raw_sim, eff_sim, u1, name_flags, ok, guard_reason))

    kept_edges: Dict[Tuple[str, str], Tuple[float, float, List[str], bool, str]] = {}
    for u1, lst in edges_p1.items():
        best_raw = max(x[0] for x in lst)
        for raw_s, eff_s, u2, flags, ok, grsn in lst:
            if (best_raw - raw_s) <= ambig_margin:
                kept_edges[(u1, u2)] = (raw_s, eff_s, flags, ok, grsn)
    for u2, lst in edges_p2.items():
        best_raw = max(x[0] for x in lst)
        for raw_s, eff_s, u1, flags, ok, grsn in lst:
            if (best_raw - raw_s) <= ambig_margin:
                kept_edges[(u1, u2)] = (raw_s, eff_s, flags, ok, grsn)

    fuzzy_adj: Dict[Tuple[str, str], List[Tuple[str, str]]] = defaultdict(list)
    for (u1, u2) in kept_edges:
        fuzzy_adj[("P1", u1)].append(("P2", u2))
        fuzzy_adj[("P2", u2)].append(("P1", u1))

    visited_f: Set[Tuple[str, str]] = set()
    f_comps: List[Tuple[List[str], List[str]]] = []
    for node in sorted(fuzzy_adj.keys()):
        if node in visited_f:
            continue
        c1, c2 = [], []
        q = deque([node])
        visited_f.add(node)
        while q:
            cn = q.popleft()
            (c1 if cn[0] == "P1" else c2).append(cn[1])
            for nxt in fuzzy_adj[cn]:
                if nxt not in visited_f:
                    visited_f.add(nxt)
                    q.append(nxt)
        f_comps.append((sorted(c1), sorted(c2)))

    f_comps.sort(key=lambda comp: ([rem1[u].identity_key for u in comp[0]], [rem2[u].identity_key for u in comp[1]]))

    for comp_p1, comp_p2 in f_comps:
        comp_flags: List[str] = []
        comp_guard_reasons: List[str] = []
        max_eff = 0.0
        has_guard_conflict = False
        for u1 in comp_p1:
            for u2 in comp_p2:
                if (u1, u2) in kept_edges:
                    _, eff_s, fl, ok, grsn = kept_edges[(u1, u2)]
                    max_eff = max(max_eff, eff_s)
                    comp_flags.extend(fl)
                    if not ok and grsn:
                        has_guard_conflict = True
                        comp_guard_reasons.append(grsn)

        uniq_flags = list(dict.fromkeys(comp_flags))
        uniq_guard = list(dict.fromkeys(comp_guard_reasons))
        parts = ["تجميع ثنائي مستقل عن الترتيب ولا يُعتمد آلياً"]
        if uniq_guard:
            parts.append(f"سبب الحارس: {'؛ '.join(uniq_guard)}")
        if uniq_flags:
            parts.append(f"تحذيرات الهوية: {'؛ '.join(uniq_flags)}")

        if has_guard_conflict:
            stage_lbl = "مطابقة ضبابية مع تعارض حارس"
        elif uniq_flags:
            stage_lbl = "تعارض هوية اسم مركب"
        else:
            stage_lbl = "مطابقة ضبابية"

        register_review_group(
            comp_p1, comp_p2, stage_lbl,
            f"مجموعة مرشحين ضبابية ({len(comp_p1)} مقابل {len(comp_p2)}، أعلى ثقة {max_eff:.0f}%)",
            " | ".join(parts),
            match_key_used="تشابه الاسم الضبابي",
            name_compatibility=f"تشابه تقريبي ({max_eff:.0f}%)" + (" – تعارض هوية" if uniq_flags else ""),
            scope_compatibility="؛ ".join(uniq_guard) if uniq_guard else "متوافق",
        )

    telemetry["fuzzy_seconds"] += (time.perf_counter() - t_fuzzy)

    # ------------------------------------------------------------------
    # المرحلة 5: تساوي المبلغ دون دليل هوية (مراجعة فقط)
    # ------------------------------------------------------------------
    amt_p1: Dict[Decimal, List[str]] = defaultdict(list)
    amt_p2: Dict[Decimal, List[str]] = defaultdict(list)
    for u1, a1 in rem1.items():
        amt_p1[a1.net_decimal.quantize(Decimal("0.01"))].append(u1)
    for u2, a2 in rem2.items():
        amt_p2[(a2.net_decimal * sign_mult).quantize(Decimal("0.01"))].append(u2)

    for amt_key in sorted(set(amt_p1).intersection(set(amt_p2))):
        g1 = [u for u in amt_p1[amt_key] if u in rem1]
        g2 = [u for u in amt_p2[amt_key] if u in rem2]
        if not g1 or not g2:
            continue
        scoped_g1: Set[str] = set()
        scoped_g2: Set[str] = set()
        for u1 in g1:
            for u2 in g2:
                ok, rev, _ = guard.check_pair(rem1[u1], rem2[u2])
                if ok or rev:
                    scoped_g1.add(u1)
                    scoped_g2.add(u2)
        if scoped_g1 and scoped_g2:
            register_review_group(
                sorted(scoped_g1), sorted(scoped_g2),
                "تساوي المبلغ فقط",
                f"تساوي الصافي ({amt_key:,.2f}) دون دليل هوية مستقل — يمنع الاعتماد الآلي",
                f"مرشحون متنافسون: {len(scoped_g1)} مقابل {len(scoped_g2)}",
                match_key_used="تساوي المبلغ فقط",
                name_compatibility="مختلف (بلا دليل هوية)",
                scope_compatibility="متوافق أو قابل للمراجعة",
            )

    # ------------------------------------------------------------------
    # المرحلة 6: المقترحات التجميعية المتداخلة عبر Connected Components
    # ------------------------------------------------------------------
    all_subset_proposals: List[Tuple[str, str, List[Tuple[str, ...]]]] = []

    def collect_subset_proposals(one_dict: Dict[str, ConsolidatedAccount], many_dict: Dict[str, ConsolidatedAccount], direction: str) -> None:
        max_size = int(config["MAX_SUBSET_SIZE"])
        max_pool = int(config["MAX_SUBSET_POOL"])

        for one_uid, one_acc in one_dict.items():
            compat_many = []
            for m_uid, m_acc in many_dict.items():
                ok, _, _ = guard.check_pair(
                    one_acc if direction == "1:N" else m_acc,
                    m_acc if direction == "1:N" else one_acc,
                )
                if ok:
                    compat_many.append(m_uid)

            if len(compat_many) < 2:
                continue
            if len(compat_many) > max_pool:
                msg = f"توقف البحث التجميعي ({direction}): عدد المرشحين {len(compat_many)} يتجاوز الحد الآمن ({max_pool})"
                (subset_limit_exceeded_p1 if direction == "1:N" else subset_limit_exceeded_p2)[one_uid] = msg
                audit_logs.append({"المصدر": f"{currency} | {one_acc.effective_name}", "النوع": "تجاوز حد البحث التجميعي", "التفاصيل": msg})
                continue

            target_net = one_acc.net_decimal if direction == "1:N" else (one_acc.net_decimal * sign_mult)
            mult = sign_mult if direction == "1:N" else Decimal("1")

            combos: List[Tuple[str, ...]] = []
            for r_size in range(2, min(max_size, len(compat_many)) + 1):
                for combo in itertools.combinations(sorted(compat_many), r_size):
                    c_sum = sum((many_dict[k].net_decimal * mult for k in combo), Decimal("0.00"))
                    if abs(c_sum - target_net) <= tol:
                        combos.append(combo)
            if combos:
                all_subset_proposals.append((direction, one_uid, combos))

    collect_subset_proposals(rem1, rem2, "1:N")
    collect_subset_proposals(rem2, rem1, "N:1")

    sub_adj: Dict[Tuple[str, str], Set[Tuple[str, str]]] = defaultdict(set)
    node_to_proposals: Dict[Tuple[str, str], List[str]] = defaultdict(list)

    for direction, one_uid, combos in all_subset_proposals:
        one_node = ("P1", one_uid) if direction == "1:N" else ("P2", one_uid)
        many_side = "P2" if direction == "1:N" else "P1"
        one_acc = rem1[one_uid] if direction == "1:N" else rem2[one_uid]
        many_dict = rem2 if direction == "1:N" else rem1

        for combo in combos:
            combo_desc = " + ".join(f"{many_dict[m].effective_name}({many_dict[m].net_decimal:,.2f})" for m in combo)
            prop_txt = f"[{direction}: {one_acc.effective_name}({one_acc.net_decimal:,.2f}) ↔ ({combo_desc})]"
            node_to_proposals[one_node].append(prop_txt)
            for m_uid in combo:
                m_node = (many_side, m_uid)
                sub_adj[one_node].add(m_node)
                sub_adj[m_node].add(one_node)

    visited_sub: Set[Tuple[str, str]] = set()
    sub_comps: List[Tuple[List[str], List[str], List[str]]] = []
    for start in sorted(sub_adj.keys()):
        if start in visited_sub:
            continue
        c1, c2, props = [], [], []
        q = deque([start])
        visited_sub.add(start)
        while q:
            cn = q.popleft()
            (c1 if cn[0] == "P1" else c2).append(cn[1])
            props.extend(node_to_proposals.get(cn, []))
            for nxt in sorted(sub_adj[cn]):
                if nxt not in visited_sub:
                    visited_sub.add(nxt)
                    q.append(nxt)
        sub_comps.append((sorted(c1), sorted(c2), list(dict.fromkeys(props))))

    sub_comps.sort(key=lambda comp: ([rem1[u].identity_key for u in comp[0]], [rem2[u].identity_key for u in comp[1]]))

    for comp_p1, comp_p2, prop_list in sub_comps:
        stage_lbl = "مطابقة تجميعية متداخلة" if len(prop_list) > 1 else "مطابقة تجميعية"
        register_review_group(
            comp_p1, comp_p2, stage_lbl,
            f"مقترح تجميعي ({len(comp_p1)} مقابل {len(comp_p2)}) بعدد {len(prop_list)} توليفة مرشحة — لا يُعتمد من المبلغ وحده",
            " | ".join(prop_list),
            match_key_used="تجميع مبالغ (1:N / N:1)",
            name_compatibility="تجميع عدة حسابات – مراجعة",
            scope_compatibility="متوافق",
        )

    leftovers = {
        "rem1": rem1,
        "rem2": rem2,
        "incomplete_p1": {u: info for u, info in incomplete_p1.items() if u in rem1},
        "incomplete_p2": {u: info for u, info in incomplete_p2.items() if u in rem2},
        "subset_exceeded_p1": {u: msg for u, msg in subset_limit_exceeded_p1.items() if u in rem1},
        "subset_exceeded_p2": {u: msg for u, msg in subset_limit_exceeded_p2.items() if u in rem2},
        "incomplete_registry": currency_incomplete_registry,
    }
    return results, review_groups, leftovers


def _resolve_unmatched_and_scope_rejections(
    pool_p1: Dict[str, ConsolidatedAccount],
    pool_p2: Dict[str, ConsolidatedAccount],
    incomplete_p1: Dict[str, Tuple[int, int, int, str]],
    incomplete_p2: Dict[str, Tuple[int, int, int, str]],
    subset_exceeded_p1: Dict[str, str],
    subset_exceeded_p2: Dict[str, str],
    config: Dict[str, Any],
    audit_logs: List[Dict[str, str]],
    existing_incomplete_registry: Optional[Dict[Tuple[str, str], IncompleteSearchRecord]] = None,
) -> Tuple[List[ReconciliationRow], List[RejectedCandidate], List[IncompleteSearchRecord]]:
    """
    المرحلة 7 الموحّدة (P0-2 و P0-3):
    1. كشف المرشحين المرفوضين بسبب تعارض النطاق (الشركة، الفرع/الإقليم، العملة، الفئة، المستوى)
       عبر نفس العملة وعبر العملات المختلفة، وعرضهم بحالة «مرشح موجود – مرفوض بسبب تعارض النطاق».
    2. تمييز الحسابات التي لم يكتمل فحص مرشحيها بسبب حدود الفهرسة أو التجميع بحالة «لم يكتمل البحث عن مقابل».
    3. عدم تصنيف أي حساب كـ «موجود في طرف واحد» إلا بعد اكتمال نطاق البحث وتأكد غياب مرشح مرفوض.
    """
    guard = ScopeAndCategoryGuard(config)
    fuzzy_thresh = float(config["FUZZY_CANDIDATE_THRESHOLD"])
    ngram_size = int(config["FUZZY_NGRAM_SIZE"])

    rejected_candidates: List[RejectedCandidate] = []
    p1_rej_map: Dict[str, List[RejectedCandidate]] = defaultdict(list)
    p2_rej_map: Dict[str, List[RejectedCandidate]] = defaultdict(list)
    seen_pairs: Set[Tuple[str, str]] = set()
    rej_counter = 1

    def _record_rejection(u1: str, u2: str, signal: str, sim: float) -> None:
        nonlocal rej_counter
        if (u1, u2) in seen_pairs:
            return
        a1, a2 = pool_p1[u1], pool_p2[u2]
        ok, _, reason = guard.check_pair(a1, a2)
        if ok:
            return
        seen_pairs.add((u1, u2))
        conflict_type = _classify_scope_conflict_type(reason)
        rid = f"REJ_{rej_counter:04d}"
        rej_counter += 1
        rc = RejectedCandidate(
            rejection_id=rid,
            conflict_type=conflict_type,
            match_signal=signal,
            reason=reason,
            name_similarity=round(sim, 1),
            p1_account=a1,
            p2_account=a2,
        )
        rejected_candidates.append(rc)
        p1_rej_map[u1].append(rc)
        p2_rej_map[u2].append(rc)
        audit_logs.append({
            "المصدر": f"{rid} | {a1.effective_code or a1.effective_name} ↔ {a2.effective_code or a2.effective_name}",
            "النوع": f"مرشح مرفوض بسبب {conflict_type}",
            "التفاصيل": f"إشارة التطابق={signal} (تشابه الاسم {sim:.0f}%) | السبب: {reason}",
        })

    if pool_p1 and pool_p2:
        # 1. تطابق رقم الحساب عبر كل المتبقي (يكشف تعارض الفرع والشركة والعملة)
        p1_by_code: Dict[str, List[str]] = defaultdict(list)
        p2_by_code: Dict[str, List[str]] = defaultdict(list)
        for u1, a1 in pool_p1.items():
            if a1.effective_code:
                p1_by_code[a1.effective_code].append(u1)
        for u2, a2 in pool_p2.items():
            if a2.effective_code:
                p2_by_code[a2.effective_code].append(u2)
        for code in sorted(set(p1_by_code).intersection(set(p2_by_code))):
            for u1 in p1_by_code[code]:
                for u2 in p2_by_code[code]:
                    eff_s, _, _ = evaluate_name_match(pool_p1[u1].effective_name, pool_p2[u2].effective_name)
                    _record_rejection(u1, u2, f"تطابق رقم الحساب ({code})", eff_s)

        # 2. تطابق الاسم الموحّد عبر كل المتبقي
        p1_by_name: Dict[str, List[str]] = defaultdict(list)
        p2_by_name: Dict[str, List[str]] = defaultdict(list)
        for u1, a1 in pool_p1.items():
            if a1.norm_name:
                p1_by_name[a1.norm_name].append(u1)
        for u2, a2 in pool_p2.items():
            if a2.norm_name:
                p2_by_name[a2.norm_name].append(u2)
        for nm in sorted(set(p1_by_name).intersection(set(p2_by_name))):
            for u1 in p1_by_name[nm]:
                for u2 in p2_by_name[nm]:
                    _record_rejection(u1, u2, "تطابق الاسم الموحّد", 100.0)

        # 3. تشابه ضبابي مرتفع بين المتبقي غير المرصود بعد (باستخدام blocking عند كبر الحجم)
        feats1 = {u: prepare_name_features(a.effective_name, ngram_size) for u, a in pool_p1.items()}
        feats2 = {u: prepare_name_features(a.effective_name, ngram_size) for u, a in pool_p2.items()}
        if len(pool_p1) * len(pool_p2) > int(config["FUZZY_EXACT_SCAN_LIMIT"]):
            diag_pairs, _, _ = generate_blocking_candidates(feats1, feats2)
        else:
            diag_pairs = [(u1, u2) for u1 in pool_p1 for u2 in pool_p2]

        for u1, u2 in diag_pairs:
            if (u1, u2) in seen_pairs:
                continue
            eff_s, raw_s, _ = evaluate_prepared_name_match(feats1[u1], feats2[u2])
            if max(eff_s, raw_s) >= fuzzy_thresh:
                _record_rejection(u1, u2, f"تشابه اسم ضبابي ({max(eff_s, raw_s):.0f}%)", max(eff_s, raw_s))

    rows: List[ReconciliationRow] = []
    # P1: سجل تشخيصي موحد وفريد للحسابات المتأثرة بعدم اكتمال الفحص (يشمل المراجعات والمرفوضين والمتبقي)
    incomplete_registry: Dict[Tuple[str, str], IncompleteSearchRecord] = dict(existing_incomplete_registry or {})

    def _upsert_incomplete(
        side: str, acc: ConsolidatedAccount, sc: int, unsc: int, tot_c: int,
        reason: str, ref_id: str, disposition: str,
    ) -> None:
        key = (side, acc.account_uid)
        if key not in incomplete_registry:
            incomplete_registry[key] = IncompleteSearchRecord(
                side=side, account_uid=acc.account_uid, currency=acc.currency_code,
                account_code=acc.effective_code, account_name=acc.effective_name,
                scanned_candidates=sc, unscanned_candidates=unsc, total_candidates=tot_c,
                reason=reason, source_ref=" ; ".join(acc.source_refs),
                review_group_id=ref_id, current_disposition=disposition,
            )
        elif ref_id and not incomplete_registry[key].review_group_id:
            incomplete_registry[key].review_group_id = ref_id
            incomplete_registry[key].current_disposition = disposition

    def _scope_brief(acc: ConsolidatedAccount) -> str:
        return f"شركة:{acc.company_name or '-'} / فرع:{acc.branch_name or '-'} / فئة:{acc.category_raw or acc.category or '-'} / عملة:{acc.currency_code}"

    # 5.1 (v2.3.7): دمج المرشح المرفوض بسبب تعارض النطاق في حالة 1:1 (ضمن نفس العملة) في صف متقابل واحد
    # مع إبقاء تعارض العملة في صفين منفصلين لمنع خلط العملات في الإجماليات، وإبقاء حالات 1:N / N:M منفصلة ومترابطة بمعرف الرفض
    paired_rej_p1: Set[str] = set()
    paired_rej_p2: Set[str] = set()

    for rc in rejected_candidates:
        u1 = rc.p1_account.account_uid
        u2 = rc.p2_account.account_uid
        if u1 in paired_rej_p1 or u2 in paired_rej_p2:
            continue
        if len(p1_rej_map[u1]) != 1 or len(p2_rej_map[u2]) != 1:
            continue
        a1, a2 = rc.p1_account, rc.p2_account
        if a1.currency_code != a2.currency_code:
            # لا يُدمج صفان بعملتين مختلفتين في صف واحد لمنع خلط العملات في الإجماليات
            continue

        paired_rej_p1.add(u1)
        paired_rej_p2.add(u2)
        disp_lbl = f"مرشح مرفوض لتعارض النطاق ({rc.conflict_type}) [1:1]"

        inc_parts: List[str] = []
        sc_parts: List[str] = []
        if u1 in incomplete_p1:
            sc1, unsc1, tot1, rsn1 = incomplete_p1[u1]
            _upsert_incomplete("P1", a1, sc1, unsc1, tot1, rsn1, rc.rejection_id, disp_lbl)
            sc_parts.append(f"P1: غير مفحوص {unsc1:,}/{tot1:,}")
            inc_parts.append(f"بحث ضبابي جزئي P1 ({unsc1:,}/{tot1:,})")
        elif u1 in subset_exceeded_p1:
            _upsert_incomplete("P1", a1, 0, 0, 0, subset_exceeded_p1[u1], rc.rejection_id, disp_lbl)
            sc_parts.append("P1: توقف البحث التجميعي")
            inc_parts.append("لم يُستكمل البحث التجميعي P1")

        if u2 in incomplete_p2:
            sc2, unsc2, tot2, rsn2 = incomplete_p2[u2]
            _upsert_incomplete("P2", a2, sc2, unsc2, tot2, rsn2, rc.rejection_id, disp_lbl)
            sc_parts.append(f"P2: غير مفحوص {unsc2:,}/{tot2:,}")
            inc_parts.append(f"بحث ضبابي جزئي P2 ({unsc2:,}/{tot2:,})")
        elif u2 in subset_exceeded_p2:
            _upsert_incomplete("P2", a2, 0, 0, 0, subset_exceeded_p2[u2], rc.rejection_id, disp_lbl)
            sc_parts.append("P2: توقف البحث التجميعي")
            inc_parts.append("لم يُستكمل البحث التجميعي P2")

        pair_sc_label = ("لا — " + " | ".join(sc_parts)) if sc_parts else "نعم"
        pair_note = (
            f"[{rc.rejection_id}] عرض متقابل (1:1) مرفوض — {rc.reason} | "
            f"نطاق الطرف الأول: ({_scope_brief(a1)}) ↔ نطاق الطرف الثاني: ({_scope_brief(a2)})"
        )
        if inc_parts:
            pair_note += " | تنبيه: " + "؛ ".join(inc_parts)

        rows.append(_build_reconcile_row(
            [a1], [a2],
            status="مرشح موجود – مرفوض بسبب تعارض النطاق",
            classification=f"{rc.conflict_type} [1:1]",
            note=pair_note,
            currency=a1.currency_code, config=config,
            review_group_id=rc.rejection_id, compute_diffs=False,
            match_key_used=rc.match_signal,
            name_compatibility=f"تشابه ({rc.name_similarity:.0f}%)",
            scope_compatibility=rc.conflict_type,
            decision_mode="مرفوض لتعارض النطاق – مراجعة",
            search_completed=pair_sc_label,
        ))

    # إصدار صفوف الطرف الأول المتبقية (غير المدمجة في 1:1)
    for u1 in sorted(pool_p1.keys()):
        if u1 in paired_rej_p1:
            continue
        a1 = pool_p1[u1]
        if u1 in p1_rej_map:
            rejs = p1_rej_map[u1]
            primary = rejs[0]
            rej_ids = ", ".join(r.rejection_id for r in rejs[:5])
            conflict_types = "؛ ".join(dict.fromkeys(r.conflict_type for r in rejs))
            opponents = " ؛ ".join(
                f"[{r.rejection_id}] مقابل ({r.p2_account.effective_code} - {r.p2_account.effective_name} | {_scope_brief(r.p2_account)}): {r.reason}"
                for r in rejs[:3]
            )
            if len(rejs) == 1 and primary.p1_account.currency_code != primary.p2_account.currency_code:
                opponents += f" | فُصل الصفان لمنع خلط العملات في الإجماليات ({primary.p1_account.currency_code} ≠ {primary.p2_account.currency_code})"
            if u1 in incomplete_p1:
                sc, unsc, tot_c, rsn = incomplete_p1[u1]
                _upsert_incomplete("P1", a1, sc, unsc, tot_c, rsn, rej_ids, f"مرشح مرفوض لتعارض النطاق ({conflict_types})")
                sc_label = f"لا — غير مفحوص {unsc:,}/{tot_c:,} (وُجد مرشح متعارض)"
                opponents += f" | تنبيه: بحث ضبابي جزئي ({unsc:,}/{tot_c:,} مرشح غير مفحوص)"
            elif u1 in subset_exceeded_p1:
                _upsert_incomplete("P1", a1, 0, 0, 0, subset_exceeded_p1[u1], rej_ids, f"مرشح مرفوض لتعارض النطاق ({conflict_types})")
                sc_label = "لا — توقف البحث التجميعي (وُجد مرشح متعارض)"
                opponents += " | تنبيه: لم يُستكمل البحث التجميعي"
            else:
                sc_label = "نعم"

            rows.append(_build_reconcile_row(
                [a1], [],
                status="مرشح موجود – مرفوض بسبب تعارض النطاق",
                classification=conflict_types,
                note=opponents,
                currency=a1.currency_code, config=config,
                review_group_id=rej_ids, compute_diffs=False,
                match_key_used=primary.match_signal,
                name_compatibility=f"تشابه ({primary.name_similarity:.0f}%)",
                scope_compatibility=conflict_types,
                decision_mode="مرفوض لتعارض النطاق – مراجعة",
                search_completed=sc_label,
            ))
        elif u1 in incomplete_p1:
            sc, unsc, tot_c, rsn = incomplete_p1[u1]
            _upsert_incomplete("P1", a1, sc, unsc, tot_c, rsn, "", "لم يكتمل البحث عن مقابل")
            rows.append(_build_reconcile_row(
                [a1], [],
                status="لم يكتمل البحث عن مقابل",
                classification="فحص ضبابي غير مكتمل (حدود الفهرسة)",
                note=f"لم يُفحص {unsc:,} من أصل {tot_c:,} مرشحاً في {config['PARTY2_LABEL']} ({rsn}) — لا يُصنّف كطرف واحد مؤكد",
                currency=a1.currency_code, config=config, compute_diffs=False,
                match_key_used="فهرسة ضبابية جزئية",
                name_compatibility="لم يُفحص بالكامل",
                scope_compatibility="غير محسوم",
                decision_mode="يتطلب مراجعة",
                search_completed=f"لا — غير مفحوص {unsc:,}/{tot_c:,}",
            ))
        elif u1 in subset_exceeded_p1:
            _upsert_incomplete("P1", a1, 0, 0, 0, subset_exceeded_p1[u1], "", "لم يكتمل البحث عن مقابل")
            rows.append(_build_reconcile_row(
                [a1], [],
                status="لم يكتمل البحث عن مقابل",
                classification="لم يُستكمل البحث التجميعي بسبب حد الأداء",
                note=subset_exceeded_p1[u1],
                currency=a1.currency_code, config=config, compute_diffs=False,
                match_key_used="بحث تجميعي متوقف",
                name_compatibility="غير محسوم",
                scope_compatibility="غير محسوم",
                decision_mode="يتطلب مراجعة",
                search_completed="لا — توقف البحث التجميعي",
            ))
        else:
            rows.append(_build_reconcile_row(
                [a1], [],
                status="موجود في طرف واحد",
                classification=f"في {config['PARTY1_LABEL']} فقط",
                note=f"اكتمل البحث ولا يوجد مقابل في {config['PARTY2_LABEL']}",
                currency=a1.currency_code, config=config, compute_diffs=True,
                match_key_used="بلا مقابل",
                name_compatibility="لا يوجد مقابل",
                scope_compatibility="غير منطبق",
                decision_mode="آلي – طرف واحد",
                search_completed="نعم",
            ))

    # إصدار صفوف الطرف الثاني المتبقية (غير المدمجة في 1:1)
    for u2 in sorted(pool_p2.keys()):
        if u2 in paired_rej_p2:
            continue
        a2 = pool_p2[u2]
        if u2 in p2_rej_map:
            rejs = p2_rej_map[u2]
            primary = rejs[0]
            rej_ids = ", ".join(r.rejection_id for r in rejs[:5])
            conflict_types = "؛ ".join(dict.fromkeys(r.conflict_type for r in rejs))
            opponents = " ؛ ".join(
                f"[{r.rejection_id}] مقابل ({r.p1_account.effective_code} - {r.p1_account.effective_name} | {_scope_brief(r.p1_account)}): {r.reason}"
                for r in rejs[:3]
            )
            if len(rejs) == 1 and primary.p1_account.currency_code != primary.p2_account.currency_code:
                opponents += f" | فُصل الصفان لمنع خلط العملات في الإجماليات ({primary.p1_account.currency_code} ≠ {primary.p2_account.currency_code})"
            if u2 in incomplete_p2:
                sc, unsc, tot_c, rsn = incomplete_p2[u2]
                _upsert_incomplete("P2", a2, sc, unsc, tot_c, rsn, rej_ids, f"مرشح مرفوض لتعارض النطاق ({conflict_types})")
                sc_label = f"لا — غير مفحوص {unsc:,}/{tot_c:,} (وُجد مرشح متعارض)"
                opponents += f" | تنبيه: بحث ضبابي جزئي ({unsc:,}/{tot_c:,} مرشح غير مفحوص)"
            elif u2 in subset_exceeded_p2:
                _upsert_incomplete("P2", a2, 0, 0, 0, subset_exceeded_p2[u2], rej_ids, f"مرشح مرفوض لتعارض النطاق ({conflict_types})")
                sc_label = "لا — توقف البحث التجميعي (وُجد مرشح متعارض)"
                opponents += " | تنبيه: لم يُستكمل البحث التجميعي"
            else:
                sc_label = "نعم"

            rows.append(_build_reconcile_row(
                [], [a2],
                status="مرشح موجود – مرفوض بسبب تعارض النطاق",
                classification=conflict_types,
                note=opponents,
                currency=a2.currency_code, config=config,
                review_group_id=rej_ids, compute_diffs=False,
                match_key_used=primary.match_signal,
                name_compatibility=f"تشابه ({primary.name_similarity:.0f}%)",
                scope_compatibility=conflict_types,
                decision_mode="مرفوض لتعارض النطاق – مراجعة",
                search_completed=sc_label,
            ))
        elif u2 in incomplete_p2:
            sc, unsc, tot_c, rsn = incomplete_p2[u2]
            _upsert_incomplete("P2", a2, sc, unsc, tot_c, rsn, "", "لم يكتمل البحث عن مقابل")
            rows.append(_build_reconcile_row(
                [], [a2],
                status="لم يكتمل البحث عن مقابل",
                classification="فحص ضبابي غير مكتمل (حدود الفهرسة)",
                note=f"لم يُفحص {unsc:,} من أصل {tot_c:,} مرشحاً في {config['PARTY1_LABEL']} ({rsn}) — لا يُصنّف كطرف واحد مؤكد",
                currency=a2.currency_code, config=config, compute_diffs=False,
                match_key_used="فهرسة ضبابية جزئية",
                name_compatibility="لم يُفحص بالكامل",
                scope_compatibility="غير محسوم",
                decision_mode="يتطلب مراجعة",
                search_completed=f"لا — غير مفحوص {unsc:,}/{tot_c:,}",
            ))
        elif u2 in subset_exceeded_p2:
            _upsert_incomplete("P2", a2, 0, 0, 0, subset_exceeded_p2[u2], "", "لم يكتمل البحث عن مقابل")
            rows.append(_build_reconcile_row(
                [], [a2],
                status="لم يكتمل البحث عن مقابل",
                classification="لم يُستكمل البحث التجميعي بسبب حد الأداء",
                note=subset_exceeded_p2[u2],
                currency=a2.currency_code, config=config, compute_diffs=False,
                match_key_used="بحث تجميعي متوقف",
                name_compatibility="غير محسوم",
                scope_compatibility="غير محسوم",
                decision_mode="يتطلب مراجعة",
                search_completed="لا — توقف البحث التجميعي",
            ))
        else:
            rows.append(_build_reconcile_row(
                [], [a2],
                status="موجود في طرف واحد",
                classification=f"في {config['PARTY2_LABEL']} فقط",
                note=f"اكتمل البحث ولا يوجد مقابل في {config['PARTY1_LABEL']}",
                currency=a2.currency_code, config=config, compute_diffs=True,
                match_key_used="بلا مقابل",
                name_compatibility="لا يوجد مقابل",
                scope_compatibility="غير منطبق",
                decision_mode="آلي – طرف واحد",
                search_completed="نعم",
            ))

    incomplete_records = sorted(
        incomplete_registry.values(),
        key=lambda r: (r.currency, r.side, r.account_uid),
    )
    return rows, rejected_candidates, incomplete_records


# ==============================================================================
# 14. بصمة السجلات والتحقق الصارم من Manifest والمنسّق العام (P1-2, P1-3)
# ==============================================================================
_SHA256_REF_RE = re.compile(r"^sha256:[0-9a-fA-F]{64}$")
_APPROVED_URI_RE = re.compile(r"^(?:https://|s3://|gs://|urn:)\S+$")


def compute_records_fingerprint(
    p1_records: List[SourceRecord],
    p2_records: List[SourceRecord],
) -> str:
    """حساب بصمة SHA-256 حتمية لمحتوى السجلات المستلمة لربطها بمرجع التحقق المسبق (P1-3)."""
    canonical_rows: List[str] = []
    for rec in list(p1_records) + list(p2_records):
        canonical_rows.append(
            "|".join([
                rec.side,
                rec.record_id,
                rec.company_id,
                rec.branch_id,
                rec.category,
                rec.currency_code,
                rec.account_level,
                rec.effective_code,
                rec.norm_name,
                str(rec.debit_decimal),
                str(rec.credit_decimal),
                str(rec.net_decimal),
                "1" if rec.is_valid else "0",
            ])
        )
    canonical_rows.sort()
    digest = hashlib.sha256("\n".join(canonical_rows).encode("utf-8")).hexdigest()
    return f"sha256:{digest}"


def _parse_iso8601_with_tz(val: Any) -> Tuple[Optional[datetime], str]:
    """تحليل تاريخ ISO-8601 مع اشتراط منطقة زمنية صريحة (مثل Z أو +03:00)."""
    if not isinstance(val, str) or not val.strip():
        return None, "حقل verified_at مفقود أو غير نصي"
    s = val.strip()
    if "T" not in s and " " not in s:
        return None, f"حقل verified_at '{s}' يجب أن يكون طابعاً زمنياً كاملاً بصيغة ISO-8601 (مع وقت ومنطقة زمنية)"
    iso_norm = f"{s[:-1]}+00:00" if s.endswith(("Z", "z")) else s
    try:
        dt = datetime.fromisoformat(iso_norm)
    except ValueError:
        return None, f"حقل verified_at '{s}' ليس تاريخاً صالحاً بصيغة ISO-8601"
    if dt.tzinfo is None or dt.utcoffset() is None:
        return None, f"حقل verified_at '{s}' يفتقر لمنطقة زمنية صريحة (مثل Z أو +03:00)"
    return dt, ""


def _validate_evidence_ref(
    val: Any,
    verify_local_file: bool = True,
) -> Tuple[bool, str, str]:
    """
    التحقق من صيغة evidence_ref.
    يعيد: (is_valid, evidence_type_label, error_or_status_detail).
    """
    if not isinstance(val, str) or not val.strip():
        return False, "missing", "حقل evidence_ref مفقود أو غير نصي"
    s = val.strip()
    if _SHA256_REF_RE.fullmatch(s):
        return True, "sha256_digest", s.lower()
    if _APPROVED_URI_RE.fullmatch(s):
        return True, "uri", s
    if s.startswith("file://"):
        local_p = s[len("file://"):]
        if not local_p:
            return False, "invalid_file_uri", "مسار file:// فارغ"
        exists = Path(local_p).is_file()
        if verify_local_file and not exists:
            return False, "missing_local_file", f"ملف الدليل المحلي غير موجود: '{local_p}'"
        note = "ملف محلي متحقق الوجود" if exists else "ملف محلي لم يُتحقق من وجوده وفق الإعداد"
        return True, "local_file", f"{s} ({note})"
    return (
        False,
        "invalid_format",
        f"صيغة evidence_ref '{s}' غير مقبولة — يجب أن تكون sha256:<64hex> أو رابط معتمد (https://, s3://, gs://, urn:) أو file://<مسار>",
    )


def validate_prevalidated_manifest(
    manifest: Any,
    actual_records_fingerprint: str,
    *,
    require_records_hash: bool = False,
    verify_local_file: bool = True,
) -> Tuple[bool, List[str], str, bool]:
    """
    P1-3 (v2.3.4): تحقق صارم من PREVALIDATED_RECORDS_MANIFEST.
    يعيد: (is_valid, errors, summary_text, records_hash_bound).
    """
    errors: List[str] = []
    if not isinstance(manifest, dict):
        return False, ["PREVALIDATED_RECORDS_MANIFEST مفقود أو ليس قاموساً صالحاً"], "", False

    source_val = manifest.get("source")
    approved_by = manifest.get("approved_by")
    if not isinstance(source_val, str) or not source_val.strip():
        errors.append("حقل source مفقود أو غير نصي")
    if not isinstance(approved_by, str) or not approved_by.strip():
        errors.append("حقل approved_by مفقود أو غير نصي")

    dt_val, dt_err = _parse_iso8601_with_tz(manifest.get("verified_at"))
    if dt_err:
        errors.append(dt_err)

    ev_ok, ev_type, ev_info = _validate_evidence_ref(manifest.get("evidence_ref"), verify_local_file=verify_local_file)
    if not ev_ok:
        errors.append(ev_info)

    records_hash_bound = False
    supplied_hash = manifest.get("records_sha256")
    if supplied_hash is not None and str(supplied_hash).strip() != "":
        sh_str = str(supplied_hash).strip()
        if not _SHA256_REF_RE.fullmatch(sh_str):
            errors.append(f"حقل records_sha256 '{sh_str}' ليس بصيغة sha256:<64hex> صالحة")
        elif sh_str.lower() != actual_records_fingerprint.lower():
            errors.append(
                f"عدم تطابق بصمة السجلات (records_sha256): المصرّح بها ({sh_str.lower()}) ≠ بصمة البيانات الفعلية ({actual_records_fingerprint})"
            )
        else:
            records_hash_bound = True
    elif require_records_hash:
        errors.append("حقل records_sha256 إلزامي وفق REQUIRE_PREVALIDATED_RECORDS_HASH ولم يتم تمريره")

    if errors:
        return False, errors, "", False

    bound_lbl = "بصمة السجلات متحققة ومطابقة" if records_hash_bound else "تحقق صيغة المرجع فقط (غير مربوط بـ records_sha256)"
    summary = (
        f"المصدر={source_val.strip()} | المعتمد={approved_by.strip()} | "
        f"تاريخ التحقق={dt_val.isoformat()} | الدليل[{ev_type}]={ev_info} | "
        f"حالة الربط={bound_lbl} | بصمة السجلات الفعلية={actual_records_fingerprint}"
    )
    return True, [], summary, records_hash_bound


@dataclass
class EngineRunOutput:
    results: List[ReconciliationRow]
    review_groups: List[ReviewGroup]
    rejected_candidates: List[RejectedCandidate]
    incomplete_search_records: List[IncompleteSearchRecord]
    p1_raw_records: List[SourceRecord]
    p2_raw_records: List[SourceRecord]
    p1_exceptions: List[SourceRecord]
    p2_exceptions: List[SourceRecord]
    sheet_import_results: List[SheetImportResult]
    control_records: List[SourceRecord]
    zero_excluded_records: List[SourceRecord]
    suspended_rules: List[Dict[str, Any]]
    audit_logs: List[Dict[str, str]]
    currency_totals: Dict[str, Dict[str, Decimal]]
    ingestion_summary: Dict[str, int]
    row_accounting_summary: Dict[str, int]
    ingestion_mode: str
    coverage_verified: bool
    row_accounting_verified: bool
    source_ingestion_verified: bool
    fuzzy_full_coverage_verified: bool
    both_sides_have_data: bool
    has_blocking_import_errors: bool
    has_unknown_currency_records: bool
    has_pending_reviews: bool
    has_confirmed_differences: bool
    report_certified: bool                 # اعتماد كامل فقط (يشترط source_ingestion_verified=True)
    prevalidated_match_certified: bool     # اعتماد مطابقة فقط على سجلات مجهزة مسبقاً بمرجع تحقق موثق
    certification_badge: str               # شارة الاعتماد الصريحة في التقرير والملخص
    prevalidated_manifest_summary: str     # ملخص مرجع التحقق المسبق بعد فحص صيغته وبصمته
    records_fingerprint: str               # بصمة SHA-256 لمحتوى السجلات المدخلة
    prevalidated_hash_bound: bool          # هل تم ربط manifest ببصمة السجلات الفعلية
    fully_reconciled_zero_diff: bool
    certification_blockers: List[str]
    performance: Dict[str, Any]


def run_reconciliation_pipeline(
    p1_valid: List[SourceRecord],
    p1_exceptions: List[SourceRecord],
    p2_valid: List[SourceRecord],
    p2_exceptions: List[SourceRecord],
    config: Optional[Dict[str, Any]] = None,
    rules_registry: Optional[SavedRulesRegistry] = None,
    audit_logs: Optional[List[Dict[str, str]]] = None,
    sheet_import_results: Optional[List[SheetImportResult]] = None,
    ingest_seconds: float = 0.0,
) -> EngineRunOutput:
    cfg = {**DEFAULT_CONFIG, **(config or {})}
    rules = rules_registry or SavedRulesRegistry([])
    logs = audit_logs if audit_logs is not None else []
    sheets_res = sheet_import_results or []

    # P2-1: تسجيل كافة القواعد المعلقة في سجل التدقيق
    for sr in rules.suspended_rules:
        logs.append({
            "المصدر": f"قاعدة ربط معلقة ({sr.get('rule_id', 'بدون معرف')})",
            "النوع": "ملخص قاعدة معلقة",
            "التفاصيل": sr.get("_suspension_reason", "سبب غير محدد"),
        })

    tracemalloc.start()
    t_start = time.perf_counter()

    p1_active_raw, p1_ctrl_ok, p1_ctrl_rev = separate_control_records(
        p1_valid, cfg["HIERARCHY_MODE"], cfg["TOLERANCE"], logs,
        cfg["ALLOW_COMPANY_WIDE_CONTROL_PARENT"], cfg["ALLOW_MIXED_BRANCH_CONTROL_PARENT"],
        cfg["ALLOW_CONTROL_PARENT_WITHOUT_COMPANY"],
    )
    p2_active_raw, p2_ctrl_ok, p2_ctrl_rev = separate_control_records(
        p2_valid, cfg["HIERARCHY_MODE"], cfg["TOLERANCE"], logs,
        cfg["ALLOW_COMPANY_WIDE_CONTROL_PARENT"], cfg["ALLOW_MIXED_BRANCH_CONTROL_PARENT"],
        cfg["ALLOW_CONTROL_PARENT_WITHOUT_COMPANY"],
    )

    p1_cons_all = consolidate_records(p1_active_raw, cfg["CONSOLIDATION_POLICY"], "P1", logs)
    p2_cons_all = consolidate_records(p2_active_raw, cfg["CONSOLIDATION_POLICY"], "P2", logs)

    zero_excluded_ids: Set[str] = set()
    p1_active_cons: List[ConsolidatedAccount] = []
    p2_active_cons: List[ConsolidatedAccount] = []

    for acc in p1_cons_all:
        if cfg["EXCLUDE_ZERO_FROM_ACTIVE_MATCH"] and acc.currency_code != UNKNOWN_CURRENCY and acc.debit_decimal == 0 and acc.credit_decimal == 0:
            zero_excluded_ids.update(acc.source_record_ids)
        else:
            p1_active_cons.append(acc)
    for acc in p2_cons_all:
        if cfg["EXCLUDE_ZERO_FROM_ACTIVE_MATCH"] and acc.currency_code != UNKNOWN_CURRENCY and acc.debit_decimal == 0 and acc.credit_decimal == 0:
            zero_excluded_ids.update(acc.source_record_ids)
        else:
            p2_active_cons.append(acc)

    for rec in p1_valid + p2_valid:
        if rec.record_id in zero_excluded_ids:
            rec.control_status = "صفر مستبعد من النشاط"

    telemetry: Dict[str, Any] = {
        "fuzzy_blocking_used": False,
        "fuzzy_full_coverage_verified": True,
        "fuzzy_total_possible_pairs": 0,
        "fuzzy_pairs_after_blocking": 0,
        "fuzzy_fallback_pairs": 0,
        "fuzzy_unscanned_pairs": 0,
        "fuzzy_unindexed_records": 0,
        "fuzzy_pairs_after_guard": 0,
        "fuzzy_seconds": 0.0,
    }
    all_currencies = sorted({a.currency_code for a in p1_active_cons} | {a.currency_code for a in p2_active_cons})
    all_results: List[ReconciliationRow] = []
    all_review_groups: List[ReviewGroup] = []
    pool_p1: Dict[str, ConsolidatedAccount] = {}
    pool_p2: Dict[str, ConsolidatedAccount] = {}
    all_inc_p1: Dict[str, Tuple[int, int, int, str]] = {}
    all_inc_p2: Dict[str, Tuple[int, int, int, str]] = {}
    all_sub_exc_p1: Dict[str, str] = {}
    all_sub_exc_p2: Dict[str, str] = {}
    all_inc_registry: Dict[Tuple[str, str], IncompleteSearchRecord] = {}

    for curr in all_currencies:
        sub1 = [a for a in p1_active_cons if a.currency_code == curr]
        sub2 = [a for a in p2_active_cons if a.currency_code == curr]
        res, rgs, left = reconcile_currency_accounts(sub1, sub2, curr, cfg, rules, logs, telemetry)
        all_results.extend(res)
        all_review_groups.extend(rgs)
        pool_p1.update(left["rem1"])
        pool_p2.update(left["rem2"])
        all_inc_p1.update(left["incomplete_p1"])
        all_inc_p2.update(left["incomplete_p2"])
        all_sub_exc_p1.update(left["subset_exceeded_p1"])
        all_sub_exc_p2.update(left["subset_exceeded_p2"])
        all_inc_registry.update(left["incomplete_registry"])

    # المرحلة 7 الموحدة: تشخيص تعارضات النطاق (بما فيها تعارض العملة) وتوحيد سجل الفحص غير المكتمل
    stage7_rows, all_rejected_candidates, all_incomplete_records = _resolve_unmatched_and_scope_rejections(
        pool_p1, pool_p2, all_inc_p1, all_inc_p2, all_sub_exc_p1, all_sub_exc_p2, cfg, logs,
        existing_incomplete_registry=all_inc_registry,
    )
    all_results.extend(stage7_rows)

    for ctrl, c_status, c_detail in p1_ctrl_rev:
        all_results.append(ReconciliationRow(
            category=ctrl.category_raw or ctrl.category, region=ctrl.branch_name, currency=ctrl.currency_code,
            p1_no=ctrl.effective_code, p1_name=ctrl.effective_name, p1_debit=ctrl.debit_decimal, p1_credit=ctrl.credit_decimal,
            p2_no="", p2_name="", p2_debit=Decimal("0.00"), p2_credit=Decimal("0.00"),
            diff_debit=None, diff_credit=None, diff_net=None,
            status=c_status, classification=f"{c_status} (الطرف الأول)",
            note=f"{c_detail} | المصدر: {ctrl.source_file} [{ctrl.source_sheet}:صف {ctrl.source_row}]",
            p1_record_ids=[ctrl.record_id], p1_sources=f"{ctrl.source_file} | {ctrl.source_sheet} | صف {ctrl.source_row}", match_key_used="رقابي", scope_compatibility="فحص رقابي", decision_mode="يتطلب مراجعة",
        ))
    for ctrl, c_status, c_detail in p2_ctrl_rev:
        all_results.append(ReconciliationRow(
            category=ctrl.category_raw or ctrl.category, region=ctrl.branch_name, currency=ctrl.currency_code,
            p1_no="", p1_name="", p1_debit=Decimal("0.00"), p1_credit=Decimal("0.00"),
            p2_no=ctrl.effective_code, p2_name=ctrl.effective_name, p2_debit=ctrl.debit_decimal, p2_credit=ctrl.credit_decimal,
            diff_debit=None, diff_credit=None, diff_net=None,
            status=c_status, classification=f"{c_status} (الطرف الثاني)",
            note=f"{c_detail} | المصدر: {ctrl.source_file} [{ctrl.source_sheet}:صف {ctrl.source_row}]",
            p2_record_ids=[ctrl.record_id], p2_sources=f"{ctrl.source_file} | {ctrl.source_sheet} | صف {ctrl.source_row}", match_key_used="رقابي", scope_compatibility="فحص رقابي", decision_mode="يتطلب مراجعة",
        ))
    for exc in p1_exceptions:
        all_results.append(ReconciliationRow(
            category=exc.category_raw or exc.category, region=exc.branch_name, currency=exc.currency_code,
            p1_no=exc.effective_code, p1_name=exc.effective_name, p1_debit=exc.debit_decimal, p1_credit=exc.credit_decimal,
            p2_no="", p2_name="", p2_debit=Decimal("0.00"), p2_credit=Decimal("0.00"),
            diff_debit=None, diff_credit=None, diff_net=None,
            status="غير صالح للاستيراد", classification="استثناء استيراد (الطرف الأول)",
            note="؛ ".join(exc.import_warnings) + f" | صف {exc.source_row}",
            p1_record_ids=[exc.record_id], p1_sources=f"{exc.source_file} | {exc.source_sheet} | صف {exc.source_row}", match_key_used="استيراد", scope_compatibility="استثناء استيراد", decision_mode="استثناء استيراد", search_completed="غير مطبق",
        ))
    for exc in p2_exceptions:
        all_results.append(ReconciliationRow(
            category=exc.category_raw or exc.category, region=exc.branch_name, currency=exc.currency_code,
            p1_no="", p1_name="", p1_debit=Decimal("0.00"), p1_credit=Decimal("0.00"),
            p2_no=exc.effective_code, p2_name=exc.effective_name, p2_debit=exc.debit_decimal, p2_credit=exc.credit_decimal,
            diff_debit=None, diff_credit=None, diff_net=None,
            status="غير صالح للاستيراد", classification="استثناء استيراد (الطرف الثاني)",
            note="؛ ".join(exc.import_warnings) + f" | صف {exc.source_row}",
            p2_record_ids=[exc.record_id], p2_sources=f"{exc.source_file} | {exc.source_sheet} | صف {exc.source_row}", match_key_used="استيراد", scope_compatibility="استثناء استيراد", decision_mode="استثناء استيراد", search_completed="غير مطبق",
        ))

    all_raw = p1_valid + p1_exceptions + p2_valid + p2_exceptions
    all_raw_ids = {r.record_id for r in all_raw}
    seen_counts: Dict[str, int] = defaultdict(int)
    for r in all_results:
        for rid in r.p1_record_ids + r.p2_record_ids:
            seen_counts[rid] += 1
    for ctrl in p1_ctrl_ok + p2_ctrl_ok:
        seen_counts[ctrl.record_id] += 1
    for zid in zero_excluded_ids:
        seen_counts[zid] += 1

    missing_ids = all_raw_ids - set(seen_counts.keys())
    duplicated_ids = {rid for rid, cnt in seen_counts.items() if cnt > 1}
    coverage_ok = (len(missing_ids) == 0) and (len(duplicated_ids) == 0)
    if not coverage_ok:
        raise AssertionError(f"فشل فحص التغطية! مفقود: {missing_ids} | مكرر: {duplicated_ids}")

    row_acct_summary = {
        "post_header_rows": sum(s.row_accounting.post_header_rows for s in sheets_res),
        "valid_rows": sum(s.row_accounting.valid_rows for s in sheets_res),
        "exception_rows": sum(s.row_accounting.exception_rows for s in sheets_res),
        "excluded_total_rows": sum(s.row_accounting.excluded_total_rows for s in sheets_res),
        "blank_rows": sum(s.row_accounting.blank_rows for s in sheets_res),
        "classified_other_rows": sum(s.row_accounting.classified_other_rows for s in sheets_res),
    }

    # حساب بصمة SHA-256 لمحتوى السجلات المستلمة (P1-3)
    records_fingerprint = compute_records_fingerprint(p1_valid + p1_exceptions, p2_valid + p2_exceptions)

    # P0-2 & P1-2: فصل قاطع بين مسار الملفات ومسار السجلات المجهزة مسبقاً
    has_sheet_results = len(sheets_res) > 0
    p1_has_sheets = any(s.side == "P1" for s in sheets_res)
    p2_has_sheets = any(s.side == "P2" for s in sheets_res)
    all_sides_have_sheets = has_sheet_results and p1_has_sheets and p2_has_sheets
    row_accounting_ok = all_sides_have_sheets and all(s.row_accounting.verified for s in sheets_res)

    # P1-3: تحقق صارم من PREVALIDATED_RECORDS_MANIFEST (ISO-8601 بمنطقة زمنية + صيغة evidence_ref + بصمة السجلات)
    pre_requested = bool(cfg.get("PREVALIDATED_RECORDS_MODE", False))
    pre_manifest = cfg.get("PREVALIDATED_RECORDS_MANIFEST")
    pre_manifest_errors: List[str] = []
    pre_manifest_summary = ""
    pre_hash_bound = False
    prevalidated_mode_ok = False

    if pre_requested:
        prevalidated_mode_ok, pre_manifest_errors, pre_manifest_summary, pre_hash_bound = validate_prevalidated_manifest(
            pre_manifest,
            records_fingerprint,
            require_records_hash=bool(cfg.get("REQUIRE_PREVALIDATED_RECORDS_HASH", False)),
            verify_local_file=bool(cfg.get("PREVALIDATED_VERIFY_LOCAL_EVIDENCE_EXISTS", True)),
        )
        logs.append({
            "المصدر": "PREVALIDATED_RECORDS_MANIFEST",
            "النوع": "فحص مرجع السجلات المجهزة مسبقاً",
            "التفاصيل": (
                f"صالح={prevalidated_mode_ok} | manifest={json.dumps(pre_manifest, ensure_ascii=False, default=str)} | "
                f"بصمة السجلات={records_fingerprint} | أخطاء={'؛ '.join(pre_manifest_errors) if pre_manifest_errors else 'لا يوجد'}"
            ),
        })

    # P1-2: عند وجود أي sheet_import_results لا يُتحول إلى وضع prevalidated_records إطلاقاً
    if all_sides_have_sheets:
        ingestion_mode = "file_sheets"
    elif has_sheet_results:
        ingestion_mode = "incomplete_file_sheets"
    elif prevalidated_mode_ok:
        ingestion_mode = "prevalidated_records"
        logs.append({
            "المصدر": "مسار الإدخال",
            "النوع": "وضع السجلات المجهزة مسبقاً (لم يُنفذ التحقق من استيعاب الملفات)",
            "التفاصيل": f"التحقق الصفّي من الملفات غير مطبق في هذه الجلسة | {pre_manifest_summary}",
        })
    else:
        ingestion_mode = "unverified_direct_records"

    ingestion_summary = {
        "files_read": len({(s.side, s.source_file) for s in sheets_res}),
        "total_sheets": len(sheets_res),
        "data_sheets": sum(1 for s in sheets_res if s.status == "ingested" and s.ingested_valid_rows > 0),
        "empty_sheets": sum(1 for s in sheets_res if s.status == "empty_sheet"),
        "header_only_sheets": sum(1 for s in sheets_res if s.status == "header_only"),
        "blocking_sheets": sum(1 for s in sheets_res if s.blocking),
        "p1_valid_records": len(p1_valid),
        "p2_valid_records": len(p2_valid),
        "total_exceptions": len(p1_exceptions) + len(p2_exceptions),
    }

    both_sides_have_data = (len(p1_valid) > 0) and (len(p2_valid) > 0)
    blocking_sheets = [s for s in sheets_res if s.blocking]

    has_unknown_currency = any(
        (r.currency_code == UNKNOWN_CURRENCY) or (r.currency_status in ("missing", "unknown", "ambiguous", "conflict"))
        for r in all_raw
    )

    fuzzy_full_ok = bool(telemetry["fuzzy_full_coverage_verified"])

    blockers: List[str] = []
    if not both_sides_have_data:
        blockers.append(
            f"لا توجد بيانات محاسبية كافية على الطرفين (الطرف الأول={len(p1_valid)}، الطرف الثاني={len(p2_valid)})"
        )
    if blocking_sheets:
        blockers.append(f"توجد {len(blocking_sheets)} أوراق غير مستوعبة أو ملتبسة الترويسة")

    if ingestion_mode == "file_sheets":
        if not row_accounting_ok:
            blockers.append(
                "فشل تطابق المحاسبة على مستوى الصفوف في مسار الملفات — يمنع الاعتماد ولا يُسمح بالالتفاف عبر PREVALIDATED_RECORDS_MODE"
            )
    elif ingestion_mode == "incomplete_file_sheets":
        blockers.append("سجل استيعاب الأوراق (sheet_import_results) ناقص لأحد الطرفين — يمنع الاعتماد")
    elif ingestion_mode == "prevalidated_records":
        blockers.append(
            "تنبيه حوكمي: لم يُنفذ التحقق من استيعاب ملفات المصدر داخل المحرك (source_ingestion_verified=False) — لا يُمنح اعتماد كامل"
        )
    else:
        if pre_requested and not prevalidated_mode_ok:
            blockers.append(
                f"فشل التحقق من PREVALIDATED_RECORDS_MANIFEST: {'؛ '.join(pre_manifest_errors)}"
            )
        else:
            blockers.append("غياب سجل استيعاب الملفات/الأوراق (sheet_import_results فارغ) — التحقق الصفّي غير متحقق")

    if (len(p1_exceptions) + len(p2_exceptions)) > 0 and not cfg["ALLOW_FINAL_WITH_UNPARSED_AMOUNTS"]:
        blockers.append(f"توجد {len(p1_exceptions) + len(p2_exceptions)} استثناءات استيراد غير محلولة")
    if has_unknown_currency:
        blockers.append("توجد سجلات بعملة مفقودة أو غير محددة — يمنع الاعتماد النهائي")
    if not fuzzy_full_ok:
        blockers.append(
            f"الفحص الضبابي استخدم فهرسة تقريبية ({telemetry['fuzzy_unscanned_pairs']:,} زوج لم يُفحص) — لا تُدّعى تغطية ضبابية كاملة"
        )

    source_ingestion_ok = (ingestion_mode == "file_sheets") and both_sides_have_data and (len(blocking_sheets) == 0) and row_accounting_ok
    has_blocking_errors = (
        (len(blocking_sheets) > 0)
        or ((len(p1_exceptions) + len(p2_exceptions)) > 0 and not cfg["ALLOW_FINAL_WITH_UNPARSED_AMOUNTS"])
        or has_unknown_currency
    )

    has_pending_reviews = (
        len(all_review_groups) > 0
        or len(all_rejected_candidates) > 0
        or len(all_incomplete_records) > 0
        or any(
            r.status in (
                "يحتاج مراجعة",
                "تطابق رقم مع تعارض اسم – مراجعة",
                "مرشح موجود – مرفوض بسبب تعارض النطاق",
                "لم يكتمل البحث عن مقابل",
                "فحص رقابي",
                "فروق رقابية داخلية",
            )
            for r in all_results
        )
    )
    if has_pending_reviews:
        blockers.append("توجد مراجعات بشرية أو فحوص رقابية معلقة")

    has_confirmed_diffs = any(
        r.status in ("فرق رصيد", "تساوي الصافي مع اختلاف المدين/الدائن", "موجود في طرف واحد")
        for r in all_results
    )

    # P1-2: الاعتماد الكامل محصور في مسار file_sheets مع row_accounting_ok=True؛
    # واعتماد المطابقة المسبقة محصور حصراً في مسار prevalidated_records بغياب أي sheet_import_results
    common_match_gates_ok = (
        coverage_ok
        and both_sides_have_data
        and (len(blocking_sheets) == 0)
        and fuzzy_full_ok
        and (not has_blocking_errors)
        and (not has_pending_reviews)
    )
    report_certified = common_match_gates_ok and source_ingestion_ok
    prevalidated_match_certified = (
        common_match_gates_ok
        and (ingestion_mode == "prevalidated_records")
        and (not has_sheet_results)
        and prevalidated_mode_ok
    )
    if report_certified:
        certification_badge = "اعتماد كامل (ملفات ومطابقة)"
    elif prevalidated_match_certified:
        hash_tag = "ببصمة سجلات متحققة" if pre_hash_bound else "تحقق صيغة المرجع فقط"
        certification_badge = f"اعتماد مطابقة فقط — سجلات مجهزة مسبقاً ({hash_tag} | لم يُنفذ التحقق من استيعاب الملفات)"
    else:
        certification_badge = "غير معتمد"

    fully_reconciled = report_certified and (not has_confirmed_diffs)

    currency_totals: Dict[str, Dict[str, Decimal]] = defaultdict(
        lambda: {
            "p1_debit": Decimal("0.00"), "p1_credit": Decimal("0.00"),
            "p2_debit": Decimal("0.00"), "p2_credit": Decimal("0.00"),
            "confirmed_diff_debit": Decimal("0.00"),
            "confirmed_diff_credit": Decimal("0.00"),
            "confirmed_diff_net": Decimal("0.00"),
        }
    )
    for row in all_results:
        if row.status in ("غير صالح للاستيراد", "فحص رقابي", "فروق رقابية داخلية") or row.currency == UNKNOWN_CURRENCY:
            continue
        t = currency_totals[row.currency]
        t["p1_debit"] += row.p1_debit
        t["p1_credit"] += row.p1_credit
        t["p2_debit"] += row.p2_debit
        t["p2_credit"] += row.p2_credit
        if (
            row.status not in (
                "يحتاج مراجعة",
                "تطابق رقم مع تعارض اسم – مراجعة",
                "مرشح موجود – مرفوض بسبب تعارض النطاق",
                "لم يكتمل البحث عن مقابل",
            )
            and row.diff_debit is not None
        ):
            t["confirmed_diff_debit"] += row.diff_debit
            t["confirmed_diff_credit"] += row.diff_credit or Decimal("0.00")
            t["confirmed_diff_net"] += row.diff_net or Decimal("0.00")

    match_sec = time.perf_counter() - t_start
    _, peak_bytes = tracemalloc.get_traced_memory()
    tracemalloc.stop()

    return EngineRunOutput(
        results=all_results,
        review_groups=all_review_groups,
        rejected_candidates=all_rejected_candidates,
        incomplete_search_records=all_incomplete_records,
        p1_raw_records=p1_valid + p1_exceptions,
        p2_raw_records=p2_valid + p2_exceptions,
        p1_exceptions=p1_exceptions,
        p2_exceptions=p2_exceptions,
        sheet_import_results=sheets_res,
        control_records=p1_ctrl_ok + p2_ctrl_ok + [x[0] for x in p1_ctrl_rev + p2_ctrl_rev],
        zero_excluded_records=[r for r in (p1_valid + p2_valid) if r.record_id in zero_excluded_ids],
        suspended_rules=copy.deepcopy(rules.suspended_rules),
        audit_logs=logs,
        currency_totals=dict(currency_totals),
        ingestion_summary=ingestion_summary,
        row_accounting_summary=row_acct_summary,
        ingestion_mode=ingestion_mode,
        coverage_verified=coverage_ok,
        row_accounting_verified=row_accounting_ok,
        source_ingestion_verified=source_ingestion_ok,
        fuzzy_full_coverage_verified=fuzzy_full_ok,
        both_sides_have_data=both_sides_have_data,
        has_blocking_import_errors=has_blocking_errors,
        has_unknown_currency_records=has_unknown_currency,
        has_pending_reviews=has_pending_reviews,
        has_confirmed_differences=has_confirmed_diffs,
        report_certified=report_certified,
        prevalidated_match_certified=prevalidated_match_certified,
        certification_badge=certification_badge,
        prevalidated_manifest_summary=pre_manifest_summary,
        records_fingerprint=records_fingerprint,
        prevalidated_hash_bound=pre_hash_bound,
        fully_reconciled_zero_diff=fully_reconciled,
        certification_blockers=blockers,
        performance={
            "ingest_seconds": round(ingest_seconds, 4),
            "match_seconds": round(match_sec, 4),
            "fuzzy_seconds": round(telemetry["fuzzy_seconds"], 4),
            "export_seconds": 0.0,
            "peak_memory_mb": round(peak_bytes / (1024 * 1024), 3),
            "total_source_records": len(all_raw),
            "fuzzy_blocking_used": telemetry["fuzzy_blocking_used"],
            "fuzzy_full_coverage_verified": fuzzy_full_ok,
            "fuzzy_total_possible_pairs": telemetry["fuzzy_total_possible_pairs"],
            "fuzzy_pairs_after_blocking": telemetry["fuzzy_pairs_after_blocking"],
            "fuzzy_fallback_pairs": telemetry["fuzzy_fallback_pairs"],
            "fuzzy_unscanned_pairs": telemetry["fuzzy_unscanned_pairs"],
            "fuzzy_unindexed_records": telemetry["fuzzy_unindexed_records"],
            "fuzzy_pairs_after_guard": telemetry["fuzzy_pairs_after_guard"],
            "scope_rejected_candidates_count": len(all_rejected_candidates),
            "incomplete_search_records_count": len(all_incomplete_records),
        },
    )


# ==============================================================================
# 15. تصدير ملف Excel وفق الهيكل الوظيفي ذي الأوراق الخمس وقيم الفروقات المحسوبة (P1-1, P1-2, P1-3)
# ==============================================================================
REPORT_SHEET_NAMES: Tuple[str, ...] = (
    "لوحة المعلومات",
    "الملخص والخلاصة",
    "بيانات الملفات",
    "نتيجة المطابقة والفروقات",
    "سجل المراجعة والتدقيق",
)

SUMMARY_INDICATOR_KEYS: FrozenSet[str] = frozenset({
    "schema_version",
    "ingestion_mode",
    "certification_badge",
    "source_ingestion_verified",
    "coverage_verified",
    "fuzzy_full_coverage_verified",
    "has_pending_reviews",
    "has_confirmed_differences",
    "report_certified",
    "prevalidated_match_certified",
    "prevalidated_manifest_summary",
    "records_fingerprint",
    "fully_reconciled_zero_diff",
    "suspended_rules_count",
    "scope_rejected_candidates_count",
    "incomplete_search_records_count",
    "certification_blockers",
})


def read_summary_indicators_from_xlsx(xlsx_path: str) -> Dict[str, str]:
    """
    قراءة المفاتيح التقنية المعتمدة من ورقة «لوحة المعلومات» (مع دعم النسخ الأقدم «ملخص العملات والأداء»)
    والتوقف الفوري عند نهاية جدول المؤشرات لمنع التقاط أي بيانات مصدر.
    """
    wb = openpyxl.load_workbook(xlsx_path, read_only=True, data_only=True)
    try:
        target_sheet = "لوحة المعلومات" if "لوحة المعلومات" in wb.sheetnames else "ملخص العملات والأداء"
        ws = wb[target_sheet]
        indicators: Dict[str, str] = {}
        in_kpi_table = False
        for row in ws.iter_rows(min_row=1, max_row=35, min_col=1, max_col=3, values_only=True):
            lbl, val, tech_key = row
            if not in_kpi_table:
                if isinstance(tech_key, str) and tech_key.strip() == "المفتاح التقني":
                    in_kpi_table = True
                continue
            if lbl is None and val is None and tech_key is None:
                break
            if isinstance(tech_key, str):
                k = tech_key.strip()
                if k in SUMMARY_INDICATOR_KEYS and k not in indicators:
                    indicators[k] = "" if val is None else str(val)
        return indicators
    finally:
        wb.close()


def export_formatted_excel(run_out: EngineRunOutput, config: Dict[str, Any], output_path: str) -> Dict[str, float]:
    """
    تصدير عالي الأداء (write_only) بالأوراق الخمس الوظيفية المعتمدة:
    1. لوحة المعلومات
    2. الملخص والخلاصة
    3. بيانات الملفات
    4. نتيجة المطابقة والفروقات (بقيم فروقات رقمية محسوبة مباشرةً + مصدري الطرفين + أعمدة تفسير القرار)
    5. سجل المراجعة والتدقيق (مجموعات المراجعة + المرشحون المرفوضون للنطاق + الحسابات غير مكتملة الفحص + سجل التدقيق)
    """
    t_exp_total = time.perf_counter()
    breakdown: Dict[str, float] = {}

    wb = openpyxl.Workbook(write_only=True)
    wb.calculation.fullCalcOnLoad = True
    wb.calculation.forceFullCalc = True

    font_name = "Calibri"
    f_super = Font(name=font_name, size=11, bold=True, color="1F2937")
    f_header = Font(name=font_name, size=11, bold=True, color="FFFFFF")
    f_title = Font(name=font_name, size=12, bold=True, color="1F4E78")
    f_sub_title = Font(name=font_name, size=11, bold=True, color="1F4E78")
    f_warn_title = Font(name=font_name, size=11, bold=True, color="C00000")
    f_bold = Font(name=font_name, size=10, bold=True, color="111827")

    fill_p1 = PatternFill("solid", fgColor="FCE4D6")
    fill_p2 = PatternFill("solid", fgColor="E2EFDA")
    fill_diff = PatternFill("solid", fgColor="FFC000")
    fill_meta = PatternFill("solid", fgColor="D9E1F2")
    fill_hdr = PatternFill("solid", fgColor="1F4E78")

    status_fills = {
        "مطابق مؤكد": PatternFill("solid", fgColor="E2EFDA"),
        "تساوي الصافي مع اختلاف المدين/الدائن": PatternFill("solid", fgColor="FFE699"),
        "فرق رصيد": PatternFill("solid", fgColor="FCE4D6"),
        "يحتاج مراجعة": PatternFill("solid", fgColor="FFF2CC"),
        "تطابق رقم مع تعارض اسم – مراجعة": PatternFill("solid", fgColor="FFD966"),
        "مرشح موجود – مرفوض بسبب تعارض النطاق": PatternFill("solid", fgColor="F4B084"),
        "لم يكتمل البحث عن مقابل": PatternFill("solid", fgColor="D9E1F2"),
        "موجود في طرف واحد": PatternFill("solid", fgColor="F8CBAD"),
        "غير صالح للاستيراد": PatternFill("solid", fgColor="FF9999"),
        "فحص رقابي": PatternFill("solid", fgColor="D9E1F2"),
        "فروق رقابية داخلية": PatternFill("solid", fgColor="F4B084"),
    }

    al_c = Alignment(horizontal="center", vertical="center", wrap_text=True)
    num_fmt_blank = '#,##0.00;#,##0.00;""'
    num_fmt_dash = '#,##0.00;-#,##0.00;"-"'

    def _hdr_row(sheet, titles: List[str]) -> List[WriteOnlyCell]:
        out = []
        for h in titles:
            c = WriteOnlyCell(sheet, value=h)
            c.fill = fill_hdr
            c.font = f_header
            c.alignment = al_c
            out.append(c)
        return out

    def _num_cell(sheet, val: Any, fmt: str):
        if val is None:
            return None
        c = WriteOnlyCell(sheet, value=val)
        c.number_format = fmt
        return c

    # ------------------------------------------------------------------
    # الورقة 1: لوحة المعلومات
    # ------------------------------------------------------------------
    t_s1 = time.perf_counter()
    ws_dash = wb.create_sheet("لوحة المعلومات")
    ws_dash.views.sheetView[0].rightToLeft = True
    for ci, w in {1: 44, 2: 34, 3: 32, 4: 18, 5: 18, 6: 18, 7: 18}.items():
        ws_dash.column_dimensions[get_column_letter(ci)].width = w

    is_prevalidated_banner = run_out.prevalidated_match_certified or (run_out.ingestion_mode == "prevalidated_records")
    title_suffix = f" — [{run_out.certification_badge}]"
    c_t = WriteOnlyCell(ws_dash, value=f"لوحة معلومات جودة واعتماد المطابقة — المحرك v{ENGINE_VERSION}{title_suffix}")
    c_t.font = f_warn_title if (is_prevalidated_banner or not run_out.report_certified) else f_title
    ws_dash.append([c_t])
    ws_dash.append(_hdr_row(ws_dash, ["المؤشر", "القيمة", "المفتاح التقني"]))

    indicators = [
        ("إصدار المحرك ومخطط التقرير", ENGINE_VERSION, "schema_version"),
        ("مسار الإدخال والتحقق (ingestion_mode)", run_out.ingestion_mode, "ingestion_mode"),
        ("شارة وحالة الاعتماد الصريحة", run_out.certification_badge, "certification_badge"),
        ("اكتمال الاستيعاب والمحاسبة الصفّية من الملفات", "نعم" if run_out.source_ingestion_verified else "لا", "source_ingestion_verified"),
        ("اكتمال تغطية السجلات (100%)", "نعم" if run_out.coverage_verified else "لا", "coverage_verified"),
        ("اكتمال التغطية الضبابية (فحص شامل بلا فهرسة تقريبية)", "نعم" if run_out.fuzzy_full_coverage_verified else "لا", "fuzzy_full_coverage_verified"),
        ("وجود مراجعات بشرية/رقابية/تشخيصية معلقة", "نعم" if run_out.has_pending_reviews else "لا", "has_pending_reviews"),
        ("وجود فروق رصيد مؤكدة أو بنود طرف واحد", "نعم" if run_out.has_confirmed_differences else "لا", "has_confirmed_differences"),
        ("الاعتماد الكامل (ملفات + مطابقة: report_certified)", "نعم" if run_out.report_certified else "لا", "report_certified"),
        ("اعتماد المطابقة فقط على سجلات مجهزة مسبقاً (بدون تحقق الملفات)", "نعم" if run_out.prevalidated_match_certified else "لا", "prevalidated_match_certified"),
        ("مرجع التحقق للسجلات المجهزة مسبقاً (بعد فحص الصيغة/البصمة)", run_out.prevalidated_manifest_summary or "غير مطبق", "prevalidated_manifest_summary"),
        ("بصمة محتوى السجلات (records_fingerprint)", run_out.records_fingerprint, "records_fingerprint"),
        ("تطابق صفري كامل دون أي فروق (fully_reconciled)", "نعم" if run_out.fully_reconciled_zero_diff else "لا", "fully_reconciled_zero_diff"),
        ("عدد قواعد الربط المعلقة", str(len(run_out.suspended_rules)), "suspended_rules_count"),
        ("عدد المرشحين المرفوضين لتعارض النطاق", str(len(run_out.rejected_candidates)), "scope_rejected_candidates_count"),
        ("عدد الحسابات غير مكتملة الفحص", str(len(run_out.incomplete_search_records)), "incomplete_search_records_count"),
        ("موانع وملاحظات الاعتماد", " | ".join(run_out.certification_blockers) if run_out.certification_blockers else "لا توجد موانع", "certification_blockers"),
    ]
    for lbl, val, tech_key in indicators:
        c1 = WriteOnlyCell(ws_dash, value=lbl); c1.font = f_bold
        ws_dash.append([c1, val, tech_key])

    # توزيع الحالات حسب العملة (دون خلط عملتين)
    ws_dash.append([])
    c_dist = WriteOnlyCell(ws_dash, value="توزيع حالات المطابقة حسب العملة"); c_dist.font = f_sub_title
    ws_dash.append([c_dist])
    ws_dash.append(_hdr_row(ws_dash, [
        "العملة", "الحالة", "عدد البنود",
        f"مدين ({config['PARTY1_LABEL']})", f"دائن ({config['PARTY1_LABEL']})",
        f"مدين ({config['PARTY2_LABEL']})", f"دائن ({config['PARTY2_LABEL']})",
    ]))
    by_curr_status: Dict[Tuple[str, str], Dict[str, Any]] = defaultdict(
        lambda: {"cnt": 0, "p1d": Decimal("0.00"), "p1c": Decimal("0.00"), "p2d": Decimal("0.00"), "p2c": Decimal("0.00")}
    )
    for r in run_out.results:
        b = by_curr_status[(r.currency, r.status)]
        b["cnt"] += 1
        b["p1d"] += r.p1_debit
        b["p1c"] += r.p1_credit
        b["p2d"] += r.p2_debit
        b["p2c"] += r.p2_credit
    for (curr, st), b in sorted(by_curr_status.items()):
        ws_dash.append([
            curr, st, b["cnt"],
            _num_cell(ws_dash, float(b["p1d"]), num_fmt_dash),
            _num_cell(ws_dash, float(b["p1c"]), num_fmt_dash),
            _num_cell(ws_dash, float(b["p2d"]), num_fmt_dash),
            _num_cell(ws_dash, float(b["p2c"]), num_fmt_dash),
        ])

    # مؤشرات الأداء والفهرسة الضبابية
    ws_dash.append([])
    c_perf = WriteOnlyCell(ws_dash, value="مؤشرات الأداء والتغطية الضبابية"); c_perf.font = f_sub_title
    ws_dash.append([c_perf])
    ws_dash.append(_hdr_row(ws_dash, ["المقياس", "القيمة"]))
    for pk in (
        "total_source_records", "ingest_seconds", "match_seconds", "fuzzy_seconds", "peak_memory_mb",
        "fuzzy_blocking_used", "fuzzy_total_possible_pairs", "fuzzy_pairs_after_blocking",
        "fuzzy_unscanned_pairs", "scope_rejected_candidates_count", "incomplete_search_records_count",
    ):
        ws_dash.append([pk, run_out.performance.get(pk, "")])

    if run_out.suspended_rules:
        ws_dash.append([])
        c_sr = WriteOnlyCell(ws_dash, value="ملخص قواعد الربط المعلقة وأسباب تعليقها"); c_sr.font = f_warn_title
        ws_dash.append([c_sr])
        ws_dash.append(_hdr_row(ws_dash, ["معرف القاعدة", "سبب التعليق", "وقت التعليق"]))
        for srule in run_out.suspended_rules:
            ws_dash.append([
                srule.get("rule_id", "بدون معرف"),
                srule.get("_suspension_reason", ""),
                srule.get("_suspended_at", ""),
            ])
    breakdown["sheet_dashboard_seconds"] = round(time.perf_counter() - t_s1, 4)

    # ------------------------------------------------------------------
    # الورقة 2: الملخص والخلاصة
    # ------------------------------------------------------------------
    t_s2 = time.perf_counter()
    ws_sum = wb.create_sheet("الملخص والخلاصة")
    ws_sum.views.sheetView[0].rightToLeft = True
    for ci, w in {1: 22, 2: 20, 3: 20, 4: 20, 5: 20, 6: 18, 7: 18, 8: 18, 9: 14, 10: 14, 11: 14, 12: 38}.items():
        ws_sum.column_dimensions[get_column_letter(ci)].width = w

    c_sum_t = WriteOnlyCell(ws_sum, value="ملخص الأرصدة والفروقات المعتمدة لكل عملة (دون دمج العملات)"); c_sum_t.font = f_title
    ws_sum.append([c_sum_t])
    shdrs = [
        "العملة", f"مدين ({config['PARTY1_LABEL']})", f"دائن ({config['PARTY1_LABEL']})",
        f"مدين ({config['PARTY2_LABEL']})", f"دائن ({config['PARTY2_LABEL']})",
        "فارق مدين معتمد", "فارق دائن معتمد", "فارق صافي معتمد",
    ]
    ws_sum.append(_hdr_row(ws_sum, shdrs))
    for curr, tot in sorted(run_out.currency_totals.items()):
        ws_sum.append([
            curr,
            _num_cell(ws_sum, float(tot["p1_debit"]), num_fmt_dash),
            _num_cell(ws_sum, float(tot["p1_credit"]), num_fmt_dash),
            _num_cell(ws_sum, float(tot["p2_debit"]), num_fmt_dash),
            _num_cell(ws_sum, float(tot["p2_credit"]), num_fmt_dash),
            _num_cell(ws_sum, float(tot["confirmed_diff_debit"]), num_fmt_dash),
            _num_cell(ws_sum, float(tot["confirmed_diff_credit"]), num_fmt_dash),
            _num_cell(ws_sum, float(tot["confirmed_diff_net"]), num_fmt_dash),
        ])

    ws_sum.append([])
    c_sh = WriteOnlyCell(ws_sum, value="تقرير استيعاب الأوراق والمحاسبة الصفّية"); c_sh.font = f_sub_title
    ws_sum.append([c_sh])
    ws_sum.append(_hdr_row(ws_sum, ["الطرف", "الملف", "الورقة", "الحالة", "صفوف بعد الترويسة", "صالح", "استثناء", "إجماليات مستبعدة", "فارغ", "مصنف أخرى", "تطابق صفي", "السبب"]))
    for sr in run_out.sheet_import_results:
        ra = sr.row_accounting
        ws_sum.append([
            sr.side, sr.source_file, sr.source_sheet, sr.status,
            ra.post_header_rows, ra.valid_rows, ra.exception_rows, ra.excluded_total_rows,
            ra.blank_rows, ra.classified_other_rows, "نعم" if ra.verified else "لا", sr.reason,
        ])

    ws_sum.append([])
    c_conc = WriteOnlyCell(ws_sum, value="الخلاصة التنفيذية وموانع الاعتماد"); c_conc.font = f_sub_title
    ws_sum.append([c_conc])
    ws_sum.append(_hdr_row(ws_sum, ["البند", "النتيجة / التوضيح"]))
    ws_sum.append(["قرار الاعتماد", run_out.certification_badge])
    ws_sum.append(["إجمالي السجلات المصدرية", len(run_out.p1_raw_records) + len(run_out.p2_raw_records)])
    ws_sum.append(["إجمالي سطور نتيجة المطابقة", len(run_out.results)])
    ws_sum.append(["مجموعات المراجعة البشرية", len(run_out.review_groups)])
    ws_sum.append(["المرشحون المرفوضون بسبب تعارض النطاق", len(run_out.rejected_candidates)])
    ws_sum.append(["الحسابات غير مكتملة الفحص", len(run_out.incomplete_search_records)])
    ws_sum.append(["موانع الاعتماد", " | ".join(run_out.certification_blockers) if run_out.certification_blockers else "لا توجد موانع"])
    breakdown["sheet_summary_seconds"] = round(time.perf_counter() - t_s2, 4)

    # ------------------------------------------------------------------
    # الورقة 3: بيانات الملفات (تجميع بيانات كل أوراق الملفات مع اسم الشيت ورقم الصف)
    # ------------------------------------------------------------------
    t_s3 = time.perf_counter()
    ws_raw = wb.create_sheet("بيانات الملفات")
    ws_raw.views.sheetView[0].rightToLeft = True
    ws_raw.freeze_panes = "A2"
    raw_hdrs = [
        "record_id", "الطرف", "الملف", "الورقة", "رقم الصف", "الشركة", "الفرع", "الفئة",
        "العملة الخام", "رمز العملة", "المستوى", "رقم الرئيسي", "رقم التحليلي", "رقم الحساب", "الاسم",
        "مدين خام", "دائن خام", "رصيد خام", "مدين Decimal", "دائن Decimal", "صافي Decimal",
        "مصدر صيغة", "صالح", "حالة الرقابة/المعالجة", "التحذيرات",
        "مصدر الشركة", "مصدر الفرع", "مصدر الفئة", "مصدر المستوى", "مصدر العملة",
    ]
    ws_raw.append(_hdr_row(ws_raw, raw_hdrs))
    for rec in run_out.p1_raw_records + run_out.p2_raw_records:
        frm_txt = json.dumps(rec.formula_sources, ensure_ascii=False) if rec.formula_sources else ""
        ws_raw.append([
            rec.record_id, rec.side, rec.source_file, rec.source_sheet, rec.source_row,
            rec.company_name, rec.branch_name, rec.category_raw,
            _format_raw_cell(rec.currency_raw), rec.currency_code, rec.account_level,
            rec.main_account_code, rec.analytic_code, rec.account_code, rec.effective_name,
            _format_raw_cell(rec.debit_raw), _format_raw_cell(rec.credit_raw), _format_raw_cell(rec.balance_raw),
            float(rec.debit_decimal), float(rec.credit_decimal), float(rec.net_decimal),
            frm_txt, "نعم" if rec.is_valid else "لا", rec.control_status, "؛ ".join(rec.import_warnings),
            rec.company_source, rec.branch_source, rec.category_source, rec.level_source, rec.currency_source,
        ])
    breakdown["sheet_raw_data_seconds"] = round(time.perf_counter() - t_s3, 4)

    # ------------------------------------------------------------------
    # الورقة 4: نتيجة المطابقة والفروقات (قيم فروقات ثابتة محسوبة + مصدري الطرفين + تفسير القرار)
    # ------------------------------------------------------------------
    t_s4 = time.perf_counter()
    ws = wb.create_sheet("نتيجة المطابقة والفروقات")
    ws.views.sheetView[0].rightToLeft = True
    ws.freeze_panes = "A3"
    include_helper = bool(config.get("INCLUDE_DIFF_FORMULA_HELPER_COL", True))
    total_cols = 26 if include_helper else 25

    col_widths = {
        1: 18, 2: 14, 3: 10,
        4: 15, 5: 30, 6: 15, 7: 15,
        8: 15, 9: 30, 10: 15, 11: 15,
        12: 15, 13: 15, 14: 15,
        15: 32, 16: 26, 17: 22, 18: 22, 19: 24, 20: 22, 21: 18,
        22: 46, 23: 32, 24: 32, 25: 22,
    }
    if include_helper:
        col_widths[26] = 18
    for ci, w in col_widths.items():
        ws.column_dimensions[get_column_letter(ci)].width = w

    # الصف 1: الترويسات العليا المجمعة
    row1: List[Any] = [None] * total_cols
    for col_i in range(3, 7):
        c = WriteOnlyCell(ws, value=config["PARTY1_LABEL"] if col_i == 3 else None)
        c.fill = fill_p1; c.font = f_super; c.alignment = al_c
        row1[col_i] = c
    for col_i in range(7, 11):
        c = WriteOnlyCell(ws, value=config["PARTY2_LABEL"] if col_i == 7 else None)
        c.fill = fill_p2; c.font = f_super; c.alignment = al_c
        row1[col_i] = c
    for col_i in range(11, 14):
        c = WriteOnlyCell(ws, value="الفارق (قيم محسوبة)" if col_i == 11 else None)
        c.fill = fill_diff; c.font = f_super; c.alignment = al_c
        row1[col_i] = c
    for col_i in range(14, total_cols):
        c = WriteOnlyCell(ws, value="تفسير قرار المطابقة وتتبع المصدر" if col_i == 14 else None)
        c.fill = fill_meta; c.font = f_super; c.alignment = al_c
        row1[col_i] = c
    ws.append(row1)

    headers = [
        "الفئة", "الإقليم", "العملة",
        "رقم الحساب", "اسم الحساب", "مدين", "دائن",
        "رقم الحساب", "اسم الحساب", "مدين", "دائن",
        "فارق مدين", "فارق دائن", "فارق الصافي",
        "الحالة", "التصنيف", "المفتاح المستخدم", "توافق الاسم", "توافق النطاق", "نوع القرار", "اكتمال الفحص",
        "ملاحظة وتفسير القرار", "مصدر الطرف الأول", "مصدر الطرف الثاني", "معرفات المصدر",
    ]
    if include_helper:
        headers.append("التحقق بالصيغة (صافي)")
    ws.append(_hdr_row(ws, headers))

    rank = {
        "مطابق مؤكد": 1,
        "تساوي الصافي مع اختلاف المدين/الدائن": 2,
        "تطابق رقم مع تعارض اسم – مراجعة": 3,
        "يحتاج مراجعة": 4,
        "مرشح موجود – مرفوض بسبب تعارض النطاق": 5,
        "لم يكتمل البحث عن مقابل": 6,
        "فرق رصيد": 7,
        "موجود في طرف واحد": 8,
        "فروق رقابية داخلية": 9,
        "فحص رقابي": 10,
        "غير صالح للاستيراد": 11,
    }
    sorted_rows = sorted(
        run_out.results,
        key=lambda r: (r.currency, rank.get(r.status, 99), r.review_group_id, r.category, r.region, r.p1_no or r.p2_no),
    )

    tol = float(config["TOLERANCE"])
    mirror_mode = bool(config["MIRROR_MODE"])

    for idx, r in enumerate(sorted_rows, start=3):
        # P1-1: كتابة قيم الفروقات المحسوبة مباشرةً كأرقام قابلة للقراءة فوراً بدون إعادة حساب Excel
        c_dd = _num_cell(ws, float(r.diff_debit), num_fmt_dash) if r.diff_debit is not None else None
        c_dc = _num_cell(ws, float(r.diff_credit), num_fmt_dash) if r.diff_credit is not None else None
        c_dn = _num_cell(ws, float(r.diff_net), num_fmt_dash) if r.diff_net is not None else None

        st_fill = status_fills.get(r.status)
        if st_fill is not None:
            c_st = WriteOnlyCell(ws, value=r.status); c_st.fill = st_fill
            c_cl = WriteOnlyCell(ws, value=r.classification); c_cl.fill = st_fill
        else:
            c_st, c_cl = r.status, r.classification

        rec_trace = " | ".join(r.p1_record_ids + r.p2_record_ids)
        row_out = [
            r.category, r.region, r.currency,
            r.p1_no, r.p1_name,
            _num_cell(ws, float(r.p1_debit) if r.p1_debit != 0 else None, num_fmt_blank),
            _num_cell(ws, float(r.p1_credit) if r.p1_credit != 0 else None, num_fmt_blank),
            r.p2_no, r.p2_name,
            _num_cell(ws, float(r.p2_debit) if r.p2_debit != 0 else None, num_fmt_blank),
            _num_cell(ws, float(r.p2_credit) if r.p2_credit != 0 else None, num_fmt_blank),
            c_dd, c_dc, c_dn,
            c_st, c_cl, r.match_key_used, r.name_compatibility, r.scope_compatibility,
            r.decision_mode, r.search_completed,
            r.note, r.p1_sources, r.p2_sources, rec_trace,
        ]
        if include_helper:
            if r.diff_net is None:
                row_out.append(None)
            elif mirror_mode:
                row_out.append(_num_cell(ws, f"=IF(ABS((F{idx}-G{idx})-(K{idx}-J{idx}))<={tol},0,(F{idx}-G{idx})-(K{idx}-J{idx}))", num_fmt_dash))
            else:
                row_out.append(_num_cell(ws, f"=IF(ABS((F{idx}-G{idx})-(J{idx}-K{idx}))<={tol},0,(F{idx}-G{idx})-(J{idx}-K{idx}))", num_fmt_dash))
        ws.append(row_out)

    ws.merged_cells.add("D1:G1")
    ws.merged_cells.add("H1:K1")
    ws.merged_cells.add("L1:N1")
    ws.merged_cells.add(f"O1:{get_column_letter(total_cols)}1")
    if sorted_rows:
        ws.auto_filter.ref = f"A2:{get_column_letter(total_cols)}{2 + len(sorted_rows)}"
    breakdown["sheet_results_seconds"] = round(time.perf_counter() - t_s4, 4)

    # ------------------------------------------------------------------
    # الورقة 5: سجل المراجعة والتدقيق (مجموعات المراجعة + المرفوضون للنطاق + غير مكتمل الفحص + التدقيق)
    # ------------------------------------------------------------------
    t_s5 = time.perf_counter()
    ws_aud = wb.create_sheet("سجل المراجعة والتدقيق")
    ws_aud.views.sheetView[0].rightToLeft = True
    ws_aud.freeze_panes = "A2"

    # القسم 1: مجموعات المراجعة
    c_rg_t = WriteOnlyCell(ws_aud, value="1) مجموعات المراجعة البشرية"); c_rg_t.font = f_sub_title
    ws_aud.append([c_rg_t])
    ws_aud.append(_hdr_row(ws_aud, [
        "معرف المجموعة", "الطرف", "العملة", "الشركة", "الفرع", "الفئة",
        "رقم الحساب", "اسم الحساب", "مدين", "دائن", "صافي",
        "المرحلة", "السبب", "التفاصيل", "المصدر (ملف | شيت | صف)",
    ]))
    for rg in run_out.review_groups:
        first_in_group = True
        for side_lbl, accs in ((config["PARTY1_LABEL"], rg.p1_accounts), (config["PARTY2_LABEL"], rg.p2_accounts)):
            for a in accs:
                detail_val = rg.details if first_in_group else f"تابع للمجموعة {rg.group_id}"
                reason_val = rg.reason if first_in_group else ""
                first_in_group = False
                ws_aud.append([
                    rg.group_id, side_lbl, rg.currency, a.company_name, a.branch_name, a.category_raw or a.category,
                    a.effective_code, a.effective_name,
                    float(a.debit_decimal), float(a.credit_decimal), float(a.net_decimal),
                    rg.stage, reason_val, detail_val, " ; ".join(a.source_refs),
                ])

    # القسم 2: المرشحون المرفوضون بسبب تعارض النطاق (P0-2)
    ws_aud.append([])
    c_rej_t = WriteOnlyCell(ws_aud, value="2) المرشحون المرفوضون بسبب تعارض النطاق (تشخيص)"); c_rej_t.font = f_warn_title
    ws_aud.append([c_rej_t])
    ws_aud.append(_hdr_row(ws_aud, [
        "معرف الرفض", "نوع التعارض", "إشارة التطابق", "تشابه الاسم %",
        "حساب الطرف الأول", "نطاق الطرف الأول", "مصدر الطرف الأول",
        "حساب الطرف الثاني", "نطاق الطرف الثاني", "مصدر الطرف الثاني",
        "سبب الرفض التفصيلي",
    ]))
    for rc in run_out.rejected_candidates:
        a1, a2 = rc.p1_account, rc.p2_account
        ws_aud.append([
            rc.rejection_id, rc.conflict_type, rc.match_signal, rc.name_similarity,
            f"{a1.effective_code} - {a1.effective_name}",
            f"شركة:{a1.company_name or '-'} | فرع:{a1.branch_name or '-'} | فئة:{a1.category_raw or '-'} | عملة:{a1.currency_code}",
            " ; ".join(a1.source_refs),
            f"{a2.effective_code} - {a2.effective_name}",
            f"شركة:{a2.company_name or '-'} | فرع:{a2.branch_name or '-'} | فئة:{a2.category_raw or '-'} | عملة:{a2.currency_code}",
            " ; ".join(a2.source_refs),
            rc.reason,
        ])

    # القسم 3: الحسابات غير مكتملة الفحص — سجل موحد وفريد (P1)
    ws_aud.append([])
    c_inc_t = WriteOnlyCell(ws_aud, value="3) الحسابات المتأثرة بعدم اكتمال الفحص (سجل موحد وفريد)"); c_inc_t.font = f_warn_title
    ws_aud.append([c_inc_t])
    ws_aud.append(_hdr_row(ws_aud, [
        "الطرف", "معرف الحساب", "معرف المجموعة / الرفض", "التصنيف الحالي", "العملة", "رقم الحساب", "اسم الحساب",
        "مرشحون مفحوصون", "مرشحون غير مفحوصين", "إجمالي المرشحين", "السبب", "المصدر",
    ]))
    for ir in run_out.incomplete_search_records:
        ws_aud.append([
            ir.side, ir.account_uid, ir.review_group_id or "-", ir.current_disposition or "لم يكتمل البحث عن مقابل",
            ir.currency, ir.account_code, ir.account_name,
            ir.scanned_candidates, ir.unscanned_candidates, ir.total_candidates, ir.reason, ir.source_ref,
        ])

    # القسم 4: سجل التدقيق التفصيلي
    ws_aud.append([])
    c_log_t = WriteOnlyCell(ws_aud, value="4) سجل التدقيق التفصيلي"); c_log_t.font = f_sub_title
    ws_aud.append([c_log_t])
    ws_aud.append(_hdr_row(ws_aud, ["المصدر", "النوع", "التفاصيل"]))
    for log in run_out.audit_logs:
        ws_aud.append([log.get("المصدر", ""), log.get("النوع", ""), log.get("التفاصيل", "")])
    breakdown["sheet_review_audit_seconds"] = round(time.perf_counter() - t_s5, 4)

    # حفظ الملف وقياس الزمن والحجم
    t_save = time.perf_counter()
    wb.save(output_path)
    breakdown["wb_save_seconds"] = round(time.perf_counter() - t_save, 4)
    breakdown["total_export_seconds"] = round(time.perf_counter() - t_exp_total, 4)
    if os.path.exists(output_path):
        breakdown["output_file_size_mb"] = round(os.path.getsize(output_path) / (1024 * 1024), 3)

    run_out.performance["export_seconds"] = breakdown["total_export_seconds"]
    run_out.performance["export_breakdown"] = breakdown
    return breakdown


def main() -> None:
    cfg = dict(DEFAULT_CONFIG)
    logs: List[Dict[str, str]] = []
    custom_currs = set(build_approved_custom_currencies(cfg, audit_logs=logs).keys())
    rules = SavedRulesRegistry.load_from_file(cfg["RULES_FILE"], audit_logs=logs, approved_custom_currencies=custom_currs)

    t0 = time.perf_counter()
    p1_v, p1_e, p1_sh = load_party_folder(cfg["PARTY1_DIR"], "P1", cfg, logs)
    p2_v, p2_e, p2_sh = load_party_folder(cfg["PARTY2_DIR"], "P2", cfg, logs)
    ingest_sec = time.perf_counter() - t0

    run_out = run_reconciliation_pipeline(
        p1_v, p1_e, p2_v, p2_e,
        config=cfg, rules_registry=rules, audit_logs=logs,
        sheet_import_results=p1_sh + p2_sh, ingest_seconds=ingest_sec,
    )
    export_formatted_excel(run_out, cfg, cfg["OUTPUT_FILE"])
    print(
        f"v{ENGINE_VERSION} | الاستيعاب={run_out.source_ingestion_verified} | "
        f"التغطية={run_out.coverage_verified} | التغطية الضبابية={run_out.fuzzy_full_coverage_verified} | "
        f"شارة الاعتماد={run_out.certification_badge} | اعتماد كامل={run_out.report_certified} | "
        f"تطابق صفري={run_out.fully_reconciled_zero_diff} | الأداء={run_out.performance}"
    )


if __name__ == "__main__":
    main()
