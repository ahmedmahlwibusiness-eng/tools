# دليل استضافة خدمة PDF على Google Cloud Run وربطها بـCloudflare

هذا هو مسار الاستضافة المعتمد لخدمة Python. يبقى موقع الأدوات وCloudflare Worker في مكانهما الحالي، ولا يلزم نقل الموقع نفسه إلى Google Cloud.

## ملخص البنية

- التطبيق: FastAPI + Python 3.12 داخل Docker.
- OCR: Tesseract مع حزم العربية والإنجليزية.
- المنصة: Google Cloud Run، مع التوسع إلى الصفر عند عدم وجود طلبات.
- الأسرار: Google Secret Manager.
- واجهة المستخدم: Cloudflare Worker، وهو يمرر الطلبات إلى خدمة Python عبر HTTPS.
- لا تُرسل ملفات PDF إلى نموذج ذكاء اصطناعي في مسار التحويل الأساسي.

## قبل البدء

1. افتح Google Cloud Console وأنشئ مشروعاً مخصصاً للخدمة أو اختر مشروعاً تملكه.
2. اربط المشروع بحساب فوترة. وجود حصة مجانية لا يلغي ضرورة تفعيل الفوترة، وقد تُحتسب رسوم عند تجاوز الحصة أو استخدام خدمات أخرى.
3. افتح Cloud Shell من أعلى لوحة Google Cloud.
4. تأكد أن حسابك لديه صلاحيات نشر Cloud Run واستخدام Cloud Build وSecret Manager وإدارة حساب خدمة.

## 1) تنزيل فرع الاختبار

نفّذ في Cloud Shell:

```bash
git clone --branch pdf-to-excel-python --single-branch https://github.com/ahmedmahlwibusiness-eng/tools.git
cd tools/services/python
```

يجب أن يكون مجلد العمل هو `services/python` لأنه يحتوي على Dockerfile وملفات التطبيق.

## 2) تحديد المشروع والمنطقة وتفعيل الخدمات

استبدل قيمة PROJECT_ID بمعرّف مشروع Google Cloud الفعلي (Project ID وليس الاسم الظاهر):

```bash
export PROJECT_ID="YOUR_PROJECT_ID"
export REGION="us-central1"

gcloud config set project "$PROJECT_ID"

gcloud services enable \
  run.googleapis.com \
  cloudbuild.googleapis.com \
  artifactregistry.googleapis.com \
  secretmanager.googleapis.com \
  iam.googleapis.com
```

تم اختيار `us-central1` كبداية لأنها منطقة من فئة الأسعار التي تعتمد عليها أمثلة الحصة المجانية في صفحة Google الرسمية. يمكن تغييرها لاحقاً بعد اختبار زمن الاستجابة.

## 3) إنشاء حساب خدمة ورمز داخلي آمن

أنشئ حساب خدمة مخصصاً للتطبيق:

```bash
gcloud iam service-accounts create pdf-to-excel-run \
  --display-name="PDF to Excel Cloud Run runtime"

export RUN_SERVICE_ACCOUNT="pdf-to-excel-run@$PROJECT_ID.iam.gserviceaccount.com"
```

أنشئ سراً عشوائياً في Secret Manager مباشرة، دون طباعته أو وضعه في Git:

```bash
openssl rand -hex 48 | gcloud secrets create pdf-python-service-token \
  --replication-policy="automatic" \
  --data-file=-

gcloud secrets add-iam-policy-binding pdf-python-service-token \
  --member="serviceAccount:$RUN_SERVICE_ACCOUNT" \
  --role="roles/secretmanager.secretAccessor"
```

إذا كان السر موجوداً مسبقاً، لا تنشئه مرة أخرى؛ أضف نسخة جديدة بالأمر `gcloud secrets versions add` بدلاً من ذلك.

## 4) نشر خدمة Python على Cloud Run

وأنت داخل `tools/services/python` نفّذ:

```bash
gcloud run deploy pdf-to-excel-python \
  --source . \
  --region "$REGION" \
  --service-account "$RUN_SERVICE_ACCOUNT" \
  --allow-unauthenticated \
  --port 8080 \
  --cpu 2 \
  --memory 2Gi \
  --concurrency 1 \
  --max 2 \
  --min 0 \
  --timeout 300s \
  --set-secrets="PYTHON_SERVICE_TOKEN=pdf-python-service-token:latest"
```

ملاحظات الإعداد:
- `--min 0` يسمح بالوصول إلى الصفر عند عدم وجود طلبات؛ لذلك لا توجد نسخة دائمة تعمل دون حاجة.
- `--max 2` يضع سقفاً أولياً لعدد النسخ لتقليل مخاطر الاستهلاك غير المتوقع.
- `--concurrency 1` يجعل كل نسخة تعالج طلب PDF واحداً في الوقت نفسه، وهو خيار متحفظ للذاكرة وعمليات OCR.
- الذاكرة 2GiB والمهلة 300 ثانية إعداد بداية، ويمكن تعديلهما بناءً على اختبارات ملفات فعلية.
- الوصول العام مطلوب حتى يستطيع Cloudflare Worker استدعاء عنوان الخدمة. هذا لا يجعل وظائف التحويل مفتوحة: كل مسارات `/v1` تتحقق من `PYTHON_SERVICE_TOKEN` وترفض الطلب غير الموثق.

