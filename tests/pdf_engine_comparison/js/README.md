# اختبار محرك PDF.js الحالي

يشغّل compare_existing_engine.mjs مكتبة PDF.js المثبتة على ملفي PDF الاصطناعيين، ثم يمرر عناصر النص والإحداثيات إلى نفس الدوال التي يستخدمها الموقع:

- PX.prep لتصحيح النص العربي وفق سياسة المحرك الحالي.
- PX.lines لتجميع الكلمات في أسطر.
- PX.buildAll لبناء صفوف الجداول بين الصفحات.

يُحفظ التقرير في reports/pdfjs-engine-comparison.json ويُضم إلى Artifact المقارنة في GitHub Actions.

## التشغيل المحلي

يتطلب Node.js 20 أو أحدث. من جذر المستودع، بعد تشغيل مولّد PDF الاصطناعي ببايثون:

    npm install --prefix tests/pdf_engine_comparison/js --no-save --no-package-lock --no-audit --no-fund
    node tests/pdf_engine_comparison/js/compare_existing_engine.mjs

يفشل الاختبار إذا لم يستعد محرك الموقع أرقام الحسابات الستة والمبالغ الستة، أو إذا وضع مبلغًا في عمود غير صحيح أو ربطه بعملة غير صحيحة، في أي من عينتي الحدود أو عدم الحدود.

هذا اختبار على الشفرة الحالية دون تعديل ملفات الإنتاج، ولا يستدعي OCR أو الذكاء الاصطناعي.
