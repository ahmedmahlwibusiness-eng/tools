import io
from collections import Counter

from openpyxl import Workbook
from openpyxl.chart import BarChart, Reference
from openpyxl.styles import Alignment, Font, PatternFill

LABEL = {"MATCHED": "مطابق مؤكد", "REVIEW_REQUIRED": "يحتاج مراجعة", "UNMATCHED": "غير مطابق",
         "MISSING_IN_A": "في الطرف الثاني فقط", "MISSING_IN_B": "في الطرف الأول فقط", "DATA_ERROR": "خطأ بيانات", "NOT_CHECKED": "لم تُفحص كمجموعة"}
KIND = {"unresolved": "غير محسوم", "ambiguous": "غير محسوم", "confirmed": "أكد المستخدم أنه غير مالي",
        "metadata": "معلومات وصفية", "total": "إجمالي", "header": "عناوين", "blank": "فارغ",
        "restored": "دخل في المطابقة", "info": "تنبيه"}

def add(ws, row, head=False):
    ws.append(row)
    for cell in ws[ws.max_row]:
        if isinstance(cell.value, str): cell.data_type = "s"
        cell.font = Font(name="Arial", bold=head, color="FFFFFF" if head else "000000")
        cell.alignment = Alignment(wrap_text=True, vertical="top")
        if head: cell.fill = PatternFill("solid", fgColor="172B3A")
        elif not isinstance(cell.value, (str, int)) and cell.value is not None: cell.number_format = "#,##0.00#;[Red]-#,##0.00#"

def export(records, excluded, results, recon):
    workbook = Workbook(); workbook.remove(workbook.active)
    dashboard, summary, source, differences, conclusion = [
        workbook.create_sheet(name) for name in ("Dashboard", "Summary", "Source Data", "Differences", "Conclusion")
    ]
    for sheet in workbook: sheet.sheet_view.rightToLeft = True
    counts = Counter(result["status"] for result in results)
    add(dashboard, ["الحالة", "العدد"], True)
    for key, label in LABEL.items(): add(dashboard, [label, counts[key]])
    chart = BarChart(); chart.title = "حالات المطابقة"; chart.title.overlay = False
    chart.roundedCorners = False; chart.legend = None
    chart.add_data(Reference(dashboard, min_col=2, min_row=1, max_row=len(LABEL) + 1), titles_from_data=True)
    chart.set_categories(Reference(dashboard, min_col=1, min_row=2, max_row=len(LABEL) + 1))
    chart.x_axis.delete = chart.y_axis.delete = False; dashboard.add_chart(chart, "D2")
    header = ["الحالة", "الكشف الأول", "مبالغ الأول", "الكشف الثاني", "مبالغ الثاني", "العملة", "الفارق", "السبب"]
    where = lambda rows: "\n".join(f"{record.file} {record.sheet} صف {record.row}: {record.name} {record.ref}" for record in rows)
    amounts = lambda rows: None if not rows else rows[0].amount if len(rows) == 1 else "\n".join(str(record.amount) for record in rows)
    for sheet in (summary, differences): add(sheet, header, True)
    for result in results:
        bad = result["status"] == "DATA_ERROR"
        row = [LABEL[result["status"]], where(result["a"]), None if bad else amounts(result["a"]), where(result["b"]),
               None if bad else amounts(result["b"]), result["currency"], result["difference"], result["reason"]]
        add(summary, row)
        if result["status"] != "MATCHED" or result["difference"]: add(differences, row)
    add(source, ["الطرف", "الملف", "الورقة", "الصف", "الحساب الرئيسي", "المرجع", "الاسم", "التاريخ", "العملة", "الصافي",
                 "ملاحظة", "البيانات الأصلية", "أعمدة القراءة", "اسم الحساب", "الرمز التحليلي", "الوصف", "مركز التكلفة"], True)
    for record in records:
        add(source, [record.side, record.file, record.sheet, record.row, record.account, record.ref, record.name, str(record.date or ""), record.currency,
                     None if record.errors else record.amount, "؛ ".join(record.errors),
                     " | ".join(f"{column['column']} {column['header']}={column['value']}" for column in record.raw), record.columns,
                     record.account_name, record.analytic, record.description, record.cost_center])
    for filename, sheet_name, number, reason, content, side, kind, currency in excluded:
        label = "قرار المستخدم" if kind in ("confirmed", "restored") else "تنبيه" if kind == "info" else "مستبعد"
        add(source, [f"{label} ({side})", filename, sheet_name, number if number else "", "", "", "", "", currency, None,
                     f"{reason}: {KIND[kind]}" + ("؛ إن كان هذا الصف حركة فعلية، فأعد المطابقة باختيار «الملف دون عناوين»." if reason == "صف العناوين" and kind == "header" else ""),
                     content, "", "", "", "", ""])
    add(conclusion, ["العملة", "إجمالي الأول", "إجمالي الثاني (بعد ضبط الاتجاه)", "الفارق", "التوازن المالي", "اكتمال التتبع",
                     "سجلات بها أخطاء", "العملة معروفة", "قابلة للاعتماد", "صفوف غير محسومة لهذه العملة",
                     "صفوف غير محسومة العملة (عامة)", "سجلات بلا عملة (عامة)"], True)
    for currency, values in recon.items():
        add(conclusion, [currency or "غير معروفة", values["total_a"], values["total_b"], values["difference"],
                         "متوازن" if values["balanced"] else "غير متوازن", "مكتمل" if values["traced"] else "ناقص",
                         values["errors"], "نعم" if values["currency_ok"] else "لا", "نعم" if values["approvable"] else "لا",
                         values["unresolved"], values["unresolved_general"], values["no_currency"]])
    currencies = sorted({result["currency"] for result in results})
    dashboard.column_dimensions["A"].width = 24
    start = 20
    for index, value in enumerate(["الحالة حسب العملة", *[currency or "غير معروفة" for currency in currencies]], 1):
        dashboard.cell(start, index, value).font = Font(bold=True)
    for row_number, (key, label) in enumerate(LABEL.items(), start + 1):
        dashboard.cell(row_number, 1, label)
        for column, currency in enumerate(currencies, 2):
            dashboard.cell(row_number, column, sum(result["status"] == key and result["currency"] == currency for result in results))
    for sheet in (summary, source, differences): sheet.auto_filter.ref = sheet.dimensions
    for sheet in workbook:
        for column in "ABCDEFGHIJKLMNOPQ":
            sheet.column_dimensions[column].width = 40 if sheet in (summary, differences) and column in "BDH" else 20
        if sheet is not dashboard: sheet.freeze_panes = "A2"
    output = io.BytesIO(); workbook.save(output); return output.getvalue()
