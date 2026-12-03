/* ============================================================
   tools.js — واجهات الأدوات الثلاث (PDF إلى Excel، استخراج النص، المطابقة)
   تحتاج: config.js ثم core.js ثم engine-pdf.js ثم engine-recon.js قبلها.
   الكود منقول من قالب المدونة دون تغيير في منطق المعالجة.
   ============================================================ */
(function(){
'use strict';
var G=window.TG,D=G.D,B=G.B,$=G.$,$$=G.$$,C=G.C,el=G.el,btn=G.btn,toast=G.toast,lib=G.lib,LIBS=G.LIBS,ocrWorker=G.ocrWorker,PX=window.PX,RC=window.RC;
function toolShell(node,html){node.innerHTML=html;var o={f:node.querySelector('input[type=file]'),drop:node.querySelector('.tgt-drop'),prog:node.querySelector('.tgt-prog'),res:node.querySelector('.tgt-res')};o.bar=o.prog.querySelector('i');o.msg=o.prog.querySelector('small');
 o.opt=function(n){var e=node.querySelector('[data-o='+n+']');return e.type==='checkbox'?e.checked:e.value};
 o.say=function(t,p){o.prog.hidden=false;o.msg.textContent=t;if(p!=null)o.bar.style.width=Math.round(p*100)+'%'};
 o.drop.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();o.f.click()}});
 ['dragenter','dragover'].forEach(function(ev){o.drop.addEventListener(ev,function(e){e.preventDefault();o.drop.classList.add('over')})});
 ['dragleave','drop'].forEach(function(ev){o.drop.addEventListener(ev,function(){o.drop.classList.remove('over')})});
 return o}
function dl(blob,name){var a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();setTimeout(function(){URL.revokeObjectURL(a.href);a.remove()},1500)}

var ICON_PDF='<svg viewBox="0 0 24 24" width="42" height="42" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/></svg>';
var ICON_IMG='<svg viewBox="0 0 24 24" width="42" height="42" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M21 16l-5-5-8 9"/></svg>';

