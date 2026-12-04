/* محرك قراءة PDF وتحويل الجداول (منسوخ حرفياً من القالب) */
(function(g){'use strict';
var PX={
 AR:/[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/,
 PF:/[\uFB50-\uFDFF\uFE70-\uFEFF]/,
 BC:/[\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF\u200B]/g,

 v2l:function(s){
  var mir={'(':')',')':'(','[':']',']':'[','{':'}','}':'{','<':'>','>':'<'};
  var r=s.split('').reverse().map(function(c){return mir[c]||c}).join('');
  return r.replace(/[+\-\u2212%]?(?:[A-Za-z0-9\u0660-\u0669\u06F0-\u06F9]+(?:[.,:\/\-\u066B\u066C][A-Za-z0-9\u0660-\u0669\u06F0-\u06F9]+)*)[+\-\u2212%]?/g,function(m){
   if(!/[A-Za-z0-9\u0660-\u0669\u06F0-\u06F9]/.test(m))return m;
   return m.split('').reverse().join('')})},
 score:function(s){
  var sc=0;
  s.split(/\s+/).forEach(function(w){
   w=w.replace(/[^\u0621-\u064A]/g,'');if(w.length<2)return;
   if(/^ال/.test(w)&&w.length>=4)sc+=3;
   if(/^[\u0629\u0649\u0621]/.test(w))sc-=3;
   if(/لا$/.test(w)&&w.length>=5&&!/^ال/.test(w))sc-=3;
   if(/\u0629$/.test(w))sc+=1;
   if(/[\u064B-\u0652]/.test(w.charAt(0)))sc-=2});
  return sc},
 prep:function(pages,mode,skip){
  var ev={P:0,N:0},meta=pages.map(function(items,pi){
   return items.map(function(it){
    var hp=PX.PF.test(it.s),s=it.s.replace(PX.BC,'');
    if(hp&&s.normalize)s=s.normalize('NFKC');
    var o={it:it,s:s,hp:hp,b:null,d:0};
    if(!(skip&&skip[pi])&&PX.AR.test(s)){o.b=PX.v2l(s);o.d=PX.score(o.b)-PX.score(s);if(Math.abs(o.d)>=3)ev[hp?'P':'N']+=o.d}
    return o})});
  return meta.map(function(m){return m.map(function(o){
   var s=o.s;
   if(o.b!==null&&mode!=='none'){
    var pick;
    if(mode==='rev')pick=true;
    else if(Math.abs(o.d)>=3)pick=o.d>0;
    else{var e=ev[o.hp?'P':'N'];pick=e>=3}
    if(pick)s=o.b}
   return{s:s,x:o.it.x,y:o.it.y,w:o.it.w,h:o.it.h}})})},
 _MON:{jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,sept:9,oct:10,nov:11,dec:12,
  'يناير':1,'فبراير':2,'مارس':3,'ابريل':4,'أبريل':4,'مايو':5,'يونيو':6,'يوليو':7,'اغسطس':8,'أغسطس':8,'سبتمبر':9,'اكتوبر':10,'أكتوبر':10,'نوفمبر':11,'ديسمبر':12},
 date:function(t){
  var s=PX.norm(String(t==null?'':t)).replace(PX.BC,'').trim(),m,y,mo,d;
  function mk(yy,mm,dd){if(mm<1||mm>12||dd<1||dd>31||yy<1900||yy>2200)return null;var dt=new Date(Date.UTC(yy,mm-1,dd));if(dt.getUTCMonth()!==mm-1)return null;return Math.round((dt.getTime()-Date.UTC(1899,11,30))/86400000)}
  if((m=s.match(/^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})$/)))return mk(+m[1],+m[2],+m[3]);
  if((m=s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/))){
   var a=+m[1],b=+m[2];y=+m[3];if(y<100)y+=2000;
   return (b>12&&a<=12)?mk(y,a,b):mk(y,b,a)}
  if((m=s.match(/^(\d{1,2})[\s\-]+([A-Za-z\u0600-\u06FF]+)[,\s\-]+(\d{2,4})$/))){
   mo=PX._MON[m[2].toLowerCase()];if(mo){y=+m[3];if(y<100)y+=2000;return mk(y,mo,+m[1])}}
  if((m=s.match(/^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})$/))){
   mo=PX._MON[m[1].toLowerCase()];if(mo)return mk(+m[3],mo,+m[2])}
  return null},

 pgsig:function(r){
  var cs=r.filter(function(c){return c!==''&&c!=null});if(!cs.length)return '';
  return cs.map(function(c){var t=PX.norm(String(c)).replace(/[ة]/g,'ه').replace(/[أإآ]/g,'ا').replace(/[ى]/g,'ي').replace(/\s+/g,' ').trim();
   if(/^(?:(?:page|pg|صفحه|الصفحه)\s*[-:.]?\s*)?\d+\s*(?:of|\/|من)\s*\d+$/i.test(t))return '§';
   if(/^(page|pg|صفحه|الصفحه)\s*[-:.]?\s*\d+$/i.test(t))return '§';
   if(/^\d{4}-\d{2}-\d{2}\s+00:00:00$/.test(t))return t.slice(0,10).split('-').reverse().join('/');
   return t}).join('|')},
 merge:function(outs,hs,o){
  var pages=outs.map(function(p,i){return{i:i,h:hs[i]||0,rows:p.rows.map(function(r){return r.slice()}),ys:(p.ys||[]).slice()}});
  function blank(r){return !r.some(function(c){return c!==''&&c!=null})}
  if(o.clean&&pages.length>1){
   var refs={},full=function(r){return r.filter(function(c){return c!==''&&c!=null}).length>=3};
   pages.some(function(p){for(var ri=0;ri<p.rows.length;ri++){if(full(p.rows[ri])&&p.rows[ri+1]&&full(p.rows[ri+1])){refs[PX.pgsig(p.rows[ri])]=1;if(ri>0&&p.rows[ri-1].filter(function(c){return c!==''&&c!=null}).length>=2&&!p.rows[ri-1].some(function(c){return PX.num(c)!==null}))refs[PX.pgsig(p.rows[ri-1])]=1;return true}}});
   var cnt={};
   pages.forEach(function(p){var seen={},nr=p.rows.length;p.rows.forEach(function(r,ri){
    var y=p.ys[ri],inEdge=false;
    if(y!=null&&p.h){var f=y/p.h;inEdge=(f<=0.22||f>=0.86)}
    else{inEdge=(ri<10||ri>=nr-3)}
    if(inEdge){var g=PX.pgsig(r);if(g&&!seen[g]){seen[g]=1;cnt[g]=(cnt[g]||0)+1}}})});
   pages.forEach(function(p){var kr=[],ky=[],nr=p.rows.length;
    p.rows.forEach(function(r,ri){var g=PX.pgsig(r),y=p.ys[ri],drop=false;
     if(g){
      if(p.i>0&&refs[g])drop=true;
      else{
       var top=false,bot=false;
       if(y!=null&&p.h){var f=y/p.h;top=f<=0.22;bot=f>=0.86}
       else{top=ri<10;bot=ri>=nr-3}
       if((top||bot)&&cnt[g]>=2){if(bot||g.indexOf('§')>=0)drop=true;else if(p.i>0)drop=true}}}
     if(!drop){kr.push(r);ky.push(y)}});
    p.rows=kr;p.ys=ky})}
  // trim blank rows at page edges and collapse repeated blanks
  pages.forEach(function(p){var r=p.rows;while(r.length&&blank(r[0]))r.shift();while(r.length&&blank(r[r.length-1]))r.pop();
   var o2=[];r.forEach(function(x){if(blank(x)&&o2.length&&blank(o2[o2.length-1]))return;o2.push(x)});p.rows=o2});
  var rows=[],W=0;pages.forEach(function(p){p.rows.forEach(function(r){W=Math.max(W,r.length)})});
  var ref2=o.clean?'':'';
  pages.forEach(function(p){
   p.rows.forEach(function(r,ri){
    while(r.length<W)r.push('');
    if(o.mark==='first'&&ri===0)r[W]='صفحة '+(p.i+1);
    else if(o.mark==='all'&&!blank(r))r[W]=String(p.i+1);
    rows.push(r)})});
  if(o.mark&&o.mark!=='none'&&rows.length){
   rows.forEach(function(r){while(r.length<=W)r.push('')});
   var hdr=-1;
   for(var k=0;k<rows.length-1;k++){var a=rows[k].slice(0,W).filter(function(c){return c!==''}).length,b=rows[k+1].slice(0,W).filter(function(c){return c!==''}).length;if(a>=3&&b>=3){hdr=k;break}}
   if(hdr>=0&&rows[hdr][W]==='')rows[hdr][W]='رقم الصفحة'}
  return rows},
 lines:function(items){
  var its=items.filter(function(i){return i.s&&i.s.trim()}).sort(function(a,b){return a.y-b.y||a.x-b.x}),lines=[];
  its.forEach(function(it){var L=lines[lines.length-1];
   if(L&&Math.abs(it.y-L.y)<=Math.max(1.5,Math.min(it.h,L.h)*0.45)){L.items.push(it);L.y=(L.y*(L.items.length-1)+it.y)/L.items.length;L.h=Math.max(L.h,it.h)}
   else lines.push({y:it.y,h:it.h,items:[it]})});
  return lines},
 cells:function(L,k){
  var its=L.items.slice().sort(function(a,b){return a.x-b.x}),cells=[],th=Math.max(L.h,6)*k;
  its.forEach(function(it){var c=cells[cells.length-1];
   if(c&&it.x-c.x1<=th){c.parts.push(it);c.x1=Math.max(c.x1,it.x+it.w)}
   else cells.push({x0:it.x,x1:it.x+it.w,parts:[it]})});
  cells.forEach(function(c){
   var ar=c.parts.some(function(p){return PX.AR.test(p.s)});
   var ps=c.parts.slice().sort(function(a,b){return ar?b.x-a.x:a.x-b.x}),t='';
   ps.forEach(function(p,i){
    if(i){var q=ps[i-1],g=ar?q.x-(p.x+p.w):p.x-(q.x+q.w);if(g>=L.h*0.1)t+=' '}
    t+=p.s.trim()});
   c.t=t.replace(/\s+/g,' ').trim()});
  return cells.filter(function(c){return c.t})},
 cols:function(list){
  var all=[];list.forEach(function(cs){cs.forEach(function(c){all.push(c)})});
  var mn=1e9,mx=-1e9;all.forEach(function(c){mn=Math.min(mn,c.x0);mx=Math.max(mx,c.x1)});
  var W=mx-mn,use=all.filter(function(c){return c.x1-c.x0<=W*0.6});
  if(use.length<all.length*0.5)use=all;
  use=use.slice().sort(function(a,b){return a.x0-b.x0});
  var cols=[];use.forEach(function(c){var l=cols[cols.length-1];
   if(l&&c.x0<=l.x1+1)l.x1=Math.max(l.x1,c.x1);else cols.push({x0:c.x0,x1:c.x1})});
  return cols},
 assign:function(c,cols){
  var best=-1,bo=0;
  cols.forEach(function(k,i){var o=Math.min(c.x1,k.x1)-Math.max(c.x0,k.x0);if(o>bo){bo=o;best=i}});
  if(best<0){var cx=(c.x0+c.x1)/2,bd=1e9;cols.forEach(function(k,i){var d=Math.abs(cx-(k.x0+k.x1)/2);if(d<bd){bd=d;best=i}})}
  return best},
 /* ===== v2: تجميع السجلات متعددة الأسطر (البيان الطويل) في صف واحد ===== */
 DR:/^(\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}|\d{4}[\/\-.]\d{1,2}[\/\-.]\d{1,2})$/,
 isDate:function(s){var t=PX.norm(String(s)).replace(PX.BC,'').trim();return PX.DR.test(t.replace(/\s+/g,''))||PX.date(t)!==null},
 lsig:function(L){return L.items.slice().sort(function(a,b){return a.x-b.x}).map(function(i){return PX.norm(i.s).replace(/\s+/g,'')}).join('|')},
 median:function(a){if(!a.length)return 0;a=a.slice().sort(function(x,y){return x-y});return a[Math.floor(a.length/2)]},
 dateItem:function(L,ax){var r=null;L.items.forEach(function(it){if(PX.isDate(it.s)&&Math.abs(it.x+it.w/2-ax)<=12)r=it});return r},
 anchorX:function(plines){
  var cs=[];plines.forEach(function(ls){ls.forEach(function(L){L.items.forEach(function(it){if(PX.isDate(it.s))cs.push(it.x+it.w/2)})})});
  if(cs.length<3)return null;
  var best=null,bn=0;cs.forEach(function(c){var m=cs.filter(function(d){return Math.abs(d-c)<=12});if(m.length>bn){bn=m.length;best=m}});
  if(bn<3)return null;
  return PX.median(best)},
 bandsOf:function(items,dateItems){
  var db=null;dateItems.forEach(function(d){db=db?{x0:Math.min(db.x0,d.x),x1:Math.max(db.x1,d.x+d.w),date:1}:{x0:d.x,x1:d.x+d.w,date:1}});
  var mg=Math.max(1.6,0.45*PX.median(items.map(function(i){return i.h||9}))),iv=items.filter(function(i){return !PX.isDate(i.s)||!db}).map(function(i){return{x0:i.x,x1:i.x+i.w}}).sort(function(a,b){return a.x0-b.x0}),bs=[];
  iv.forEach(function(v){var l=bs[bs.length-1];if(l&&v.x0<=l.x1+mg)l.x1=Math.max(l.x1,v.x1);else bs.push({x0:v.x0,x1:v.x1})});
  var sp=[];
  bs.forEach(function(b){
   var st=0.5,n=Math.ceil((b.x1-b.x0)/st)+1,cov=[],i,k;
   for(i=0;i<n;i++){var x=b.x0+i*st,c=0;items.forEach(function(t){if(!(PX.isDate(t.s)&&db)&&t.x<=x&&t.x+t.w>=x)c++});cov.push(c)}
   var L=[],R=[],m=0;for(i=0;i<n;i++){m=Math.max(m,cov[i]);L[i]=m}m=0;for(i=n-1;i>=0;i--){m=Math.max(m,cov[i]);R[i]=m}
   var cuts=[],run=null;
   for(i=0;i<n;i++){var mn=Math.min(L[i],R[i]),v=mn>=3&&cov[i]<=0.4*mn;
    if(v){if(!run)run={a:i,b:i};else run.b=i}else if(run){cuts.push(run);run=null}}
   var from=b.x0;
   function numf(l){if(!l.length)return 0;return l.filter(function(t){return /^[\d\u0660-\u0669\u06F0-\u06F9][\d\u0660-\u0669\u06F0-\u06F9,.\-\/:%\u066B\u066C]*$/.test(t.s.trim())}).length/l.length}
   cuts=cuts.filter(function(r){
    if((r.b-r.a+1)*st<2.4)return false;
    var cx=b.x0+(r.a+r.b)/2*st,lf=items.filter(function(t){var c=t.x+t.w/2;return c>=b.x0&&c<cx}),rt=items.filter(function(t){var c=t.x+t.w/2;return c>cx&&c<=b.x1});
    return numf(lf)>=0.8||numf(rt)>=0.8});
   cuts.forEach(function(r){var e0=b.x0+r.a*st,e1=b.x0+r.b*st;if(e0-from>=2)sp.push({x0:from,x1:e0});from=e1});
   if(b.x1-from>=2||!cuts.length)sp.push({x0:from,x1:b.x1})});
  bs=sp;
  if(db){bs=bs.filter(function(b){return !(b.x0>=db.x0-0.5&&b.x1<=db.x1+0.5)});
   bs.forEach(function(b){if(b.x0<db.x0&&b.x1>=db.x0-0.3&&b.x1<=db.x1)b.x1=db.x0-0.3;else if(b.x1>db.x1&&b.x0<=db.x1+0.3&&b.x0>=db.x0)b.x0=db.x1+0.3});
   bs.push(db)}
  return bs.sort(function(a,b){return a.x0-b.x0})},
 pick:function(it,bs){
  if(PX.isDate(it.s)){for(var q=0;q<bs.length;q++)if(bs[q].date&&it.x+it.w/2>=bs[q].x0-3&&it.x+it.w/2<=bs[q].x1+3)return q}
  var best=-1,bo=0,x0=it.x,x1=it.x+it.w;
  bs.forEach(function(k,i){if(k.date&&!PX.isDate(it.s)&&0)return;var o=Math.min(x1,k.x1)-Math.max(x0,k.x0);if(o>bo){bo=o;best=i}});
  if(best<0){var cx=(x0+x1)/2,bd=1e9;bs.forEach(function(k,i){var d=cx<k.x0?k.x0-cx:cx>k.x1?cx-k.x1:0;if(d<bd){bd=d;best=i}})}
  return best},
 recRow:function(rec,bs,rtl){
  var cells=bs.map(function(){return[]});
  rec.lines.forEach(function(L,li){L.items.forEach(function(it){cells[PX.pick(it,bs)].push({it:it,li:li})})});
  var r=cells.map(function(cl){
   if(!cl.length)return'';
   var ar=cl.some(function(c){return PX.AR.test(c.it.s)}),byL={};
   cl.forEach(function(c){(byL[c.li]=byL[c.li]||[]).push(c.it)});
   return Object.keys(byL).map(Number).sort(function(a,b){return a-b}).map(function(li){
    return byL[li].sort(function(a,b){return ar?b.x-a.x:a.x-b.x}).map(function(i){return i.s.trim()}).join(' ')}).join(' ').replace(/\s+/g,' ').trim()});
  if(rtl)r.reverse();
  return r},
 buildAll:function(plines,o){
  var ax=PX.anchorX(plines),n=plines.length;
  if(ax===null){
   var gl=[];plines.forEach(function(ls){ls.forEach(function(L){L.cells=PX.cells(L,o.gap);if(L.cells.length>=2)gl.push(L.cells)})});
   var gc=gl.length>=3?PX.cols(gl):null,o3={};for(var kk in o)o3[kk]=o[kk];o3.gcols=gc;
   return plines.map(function(ls){return PX.build(ls,o3)})}
  var segs=plines.map(function(ls){
   var ai=[];ls.forEach(function(L,i){if(PX.dateItem(L,ax))ai.push(i)});
   return{ls:ls,ai:ai}});
  var diffs=[];segs.forEach(function(s){if(s.ai.length)for(var i=s.ai[0]+1;i<s.ls.length;i++){var d=s.ls[i].y-s.ls[i-1].y;if(d>0&&d<30)diffs.push(d)}});
  var pitch=PX.median(diffs)||12,cut=pitch*1.9;
  var hsig={},f0=0;while(f0<segs.length&&!segs[f0].ai.length)f0++;
  if(f0<segs.length)segs[f0].ls.slice(0,segs[f0].ai[0]).forEach(function(L){hsig[PX.lsig(L)]=1});
  function noHdr(ls,p){return(o.hdr==='once'&&p>f0)?ls.filter(function(L){return !hsig[PX.lsig(L)]}):ls}
  var its=[],dts=[];
  segs.forEach(function(s){s.ai.forEach(function(i){s.ls[i].items.forEach(function(it){its.push(it);if(PX.isDate(it.s)&&Math.abs(it.x+it.w/2-ax)<=12)dts.push(it)})})});
  var bs=PX.bandsOf(its,dts),touch={};
  segs.forEach(function(s){for(var k=0;k+1<s.ai.length;k++)for(var i=s.ai[k]+1;i<s.ai[k+1];i++)s.ls[i].items.forEach(function(it){var q=PX.pick(it,bs);touch[q]=(touch[q]||0)+1})});
  function contOk(L){return L.items.every(function(it){return (touch[PX.pick(it,bs)]||0)>=2})}
  var recs=[],pg=[];
  segs.forEach(function(s,p){
   var P={pre:[],post:[],recs:[],page:p};pg.push(P);
   if(!s.ai.length){P.pre=noHdr(s.ls,p);return}
   var a0=s.ai[0],pre=s.ls.slice(0,a0),cont=[];
   if(p>0&&recs.length){
    var hy=-1;pre.forEach(function(L){if(hsig[PX.lsig(L)])hy=Math.max(hy,L.y)});
    if(hy>=0){var kp=[];pre.forEach(function(L){if(L.y>hy&&!hsig[PX.lsig(L)]&&PX.pgsig(L.items.map(function(i){return i.s}))!=='§'&&contOk(L))cont.push(L);else kp.push(L)});pre=kp}}
   if(cont.length){var last=recs[recs.length-1];cont.forEach(function(L){last.lines.push(L)})}
   P.pre=noHdr(pre,p);
   var cur=null,prev=null,inpost=false;
   for(var i=a0;i<s.ls.length;i++){var L=s.ls[i];
    if(!inpost&&PX.dateItem(L,ax)){cur={lines:[L],p:p,y:L.y};recs.push(cur);P.recs.push(cur)}
    else if(!inpost&&cur&&L.y-prev.y<=cut&&contOk(L)){cur.lines.push(L)}
    else{inpost=true;P.post.push(L)}
    prev=L}
  });
  return pg.map(function(P,p){
   var rows=[],ys=[],tables=0;
   function old(ls){if(!ls.length)return;var b=PX.buildB(ls,bs,o);b.rows.forEach(function(r,i){rows.push(r);ys.push(b.ys[i])});tables+=b.tables}
   old(P.pre);
   if(P.recs.length){
    P.recs.forEach(function(r){rows.push(PX.recRow(r,bs,o.rtl));ys.push(r.y)});tables++}
   old(P.post);
   return{rows:rows,ys:ys,tables:tables}})}
