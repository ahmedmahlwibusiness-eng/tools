# خدمة معالجة PDF إلى Excel

## المحركات
- Camelot 2.2: محرك الجداول في الخدمة. يدعم auto وlattice وstream وnetwork وhybrid. استخدم lattice للجداول ذات الحدود وnetwork أو stream للجداول التي تفصلها المسافات؛ auto يختار بين lattice وnetwork.
- pdfplumber: مسار احتياطي للملفات الرقمية، مع استخراج النص والجداول وإحداثياتها.
- Tesseract OCR مع pypdfium2: للصفحات المصورة، بالعربية والإنجليزية.
- openpyxl: لإنشاء XLSX بعد مراجعة المعاينة.

لا يتم تثبيت Camelot ML أو Docling أو PaddleOCR في الخدمة الأساسية الآن؛ إضافاتها تعتمد نماذج أكبر وموارد أعلى. ولا نستخدم PyMuPDF في الخدمة الحالية بسبب متطلبات مراجعة ترخيص AGPL.

## العمليات
- GET /healthz فحص حياة عام.
- GET /v1/capabilities يتطلب رمز الخدمة.
- POST /v1/pdf-to-excel/preview يعيد جداول قابلة للتحرير مع مصدر الاستخراج ومؤشرات Camelot.
- POST /v1/pdf-to-excel/export ينشئ ملف Excel مع ورقة مراجعة.

## حدود المعالجة والأمان
- حد الملف 30 ميغابايت و300 صفحة.
- ملفات PDF تُعالج مؤقتاً في الخدمة ولا تحفظ في مخزن دائم.
- واجهة المستخدم تمرر الملفات إلى الخدمة عبر Worker مصادق عليه؛ لا تضع PYTHON_SERVICE_TOKEN في الواجهة أو Git.
- تحذيرات OCR والأرقام والتواريخ الملتبسة تظهر ضمن ملاحظات المراجعة.
- لا يعتمد الاستخراج على تخمين توازن القيود. يجب مراجعة المدين والدائن والعملات مع أصل PDF.

## التطوير والاختبار
من مجلد services/python:
python -m pip install -e ".[dev]"
ruff check app tests
pytest -q

## النشر
الخدمة مرتبطة بمستودع ahmedmahlwibusiness-eng/tools من مجلد /services/python، وتُدار عبر Railway.
لا بد من حفظ PYTHON_SERVICE_TOKEN كسِر في Railway وCloudflare Worker بالقيمة نفسها، وPYTHON_SERVICE_URL عنوان Railway العام في إعدادات Worker.
