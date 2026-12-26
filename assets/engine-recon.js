/* ============================================================
   engine-recon.js — محرك مطابقة الحسابات (الإصدار 4: حجز المرشحين الملتبسين والتكرارات)
   - قراءة دقيقة للمبالغ (صيغ عربية/أوروبية/أقواس/سالب) مع تسجيل كل صف لم يُقرأ
   - فحص الرصيد التراكمي والمجاميع المطبوعة للتأكد من سلامة القراءة
   - مطابقة متعددة المراحل: رقم الفاتورة + المبلغ، مجموعات مترابطة، تصفية جزئية،
     مبلغ فقط، عدة حركات مقابل حركة (بدون رقم)، تصفية الباقي، التصفية بالأقدم
   ============================================================ */
(function(g){'use strict';
var C=g.TGC||{},PX=g.PX||(typeof require==='function'?require('./engine-pdf.js'):null);
var RC={};
var INV=/[‎‏‪-‮⁦-⁩﻿​]/g;

/* ---------- قراءة المبالغ ---------- */
RC.amt=function(v){
  if(typeof v==='number')return isFinite(v)?v:null;
  if(v==null||v instanceof Date)return null;
  var s=PX.norm(String(v)).replace(/،/g,',').replace(INV,'').replace(/\s+/g,''),neg=false,i;
  if(!s)return null;
  if(/^\(.*\)$/.test(s)){neg=true;s=s.slice(1,-1)}
  var CUR=/^(?:ر\.س\.?|د\.ك\.?|ج\.م\.?|أ\.د\.?|ر\.ق\.?|ر\.ع\.?|د\.ب\.?|د\.أ\.?|S\.R\.?|U\.S\.\$|[A-Za-z؀-ۿ$€£₪¥₹₺]+)|(?:ر\.س\.?|د\.ك\.?|ج\.م\.?|أ\.د\.?|ر\.ق\.?|ر\.ع\.?|د\.ب\.?|د\.أ\.?|S\.R\.?|U\.S\.\$|[A-Za-z؀-ۿ$€£₪¥₹₺]+)$/g;
  for(i=0;i<3;i++){
    s=s.replace(CUR,'');
    if(/[-−–]$/.test(s)){neg=!neg;s=s.slice(0,-1)}
    if(/^[-−–]/.test(s)){neg=!neg;s=s.slice(1)}
    s=s.replace(/^\+/,'')}
  if(/^\d{1,3}(\.\d{3})+,\d{1,3}$/.test(s))s=s.replace(/\./g,'').replace(',','.');
  else if(/^\d+,\d{1,2}$/.test(s))s=s.replace(',','.');
  else if(/^\d{1,3}('\d{3})+(\.\d+)?$/.test(s))s=s.replace(/'/g,'');
  if(!/^(\d{1,3}(,\d{3})+|\d+)(\.\d+)?$|^\.\d+$/.test(s))return null;
  var x=parseFloat(s.replace(/,/g,''));return neg?-x:x};
/* الرصيد قد يحمل Dr/Cr أو مدين/دائن: الدائن يُعدّ سالباً */
RC.bal=function(v){
  if(typeof v==='number')return isFinite(v)?v:null;
  if(v==null||v instanceof Date)return null;
  var s=PX.norm(String(v)).replace(INV,'').trim(),
    cr=/(?:cr\.?|دائن|\sد)\s*$/i.test(s)||/^\s*(?:cr\.?|دائن|د\s)/i.test(s),
    x=RC.amt(s);
  if(x==null)return null;if(cr&&x>0)x=-x;return x};
RC.cents=function(v){return Math.round(Math.abs(v)*100+1e-7)};
RC._MON={jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,sept:9,oct:10,nov:11,dec:12,
  'يناير':1,'فبراير':2,'مارس':3,'ابريل':4,'أبريل':4,'مايو':5,'يونيو':6,'يوليو':7,'اغسطس':8,'أغسطس':8,'سبتمبر':9,'اكتوبر':10,'أكتوبر':10,'نوفمبر':11,'ديسمبر':12};
RC.detectDateOrder=function(rows,col){
  if(col==null||col<0)return'DMY';
  var dmy=0,mdy=0;
  for(var i=0;i<rows.length;i++){
    var v=rows[i]&&rows[i][col];if(v==null||v instanceof Date||typeof v==='number')continue;
    var s=PX.norm(String(v)).replace(INV,'').trim(),m=s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/);
    if(!m)continue;var a=+m[1],b=+m[2];
    if(a>12&&b<=12)dmy++;else if(b>12&&a<=12)mdy++}
  return(mdy>0&&dmy===0)?'MDY':'DMY'};
RC.date=function(v,order){
  function U(y,m,d){if(y<1900||y>2200||m<1||m>12||d<1||d>31)return null;var t=new Date(Date.UTC(y,m-1,d));return t.getUTCMonth()===m-1?t:null}
  if(v instanceof Date){if(isNaN(v))return null;var t=new Date(v.getTime()+432e5);return new Date(Date.UTC(t.getFullYear(),t.getMonth(),t.getDate()))}
  if(typeof v==='number')return v>20000&&v<80000?new Date(Date.UTC(1899,11,30)+Math.floor(v)*864e5):null;
  var s=PX.norm(String(v==null?'':v)).replace(INV,'').trim(),m,mo,y;
  if((m=s.match(/^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})/)))return U(+m[1],+m[2],+m[3]);
  if((m=s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/))){var a=+m[1],b=+m[2];y=+m[3];if(y<100)y+=2000;if(order==='MDY'&&a<=12)return U(y,a,b);return b>12&&a<=12?U(y,a,b):U(y,b,a)}
  if((m=s.match(/^(\d{1,2})[\s\-]+([A-Za-z؀-ۿ]+)[,\s\-]+(\d{2,4})/))){mo=RC._MON[m[2].toLowerCase()];if(mo){y=+m[3];if(y<100)y+=2000;return U(y,mo,+m[1])}}
  if((m=s.match(/^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})/))){mo=RC._MON[m[1].toLowerCase()];if(mo)return U(+m[3],mo,+m[2])}
  return null};
RC.fmtDate=function(d){return d?d.toISOString().slice(0,10).replace(/-/g,'/'):''};
RC.cur=function(v){var s=String(v==null?'':v).trim();if(!s)return'';
  if(/سعود|\bSAR\b|ر\.?\s?س/i.test(s))return'SAR';if(/يمن|\bYER\b|ر\.?\s?ي/i.test(s))return'YER';if(/دولار|\bUSD\b|\$/i.test(s))return'USD';
  if(/درهم|\bAED\b/i.test(s))return'AED';if(/يورو|\bEUR\b|€/i.test(s))return'EUR';if(/جنيه|\bEGP\b/i.test(s))return'EGP';return s.toUpperCase()};

/* ---------- استخراج أرقام الفواتير والمراجع من النص (out: رمز -> وزن) ---------- */
RC.keys=function(txt,isCol,out){
  var s=PX.norm(String(txt==null?'':txt)).replace(INV,' ').replace(/ـ/g,'');
  s=s.replace(/\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}|\d{4}[\/\-.]\d{1,2}[\/\-.]\d{1,2}/g,' ').replace(/\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+\.\d+/g,' ');
  var bo={};
  s.replace(/(?:فاتور[ةه]?|رقم|سند|مستند|قيد|invoice|\binv|\bno\.?|\bref|#)\s*[:.\-]?\s*([A-Za-z]{0,8}[-\/]?\d+(?:[-\/]\d+)*)/gi,function(_,t){t=t.toUpperCase().replace(/\s+/g,'');bo[/^\d+$/.test(t)?t.replace(/^0+(?=\d)/,''):t]=1;return _});
  function add(t,col){
    t=t.toUpperCase().replace(/\s+/g,'');var dig=/^\d+$/.test(t);
    if(dig){t=t.replace(/^0+(?=\d)/,'');
      if(t.length>12)return;
      if(/^7\d{8}$/.test(t)||(/^(00)?967/.test(t)&&t.length>=11))return;
      if(t.length===4&&+t>=1990&&+t<=2100&&!col&&!bo[t])return;
      if(t.length<(col?1:3)&&!bo[t])return}
    else if(t.length<3)return;
    var w=(col?2:1)+(t.length>=5?1:0)+((/[A-Z]/.test(t)&&/\d/.test(t))?1:0)+(bo[t]?1:0);
    if(!out[t]||out[t]<w)out[t]=w}
  var codes=/[A-Za-z]{1,8}[-\/]?\d{2,}(?:[-\/]\d+)*|\d{2,}[-\/]\d+(?:[-\/]\d+)*/g;
  (s.match(codes)||[]).forEach(function(t){add(t,isCol);if(/[A-Za-z]/.test(t)){var dg=t.replace(/\D/g,'').replace(/^0+/,'');if(dg.length>=4)add(dg,isCol)}});
  (s.replace(codes,' ').match(/\d+/g)||[]).forEach(function(t){add(t,isCol)})};

/* ---------- اكتشاف صف العناوين وربط الأعمدة ---------- */
RC.H={debit:/مدين|debit|\bdr\b/i,credit:/دائن|credit|\bcr\b/i,date:/تاريخ|\bdate\b/i,
  desc:/بيان|وصف|شرح|تفاصيل|ملاحظ|description|narration|particulars|details|memo/i,
  doc:/رقم\s*(ال)?(مستند|فاتور|قيد|سند|حركة|وثيق|إيصال|ايصال)|فاتور|invoice|voucher|^\s*(ال)?(مستند|سند|قيد)\s*$|doc\.?\s*no|inv\.?\s*no/i,
  ref:/مرجع|reference|\bref\b/i,cur:/عمل[ةه]|currency|\bcur(?:r)?\b|\bccy\b/i,
  amount:/^\s*(?:صافي\s*)?(?:ال)?مبلغ(?:\s*\([^)]*\))?\s*$|^\s*(?:ال)?قيمة\s*$|^\s*(?:net\s*)?amount(?:\s*\([^)]*\))?\s*$|^\s*value\s*$/i,
  bal:/^\s*(ال)?رصيد|balance/i};