function pdfTool(node){
 var T=toolShell(node,'<div class="tgt-card"><label class="tgt-drop" tabindex="0">'+ICON_PDF+'<b>اسحب ملف PDF إلى هنا أو اضغط للاختيار</b><small>تتم المعالجة داخل متصفحك ولا يُرفع ملفك إلى أي خادم.</small><input type="file" accept="application/pdf,.pdf"></label>'
 +'<div class="tgt-opts"><label>توزيع البيانات<select data-o="mode"><option value="one">ورقة واحدة للملف كله</option><option value="page">ورقة لكل صفحة</option></select></label>'
 +'<label data-one>عمود رقم الصفحة<select data-o="mark"><option value="first">في أول صف من كل صفحة</option><option value="all">في كل الصفوف</option><option value="none">بدون عمود</option></select></label>'
 +'<label class="tgt-chk" data-one><input type="checkbox" data-o="clean" checked> حذف ترويسة وتذييل الصفحات المتكررة</label>'
 +'<label data-one>عناوين الأعمدة<select data-o="hdr"><option value="once">مرة واحدة فقط (بدون تكرار)</option><option value="keep">تكرارها في كل صفحة</option></select></label>'
 +'<label>فصل الأعمدة<select data-o="gap"><option value="0.6">دقيق (أعمدة متقاربة)</option><option value="0.9" selected>متوسط</option><option value="1.6">واسع</option></select></label>'
 +'<label>اتجاه الجدول<select data-o="dir"><option value="auto">تلقائي</option><option value="rtl">من اليمين لليسار</option><option value="ltr">من اليسار لليمين</option></select></label>'
 +'<label>تصحيح حروف العربية<select data-o="fix"><option value="auto">تلقائي (موصى به)</option><option value="rev">عكس ترتيب الحروف</option><option value="none">بدون تصحيح</option></select></label>'
 +'<label>لغة الصفحات الممسوحة<select data-o="lang"><option value="ara+eng">عربي + إنجليزي</option><option value="ara">عربي</option><option value="eng">إنجليزي</option></select></label>'
 +'<label class="tgt-chk"><input type="checkbox" data-o="num" checked> تحويل الأرقام والتواريخ إلى قيم فعلية</label>'
 +'<label class="tgt-chk"><input type="checkbox" data-o="ocr" checked> قراءة الصفحات الممسوحة (OCR)</label></div>'
 +'<div class="tgt-prog" hidden><div class="tgt-bar"><i></i></div><small role="status"></small></div><div class="tgt-res" hidden></div></div>'
 +'<p class="tgt-note">يعمل بأفضل شكل مع ملفات PDF النصية. التنسيقات المعقدة (خلايا مدمجة، صور، جداول متداخلة) قد لا تُنقل كما في Adobe Acrobat، فراجع الناتج قبل الاعتماد عليه.</p>');
 var st=null,busy=false,last=null,out=[],rtl=false;
 function fail(e){busy=false;T.prog.hidden=false;T.bar.style.width='0';T.msg.textContent='تعذّر التحويل: '+(e&&e.message?e.message:'خطأ غير معروف')}
 function run(file){if(busy||!file)return;last=file;busy=true;T.res.hidden=true;
  (async function(){
   if(!/\.pdf$/i.test(file.name)&&file.type!=='application/pdf')throw new Error('اختر ملف PDF.');
   if(file.size>60*1048576)throw new Error('حجم الملف كبير (الحد 60 ميغابايت).');
   T.say('جارٍ تجهيز الأداة…',0.02);await Promise.all([lib('pdf'),lib('xlsx')]);
   if(!pdfjsLib.GlobalWorkerOptions.workerSrc){var tx=await(await fetch(LIBS.pdfw)).text();pdfjsLib.GlobalWorkerOptions.workerSrc=URL.createObjectURL(new Blob([tx],{type:'text/javascript'}))}
   var task=pdfjsLib.getDocument({data:await file.arrayBuffer()});task.onPassword=function(cb){cb(prompt('الملف محمي بكلمة مرور. أدخلها:')||'')};
   var doc=await task.promise,n=doc.numPages,pages=[],worker=null,i;
   if(n>300)throw new Error('عدد الصفحات كبير (الحد 300 صفحة).');
   for(i=1;i<=n;i++){T.say('قراءة الصفحة '+i+' من '+n+'…',0.05+0.9*(i-1)/n);
    var pg=await doc.getPage(i),vp=pg.getViewport({scale:1}),tc=await pg.getTextContent();
    var items=tc.items.filter(function(t){return t.str&&t.str.trim()}).map(function(t){var m=t.transform;return{s:t.str,x:m[4],y:vp.height-m[5],w:t.width,h:Math.abs(m[3])||t.height||10}}),scanned=false,ph=vp.height;
    if(items.length<3&&T.opt('ocr')){scanned=true;T.say('الصفحة '+i+' ممسوحة ضوئياً، جارٍ التعرف على النص (قد يستغرق وقتاً)…',0.05+0.9*(i-1)/n);
     worker=worker||await ocrWorker(T.opt('lang'),function(m){if(m.status==='recognizing text')T.say('التعرف على نص الصفحة '+i+'… '+Math.round(m.progress*100)+'%')});
     var v2=pg.getViewport({scale:2.5}),cv=document.createElement('canvas');cv.width=v2.width;cv.height=v2.height;ph=v2.height;
     await pg.render({canvasContext:cv.getContext('2d'),viewport:v2}).promise;
     var rr=await worker.recognize(cv);
     items=(rr.data.words||[]).filter(function(w){return w.text&&w.text.trim()&&w.confidence>25}).map(function(w){return{s:w.text,x:w.bbox.x0,y:w.bbox.y1,w:w.bbox.x1-w.bbox.x0,h:w.bbox.y1-w.bbox.y0}})}
    pages.push({items:items,scanned:scanned,h:ph})}
   if(worker)await worker.terminate();
   st={name:file.name.replace(/\.pdf$/i,''),pages:pages};busy=false;build()
  })().catch(fail)}
 function build(){if(!st)return;
  var fx=PX.prep(st.pages.map(function(p){return p.items}),T.opt('fix'),st.pages.map(function(p){return p.scanned})),lt=0,ar=0;
  fx.forEach(function(its){its.forEach(function(t){var m=t.s.match(/[A-Za-z\u0600-\u06FF]/g);if(m){lt+=m.length;var a=t.s.match(/[\u0600-\u06FF]/g);if(a)ar+=a.length}})});
  var d=T.opt('dir');rtl=d==='auto'?ar>lt*0.4:d==='rtl';var gap=parseFloat(T.opt('gap'));
  out=PX.buildAll(fx.map(function(its){return PX.lines(its)}),{gap:gap,rtl:rtl,hdr:T.opt('mode')==='one'?T.opt('hdr'):'keep'});
  var rows=0,tabs=0,scan=0,merged=null;out.forEach(function(o,i){rows+=o.rows.length;tabs+=o.tables;if(st.pages[i].scanned)scan++});
  if(T.opt('mode')==='one'){merged=PX.merge(out,st.pages.map(function(p){return p.h}),{clean:T.opt('clean'),mark:T.opt('mark')});rows=merged.length}
  T.prog.hidden=true;T.res.hidden=false;T.res.textContent='';
  if(!rows){T.res.appendChild(el('p',{text:'لم يُعثر على نص قابل للتحويل في هذا الملف.'+(T.opt('ocr')?'':' فعّل خيار قراءة الصفحات الممسوحة (OCR) إن كان الملف صوراً.')}));return}
  T.res.appendChild(el('p',{'class':'tgt-stat',text:st.pages.length+' صفحة · '+tabs+' جدول · '+rows+' صف'+(scan?' · '+scan+' صفحة ممسوحة قُرئت بالـ OCR':'')}));
  var first=(merged||out.filter(function(o){return o.rows.length})[0].rows).slice(0,30),mc=0;first.forEach(function(r){mc=Math.max(mc,r.length)});mc=Math.min(mc,12);
  var tb=document.createElement('table'),tw=document.createElement('div');tw.className='tgt-preview';if(rtl)tw.dir='rtl';
  first.forEach(function(r){var tr=tb.insertRow();for(var c=0;c<mc;c++){var td=tr.insertCell();td.textContent=r[c]||''}});tw.appendChild(tb);T.res.appendChild(tw);
  T.res.appendChild(el('div',{'class':'tgt-row'},[btn('تنزيل ملف Excel','down',toXlsx,'primary'),btn('اختيار ملف آخر',null,function(){T.f.value='';T.f.click()})]))}
 function toXlsx(){var wb=XLSX.utils.book_new(),num=T.opt('num'),i,SIGN=C['توقيع ملفات Excel']||'موقع تطوير الذات - احمد محلوي';
  function mk(rows){var ws=PX.sheet(rows,num),r=rows.length+1,rg=XLSX.utils.decode_range(ws['!ref']);ws[XLSX.utils.encode_cell({r:r,c:0})]={t:'s',v:SIGN};rg.e.r=Math.max(rg.e.r,r);ws['!ref']=XLSX.utils.encode_range(rg);return ws}
  if(T.opt('mode')==='one'){var rows=PX.merge(out,st.pages.map(function(p){return p.h}),{clean:T.opt('clean'),mark:T.opt('mark')});XLSX.utils.book_append_sheet(wb,mk(rows),'البيانات')}
  else for(i=0;i<out.length;i++)if(out[i].rows.length)XLSX.utils.book_append_sheet(wb,mk(out[i].rows),'صفحة '+(i+1));
  wb.Props={Title:st.name,Author:SIGN,LastAuthor:SIGN,Company:SIGN};wb.Workbook={Views:[{RTL:rtl}]};XLSX.writeFile(wb,st.name+'.xlsx')}
 T.f.addEventListener('change',function(){run(T.f.files[0])});
 T.drop.addEventListener('drop',function(e){e.preventDefault();run(e.dataTransfer.files[0])});
 function sync(){node.querySelectorAll('[data-one]').forEach(function(l){l.hidden=T.opt('mode')!=='one'})}sync();
 node.querySelectorAll('[data-o]').forEach(function(s){s.addEventListener('change',function(){var k=s.getAttribute('data-o');sync();if((k==='lang'||k==='ocr')&&last)run(last);else build()})})}

