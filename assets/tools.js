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
  var usedPages=[],fallbackCount=0,totalTables=0,camelotCount=0,pdfplumberCount=0;
  plumberPages=Array.isArray(plumberPages)?plumberPages:[];
  fallbackPages=Array.isArray(fallbackPages)?fallbackPages:[];
  var pageCount=Math.max(plumberPages.length,fallbackPages.length);
  for(var i=0;i<pageCount;i++){
    var direct=plumberPages[i]||{},fallback=fallbackPages[i]||{};
    var directRows=Array.isArray(direct.rows)?direct.rows.map(function(row){return row.slice()}):[];
    var useDirect=Number(direct.tables||0)>0&&directRows.some(function(row){return row.some(function(cell){return String(cell||'').trim()})});
    var rows=useDirect?directRows:(fallback.rows||[]).map(function(row){return row.slice()});
    totalTables+=useDirect?Number(direct.tables||0):Number(fallback.tables||0);
    var pageMeta=Object.assign({},fallback,direct);
    if(!String(pageMeta.heading_text||'').trim()&&String(fallback.heading_text||'').trim()){
      pageMeta.heading_text=String(fallback.heading_text);
    }
    if(!Array.isArray(pageMeta.items)||!pageMeta.items.length){
      pageMeta.items=Array.isArray(fallback.items)?fallback.items:[];
    }
    var pageSource=direct.source||(useDirect?'pdfplumber':'fallback');
    if(pageSource==='fallback'&&rows.length)fallbackCount++;
    if(pageSource==='camelot'&&rows.length)camelotCount++;
    if(pageSource==='pdfplumber'&&rows.length)pdfplumberCount++;
    usedPages.push(Object.assign(pageMeta,{rows:rows,source:pageSource,page:i+1}));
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
  return {sheets:sheets,tables:totalTables,fallbackCount:fallbackCount,camelotCount:camelotCount,pdfplumberCount:pdfplumberCount,pages:usedPages};
}

/* ============================================================
   PDF → Excel
   ============================================================ */