RC.ORD=['debit','credit','date','desc','doc','ref','cur','amount','bal'];
RC.blank=function(){return{date:-1,doc:-1,ref:-1,desc:-1,debit:-1,credit:-1,amount:-1,cur:-1,bal:-1}};
RC.mapHead=function(t){var mp={};
  t.forEach(function(h,j){if(!h)return;for(var q=0;q<RC.ORD.length;q++){var f=RC.ORD[q];if(mp[f]==null&&RC.H[f].test(h)){mp[f]=j;return}}});
  if(mp.debit!=null||mp.credit!=null)delete mp.amount;return mp};
RC.detect=function(rows){
  /* كشف أرصدة العملاء: ترويسة متعددة الصفوف مع رقم العميل والاسم ورمز العملة */
  var customerLimit=Math.min(rows.length,20);
  for(var ch=0;ch<customerLimit;ch++){
    var h1=rows[ch]||[],h2=rows[ch+1]||[],idCols=[],nameCol=-1,curCol=-1,dc=-1,cc=-1;
    function ht(v){return String(v==null?'':v).trim().replace(/\s+/g,' ')}
    for(var cj=0;cj<Math.max(h1.length,h2.length);cj++){
      var top=ht(h1[cj]),bottom=ht(h2[cj]),combined=(top+' '+bottom).trim();
      if(/رقم\s*العميل/i.test(top))idCols.push(cj);
      if(/اسم\s*العميل/i.test(top))nameCol=cj;
      if(/^(?:AC[_\s-]?Y|العملة|عملة|CURRENCY)$/i.test(top))curCol=cj;
      if(RC.H.debit.test(combined))dc=cj;
      if(RC.H.credit.test(combined))cc=cj;
    }
    if(idCols.length&&nameCol>=0&&curCol>=0&&dc>=0&&cc>=0&&dc!==cc){
      var cm=RC.blank(),customerHeads=[];
      cm.ref=idCols.length>1?idCols[1]:idCols[0];
      cm.desc=nameCol;cm.cur=curCol;cm.debit=dc;cm.credit=cc;
      for(var cj2=0;cj2<Math.max(h1.length,h2.length);cj2++)
        customerHeads[cj2]=[ht(h1[cj2]),ht(h2[cj2])].filter(Boolean).join(' / ');
      return{start:ch+2,map:cm,heads:customerHeads,found:true,layout:'customer-balance'};
    }
  }
  var best={s:-1,i:0,span:1,mp:{},t:[]},lim=Math.min(rows.length,80);
  function texts(i,span){var t=[];for(var k=0;k<span&&i+k<rows.length;k++)(rows[i+k]||[]).forEach(function(c,j){if(typeof c==='string'&&c.trim())t[j]=((t[j]||'')+' '+c).trim()});return t}
  for(var i=0;i<lim;i++)for(var span=1;span<=2;span++){var t=texts(i,span),mp=RC.mapHead(t),s=Object.keys(mp).length+((mp.debit!=null||mp.credit!=null)?2:0);if(s>best.s)best={s:s,i:i,span:span,mp:mp,t:t}}
  if(best.s<3)return{start:0,map:RC.blank(),heads:[],found:false,layout:'general'};
  var m=RC.blank();for(var k in best.mp)m[k]=best.mp[k];
  return{start:best.i+best.span,map:m,heads:best.t,found:true,layout:'general'}};

/* ---------- تحويل صفوف الملف إلى حركات (مع سجل بكل ما لم يُقرأ) ---------- */
RC.extract=function(f,fi,o){
  var m=f.map,ents=[],warn=[],rows=f.rows,ctl={d:0,c:0,n:0,printed:[]},i;
  function cell(r,c){return c>=0&&r[c]!=null?r[c]:''}
  function blankish(v){return String(v==null?'':v).replace(/[\s \-–—_.]+/g,'')===''}
  o=o||{};
  var amtMode=(m.debit<0&&m.credit<0),dateOrd=o.dateOrder==='dmy'?'DMY':o.dateOrder==='mdy'?'MDY':RC.detectDateOrder(rows.slice(f.start),m.date);
  var TOT=/(?:^|[\s:：])(?:إجمالي|اجمالي|الاجمالي|الإجمالي|المجموع|مجموع)(?=$|[\s:：])|(?:^|[\s:：])الرصيد(?:\s|$|[:：])|\btotal\b|\bbalance\b/i,OPEN=/رصيد\s*(افتتاحي|سابق|مرحل|اول|أول|الافتتاح)|opening\s*balance|brought\s*forward|balance\s*b\/?f/i;
  for(i=f.start;i<rows.length;i++){var r=rows[i];if(!r)continue;
    var rawD=cell(r,m.debit),rawC=cell(r,m.credit),rawA=amtMode?cell(r,m.amount):'';
    if((typeof rawD==='string'&&RC.H.debit.test(rawD)&&RC.amt(rawD)==null)||(typeof rawC==='string'&&RC.H.credit.test(rawC)&&RC.amt(rawC)==null))continue; /* ترويسة مكررة */
    var date=RC.date(cell(r,m.date),dateOrd),doc=String(cell(r,m.doc)).trim(),ref=String(cell(r,m.ref)).trim(),desc=String(cell(r,m.desc)).trim(),cur=RC.cur(cell(r,m.cur)),
      deb=RC.amt(rawD),cre=RC.amt(rawC),am=amtMode?RC.amt(rawA):null;
    var all=r.filter(function(c){return typeof c==='string'}).join(' ');
    if(deb==null&&cre==null&&am==null){
      var bad=[rawD,rawC,rawA].filter(function(x){return !blankish(x)});
      var skipAudit=o.audit&&bad.every(function(x){var s=String(x).trim();return /[:：]$/.test(s)||(!/\d/.test(s)&&!/\b(?:null|err|nan)\b/i.test(s))||/^\d+\s*\/\s*\d+$/.test(s)});
      if(bad.length&&!skipAudit)warn.push({k:'unread',f:fi,r:i+1,t:'مبلغ غير مقروء: «'+bad.join(' | ')+'» — لم تُحتسب هذه الحركة'});
      continue}
    var isOpen=OPEN.test(all),isTot=!date&&(!doc||TOT.test(doc))&&TOT.test(all);
    if(isTot&&!isOpen){ctl.printed.push({r:i+1,d:deb,c:cre,a:am})}
    if(o.skip&&(isOpen||isTot)){warn.push({k:'skip',f:fi,r:i+1,t:(isOpen?'رصيد افتتاحي':'صف مجموع/رصيد')+' تم تجاهله: '+String(all).slice(0,60)});continue}
    if(m.date>=0&&!date&&!blankish(cell(r,m.date)))warn.push({k:'date',f:fi,r:i+1,t:'تاريخ غير مقروء: «'+cell(r,m.date)+'»'});
    var keys={};RC.keys(desc,false,keys);RC.keys(doc,true,keys);RC.keys(ref,true,keys);
    var push=function(dir,v){var c=RC.cents(v);if(!c)return;ents.push({f:fi,r:i+1,date:date,doc:doc,ref:ref,desc:desc,cur:cur,dir:dir,c:c,t:keys});if(dir==='d')ctl.d+=c;else ctl.c+=c;ctl.n++};
    if(deb!=null&&deb!==0)push(deb>0?'d':'c',deb);
    if(cre!=null&&cre!==0)push(cre>0?'c':'d',cre);
    if(am!=null&&am!==0)push(am>0?'d':'c',am)}
  /* تكرار محتمل داخل الملف نفسه */
  var seen={};ents.forEach(function(e){var k=[e.date?e.date.getTime():'',e.dir,e.c,e.cur,e.doc,e.ref,e.desc].join('|');if(seen[k]){e.duplicate=true;seen[k].duplicate=true;warn.push({k:'dup',f:fi,r:e.r,t:'حركة مكررة محتملة (مطابقة للصف '+seen[k].r+' في كل الحقول) — تُراجع قبل الاعتماد'});}else seen[k]=e});
  /* مقارنة المجاميع المطبوعة بالمحسوبة (مجموع القسم أو المجموع التراكمي) */
  if(o.skip&&ctl.printed.length){var prevR=0;
    var tt=function(a,dir){var s=0;a.forEach(function(e){if(e.dir===dir)s+=e.c});return s};
    ctl.printed.forEach(function(p){
      var sec=ents.filter(function(e){return e.r>prevR&&e.r<p.r}),cum=ents.filter(function(e){return e.r<p.r});
      [['d',p.d,'المدين'],['c',p.c,'الدائن']].forEach(function(x){
        if(x[1]==null||x[1]===0||!cum.length)return;var pc=RC.cents(x[1]);
        if(pc===tt(sec,x[0])||pc===tt(cum,x[0]))return;
        warn.push({k:'tot',f:fi,r:p.r,t:'مجموع '+x[2]+' المطبوع ('+(pc/100).toFixed(2)+') لا يساوي المحسوب من الحركات (القسم: '+(tt(sec,x[0])/100).toFixed(2)+'، التراكمي: '+(tt(cum,x[0])/100).toFixed(2)+')'})});
      prevR=p.r})}
  var bc=RC.checkBal(f,o);if(bc.bad.length)bc.bad.slice(0,40).forEach(function(b){warn.push({k:'bal',f:fi,r:b.r,t:'الرصيد المطبوع ('+b.got.toFixed(2)+') لا يتّسق مع الحركة (المتوقع '+b.exp.toFixed(2)+') — تحقق من قراءة هذا الصف أو الذي قبله'})});
  ctl.bal=bc;
  return{ents:ents,warn:warn,ctl:ctl}};

