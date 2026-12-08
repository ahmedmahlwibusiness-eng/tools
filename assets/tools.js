/* ============================================================
   tools.js — واجهتا «PDF إلى Excel» و«استخراج النص من الصور»
   (واجهة المطابقة في tools-recon.js). الترتيب: config, core, engine-pdf, engine-recon,
   engine-xl, engine-ocr, engine-ai, reader ثم هذا الملف.
   ============================================================ */
(function(){
'use strict';
var G=window.TG,D=G.D,$=G.$,el=G.el,btn=G.btn,toast=G.toast,PX=window.PX,RC=window.RC,XL=window.XL,OC=window.OC,AI=window.AI,RD=window.RD;
function toolShell(node,html){node.innerHTML=html;var o={f:node.querySelector('input[type=file]'),drop:node.querySelector('.tgt-drop'),prog:node.querySelector('.tgt-prog'),res:node.querySelector('.tgt-res')};o.bar=o.prog.querySelector('i');o.msg=o.prog.querySelector('small');
  o.opt=function(n){var e=node.querySelector('[data-o='+n+']');return e.type==='checkbox'?e.checked:e.value};
  o.say=function(t,p){o.prog.hidden=false;o.msg.textContent=t;if(p!=null)o.bar.style.width=Math.round(p*100)+'%'};
  o.drop.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();o.f.click()}});
  ['dragenter','dragover'].forEach(function(ev){o.drop.addEventListener(ev,function(e){e.preventDefault();o.drop.classList.add('over')})});
  ['dragleave','drop'].forEach(function(ev){o.drop.addEventListener(ev,function(){o.drop.classList.remove('over')})});
  return o}
var ICON_PDF='<svg viewBox="0 0 24 24" width="42" height="42" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/></svg>';
var ICON_IMG='<svg viewBox="0 0 24 24" width="42" height="42" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M21 16l-5-5-8 9"/></svg>';
window.TG_ICONS={pdf:ICON_PDF,img:ICON_IMG};
function guessHeader(rows){
  for(var i=0;i<Math.min(6,rows.length);i++){var r=rows[i].filter(function(c){return c!==''&&c!=null});
    if(r.length>=3&&r.every(function(c){return PX.num(String(c))===null&&PX.date(String(c))===null}))return i}
  return 0}