function pdfTool(node){
  var T=toolShell(node,
    '<div class="tgt-card">'
    +'<label class="tgt-drop" tabindex="0">'+ICON_PDF
    +'<b>اسحب ملف PDF إلى هنا أو اضغط للاختيار</b>'
    +'<small>يبدأ استخراج الجداول تلقائياً عند اختيار الملف.</small>'
    +'<input type="file" accept="application/pdf,.pdf"></label>'
    +'<div class="tgt-opts">'
    +'<label>توزيع البيانات<select data-o="mode"><option value="one">ورقة واحدة للملف كله</option><option value="page">ورقة لكل صفحة</option></select></label>'
    +'<label>اتجاه الجداول<select data-o="dir"><option value="auto">تلقائي</option><option value="rtl">من اليمين لليسار</option><option value="ltr">من اليسار لليمين</option></select></label>'
    +'<label data-one>عمود رقم الصفحة<select data-o="mark"><option value="none">بدون عمود</option><option value="first">في أول صف من كل صفحة</option><option value="all">في كل الصفوف</option></select></label>'
    +'<label class="tgt-chk" data-one><input type="checkbox" data-o="clean" checked> حذف ترويسة وتذييل الصفحات المتكررة</label>'
    +'<label data-one>عناوين الأعمدة<select data-o="hdr"><option value="once">مرة واحدة فقط</option><option value="keep">الاحتفاظ بتكرارها</option></select></label>'
    +'<label class="tgt-chk"><input type="checkbox" data-o="num" checked> تحويل الأرقام والتواريخ الواضحة إلى قيم فعلية في Excel</label>'
    +'</div>'
    +'<section class="tgt-pdf-options" aria-label="خيارات قراءة PDF"><b>خيارات قراءة الصفحات</b><small>تُقرأ الصفحات بمحرك Python محلي داخل المتصفح. لا يُرفع ملف PDF إلى Railway. ويمكن تشغيل الذكاء الاصطناعي اختيارياً للصفحات التي لا يستطيع المحرك المحلي قراءتها.</small><div class="tgt-pdf-checks">'
    +'<label><input type="checkbox" data-o="currency" checked> إضافة عمود العملة لكل صف من عنوان الصفحة</label>'
    +'<label><input type="checkbox" data-o="ocr" checked> استخدام OCR محلي للصفحات الممسوحة</label>'
    +'<label><input type="checkbox" data-o="camelot" checked> تجربة Camelot 1.0.9 تلقائياً للصفحات التي لم يستخرج منها pdfplumber جدولاً (تحميل إضافي عند الحاجة فقط)</label>'
    +'<label><input type="checkbox" data-o="ai"> الاستعانة بالذكاء الاصطناعي عند تعذّر القراءة المحلية (صورة الصفحة المتعثرة فقط)</label>'
    +'<label>مراجعة Gemini للجدول<select data-o="aiReview"><option value="off">إيقاف — معالجة محلية فقط</option><option value="uncertain">الصفحات غير المؤكدة فقط</option><option value="all">كل الصفحات (حتى 12 صفحة في العملية)</option></select></label>'
    +'<small>عند التفعيل تُرسل صورة الصفحة الأصلية مع نص PDF.js والجدول المحلي إلى Gemini المجاني. لا تُرسل ملفات سرية. إذا انتهت الحصة المجانية أو تعذّر الاتصال يستمر التحويل محلياً.</small>'
    +'</div></section>'
    +'<div class="tgt-prog" hidden><div class="tgt-bar"><i></i></div><small role="status"></small>'
    +'<div class="tgt-row" data-pdf-retry hidden><button type="button" class="btn primary" data-pdf-again>إعادة المحاولة</button></div></div>'
    +'<div class="tgt-res" hidden></div></div>'
    +'<p class="tgt-note">يمكنك مراجعة الجداول وتعديل الخلايا قبل تنزيل ملف Excel. القيم غير الواضحة تُعلّم للمراجعة بدلاً من تخمينها.</p>');
  var st=null,busy=false,last=null,view=null,rtl=false,cur=0,fullscreenShell=null,fullscreenButton=null,gridZoom=1,eyeComfort=false;
  function syncFullscreenButton(){
    var active=!!(fullscreenShell&&(document.fullscreenElement===fullscreenShell||fullscreenShell.classList.contains("is-expanded")));
    if(fullscreenButton){fullscreenButton.textContent=active?"إنهاء ملء الشاشة":"ملء الشاشة";fullscreenButton.setAttribute("aria-pressed",String(active));}
  }
  document.addEventListener("fullscreenchange",function(){
    if(fullscreenShell&&document.fullscreenElement!==fullscreenShell)fullscreenShell.classList.remove("is-expanded");
    syncFullscreenButton();
  });
  document.addEventListener("keydown",function(event){
    if(event.key==="Escape"&&fullscreenShell&&fullscreenShell.classList.contains("is-expanded")){
      fullscreenShell.classList.remove("is-expanded");
      syncFullscreenButton();
    }
  });
  function toggleGridFullscreen(shell,button){
    fullscreenShell=shell;fullscreenButton=button;
    if(document.fullscreenElement===shell){if(document.exitFullscreen)document.exitFullscreen().catch(function(){});return;}
    if(shell.classList.contains("is-expanded")){shell.classList.remove("is-expanded");syncFullscreenButton();return;}
    if(shell.requestFullscreen){
      try{shell.requestFullscreen().then(syncFullscreenButton).catch(function(){shell.classList.add("is-expanded");syncFullscreenButton();});}
      catch(_e){shell.classList.add("is-expanded");syncFullscreenButton();}
    }else{shell.classList.add("is-expanded");syncFullscreenButton();}
  }
  var retryRow=node.querySelector('[data-pdf-retry]'),retryBtn=node.querySelector('[data-pdf-again]');
  var dropB=T.drop.querySelector('b');
  if(retryBtn)retryBtn.addEventListener('click',function(){if(last)run(last)});

  function fail(error){
    busy=false;
    T.say('تعذّر التحويل: '+(error&&error.message?error.message:'حدث خطأ غير معروف.'),0);
    retryRow.hidden=!last;
  }
  function pick(file){
    if(busy||!file)return;
    if(!/\.pdf$/i.test(file.name)&&file.type!=='application/pdf')return toast('اختر ملف PDF.');
    if(file.size>30*1024*1024)return toast('حجم الملف يتجاوز الحد الحالي البالغ 30 ميغابايت.');
    last=file;st=null;view=null;T.res.hidden=true;retryRow.hidden=true;
    dropB.textContent='تم اختيار: '+file.name;
    run(file);
  }
  function run(file){
    if(busy||!file)return;
    last=file;busy=true;T.res.hidden=true;retryRow.hidden=true;
    (async function(){
      if(!window.PDFPython)throw new Error('محرك Python المحلي غير محمّل. حدّث الصفحة ثم أعد المحاولة.');
      T.say('تهيئة Python محلياً داخل المتصفح…',0.04);
      var direct=await window.PDFPython.extractPdf(file,{dir:T.opt('dir')},function(message){
        T.say(message,0.12);
      });
      var fallbackRead=null,fallbackBuilt=null,fallbackPages=[];
      var directPages=Array.isArray(direct.pages)?direct.pages:[];
      var extraNotes=[];
      function pageHasUsableTable(page){
        return Number(page&&page.tables)>0&&Array.isArray(page.rows)&&page.rows.some(function(row){
          return Array.isArray(row)&&row.some(function(cell){return String(cell||'').trim()});
        });
      }
      var failedPageNumbers=directPages.filter(function(page){return !pageHasUsableTable(page);}).map(function(page,index){
        return Number(page&&page.page)||directPages.indexOf(page)+1;
      });
      var camelotPagesUsed=0;
      if(T.opt('camelot')&&failedPageNumbers.length&&window.PDFPython.extractCamelot){
        try{
          T.say('محرك pdfplumber لم يجد جدولاً في '+failedPageNumbers.length+' صفحة؛ تجربة Camelot المحلي…',0.24);
          var camelotResult=await window.PDFPython.extractCamelot(file,failedPageNumbers,{dir:T.opt('dir')},function(message){
            T.say(message,0.31);
          });
          var camelotByPage=new Map((camelotResult.pages||[]).map(function(page){return[Number(page.page),page]}));
          directPages=directPages.map(function(page,index){
            var pageNo=Number(page&&page.page)||index+1;
            var candidate=camelotByPage.get(pageNo);
            if(!candidate||!Array.isArray(candidate.rows)||!candidate.rows.length||Number(candidate.tables)<=0)return page;
            var hasColumns=candidate.rows.some(function(row){return Array.isArray(row)&&row.filter(function(cell){return String(cell||'').trim()}).length>=2});
            if(!hasColumns||Number(candidate.quality||0)<0.20){
              extraNotes.push('الصفحة '+pageNo+': وجد Camelot بنية غير مؤكدة، لذلك لم تُعتمد نتيجته تلقائياً.');
              return page;
            }
            camelotPagesUsed++;
            return Object.assign({},page,candidate,{
              page:pageNo,source:'camelot',
              heading_text:String(page.heading_text||candidate.heading_text||''),
              items:Array.isArray(page.items)?page.items:[],
              has_text:page.has_text!==false
            });
          });
          (camelotResult.notes||[]).forEach(function(note){extraNotes.push(String(note))});
          if(camelotPagesUsed){
            extraNotes.push('استُخدم Camelot 1.0.9.0 في '+camelotPagesUsed+' صفحة؛ راجع هذه الصفحات قبل اعتماد الأرقام المالية.');
          }
        }catch(camelotError){
          extraNotes.push('لم يتوافق Camelot 1.0.9.0 مع بيئة هذا المتصفح أو تعذّر تحميل حزمته؛ استمر التحويل بالمحركات المحلية الحالية. التفاصيل: '+String(camelotError&&camelotError.message||camelotError).slice(0,180));
        }
      }
      failedPageNumbers=directPages.filter(function(page){return !pageHasUsableTable(page);}).map(function(page,index){
        return Number(page&&page.page)||directPages.indexOf(page)+1;
      });
      var needsFallback=failedPageNumbers.length>0;
      var aiReviewMode=String(T.opt('aiReview')||'off');
      var hasFreeGemini=!!(AI&&(AI.sharedUrl()||(AI.cfg().k&&String(AI.cfg().k.gemini||'').trim())));
      var aiReviewPages=[],aiReviewedPages=0,aiProvisionalPages=0;
      function reviewPageNeedsAI(page){
        if(!pageHasUsableTable(page))return true;
        var rows=(page.rows||[]).filter(function(row){return Array.isArray(row)&&row.some(function(cell){return String(cell||'').trim()})});
        if(page.source==='camelot'||page.strategy==='text')return true;
        if(rows.length<3)return true;
        var widths=rows.map(function(row){return row.filter(function(cell){return String(cell||'').trim()}).length}).filter(Boolean);
        if(widths.length>=3){
          var sorted=widths.slice().sort(function(a,b){return a-b});
          if(sorted[sorted.length-1]-sorted[0]>=2)return true;
          var modal=sorted[Math.floor(sorted.length/2)],outliers=widths.filter(function(w){return Math.abs(w-modal)>1}).length;
          if(outliers/widths.length>0.35)return true;
        }
        return !String(page.heading_text||'').trim();
      }
      if(aiReviewMode!=='off'){
        if(!hasFreeGemini){
          extraNotes.push('لم تُنفذ مراجعة Gemini؛ لا يوجد اتصال مشترك أو مفتاح Gemini مجاني مضبوط. استمر التحويل بالمحركات المحلية.');
        }else{
          aiReviewPages=(aiReviewMode==='all'
            ?Array.from({length:directPages.length},function(_,index){return index+1})
            :directPages.filter(reviewPageNeedsAI).map(function(page,index){return Number(page.page)||directPages.indexOf(page)+1}));
          if(aiReviewMode==='uncertain'&&!aiReviewPages.length)extraNotes.push('فحص الجودة لم يجد صفحات مشتبهًا بها؛ لم تُرسل صفحات إلى Gemini.');
          if(aiReviewPages.length>12){
            extraNotes.push('حمايةً للحصة المجانية، اقتصرت مراجعة Gemini على أول 12 صفحة من الصفحات المحددة؛ بقية الصفحات عولجت محلياً.');
            aiReviewPages=aiReviewPages.slice(0,12);
          }
        }
      }
      var camelotPagesUsed=0;
      if(T.opt('camelot')&&failedPageNumbers.length&&window.PDFPython.extractCamelot){
        try{
          T.say('محرك pdfplumber لم يجد جدولاً في '+failedPageNumbers.length+' صفحة؛ تجربة Camelot المحلي…',0.24);
          var camelotResult=await window.PDFPython.extractCamelot(file,failedPageNumbers,{dir:T.opt('dir')},function(message){
            T.say(message,0.31);
          });
          var camelotByPage=new Map((camelotResult.pages||[]).map(function(page){return[Number(page.page),page]}));
          directPages=directPages.map(function(page,index){
            var pageNo=Number(page&&page.page)||index+1;
            var candidate=camelotByPage.get(pageNo);
            if(!candidate||!Array.isArray(candidate.rows)||!candidate.rows.length||Number(candidate.tables)<=0)return page;
            var hasColumns=candidate.rows.some(function(row){return Array.isArray(row)&&row.filter(function(cell){return String(cell||'').trim()}).length>=2});
            if(!hasColumns||Number(candidate.quality||0)<0.20){
              extraNotes.push('الصفحة '+pageNo+': وجد Camelot بنية غير مؤكدة، لذلك لم تُعتمد نتيجته تلقائياً.');
              return page;
            }
            camelotPagesUsed++;
            return Object.assign({},page,candidate,{
              page:pageNo,source:'camelot',
              heading_text:String(page.heading_text||candidate.heading_text||''),
              items:Array.isArray(page.items)?page.items:[],
              has_text:page.has_text!==false
            });
          });
          (camelotResult.notes||[]).forEach(function(note){extraNotes.push(String(note))});
          if(camelotPagesUsed){
            extraNotes.push('استُخدم Camelot 1.0.9.0 في '+camelotPagesUsed+' صفحة؛ راجع هذه الصفحات قبل اعتماد الأرقام المالية.');
          }
        }catch(camelotError){
          extraNotes.push('لم يتوافق Camelot 1.0.9.0 مع بيئة هذا المتصفح أو تعذّر تحميل حزمته؛ استمر التحويل بالمحركات المحلية الحالية. التفاصيل: '+String(camelotError&&camelotError.message||camelotError).slice(0,180));
        }
      }
      failedPageNumbers=directPages.filter(function(page){return !pageHasUsableTable(page);}).map(function(page,index){
        return Number(page&&page.page)||directPages.indexOf(page)+1;
      });
      needsFallback=failedPageNumbers.length>0;
      var fallbackRead=null,fallbackBuilt=null,fallbackPages=[];
      if(needsFallback||aiReviewPages.length){
        T.say(needsFallback?'بعض الصفحات تحتاج إلى قارئ PDF.js/OCR المحلي؛ جارٍ فحصها صفحةً صفحة…':'جارٍ استخراج نصوص PDF.js وإحداثياتها للمقارنة…',0.40);
        var aiEnabled=T.opt('ai')&&AI.ready();
        if(T.opt('ai')&&!AI.ready()){
          extraNotes.push('لم تُستخدم مساعدة الذكاء الاصطناعي للصفحات المتعثرة لأن إعدادات الاتصال غير مكتملة؛ استُخدمت القراءة المحلية وOCR بدلاً منها.');
        }
        try{
          fallbackRead=await RD.readPdf(file,{
            say:T.say,
            how:aiEnabled?'ai-scan':'auto',
            ocr:T.opt('ocr'),
            aiPages:failedPageNumbers,
            capturePages:aiReviewPages,
            lang:'ara+eng'
          });
        }catch(readError){
          if(!aiEnabled)throw readError;
          extraNotes.push('تعذّر استخدام الذكاء الاصطناعي في إحدى الصفحات؛ أُعيدت المحاولة باستخدام القراءة وOCR المحليين فقط.');
          fallbackRead=await RD.readPdf(file,{
            say:T.say,how:'auto',ocr:T.opt('ocr'),capturePages:aiReviewPages,lang:'ara+eng'
          });
        }
        fallbackBuilt=RD.build(fallbackRead.pages,{
          gap:0.9,dir:T.opt('dir'),fix:'auto',hdr:'keep'
        });
        fallbackPages=fallbackRead.pages.map(function(page,index){
          var builtPage=fallbackBuilt.out[index]||{};
          var fallbackRows=Array.isArray(builtPage.rows)?builtPage.rows:
            (Array.isArray(page.rows)?page.rows:[]);
          return{
            rows:fallbackRows.map(function(row){return Array.isArray(row)?row.slice():[]}),
            tables:Number(builtPage.tables)||(fallbackRows.length?1:0),
            rtl:!!(fallbackBuilt.rtl||page.rtl),
            scanned:page.scanned===true,
            items:Array.isArray(page.items)?page.items:[],
            height:Number(page.h)||0,
            heading_text:Array.isArray(page.rows)?page.rows.slice(0,Math.max(0,guessHeader(page.rows))).map(function(row){
              return row.join(' ');
            }).join('\n'):''
          };
        });
      }
      if(aiReviewPages.length&&hasFreeGemini&&fallbackRead){
        for(var reviewIndex=0;reviewIndex<aiReviewPages.length;reviewIndex++){
          var reviewPageNo=aiReviewPages[reviewIndex],reviewPageIndex=reviewPageNo-1;
          var pdfjsPage=fallbackRead.pages[reviewPageIndex]||{},directPage=directPages[reviewPageIndex]||{};
          if(pdfjsPage.ai===true){
            extraNotes.push('الصفحة '+reviewPageNo+': سبق أن قرأها Gemini في مسار الصفحات المتعثرة؛ تم تجنب إرسال الطلب نفسه مرتين.');
            continue;
          }
          var evidenceLines=RD.evidenceLines?RD.evidenceLines(pdfjsPage):[];
          var pdfjsRows=(fallbackBuilt&&fallbackBuilt.out[reviewPageIndex]&&fallbackBuilt.out[reviewPageIndex].rows)||[];
          var primaryRows=pageHasUsableTable(directPage)?directPage.rows:pdfjsRows;
          var heading=String(directPage.heading_text||'').trim()||(RD.headingFromItems?RD.headingFromItems(pdfjsPage):'');
          if(heading&&!String(directPage.heading_text||'').trim())directPage.heading_text=heading;
          if(!pdfjsPage.image){
            extraNotes.push('الصفحة '+reviewPageNo+': لم تتوفر صورة الصفحة الأصلية؛ تُركت للمحركات المحلية.');
            continue;
          }
          try{
            T.say('مقارنة الصفحة '+reviewPageNo+' مع Gemini المجاني…',0.45+0.27*(reviewIndex/Math.max(1,aiReviewPages.length)));
            var reconciled=await AI.reconcilePdfPage(pdfjsPage.image,{
              page:reviewPageNo,direction:T.opt('dir'),engine:pageHasUsableTable(directPage)?String(directPage.source||'pdfplumber'): 'PDF.js/Tesseract',
              localRows:primaryRows,lines:evidenceLines,headingText:heading
            });
            var checked=AI.validatePdfPageReview(reconciled,primaryRows,evidenceLines);
            if(!checked.valid){
              extraNotes.push('الصفحة '+reviewPageNo+': لم تُعتمد مراجعة Gemini ('+String(checked.reason||'فشل التحقق').slice(0,180)+')؛ حُفظ الاستخراج المحلي دون تغيير.');
              continue;
            }
            if(pageHasUsableTable(directPage)){
              directPages[reviewPageIndex]=Object.assign({},directPage,{
                rows:checked.rows,tables:Math.max(1,Number(directPage.tables)||1),source:'gemini-reconciled',
                heading_text:heading,rtl:checked.rtl,ai_reconciled:true
              });
            }else{
              fallbackPages[reviewPageIndex]=Object.assign({},fallbackPages[reviewPageIndex]||{},{
                rows:checked.rows,tables:Math.max(1,Number(fallbackPages[reviewPageIndex]&&fallbackPages[reviewPageIndex].tables)||1),
                heading_text:heading,rtl:checked.rtl,ai_reconciled:true,source:'gemini-reconciled'
              });
            }
            if(checked.currency){
              if(directPages[reviewPageIndex])directPages[reviewPageIndex].ai_currency=checked.currency.code;
              else if(fallbackPages[reviewPageIndex])fallbackPages[reviewPageIndex].ai_currency=checked.currency.code;
            }
            aiReviewedPages++;
            if(checked.provisional){
              aiProvisionalPages++;
              extraNotes.push('الصفحة '+reviewPageNo+': استُخدمت نتيجة Gemini كاستخراج أولي لعدم وجود جدول محلي للمقارنة؛ راجع كل صف ومبلغ بصرياً قبل الاعتماد.');
            }else{
              extraNotes.push('الصفحة '+reviewPageNo+': اجتازت مراجعة Gemini مقارنة الأرقام ومراجع أسطر المصدر؛ راجع المعاينة النهائية كإجراء رقابي.');
            }
            (checked.warnings||[]).forEach(function(w){extraNotes.push('الصفحة '+reviewPageNo+' — Gemini: '+String(w).slice(0,180))});
          }catch(reviewError){
            var reviewMessage=String(reviewError&&reviewError.message||reviewError);
            extraNotes.push('الصفحة '+reviewPageNo+': تعذّرت مراجعة Gemini؛ حُفظ الاستخراج المحلي. '+reviewMessage.slice(0,180));
            if(/429|حد الطلبات|quota|rate.?limit|403|401/i.test(reviewMessage)){
              extraNotes.push('أُوقفت بقية مراجعات Gemini لتجنب تكرار الطلبات بعد رفض الخدمة أو بلوغ الحصة المجانية.');
              break;
            }
          }finally{
            try{delete pdfjsPage.image}catch(_imageError){}
          }
        }
      }
      T.say('استخراج محلي مكتمل؛ جارٍ إسناد العملة لكل صفحة وصف…',0.76);
      var pageOnly=assemblePdfPlumberPages(directPages,fallbackPages,{mode:'page'});
      var currencyResult=await window.PDFPython.assignPageCurrencies(
        pageOnly.pages,T.opt('currency'),function(message){T.say(message,0.82);}
      );
      var aggregate=assemblePdfPlumberPages(currencyResult.pages,[],{
        mode:T.opt('mode'),
        clean:T.opt('clean'),
        hdr:T.opt('hdr'),
        mark:T.opt('mark')
      });
      var notes=[];
      (direct.notes||[]).forEach(function(note){notes.push(String(note))});
      (fallbackRead&&fallbackRead.notes||[]).forEach(function(note){notes.push(String(note))});
      (currencyResult.notes||[]).forEach(function(note){notes.push(String(note))});
      extraNotes.forEach(function(note){notes.push(String(note))});

      var rtl=direct.rtl===true||(fallbackBuilt&&fallbackBuilt.rtl===true);
      var prepared={sheets:aggregate.sheets||[],notes:[],review_count:0,rtl:rtl};
      if(prepared.sheets.length){
        T.say('فحص الأرقام والتواريخ بواسطة Python المحلي…',0.9);
        prepared=await window.PDFPython.prepareSheets(
          aggregate.sheets,
          {num:T.opt('num'),number_format:'auto',date_order:'auto'},
          rtl,notes,function(message){T.say(message,0.94);}
        );
      }
      st={
        pythonEngine:true,
        name:baseName(file.name),
        page_count:Number(direct.page_count)||directPages.length,
        tables:Number(aggregate.tables)||0,
        scanned_pages:fallbackRead?(fallbackRead.pages||[]).filter(function(page){return page.scanned}).length:0,
        rtl:prepared.rtl===true||rtl,
        aiUsed:!!((fallbackRead&&(fallbackRead.pages||[]).some(function(page){return page.ai===true}))||aiReviewedPages),
        aiReviewedPages:aiReviewedPages,
        aiProvisionalPages:aiProvisionalPages,
        camelotPages:Number(pageOnly.camelotCount)||camelotPagesUsed,
        pdfplumberPages:Number(pageOnly.pdfplumberCount)||0,
        pages:currencyResult.pages||[],
        review_count:Number(prepared.review_count)||0,
        sheets:prepared.sheets||[],
        notes:notes.concat((prepared.notes||[]).map(String))
      };
      T.say('اكتملت المعالجة محلياً؛ جارٍ إعداد المعاينة…',0.98);
      busy=false;retryRow.hidden=true;build();
    })().catch(fail);
  }
  function sheetsFrom(){
    rtl=!!st.rtl;
    return{
      sheets:st.sheets.map(function(sheet){
        return{name:sheet.name,rows:sheet.rows.map(function(row){return row.slice()})};
      }),
      tables:st.tables||0,
      scan:st.scanned_pages||0,
      ai:st.aiUsed===true,
      python:true
    };
  }
  function audit(){
    view.sheets.forEach(function(sheet){sheet.audit=RC.audit(sheet.rows)});
  }
  function build(){
    if(!st)return;
    view=sheetsFrom();
    T.prog.hidden=true;T.res.hidden=false;T.res.textContent='';
    var rowCount=0;
    view.sheets.forEach(function(sheet){rowCount+=sheet.rows.length});
    if(!rowCount){
      T.res.appendChild(el('p',{text:'لم يُعثر على جدول قابل للتحويل في هذا الملف.'}));
      (st.notes||[]).forEach(function(note){T.res.appendChild(el('p',{'class':'rc-warn',text:note}))});
      return;
    }
    audit();paint();
  }
  function addAction(label,handler,kind){
    var button=document.createElement('button');
    button.type='button';button.className='btn'+(kind?' '+kind:'');
    button.textContent=label;button.addEventListener('click',handler);
    return button;
  }
  function paint(){
    T.res.textContent='';
    var sheet=view.sheets[cur]||view.sheets[0],rowCount=0;
    view.sheets.forEach(function(item){rowCount+=item.rows.length});
    T.res.appendChild(el('p',{'class':'tgt-stat',text:
      (st.page_count||'عدد غير محدد')+' صفحة · '+view.tables+' جدول · '+rowCount+' صف'+
      (view.scan?' · '+view.scan+' صفحة ممسوحة':'')+' · Python محلي'+
      (st.camelotPages?' · Camelot '+st.camelotPages+' صفحة':'')+
      (view.ai?' · استعان بالذكاء الاصطناعي':'')}));
    var detectedCurrencies=Array.from(new Set((st.pages||[]).map(function(page){return String(page.currency||'').trim()}).filter(Boolean)));
    if(detectedCurrencies.length){
      T.res.appendChild(el('p',{'class':'tgt-note',text:'العملات المكتشفة حسب الصفحات: '+detectedCurrencies.join(' · ')+'. تم إسناد العملة إلى صفوف الصفحة أو استمرارها عند امتداد الكشف.'}));
    }
    if(st.review_count){
      T.res.appendChild(el('p',{'class':'rc-warn',text:'هناك '+st.review_count+' قيمة رقمية أو تاريخية ملتبسة محفوظة للمراجعة دون تخمين.'}));
    }
    var flagged=0,notes=[];
    view.sheets.forEach(function(item){
      flagged+=Object.keys(item.audit.flags||{}).length;
      (item.audit.notes||[]).forEach(function(note){notes.push(note)});
    });
    var anyFound=view.sheets.some(function(item){return item.audit.found});
    var auditBox=el('div',{'class':'rc-audit '+(flagged?'bad':'good')});
    if(anyFound){
      auditBox.appendChild(el('b',{text:flagged
        ?'⚠ '+flagged+' صف يحتاج مراجعة (محدد في المعاينة)'
        :'✓ لم تظهر فروقات حسابية واضحة في الأعمدة التي أمكن فحصها'}));
      notes.forEach(function(note){auditBox.appendChild(el('div',{text:note}))});
    }else{
      auditBox.appendChild(el('span',{text:'لم يتمكن النظام من تحديد أعمدة مدين/دائن/رصيد للفحص الحسابي التلقائي؛ راجع الأرقام مع المستند الأصلي.'}));
    }
    T.res.appendChild(auditBox);
    (st.notes||[]).forEach(function(note){T.res.appendChild(el('p',{'class':'rc-warn',text:note}))});
    if(view.sheets.length>1){
      var selector=el('select',{},view.sheets.map(function(item,index){
        return el('option',{value:String(index),text:item.name});
      }));
      selector.value=String(cur);
      selector.addEventListener('change',function(){cur=Number(selector.value)||0;paint()});
      T.res.appendChild(el('label',{'class':'tgt-opts'},['ورقة العمل: ',selector]));
    }
    var maxRows=1500,width=0;
    sheet.rows.forEach(function(row){width=Math.max(width,row.length)});
    var table=document.createElement('table');
    var wrap=el('div',{'class':'tgt-preview edit'});
    if(rtl)wrap.dir='rtl';
    sheet.rows.slice(0,maxRows).forEach(function(row,rowIndex){
      var tr=table.insertRow();
      var flag=sheet.audit.flags&&sheet.audit.flags[rowIndex];
      if(flag!=null){tr.className='flag';tr.title=flag}
      if(sheet.audit.found&&rowIndex===sheet.audit.header)tr.className+=' hd';
      for(var col=0;col<width;col++){
        var cell=tr.insertCell();cell.textContent=row[col]||'';
        cell.contentEditable='true';cell.spellcheck=false;
        cell.dataset.r=String(rowIndex);cell.dataset.c=String(col);
        cell.setAttribute('role','textbox');
        cell.setAttribute('aria-label','صف '+(rowIndex+1)+'، عمود '+(col+1));
      }
    });
    table.addEventListener('input',function(event){
      var target=event.target;
      if(!target.dataset||target.dataset.r==null)return;
      var row=sheet.rows[Number(target.dataset.r)];
      while(row.length<=Number(target.dataset.c))row.push('');
      row[Number(target.dataset.c)]=target.textContent;
    });
    var gridShell=el('section',{'class':'tgt-grid-shell'+(eyeComfort?' eye-comfort':'')});
    var gridTools=el('div',{'class':'tgt-table-tools'});
    var gridHeading=el('div',{'class':'tgt-table-heading'},[
      el('b',{text:'معاينة البيانات وتحريرها'}),
      el('small',{text:sheet.rows.length+' صف · '+width+' عمود — اضغط على أي خلية لتعديل محتواها.'})
    ]);
    var gridControls=el('div',{'class':'tgt-grid-controls'});
    var zoomReadout=el('span',{'class':'tgt-zoom-readout',text:Math.round(gridZoom*100)+'%'});
    var zoomOut=addAction('− تصغير',function(){
      gridZoom=Math.max(.7,Math.round((gridZoom-.1)*100)/100);
      syncGridZoom();
    });
    var zoomIn=addAction('+ تكبير',function(){
      gridZoom=Math.min(1.6,Math.round((gridZoom+.1)*100)/100);
      syncGridZoom();
    });
    var zoomReset=addAction('الحجم الأصلي',function(){
      gridZoom=1;syncGridZoom();
    });
    var eyeButton=addAction(eyeComfort?'الألوان الأصلية':'ألوان مريحة للعين',function(){
      eyeComfort=!eyeComfort;
      gridShell.classList.toggle('eye-comfort',eyeComfort);
      eyeButton.textContent=eyeComfort?'الألوان الأصلية':'ألوان مريحة للعين';
      eyeButton.setAttribute('aria-pressed',String(eyeComfort));
    });
    eyeButton.setAttribute('aria-pressed',String(eyeComfort));
    gridControls.appendChild(zoomOut);
    gridControls.appendChild(zoomReadout);
    gridControls.appendChild(zoomIn);
    gridControls.appendChild(zoomReset);
    gridControls.appendChild(eyeButton);
    function syncGridZoom(){
      gridShell.style.setProperty('--tgt-grid-zoom',String(gridZoom));
      zoomReadout.textContent=Math.round(gridZoom*100)+'%';
      zoomOut.disabled=gridZoom<=.7;
      zoomIn.disabled=gridZoom>=1.6;
    }
    syncGridZoom();
    var expandButton=addAction('ملء الشاشة',function(){toggleGridFullscreen(gridShell,expandButton)});
    expandButton.classList.add('tgt-expand-btn');
    expandButton.setAttribute('aria-pressed','false');
    gridTools.appendChild(gridHeading);
    gridTools.appendChild(gridControls);
    gridTools.appendChild(expandButton);
    gridShell.style.setProperty('--tgt-grid-zoom',String(gridZoom));
    wrap.appendChild(table);
    gridShell.appendChild(gridTools);
    gridShell.appendChild(wrap);
    fullscreenShell=gridShell;
    fullscreenButton=expandButton;
    T.res.appendChild(gridShell);
    if(sheet.rows.length>maxRows)T.res.appendChild(el('p',{'class':'tgt-note',text:
      'تُعرض أول '+maxRows+' صف للتحرير، ويشمل التنزيل جميع الصفوف.'}));
    T.res.appendChild(el('p',{'class':'tgt-note tgt-edit-hint',text:
      'للتعديل: انقر داخل الخلية واكتب القيمة الجديدة. استخدم زر «ملء الشاشة» لتوسيع مساحة العمل، ثم اضغط Escape للعودة.'}));
    var actions=el('div',{'class':'tgt-row'},[
      addAction('تنزيل ملف Excel',toXlsx,'primary'),
      addAction('إعادة التحقق',function(){audit();paint()}),
      addAction('إعادة المحاولة',function(){if(last)run(last)}),
      addAction('اختيار ملف آخر',function(){T.f.value='';T.f.click()})
    ]);
    T.res.appendChild(actions);
  }
  async function toXlsx(){
    var sheets=view.sheets.map(function(sheet){
      return{
        name:sheet.name,
        rows:sheet.rows,
        flags:sheet.audit.flags||{},
        header:sheet.audit.found?sheet.audit.header:guessHeader(sheet.rows)
      };
    });
    var notes=[];
    view.sheets.forEach(function(sheet){
      (sheet.audit.notes||[]).forEach(function(note){notes.push(note)});
    });
    (st.notes||[]).forEach(function(note){notes.push(note)});
    if(notes.length){
      sheets.push({name:'ملاحظات المراجعة',rows:[['ملاحظات المراجعة']].concat(notes.map(function(note){return[String(note)]})),header:0});
    }
    try{
      T.say('جارٍ إنشاء ملف Excel…',0.98);
      var blob=await window.PDFPython.createWorkbook({
        sheets:sheets,
        rtl:rtl,
        num:T.opt('num'),
        file_name:(st.name||'PDF')+'.xlsx',
        title:st.name||'تحويل PDF'
      },function(message){T.say(message,0.99);});
      var objectUrl=URL.createObjectURL(blob);
      var downloadLink=document.createElement('a');
      downloadLink.href=objectUrl;
      downloadLink.download=(st.name||'PDF')+'.xlsx';
      downloadLink.style.display='none';
      document.body.appendChild(downloadLink);
      downloadLink.click();
      downloadLink.remove();
      setTimeout(function(){URL.revokeObjectURL(objectUrl);},1500);
      T.prog.hidden=true;
    }catch(error){
      T.say('تعذّر إنشاء ملف Excel: '+(error&&error.message||'خطأ غير معروف.'),0);
    }
  }
  T.f.addEventListener('change',function(){if(T.f.files[0])pick(T.f.files[0])});
  T.drop.addEventListener('drop',function(event){
    event.preventDefault();
    if(event.dataTransfer&&event.dataTransfer.files[0])pick(event.dataTransfer.files[0]);
  });
  node.querySelectorAll('[data-o]').forEach(function(control){
    control.addEventListener('change',function(){
      if(last&&st){
        T.say('تم تغيير إعدادات التحويل. اختر الملف مرة أخرى لتطبيقها.',0.01);
        T.res.hidden=true;
      }
      if(control.getAttribute('data-o')==='mode'){
        node.querySelectorAll('[data-one]').forEach(function(item){item.hidden=control.value!=='one'});
      }
    });
  });
  node.querySelectorAll('[data-one]').forEach(function(item){item.hidden=T.opt('mode')!=='one'});
}