/* فحص الرصيد التراكمي: رصيد(i) = رصيد(i-1) ± (مدين − دائن) */
RC.checkBal=function(f,o){
  var m=f.map,res={checked:0,ok:0,bad:[],orient:0,has:false};if(!m||m.bal<0||(m.debit<0&&m.credit<0&&m.amount<0))return res;
  res.has=true;var seq=[],rows=f.rows;
  var TOTB=/إجمالي|اجمالي|الاجمالي|الإجمالي|مجموع|المجموع|\btotal\b/i;
  for(var i=f.start;i<rows.length;i++){var r=rows[i];if(!r)continue;
    var allB=r.filter(function(x){return typeof x==='string'}).join(' '),dtB=m.date>=0?RC.date(r[m.date]):null;
    if(!dtB&&TOTB.test(allB))continue;
    var b=RC.bal(r[m.bal]);if(b==null)continue;
    var d=m.debit>=0?RC.amt(r[m.debit]):null,c=m.credit>=0?RC.amt(r[m.credit]):null,a=(m.debit<0&&m.credit<0)?RC.amt(r[m.amount]):null,net=null;
    if(a!=null)net=a;else if(d!=null||c!=null)net=(d||0)-(c||0);
    seq.push({r:i+1,b:b,net:net})}
  var pairs=[];for(var k=1;k<seq.length;k++)if(seq[k].net!=null&&seq[k].net!==0)pairs.push({r:seq[k].r,delta:seq[k].b-seq[k-1].b,net:seq[k].net});
  if(pairs.length<3)return res;
  var p1=0,p2=0;pairs.forEach(function(p){if(Math.abs(p.delta-p.net)<=0.006)p1++;if(Math.abs(p.delta+p.net)<=0.006)p2++});
  var ori=p1>=p2?1:-1,best=Math.max(p1,p2);
  if(best<pairs.length*0.5)return res; /* لا نمط واضح: لا نحكم */
  res.orient=ori;res.checked=pairs.length;
  pairs.forEach(function(p){if(Math.abs(p.delta-ori*p.net)<=0.006)res.ok++;else res.bad.push({r:p.r,got:p.delta,exp:ori*p.net})});
  return res};


/* ---------- تدقيق جدول ناتج (لأداة PDF إلى Excel): الرصيد التراكمي والمجاميع المطبوعة ---------- */
RC.audit=function(rows){
  var out={found:false,flags:{},bal:null,count:0,notes:[]};
  var d=RC.detect(rows);if(!d.found)return out;
  out.found=true;out.header=d.start-1;
  var f={rows:rows,start:d.start,map:d.map};
  if(d.map.debit<0&&d.map.credit<0&&d.map.amount<0){out.found=false;return out}
  var ex=RC.extract(f,0,{skip:true,audit:true});out.count=ex.ents.length;out.bal=ex.ctl.bal;
  ex.warn.forEach(function(w){if(w.k==='bal'||w.k==='tot'||w.k==='unread')out.flags[w.r-1]=w.t});
  if(ex.ctl.bal.has&&ex.ctl.bal.checked)out.notes.push(ex.ctl.bal.bad.length?('فحص الرصيد التراكمي: '+ex.ctl.bal.ok+' من '+ex.ctl.bal.checked+' صحيح، و'+ex.ctl.bal.bad.length+' صف مشكوك فيه'):('فحص الرصيد التراكمي: كل الصفوف ('+ex.ctl.bal.checked+') متّسقة ✓'));
  var tw=ex.warn.filter(function(w){return w.k==='tot'}).length;
  if(ex.ctl.printed.length&&!tw)out.notes.push('المجاميع المطبوعة في الملف تطابق مجموع الحركات ✓');
  if(tw)out.notes.push(tw+' مجموع مطبوع لا يطابق مجموع الحركات');
  return out};

/* ============================================================
   محرك المطابقة
   L,R: قوائم الحركات. o: tol, win, same, splitCur, conflict, combo:{on,max,win}, resid, fifo
   ============================================================ */
function sum(a,fn){var s=0;a.forEach(function(e){s+=fn(e)});return s}
/* البحث عن مجموعة جزئية (حجم ≥ 2) مجموعها = الهدف (إيجاد أقل حجم، وأقربها تاريخاً) */
RC.subset=function(pool,val,target,tol,maxK,dref,minK){
  var a=pool.map(function(e){return{e:e,v:val(e)}}).filter(function(x){return x.v>0&&x.v<=target+tol}).sort(function(x,y){return y.v-x.v}),
    n=a.length,pre=[0],i;
  if(n<2)return null;
  for(i=0;i<n;i++)pre.push(pre[i]+a[i].v);
  for(var K=minK||2;K<=Math.min(maxK,n);K++){
    var sols=[],nodes=0,pick=[];
    (function dfs(s,from,k){
      if(sols.length>=60||nodes>150000)return;nodes++;
      if(k===K){if(Math.abs(s-target)<=tol)sols.push(pick.slice());return}
      var rem=K-k;
      for(var j=from;j<=n-rem;j++){
        var ns=s+a[j].v;
        if(ns>target+tol)continue;
        if(ns+(pre[Math.min(n,j+rem)]-pre[j+1])<target-tol)break; /* حتى لو أخذنا الأكبر المتبقي لا نصل */
        pick.push(a[j].e);dfs(ns,j+1,k+1);pick.pop();
        if(sols.length>=60||nodes>150000)return}
    })(0,0,0);
    if(sols.length){
      var bs=null,bsc=1e18;
      sols.forEach(function(sl){var sc=0;sl.forEach(function(e){sc+=(dref&&e.date)?Math.abs(e.date-dref):0});if(sc<bsc){bsc=sc;bs=sl}});
      return{set:bs,alt:sols.length,sets:sols.map(function(sl){return sl.slice()})}}}
  return null};

