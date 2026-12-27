/* ============================================================
   reader.js — قراءة ملفات PDF (نصية، ممسوحة بالـ OCR المحلي، أو بالذكاء الاصطناعي) وبناء الصفوف
   يستخدمه تحويل PDF→Excel وأداة المطابقة.
   ============================================================ */
(function(g){'use strict';
var G=g.TG||{},PX=g.PX||(typeof require==='function'?require('./engine-pdf.js'):null),OC=g.OC,AI=g.AI,RD={};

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

/* ترتيب أسطر PDF.js مع الاحتفاظ بمراجع العناصر وإحداثياتها؛ تُستخدم لمراجعة كل خلية مقابل موضعها في الصفحة الأصلية. */
RD.evidenceLines=function(page){
  var items=(page&&Array.isArray(page.items)?page.items:[]).filter(function(item){return item&&String(item.s||'').trim()});
  items=items.map(function(item){return{s:String(item.s||''),x:Number(item.x)||0,y:Number(item.y)||0,w:Number(item.w)||0,h:Number(item.h)||9}})
    .sort(function(a,b){return a.y-b.y||a.x-b.x});
  var groups=[];
  items.forEach(function(item){
    var last=groups[groups.length-1],threshold=last?Math.max(2,Math.min(item.h,last.h)*0.5):0;
    if(last&&Math.abs(item.y-last.y)<=threshold){last.items.push(item);last.y=(last.y*(last.items.length-1)+item.y)/last.items.length;last.h=Math.max(last.h,item.h)}
    else groups.push({y:item.y,h:item.h,items:[item]});
  });
  return groups.map(function(line,index){
    var arabic=line.items.some(function(item){return/[\u0600-\u06ff\u0750-\u077f]/.test(item.s)});
    var parts=line.items.slice().sort(function(a,b){return arabic?b.x-a.x:a.x-b.x});
    return{id:index+1,y:Math.round(line.y),text:parts.map(function(item){return item.s.trim()}).filter(Boolean).join(' '),
      items:parts.map(function(item){return{s:item.s,x:Math.round(item.x),y:Math.round(item.y),w:Math.round(item.w),h:Math.round(item.h)}})};
  }).filter(function(line){return line.text});
};
RD.headingFromItems=function(page){
  var lines=RD.evidenceLines(page),terms=/date|description|details|particulars|debit|credit|balance|amount|transaction|reference|التاريخ|البيان|التفاصيل|مدين|دائن|الرصيد|المبلغ|الحركة|رقم\s+المستند/i;
  var header=-1;
  for(var i=0;i<lines.length;i++){var text=lines[i].text,hits=(text.match(new RegExp(terms.source,'ig'))||[]).length;if(hits>=2){header=i;break}}
  if(header>0)return lines.slice(0,header).map(function(line){return line.text}).join('\n').slice(0,3000);
  var height=Number(page&&page.h)||0;
  return lines.filter(function(line){return !height||line.y<=height*0.38}).slice(0,10).map(function(line){return line.text}).join('\n').slice(0,2400);
};

/* o: {say, how:'auto'|'ai-scan'|'ai-all', aiPages:number[], ocr:boolean, lang, maxPages, hint}
   يعيد {pages:[{items,h,scanned} أو {rows,rtl,ai:true,h}], notes:[], lowconf:[]} */
RD.readPdf=async function(file,o){
  var say=o.say||function(){},doc=await RD.openPdf(file,say),n=doc.numPages,pages=[],notes=[],low=[],worker=null,i,how=o.how||'auto';
  if(n>(o.maxPages||300))throw new Error('عدد الصفحات كبير (الحد '+(o.maxPages||300)+' صفحة).');
  if(how!=='auto'&&!AI.ready())throw new Error('خدمة الذكاء الاصطناعي غير مفعّلة. اربط خادم الموقع أو أدخل مفتاحك من إعدادات الذكاء الاصطناعي.');
  function bufToB64(ab){var u=new Uint8Array(ab),s='',ch=0x8000;for(var k=0;k<u.length;k+=ch)s+=String.fromCharCode.apply(null,u.subarray(k,k+ch));return btoa(s)}
  if(how==='ai-all'&&AI.cfg().p==='gemini'&&file.size<=7*1048576&&n<=25){
    try{
      say('جارٍ إرسال ملف PDF بالكامل إلى '+AI.label()+'…',0.25);
      var b64=bufToB64(await file.arrayBuffer()),whole=await AI.pdf(b64,o.hint,'pdf',o.aiSettings||{});
      if(!whole.truncated&&whole.rows.length>=Math.max(1,n-1)){
        say('اكتملت القراءة بالذكاء الاصطناعي ✓',0.95);
        return{pages:[{rows:whole.rows,rtl:whole.rtl,ai:true,h:1000,scanned:false}],notes:notes,lowconf:low,name:file.name.replace(/\.pdf$/i,'')}
      }
    }catch(e){
      if(/401|403|429|مفتاح API|حد الطلبات|503|مزدحم/.test(e&&e.message||''))throw e;
      notes.push('تعذّرت قراءة الملف دفعة واحدة، تم التحويل لوضع الصفحة تلو الأخرى.');
    }
  }
  var aiHint='';
  try{
    for(i=1;i<=n;i++){
      say('قراءة الصفحة '+i+' من '+n+'…',0.05+0.9*(i-1)/n);
      var pg=await doc.getPage(i),vp=pg.getViewport({scale:1}),tc=await pg.getTextContent();
      var items=tc.items.filter(function(t){return t.str&&t.str.trim()}).map(function(t){var m=t.transform;return{s:t.str,x:m[4],y:vp.height-m[5],w:t.width,h:Math.abs(m[3])||t.height||10}});
      var scanned=items.length<3;
      var captureImage=Array.isArray(o.capturePages)&&o.capturePages.indexOf(i)>=0?OC.jpeg(await renderPage(pg,2200),2200,0.86):null;
      var forceAI=Array.isArray(o.aiPages)&&o.aiPages.indexOf(i)>=0;
      if(how==='ai-all'||(how==='ai-scan'&&(scanned||forceAI))){
        say('الصفحة '+i+' من '+n+': قراءة بالذكاء الاصطناعي ('+AI.label()+')…',0.05+0.9*(i-1)/n);
        var h2=[o.hint||'',aiHint].filter(Boolean).join('\n');
        var cv=await renderPage(pg,2200),r=await AI.table(OC.jpeg(cv,2200,0.9),h2,'pdf',o.aiSettings||{});
        if(!aiHint&&r.rows&&r.rows.length){
          var hr=r.rows.filter(function(rw){return rw.filter(Boolean).length>=3})[0];
          if(hr)aiHint='Consistency: keep the EXACT same rtl='+String(!!r.rtl)+' and column order: '+JSON.stringify(hr);
        }
        if(r.truncated)notes.push('الصفحة '+i+': قد يكون ردّ النموذج مقطوعاً (صفحة طويلة جداً). راجع آخر الصفحة.');
        pages.push({rows:r.rows,rtl:r.rtl,ai:true,h:vp.height,scanned:scanned,image:captureImage,items:items});continue}
      if(scanned&&o.ocr){
        say('الصفحة '+i+' ممسوحة ضوئياً، جارٍ التعرف على النص (قد يستغرق وقتاً)…',0.05+0.9*(i-1)/n);
        worker=worker||await G.ocrWorker(o.lang||'ara+eng',function(m){if(m.status==='recognizing text')say('التعرف على نص الصفحة '+i+'… '+Math.round(m.progress*100)+'%')});
        var c0=await renderPage(pg,3200),dk=OC.deskew(c0),c1=OC.enhance(dk.cv,'gray'),rr=await worker.recognize(c1),ws=(rr.data.words||[]).filter(function(w){return w.text&&w.text.trim()&&w.confidence>=15}),lc=0;
        items=ws.map(function(w){if(w.confidence<60){lc++;if(/\d/.test(w.text)&&low.length<60)low.push({page:i,text:w.text,conf:Math.round(w.confidence)})}
          return{s:w.text,x:w.bbox.x0,y:w.bbox.y1,w:w.bbox.x1-w.bbox.x0,h:w.bbox.y1-w.bbox.y0}});
        if(lc)notes.push('الصفحة '+i+' (ممسوحة): '+lc+' كلمة قُرئت بثقة منخفضة، راجع الأرقام خصوصاً.');
        pages.push({items:items,scanned:true,h:c1.height,image:captureImage});continue}
      pages.push({items:items,scanned:false,h:vp.height,image:captureImage})}
  }finally{if(worker)try{await worker.terminate()}catch(e){}}
  return{pages:pages,notes:notes,lowconf:low,name:file.name.replace(/\.pdf$/i,'')}};

/* بناء الصفوف من الصفحات. o: {gap, dir:'auto'|'rtl'|'ltr', hdr:'once'|'keep', fix:'auto'|'rev'|'none'} */
RD.build=function(pages,o){
  var loc=[],i;pages.forEach(function(p){if(!p.rows)loc.push(p)});
  var fx=PX.prep(loc.map(function(p){return p.items}),o.fix||'auto',loc.map(function(p){return p.scanned})),lt=0,ar=0;
  fx.forEach(function(its){its.forEach(function(t){var m=t.s.match(/[A-Za-z؀-ۿ]/g);if(m){lt+=m.length;var a=t.s.match(/[؀-ۿ]/g);if(a)ar+=a.length}})});
  var aiR=0,aiN=0;pages.forEach(function(p){if(p.rows){aiN++;if(p.rtl)aiR++;p.rows.forEach(function(r){r.forEach(function(c){var s=String(c||''),m=s.match(/[A-Za-z\u0600-\u06FF]/g);if(m){lt+=m.length;var a=s.match(/[\u0600-\u06FF]/g);if(a)ar+=a.length}})})}});
  var d=o.dir||'auto',rtl=d==='auto'?(lt?ar>lt*0.4:aiR>aiN/2):d==='rtl';
  var built=loc.length?PX.buildAll(fx.map(function(its){return PX.lines(its)}),{gap:o.gap||0.9,rtl:rtl,hdr:o.hdr||'once'}):[],bi=0,out=[];
  /* مرجع اتجاه الأعمدة لصفحات الذكاء الاصطناعي: نطابق ترويسة ونوع أعمدة كل صفحة مع الصفحة الأولى كي لا تنعكس الأعمدة بين الصفحات */
  var refHdr=null,refProf=null;
  function colProf(rows){
    var W=0;rows.forEach(function(r){W=Math.max(W,r.length)});if(!W)return null;
    var pr=[];
    for(var c=0;c<W;c++){var num=0,txt=0;rows.forEach(function(r){var v=String(r[c]||'').trim();if(!v)return;if(PX.num(v)!==null)num++;else txt++});pr.push(num>txt?1:(txt>num?-1:0))}
    return pr}
  function firstWide(rows){
    for(var i=0;i<Math.min(12,rows.length);i++){if(rows[i].filter(function(c){return c!==''&&c!=null}).length>=3)return rows[i]}
    return null}
  function alignScore(hdr,prof,rev){
    var sc=0;
    if(refHdr&&hdr&&hdr.length===refHdr.length){
      var h=rev?hdr.slice().reverse():hdr;
      for(var c=0;c<refHdr.length;c++){var a=String(refHdr[c]||'').trim(),b=String(h[c]||'').trim();if(a&&b&&a===b)sc+=10}}
    if(refProf&&prof&&prof.length===refProf.length){
      var p=rev?prof.slice().reverse():prof;
      for(var c=0;c<refProf.length;c++){if(refProf[c]&&p[c])sc+=(refProf[c]===p[c]?2:-2)}}
    return sc}
  pages.forEach(function(p){
    if(p.rows){var rows=p.rows.map(function(r){return r.slice()});
      var W=0;rows.forEach(function(r){W=Math.max(W,r.length)});rows.forEach(function(r){while(r.length<W)r.push('')});
      if(!refHdr){
        var pr0=colProf(rows),w0=pr0?pr0.length:0;
        var numRight=0,numLeft=0;
        if(pr0)for(var ci=0;ci<w0;ci++){if(pr0[ci]===1){if(ci<w0/2)numRight++;else numLeft++}}
        var looksRtl=(numLeft>numRight);
        if(w0>=3&&numLeft!==numRight){if(looksRtl!==rtl)rows.forEach(function(r){r.reverse()})}
        else if(p.rtl!==rtl)rows.forEach(function(r){r.reverse()});
        refHdr=firstWide(rows);refProf=colProf(rows);
      }else{
        var hdr=firstWide(rows),prof=colProf(rows);
        var sFwd=alignScore(hdr,prof,false),sRev=alignScore(hdr,prof,true);
        if(sRev>sFwd)rows.forEach(function(r){r.reverse()});
        else if(sRev===sFwd&&p.rtl!==rtl)rows.forEach(function(r){r.reverse()});
      }
      out.push({rows:rows,ys:rows.map(function(){return null}),tables:rows.length?1:0,ai:true})}
    else out.push(built[bi++])});
  return{out:out,rtl:rtl,hasAI:aiN>0}};

/* دمج صفحات ملف واحد في صفوف واحدة */
RD.merge=function(pages,built,o){
  var rows=PX.merge(built.out,pages.map(function(p){return p.h}),{clean:o.clean!==false,mark:o.mark||'none',smart:!built.hasAI});
  return rows};
g.RD=RD;
if(typeof module!=='undefined'&&module.exports)module.exports=RD;
})(typeof window!=='undefined'?window:globalThis);