function ocrTool(node){
  var T=toolShell(node,'<div class="tgt-card"><label class="tgt-drop" tabindex="0">'+ICON_IMG+'<b>اسحب الصور إلى هنا أو اضغط للاختيار</b><small>ستتم معالجة الصور بعد الضغط على زر البدء. يمكنك أيضاً لصق صورة من الحافظة (Ctrl+V).</small><input type="file" accept="image/*" multiple></label><div data-ai></div>'
  +'<div class="tgt-opts">'
  +'<label>نوع النتيجة<select data-o="kind"><option value="text">استخراج النص مع الحفاظ على ترتيب الأسطر</option><option value="table">استخراج جدول/كشف قابل للتعديل في Excel</option></select></label>'
  +'<label>لغة المستند<select data-o="lang"><option value="auto">تلقائي — اكتشاف اللغة</option><option value="ar">عربي</option><option value="en">إنجليزي</option><option value="mix">عربي وإنجليزي مختلط</option></select></label>'
  +'<label>اتجاه القراءة<select data-o="direction"><option value="auto">تلقائي — اكتشاف الاتجاه</option><option value="rtl">من اليمين إلى اليسار</option><option value="ltr">من اليسار إلى اليمين</option></select></label>'
  +'<label>نوع المستند<select data-o="docType"><option value="general">مستند عام</option><option value="statement">كشف حساب أو حركة مالية</option><option value="invoice">فاتورة أو سند</option><option value="form">نموذج أو مستند إداري</option><option value="handwriting">مستند مكتوب بخط اليد</option></select></label>'
  +'<label>تدوير الصورة<select data-o="rot"><option value="0">بدون تدوير</option><option value="90">90° باتجاه الساعة</option><option value="180">180°</option><option value="270">90° عكس الساعة</option></select></label>'
  +'<label>تحسين الصورة قبل القراءة<select data-o="prep"><option value="deskew">تصحيح الميل وتحسين التباين (موصى به)</option><option value="gray">تحسين التباين فقط</option><option value="bin">أبيض وأسود للنصوص المطبوعة</option><option value="none">بدون تحسين</option></select></label>'
  +'<label class="tgt-chk"><input type="checkbox" data-o="west" checked> تحويل شكل الأرقام العربية إلى غربية مع الحفاظ على القيمة</label>'
  +'<label>ملاحظات إضافية<input type="text" data-o="hint" placeholder="مثال: استخرج رقم الفاتورة والتاريخ والإجمالي بدقة"></label>'
  +'</div>'
  +'<div class="tgt-row" data-ocr-act hidden><button type="button" class="btn primary" data-ocr-send>ابدأ استخراج البيانات</button><button type="button" class="btn" data-ocr-clear>إلغاء الصور المختارة</button><small class="tgt-note" data-ocr-files></small></div>'
  +'<div class="tgt-prog" hidden><div class="tgt-bar"><i></i></div><small role="status"></small><div class="tgt-row" data-ocr-retry hidden><button type="button" class="btn primary" data-ocr-again>إعادة المحاولة</button></div></div>'
  +'<div class="tgt-res ocr-result" hidden>'
  +'<section class="ocr-editor-shell"><div class="tgt-table-tools"><div class="tgt-table-heading"><b>النص المستخرج — قابل للتحرير</b><small>راجع النص وعدّل الكلمات والأرقام قبل النسخ أو التنزيل.</small></div><div class="tgt-grid-controls"><button type="button" class="btn" data-a="smaller">A− تصغير</button><span class="tgt-zoom-readout" data-ocr-text-zoom>100%</span><button type="button" class="btn" data-a="larger">A+ تكبير</button><button type="button" class="btn" data-a="eye">ألوان مريحة للعين</button><button type="button" class="btn" data-a="fullscreen">ملء الشاشة</button></div></div><textarea class="tgt-out ocr-text-output" dir="auto" aria-label="النص المستخرج"></textarea></section>'
  +'<section class="tgt-grid-shell ocr-table-shell" data-ocr-table-shell hidden><div class="tgt-table-tools"><div class="tgt-table-heading"><b>معاينة الجدول — الخلايا قابلة للتعديل</b><small>عدّل الخلايا مباشرة؛ ستنعكس التعديلات في ملف Excel.</small></div><div class="tgt-grid-controls"><button type="button" class="btn" data-a="table-smaller">− تصغير</button><span class="tgt-zoom-readout" data-ocr-table-zoom>100%</span><button type="button" class="btn" data-a="table-larger">+ تكبير</button><button type="button" class="btn" data-a="table-reset">الحجم الأصلي</button><button type="button" class="btn" data-a="table-eye">ألوان مريحة للعين</button><button type="button" class="btn" data-a="table-fullscreen">ملء الشاشة</button></div></div><div class="tgt-preview edit"><table data-ocr-table></table></div></section>'
  +'<div class="tgt-row"><button type="button" class="btn primary" data-a="copy">نسخ النص</button><button type="button" class="btn" data-a="txt">تنزيل TXT</button><button type="button" class="btn" data-a="xlsx" hidden>تنزيل Excel</button><button type="button" class="btn" data-a="rerun">إعادة المحاولة</button><button type="button" class="btn" data-a="clear">مسح النتائج</button></div><small class="tgt-conf"></small><div class="rc-lines"></div></div></div>'
  +'<p class="tgt-note"><a href="privacy.html" target="_blank" rel="noopener">سياسة الخصوصية ومعالجة الملفات</a> · راجع النتائج قبل اعتمادها.</p>');
  T.f.closest('.tgt-card').querySelector('[data-ai]').appendChild(AI.panel(null,'ocr'));
  var ta=T.res.querySelector('textarea'),conf=T.res.querySelector('.tgt-conf'),lines=T.res.querySelector('.rc-lines'),xb=T.res.querySelector('[data-a=xlsx]'),busy=false,tabRows=[],tabRtl=false,tabName='جدول',pending=[],lastBatch=[],truncated=false;
  var editorShell=T.res.querySelector('.ocr-editor-shell'),tableShell=T.res.querySelector('[data-ocr-table-shell]'),tableEl=T.res.querySelector('[data-ocr-table]'),textZoomRead=T.res.querySelector('[data-ocr-text-zoom]'),tableZoomRead=T.res.querySelector('[data-ocr-table-zoom]'),editorZoom=1,tableZoom=1,editorEye=false,tableEye=false;
  var oAct=node.querySelector('[data-ocr-act]'),oSend=node.querySelector('[data-ocr-send]'),oClr=node.querySelector('[data-ocr-clear]'),oLbl=node.querySelector('[data-ocr-files]'),oRetry=node.querySelector('[data-ocr-retry]'),oAgain=node.querySelector('[data-ocr-again]'),oDropB=T.drop.querySelector('b');
  function syncOcr(){
    oAct.hidden=!pending.length;
    if(pending.length)oLbl.textContent=pending.length+' صورة جاهزة: '+pending.map(function(f){return f.name||'صورة'}).slice(0,3).join('، ')+(pending.length>3?'…':'');
  }
  var W=function(s){return T.opt('west')?String(s).replace(/[٠-٩]/g,function(d){return d.charCodeAt(0)-1632}).replace(/[۰-۹]/g,function(d){return d.charCodeAt(0)-1776}):String(s)};
  function syncTextZoom(){ta.style.setProperty('--ocr-text-zoom',String(editorZoom));textZoomRead.textContent=Math.round(editorZoom*100)+'%'}
  function syncTableZoom(){tableShell.style.setProperty('--tgt-grid-zoom',String(tableZoom));tableZoomRead.textContent=Math.round(tableZoom*100)+'%'}
  function toggleOcrFullscreen(shell,button){
    if(document.fullscreenElement===shell){if(document.exitFullscreen)document.exitFullscreen().catch(function(){});return}
    if(shell.classList.contains('ocr-expanded')){shell.classList.remove('ocr-expanded');button.textContent='ملء الشاشة';return}
    if(shell.requestFullscreen){
      shell.requestFullscreen().then(function(){button.textContent='إنهاء ملء الشاشة'}).catch(function(){shell.classList.add('ocr-expanded');button.textContent='إنهاء ملء الشاشة'});
    }else{shell.classList.add('ocr-expanded');button.textContent='إنهاء ملء الشاشة'}
  }
  function paintOcrTable(){
    tableEl.textContent='';
    if(!tabRows.length){tableShell.hidden=true;xb.hidden=true;editorShell.hidden=false;return}
    var width=tabRows.reduce(function(m,row){return Math.max(m,row.length)},0);
    tabRows.forEach(function(row,ri){
      var tr=tableEl.insertRow();
      for(var ci=0;ci<width;ci++){
        var td=tr.insertCell();td.textContent=row[ci]==null?'':String(row[ci]);td.contentEditable='true';td.spellcheck=false;td.dataset.r=String(ri);td.dataset.c=String(ci);
        td.setAttribute('role','textbox');td.setAttribute('aria-label','صف '+(ri+1)+'، عمود '+(ci+1));
      }
    });
    editorShell.hidden=true;tableShell.hidden=false;xb.hidden=false;syncTableZoom();
  }
  tableEl.addEventListener('input',function(event){
    var target=event.target;if(!target.dataset||target.dataset.r==null)return;
    var row=tabRows[Number(target.dataset.r)];while(row.length<=Number(target.dataset.c))row.push('');
    row[Number(target.dataset.c)]=target.textContent;
    ta.value=tabRows.map(function(r){return r.map(W).join('\t')}).join('\n');
  });
  D.addEventListener('fullscreenchange',function(){
    if(!document.fullscreenElement){
      editorShell.classList.remove('ocr-expanded');tableShell.classList.remove('ocr-expanded');
      var eb=T.res.querySelector('[data-a=fullscreen]'),tb=T.res.querySelector('[data-a=table-fullscreen]');
      if(eb)eb.textContent='ملء الشاشة';if(tb)tb.textContent='ملء الشاشة';
    }
  });
  D.addEventListener('keydown',function(event){
    if(event.key==='Escape'){editorShell.classList.remove('ocr-expanded');tableShell.classList.remove('ocr-expanded')}
  });
  function queue(files){
    files=[].filter.call(files||[],function(f){return /^image\//.test(f.type)});
    if(!files.length||busy)return;
    var batch=OC.validateBatch(files,{maxFiles:20-pending.length,maxBytes:20*1024*1024});
    var accepted=batch.accepted,rejected=batch.rejected;
    if(!accepted.length){toast('لم تتم إضافة الصور. '+rejected.slice(0,2).join('، '));return}
    if(!pending.length){
      ta.value='';tabRows=[];lastBatch=[];truncated=false;lines.textContent='';T.res.hidden=true;
      paintOcrTable();
    }
    pending=pending.concat(accepted);oRetry.hidden=true;T.prog.hidden=true;
    oDropB.textContent='تم تجهيز '+pending.length+' صورة';
    syncOcr();
    toast('تم تجهيز '+pending.length+' صورة.'+(rejected.length?' تم تجاوز '+rejected.length+' ملف بسبب الحجم أو العدد.':'')+' راجع الخيارات ثم ابدأ الاستخراج.');
  }
  function read(files){
    files=[].filter.call(files||[],function(f){return /^image\//.test(f.type)});
    if(!files.length||busy)return;
    if(!AI.ready())return toast('خدمة المعالجة غير مهيّأة. راجع إعدادات الخدمة أولاً.');
    pending=files.slice();busy=true;oRetry.hidden=true;oSend.disabled=true;truncated=false;
    var workingText=ta.value,workingRows=tabRows.map(function(row){return row.slice()}),workingRtl=tabRtl,workingName=tabName,workingTruncated=false;
    (async function(){
      var kind=T.opt('kind'),settings={
        language:T.opt('lang'),
        direction:T.opt('direction'),
        documentType:T.opt('docType'),
        westernDigits:T.opt('west'),
        hint:T.opt('hint')
      };
      for(var i=0;i<files.length;i++){
        T.say('قراءة الصورة '+(i+1)+' من '+files.length+'…',i/files.length);
        var bmp;
        try{bmp=await createImageBitmap(files[i])}catch(e){throw new Error('تعذّر فتح الصورة «'+files[i].name+'». استخدم JPG أو PNG أو WEBP.')}
        var cv;
        try{
          cv=OC.load(bmp,{rot:T.opt('rot'),up:true,max:3000});
          if(bmp.close)bmp.close();
          var prep=T.opt('prep');
          if(prep==='deskew'){
            var corrected=OC.deskew(cv);cv=OC.enhance(corrected.cv,'gray');
          }else if(prep==='gray'||prep==='bin')cv=OC.enhance(cv,prep);
        }catch(imageError){
          if(bmp&&bmp.close)try{bmp.close()}catch(_closeError){}
          throw new Error('تعذّر تجهيز الصورة «'+(files[i].name||'صورة')+'»: '+(imageError&&imageError.message||'صيغة أو أبعاد غير مدعومة'));
        }
        var img=OC.jpeg(cv,2600,0.94),title=(files.length>1?'— '+(files[i].name||'صورة ملصوقة')+' —\n':''),tx='';
        if(kind==='table'){
          var tr=await AI.table(img,settings.hint,'ocr',settings);
          if(!tr||!Array.isArray(tr.rows))throw new Error('لم تُرجع خدمة القراءة جدولاً صالحاً للصورة «'+(files[i].name||'صورة')+'».');
          if(workingRows.length&&tr.rows.length)workingRows.push([]);
          workingRows=workingRows.concat(tr.rows.map(function(row){return Array.isArray(row)?row.slice():[String(row==null?'':row)]}));
          workingRtl=tr.rtl===true;workingName=baseName(files[i].name||'جدول');workingTruncated=workingTruncated||!!tr.truncated;
          tx=tr.rows.map(function(row){return row.map(W).join('\t')}).join('\n');
          if(tr.truncated)tx+='\n(تنبيه: قد يكون ناتج الجدول مقطوعاً؛ راجع آخر الصفحات.)';
        }else{
          var tt=await AI.text(img,settings.hint,'ocr',settings);
          if(!tt||typeof tt.text!=='string')throw new Error('لم تُرجع خدمة القراءة نصاً صالحاً للصورة «'+(files[i].name||'صورة')+'».');
          tx=W(tt.text);workingTruncated=workingTruncated||!!tt.truncated;
          if(tt.truncated)tx+='\n(تنبيه: قد يكون النص مقطوعاً؛ راجع آخر المستند.)';
        }
        workingText+=(workingText?'\n\n':'')+title+(tx||'(لم يُعثر على نص واضح)');
      }
      ta.value=workingText;tabRows=workingRows;tabRtl=workingRtl;tabName=workingName;truncated=workingTruncated;
      lastBatch=files.slice();pending=[];busy=false;oSend.disabled=false;oRetry.hidden=true;T.prog.hidden=true;T.res.hidden=false;paintOcrTable();syncOcr();
      conf.textContent='اكتمل استخراج '+files.length+' صورة. '+(T.opt('prep')==='none'?'لم يُطبق تحسين للصورة. ':'تم تطبيق إعداد تحسين الصورة المختار. ')+(truncated?'تنبيه: قد يكون الناتج مقطوعاً؛ لا تعتمد النتيجة قبل مراجعة المصدر.':'راجع الأسماء والأرقام والتواريخ والأصفار البادئة مقابل الصور الأصلية.');
    })().catch(function(e){
      busy=false;oSend.disabled=false;T.prog.hidden=false;T.bar.style.width='0';T.msg.textContent='تعذّر استخراج البيانات: '+(e&&e.message?e.message:'خطأ غير معروف');oRetry.hidden=!pending.length;syncOcr();
    });
  }
  syncTextZoom();syncTableZoom();syncOcr();
  oSend.addEventListener('click',function(){if(!pending.length)return toast('اختر صورة أولاً.');read(pending)});
  oAgain.addEventListener('click',function(){if(!pending.length)return toast('اختر صورة أولاً.');read(pending)});
  oClr.addEventListener('click',function(){pending=[];lastBatch=[];oDropB.textContent='اسحب الصور إلى هنا أو اضغط للاختيار';syncOcr()});
  node.querySelectorAll('[data-o]').forEach(function(s){s.addEventListener('change',syncOcr)});
  T.f.addEventListener('change',function(){queue(T.f.files);T.f.value=''});
  T.drop.addEventListener('drop',function(e){e.preventDefault();queue(e.dataTransfer.files)});
  if(node._paste)D.removeEventListener('paste',node._paste);
  node._paste=function(e){
    if(!node.isConnected)return;var fs=[];
    [].forEach.call((e.clipboardData&&e.clipboardData.items)||[],function(it){if(/^image\//.test(it.type)){var f=it.getAsFile();if(f)fs.push(f)}});
    if(fs.length){e.preventDefault();queue(fs)}
  };
  D.addEventListener('paste',node._paste);
  T.res.addEventListener('click',function(e){
    var a=e.target.getAttribute&&e.target.getAttribute('data-a');if(!a)return;
    if(a==='copy'){
      var output=tabRows.length?tabRows.map(function(r){return r.map(W).join('\t')}).join('\n'):ta.value;
      (navigator.clipboard?navigator.clipboard.writeText(output):Promise.reject()).then(function(){toast('تم نسخ النص')},function(){ta.value=output;ta.select();D.execCommand('copy');toast('تم نسخ النص')});
    }else if(a==='txt'){
      var outputText=tabRows.length?tabRows.map(function(r){return r.map(W).join('\t')}).join('\n'):ta.value;
      G.dl(new Blob(['﻿'+outputText],{type:'text/plain;charset=utf-8'}),'extracted-text.txt');
    }else if(a==='xlsx'){
      var rows=tabRows.map(function(r){return r.map(W)});
      XL.save([{name:'الجدول',rows:rows,header:guessHeader(rows),flags:(RC.audit(rows).flags)}],{rtl:tabRtl,fileName:tabName+'.xlsx'}).catch(function(x){toast('تعذّر إنشاء الملف: '+(x&&x.message||''))});
    }else if(a==='smaller'){editorZoom=Math.max(.75,Math.round((editorZoom-.1)*100)/100);syncTextZoom()}
    else if(a==='larger'){editorZoom=Math.min(1.6,Math.round((editorZoom+.1)*100)/100);syncTextZoom()}
    else if(a==='eye'){editorEye=!editorEye;editorShell.classList.toggle('eye-comfort',editorEye);e.target.textContent=editorEye?'الألوان الأصلية':'ألوان مريحة للعين';e.target.setAttribute('aria-pressed',String(editorEye))}
    else if(a==='fullscreen')toggleOcrFullscreen(editorShell,e.target);
    else if(a==='table-smaller'){tableZoom=Math.max(.7,Math.round((tableZoom-.1)*100)/100);syncTableZoom()}
    else if(a==='table-larger'){tableZoom=Math.min(1.6,Math.round((tableZoom+.1)*100)/100);syncTableZoom()}
    else if(a==='table-reset'){tableZoom=1;syncTableZoom()}
    else if(a==='table-eye'){tableEye=!tableEye;tableShell.classList.toggle('eye-comfort',tableEye);e.target.textContent=tableEye?'الألوان الأصلية':'ألوان مريحة للعين';e.target.setAttribute('aria-pressed',String(tableEye))}
    else if(a==='table-fullscreen')toggleOcrFullscreen(tableShell,e.target);
    else if(a==='rerun'){
      if(!lastBatch.length)return toast('لا توجد صور سابقة لإعادة معالجتها.');
      ta.value='';tabRows=[];lines.textContent='';paintOcrTable();T.res.hidden=true;read(lastBatch);
    }else if(a==='clear'){
      ta.value='';tabRows=[];pending=[];lastBatch=[];lines.textContent='';paintOcrTable();T.res.hidden=true;oDropB.textContent='اسحب الصور إلى هنا أو اضغط للاختيار';syncOcr();
    }
  });
}

/* ---------- تشغيل الأداة المطلوبة في الصفحة ---------- */
function start(){
  G.init();
  G.$$('.tgt[data-tool]').forEach(function(slot){var k=slot.getAttribute('data-tool');
    G.gate(slot,function(n){G.allowedIds().then(function(ids){n.textContent='';if(ids.indexOf(k)<0)n.appendChild(G.deniedCard());else k==='ocr'?ocrTool(n):k==='rec'?window.TG_RECON(n):pdfTool(n)})})})}
if(D.readyState==='loading')D.addEventListener('DOMContentLoaded',start);else start();
})();