RC.match=function(L,R,o){
  var tolC=Math.round((o.tol||0)*100),win=o.win||'off',same=!!o.same,pairs=[],amb=[],df={},wmax={},cm=o.combo||{on:false,max:4,win:'30'};
  [L,R].forEach(function(a){a.forEach(function(e){Object.keys(e.t).forEach(function(k){df[k]=(df[k]||0)+1;wmax[k]=Math.max(wmax[k]||0,e.t[k])})})});
  function prep(e,i){e.i=i;e.used=false;e.ambiguous=false;e.pair=null;e.fifo=0;e.k=Object.keys(e.t).filter(function(k){return df[k]<=(wmax[k]>=3?60:20)})}
  L.forEach(prep);R.forEach(prep);
  function dirOk(l,r){
    if(o.excludeSameRow&&l.f===r.f&&l.r===r.r)return false;
    return same?l.dir===r.dir:l.dir!==r.dir;
  }
  function curOk(l,r){
    if(o.requireKnownCurrency&&(!l.cur||!r.cur))return false;
    return o.splitCur===false||!l.cur||!r.cur||l.cur===r.cur;
  }
  function dd(l,r){return l.date&&r.date?Math.abs(l.date-r.date):1e15}
  function sL(e){return e.dir==='d'?e.c:-e.c}
  function sR(e){return(same?e.dir==='d':e.dir==='c')?e.c:-e.c}
  function share(l,r){var s=0;for(var i=0;i<l.k.length;i++){var k=l.k[i];if(r.t[k]!==undefined&&df[k]<=(wmax[k]>=3?60:20))s+=Math.max(l.t[k],r.t[k])}return s}
  function strongK(e){return e.k.filter(function(k){return wmax[k]>=2})}
  function ownK(e){return e.k.filter(function(k){return e.t[k]>=2})}
  function conflict(l,r){if(!o.conflict)return false;var a=ownK(l),b=ownK(r);if(!a.length||!b.length)return false;
    return !a.some(function(k){return r.t[k]!==undefined})&&!b.some(function(k){return l.t[k]!==undefined})}
  function link(ls,rs,kind,basis,conf){var level=conf||'sure';if(level==='sure'&&ls.concat(rs).some(function(e){return !!e.duplicate}))level='maybe';var p={id:pairs.length+1,L:ls,R:rs,kind:kind,basis:basis,conf:level,approved:level!=='maybe',done:false,rejected:false};
    ls.forEach(function(e){e.used=true;e.pair=p});rs.forEach(function(e){e.used=true;e.pair=p});pairs.push(p);return p}
  var maxD=win==='off'?-1:win==='any'?1e15:(+win)*864e5;
  var Rby={};R.forEach(function(r){(Rby[r.c]=Rby[r.c]||[]).push(r)});
  function cand(l){var out=[];for(var d=-tolC;d<=tolC;d++){var a=Rby[l.c+d];if(a)for(var i=0;i<a.length;i++){var r=a[i];if(!r.used&&!r.ambiguous&&dirOk(l,r)&&curOk(l,r))out.push(r)}}return out}
  function markAmb(e){if(e&&!e.used&&!e.ambiguous){e.ambiguous=true;amb.push(e)}}
  var notUsed=function(e){return !e.used&&!e.ambiguous};

  /* 1) المرجع القوي + المبلغ: لا نعتمد اختياراً عشوائياً عند تعدد المرشحين المتساويين */
  var edges=[];
  L.forEach(function(l){if(l.ambiguous)return;cand(l).forEach(function(r){var s=share(l,r);if(s>0)edges.push({l:l,r:r,s:s,a:Math.abs(r.c-l.c),d:dd(l,r)})})});
  function refRank(x,y){return x.a-y.a||y.s-x.s||x.d-y.d}
  function sameRefRank(x,y){return x.a===y.a&&x.s===y.s&&x.d===y.d}
  var leftTop={},rightTop={};
  L.forEach(function(l){
    var list=edges.filter(function(e){return e.l===l}).sort(refRank);
    if(list.length)leftTop[l.i]={best:list[0],ties:list.filter(function(e,i){return i>0&&sameRefRank(e,list[0])})};
  });
  R.forEach(function(r){
    var list=edges.filter(function(e){return e.r===r}).sort(refRank);
    if(list.length)rightTop[r.i]={best:list[0],ties:list.filter(function(e,i){return i>0&&sameRefRank(e,list[0])})};
  });
  L.forEach(function(l){
    var t=leftTop[l.i];if(!t)return;
    if(t.ties.length){markAmb(l);markAmb(t.best.r);t.ties.forEach(function(e){markAmb(e.r)});return}
    var rt=rightTop[t.best.r.i];
    if(!rt||rt.ties.length){
      markAmb(l);markAmb(t.best.r);
      if(rt)rt.ties.forEach(function(e){markAmb(e.l)});
      return;
    }
    if(rt.best.l!==l){markAmb(l);return}
  });
  var uniqueRefEdges=[];
  L.forEach(function(l){
    var t=leftTop[l.i];if(!t||l.ambiguous||t.ties.length)return;
    var rt=rightTop[t.best.r.i];
    if(rt&&!rt.ties.length&&rt.best.l===l&&!t.best.r.ambiguous)uniqueRefEdges.push(t.best);
  });
  uniqueRefEdges.sort(refRank).forEach(function(e){
    if(e.l.used||e.r.used||e.l.ambiguous||e.r.ambiguous)return;
    link([e.l],[e.r],'exact',e.a===0?'رقم المرجع والمبلغ متطابقان والمرشح وحيد':'رقم المرجع متطابق والمبلغ ضمن السماحية','sure')
  });

  /* 2) مجموعات مترابطة بأرقام الفواتير (عدة حركات ⟷ عدة حركات، بما فيها تسديد واحد لعدة فواتير) */
  (function(){
    var par={};function find(x){while(par[x]!==x){par[x]=par[par[x]];x=par[x]}return x}
    var all=[];L.forEach(function(e){if(!e.used&&!e.ambiguous){e.id='L'+e.i;par[e.id]=e.id;all.push(e)}});R.forEach(function(e){if(!e.used&&!e.ambiguous){e.id='R'+e.i;par[e.id]=e.id;all.push(e)}});
    var iL={},iR={};
    L.forEach(function(e){if(!e.used&&!e.ambiguous)strongK(e).forEach(function(k){(iL[k]=iL[k]||[]).push(e)})});
    R.forEach(function(e){if(!e.used&&!e.ambiguous)strongK(e).forEach(function(k){(iR[k]=iR[k]||[]).push(e)})});
    Object.keys(iL).forEach(function(k){if(!iR[k])return;var first=iL[k][0];
      iL[k].concat(iR[k]).forEach(function(e){var a=find(first.id),b=find(e.id);if(a!==b)par[a]=b})});
    var comps={};all.forEach(function(e){var r=find(e.id);(comps[r]=comps[r]||[]).push(e)});
    Object.keys(comps).forEach(function(cid){
      var mem=comps[cid],Ls=mem.filter(function(e){return e.id[0]==='L'}),Rs=mem.filter(function(e){return e.id[0]==='R'});
      if(!Ls.length||!Rs.length)return;
      /* قسّم حسب العملة عند اختلافها */
      var parts=[mem];
      var cs={};mem.forEach(function(e){if(e.cur)cs[e.cur]=1});var ck=Object.keys(cs);
      if(o.requireKnownCurrency){
        /* العملة المفقودة لا تدخل مجموعة مؤكدة ولا تختلط بعملة معروفة. */
        parts=ck.map(function(c){return mem.filter(function(e){return e.cur===c})});
      }else if(o.splitCur!==false&&ck.length>1){
        parts=ck.map(function(c){return mem.filter(function(e){return !e.cur||e.cur===c})});
      }
      parts.forEach(function(pm){
        var A=pm.filter(function(e){return e.id[0]==='L'&&!e.used&&!e.ambiguous}),B=pm.filter(function(e){return e.id[0]==='R'&&!e.used&&!e.ambiguous});
        if(!A.length||!B.length||A.length+B.length>60)return;
        var sl=sum(A,sL),sr=sum(B,sR),nm=A.length+' مقابل '+B.length;
        if(sl!==0&&Math.abs(sl-sr)<=tolC){link(A,B,A.length===1&&B.length===1?'exact':'group','حركات مرتبطة بأرقام الفواتير نفسها ('+nm+') ومجموعها متطابق','sure');return}
        /* حركة واحدة تساوي مجموع عدة حركات من الطرف الآخر داخل المجموعة */
        var progress=true;
        while(progress){progress=false;
          var aU=A.filter(notUsed),bU=B.filter(notUsed);if(!aU.length||!bU.length)break;
          for(var q=0;q<aU.length&&!progress;q++){var s1=RC.subset(bU.filter(function(e){return dirOk(aU[q],e)}),function(e){return e.c},aU[q].c,tolC,6,aU[q].date);if(s1){if(s1.alt>1){markAmb(aU[q]);s1.sets.forEach(function(set){set.forEach(markAmb)});if(s1.alt>=60)bU.forEach(markAmb)}else link([aU[q]],s1.set,'subkey','عدة حركات برقم الفاتورة نفسه مجموعها يساوي مبلغ الحركة الأخرى','sure');progress=true}}
          for(q=0;q<bU.length&&!progress;q++){var s2=RC.subset(aU.filter(function(e){return dirOk(e,bU[q])}),function(e){return e.c},bU[q].c,tolC,6,bU[q].date);if(s2){if(s2.alt>1){markAmb(bU[q]);s2.sets.forEach(function(set){set.forEach(markAmb)});if(s2.alt>=60)aU.forEach(markAmb)}else link(s2.set,[bU[q]],'subkey','عدة حركات برقم الفاتورة نفسه مجموعها يساوي مبلغ الحركة الأخرى','sure');progress=true}}}
        var A2=A.filter(notUsed),B2=B.filter(notUsed);
        if(A2.length&&B2.length)link(A2,B2,'diff','أرقام فواتير مشتركة والمجموع مختلف ('+A2.length+' مقابل '+B2.length+')','sure')})})})();

  /* 3) المبلغ داخل النافذة: المرشح الوحيد يُعرض للمراجعة؛ التعادل لا يُحسم عشوائياً */
  if(maxD>=0){
    var e3=[];
    L.forEach(function(l){if(l.used||l.ambiguous)return;cand(l).forEach(function(r){
      if(conflict(l,r))return;
      var d=dd(l,r);
      if(d<1e14&&d>maxD)return;
      e3.push({l:l,r:r,a:Math.abs(r.c-l.c),d:d,s:share(l,r)});
    })});
    function amountRank(x,y){return x.a-y.a||x.d-y.d||y.s-x.s}
    function sameAmountRank(x,y){return x.a===y.a&&x.d===y.d&&x.s===y.s}
    var amountLeftTop={},amountRightTop={};
    L.forEach(function(l){
      var list=e3.filter(function(e){return e.l===l}).sort(amountRank);
      if(list.length)amountLeftTop[l.i]={best:list[0],ties:list.filter(function(e,i){return i>0&&sameAmountRank(e,list[0])})};
    });
    R.forEach(function(r){
      var list=e3.filter(function(e){return e.r===r}).sort(amountRank);
      if(list.length)amountRightTop[r.i]={best:list[0],ties:list.filter(function(e,i){return i>0&&sameAmountRank(e,list[0])})};
    });
    L.forEach(function(l){
      var t=amountLeftTop[l.i];if(!t)return;
      if(t.ties.length){markAmb(l);markAmb(t.best.r);t.ties.forEach(function(e){markAmb(e.r)});return}
      var rt=amountRightTop[t.best.r.i];
      if(!rt||rt.ties.length){
        markAmb(l);markAmb(t.best.r);
        if(rt)rt.ties.forEach(function(e){markAmb(e.l)});
        return;
      }
      if(rt.best.l!==l)markAmb(l);
    });
    var uniqueAmountEdges=[];
    L.forEach(function(l){
      var t=amountLeftTop[l.i];if(!t||l.ambiguous||t.ties.length)return;
      var rt=amountRightTop[t.best.r.i];
      if(rt&&!rt.ties.length&&rt.best.l===l&&!t.best.r.ambiguous)uniqueAmountEdges.push(t.best);
    });
    uniqueAmountEdges.sort(amountRank).forEach(function(e){
      if(e.l.used||e.r.used||e.l.ambiguous||e.r.ambiguous)return;
      link([e.l],[e.r],'amount','مطابقة بالمبلغ والتاريخ فقط — اقتراح يحتاج مراجعة؛ لا يوجد مرجع قوي مشترك','maybe');
    });
  }

  /* 4) عدة حركات مقابل حركة بلا مرجع: البدائل المتعددة تُحجز للمراجعة ولا يُختار أول حل */
  if(cm.on){
    var cwin=cm.win==='any'?1e15:(+cm.win)*864e5,tg=[];
    L.forEach(function(e){if(!e.used&&!e.ambiguous)tg.push({e:e,side:'L'})});R.forEach(function(e){if(!e.used&&!e.ambiguous)tg.push({e:e,side:'R'})});
    tg.sort(function(a,b){return b.e.c-a.e.c});
    tg.forEach(function(t){if(t.e.used||t.e.ambiguous)return;
      var src=t.side==='L'?R:L,pool=src.filter(function(x){if(x.used||x.ambiguous)return false;var l=t.side==='L'?t.e:x,r=t.side==='L'?x:t.e;if(!dirOk(l,r)||!curOk(l,r)||conflict(l,r))return false;var d=dd(l,r);return d>1e14||d<=cwin});
      if(pool.length<2)return;
      pool.sort(function(a,b){return dd(t.e,a)-dd(t.e,b)});
      /* حركتان بالنافذة الكاملة؛ ثلاث فأكثر بنافذة أضيق لتقليل المصادفات */
      var s=RC.subset(pool.slice(0,40),function(e){return e.c},t.e.c,tolC,2,t.e.date,2);
      if(!s&&(cm.max||4)>=3){var p2=pool.filter(function(x){var d=dd(t.e,x);return d>1e14||d<=Math.min(cwin,10*864e5)}).slice(0,25);
        s=RC.subset(p2,function(e){return e.c},t.e.c,tolC,cm.max||4,t.e.date,3)}
      if(!s)return;
      if(s.alt>1){
        markAmb(t.e);
        s.sets.forEach(function(set){set.forEach(markAmb)});
        if(s.alt>=60)pool.forEach(markAmb);
        return;
      }
      var basis='عدة حركات ('+s.set.length+') بلا رقم فاتورة مجموعها يساوي المبلغ — اقتراح يحتاج مراجعة';
      if(t.side==='L')link([t.e],s.set,'combo',basis,'maybe');else link(s.set,[t.e],'combo',basis,'maybe');
    });
  }

  /* 5) تصفية الباقي: فرق جزئي يُكمَل بحركة (أو عدة حركات) بلا رقم فاتورة */
  if(o.resid!==false&&(maxD>=0||cm.on)){
    pairs.filter(function(p){return p.kind==='diff'}).forEach(function(p){
      for(var guard=0;guard<4;guard++){
        var net=sum(p.L,sL)-sum(p.R,sR);if(Math.abs(net)<=tolC)break;
        var needR=net>0,src=needR?R:L,pool=src.filter(function(x){if(x.used||x.ambiguous)return false;var l=needR?p.L[0]:x,r=needR?x:p.R[0];if(!l||!r)return false;return dirOk(l,r)&&curOk(l,r)&&!conflict(l,r)});
        var dref=(p.L.concat(p.R).filter(function(e){return e.date})[0]||{}).date,tgt=Math.abs(net),got=null;
        function inWin(x){if(maxD<0&&!cm.on)return true;if(!dref||!x.date)return true;return Math.abs(x.date-dref)<=Math.max(maxD,cm.on?(cm.win==='any'?1e15:(+cm.win)*864e5):0)}
        var pl=pool.filter(inWin);
        var one=pl.filter(function(x){return Math.abs(x.c-tgt)<=tolC}).sort(function(a,b){return Math.abs(a.c-tgt)-Math.abs(b.c-tgt)||(dref&&a.date&&b.date?Math.abs(a.date-dref)-Math.abs(b.date-dref):0)})[0];
        if(one)got=[one];else if(cm.on&&pl.length>=2){pl.sort(function(a,b){return(dref&&a.date&&b.date?Math.abs(a.date-dref)-Math.abs(b.date-dref):0)});var s=RC.subset(pl.slice(0,40),function(e){return e.c},tgt,tolC,cm.max||4,dref);if(s&&s.alt===1)got=s.set}
        if(!got)break;
        got.forEach(function(e){e.used=true;e.pair=p;(needR?p.R:p.L).push(e)});
        p.kind='resid';p.conf='maybe';p.basis='فرق جزئي برقم الفاتورة، وتمت تصفية الباقي بحركة/حركات مبلغها يطابق المتبقي — راجعها'}})}

  return{L:L,R:R,pairs:pairs,amb:amb,o:o}};

