/* ============================================================
   reader.js — قراءة ملفات PDF (نصية، ممسوحة بالـ OCR المحلي، أو بالذكاء الاصطناعي) وبناء الصفوف
   يستخدمه تحويل PDF→Excel وأداة المطابقة.
   ============================================================ */
(function(g){'use strict';
var G=g.TG,PX=g.PX,OC=g.OC,AI=g.AI,RD={};

RD.openPdf=async function(file,say){
  if(file.size>60*1048576)throw new Error('حجم الملف كبير (الحد 60 ميغابايت).');
  say('جارٍ تجهيز قارئ PDF…',0.02);await G.lib('pdf');
  if(!pdfjsLib.GlobalWorkerOptions.workerSrc){var tx=await(await fetch(G.LIBS.pdfw)).text();pdfjsLib.GlobalWorkerOptions.workerSrc=URL.createObjectURL(new Blob([tx],{type:'text/javascript'}))}
  var task=pdfjsLib.getDocument({data:await file.arrayBuffer()});task.onPassword=function(cb){cb(prompt('الملف محمي بكلمة مرور. أدخلها:')||'')};
  return task.promise};

async function renderPage(pg,target){
  var v0=pg.getViewport({scale:1}),s=Math.min(4,Math.max(1,target/Math.max(v0.width,v0.height))),vp=pg.getViewport({scale:s}),cv=document.createElement('canvas');
  cv.width=Math.round(vp.width);cv.height=Math.round(vp.height);var cx=cv.getContext('2d',{willReadFrequently:true});cx.fillStyle='#fff';cx.fillRect(0,0,cv.width,cv.height);
  await pg.render({canvasContext:cx,viewport:vp}).promise;return cv}

/* o: {say, how:'auto'|'ai-scan'|'ai-all', ocr:boolean, lang, maxPages, hint}
   يعيد {pages:[{items,h,scanned} أو {rows,rtl,ai:true,h}], notes:[], lowconf:[]} */
RD.readPdf=async function(file,o){
  var say=o.say||function(){},doc=await RD.openPdf(file,say),n=doc.numPages,pages=[],notes=[],low=[],worker=null,i,how=o.how||'auto';
  if(n>(o.maxPages||300))throw new Error('عدد الصفحات كبير (الحد '+(o.maxPages||300)+' صفحة).');
  if(how!=='auto'&&!AI.ready())throw new Error('اخترتَ القراءة بالذكاء الاصطناعي لكن لم تُدخل مفتاح API. افتح «إعدادات الذكاء الاصطناعي».');
  try{
    for(i=1;i<=n;i++){
      say('قراءة الصفحة '+i+' من '+n+'…',0.05+0.9*(i-1)/n);
      var pg=await doc.getPage(i),vp=pg.getViewport({scale:1}),tc=await pg.getTextContent();
      var items=tc.items.filter(function(t){return t.str&&t.str.trim()}).map(function(t){var m=t.transform;return{s:t.str,x:m[4],y:vp.height-m[5],w:t.width,h:Math.abs(m[3])||t.height||10}});
      var scanned=items.length<3;
      if(how==='ai-all'||(how==='ai-scan'&&scanned)){
        say('الصفحة '+i+' من '+n+': قراءة بالذكاء الاصطناعي ('+AI.label()+')…',0.05+0.9*(i-1)/n);
        var cv=await renderPage(pg,2200),r=await AI.table(OC.jpeg(cv,2200,0.9),o.hint);
        if(r.truncated)notes.push('الصفحة '+i+': قد يكون ردّ النموذج مقطوعاً (صفحة طويلة جداً). راجع آخر الصفحة.');
        pages.push({rows:r.rows,rtl:r.rtl,ai:true,h:vp.height,scanned:scanned});continue}
      if(scanned&&o.ocr){
        say('الصفحة '+i+' ممسوحة ضوئياً، جارٍ التعرف على النص (قد يستغرق وقتاً)…',0.05+0.9*(i-1)/n);
        worker=worker||await G.ocrWorker(o.lang||'ara+eng',function(m){if(m.status==='recognizing text')say('التعرف على نص الصفحة '+i+'… '+Math.round(m.progress*100)+'%')});
        var c0=await renderPage(pg,3200),dk=OC.deskew(c0),c1=OC.enhance(dk.cv,'gray'),rr=await worker.recognize(c1),ws=(rr.data.words||[]).filter(function(w){return w.text&&w.text.trim()&&w.confidence>=15}),lc=0;
        items=ws.map(function(w){if(w.confidence<60){lc++;if(/\d/.test(w.text)&&low.length<60)low.push({page:i,text:w.text,conf:Math.round(w.confidence)})}
          return{s:w.text,x:w.bbox.x0,y:w.bbox.y1,w:w.bbox.x1-w.bbox.x0,h:w.bbox.y1-w.bbox.y0}});
        if(lc)notes.push('الصفحة '+i+' (ممسوحة): '+lc+' كلمة قُرئت بثقة منخفضة، راجع الأرقام خصوصاً.');
        pages.push({items:items,scanned:true,h:c1.height});continue}
      pages.push({items:items,scanned:false,h:vp.height})}
  }finally{if(worker)try{await worker.terminate()}catch(e){}}
  return{pages:pages,notes:notes,lowconf:low,name:file.name.replace(/\.pdf$/i,'')}};

/* بناء الصفوف من الصفحات. o: {gap, dir:'auto'|'rtl'|'ltr', hdr:'once'|'keep', fix:'auto'|'rev'|'none'} */
RD.build=function(pages,o){
  var loc=[],i;pages.forEach(function(p){if(!p.rows)loc.push(p)});
  var fx=PX.prep(loc.map(function(p){return p.items}),o.fix||'auto',loc.map(function(p){return p.scanned})),lt=0,ar=0;
  fx.forEach(function(its){its.forEach(function(t){var m=t.s.match(/[A-Za-z؀-ۿ]/g);if(m){lt+=m.length;var a=t.s.match(/[؀-ۿ]/g);if(a)ar+=a.length}})});
  var aiR=0,aiN=0;pages.forEach(function(p){if(p.rows){aiN++;if(p.rtl)aiR++}});
  var d=o.dir||'auto',rtl=d==='auto'?(loc.length&&!aiN?ar>lt*0.4:(aiN&&!loc.length?aiR>aiN/2:(ar>lt*0.4||aiR>aiN/2))):d==='rtl';
  var built=loc.length?PX.buildAll(fx.map(function(its){return PX.lines(its)}),{gap:o.gap||0.9,rtl:rtl,hdr:o.hdr||'once'}):[],bi=0,out=[];
  pages.forEach(function(p){
    if(p.rows){var rows=p.rows.map(function(r){return r.slice()});
      /* نموذج الذكاء الاصطناعي يعيد الأعمدة بترتيب اليمين لليسار للجداول العربية؛ إن اختار المستخدم عكس ذلك نعكس */
      if(p.rtl!==rtl)rows.forEach(function(r){r.reverse()});
      out.push({rows:rows,ys:rows.map(function(){return null}),tables:rows.length?1:0,ai:true})}
    else out.push(built[bi++])});
  return{out:out,rtl:rtl,hasAI:aiN>0}};

/* دمج صفحات ملف واحد في صفوف واحدة */
RD.merge=function(pages,built,o){
  var rows=PX.merge(built.out,pages.map(function(p){return p.h}),{clean:o.clean!==false,mark:o.mark||'none',smart:!built.hasAI});
  return rows};
g.RD=RD;
})(window);
