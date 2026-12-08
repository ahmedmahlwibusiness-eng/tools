# خدمة المعالجة Python

هذه خدمة مستقلة وليست بديلاً عن Cloudflare Worker. في هذه المرحلة توفر فحص صحة وتعريف قدرات فقط؛ لم تُنقل إليها محركات PDF أو Excel أو المطابقة.

## المتطلبات
- Python 3.12 أو أحدث.
- Docker اختياري لتشغيلها داخل حاوية.
- اتصال HTTPS داخلي من Worker إلى عنوان الخدمة بعد نشرها.

## تشغيل محلي
من مجلد `services/python`:

```bash
python -m venv .venv
# Windows:
.venv\Scripts\activate
# Linux/macOS:
source .venv/bin/activate
python -m pip install -e ".[dev]"
```

اضبط رمزاً تجريبياً في جلسة الطرفية فقط:

```bash
# Linux/macOS
export PYTHON_SERVICE_TOKEN="replace-with-a-long-random-local-token"
# PowerShell
$env:PYTHON_SERVICE_TOKEN = "replace-with-a-long-random-local-token"
```

ثم شغّل الخدمة:

```bash
uvicorn app.main:app --reload --port 8080
```

- فحص الحياة: `GET http://127.0.0.1:8080/healthz`
- القدرات (يتطلب Bearer token): `GET http://127.0.0.1:8080/v1/capabilities`

لا تستخدم HTTP أو رمزاً تجريبياً في الإنتاج. الخدمة لا تفعّل CORS ولا تعرض واجهة توثيق عامة.

## تشغيل Docker
من مجلد `services/python`:

```bash
docker build -t tools-python-service .
docker run --rm -p 8080:8080 -e PYTHON_SERVICE_TOKEN="local-test-token" tools-python-service
```

## إعداد Cloudflare لاحقاً
بعد اختيار مزود استضافة خاص ونشر الحاوية مع HTTPS:
- أضف `PYTHON_SERVICE_URL` إلى Worker Variables (الأصل فقط، مثل `https://python-service.example.com`).
- أضف `PYTHON_SERVICE_TOKEN` إلى Worker Secrets.
- أضف القيمة نفسها كمتغير بيئة سري للخدمة Python.

لا تضع الأسرار في Git أو ملف `wrangler.toml` أو JavaScript يصل إلى المتصفح.

## سياسة البيانات
- لا تسجّل محتوى الملفات أو النصوص المالية.
- لا تحفظ الملفات بعد إكمال الطلب إلا بعد اعتماد سياسة احتفاظ منفصلة.
- أضف حدود أحجام الملفات والمهل الزمنية والطوابير قبل تشغيل عمليات ثقيلة.
- لا تضف مكتبات OCR أو PDF أو Excel قبل اختبار توافقها وتوثيق أثرها على الذاكرة وزمن التنفيذ.
