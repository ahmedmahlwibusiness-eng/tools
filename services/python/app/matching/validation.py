"""التحقق من الطلب كاملاً قبل إنشاء المهمة. كل خطأ يذكر الحقل والسبب."""
import json
from decimal import Decimal, InvalidOperation

from .engine import Config
from .readers import SYN, sheets


class Invalid(ValueError):
    def __init__(self, field, reason): super().__init__(f"{field}: {reason}")

def parse(field, raw, kind):
    try: value = json.loads(raw)
    except (ValueError, RecursionError): raise Invalid(field, "ليس JSON صالحاً") from None
    if not isinstance(value, kind): raise Invalid(field, "البنية غير صحيحة")
    return value

def number(field, raw, low, high, whole=False):
    try: value = Decimal(raw.strip())
    except (InvalidOperation, AttributeError, TypeError): raise Invalid(field, "ليس رقماً") from None
    if not value.is_finite() or not low <= value <= high or whole and value != value.to_integral_value():
        raise Invalid(field, f"{'عدد صحيح' if whole else 'رقم'} بين {low} و{high}")
    return int(value) if whole else value

def settings(direction, tolerance, days, max_group, aliases):
    if direction not in ("same", "mirror"): raise Invalid("direction", "same أو mirror")
    pairs = parse("aliases", aliases, dict)
    if not all(isinstance(key, str) and key.strip() and isinstance(value, str) and value.strip() for key, value in pairs.items()):
        raise Invalid("aliases", "كل مرادف نص غير فارغ مقابل نص غير فارغ")
    return Config(direction, number("tolerance", tolerance, 0, 1000), number("days", days, 0, 366, True),
                  number("max_group", max_group, 2, 6, True), aliases=pairs)

def column_spec(field, key, value):
    if key not in SYN: raise Invalid(field, f"حقل غير معروف «{key}»")
    if isinstance(value, str) and value: return
    valid = (isinstance(value, dict) and not set(value) - {"column", "row", "header"}
             and type(value.get("column")) is int and value["column"] > 0
             and ("row" not in value or type(value["row"]) is int and value["row"] >= 0)
             and isinstance(value.get("header", ""), str))
    if not valid: raise Invalid(field, f"تعيين «{key}» غير صالح")

def mapping_and_rows(mapping, confirmed, transactions, files):
    mapping = parse("mapping", mapping, dict)
    places, keys = set(), {"*"}
    for side, name, data in files:
        try: names = [sheet for sheet, _ in sheets(name, data)]
        except Exception as error:
            raise Invalid(f"files_{side.lower()}", f"تعذرت قراءة {name}" + (f": {error}" if type(error) is ValueError else "")) from error
        keys |= {name, f"{side}:{name}"} | {f"{side}:{name}:{sheet}" for sheet in names}
        places |= {(side, name, sheet) for sheet in names}
    for key, value in mapping.items():
        if isinstance(value, str): column_spec("mapping", key, value); continue
        if key not in keys: raise Invalid("mapping", f"لا يوجد ملف أو ورقة باسم «{key}»")
        if not isinstance(value, dict): raise Invalid("mapping", f"«{key}» ليس كائناً")
        for field, spec in value.items():
            if field == "has_header":
                if type(spec) is not bool: raise Invalid("mapping", "has_header: true أو false")
            else:
                column_spec("mapping", field, spec)
    out = [mapping]
    for field, raw in (("confirmed", confirmed), ("transactions", transactions)):
        rows = parse(field, raw, list)
        for row in rows:
            if not (isinstance(row, list) and len(row) == 4 and all(isinstance(value, str) for value in row[:3])
                    and type(row[3]) is int and row[3] > 0 and tuple(row[:3]) in places):
                raise Invalid(field, "كل عنصر [الطرف، الملف، الورقة، رقم الصف] لملف مرفوع")
        out.append({tuple(row) for row in rows})
    if out[1] & out[2]: raise Invalid("transactions", "صف مؤكد أنه غير مالي وحركة معاً")
    return out
