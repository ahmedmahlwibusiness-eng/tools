/* محرك مطابقة الحسابات (منسوخ حرفياً من القالب) */
(function(g){'use strict';
var C=g.TGC||{},PX=g.PX;
/* ---------- محرك المطابقة بين الحسابات ---------- */
var RC={
 amt:function(v){
  if(typeof v==='number')return isFinite(v)?v:null;
  if(v==null||v instanceof Date)return null;
  var s=PX.norm(String(v)).replace(/[‎‏‪-‮ \s]/g,''),neg=false;
  if(!s)return null;
  if(/^\(.*\)$/.test(s)){neg=true;s=s.slice(1,-1)}
  if(/[-−–]$/.test(s)){neg=!neg;s=s.slice(0,-1)}
  if(/^[-−–]/.test(s)){neg=!neg;s=s.slice(1)}
  s=s.replace(/^[A-Za-z؀-ۿ$€£]+|[A-Za-z؀-ۿ$€£]+$/g,'');
  if(!/^(\d{1,3}(,\d{3})+|\d+)(\.\d+)?$|^\.\d+$/.test(s))return null;
  var x=parseFloat(s.replace(/,/g,''));return neg?-x:x},
 cents:function(v){return Math.round(Math.abs(v)*100+1e-7)},
 date:function(v){
  function U(y,m,d){var t=new Date(Date.UTC(y,m-1,d));return t.getUTCMonth()===m-1?t:null}
  if(v instanceof Date)return isNaN(v)?null:new Date(Date.UTC(v.getFullYear(),v.getMonth(),v.getDate()));
  if(typeof v==='number')return v>20000&&v<80000?new Date(Date.UTC(1899,11,30)+Math.floor(v)*864e5):null;
  var s=PX.norm(String(v==null?'':v)).replace(PX.BC,'').trim(),m;
  if((m=s.match(/^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})/)))return U(+m[1],+m[2],+m[3]);
  if((m=s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/))){var a=+m[1],b=+m[2],y=+m[3];if(y<100)y+=2000;return b>12&&a<=12?U(y,a,b):U(y,b,a)}
  return null},
 cur:function(v){var s=String(v==null?'':v).trim();if(!s)return'';
  if(/سعود|SAR/i.test(s))return'SAR';if(/يمن|YER/i.test(s))return'YER';if(/دولار|USD/i.test(s))return'USD';if(/درهم|AED/i.test(s))return'AED';return s.toUpperCase()},
 /* استخراج أرقام الفواتير والمراجع من النص (out: رمز -> وزن) */
 keys:function(txt,isCol,out){
  var s=PX.norm(String(txt==null?'':txt)).replace(PX.BC,' ').replace(/ـ/g,'');
  s=s.replace(/\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}|\d{4}[\/\-.]\d{1,2}[\/\-.]\d{1,2}/g,' ').replace(/\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+\.\d+/g,' ');
  var bo={};
  s.replace(/(?:فاتور[ةه]?|رقم|سند|مستند|قيد|invoice|\binv|\bno\.?|\bref|#)\s*[:.\-]?\s*([A-Za-z]{0,8}[-\/]?\d+(?:[-\/]\d+)*)/gi,function(_,t){t=t.toUpperCase().replace(/\s+/g,'');bo[/^\d+$/.test(t)?t.replace(/^0+(?=\d)/,''):t]=1;return _});
  function add(t,col){
   t=t.toUpperCase().replace(/\s+/g,'');var dig=/^\d+$/.test(t);
   if(dig){t=t.replace(/^0+(?=\d)/,'');
    if(t.length>12)return;
    if(/^7\d{8}$/.test(t)||(/^(00)?967/.test(t)&&t.length>=11))return;
    if(t.length===4&&+t>=1990&&+t<=2100)return;
    if(t.length<(col?1:3))return}
   else if(t.length<3)return;
   var w=(col?2:1)+(t.length>=5?1:0)+((/[A-Z]/.test(t)&&/\d/.test(t))?1:0)+(bo[t]?1:0);
   if(!out[t]||out[t]<w)out[t]=w}
  var codes=/[A-Za-z]{1,8}[-\/]?\d{2,}(?:[-\/]\d+)*|\d{2,}[-\/]\d+(?:[-\/]\d+)*/g;
  (s.match(codes)||[]).forEach(function(t){add(t,isCol);if(/[A-Za-z]/.test(t)){var dg=t.replace(/\D/g,'').replace(/^0+/,'');if(dg.length>=4)add(dg,isCol)}});
  (s.replace(codes,' ').match(/\d+/g)||[]).forEach(function(t){add(t,isCol)})},
 /* اكتشاف صف العناوين وربط الأعمدة */
 H:{debit:/مدين|debit|\bdr\b/i,credit:/دائن|credit|\bcr\b/i,date:/تاريخ|\bdate\b/i,
  desc:/بيان|وصف|شرح|تفاصيل|description|narration|particulars/i,
  doc:/رقم\s*(ال)?(مستند|فاتور|قيد|سند|حركة|وثيق)|فاتور|invoice|voucher|^\s*(ال)?(مستند|سند|قيد)\s*$|doc\.?\s*no/i,
  ref:/مرجع|reference|\bref\b/i,cur:/عمل[ةه]|currency|\bcur\b/i,amount:/^\s*(ال)?مبلغ\s*$|^\s*amount\s*$/i},
 ORD:['debit','credit','date','desc','doc','ref','cur','amount'],
 blank:function(){return{date:-1,doc:-1,ref:-1,desc:-1,debit:-1,credit:-1,amount:-1,cur:-1}},
 mapHead:function(t){var mp={};
  t.forEach(function(h,j){if(!h)return;for(var q=0;q<RC.ORD.length;q++){var f=RC.ORD[q];if(mp[f]==null&&RC.H[f].test(h)){mp[f]=j;return}}});
  if(mp.debit!=null||mp.credit!=null)delete mp.amount;return mp},
 detect:function(rows){
  var best={s:-1,i:0,span:1,mp:{},t:[]},lim=Math.min(rows.length,80);
  function texts(i,span){var t=[];for(var k=0;k<span&&i+k<rows.length;k++)(rows[i+k]||[]).forEach(function(c,j){if(typeof c==='string'&&c.trim())t[j]=((t[j]||'')+' '+c).trim()});return t}
  for(var i=0;i<lim;i++)for(var span=1;span<=2;span++){var t=texts(i,span),mp=RC.mapHead(t),s=Object.keys(mp).length+((mp.debit!=null||mp.credit!=null)?2:0);if(s>best.s)best={s:s,i:i,span:span,mp:mp,t:t}}
  if(best.s<3)return{start:0,map:RC.blank(),heads:[]};
  var m=RC.blank();for(var k in best.mp)m[k]=best.mp[k];
  return{start:best.i+best.span,map:m,heads:best.t}},
 /* تحويل صفوف الملف إلى حركات */
 extract:function(f,fi,o){
  var m=f.map,out=[],rows=f.rows;
  function cell(r,c){return c>=0&&r[c]!=null?r[c]:''}
  for(var i=f.start;i<rows.length;i++){var r=rows[i];if(!r)continue;
   var date=RC.date(cell(r,m.date)),doc=String(cell(r,m.doc)).trim(),ref=String(cell(r,m.ref)).trim(),desc=String(cell(r,m.desc)).trim(),cur=RC.cur(cell(r,m.cur)),
   deb=RC.amt(cell(r,m.debit)),cre=RC.amt(cell(r,m.credit)),am=(m.debit<0&&m.credit<0)?RC.amt(cell(r,m.amount)):null;
   if(deb==null&&cre==null&&am==null)continue;
   var all=r.filter(function(c){return typeof c==='string'}).join(' ');
   if(o.skip&&(/رصيد\s*(افتتاحي|سابق|مرحل|اول|أول|الافتتاح)|opening\s*balance|brought\s*forward/i.test(all)||(!date&&!doc&&/إجمالي|اجمالي|الاجمالي|مجموع|المجموع|الرصيد|\btotal\b/i.test(all))))continue;
   var keys={};RC.keys(desc,false,keys);RC.keys(doc,true,keys);RC.keys(ref,true,keys);
   var push=function(dir,v){var c=RC.cents(v);if(!c)return;out.push({f:fi,r:i+1,date:date,doc:doc,ref:ref,desc:desc,cur:cur,dir:dir,c:c,t:keys})};
   if(deb!=null&&deb!==0)push(deb>0?'d':'c',deb);
   if(cre!=null&&cre!==0)push(cre>0?'c':'d',cre);
   if(am!=null&&am!==0)push(am>0?'d':'c',am)}
  return out},
 /* المطابقة: يقابل كل مدين في L دائناً في R (والعكس) */
 match:function(L,R,o){
  var tolC=Math.round((o.tol||0)*100),win=o.win,df={},pairs=[];
  [L,R].forEach(function(a){a.forEach(function(e){Object.keys(e.t).forEach(function(k){df[k]=(df[k]||0)+1})})});
  function prep(e,i){e.i=i;e.used=false;e.pair=null;e.k=Object.keys(e.t).filter(function(k){return df[k]<=20})}
  L.forEach(prep);R.forEach(prep);
  function share(l,r){var s=0;for(var i=0;i<l.k.length;i++){var k=l.k[i];if(r.t[k]!==undefined&&df[k]<=20)s+=Math.max(l.t[k],r.t[k])}return s}
  function curOk(l,r){return !l.cur||!r.cur||l.cur===r.cur}
  function dd(l,r){return l.date&&r.date?Math.abs(l.date-r.date):1e15}
  function link(ls,rs,kind,basis){var p={L:ls,R:rs,kind:kind,basis:basis,done:false};ls.forEach(function(e){e.used=true;e.pair=p});rs.forEach(function(e){e.used=true;e.pair=p});pairs.push(p)}
  var Rby={};R.forEach(function(r){(Rby[r.c]=Rby[r.c]||[]).push(r)});
  function cand(l){var out=[];for(var d=-tolC;d<=tolC;d++){var a=Rby[l.c+d];if(a)for(var i=0;i<a.length;i++){var r=a[i];if(!r.used&&r.dir!==l.dir&&curOk(l,r))out.push(r)}}return out}
  /* 1) رقم فاتورة مشترك + مبلغ مطابق */
  L.forEach(function(l){if(l.used)return;var best=null,bs=0,ba=0,bd=0;
   cand(l).forEach(function(r){var s=share(l,r);if(s<=0)return;var a=Math.abs(r.c-l.c),d=dd(l,r);
    if(s>bs||(s===bs&&(a<ba||(a===ba&&d<bd)))){best=r;bs=s;ba=a;bd=d}});
   if(best)link([l],[best],'exact',best.c===l.c?'رقم الفاتورة والمبلغ متطابقان':'رقم الفاتورة متطابق والمبلغ ضمن السماحية')});
  /* 2) مطابقة مجمعة: عدة حركات برقم فاتورة واحد يتساوى مجموعها */
  var iL={},iR={};
  function strong(e,k){return e.t[k]>=2}
  L.forEach(function(e){if(!e.used)e.k.forEach(function(k){if(strong(e,k))(iL[k]=iL[k]||[]).push(e)})});
  R.forEach(function(e){if(!e.used)e.k.forEach(function(k){if(strong(e,k))(iR[k]=iR[k]||[]).push(e)})});
  Object.keys(iL).forEach(function(k){
   var Ls=(iL[k]||[]).filter(function(e){return !e.used}),Rs=(iR[k]||[]).filter(function(e){return !e.used});
   if(!Ls.length||!Rs.length||(Ls.length===1&&Rs.length===1))return;
   var cs={};Ls.concat(Rs).forEach(function(e){if(e.cur)cs[e.cur]=1});if(Object.keys(cs).length>1)return;
   var sl=0,sr=0;Ls.forEach(function(e){sl+=e.dir==='d'?e.c:-e.c});Rs.forEach(function(e){sr+=e.dir==='c'?e.c:-e.c});
   if(sl!==0&&Math.abs(sl-sr)<=tolC)link(Ls,Rs,'group','مطابقة مجمعة: عدة حركات برقم '+k)});
  /* 3) رقم فاتورة مشترك لكن المبلغ مختلف => فرق */
  var tI={};R.forEach(function(r){if(!r.used)r.k.forEach(function(k){(tI[k]=tI[k]||[]).push(r)})});
  L.forEach(function(l){if(l.used)return;var best=null,bs=0,ba=0,seen={};
   l.k.forEach(function(k){(tI[k]||[]).forEach(function(r){if(r.used||seen[r.i]||r.dir===l.dir||!curOk(l,r))return;seen[r.i]=1;
    var s=share(l,r);if(s<2)return;var a=Math.abs(r.c-l.c);if(s>bs||(s===bs&&a<ba)){best=r;bs=s;ba=a}})});
   if(best)link([l],[best],'diff','رقم الفاتورة متطابق والمبلغ مختلف')});
  /* 4) مبلغ مطابق فقط (اختياري) ضمن نافذة تاريخ */
  if(win!=='off'){var maxD=win==='any'?1e15:(+win)*864e5;
   L.forEach(function(l){if(l.used)return;var best=null,bd=1e16,ba=1e16;
    cand(l).forEach(function(r){var d=dd(l,r);if(d>1e14){d=0}else if(d>maxD)return;var a=Math.abs(r.c-l.c);if(a<ba||(a===ba&&d<bd)){best=r;bd=d;ba=a}});
    if(best)link([l],[best],'amount','مطابقة بالمبلغ فقط (لا يوجد رقم فاتورة مشترك)')})}
  return{L:L,R:R,pairs:pairs}},
 colL:function(n){var s='';while(n>0){var m=(n-1)%26;s=String.fromCharCode(65+m)+s;n=Math.floor((n-1)/26)}return s},
 /* بناء جدول التقرير (الخلاصة) */
 grid:function(res,o){
  var mid=o.mode==='mid',cols=[],S=mid?{ok:'مطابق',amt:'مطابق بالمبلغ فقط',diff:'فرق في المبلغ',l:'مدين بلا تصفية',r:'تصفية بلا مدين'}:{ok:'مطابق',amt:'مطابق بالمبلغ فقط',diff:'فرق في المبلغ',l:'غير موجود في الملف الثاني',r:'غير موجود في الملف الأول'};
  function C(id,t,g,w,ty){cols.push({id:id,t:t,g:g,w:w,ty:ty||''})}
  C('n','م',0,6);if(o.cur)C('cur','العملة',0,9);
  C('Ld','التاريخ',1,12,'date');C('Ln','رقم المستند',1,14);C('Lt','البيان',1,46);
  if(mid)C('La','مدين',1,16,'amt');else{C('Lm','مدين',1,16,'amt');C('Lc','دائن',1,16,'amt')}
  C('Rd','التاريخ',2,12,'date');C('Rn','رقم المستند',2,14);C('Rt','البيان',2,46);
  if(mid)C('Ra','دائن',2,16,'amt');else{C('Rm','مدين',2,16,'amt');C('Rc','دائن',2,16,'amt')}
  if(mid)C('Dm','الفارق',3,16,'diff');else{C('Dm','مدين',3,15,'diff');C('Dc','دائن',3,15,'diff')}
  C('st','الحالة',3,28);C('nt','ملاحظة',4,52);
  var ix={};cols.forEach(function(c,i){ix[c.id]=i});
  function A(id){return RC.colL(ix[id]+1)}
  var items=[];
  res.L.forEach(function(l){var p=l.pair;if(!p){items.push({L:[l],R:[],p:null});return}if(p.done)return;p.done=true;items.push({L:p.L,R:p.R,p:p})});
  res.R.forEach(function(r){if(!r.pair)items.push({L:[],R:[r],p:null})});
  var rows=[],first0=3,tot={},stats={};
  [S.ok,S.amt,S.diff,S.l,S.r].forEach(function(s){stats[s]=0});
  function addTot(id,c){tot[id]=(tot[id]||0)+c}
  items.forEach(function(it,k){
   var cnt=Math.max(it.L.length,it.R.length,1),first=first0+rows.length,last=first+cnt-1,p=it.p,sLd=0,sLc=0,sRd=0,sRc=0;
   it.L.forEach(function(e){if(e.dir==='d')sLd+=e.c;else sLc+=e.c});
   it.R.forEach(function(e){if(e.dir==='d')sRd+=e.c;else sRc+=e.c});
   var dm=sLd-sRc,dc=sLc-sRd,zero=dm===0&&(mid||dc===0),st;
   if(!p)st=it.L.length?S.l:S.r;else st=zero?(p.kind==='amount'?S.amt:S.ok):S.diff;
   stats[st]++;
   function rg(id){return cnt>1?'SUM('+A(id)+first+':'+A(id)+last+')':A(id)+first}
   for(var q=0;q<cnt;q++){
    var row=new Array(cols.length).fill(null),l=it.L[q],r=it.R[q];
    function set(id,v){row[ix[id]]=v}
    if(q===0)set('n',k+1);
    if(o.cur)set('cur',(l&&l.cur)||(r&&r.cur)||null);
    if(l){set('Ld',l.date);set('Ln',l.doc||l.ref||null);set('Lt',l.desc||null);var lid=mid?'La':(l.dir==='d'?'Lm':'Lc');set(lid,l.c/100);addTot(lid,l.c)}
    if(r){set('Rd',r.date);set('Rn',r.doc||r.ref||null);set('Rt',r.desc||null);var rid=mid?'Ra':(r.dir==='d'?'Rm':'Rc');set(rid,r.c/100);addTot(rid,r.c)}
    if(q===0){
     if(mid){set('Dm',{f:'ROUND('+rg('La')+'-'+rg('Ra')+',2)',r:dm/100});addTot('Dm',dm)}
     else{set('Dm',{f:'ROUND('+rg('Lm')+'-'+rg('Rc')+',2)',r:dm/100});set('Dc',{f:'ROUND('+rg('Lc')+'-'+rg('Rm')+',2)',r:dc/100});addTot('Dm',dm);addTot('Dc',dc)}
     if(p){var ok=p.kind==='amount'?S.amt:S.ok,cond=mid?A('Dm')+first+'=0':'AND('+A('Dm')+first+'=0,'+A('Dc')+first+'=0)';
      set('st',{f:'IF('+cond+',"'+ok+'","'+S.diff+'")',r:st});set('nt',p.basis)}
     else set('st',st)}
    else if(p){set('st',{f:A('st')+first,r:st})}
    rows.push(row)}});
  var last=first0+rows.length-1,sums=[];
  cols.forEach(function(c,i){if(c.ty==='amt'||c.ty==='diff')sums.push({i:i,f:'SUBTOTAL(9,'+RC.colL(i+1)+first0+':'+RC.colL(i+1)+last+')',r:(tot[c.id]||0)/100})});
  var titles=o.titles||{};
  return{cols:cols,rows:rows,sums:sums,stats:stats,S:S,mid:mid,items:items.length,first:first0,last:last,titles:{0:'',1:titles.L||'',2:titles.R||'',3:'الفارق'},fz:o.cur?2:1}},
 /* كتابة الخلاصة: ExcelJS (بتنسيق كامل) أو SheetJS كبديل */
 DIFF:'#,##0.00_ ;[Red]\\-#,##0.00\\ ',
 write:async function(g){
  var ok=true;try{await lib('exc')}catch(e){ok=false}
  if(!ok||typeof ExcelJS==='undefined')return RC.writeLite(g);
  var sg=(C['توقيع ملفات Excel']||'').trim(),wb=new ExcelJS.Workbook();if(sg){wb.creator=sg;wb.company=sg}
  var ws=wb.addWorksheet('الخلاصة',{views:[{rightToLeft:true,state:'frozen',xSplit:g.fz,ySplit:2}]});
  var F={name:'Arial',size:11},FB={name:'Arial',size:11,bold:true},th={style:'thin'},BD={top:th,left:th,bottom:th,right:th},FILL={0:'FFFFC000',1:'FFFFFFCC',2:'FFFFFFCC',3:'FFFFEB9C'};
  function fill(c,a){c.fill={type:'pattern',pattern:'solid',fgColor:{argb:a}}}
  g.cols.forEach(function(c,i){ws.getColumn(i+1).width=c.w;
   var h=ws.getCell(1,i+1);h.font=FB;h.alignment={horizontal:'centerContinuous',vertical:'middle'};
   if(FILL[c.g]){fill(h,FILL[c.g]);h.border=BD}
   if(i===0||g.cols[i-1].g!==c.g)h.value=g.titles[c.g]||'';
   var s=ws.getCell(2,i+1);s.value=c.t;s.font=FB;s.alignment={horizontal:'center',vertical:'middle'};if(c.g===0)fill(s,'FFFFC000')});
  g.rows.forEach(function(row,ri){var rn=g.first+ri;
   row.forEach(function(v,ci){if(v===null||v===undefined||v==='')return;var c=ws.getCell(rn,ci+1),col=g.cols[ci];c.font=F;
    if(v&&typeof v==='object'&&v.f!==undefined)c.value={formula:v.f,result:v.r};else c.value=v;
    if(col.ty==='date')c.numFmt='yyyy/mm/dd';else if(col.ty==='amt')c.numFmt='#,##0.00';else if(col.ty==='diff')c.numFmt=RC.DIFF;
    if(col.id==='n'||col.id==='cur'||col.id==='st')c.alignment={horizontal:'center'}})});
  var tr=g.last+1;g.sums.forEach(function(s){var c=ws.getCell(tr,s.i+1);c.value={formula:s.f,result:s.r};c.font=FB;c.numFmt=g.cols[s.i].ty==='diff'?RC.DIFF:'#,##0.00'});
  ws.autoFilter={from:{row:2,column:1},to:{row:Math.max(g.last,2),column:g.cols.length}};
  var sl=RC.colL(g.cols.findIndex(function(c){return c.id==='st'})+1);
  ws.addConditionalFormatting({ref:sl+g.first+':'+sl+Math.max(g.last,g.first),rules:[[g.S.ok,'FF1D4799'],[g.S.amt,'FFC55A11'],[g.S.diff,'FFE3202A'],[g.S.l,'FF8A3033'],[g.S.r,'FF8A3033']].map(function(x){return{type:'cellIs',operator:'equal',formulae:['"'+x[0]+'"'],style:{font:{bold:true,color:{argb:x[1]}}}}})});
  var w2=wb.addWorksheet('إحصاء',{views:[{rightToLeft:true}]});w2.getColumn(1).width=36;w2.getColumn(2).width=14;
  var h1=w2.getCell(1,1),h2=w2.getCell(1,2);h1.value='الحالة';h2.value='عدد البنود';h1.font=h2.font=FB;
  Object.keys(g.stats).forEach(function(k,i){w2.getCell(i+2,1).value=k;w2.getCell(i+2,2).value=g.stats[k]});
  var n=Object.keys(g.stats).length+2;w2.getCell(n,1).value='الإجمالي';w2.getCell(n,1).font=FB;w2.getCell(n,2).value={formula:'SUM(B2:B'+(n-1)+')',result:g.items};w2.getCell(n,2).font=FB;
  var buf=await wb.xlsx.writeBuffer();
  dl(new Blob([buf],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),'الخلاصة.xlsx')},
 writeLite:async function(g){
  await lib('xlsx');var ws={},ref={s:{r:0,c:0},e:{r:g.last,c:g.cols.length-1}};
  function put(r,c,v,ty){var a=XLSX.utils.encode_cell({r:r,c:c}),x;
   if(v&&typeof v==='object'&&!(v instanceof Date)&&v.f!==undefined)x={t:typeof v.r==='number'?'n':'s',v:v.r,f:v.f};
   else if(v instanceof Date)x={t:'n',v:Math.round((v.getTime()-Date.UTC(1899,11,30))/864e5),z:'yyyy/mm/dd'};
   else if(typeof v==='number')x={t:'n',v:v};else x={t:'s',v:String(v)};
   if(ty==='amt'||ty==='diff')x.z='#,##0.00';ws[a]=x}
  g.cols.forEach(function(c,i){if(i===0||g.cols[i-1].g!==c.g)put(0,i,g.titles[c.g]||' ');put(1,i,c.t)});
  g.rows.forEach(function(row,ri){row.forEach(function(v,ci){if(v===null||v===undefined||v==='')return;put(g.first-1+ri,ci,v,g.cols[ci].ty)})});
  g.sums.forEach(function(s){put(g.last,s.i,{f:s.f,r:s.r},'amt')});
  ws['!ref']=XLSX.utils.encode_range(ref);ws['!cols']=g.cols.map(function(c){return{wch:c.w}});
  var wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'الخلاصة');wb.Workbook={Views:[{RTL:true}]};
  XLSX.writeFile(wb,'الخلاصة.xlsx')}
};
g.RC=RC;
})(window);
