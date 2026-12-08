# أساس خدمة Python

هذه خدمة مستقلة تم تجهيز هيكلها فقط. لا تحتوي النسخة الحالية على أي أداة لمعالجة الملفات أو OCR أو Excel أو المطابقة، ولا يوجد فيها مسار لاستقبال الملفات.

## المسارات الحالية

- `GET /healthz`: فحص حياة عام، ولا يكشف الأسرار أو إعدادات الاتصال.
- `GET /v1/capabilities`: تعريف إصدار الواجهة والعمليات المتاحة. يتطلب رمز `Bearer` داخلياً، ويعيد حالياً قائمة عمليات فارغة.

لا تعرض الخدمة Swagger أو OpenAPI، ولا يوجد مسار تنفيذ أو رفع ملفات في هذه المرحلة.

## المصادقة

تقرأ الخدمة `PYTHON_SERVICE_TOKEN` من متغير بيئة خادمي. إذا لم يكن مضبوطاً تفشل خدمة القدرات مغلقاً وتعيد 503. الطلبات التي لا تحمل الرمز الصحيح تعيد 401.

لا تضع الرمز في Git أو ملفات الواجهة أو ملفات إعدادات منشورة. لا تضبط متغيرات خدمة فعلية ضمن هذا التغيير.

## التشغيل المحلي عند الحاجة

من مجلد `services/python`:

```bash
python -m venv .venv
# Windows PowerShell:
.venv\Scripts\activate
# Linux/macOS:
source .venv/bin/activate
python -m pip install -e ".[dev]"
```

اضبط رمزاً محلياً مؤقتاً في جلسة الطرفية فقط:

```bash
# Linux/macOS
export PYTHON_SERVICE_TOKEN="replace-with-a-long-random-local-token"
# PowerShell
$env:PYTHON_SERVICE_TOKEN = "replace-with-a-long-random-local-token"
```

ثم:

```bash
uvicorn app.main:app --reload --port 8080
pytest -q
ruff check app tests
```

## Docker

```bash
docker build -t tools-python-service .
docker run --rm -p 8080:8080 -e PYTHON_SERVICE_TOKEN="local-test-token" tools-python-service
```

## ربط Cloudflare مستقبلاً

بعد اختيار بيئة استضافة خاصة، ومراجعة متطلبات الحماية، يمكن إعداد `PYTHON_SERVICE_URL` كمتغير HTTPS على Worker و`PYTHON_SERVICE_TOKEN` كسر خادمي. لا تُفعّل هذه الإعدادات قبل تجهيز الخدمة ومراجعتها.

الموصل الحالي لا يقبل وجهة الاتصال من المستخدم، ولا يرسل ملفات أو بيانات مالية. سيعيد المسار الإداري 503 حتى تُجهّز إعدادات الخدمة على الخادم.