function ocrTool(node){
 var T=toolShell(node,'<div class="tgt-card"><label class="tgt-drop" tabindex="0">'+ICON_IMG+'<b>اسحب الصور إلى هنا أو اضغط للاختيار</b><small>يمكنك أيضاً لصق صورة من الحافظة (Ctrl+V). تتم المعالجة داخل متصفحك.</small><input type="file" accept="image/*" multiple></label>'
 +'<div class="tgt-opts"><label>لغة النص<select data-o="lang"><option value="ara+eng">عربي + إنجليزي</option><option value="ara">عربي</option><option value="eng">إنجليزي</option><option value="fra">فرنسي</option><option value="tur">تركي</option><option value="fas">فارسي</option><option value="urd">أردو</option></select></label>'
 +'<label>شكل النص في الصورة<select data-o="psm"><option value="3">تلقائي</option><option value="6">فقرة واحدة</option><option value="7">سطر واحد</option><option value="11">نصوص متفرقة</option></select></label>'
 +'<label class="tgt-chk"><input type="checkbox" data-o="enh" checked> تحسين الصورة قبل القراءة</label></div>'
 +'<div class="tgt-prog" hidden><div class="tgt-bar"><i></i></div><small role="status"></small></div>'
 +'<div class="tgt-res" hidden><textarea class="tgt-out" dir="auto" aria-label="النص المستخرج"></textarea><div class="tgt-row"><button type="button" class="btn primary" data-a="copy">نسخ النص</button><button type="button" class="btn" data-a="txt">تنزيل TXT</button><button type="button" class="btn" data-a="clear">مسح</button></div><small class="tgt-conf"></small></div></div>'
 +'<p class="tgt-note">الدقة تعتمد على وضوح الصورة وحجم الخط. الصور المائلة أو المضببة قد تعطي أخطاء، فراجع النص بعد الاستخراج.</p>');
 var ta=T.res.querySelector('textarea'),conf=T.res.querySelector('.tgt-conf'),busy=false,confs=[];
 function prep(img,enh){var w=img.naturalWidth||img.width,h=img.naturalHeight||img.height,s=1,mn=Math.min(w,h);if(enh&&mn<1000)s=Math.min(3,1000/mn);var mx=Math.max(w,h)*s;if(mx>4200)s*=4200/mx;
  var cv=document.createElement('canvas');cv.width=Math.max(1,Math.round(w*s));cv.height=Math.max(1,Math.round(h*s));var cx=cv.getContext('2d',{willReadFrequently:true});cx.fillStyle='#fff';cx.fillRect(0,0,cv.width,cv.height);cx.drawImage(img,0,0,cv.width,cv.height);
  if(enh){var d=cx.getImageData(0,0,cv.width,cv.height),a=d.data,lo=255,hi=0,i,g;for(i=0;i<a.length;i+=4){g=a[i]*0.299+a[i+1]*0.587+a[i+2]*0.114;a[i]=g;if(g<lo)lo=g;if(g>hi)hi=g}
   var rg=Math.max(hi-lo,1);for(i=0;i<a.length;i+=4){g=(a[i]-lo)*255/rg;a[i]=a[i+1]=a[i+2]=g}cx.putImageData(d,0,0)}
  return cv}
 function read(files){files=[].filter.call(files||[],function(f){return /^image\//.test(f.type)});if(!files.length||busy)return;busy=true;
  (async function(){
   var cur='',worker=null;T.say('جارٍ تجهيز الأداة…',0.02);
   worker=await ocrWorker(T.opt('lang'),function(m){if(m.status==='recognizing text')T.say(cur+' '+Math.round(m.progress*100)+'%');else if(/loading|initializ/.test(m.status))T.say('تحميل بيانات اللغة (مرة واحدة)…')});
   await worker.setParameters({tessedit_pageseg_mode:T.opt('psm')});
   for(var i=0;i<files.length;i++){cur='قراءة الصورة '+(i+1)+' من '+files.length+'…';T.say(cur,i/files.length);
    var bmp;try{bmp=await createImageBitmap(files[i])}catch(e){throw new Error('تعذّر فتح الصورة «'+files[i].name+'». استخدم JPG أو PNG أو WEBP.')}
    var r=await worker.recognize(prep(bmp,T.opt('enh')));var tx=(r.data.text||'').trim();confs.push(r.data.confidence);
    ta.value+=(ta.value?'\n\n':'')+(files.length>1||ta.value?'— '+(files[i].name||'صورة ملصوقة')+' —\n':'')+(tx||'(لم يُعثر على نص)')}
   await worker.terminate();busy=false;T.prog.hidden=true;T.res.hidden=false;
   var avg=confs.reduce(function(a,b){return a+b},0)/confs.length;conf.textContent='متوسط الثقة: '+Math.round(avg)+'% — راجع النص قبل استخدامه.'
  })().catch(function(e){busy=false;T.prog.hidden=false;T.bar.style.width='0';T.msg.textContent='تعذّر الاستخراج: '+(e&&e.message?e.message:'خطأ غير معروف')})}
 T.f.addEventListener('change',function(){read(T.f.files);T.f.value=''});
 T.drop.addEventListener('drop',function(e){e.preventDefault();read(e.dataTransfer.files)});
 if(node._paste)document.removeEventListener('paste',node._paste);
 node._paste=function(e){if(!node.isConnected)return;var fs=[];[].forEach.call((e.clipboardData&&e.clipboardData.items)||[],function(it){if(/^image\//.test(it.type)){var f=it.getAsFile();if(f)fs.push(f)}});if(fs.length){e.preventDefault();read(fs)}};
 document.addEventListener('paste',node._paste);
 T.res.addEventListener('click',function(e){var a=e.target.getAttribute&&e.target.getAttribute('data-a');if(!a)return;
  if(a==='copy'){(navigator.clipboard?navigator.clipboard.writeText(ta.value):Promise.reject()).then(function(){toast('تم نسخ النص')},function(){ta.select();document.execCommand('copy');toast('تم نسخ النص')})}
  else if(a==='txt')dl(new Blob(['\uFEFF'+ta.value],{type:'text/plain;charset=utf-8'}),'extracted-text.txt');
  else{ta.value='';confs=[];T.res.hidden=true}})}
/* ---------- أداة مطابقة الحسابات (واجهة) ---------- */
async function pdfToRows(file,say){
 if(file.size>60*1048576)throw new Error('حجم الملف كبير (الحد 60 ميغابايت).');
 say('جارٍ تجهيز قارئ PDF…');await lib('pdf');
 if(!pdfjsLib.GlobalWorkerOptions.workerSrc){var tx=await(await fetch(LIBS.pdfw)).text();pdfjsLib.GlobalWorkerOptions.workerSrc=URL.createObjectURL(new Blob([tx],{type:'text/javascript'}))}
 var task=pdfjsLib.getDocument({data:await file.arrayBuffer()});task.onPassword=function(cb){cb(prompt('الملف محمي بكلمة مرور. أدخلها:')||'')};
 var doc=await task.promise,n=doc.numPages,pages=[],empty=0,i;
 if(n>400)throw new Error('عدد الصفحات كبير (الحد 400 صفحة).');
 for(i=1;i<=n;i++){say('قراءة الصفحة '+i+' من '+n+'…');
  var pg=await doc.getPage(i),vp=pg.getViewport({scale:1}),tc=await pg.getTextContent();
  var items=tc.items.filter(function(t){return t.str&&t.str.trim()}).map(function(t){var m=t.transform;return{s:t.str,x:m[4],y:vp.height-m[5],w:t.width,h:Math.abs(m[3])||t.height||10}});
  if(items.length<3)empty++;pages.push({items:items,h:vp.height})}
 if(empty===n)throw new Error('هذا الملف ممسوح ضوئياً (صور بلا نص). حوّله أولاً بأداة استخراج النص من الصور أو استخدم نسخة Excel.');
 var fx=PX.prep(pages.map(function(p){return p.items}),'auto',pages.map(function(){return false})),lt=0,ar=0;
 fx.forEach(function(its){its.forEach(function(t){var m=t.s.match(/[A-Za-z؀-ۿ]/g);if(m){lt+=m.length;var a=t.s.match(/[؀-ۿ]/g);if(a)ar+=a.length}})});
 var out=PX.buildAll(fx.map(function(its){return PX.lines(its)}),{gap:0.9,rtl:ar>lt*0.4,hdr:'once'});
 return PX.merge(out,pages.map(function(p){return p.h}),{clean:true,mark:'none'})}
async function xlsOpen(file){
 await lib('xlsx');var wb=XLSX.read(await file.arrayBuffer(),{type:'array',cellDates:true});
 return{wb:wb,sheets:wb.SheetNames,get:function(n){return XLSX.utils.sheet_to_json(wb.Sheets[n],{header:1,raw:true,defval:'',blankrows:false})}}}

function reconTool(node){
 var st={mode:'two',f:[null,null],tol:'0',win:'10',skip:true,busy:false,g:null};
 var ROLE={two:['الملف الأول','الملف الثاني'],mid:['كشف الحساب الوسيط (يحوي المدين والتصفية)','ملف التصفية (اختياري، إن كانت التصفية في ملف آخر)']};
 var FIELDS=[['date','التاريخ'],['doc','رقم المستند / الفاتورة'],['ref','رقم المرجع'],['desc','البيان'],['debit','مدين'],['credit','دائن'],['amount','مبلغ واحد بإشارة (+مدين / −دائن)'],['cur','العملة']];
 var bar=el('i'),pmsg=el('small',{role:'status'}),prog=el('div',{'class':'tgt-prog',hidden:'hidden'},[el('div',{'class':'tgt-bar'},bar),pmsg]),res=el('div',{'class':'tgt-res',hidden:'hidden'});
 function say(t){prog.hidden=false;pmsg.textContent=t;bar.style.width='100%'}
 function sel(opts,val,fn){var s=el('select',{},opts.map(function(o){return el('option',{value:o[0],text:o[1]})}));s.value=val;s.addEventListener('change',function(){fn(s.value)});return s}
 function setRows(f,rows){
  rows=rows.map(function(r){return r.slice?r.slice():[]});f.rows=rows;
  var d=RC.detect(rows);f.start=d.start;f.map=d.map;f.heads=d.heads;
  var w=0;rows.slice(0,300).forEach(function(r){w=Math.max(w,r.length)});f.ncols=Math.min(40,w)}
 async function load(i,file){
  if(!file||st.busy)return;st.busy=true;res.hidden=true;st.g=null;
  try{var f={name:file.name,kind:'',sheets:[],sheet:'',get:null,rows:[]};
   if(/\.pdf$/i.test(file.name)||file.type==='application/pdf'){f.kind='pdf';setRows(f,await pdfToRows(file,say))}
   else{say('جارٍ قراءة الملف…');var o=await xlsOpen(file),best=o.sheets[0],bn=-1;f.kind='xls';f.sheets=o.sheets;f.get=o.get;
    o.sheets.forEach(function(s){var r=o.wb.Sheets[s]['!ref'],n=r?XLSX.utils.decode_range(r).e.r:0;if(n>bn){bn=n;best=s}});
    f.sheet=best;setRows(f,f.get(best))}
   st.f[i]=f;prog.hidden=true}
  catch(e){prog.hidden=false;pmsg.textContent='تعذّرت قراءة الملف: '+(e&&e.message?e.message:'خطأ غير معروف');bar.style.width='0'}
  st.busy=false;render()}
 function fmtV(v){if(v===null||v===undefined)return'';if(v&&typeof v==='object'&&v.f!==undefined)v=v.r;if(v instanceof Date)return v.toISOString().slice(0,10).replace(/-/g,'/');if(typeof v==='number')return Number.isInteger(v)?String(v):v.toFixed(2);return String(v)}
 function table(head,rows,cls){var t=el('table',{},[el('tr',{},head.map(function(h){return el('th',{text:h})}))].concat(rows.map(function(r){return el('tr',{},r.map(function(c){return el('td',{text:c})}))})));return el('div',{'class':cls||'rc-prev'},t)}
 function slotEl(i){
  var f=st.f[i],box=el('div',{'class':'rc-sec'}),inp=el('input',{type:'file',accept:'.pdf,.xlsx,.xls,.xlsm,.csv,application/pdf'}),ic=el('span');ic.innerHTML=ICON_PDF;
  var lab=el('label',{'class':'tgt-drop',tabindex:'0'},[ic,el('b',{text:f?'تغيير الملف':'اسحب ملف PDF أو Excel هنا أو اضغط للاختيار'}),el('small',{text:f?f.name:'PDF نصي، أو Excel، أو CSV'}),inp]);
  lab.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();inp.click()}});
  ['dragenter','dragover'].forEach(function(ev){lab.addEventListener(ev,function(e){e.preventDefault();lab.classList.add('over')})});
  ['dragleave','drop'].forEach(function(ev){lab.addEventListener(ev,function(){lab.classList.remove('over')})});
  lab.addEventListener('drop',function(e){e.preventDefault();load(i,e.dataTransfer.files[0])});
  inp.addEventListener('change',function(){load(i,inp.files[0])});
  box.appendChild(el('b',{text:ROLE[st.mode][i]}));box.appendChild(lab);
  if(!f)return box;
  if(f.sheets.length>1)box.appendChild(el('label',{'class':'tgt-opts'},['الورقة: ',sel(f.sheets.map(function(s){return[s,s]}),f.sheet,function(v){f.sheet=v;setRows(f,f.get(v));render()})]));
  var heads=f.heads||[];
  function colLabel(j){var h=heads[j]||'',sm='';
   if(!h){for(var r=f.start;r<Math.min(f.rows.length,f.start+15);r++){var v=f.rows[r]&&f.rows[r][j];if(v!==''&&v!=null){sm=v instanceof Date?'(تاريخ)':String(v);break}}}
   return RC.colL(j+1)+': '+String(h||sm||'—').slice(0,26)}
  var opt=[['-1','— غير موجود —']],j;for(j=0;j<f.ncols;j++)opt.push([String(j),colLabel(j)]);
  var pv=el('div',{});
  function prev(){pv.textContent='';
   var ents=RC.extract(f,i,{skip:st.skip}),nd=ents.filter(function(e){return e.dir==='d'}).length;
   pv.appendChild(el('p',{'class':'tgt-stat',text:'تم التعرف على '+ents.length+' حركة ('+nd+' مدين، '+(ents.length-nd)+' دائن).'}));
   if(!ents.length)pv.appendChild(el('p',{'class':'rc-warn',text:'لم تُقرأ أي حركة. تأكد من اختيار عمودي «مدين» و«دائن» (أو المبلغ بإشارة) وصف البيانات الأول.'}));
   else pv.appendChild(table(['التاريخ','المستند','البيان','مدين','دائن'],ents.slice(0,6).map(function(e){return[fmtV(e.date),e.doc||e.ref,String(e.desc).slice(0,48),e.dir==='d'?(e.c/100).toFixed(2):'',e.dir==='c'?(e.c/100).toFixed(2):'']})))}
  var sr=el('input',{type:'number',min:'1',value:String(f.start+1)});sr.addEventListener('change',function(){f.start=Math.max(0,(+sr.value||1)-1);prev()});
  var map=el('div',{'class':'rc-map'},FIELDS.map(function(fl){return el('label',{},[fl[1],sel(opt,String(f.map[fl[0]]),function(v){f.map[fl[0]]=+v;prev()})])}));
  map.appendChild(el('label',{},['أول صف بيانات (رقمه في الملف)',sr]));
  box.appendChild(el('p',{'class':'tgt-note',text:'راجع ربط الأعمدة، وصحّحه إن لزم:'}));box.appendChild(map);box.appendChild(pv);
  var raw=el('details',{},[el('summary',{text:'عرض الصفوف الأصلية للتأكد'}),table(Array.apply(null,{length:Math.min(f.ncols,14)}).map(function(_,k){return RC.colL(k+1)}),f.rows.slice(Math.max(0,f.start-2),f.start+8).map(function(r){return Array.apply(null,{length:Math.min(f.ncols,14)}).map(function(_,k){return fmtV(r[k]).slice(0,30)})}))]);
  box.appendChild(raw);prev();return box}
 function run(){
  var a=st.f[0],b=st.f[1],o={skip:st.skip};
  if(!a)return toast('اختر الملف الأول أولاً');
  if(st.mode==='two'&&!b)return toast('اختر الملف الثاني أيضاً');
  var bad=[a,b].filter(function(f){return f&&f.map.debit<0&&f.map.credit<0&&f.map.amount<0})[0];
  if(bad)return toast('حدد عمود «مدين» و«دائن» في الملف: '+bad.name);
  var e0=RC.extract(a,0,o),e1=b?RC.extract(b,1,o):[],L,R;
  if(st.mode==='two'){L=e0;R=e1}else{var all=e0.concat(e1);L=all.filter(function(e){return e.dir==='d'});R=all.filter(function(e){return e.dir==='c'})}
  if(!L.length&&!R.length)return toast('لم تُقرأ أي حركة من الملفات');
  var rs=RC.match(L,R,{tol:+st.tol,win:st.win}),cur=L.concat(R).some(function(e){return e.cur});
  var titles=st.mode==='two'?{L:'الملف الأول: '+a.name,R:'الملف الثاني: '+b.name}:{L:'الحساب الوسيط (مدين)',R:'التصفية (دائن)'};
  st.g=RC.grid(rs,{mode:st.mode,cur:cur,titles:titles});showRes()}
 function showRes(){
  var g=st.g;res.hidden=false;res.textContent='';
  res.appendChild(el('p',{'class':'tgt-stat',text:'اكتملت المطابقة: '+g.items+' بنداً في الخلاصة.'}));
  res.appendChild(el('div',{'class':'rc-stats'},Object.keys(g.stats).filter(function(k){return g.stats[k]>0}).map(function(k){return el('div',{},[el('b',{text:String(g.stats[k])}),k])})));
  var head=g.cols.map(function(c){return(c.g===1?(g.mid?'م: ':'أ: '):c.g===2?(g.mid?'ص: ':'ب: '):'')+c.t});
  res.appendChild(table(head,g.rows.slice(0,40).map(function(r){return r.map(fmtV)})));
  if(g.rows.length>40)res.appendChild(el('p',{'class':'tgt-note',text:'المعاينة تعرض أول 40 صفاً فقط، والملف المنزَّل يحوي كل البنود.'}));
  var dlb=btn('تنزيل الخلاصة (Excel)','down',function(){dlb.disabled=true;RC.write(g).then(function(){dlb.disabled=false},function(e){dlb.disabled=false;toast('تعذّر إنشاء الملف: '+(e&&e.message?e.message:''))})},'primary');
  res.appendChild(el('div',{'class':'tgt-row'},dlb))}
 function lab(t,ctl){return el('label',{},[t,ctl])}
 function render(){
  node.textContent='';
  var chk=el('input',{type:'checkbox'});chk.checked=st.skip;chk.addEventListener('change',function(){st.skip=chk.checked});
  var opts=el('div',{'class':'tgt-opts'},[
   lab('نوع المطابقة',sel([['two','بين ملفين: مدين في ملف يقابله دائن في الآخر وبالعكس'],['mid','حساب وسيط: المدين يقابله دائن التصفية']],st.mode,function(v){st.mode=v;st.g=null;res.hidden=true;render()})),
   lab('دقة المبلغ',sel([['0','تامة (بالفلس)'],['0.01','سماحية 0.01'],['0.05','سماحية 0.05'],['1','سماحية 1.00']],st.tol,function(v){st.tol=v})),
   lab('المطابقة بالمبلغ فقط (بلا رقم فاتورة)',sel([['off','معطّلة'],['3','±3 أيام'],['10','±10 أيام'],['30','±30 يوماً'],['any','أي تاريخ']],st.win,function(v){st.win=v})),
   el('label',{'class':'tgt-chk'},[chk,' تجاهل الأرصدة الافتتاحية والمجاميع'])]);
  var go=btn('ابدأ المطابقة','target',run,'primary');
  node.appendChild(el('div',{'class':'tgt-card'},[opts,el('div',{'class':'rc-files'},[slotEl(0),slotEl(1)]),el('div',{'class':'tgt-row'},go),prog,res]));
  node.appendChild(el('p',{'class':'tgt-note',text:'تتم المعالجة داخل متصفحك. تُطابق الحركات برقم الفاتورة المذكور في البيان أو عمود المستند مع المبلغ بدقة الفلس، ثم تُعرض الفروق في الخلاصة. راجع الخلاصة قبل اعتمادها.'}));
  if(st.g)showRes()}
 render()}

/* ---------- تشغيل الأداة المطلوبة في الصفحة ---------- */
function start(){
 G.init();
 $$('.tgt[data-tool]').forEach(function(slot){var k=slot.getAttribute('data-tool');
  G.gate(slot,function(n){k==='ocr'?ocrTool(n):k==='rec'?reconTool(n):pdfTool(n)})})}
if(D.readyState==='loading')D.addEventListener('DOMContentLoaded',start);else start();
})();
