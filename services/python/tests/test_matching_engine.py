from datetime import date
from decimal import Decimal

from app.matching.engine import Config, reconcile, run
from app.matching.readers import Record


def record(side, amount, *, currency="YER", ref="", account="", name="", day=date(2026, 1, 1), row=2):
    return Record(
        side=side,
        file=f"{side}.xlsx",
        sheet="كشف",
        row=row,
        ref=ref,
        account=account,
        name=name,
        date=day,
        currency=currency,
        amount=Decimal(str(amount)),
    )


def test_same_reference_and_amount_is_confirmed_and_traceable():
    records = [
        record("A", "1250.50", currency="YER", ref="INV-1", account="100100", name="مورد أ"),
        record("B", "1250.50", currency="YER", ref="INV-1", account="100100", name="مورد أ"),
    ]
    config = Config(direction="same")
    results = run(records, config)

    assert len(results) == 1
    assert results[0]["status"] == "MATCHED"
    summary = reconcile(records, results, config)
    assert summary["YER"]["balanced"] is True
    assert summary["YER"]["traced"] is True
    assert summary["YER"]["approvable"] is True


def test_different_currencies_never_match_by_amount_alone():
    records = [
        record("A", "100", currency="USD"),
        record("B", "100", currency="YER"),
    ]
    results = run(records, Config(direction="same"))

    assert {item["status"] for item in results} == {"MISSING_IN_A", "MISSING_IN_B"}
    assert all(item["currency"] in {"USD", "YER"} for item in results)


def test_mirror_direction_matches_opposite_signed_amounts():
    records = [
        record("A", "100", currency="USD", ref="R-2", account="200100", name="Supplier"),
        record("B", "-100", currency="USD", ref="R-2", account="200100", name="Supplier"),
    ]
    config = Config(direction="mirror")
    results = run(records, config)

    assert len(results) == 1
    assert results[0]["status"] == "MATCHED"
    summary = reconcile(records, results, config)
    assert summary["USD"]["balanced"] is True
    assert summary["USD"]["approvable"] is True


def test_ambiguous_duplicate_references_are_not_auto_approved():
    records = [
        record("A", "100", ref="DUP-1", account="300100", name="مورد", row=2),
        record("A", "100", ref="DUP-1", account="300100", name="مورد", row=3),
        record("B", "100", ref="DUP-1", account="300100", name="مورد", row=2),
        record("B", "100", ref="DUP-1", account="300100", name="مورد", row=3),
    ]
    results = run(records, Config(direction="same"))

    assert len(results) == 1
    assert results[0]["status"] == "REVIEW_REQUIRED"
    assert len(results[0]["a"]) == 2
    assert len(results[0]["b"]) == 2


def test_one_to_many_split_is_matched_only_when_total_and_account_align():
    records = [
        record("A", "100", account="400100", name="مصروف نقل", row=2),
        record("B", "40", account="400100", name="مصروف نقل", row=2),
        record("B", "60", account="400100", name="مصروف نقل", row=3),
    ]
    results = run(records, Config(direction="same"))

    assert len(results) == 1
    assert results[0]["status"] == "MATCHED"
    assert len(results[0]["a"]) == 1
    assert len(results[0]["b"]) == 2

def test_equal_amount_candidates_have_stable_order_and_require_review():
    records = [
        record("A", "100", name="اسم غير متطابق", row=2),
        record("B", "100", name="اسم مختلف أول", row=2),
        record("B", "100", name="اسم مختلف ثان", row=3),
    ]

    results = run(records, Config(direction="same"))

    assert len(results) == 1
    assert results[0]["status"] == "REVIEW_REQUIRED"
    assert len(results[0]["a"]) == 1
    assert len(results[0]["b"]) == 2