## 5) استخراج عنوان الخدمة واختبارها

استخرج عنوان Cloud Run:

```bash
export SERVICE_URL="$(gcloud run services describe pdf-to-excel-python \
  --region "$REGION" --format='value(status.url)')"

echo "$SERVICE_URL"
```

نفّذ اختبارات الصحة والمصادقة:

```bash
curl -fsS "$SERVICE_URL/healthz"

# يجب أن يعيد هذا الطلب 401 دون رمز:
curl -sS -o /dev/null -w '%{http_code}\n' "$SERVICE_URL/v1/capabilities"

# اقرأ السر داخل متغير محلي لا تطبعه:
TOKEN="$(gcloud secrets versions access latest --secret=pdf-python-service-token)"
curl -fsS -H "Authorization: Bearer $TOKEN" "$SERVICE_URL/v1/capabilities"
unset TOKEN
```

النتائج المطلوبة:
- `/healthz` يعيد HTTP 200.
- `/v1/capabilities` دون رمز يعيد HTTP 401.
- طلب القدرات مع الرمز الصحيح يعيد `status: ready` والعمليتين `pdf-to-excel.preview` و`pdf-to-excel.export`.

## 6) ربط Cloudflare Worker

في Cloudflare Dashboard افتح:

**Workers & Pages → blogger-tools-gemini → Settings → Variables and Secrets**

أضف القيم في بيئة **Production**:

| الاسم | النوع | القيمة |
|---|---|---|
| `PYTHON_SERVICE_URL` | Variable | قيمة `SERVICE_URL`، عنوان HTTPS فقط دون مسار |
| `PYTHON_SERVICE_TOKEN` | Secret | نفس السر الموجود في Google Secret Manager |

انسخ السر مباشرة من Secret Manager إلى حقل Secret في Cloudflare. لا تضعه في Git أو `wrangler.toml` أو ملفات الواجهة أو المحادثة.

بعد قبول ودمج طلب التغيير الذي يحتوي على مسارات Python في Worker، انشر Worker إلى Production. لا يكفي إضافة المتغيرات وحدها إذا كان كود Worker الجديد لم يُنشر بعد.

## 7) اختبار الربط من Worker

بعد نشر Worker وضبط المتغيرين:

1. افتح مسار الإدارة `/api/admin/python/capabilities` بحساب مدير النظام.
2. يجب أن تظهر الخدمة بحالة `ready`.
3. اختبر تحويل PDF رقمي وآخر ممسوح ضوئياً بعد منح المستخدم صلاحية أداة PDF.
4. طابق الأرقام والتواريخ والأرصدة وورقة «مراجعة التحويل» مع أصل PDF قبل اعتماد النتائج.

## 8) ضبط التكلفة

تقدم Google Cloud Run حصة مجانية شهرية لخدمات الطلبات تشمل، وفق صفحة الأسعار الرسمية وبحسب شروط المنطقة والفوترة:
- 180,000 ثانية vCPU.
- 360,000 GiB-second للذاكرة.
- مليوني طلب.
- حصة منفصلة محدودة لنقل البيانات الصادر.

الحصة تُجمع على مستوى حساب الفوترة وتُطبّق شهرياً. هذه ليست ضماناً بأن كل استخدام سيكون مجانياً؛ ملفات OCR الكبيرة أو الاستخدام المكثف أو نقل البيانات أو الخدمات الأخرى قد تولّد رسوماً. راقب صفحة Billing وميزانيات التنبيه في Google Cloud.

إعداد البداية هنا يضع الحد الأقصى لنسخ الخدمة عند 2، ويجعل الحد الأدنى صفراً، ولا يثبت نسخة تعمل على مدار الساعة. يُنصح بإنشاء Budget alert في Google Cloud Billing، مع العلم أن التنبيه لا يوقف الإنفاق تلقائياً.

## ملاحظات أمنية وتشغيلية

- لا تضف رمز الخدمة إلى المستودع أو سجلات البناء أو لقطات الشاشة.
- لا تشارك عنوان الخدمة باعتباره API عاماً؛ مسارات `/v1` لا تعمل دون الرمز.
- لا يُخزن التطبيق ملفات المستخدمين في مخزن دائم؛ قد تستخدم المعالجة مساحة مؤقتة أثناء الطلب.
- لا ترفع حد الملفات أو عدد الصفحات قبل اختبار الذاكرة والمهلة.
- هذه الخدمة تحتاج اختباراً بملفات PDF فعلية منزوعة البيانات الحساسة قبل اعتمادها مالياً.

## حالة الإعداد

هذا الدليل والكود جاهزان للنشر من فرع `pdf-to-excel-python`. إضافة مشروع Google Cloud ونشر الخدمة وإعداد Secret Manager وCloudflare يتطلب صلاحية الدخول إلى حساباتك. لا تعتبر الخدمة منتقلة إلى Google Cloud حتى تنجح اختبارات الصحة والقدرات واختبار التحويل الفعلي.