function baseName(n){return String(n||'export').replace(/\.[^.]+$/,'').replace(/[\\\/:*?"<>|]+/g,' ').trim()||'export'}

function pdfTableSignature(row){
  return (row||[]).map(function(cell){
    return String(cell==null?'':cell).normalize('NFKC').replace(/\s+/g,' ').trim().toLowerCase();
  }).join('|');
}
function assemblePdfPlumberPages(plumberPages,fallbackPages,options){
  var usedPages=[],fallbackCount=0,totalTables=0;
  plumberPages=Array.isArray(plumberPages)?plumberPages:[];
  fallbackPages=Array.isArray(fallbackPages)?fallbackPages:[];
  var pageCount=Math.max(plumberPages.length,fallbackPages.length);
  for(var i=0;i<pageCount;i++){
    var direct=plumberPages[i]||{},fallback=fallbackPages[i]||{};
    var directRows=Array.isArray(direct.rows)?direct.rows.map(function(row){return row.slice()}):[];
    var useDirect=Number(direct.tables||0)>0&&directRows.some(function(row){return row.some(function(cell){return String(cell||'').trim()})});
    var rows=useDirect?directRows:(fallback.rows||[]).map(function(row){return row.slice()});
    if(!useDirect&&rows.length)fallbackCount++;
    totalTables+=useDirect?Number(direct.tables||0):Number(fallback.tables||0);
    usedPages.push({rows:rows,source:useDirect?'pdfplumber':'fallback',page:i+1});
  }
  var sheets=[];
  if(options.mode==='page'){
    usedPages.forEach(function(page){
      if(page.rows.some(function(row){return row.some(function(cell){return String(cell||'').trim()})})){
        sheets.push({name:'صفحة '+page.page,rows:page.rows,header:guessHeader(page.rows)});
      }
    });
  }else{
    var headerSignature='';
    if(usedPages.length&&usedPages[0].rows.length){
      var headerIndex=guessHeader(usedPages[0].rows);
      var header=usedPages[0].rows[headerIndex]||[];
      if(header.filter(function(cell){return String(cell||'').trim()}).length>=3)headerSignature=pdfTableSignature(header);
    }
    var merged=[],width=0;
    usedPages.forEach(function(page,pageIndex){
      var rows=page.rows.map(function(row){return row.slice()});
      if(pageIndex&&options.clean&&options.hdr==='once'&&headerSignature){
        rows=rows.filter(function(row){return pdfTableSignature(row)!==headerSignature});
      }
      rows.forEach(function(row){width=Math.max(width,row.length)});
      if(rows.some(function(row){return row.some(function(cell){return String(cell||'').trim()})})){
        if(merged.length&&merged[merged.length-1].some(function(cell){return String(cell||'').trim()}))merged.push([]);
        var firstWritten=false;
        rows.forEach(function(rawRow){
          var row=rawRow.slice();
          while(row.length<width)row.push('');
          if(options.mark==='first'){
            if(!firstWritten&&row.some(function(cell){return String(cell||'').trim()})){
              row.push('صفحة '+page.page);firstWritten=true;
            }else row.push('');
          }else if(options.mark==='all'){
            row.push(row.some(function(cell){return String(cell||'').trim()})?String(page.page):'');
          }
          merged.push(row);
        });
      }
    });
    if(merged.length&&options.mark!=='none'){
      var markerColumn=width;
      var markerHeader=-1;
      for(var h=0;h<Math.min(12,merged.length);h++){
        if(merged[h].filter(function(cell,index){return index<width&&String(cell||'').trim()}).length>=3){
          markerHeader=h;break;
        }
      }
      if(markerHeader>=0){
        while(merged[markerHeader].length<=markerColumn)merged[markerHeader].push('');
        if(!merged[markerHeader][markerColumn])merged[markerHeader][markerColumn]='رقم الصفحة';
      }
    }
    if(merged.length)sheets.push({name:'البيانات',rows:merged,header:guessHeader(merged)});
  }
  return {sheets:sheets,tables:totalTables,fallbackCount:fallbackCount,pages:usedPages};
}

/* ============================================================
   PDF → Excel
   ============================================================ */
function pdfTool(node){
  var T=toolShell(node,'<div class="tgt-card"><label class="tgt-drop" tabindex="0">'+ICON_PDF+'<b>اسحب ملف PDF إلى هنا أو اضغط للاختيار</b><small data-engine-note>المحركان المحليان يعالجان الملف داخل المتصفح. عند اختيار Camelot يُرسل PDF عبر اتصال HTTPS إلى خادم المعالجة لاستخراج الجداول.</small><input type="file" accept="application/pdf,.pdf"></label><div data-ai></div>'
  +'<div class="tgt-opts"><label>طريقة قراءة الصفحات<select data-o="how"><option value="auto">النصية محلياً، والممسوحة بالـ OCR المحلي</option><option value="ai-scan">النصية محلياً، والممسوحة بالذكاء الاصطناعي (أدق)</option><option value="ai-all">كل الصفحات بالذكاء الاصطناعي (للجداول المعقدة)</option></select></label>'
  +'<label data-engine-control>محرك استخراج الجداول<select data-o="engine"><option value="current">محلي: PDF.js + JavaScript</option><option value="pdfplumber">محلي: pdfplumber عبر Python داخل المتصفح</option><option value="camelot">الخادم: Camelot 2.2 + pdfplumber + OCR</option></select></label>'
  +'<label data-camelot-control>طريقة Camelot<select data-o="camelot_flavor"><option value="auto">تلقائي (اختيار الأنسب لكل صفحة)</option><option value="lattice">Lattice (جداول ذات حدود)</option><option value="network">Network (جداول بلا حدود ومحاذاة النص)</option><option value="stream">Stream (جداول تفصلها المسافات)</option><option value="hybrid">Hybrid (دمج كشف الخطوط والمحاذاة)</option></select></label>'
  +'<label>توزيع البيانات<select data-o="mode"><option value="one">ورقة واحدة للملف كله</option><option value="page">ورقة لكل صفحة</option></select></label>'
  +'<label data-one>عمود رقم الصفحة<select data-o="mark"><option value="none">بدون عمود</option><option value="first">في أول صف من كل صفحة</option><option value="all">في كل الصفوف</option></select></label>'
  +'<label class="tgt-chk" data-one><input type="checkbox" data-o="clean" checked> حذف ترويسة وتذييل الصفحات المتكررة</label>'
  +'<label data-one>عناوين الأعمدة<select data-o="hdr"><option value="once">مرة واحدة فقط (بدون تكرار)</option><option value="keep">تكرارها في كل صفحة</option></select></label>'
  +'<label data-local-layout>فصل الأعمدة في المحرك المحلي<select data-o="gap"><option value="0.6">دقيق (أعمدة متقاربة)</option><option value="0.9" selected>متوسط</option><option value="1.6">واسع</option></select></label>'
  +'<label>اتجاه الجدول<select data-o="dir"><option value="auto">تلقائي</option><option value="rtl">من اليمين لليسار</option><option value="ltr">من اليسار لليمين</option></select></label>'
  +'<label data-local-layout>تصحيح حروف العربية في المحرك المحلي<select data-o="fix"><option value="auto">تلقائي (موصى به)</option><option value="rev">عكس ترتيب الحروف</option><option value="none">بدون تصحيح</option></select></label>'
  +'<label>لغة الصفحات الممسوحة (OCR)<select data-o="lang"><option value="ara+eng">عربي + إنجليزي</option><option value="ara">عربي</option><option value="eng">إنجليزي</option></select></label>'
  +'<label class="tgt-chk"><input type="checkbox" data-o="num" checked> تحويل الأرقام والتواريخ إلى قيم فعلية</label>'
  +'<label>تنسيق الأرقام<select data-o="number_format"><option value="auto">تلقائي مع تجنب التخمين</option><option value="dot">1,234.56 (الفاصلة آلاف والنقطة عشرية)</option><option value="comma">1.234,56 (النقطة آلاف والفاصلة عشرية)</option></select></label>'
  +'<label>ترتيب التاريخ<select data-o="date_order"><option value="auto">تلقائي؛ اترك الملتبس نصاً</option><option value="dmy">يوم / شهر / سنة</option><option value="mdy">شهر / يوم / سنة</option></select></label>'
  +'<label class="tgt-chk"><input type="checkbox" data-o="ocr" checked> قراءة الصفحات الممسوحة (OCR بالعربية والإنجليزية)</label>'
  +'<label data-ai-hint style="flex:1 1 18rem">طلب أو تعليمات للذكاء الاصطناعي (اختياري)<input type="text" data-o="hint" placeholder="مثال: استخرج جدول القيود فقط، أو أعمدة الأسماء والمبالغ فقط"></label></div>'
  +'<div class="tgt-row" data-pdf-act hidden><button type="button" class="btn primary" data-pdf-send>إرسال للذكاء الاصطناعي</button><small class="tgt-note" data-pdf-file></small></div>'
  +'<div class="tgt-prog" hidden><div class="tgt-bar"><i></i></div><small role="status"></small><div class="tgt-row" data-pdf-retry hidden><button type="button" class="btn primary" data-pdf-again>إعادة المحاولة</button></div></div><div class="tgt-res" hidden></div></div>'
  +'<p class="tgt-note">الملفات النصية تُحوَّل بلا تخمين. بعد التحويل يفحص الموقع الأرصدة التراكمية والمجاميع المطبوعة ويلوّن الصفوف المشكوك فيها، ويمكنك تعديل أي خلية في المعاينة قبل التنزيل. راجع الناتج قبل اعتماده.</p>');
  T.f.closest('.tgt-card').querySelector('[data-ai]').appendChild(AI.panel(function(){},'pdf'));
  var st=null,busy=false,last=null,view=null,rtl=false;
  var actRow=node.querySelector('[data-pdf-act]'),sendBtn=node.querySelector('[data-pdf-send]'),fileLbl=node.querySelector('[data-pdf-file]'),retryRow=node.querySelector('[data-pdf-retry]'),retryBtn=node.querySelector('[data-pdf-again]'),dropB=T.drop.querySelector('b');
  function fail(e){busy=false;T.prog.hidden=false;T.bar.style.width='0';T.msg.textContent='تعذّر التحويل: '+(e&&e.message?e.message:'خطأ غير معروف');retryRow.hidden=!last;sync()}
  function pick(file){if(busy||!file)return;
    if(!/\.pdf$/i.test(file.name)&&file.type!=='application/pdf')return toast('اختر ملف PDF.');
    last=file;st=null;T.res.hidden=true;retryRow.hidden=true;T.prog.hidden=true;
    dropB.textContent='تم اختيار: '+file.name;
    if(T.opt('how')!=='auto'){sync();toast('تم تجهيز الملف. اكتب تعليماتك ثم اضغط «إرسال للذكاء الاصطناعي».');return}
    run(file)}
  function run(file){if(busy||!file)return;
    if(!/\.pdf$/i.test(file.name)&&file.type!=='application/pdf')return toast('اختر ملف PDF.');
    last=file;busy=true;T.res.hidden=true;retryRow.hidden=true;sendBtn.disabled=true;
    (async function(){
      var how=T.opt('how');
      if(how==='auto'&&T.opt('engine')==='camelot'){
        var token=await G.getIdToken(),base=AI.sharedUrl();
        if(!token||!base)throw new Error('انتهت جلسة الدخول أو خدمة المعالجة غير مهيأة. سجّل الدخول ثم حاول مجدداً.');
        var form=new FormData();
        form.append('file',file,file.name);
        form.append('mode',T.opt('mode'));
        form.append('clean',String(T.opt('clean')));
        form.append('mark',T.opt('mark'));
        form.append('ocr_enabled',String(T.opt('ocr')));
        form.append('ocr_all','false');
        form.append('ocr_language',T.opt('lang'));
        form.append('direction',T.opt('dir'));
        form.append('header_mode',T.opt('hdr'));
        form.append('number_format',T.opt('number_format'));
        form.append('date_order',T.opt('date_order'));
        form.append('extraction_engine','camelot');
        form.append('camelot_flavor',T.opt('camelot_flavor'));
        T.say('جارٍ إرسال PDF إلى خدمة Camelot المعتمدة، ثم استخراج الجداول…',0.12);
        var response=await fetch(base+'/api/python/pdf/preview',{
          method:'POST',headers:{'Authorization':'Bearer '+token},body:form,cache:'no-store'
        });
        var payload=null;
        try{payload=await response.json()}catch(_e){}
        if(!response.ok)throw new Error(payload&&payload.error&&payload.error.message||'فشلت خدمة Camelot ('+response.status+').');
        if(!payload||!Array.isArray(payload.sheets))throw new Error('استجابة خدمة Camelot غير مكتملة.');
        st=Object.assign({},payload,{
          python:true,camelot:true,pdfplumber:false,
          name:payload.name||baseName(file.name),
          sourceNotes:(payload.notes||[]).slice()
        });
        T.say('اكتمل الاستخراج بالخادم؛ جارٍ بناء معاينة قابلة للتحرير…',0.96);
        busy=false;sendBtn.disabled=false;retryRow.hidden=true;build();return;
      }
      var r=await RD.readPdf(file,{say:T.say,how:how,ocr:T.opt('ocr'),lang:T.opt('lang'),hint:T.opt('hint').trim()});
      if(how==='auto'){
        if(!window.PDFPython)throw new Error('محرك Python المحلي غير محمّل. حدّث الصفحة ثم أعد المحاولة.');
        if(T.opt('engine')==='pdfplumber'){
          T.say('جارٍ تشغيل pdfplumber على ملف PDF الأصلي داخل المتصفح…',0.90);
          var plumberResult=await window.PDFPython.extractPdf(file,{dir:T.opt('dir')},function(message){T.say(message,0.92)});
          var fallbackBuilt=RD.build(r.pages,{gap:parseFloat(T.opt('gap')),dir:T.opt('dir'),fix:T.opt('fix'),
            hdr:T.opt('mode')==='one'?T.opt('hdr'):'keep'});
          var assembled=assemblePdfPlumberPages(plumberResult.pages||[],fallbackBuilt.out,{
            mode:T.opt('mode'),clean:T.opt('clean'),hdr:T.opt('hdr'),mark:T.opt('mark')
          });
          var plumberNotes=(plumberResult.notes||[]).concat(r.notes||[]);
          if(assembled.fallbackCount){
            plumberNotes.push('استخدم الموقع المحرك الحالي كمسار احتياطي في '+assembled.fallbackCount+' صفحة لم يجد فيها pdfplumber جدولاً نصياً واضحاً (قد تشمل صفحات ممسوحة ضوئياً).');
          }
          var scannedPages=r.pages.filter(function(page){return page.scanned}).length;
          var plumberBase={python:true,pdfplumber:true,rtl:!!plumberResult.rtl,tables:assembled.tables,
            scanned_pages:scannedPages,page_count:plumberResult.page_count||r.pages.length,
            sourceNotes:plumberNotes.slice(),name:r.name||baseName(file.name)};
          if(!assembled.sheets.length){
            st=Object.assign({},r,{sheets:[],notes:plumberNotes,lowconf:r.lowconf||[],review_count:0},plumberBase);
          }else{
            T.say('اكتمل استخراج الجداول؛ جارٍ فحص الأرقام والتواريخ وتجهيز Excel محلياً…',0.95);
            var plumberPrepared=await window.PDFPython.prepareSheets(assembled.sheets,{
              num:T.opt('num'),number_format:T.opt('number_format'),date_order:T.opt('date_order')
            },plumberBase.rtl,plumberNotes,function(message){T.say(message,0.97)});
            st=Object.assign({},r,plumberPrepared,plumberBase);
          }
        }else if(T.opt('engine')==='python'){
          T.say('اكتملت قراءة PDF محلياً؛ جارٍ ترتيب العناصر بواسطة Python التجريبي…',0.90);
          var pyResult=await window.PDFPython.processPages(r,{
            gap:parseFloat(T.opt('gap')),dir:T.opt('dir'),fix:T.opt('fix'),
            mode:T.opt('mode'),hdr:T.opt('mode')==='one'?T.opt('hdr'):'keep',
            clean:T.opt('clean'),mark:T.opt('mark')
          },function(message){T.say(message,0.92)});
          var pySheets=pyResult.sheets||[];
          var pyBase={python:true,rtl:!!pyResult.rtl,tables:pyResult.tables||0,
            scanned_pages:pyResult.scanned_pages||0,page_count:pyResult.page_count||r.pages.length,
            sourceNotes:(pyResult.notes||r.notes||[]).slice(),name:r.name||baseName(file.name)};
          if(!pySheets.some(function(sheet){return sheet.rows&&sheet.rows.length})){
            st=Object.assign({},r,{sheets:[],notes:pyResult.notes||r.notes||[],lowconf:r.lowconf||[],review_count:0},pyBase);
          }else{
            T.say('جارٍ فحص القيم وتجهيز بيانات Excel بواسطة Python…',0.95);
            var pyPrepared=await window.PDFPython.prepareSheets(pySheets,{
              num:T.opt('num'),number_format:T.opt('number_format'),date_order:T.opt('date_order')
            },pyResult.rtl,pyResult.notes||r.notes,function(message){T.say(message,0.97)});
            st=Object.assign({},r,pyPrepared,pyBase);
          }
        }else{
          T.say('اكتملت قراءة PDF محلياً؛ جارٍ ترتيب الصفحات…',0.90);
          var built=RD.build(r.pages,{gap:parseFloat(T.opt('gap')),dir:T.opt('dir'),fix:T.opt('fix'),
            hdr:T.opt('mode')==='one'?T.opt('hdr'):'keep'});
          var sheets=[],tables=0,scanned=0;
          built.out.forEach(function(page,index){tables+=page.tables||0;if(r.pages[index]&&r.pages[index].scanned)scanned++});
          if(T.opt('mode')==='one'){
            var merged=RD.merge(r.pages,built,{clean:T.opt('clean'),mark:T.opt('mark')});
            if(merged.length)sheets.push({name:'البيانات',rows:merged});
          }else{
            built.out.forEach(function(page,index){
              if(page.rows&&page.rows.length)sheets.push({name:'صفحة '+(index+1),rows:page.rows.map(function(row){return row.slice()})});
            });
          }
          var baseState={python:true,rtl:built.rtl,tables:tables,
            scanned_pages:scanned,page_count:r.pages.length,sourceNotes:(r.notes||[]).slice(),
            name:r.name||baseName(file.name)};
          if(!sheets.some(function(sheet){return sheet.rows&&sheet.rows.length})){
            st=Object.assign({},r,{sheets:[],notes:r.notes||[],lowconf:r.lowconf||[],review_count:0},baseState);
          }else{
            T.say('جارٍ فحص القيم وتجهيز بيانات Excel بواسطة Python…',0.94);
            var prepared=await window.PDFPython.prepareSheets(sheets,{
              num:T.opt('num'),number_format:T.opt('number_format'),date_order:T.opt('date_order')
            },built.rtl,r.notes,function(message){T.say(message,0.97)});
            st=Object.assign({},r,prepared,baseState);
          }
        }
      }else{
        await G.lib('xlsx');
        st=r;
      }
      busy=false;sendBtn.disabled=false;retryRow.hidden=true;build()})().catch(function(e){sendBtn.disabled=false;fail(e)})}
  function sheetsFrom(){
    if(st.python){
      rtl=!!st.rtl;
      return{sheets:(st.sheets||[]).map(function(s){return{name:s.name,rows:s.rows.map(function(r){return r.slice()}),pythonHeader:s.header}}),
        tables:st.tables||0,scan:st.scanned_pages||0,ai:false,python:true,pdfplumber:!!st.pdfplumber,camelot:!!st.camelot};
    }
    var b=RD.build(st.pages,{gap:parseFloat(T.opt('gap')),dir:T.opt('dir'),fix:T.opt('fix'),hdr:T.opt('mode')==='one'?T.opt('hdr'):'keep'});rtl=b.rtl;
    var tabs=0,scan=0,sheets=[];
    b.out.forEach(function(o,i){tabs+=o.tables||0;if(st.pages[i].scanned)scan++});
    if(T.opt('mode')==='one'){var rows=RD.merge(st.pages,b,{clean:T.opt('clean'),mark:T.opt('mark')});sheets.push({name:'البيانات',rows:rows})}
    else b.out.forEach(function(o,i){if(o.rows.length)sheets.push({name:'صفحة '+(i+1),rows:o.rows.map(function(r){return r.slice()})})});
    return{sheets:sheets,tables:tabs,scan:scan,ai:b.hasAI,python:false}}
  function audit(){view.sheets.forEach(function(s){s.audit=RC.audit(s.rows)})}
  function build(){if(!st)return;
    view=sheetsFrom();T.prog.hidden=true;T.res.hidden=false;T.res.textContent='';
    var rows=0;view.sheets.forEach(function(s){rows+=s.rows.length});
    if(!rows){T.res.appendChild(el('p',{text:'لم يُعثر على نص قابل للتحويل في هذا الملف.'+(T.opt('ocr')?'':' فعّل خيار قراءة الصفحات الممسوحة (OCR) أو استخدم الذكاء الاصطناعي إن كان الملف صوراً.')}));return}
    audit();paint()}
  var cur=0,tbl=null;
  function paint(){
    T.res.textContent='';var s=view.sheets[cur]||view.sheets[0],rows=0;view.sheets.forEach(function(x){rows+=x.rows.length});
    T.res.appendChild(el('p',{'class':'tgt-stat',text:(st.page_count||(st.pages||[]).length)+' صفحة · '+view.tables+' جدول · '+rows+' صف'+(view.scan?' · '+view.scan+' صفحة ممسوحة':'')+(view.ai?' · قُرئت بعض الصفحات بالذكاء الاصطناعي':'')+(st.python?' · '+(st.camelot?'استخراج Camelot عبر الخدمة':'معالجة Python محلية'):'')}));
    /* نتيجة التحقق */
    var flagged=0,notes=[];view.sheets.forEach(function(x){flagged+=Object.keys(x.audit.flags).length;x.audit.notes.forEach(function(n){notes.push(n)})});
    var anyFound=view.sheets.some(function(x){return x.audit.found});
    var box=el('div',{'class':'rc-audit '+(flagged?'bad':'good')});
    if(anyFound){box.appendChild(el('b',{text:flagged?('⚠ '+flagged+' صف يحتاج مراجعة (ملوّن بالأحمر في المعاينة)'):'✓ اجتاز التحقق الحسابي'}));notes.forEach(function(n){box.appendChild(el('div',{text:n}))})}
    else box.appendChild(el('span',{text:'لم يُتعرَّف على أعمدة (مدين/دائن/رصيد) للتحقق الحسابي تلقائياً؛ راجع الأرقام بنفسك، أو تحقق من أن الجدول يحوي ترويسة واضحة.'}));
    T.res.appendChild(box);
    if(st.camelot&&Array.isArray(st.extraction_engines)){
      var labels={camelot:'Camelot',pdfplumber:'pdfplumber',tesseract:'Tesseract OCR'};
      T.res.appendChild(el('p',{'class':'tgt-note',text:'المحركات المستخدمة فعلياً: '+st.extraction_engines.map(function(x){return labels[x]||x}).join('، ')}));
      var pageSources=(st.pages||[]).filter(function(p){return p&&p.extractor});
      if(pageSources.length)T.res.appendChild(el('p',{'class':'tgt-note',text:'مصدر كل صفحة: '+pageSources.map(function(p){return 'ص'+p.page+' — '+(labels[p.extractor]||p.extractor)}).join('؛ ')}));
    }
    (st.notes||[]).forEach(function(n){T.res.appendChild(el('p',{'class':'rc-warn',text:n}))});
    if((st.lowconf||[]).length)T.res.appendChild(el('p',{'class':'rc-warn',text:'أرقام قُرئت بثقة منخفضة: '+st.lowconf.map(function(l){return l.text+' (ص'+l.page+')'}).join('، ')}));
    if(view.sheets.length>1){var sel=el('select',{},view.sheets.map(function(x,i){return el('option',{value:String(i),text:x.name})}));sel.value=String(cur);sel.addEventListener('change',function(){cur=+sel.value;paint()});T.res.appendChild(el('label',{'class':'tgt-opts'},['الورقة: ',sel]))}
    /* معاينة قابلة للتحرير */
    var MAX=1500,mc=0;s.rows.forEach(function(r){mc=Math.max(mc,r.length)});
    var tb=D.createElement('table'),tw=el('div',{'class':'tgt-preview edit'});if(rtl)tw.dir='rtl';tbl=tb;
    s.rows.slice(0,MAX).forEach(function(r,ri){var tr=tb.insertRow();if(s.audit.flags[ri]!=null){tr.className='flag';tr.title=s.audit.flags[ri]}
      var hd=s.audit.found?s.audit.header:-1;if(ri===hd)tr.className+=' hd';
      for(var c=0;c<mc;c++){var td=tr.insertCell();td.textContent=r[c]||'';td.contentEditable='true';td.dataset.r=ri;td.dataset.c=c}});
    tb.addEventListener('input',function(e){var t=e.target;if(!t.dataset||t.dataset.r==null)return;var rr=s.rows[+t.dataset.r];while(rr.length<=+t.dataset.c)rr.push('');rr[+t.dataset.c]=t.textContent});
    tw.appendChild(tb);T.res.appendChild(tw);
    if(s.rows.length>MAX)T.res.appendChild(el('p',{'class':'tgt-note',text:'تُعرض أول '+MAX+' صف للتحرير، والتنزيل يشمل كل الصفوف.'}));
    T.res.appendChild(el('p',{'class':'tgt-note',text:'يمكنك تعديل أي خلية مباشرة في الجدول أعلاه. اضغط «إعادة التحقق» بعد التعديل. تغيير الخيارات أعلاه يعيد بناء الجدول ويلغي تعديلاتك.'}));
    T.res.appendChild(el('div',{'class':'tgt-row'},[btn('تنزيل ملف Excel','down',toXlsx,'primary'),btn('إعادة التحقق',null,function(){audit();paint()}),btn('إعادة المحاولة من جديد',null,function(){if(last)run(last)}),btn('اختيار ملف آخر',null,function(){T.f.value='';T.f.click()})]))}
  async function toXlsx(){
    var sh=view.sheets.map(function(s){return{name:s.name,rows:s.rows,flags:s.audit.flags,
      header:s.audit.found?s.audit.header:(s.pythonHeader>=0?s.pythonHeader:guessHeader(s.rows))}});
    var notes=[];view.sheets.forEach(function(s){s.audit.notes.forEach(function(n){notes.push(n)})});
    (st.notes||[]).forEach(function(n){notes.push(n)});
    if(st.camelot){
      try{
        var token=await G.getIdToken(),base=AI.sharedUrl();
        if(!token||!base)throw new Error('انتهت جلسة الدخول أو خدمة التصدير غير مهيأة.');
        T.say('جارٍ إنشاء ملف Excel بواسطة خدمة Python…',0.98);
        var response=await fetch(base+'/api/python/pdf/export',{
          method:'POST',
          headers:{'Authorization':'Bearer '+token,'Content-Type':'application/json'},
          body:JSON.stringify({
            file_name:st.name||'PDF',
            title:st.name||'تحويل PDF',
            creator:(window.TGC&&window.TGC['توقيع ملفات Excel'])||'مركز الأدوات الذكية',
            sheets:sh,notes:notes,rtl:rtl,
            convert_numbers:!!T.opt('num'),
            number_format:T.opt('number_format'),
            date_order:T.opt('date_order')
          }),
          cache:'no-store'
        });
        if(!response.ok){
          var error={};try{error=await response.json()}catch(_e){}
          throw new Error(error&&error.error&&error.error.message||'فشل إنشاء Excel ('+response.status+').');
        }
        var blob=await response.blob();
        G.dl(blob,(st.name||'PDF')+'.xlsx');
        T.prog.hidden=true;
        toast('تم إنشاء ملف Excel بواسطة Camelot وخدمة Python. راجع ورقة «مراجعة التحويل» قبل الاعتماد.');
      }catch(e){T.prog.hidden=true;toast('تعذّر إنشاء ملف Excel: '+(e&&e.message||''))}
      return;
    }
    if(st.python){
      try{
        var blob=await window.PDFPython.createWorkbook({
          file_name:st.name||'PDF',
          title:st.name||'تحويل PDF',
          creator:(window.TGC&&window.TGC['توقيع ملفات Excel'])||'مركز الأدوات الذكية',
          sheets:sh,notes:notes,rtl:rtl,num:T.opt('num'),
          number_format:T.opt('number_format'),date_order:T.opt('date_order')
        },function(message){T.say(message,0.98)});
        G.dl(blob,(st.name||'PDF')+'.xlsx');
        T.prog.hidden=true;
        toast('تم إنشاء ملف Excel بواسطة Python محلياً. راجع ورقة «ملاحظات التحقق» قبل الاعتماد.');
      }catch(e){T.prog.hidden=true;toast('تعذّر إنشاء الملف: '+(e&&e.message||''))}
      return;
    }
    var extra=notes.map(function(note){return[note]});
    if(extra.length)sh.push({name:'ملاحظات التحقق',rows:[['ملاحظات التحقق']].concat(extra),header:0});
    XL.save(sh,{rtl:rtl,fileName:st.name+'.xlsx',num:T.opt('num'),title:st.name}).catch(function(e){toast('تعذّر إنشاء الملف: '+(e&&e.message||''))})
  }
  sendBtn.addEventListener('click',function(){if(!last)return toast('اختر ملف PDF أولاً.');run(last)});
  retryBtn.addEventListener('click',function(){if(!last)return toast('اختر ملف PDF أولاً.');run(last)});
  T.f.addEventListener('change',function(){if(T.f.files[0])pick(T.f.files[0])});
  T.drop.addEventListener('drop',function(e){e.preventDefault();if(e.dataTransfer.files[0])pick(e.dataTransfer.files[0])});
  function sync(){
    node.querySelectorAll('[data-one]').forEach(function(l){l.hidden=T.opt('mode')!=='one'});
    var isAI=T.opt('how')!=='auto',ah=node.querySelector('[data-ai-hint]');if(ah)ah.hidden=!isAI;
    var remote=!isAI&&T.opt('engine')==='camelot';
    node.querySelectorAll('[data-engine-control]').forEach(function(l){l.hidden=isAI});
    node.querySelectorAll('[data-camelot-control]').forEach(function(l){l.hidden=!remote});
    node.querySelectorAll('[data-local-layout]').forEach(function(l){l.hidden=remote||isAI});
    var note=node.querySelector('[data-engine-note]');
    if(note)note.textContent=remote
      ?'اختيار Camelot يرسل ملف PDF عبر HTTPS إلى خدمة المعالجة على الخادم. يستخدم Camelot ثم pdfplumber عند الحاجة، وTesseract للصفحات المصورة.'
      :isAI
        ?'وضع الذكاء الاصطناعي يرسل الصفحات إلى مزود الذكاء الاصطناعي المفعّل في إعدادات الأداة.'
        :'المحركان المحليان يعالجان الملف داخل المتصفح. لن يُرسل PDF إلى الخادم إلا عند اختيار Camelot.';
    actRow.hidden=!(isAI&&last);
    if(last)fileLbl.textContent='الملف الجاهز: '+last.name;
  }sync();
  node.querySelectorAll('[data-o]').forEach(function(s){s.addEventListener('change',function(){var k=s.getAttribute('data-o');sync();if(k==='hint')return;if(k==='how'&&T.opt('how')!=='auto')return;
    var reprepare=['num','number_format','date_order'];
    if(last&&st&&st.camelot&&reprepare.indexOf(k)>=0){run(last);return}
    if(last&&st&&st.python&&reprepare.indexOf(k)>=0){
      busy=true;sendBtn.disabled=true;T.say('جارٍ إعادة فحص الأرقام والتواريخ بواسطة Python…');
      window.PDFPython.prepareSheets(st.sheets,{
        num:T.opt('num'),number_format:T.opt('number_format'),date_order:T.opt('date_order')
      },st.rtl,st.sourceNotes||[],function(message){T.say(message,0.96)})
       .then(function(result){st=Object.assign({},st,result);busy=false;sendBtn.disabled=false;build()})
       .catch(function(error){sendBtn.disabled=false;fail(error)});
      return;
    }
    var rerun=['lang','ocr','how','engine','camelot_flavor','mode','mark','clean','hdr','gap','dir','fix'];
    if(last&&rerun.indexOf(k)>=0)run(last);else build()})})}

/* ============================================================
   استخراج النص من الصور (محلي بـ Tesseract أو بنموذج ذكاء اصطناعي لخط اليد)
   ============================================================ */
function ocrTool(node){
  var T=toolShell(node,'<div class="tgt-card"><label class="tgt-drop" tabindex="0">'+ICON_IMG+'<b>اسحب الصور إلى هنا أو اضغط للاختيار</b><small>يمكنك أيضاً لصق صورة من الحافظة (Ctrl+V).</small><input type="file" accept="image/*" multiple></label><div data-ai></div>'
  +'<div class="tgt-opts"><label>طريقة القراءة<select data-o="engine"><option value="local">محلية (Tesseract): للمطبوع، لا تغادر الصورة متصفحك</option><option value="ai">ذكاء اصطناعي: لخط اليد والصور الصعبة (يتطلب تفعيل الخدمة أو مفتاحاً خاصاً)</option></select></label>'
  +'<label>المحتوى<select data-o="kind"><option value="text">نص</option><option value="table">جدول/كشف → Excel (ذكاء اصطناعي)</option></select></label>'
  +'<label>لغة النص (للقراءة المحلية)<select data-o="lang"><option value="ara+eng">عربي + إنجليزي</option><option value="ara">عربي</option><option value="eng">إنجليزي</option><option value="fra">فرنسي</option><option value="tur">تركي</option><option value="fas">فارسي</option><option value="urd">أردو</option></select></label>'
  +'<label>شكل النص في الصورة<select data-o="psm"><option value="3">تلقائي</option><option value="6">فقرة واحدة</option><option value="7">سطر واحد</option><option value="11">نصوص متفرقة</option></select></label>'
  +'<label>تدوير الصورة<select data-o="rot"><option value="0">بدون</option><option value="90">90° باتجاه الساعة</option><option value="180">180°</option><option value="270">90° عكس الساعة</option></select></label>'
  +'<label class="tgt-chk"><input type="checkbox" data-o="enh" checked> تحسين الصورة (تباين وإضاءة)</label>'
  +'<label class="tgt-chk"><input type="checkbox" data-o="skew" checked> تقويم ميل الصورة تلقائياً</label>'
  +'<label class="tgt-chk"><input type="checkbox" data-o="acc" checked> دقة عالية (تجربة نسختين من الصورة واختيار الأفضل، أبطأ)</label>'
  +'<label class="tgt-chk"><input type="checkbox" data-o="dig"> الصورة أرقام فقط (مبالغ/تواريخ)</label>'
  +'<label class="tgt-chk"><input type="checkbox" data-o="west" checked> تحويل الأرقام الهندية (٠-٩) إلى إنجليزية في الناتج</label>'
  +'<label>سياق اختياري للذكاء الاصطناعي<input type="text" data-o="hint" placeholder="مثال: فاتورة بخط اليد، أو كشف حساب بنك"></label></div>'
  +'<div class="tgt-row" data-ocr-act hidden><button type="button" class="btn primary" data-ocr-send>إرسال للذكاء الاصطناعي</button><button type="button" class="btn" data-ocr-clear>إلغاء الصور</button><small class="tgt-note" data-ocr-files></small></div>'
  +'<div class="tgt-prog" hidden><div class="tgt-bar"><i></i></div><small role="status"></small><div class="tgt-row" data-ocr-retry hidden><button type="button" class="btn primary" data-ocr-again>إعادة المحاولة</button></div></div>'
  +'<div class="tgt-res" hidden><textarea class="tgt-out" dir="auto" aria-label="النص المستخرج"></textarea><div class="tgt-row"><button type="button" class="btn primary" data-a="copy">نسخ النص</button><button type="button" class="btn" data-a="txt">تنزيل TXT</button><button type="button" class="btn" data-a="xlsx" hidden>تنزيل Excel</button><button type="button" class="btn" data-a="rerun">إعادة المحاولة من جديد</button><button type="button" class="btn" data-a="clear">مسح</button></div><small class="tgt-conf"></small><div class="rc-lines"></div></div></div>'
  +'<p class="tgt-note">القراءة المحلية ممتازة للمطبوع الواضح لكنها لا تقرأ خط اليد بدقة؛ لخط اليد فعّل الذكاء الاصطناعي. راجع النص دائماً، خصوصاً الأرقام.</p>');
  T.f.closest('.tgt-card').querySelector('[data-ai]').appendChild(AI.panel(null,'ocr'));
  var ta=T.res.querySelector('textarea'),conf=T.res.querySelector('.tgt-conf'),lines=T.res.querySelector('.rc-lines'),xb=T.res.querySelector('[data-a=xlsx]'),busy=false,confs=[],tabRows=[],tabRtl=false,tabName='جدول',pending=[];
  var oAct=node.querySelector('[data-ocr-act]'),oSend=node.querySelector('[data-ocr-send]'),oClr=node.querySelector('[data-ocr-clear]'),oLbl=node.querySelector('[data-ocr-files]'),oRetry=node.querySelector('[data-ocr-retry]'),oAgain=node.querySelector('[data-ocr-again]'),oDropB=T.drop.querySelector('b');
  function ocrUseAI(){return T.opt('engine')==='ai'||T.opt('kind')==='table'}
  function syncOcr(){var ai=ocrUseAI();oAct.hidden=!(ai&&pending.length);if(pending.length)oLbl.textContent=pending.length+' صورة جاهزة: '+pending.map(function(f){return f.name||'صورة'}).slice(0,3).join('، ')+(pending.length>3?'…':'')}
  var W=function(s){return T.opt('west')?s.replace(/[٠-٩]/g,function(d){return d.charCodeAt(0)-1632}).replace(/[۰-۹]/g,function(d){return d.charCodeAt(0)-1776}):s};
  async function localRead(worker,cv){
    var vs=[T.opt('enh')?OC.enhance(cv,'gray'):cv];if(T.opt('acc'))vs.push(OC.enhance(cv,'bin'));
    var best=null;for(var i=0;i<vs.length;i++){var r=await worker.recognize(vs[i]);if(!best||r.data.confidence>best.data.confidence)best=r}
    return best}
  function queue(files){files=[].filter.call(files||[],function(f){return /^image\//.test(f.type)});if(!files.length||busy)return;
    pending=ocrUseAI()?pending.concat(files):files;oRetry.hidden=true;T.prog.hidden=true;
    oDropB.textContent='تم تجهيز '+pending.length+' صورة';
    if(ocrUseAI()){syncOcr();toast('تم تجهيز الصور. اكتب ملاحظاتك ثم اضغط «إرسال للذكاء الاصطناعي».');return}
    read(pending)}
  function read(files){files=[].filter.call(files||[],function(f){return /^image\//.test(f.type)});if(!files.length||busy)return;pending=files;busy=true;oRetry.hidden=true;oSend.disabled=true;
    (async function(){
      var eng=T.opt('engine'),kind=T.opt('kind'),useAI=eng==='ai'||kind==='table',worker=null,cur='';
      if(useAI&&!AI.ready())throw new Error('خدمة الذكاء الاصطناعي غير مفعّلة. اربط خادم الموقع أو أدخل مفتاحك من «إعدادات الذكاء الاصطناعي» أعلاه.');
      if(!useAI){T.say('جارٍ تجهيز الأداة…',0.02);
        worker=await G.ocrWorker(T.opt('lang'),function(m){if(m.status==='recognizing text')T.say(cur+' '+Math.round(m.progress*100)+'%');else if(/loading|initializ/.test(m.status))T.say('تحميل بيانات اللغة (مرة واحدة)…')});
        var dg=T.opt('dig');await worker.setParameters({tessedit_pageseg_mode:dg?'6':T.opt('psm'),preserve_interword_spaces:'1',tessedit_char_whitelist:dg?'0123456789٠١٢٣٤٥٦٧٨٩.,-/:() ':''})}
      try{
        for(var i=0;i<files.length;i++){cur='قراءة الصورة '+(i+1)+' من '+files.length+'…';T.say(cur,i/files.length);
          var bmp;try{bmp=await createImageBitmap(files[i])}catch(e){throw new Error('تعذّر فتح الصورة «'+files[i].name+'». استخدم JPG أو PNG أو WEBP.')}
          var cv=OC.load(bmp,{rot:T.opt('rot'),up:!useAI,max:useAI?3000:4200}),title=(files.length>1||ta.value?'— '+(files[i].name||'صورة ملصوقة')+' —\n':''),tx='';
          if(T.opt('skew')){var dk=OC.deskew(cv);cv=dk.cv}
          if(useAI){T.say(cur+' (الذكاء الاصطناعي: '+AI.label()+')',i/files.length);
            var img=OC.jpeg(cv,2400,0.9),hint=T.opt('hint');
            if(kind==='table'){var tr=await AI.table(img,hint,'ocr');tabRows=tabRows.concat(tr.rows);tabRtl=tr.rtl;tabName=baseName(files[0].name||'جدول');tx=tr.rows.map(function(r){return r.join('\t')}).join('\n');if(tr.truncated)tx+='\n(تنبيه: قد يكون الناتج مقطوعاً)'}
            else{var tt=await AI.text(img,hint,'ocr');tx=tt.text;if(tt.truncated)tx+='\n(تنبيه: قد يكون الناتج مقطوعاً)'}}
          else{var r=await localRead(worker,cv);tx=(r.data.text||'').trim();confs.push(r.data.confidence);
            (r.data.lines||[]).forEach(function(l){if(l.text&&l.text.trim()&&l.confidence<75)lines.appendChild(el('div',{text:'ثقة '+Math.round(l.confidence)+'%: '+W(l.text.trim())}))})}
          ta.value+=(ta.value?'\n\n':'')+title+W(tx||'(لم يُعثر على نص)')}
      }finally{if(worker)try{await worker.terminate()}catch(e){}}
      busy=false;oSend.disabled=false;oRetry.hidden=true;T.prog.hidden=true;T.res.hidden=false;xb.hidden=!tabRows.length;syncOcr();
      if(confs.length){var avg=confs.reduce(function(a,b){return a+b},0)/confs.length;conf.textContent='متوسط الثقة: '+Math.round(avg)+'% — راجع النص قبل استخدامه.'+(lines.children.length?' الأسطر التالية بثقة منخفضة:':'')}
      else conf.textContent='قُرئ بالذكاء الاصطناعي ('+AI.label()+') — راجع الأرقام والأسماء قبل الاعتماد.'
    })().catch(function(e){busy=false;oSend.disabled=false;T.prog.hidden=false;T.bar.style.width='0';T.msg.textContent='تعذّر الاستخراج: '+(e&&e.message?e.message:'خطأ غير معروف');oRetry.hidden=!pending.length;syncOcr()})}
  oSend.addEventListener('click',function(){if(!pending.length)return toast('اختر صورة أولاً.');read(pending)});
  oAgain.addEventListener('click',function(){if(!pending.length)return toast('اختر صورة أولاً.');read(pending)});
  oClr.addEventListener('click',function(){pending=[];oDropB.textContent='اسحب الصور إلى هنا أو اضغط للاختيار';syncOcr()});
  node.querySelectorAll('[data-o]').forEach(function(s){s.addEventListener('change',syncOcr)});
  T.f.addEventListener('change',function(){queue(T.f.files);T.f.value=''});
  T.drop.addEventListener('drop',function(e){e.preventDefault();queue(e.dataTransfer.files)});
  if(node._paste)D.removeEventListener('paste',node._paste);
  node._paste=function(e){if(!node.isConnected)return;var fs=[];[].forEach.call((e.clipboardData&&e.clipboardData.items)||[],function(it){if(/^image\//.test(it.type)){var f=it.getAsFile();if(f)fs.push(f)}});if(fs.length){e.preventDefault();queue(fs)}};
  D.addEventListener('paste',node._paste);
  T.res.addEventListener('click',function(e){var a=e.target.getAttribute&&e.target.getAttribute('data-a');if(!a)return;
    if(a==='copy'){(navigator.clipboard?navigator.clipboard.writeText(ta.value):Promise.reject()).then(function(){toast('تم نسخ النص')},function(){ta.select();D.execCommand('copy');toast('تم نسخ النص')})}
    else if(a==='txt')G.dl(new Blob(['﻿'+ta.value],{type:'text/plain;charset=utf-8'}),'extracted-text.txt');
    else if(a==='xlsx'){var rows=tabRows.map(function(r){return r.map(W)});XL.save([{name:'الجدول',rows:rows,header:guessHeader(rows),flags:(RC.audit(rows).flags)}],{rtl:tabRtl,fileName:tabName+'.xlsx'}).catch(function(x){toast('تعذّر إنشاء الملف: '+(x&&x.message||''))})}
    else if(a==='rerun'){if(!pending.length)return toast('لا توجد صور محفوظة لإعادة المحاولة.');ta.value='';confs=[];tabRows=[];lines.textContent='';T.res.hidden=true;read(pending)}
    else{ta.value='';confs=[];tabRows=[];lines.textContent='';T.res.hidden=true}})}

/* ---------- تشغيل الأداة المطلوبة في الصفحة ---------- */
function start(){
  G.init();
  G.$$('.tgt[data-tool]').forEach(function(slot){var k=slot.getAttribute('data-tool');
    G.gate(slot,function(n){G.allowedIds().then(function(ids){n.textContent='';if(ids.indexOf(k)<0)n.appendChild(G.deniedCard());else k==='ocr'?ocrTool(n):k==='rec'?window.TG_RECON(n):pdfTool(n)})})})}
if(D.readyState==='loading')D.addEventListener('DOMContentLoaded',start);else start();
})();