/* ---------- المطابقة المحلية المحافظة: دون خدمة AI أو إرسال ملفات ---------- */
RC.reconcileLocal=function(leftSource,rightSource,settings){
  settings=settings||{};
  var mid=settings.mode==='mid',singleLedger=mid&&!rightSource;
  var invoiceDir=settings.invoiceSide==='credit'?'c':'d';
  var settlementDir=invoiceDir==='d'?'c':'d';
  var extractOptions={
    skip:settings.skipTotals!==false,
    audit:true,
    dateOrder:settings.dateOrder||'auto'
  };
  var leftRead=RC.extract(leftSource,0,extractOptions);
  var rightRead=singleLedger?leftRead:(rightSource?RC.extract(rightSource,1,extractOptions):{ents:[],warn:[],ctl:{d:0,c:0,n:0,printed:[],bal:{has:false,checked:0,ok:0,bad:[]}}});
  var leftEntries,rightEntries;
  if(mid){
    leftEntries=leftRead.ents.filter(function(e){return e.dir===invoiceDir});
    var settlementEntries=singleLedger?leftRead.ents:rightRead.ents;
    rightEntries=settlementEntries.filter(function(e){return e.dir===settlementDir});
  }else{
    leftEntries=leftRead.ents.slice();
    rightEntries=rightRead.ents.slice();
  }
  var comboWindow=String(settings.comboWindow||'off');
  var matched=RC.match(leftEntries,rightEntries,{
    tol:Math.max(0,Number(settings.tolerance)||0),
    win:String(settings.amountWindow||'off'),
    same:settings.same===true,
    splitCur:settings.splitCur!==false,
    conflict:true,
    combo:{on:comboWindow!=='off',max:Math.min(6,Math.max(2,Number(settings.comboMax)||3)),win:comboWindow},
    resid:false,
    requireKnownCurrency:true,
    excludeSameRow:singleLedger
  });
  function asTransaction(e,side,index){
    var amount=Number(e.c||0)/100;
    return{
      id:side+'-'+String(e.r)+'-'+String(index+1),
      source_row:e.r,
      date:e.date?RC.fmtDate(e.date):'',
      document:String(e.doc||''),
      reference:String(e.ref||''),
      description:String(e.desc||''),
      currency:String(e.cur||''),
      direction:e.dir==='d'?'debit':'credit',
      debit:e.dir==='d'?amount:0,
      credit:e.dir==='c'?amount:0,
      amount:amount,
      balance:null,
      row_type:'transaction',
      confidence:e.duplicate?'review':'high',
      issues:e.duplicate?['تكرار محتمل داخل الملف — راجع الحركة قبل الاعتماد']:[]
    };
  }
  leftEntries.forEach(function(e,i){e._localTx=asTransaction(e,'L',i)});
  rightEntries.forEach(function(e,i){e._localTx=asTransaction(e,'R',i)});
  function sharedKey(a,b){
    var at=a&&a.t||{},bt=b&&b.t||{};
    return Object.keys(at).some(function(key){
      return Number(at[key])>=2&&Number(bt[key])>=2&&Object.prototype.hasOwnProperty.call(bt,key);
    });
  }
  function referenceValidation(L,R){
    var shared=L.some(function(l){return R.some(function(r){return sharedKey(l,r)})});
    var every=L.every(function(l){return R.some(function(r){return sharedKey(l,r)})})&&
      R.every(function(r){return L.some(function(l){return sharedKey(l,r)})});
    return{shared:shared,every:every};
  }
  function oneDirection(entries){
    var dirs=[];entries.forEach(function(e){if(dirs.indexOf(e.dir)<0)dirs.push(e.dir)});
    return dirs.length===1?dirs[0]:'';
  }
  function control(entries){
    var debit=0,credit=0;
    entries.forEach(function(e){if(e.dir==='d')debit+=e.c;else credit+=e.c});
    return{
      debit:debit/100,
      credit:credit/100,
      printed_total:null,
      computed_total:(debit+credit)/100
    };
  }
  function txList(entries){return entries.map(function(e){return e._localTx})}
  var matches=matched.pairs.map(function(pair){
    var refs=referenceValidation(pair.L,pair.R);
    var all=pair.L.concat(pair.R);
    var currencies=all.map(function(e){return String(e.cur||'')});
    var currency=!!currencies.length&&currencies.every(function(code){return !!code&&code===currencies[0]});
    var leftDirection=oneDirection(pair.L),rightDirection=oneDirection(pair.R);
    var direction=!!leftDirection&&!!rightDirection&&
      (settings.same===true?leftDirection===rightDirection:leftDirection!==rightDirection);
    var leftCents=pair.L.reduce(function(sum,e){return sum+Number(e.c||0)},0);
    var rightCents=pair.R.reduce(function(sum,e){return sum+Number(e.c||0)},0);
    var differenceCents=Math.abs(leftCents-rightCents);
    var toleranceCents=Math.round(Math.max(0,Number(settings.tolerance)||0)*100);
    var amount=differenceCents<=toleranceCents;
    var positive=all.every(function(e){return Number(e.c)>0});
    var distinct=!singleLedger||!pair.L.some(function(l){return pair.R.some(function(r){return l.f===r.f&&l.r===r.r})});
    var hasDuplicates=all.some(function(e){return !!e.duplicate});
    var confirmed=pair.conf!=='maybe'&&pair.kind!=='diff'&&
      refs.shared&&refs.every&&currency&&direction&&amount&&positive&&distinct&&!hasDuplicates;
    var kind=pair.kind==='amount'?'amount':pair.kind==='combo'?'combo':
      (pair.kind==='diff'||pair.kind==='resid'?'partial':
      (pair.L.length>1||pair.R.length>1?'group':'reference'));
    var reasons=[String(pair.basis||'')];
    if(!refs.shared)reasons.push('لا يوجد مرجع قوي مشترك.');
    if(!currency)reasons.push('العملة غير معروفة أو غير موحدة.');
    if(!direction)reasons.push('اتجاه الحركات يحتاج مراجعة.');
    if(!amount)reasons.push('يوجد فرق في إجمالي المبالغ.');
    if(!distinct)reasons.push('الحركات من الصف نفسه في الكشف الوسيط.');
    if(hasDuplicates)reasons.push('توجد حركة مكررة محتملة؛ الاعتماد الآلي ممنوع حتى المراجعة.');
    return{
      id:pair.id,
      left:txList(pair.L),
      right:txList(pair.R),
      kind:kind,
      status:confirmed?'confirmed':'review',
      approved:confirmed,
      rejected:false,
      confidence:confirmed?'high':pair.conf==='maybe'?'low':'medium',
      reason:reasons.filter(Boolean).join(' — '),
      amount_left:leftCents/100,
      amount_right:rightCents/100,
      difference:differenceCents/100,
      validation:{
        shared_reference:refs.shared,
        every_row_has_reference:refs.every,
        currency:currency,
        direction:direction,
        amount:amount,
        positive_amounts:positive,
        distinct_source_rows:distinct,
        duplicate_free:!hasDuplicates
      }
    };
  });
  var warn=[];
  function addReadWarnings(read,name){
    (read.warn||[]).forEach(function(item){
      warn.push((name||'الملف')+' — الصف '+String(item.r||'?')+': '+String(item.t||'ملاحظة قراءة'));
    });
  }
  addReadWarnings(leftRead,leftSource&&leftSource.name);
  if(!singleLedger&&rightSource)addReadWarnings(rightRead,rightSource.name);
  (leftSource&&leftSource.notes||[]).forEach(function(note){warn.push(String(leftSource.name||'الملف الأول')+': '+String(note))});
  if(!singleLedger)(rightSource&&rightSource.notes||[]).forEach(function(note){warn.push(String(rightSource.name||'الملف الثاني')+': '+String(note))});
  leftEntries.concat(rightEntries).forEach(function(e){
    if(!e.cur)warn.push('الصف '+e.r+' ('+(e.f===0?'الطرف الأول':'الطرف الثاني')+'): العملة غير محددة؛ لم يدخل في مطابقة مؤكدة.');
  });
  if(matched.amb&&matched.amb.length)warn.push('توجد '+matched.amb.length+' حركة لها أكثر من مرشح متقارب أو أكثر من مجموعة تجميعية؛ تُركت بلا مطابقة آلية حتى المراجعة.');
  if(!leftEntries.length)warn.push('لم تُستخرج حركات في جانب الفواتير/الطرف الأول. راجع خريطة الأعمدة ونوع الحساب.');
  if(!rightEntries.length)warn.push('لم تُستخرج حركات في جانب التصفية/الطرف الثاني. راجع خريطة الأعمدة ونوع الحساب.');
  return{
    left:txList(leftEntries),
    right:txList(rightEntries),
    matches:matches,
    unmatched_left:leftEntries.filter(function(e){return !e.used}).map(function(e){return e._localTx}),
    unmatched_right:rightEntries.filter(function(e){return !e.used}).map(function(e){return e._localTx}),
    warnings:warn,
    controls:{left:control(leftEntries),right:control(rightEntries)},
    notes:['تمت القراءة والمطابقة محلياً داخل المتصفح. لم يُرسل محتوى الملف إلى مزوّد ذكاء اصطناعي.'],
    truncated:false,
    model:'محرك المطابقة المحلي',
    local:true,
    sources:{left:leftSource&&leftSource.name||'',right:singleLedger?(leftSource&&leftSource.name||'الكشف نفسه'):rightSource&&rightSource.name||''}
  };
};

