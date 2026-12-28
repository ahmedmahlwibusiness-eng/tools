/* Opening balances v9.4 UI adapter. The daily-movement matcher is not modified. */
(function (g) {
  'use strict';
  function node(tag, text, cls) {
    var n = document.createElement(tag);
    if (text != null) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  }
  function readLocal(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error('تعذرت قراءة ' + file.name)); };
      reader.onload = function () {
        try {
          var bytes = reader.result;
          if (/\.(xlsx|xlsm)$/i.test(file.name)) return resolve({ name: file.name, bytes: bytes });
          if (!g.XLSX) throw new Error('مكتبة Excel غير متاحة لتحويل XLS/CSV.');
          var book = g.XLSX.read(bytes, { type: 'array', raw: true, cellDates: true });
          resolve({ name: file.name, bytes: g.XLSX.write(book, { bookType: 'xlsx', type: 'array', compression: true }) });
        } catch (e) { reject(e); }
      };
      reader.readAsArrayBuffer(file);
    });
  }
  function addButton(parent, label, action) {
    var b = node('button', label, 'btn'); b.type = 'button'; b.addEventListener('click', action); parent.appendChild(b); return b;
  }
  g.TG_RECON = function (root) {
    var card = node('section', null, 'tgt-card rc-v94');
    var status = node('p', 'محرك مطابقة الأرصدة الافتتاحية Python v9.4 — تتم المعالجة داخل المتصفح.', 'tgt-note');
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    status.setAttribute('data-opening-v94-status', 'true');
    var left = node('input'), right = node('input'), run, download, output = node('div');
    [left, right].forEach(function (input) { input.type = 'file'; input.multiple = 'multiple'; input.accept = '.xlsx,.xls,.xlsm,.csv'; });
    function busy(flag, message) { left.disabled = right.disabled = run.disabled = flag; status.textContent = message; }
    function fail(error) { busy(false, 'تعذر إكمال العملية: ' + (error.message || error)); }
    function render(data) {
      output.textContent = '';
      var summary = data.matcherSummary || {}, verdict = data.verdict || {};
      output.appendChild(node('h3', 'ملخص المطابقة v9.4'));
      output.appendChild(node('p', 'المجموعة الأولى: ' + (data.old || []).length + ' | المجموعة الثانية: ' + (data.fresh || []).length + ' | النتائج: ' + (data.matches || []).length + ' | المراجعة: ' + (data.review || []).length + ' | الزمن: ' + (Number(summary.elapsedMs || 0) / 1000).toFixed(2) + ' ثانية'));
      output.appendChild(node('p', verdict.comparison || verdict.final || 'تم إنشاء التقرير.'));
      output.appendChild(node('h3', 'نتائج المطابقة'));
      (data.matches || []).forEach(function (m) {
        var a = (m.old || []).map(function (x) { return x.code + ' — ' + x.name; }).join(' / ');
        var b = (m.fresh || []).map(function (x) { return x.code + ' — ' + x.name; }).join(' / ');
        output.appendChild(node('p', m.status + ' | ' + a + ' ⇄ ' + b + ' | ' + (m.note || '')));
      });
      output.appendChild(node('h3', 'المراجعة البشرية'));
      (data.review || []).filter(function (x) { return !x.resolved; }).forEach(function (item) {
        var group = node('div', null, 'rc-review');
        group.appendChild(node('p', (item.old || []).map(function (x) { return x.code + ' — ' + x.name; }).join(' / ') + ' — ' + item.reason));
        if (item.requiresGroupReview || (item.old || []).length !== 1) group.appendChild(node('p', 'مجموعة متعددة؛ يلزم حسمها كمجموعة ولا يسمح باعتماد مرشح منفرد.'));
        else (item.candidates || []).forEach(function (candidate) {
          addButton(group, 'اعتماد ' + candidate.code + ' — ' + candidate.name, function () {
            if (!g.confirm || g.confirm('تأكيد اعتماد هذا المرشح؟')) {
              busy(true, 'جارٍ تسجيل قرار المراجعة…');
              g.TG_OPENING_V94.approve(item.v94Id, candidate.recordUid).then(function (updated) { render(updated); busy(false, 'تم تحديث المراجعة والتقرير.'); }).catch(fail);
            }
          });
        });
        output.appendChild(group);
      });
      addButton(output, 'تنزيل تقرير Excel v9.4', function () { g.TG_OPENING_V94.downloadReport().catch(fail); });
    }
    async function execute() {
      if (!left.files.length || !right.files.length) return fail(new Error('اختر ملفاً واحداً على الأقل في كل مجموعة.'));
      busy(true, 'جارٍ تجهيز الملفات محلياً…'); output.textContent = '';
      try {
        var a = await Promise.all(Array.from(left.files).map(readLocal));
        var b = await Promise.all(Array.from(right.files).map(readLocal));
        busy(true, 'جارٍ تشغيل محرك المطابقة Python v9.4…');
        var result = await g.TG_OPENING_V94.run(a, b);
        if (!result || result.ok !== true || !result.coverage || result.coverage.ok !== true) throw new Error('لم يؤكد المحرك تغطية جميع السجلات.');
        render(result); busy(false, 'اكتملت المطابقة. راجع الحالات المعلقة ثم نزّل تقرير Excel.');
      } catch (error) { fail(error); }
    }
    card.appendChild(node('h3', 'مطابقة الأرصدة الافتتاحية — v9.4'));
    card.appendChild(node('p', 'أضف ملفاً أو عدة ملفات في كل مجموعة. يمكن وضع أي ملف في أي جهة؛ لا يوجد تخصيص ثابت للنظام القديم أو الجديد.'));
    card.appendChild(node('label', '1. المجموعة الأولى')); card.appendChild(left);
    card.appendChild(node('label', '2. المجموعة الثانية')); card.appendChild(right);
    run = addButton(card, 'بدء المطابقة', execute); download = addButton(card, 'تنزيل تقرير Excel', function () { g.TG_OPENING_V94.downloadReport().catch(fail); });
    card.appendChild(status); card.appendChild(output); root.textContent = ''; root.appendChild(card);
  };
})(window);