,
 build:function(lines,o){
  lines.forEach(function(L){L.cells=PX.cells(L,o.gap)});
  lines=lines.filter(function(L){return L.cells.length});
  var rows=[],ys=[],tables=0,i=0;
  while(i<lines.length){
   var L=lines[i],big=i>0&&L.y-lines[i-1].y>L.h*2.2;
   if(L.cells.length<2){
    if(big&&rows.length){rows.push([]);ys.push(null)}
    rows.push([L.cells.map(function(c){return c.t}).join(' ')]);ys.push(L.y);i++;continue}
   var blk=[L],j=i;
   while(j+1<lines.length){
    var P=lines[j],N=lines[j+1];
    if(N.y-P.y>Math.max(N.h,P.h)*3)break;
    if(N.cells.length>=2){blk.push(N);j++;continue}
    var M=lines[j+2];
    if(M&&M.cells.length>=2&&M.y-N.y<=Math.max(N.h,M.h)*3){blk.push(N);j++;continue}
    break}
   if(big&&rows.length){rows.push([]);ys.push(null)}
   var cols=o.gcols||PX.cols(blk.filter(function(b){return b.cells.length>=2}).map(function(b){return b.cells}));
   blk.forEach(function(B){
    var r=[];for(var q=0;q<cols.length;q++)r.push('');
    B.cells.forEach(function(c){var k=PX.assign(c,cols);r[k]=r[k]?r[k]+' '+c.t:c.t});
    if(o.rtl)r.reverse();rows.push(r);ys.push(B.y)});
   tables++;i=j+1}
  return{rows:rows,ys:ys,tables:tables}},
 /* ===== سطور خارج السجلات (عناوين/مجاميع) تُوزَّع على نفس أعمدة البيانات ===== */
 buildB:function(lines,bs,o){
  lines.forEach(function(L){L.cells=PX.cells(L,o.gap)});
  lines=lines.filter(function(L){return L.cells.length});
  var rows=[],ys=[],tables=0,inT=false,TW=bs.length?bs[bs.length-1].x1-bs[0].x0:0;
  lines.forEach(function(L,i){
   var big=i>0&&L.y-lines[i-1].y>L.h*2.2,cs=L.cells,row=null;
   if(bs.length&&cs.length>=2)row=PX.recRow({lines:[L]},bs,o.rtl);
   else if(bs.length&&cs[0].x1-cs[0].x0<=TW*0.5){var c=cs[0],k=PX.pick({s:c.t,x:c.x0,w:c.x1-c.x0},bs),r=bs.map(function(){return''});r[k]=c.t;if(o.rtl)r.reverse();row=r}
   if(big&&rows.length){rows.push([]);ys.push(null)}
   if(row){rows.push(row);if(!inT){tables++;inT=true}}
   else{rows.push([cs.map(function(c){return c.t}).join(' ')]);inT=false}
   ys.push(L.y)});
  return{rows:rows,ys:ys,tables:tables}},
 norm:function(s){return s.replace(/[\u0660-\u0669]/g,function(d){return d.charCodeAt(0)-1632}).replace(/[\u06F0-\u06F9]/g,function(d){return d.charCodeAt(0)-1776}).replace(/\u066B/g,'.').replace(/\u066C/g,',')},
 num:function(t){
  var s=PX.norm(String(t==null?'':t)).replace(PX.BC,'').replace(/،/g,',').trim(),neg=false,pct=false;if(!s)return null;
  if(/^\(.*\)$/.test(s)){neg=true;s=s.slice(1,-1).trim()}
  if(/%$/.test(s)){pct=true;s=s.slice(0,-1).trim()}
  s=s.replace(/^(?:ر\.س\.?|د\.ك\.?|ج\.م\.?|S\.R\.?|U\.S\.\$|[A-Za-z\u0600-\u06FF$€£₪¥₹₺]+)\s*/i,'')
       .replace(/\s*(?:ر\.س\.?|د\.ك\.?|ج\.م\.?|S\.R\.?|U\.S\.\$|[A-Za-z\u0600-\u06FF$€£₪¥₹₺]+)$/i,'').trim();
  if(/[-\u2212\u2013]$/.test(s)){neg=!neg;s=s.slice(0,-1).trim()}
  if(/^[-\u2212\u2013]/.test(s)){neg=!neg;s=s.slice(1).trim()}
  s=s.replace(/^\+/,'').replace(/\s+/g,'');
  var grp=false;
  if(/^\d{1,3}(\.\d{3})+,\d{1,3}$/.test(s)){s=s.replace(/\./g,'').replace(',','.');grp=true}
  else if(/^\d+,\d{1,2}$/.test(s)){s=s.replace(',','.')}
  else if(/^\d{1,3}('\d{3})+(\.\d+)?$/.test(s)){s=s.replace(/'/g,'');grp=true}
  else grp=/,/.test(s);
  if(!/^\d{1,3}(,\d{3})+(\.\d+)?$|^\d+(\.\d+)?$/.test(s))return null;
  if(/^0\d/.test(s))return null;
  if(!/[,.]/.test(s)&&s.length>=12)return null; /* أرقام حسابات/هواتف طويلة تبقى نصاً كي لا يحوّلها Excel إلى 1.2E+11 */
  if(s.replace(/[,.]/g,'').length>15)return null;
  var v=parseFloat(s.replace(/,/g,''));if(neg)v=-v;if(pct)v=v/100;
  return{v:v,pct:pct,dec:(s.split('.')[1]||'').length,grp:grp}},
 sheet:function(rows,num){
  var ws={},C=0,wd=[];
  rows.forEach(function(r,ri){r.forEach(function(t,ci){
   if(t===''||t==null)return;C=Math.max(C,ci+1);
   var a=XLSX.utils.encode_cell({r:ri,c:ci}),dv=num?PX.date(t):null,n=num&&dv===null?PX.num(t):null;
   if(dv!==null){ws[a]={t:'n',v:dv,z:'yyyy/mm/dd'}}
   else if(n){ws[a]={t:'n',v:n.v};
    if(n.pct)ws[a].z=n.dec?'0.'+new Array(n.dec+1).join('0')+'%':'0%';
    else if(n.dec)ws[a].z=(n.grp?'#,##0.':'0.')+new Array(n.dec+1).join('0');
    else if(n.grp)ws[a].z='#,##0'}
   else ws[a]={t:'s',v:String(t)};
   wd[ci]=Math.max(wd[ci]||0,Math.min(60,String(t).length))})});
  ws['!ref']=XLSX.utils.encode_range({s:{r:0,c:0},e:{r:Math.max(rows.length-1,0),c:Math.max(C-1,0)}});
  ws['!cols']=wd.map(function(w){return{wch:Math.max(8,(w||0)+2)}});
  return ws}
};
/* ---------- تحسين ذكي: دمج الأسطر المتكسرة + فصل الرقم الملتصق ---------- */
PX.smart=function(rows){
 var AR=/[\u0600-\u06FF]/,ne=function(r){return r.filter(function(c){return c!==''&&c!=null}).length};
 var cs=rows.map(ne).filter(function(n){return n>0}).sort(function(a,b){return a-b}),med=cs[cs.length>>1]||0;
 if(med<3)return rows;
 var need=Math.ceil(med*0.6),out=[];
 rows.forEach(function(r){var n=ne(r),p=out[out.length-1],tx=r.join(' ');
  if(n>0&&n<need&&p&&ne(p)>=need&&!/[:\/]/.test(tx)&&!/^\s*[\d,.\s]+$/.test(tx)){
   var best=-1,bl=0;p.forEach(function(v,c){v=String(v==null?'':v);if(AR.test(v)&&v.length>bl){bl=v.length;best=c}});
   r.forEach(function(t,c){if(t===''||t==null)return;var v=String(p[c]==null?'':p[c]),k=(v===''||(AR.test(v)&&v.length>3)||best<0)?c:best;
    p[k]=(String(p[k]==null?'':p[k])+' '+t).trim()});
   return}
  out.push(r)});
 var W=0;out.forEach(function(r){W=Math.max(W,r.length)});
 for(var c=W-1;c>=0;c--){var f=out.filter(function(r){return r[c]!==''&&r[c]!=null}),g=f.filter(function(r){return /^\d{1,4}\s+[^\d\s]/.test(String(r[c]))});
  if(f.length>=5&&g.length>=f.length*0.7){
   var nums=g.map(function(r){return parseInt(String(r[c]),10)}),uniq={};nums.forEach(function(n){uniq[n]=1});
   if(Object.keys(uniq).length>=Math.max(3,Math.floor(g.length*0.6))){
    out.forEach(function(r){var s=String(r[c]==null?'':r[c]),m=/^(\d{1,4})\s+([\s\S]*)$/.exec(s);
     if(m)r.splice(c,1,m[1],m[2]);
     else{var hm=/^(م|الرقم|رقم|#)\s+([\s\S]*)$/.exec(s);r.splice(c,1,hm?hm[1]:'',hm?hm[2]:s)}})}}}
 return out};
(function(){var _pm=PX.merge;PX.merge=function(a,b,o){var r=_pm.call(PX,a,b,o);return(o&&o.smart===false)?r:PX.smart(r)}})();
g.PX=PX;
if(typeof module!=='undefined'&&module.exports)module.exports=PX;
})(typeof window!=='undefined'?window:globalThis);