/* اعتماد/إلغاء اعتماد المطابقات الاستدلالية. لا تعتمد تلقائياً. */
RC.approve=function(res,p,yes){if(!p||p.rejected||p.conf!=='maybe')return false;p.approved=!!yes;return true};
/* رفض المرشح نهائياً وإعادة حركاته إلى قائمة غير المصفى. */
RC.reject=function(res,p){p.rejected=true;p.approved=false;p.L.concat(p.R).forEach(function(e){e.used=false;e.pair=null});p.L=[];p.R=[]};

RC.colL=function(n){var s='';while(n>0){var m=(n-1)%26;s=String.fromCharCode(65+m)+s;n=Math.floor((n-1)/26)}return s};

/* ============================================================
   بناء الخلاصة + غير المصفى + حسب الفاتورة + ملخص العملات
   ============================================================ */
RC.grid=function(res,o){
  var mid=o.mode==='mid',same=!!o.same,tolC=Math.round((o.tol||0)*100),invC=o.inv==='c';
  var iN=invC?'دائن':'مدين',sN=invC?'مدين':'دائن';
  var S=mid?{ok:'مطابق برقم الفاتورة',amt:'مطابق بالمبلغ فقط (مُعتمد)',combo:'مطابق تجميعي (مُعتمد)',review:'مرشح للمطابقة — بانتظار الاعتماد',diff:'فرق في المبلغ',l:iN+' بلا تصفية',r:'تصفية بلا '+iN}
           :{ok:'مطابق برقم الفاتورة',amt:'مطابق بالمبلغ فقط (مُعتمد)',combo:'مطابق تجميعي (مُعتمد)',review:'مرشح للمطابقة — بانتظار الاعتماد',diff:'فرق في المبلغ',l:'غير موجود في الملف الثاني',r:'غير موجود في الملف الأول'};
  function sL(e){return e.dir==='d'?e.c:-e.c}
  function sR(e){return(same?e.dir==='d':e.dir==='c')?e.c:-e.c}
  var cols=[];function C(id,t,g,w,ty){cols.push({id:id,t:t,g:g,w:w,ty:ty||''})}
  var hasCur=res.L.concat(res.R).some(function(e){return e.cur});
  C('n','م',0,6);if(hasCur)C('cur','العملة',0,9);
  C('Ld','التاريخ',1,12,'date');C('Ln','رقم المستند',1,14);C('Lt','البيان',1,46);
  if(mid)C('La',iN,1,16,'amt');else{C('Lm','مدين',1,16,'amt');C('Lc','دائن',1,16,'amt')}
  C('Rd','التاريخ',2,12,'date');C('Rn','رقم المستند',2,14);C('Rt','البيان',2,46);
  if(mid)C('Ra',sN,2,16,'amt');else{C('Rm','مدين',2,16,'amt');C('Rc','دائن',2,16,'amt')}
  if(mid)C('Dm','الفارق',3,16,'diff');else{C('Dm','مدين',3,15,'diff');C('Dc','دائن',3,15,'diff')}
  C('st','الحالة',3,28);C('nt','ملاحظة',4,52);
  var ix={};cols.forEach(function(c,i){ix[c.id]=i});
  function A(id){return RC.colL(ix[id]+1)}
  res.pairs.forEach(function(p){p.done=false});
  var items=[];
  res.L.forEach(function(l){var p=l.pair;if(!p){items.push({L:[l],R:[],p:null});return}if(p.done)return;p.done=true;items.push({L:p.L,R:p.R,p:p})});
  res.R.forEach(function(r){if(!r.pair)items.push({L:[],R:[r],p:null})});
  var rows=[],first0=3,tot={},stats={},open=[],review=[],curS={};
  [S.ok,S.amt,S.combo,S.review,S.diff,S.l,S.r].forEach(function(s){stats[s]=0});
  function addTot(id,c){tot[id]=(tot[id]||0)+c}
  function CS(c){c=c||'—';return curS[c]||(curS[c]={cur:c,L:0,R:0,openL:0,openR:0,fifo:0,n:0})}
  items.forEach(function(it,k){
    var cnt=Math.max(it.L.length,it.R.length,1),first=first0+rows.length,last=first+cnt-1,p=it.p,sLd=0,sLc=0,sRd=0,sRc=0;
    it.L.forEach(function(e){if(e.dir==='d')sLd+=e.c;else sLc+=e.c});
    it.R.forEach(function(e){if(e.dir==='d')sRd+=e.c;else sRc+=e.c});
    var dm=same?sLd-sRd:sLd-sRc,dc=same?sLc-sRc:sLc-sRd,zero=Math.abs(dm)<=tolC&&(mid||Math.abs(dc)<=tolC),st,okLabel,reviewPending=!!(p&&p.conf==='maybe'&&!p.approved);
    if(!p)st=it.L.length?S.l:S.r;
    else{okLabel=(p.kind==='amount')?S.amt:(p.kind==='combo'||p.kind==='resid')?S.combo:S.ok;st=reviewPending?S.review:(zero?okLabel:S.diff)}
    it.st=st;it.dm=dm;it.dc=dc;stats[st]++;
    var cu=(it.L[0]&&it.L[0].cur)||(it.R[0]&&it.R[0].cur)||'';
    var cs=CS(cu);cs.n++;it.L.forEach(function(e){cs.L+=sL(e)});it.R.forEach(function(e){cs.R+=sR(e)});
    if(st===S.review){
      /* المرشح غير المعتمد لا يُعامل كتصفية: يبقى إجمالي الطرفين ضمن المبالغ قيد المطابقة */
      cs.openL+=sum(it.L,sL);cs.openR+=sum(it.R,sR);
      review.push({it:it,p:p,k:k+1,cur:cu,st:st,rem:sum(it.L,sL)-sum(it.R,sR)});
    }else if(!p||st===S.diff){
      if(!p){if(it.L.length){cs.openL+=sum(it.L,sL)}else cs.openR+=sum(it.R,sR)}
      else{var net=sum(it.L,sL)-sum(it.R,sR);if(net>0)cs.openL+=net;else cs.openR+=-net}
      open.push({it:it,k:k+1,cur:cu,st:st,rem:!p?(it.L.length?sum(it.L,sL):sum(it.R,sR)):(sum(it.L,sL)-sum(it.R,sR)),basis:p?p.basis:''})}
    function rg(id){return cnt>1?'SUM('+A(id)+first+':'+A(id)+last+')':A(id)+first}
    for(var q=0;q<cnt;q++){
      var row=new Array(cols.length).fill(null),l=it.L[q],r=it.R[q];
      var set=function(id,v){row[ix[id]]=v};
      if(q===0)set('n',k+1);
      if(hasCur)set('cur',(l&&l.cur)||(r&&r.cur)||null);
      if(l){set('Ld',l.date);set('Ln',l.doc||l.ref||null);set('Lt',l.desc||null);var lid=mid?'La':(l.dir==='d'?'Lm':'Lc');set(lid,l.c/100);addTot(lid,l.c)}
      if(r){set('Rd',r.date);set('Rn',r.doc||r.ref||null);set('Rt',r.desc||null);var rid=mid?'Ra':(r.dir==='d'?'Rm':'Rc');set(rid,r.c/100);addTot(rid,r.c)}
      if(q===0){
        if(mid){set('Dm',{f:'ROUND('+rg('La')+'-'+rg('Ra')+',2)',r:dm/100});addTot('Dm',dm)}
        else if(same){set('Dm',{f:'ROUND('+rg('Lm')+'-'+rg('Rm')+',2)',r:dm/100});set('Dc',{f:'ROUND('+rg('Lc')+'-'+rg('Rc')+',2)',r:dc/100});addTot('Dm',dm);addTot('Dc',dc)}
        else{set('Dm',{f:'ROUND('+rg('Lm')+'-'+rg('Rc')+',2)',r:dm/100});set('Dc',{f:'ROUND('+rg('Lc')+'-'+rg('Rm')+',2)',r:dc/100});addTot('Dm',dm);addTot('Dc',dc)}
        if(p){if(st===S.review)set('st',S.review);else{var cond=mid?'ABS('+A('Dm')+first+')<='+(tolC/100):'AND(ABS('+A('Dm')+first+')<='+(tolC/100)+',ABS('+A('Dc')+first+')<='+(tolC/100)+')';
          set('st',{f:'IF('+cond+',"'+okLabel+'","'+S.diff+'")',r:st})}set('nt',p.basis)}
        else set('st',st)}
      else if(p){set('st',{f:A('st')+first,r:st})}
      rows.push(row)}});
  var last=Math.max(first0,first0+rows.length-1),sums=[];
  if(rows.length)cols.forEach(function(c,i){if(c.ty==='amt'||c.ty==='diff')sums.push({i:i,f:'SUBTOTAL(9,'+RC.colL(i+1)+first0+':'+RC.colL(i+1)+last+')',r:(tot[c.id]||0)/100})});

  /* التصفية بالأقدم (تقديرية): تغطية الفواتير غير المصفاة بالتصفيات غير المنسوبة */
  if(mid&&o.fifo){
    var byC={};
    open.forEach(function(x){if(!x.it.p){var c=x.cur||'';(byC[c]=byC[c]||{d:[],pool:0});if(x.it.L.length)x.it.L.forEach(function(e){byC[c].d.push(e)});else x.it.R.forEach(function(e){byC[c].pool+=e.c})}});
    Object.keys(byC).forEach(function(c){var b=byC[c],pool=b.pool;
      b.d.sort(function(x,y){return(x.date&&y.date?x.date-y.date:0)||x.r-y.r});
      b.d.forEach(function(e){var cv=Math.min(pool,e.c);e.fifo=cv;pool-=cv;CS(c).fifo+=cv});b.left=pool;CS(c).fifoLeft=pool})}

  /* حسب الفاتورة (للحساب الوسيط) */
  var ledger=[];
  if(mid){
    var pk=function(e){var b=null,bw=0;e.k.forEach(function(k){if(e.t[k]>bw){bw=e.t[k];b=k}});return b};
    var grp={},ord=[],inL=new Set(res.L);
    function addG(key,nm,e,side){var G=grp[key];if(!G){G=grp[key]={key:key,nm:nm,cur:e.cur||'',L:[],R:[],dates:[],pr:0};ord.push(key)}G[side].push(e);if(e.date)G.dates.push(e.date)}
    res.L.concat(res.R).forEach(function(e){
      var side=inL.has(e)?'L':'R',nm,key;
      if(e.pair){var m=e.pair.L.concat(e.pair.R),kk=null;m.forEach(function(x){if(!kk)kk=pk(x)});nm=kk||('#'+e.pair.id)}
      else{nm=pk(e)||''}
      key=(e.cur||'')+'\u0000'+nm;
      addG(key,nm,e,side)});
    ord.forEach(function(key){var G=grp[key],l=sum(G.L,sL),r=sum(G.R,sR),rem=l-r,nm=G.nm,stt;
      if(!nm)nm='(بدون رقم فاتورة)';else if(nm[0]==='#')nm='(مطابقة بالمبلغ)';
      if(Math.abs(rem)<=tolC)stt=(G.L.length&&G.R.length)?'مصفاة بالكامل':'صافي صفر';else if(rem>0)stt=G.R.length?'تصفية جزئية':'غير مصفاة';else stt='تصفية أكبر من الفاتورة';
      var dt=G.dates.slice().sort(function(a,b){return a-b});
      ledger.push({key:nm,cur:G.cur,n:G.L.length+G.R.length,l:l,r:r,rem:rem,st:stt,d0:dt[0]||null,d1:dt[dt.length-1]||null})});
    ledger.sort(function(a,b){return Math.abs(b.rem)-Math.abs(a.rem)})}

  var titles=o.titles||{};
  return{cols:cols,rows:rows,sums:sums,stats:stats,S:S,mid:mid,same:same,invC:invC,fifoOn:!!(mid&&o.fifo),items:items.length,itemList:items,first:first0,last:last,open:open,review:review,cur:curS,ledger:ledger,tolC:tolC,
    titles:{0:'',1:titles.L||'',2:titles.R||'',3:'الفارق'},fz:hasCur?2:1}};

/* ---------- تجميع تحذيرات القراءة من كل الملفات ---------- */
RC.warnings=function(files,names){var out=[];files.forEach(function(x,i){if(!x)return;x.warn.forEach(function(w){out.push({file:names[i]||('ملف '+(i+1)),row:w.r,kind:w.k,text:w.t})})});return out};
RC.KIND={unread:'مبلغ غير مقروء',skip:'تجاهل (رصيد/مجموع)',date:'تاريخ غير مقروء',dup:'تكرار محتمل',tot:'مجموع غير متطابق',bal:'رصيد غير متّسق'};

/* ============================================================
   كتابة ملف Excel (ExcelJS بتنسيق كامل، أو SheetJS كبديل)
   ============================================================ */
RC.DIFF='#,##0.00_ ;[Red]\\-#,##0.00\\ ';
RC.write=async function(gd,extra){
  var ok=true;try{await g.TG.lib('exc')}catch(e){ok=false}
  if(!ok||typeof ExcelJS==='undefined')return RC.writeLite(gd,extra);
  extra=extra||{};
  var sg=(C['توقيع ملفات Excel']||'').trim(),wb=new ExcelJS.Workbook();if(sg){wb.creator=sg;wb.company=sg}
  var F={name:'Arial',size:11},FB={name:'Arial',size:11,bold:true},th={style:'thin'},BD={top:th,left:th,bottom:th,right:th},FILL={0:'FFFFC000',1:'FFFFFFCC',2:'FFFFFFCC',3:'FFFFEB9C'};
  function fill(c,a){c.fill={type:'pattern',pattern:'solid',fgColor:{argb:a}}}
  var ws=wb.addWorksheet('الخلاصة',{views:[{rightToLeft:true,state:'frozen',xSplit:gd.fz,ySplit:2}]});
  gd.cols.forEach(function(c,i){ws.getColumn(i+1).width=c.w;
    var h=ws.getCell(1,i+1);h.font=FB;h.alignment={horizontal:'centerContinuous',vertical:'middle'};
    if(FILL[c.g]){fill(h,FILL[c.g]);h.border=BD}
    if(i===0||gd.cols[i-1].g!==c.g)h.value=gd.titles[c.g]||'';
    var s=ws.getCell(2,i+1);s.value=c.t;s.font=FB;s.alignment={horizontal:'center',vertical:'middle'};if(c.g===0)fill(s,'FFFFC000')});
  gd.rows.forEach(function(row,ri){var rn=gd.first+ri;
    row.forEach(function(v,ci){if(v===null||v===undefined||v==='')return;var c=ws.getCell(rn,ci+1),col=gd.cols[ci];c.font=F;
      if(v&&typeof v==='object'&&!(v instanceof Date)&&v.f!==undefined)c.value={formula:v.f,result:v.r};else c.value=v;
      if(col.ty==='date')c.numFmt='yyyy/mm/dd';else if(col.ty==='amt')c.numFmt='#,##0.00';else if(col.ty==='diff')c.numFmt=RC.DIFF;
      if(col.id==='n'||col.id==='cur'||col.id==='st')c.alignment={horizontal:'center'}})});
  var tr=gd.last+1;gd.sums.forEach(function(s){var c=ws.getCell(tr,s.i+1);c.value={formula:s.f,result:s.r};c.font=FB;c.numFmt=gd.cols[s.i].ty==='diff'?RC.DIFF:'#,##0.00'});
  ws.autoFilter={from:{row:2,column:1},to:{row:Math.max(gd.last,2),column:gd.cols.length}};
  var sl=RC.colL(gd.cols.findIndex(function(c){return c.id==='st'})+1);
  ws.addConditionalFormatting({ref:sl+gd.first+':'+sl+Math.max(gd.last,gd.first),rules:[[gd.S.ok,'FF1D4799'],[gd.S.amt,'FFC55A11'],[gd.S.combo,'FFC55A11'],[gd.S.diff,'FFE3202A'],[gd.S.l,'FF8A3033'],[gd.S.r,'FF8A3033']].map(function(x){return{type:'cellIs',operator:'equal',formulae:['"'+x[0]+'"'],style:{font:{bold:true,color:{argb:x[1]}}}}})});

  /* بسيط: جدول بعناوين وصفوف قيم */
  function simple(name,heads,widths,data,fmts){
    var w=wb.addWorksheet(name,{views:[{rightToLeft:true,state:'frozen',ySplit:1}]});
    heads.forEach(function(h,i){w.getColumn(i+1).width=widths[i]||14;var c=w.getCell(1,i+1);c.value=h;c.font=FB;c.alignment={horizontal:'center',vertical:'middle'};fill(c,'FFFFC000');c.border=BD});
    data.forEach(function(r,ri){r.forEach(function(v,ci){if(v===null||v===undefined||v==='')return;var c=w.getCell(ri+2,ci+1);c.font=F;c.value=v;if(fmts&&fmts[ci])c.numFmt=fmts[ci]})});
    if(data.length)w.autoFilter={from:{row:1,column:1},to:{row:data.length+1,column:heads.length}};
    return w}
  var mid=gd.mid,money='#,##0.00';
  /* غير المصفى */
  var od=[],OPEN_H=['م','العملة','الحالة','التاريخ','المستند','البيان','المصدر',(mid&&gd.invC)?'دائن':'مدين',(mid&&gd.invC)?'مدين':'دائن','المتبقي من البند','ملاحظة'];
  if(mid&&gd.fifoOn)OPEN_H=OPEN_H.concat(['يُغطّى بالأقدم (تقديري)','المتبقي بعد الأقدم']);
  gd.open.forEach(function(x){var it=x.it,ents=it.L.concat(it.R);
    ents.forEach(function(e,q){
      var isL=it.L.indexOf(e)>=0,row=[q===0?x.k:null,e.cur||null,q===0?x.st:null,e.date,e.doc||e.ref||null,e.desc||null,(extra.names&&extra.names[e.f]||('ملف '+(e.f+1)))+' / صف '+e.r,
        e.dir==='d'?e.c/100:null,e.dir==='c'?e.c/100:null,q===0?x.rem/100:null,q===0?x.basis||null:null];
      if(mid&&gd.fifoOn){row.push(isL&&!it.p?e.fifo/100:null);row.push(isL&&!it.p?(e.c-e.fifo)/100:null)}
      od.push(row)})});
  var wo=simple('غير المصفى',OPEN_H,[6,9,24,12,14,46,22,15,15,18,40,18,18],od,[null,null,null,'yyyy/mm/dd',null,null,null,money,money,RC.DIFF,null,money,money]);
  if(od.length){var tr2=od.length+2;[8,9,10].forEach(function(ci){var c=wo.getCell(tr2,ci);c.value={formula:'SUBTOTAL(9,'+RC.colL(ci)+'2:'+RC.colL(ci)+(od.length+1)+')'};c.font=FB;c.numFmt=ci===10?RC.DIFF:money})}
  /* حسب الفاتورة */
  if(mid&&gd.ledger.length)simple('حسب الفاتورة',['رقم الفاتورة','العملة','عدد الحركات',gd.cols.filter(function(c){return c.id==='La'})[0].t,gd.cols.filter(function(c){return c.id==='Ra'})[0].t,'المتبقي','الحالة','أقدم تاريخ','آخر تاريخ'],[20,9,12,16,16,16,22,13,13],
    gd.ledger.map(function(r){return[r.key,r.cur||null,r.n,r.l/100,r.r/100,r.rem/100,r.st,r.d0,r.d1]}),[null,null,null,money,money,RC.DIFF,null,'yyyy/mm/dd','yyyy/mm/dd']);
  /* ملخص العملات + إحصاء */
  var cs=Object.keys(gd.cur).map(function(k){var c=gd.cur[k];return[c.cur,c.L/100,c.R/100,c.openL/100,c.openR/100,(c.openL-c.openR)/100].concat(mid&&gd.fifoOn?[c.fifo/100]:[])});
  var CH=['العملة',mid?'إجمالي الفواتير':'إجمالي الملف الأول',mid?'إجمالي التصفيات':'إجمالي الملف الثاني','المتبقي بلا مقابل (الأول)','المتبقي بلا مقابل (الثاني)','الصافي غير المصفى'].concat(mid&&gd.fifoOn?['مغطّى بالأقدم (تقديري)']:[]);
  var w2=simple('ملخص',CH,[14,20,20,22,22,20,22],cs,[null,money,money,money,money,RC.DIFF,money]);
  var r0=cs.length+4;w2.getCell(r0,1).value='الحالة';w2.getCell(r0,2).value='عدد البنود';w2.getCell(r0,1).font=FB;w2.getCell(r0,2).font=FB;
  Object.keys(gd.stats).forEach(function(k,i){w2.getCell(r0+1+i,1).value=k;w2.getCell(r0+1+i,2).value=gd.stats[k]});
  var nn=Object.keys(gd.stats).length+r0+1;w2.getCell(nn,1).value='الإجمالي';w2.getCell(nn,1).font=FB;w2.getCell(nn,2).value={formula:'SUM(B'+(r0+1)+':B'+(nn-1)+')',result:gd.items};w2.getCell(nn,2).font=FB;
  /* المرشحات الاستدلالية: تُسجّل منفصلة ولا تُعامل كتصفية معتمدة */
  if(gd.review&&gd.review.length){
    function totalSide(es){return sum(es,function(e){return e.c})/100}
    function sideText(es){return es.map(function(e){return (e.doc||e.ref||'بدون رقم')+' — '+RC.fmtDate(e.date)+' — '+String(e.desc||'').slice(0,90)+' — صف '+e.r}).join(' | ')}
    function sideSource(es){return es.map(function(e){return (extra.names&&extra.names[e.f])||('ملف '+(e.f+1))}).filter(function(v,i,a){return a.indexOf(v)===i}).join('، ')}
    simple('مرشحات للمراجعة',['م','العملة','نوع الاقتراح','المبلغ في الطرف الأول','المبلغ في الطرف الثاني','المستندات في الطرف الأول','المستندات في الطرف الثاني','مصدر الطرف الأول','مصدر الطرف الثاني','سبب الاقتراح'],[7,10,20,18,18,54,54,24,24,70],
      gd.review.map(function(x){return[x.p.id,x.cur||'',x.p.kind,totalSide(x.it.L),totalSide(x.it.R),sideText(x.it.L),sideText(x.it.R),sideSource(x.it.L),sideSource(x.it.R),x.p.basis]}),[null,null,null,money,money]);
  }
  /* تحذيرات القراءة */
  if(extra.warn&&extra.warn.length)simple('تحذيرات القراءة',['الملف','الصف','النوع','التفصيل'],[28,8,22,90],extra.warn.map(function(w){return[w.file,w.row,RC.KIND[w.kind]||w.kind,w.text]}));
  var buf=await wb.xlsx.writeBuffer();
  g.TG.dl(new Blob([buf],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),extra.fileName||'الخلاصة.xlsx')};

RC.writeLite=async function(gd,extra){
  await g.TG.lib('xlsx');extra=extra||{};var money='#,##0.00';
  function put(ws,r,c,v,ty){var a=XLSX.utils.encode_cell({r:r,c:c}),x;
    if(v&&typeof v==='object'&&!(v instanceof Date)&&v.f!==undefined)x={t:typeof v.r==='number'?'n':'s',v:v.r,f:v.f};
    else if(v instanceof Date)x={t:'n',v:Math.round((v.getTime()-Date.UTC(1899,11,30))/864e5),z:'yyyy/mm/dd'};
    else if(typeof v==='number')x={t:'n',v:v};else x={t:'s',v:String(v)};
    if(ty==='amt'||ty==='diff'||ty==='m')x.z=money;ws[a]=x}
  var ws={},ref={s:{r:0,c:0},e:{r:gd.last,c:gd.cols.length-1}};
  gd.cols.forEach(function(c,i){if(i===0||gd.cols[i-1].g!==c.g)put(ws,0,i,gd.titles[c.g]||' ');put(ws,1,i,c.t)});
  gd.rows.forEach(function(row,ri){row.forEach(function(v,ci){if(v===null||v===undefined||v==='')return;put(ws,gd.first-1+ri,ci,v,gd.cols[ci].ty)})});
  gd.sums.forEach(function(s){put(ws,gd.last,s.i,{f:s.f,r:s.r},'amt')});
  ws['!ref']=XLSX.utils.encode_range(ref);ws['!cols']=gd.cols.map(function(c){return{wch:c.w}});
  var wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'الخلاصة');
  var rows=[['الحالة','المبلغ المتبقي','العملة','التاريخ','المستند','البيان']];
  gd.open.forEach(function(x){x.it.L.concat(x.it.R).forEach(function(e,q){rows.push([x.st,q===0?x.rem/100:'',e.cur||'',RC.fmtDate(e.date),e.doc||e.ref||'',e.desc||''])})});
  XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(rows),'غير المصفى');
  if(gd.review&&gd.review.length){
    var reviewRows=[['م','العملة','نوع الاقتراح','مبلغ الطرف الأول','مبلغ الطرف الثاني','تفاصيل الطرف الأول','تفاصيل الطرف الثاني','سبب الاقتراح']];
    gd.review.forEach(function(x){
      function detail(es){return es.map(function(e){return(e.doc||e.ref||'بدون رقم')+' — '+RC.fmtDate(e.date)+' — '+String(e.desc||'').slice(0,80)+' — صف '+e.r}).join(' | ')}
      reviewRows.push([x.p.id,x.cur||'',x.p.kind,sum(x.it.L,function(e){return e.c})/100,sum(x.it.R,function(e){return e.c})/100,detail(x.it.L),detail(x.it.R),x.p.basis]);
    });
    XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(reviewRows),'مرشحات للمراجعة');
  }
  if(extra.warn&&extra.warn.length)XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([['الملف','الصف','النوع','التفصيل']].concat(extra.warn.map(function(w){return[w.file,w.row,RC.KIND[w.kind]||w.kind,w.text]}))),'تحذيرات القراءة');
  wb.Workbook={Views:[{RTL:true}]};
  XLSX.writeFile(wb,extra.fileName||'الخلاصة.xlsx')};
g.RC=RC;
if(typeof module!=='undefined'&&module.exports)module.exports=RC;
})(typeof window!=='undefined'?window:globalThis);
