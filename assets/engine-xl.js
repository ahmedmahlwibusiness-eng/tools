/* ============================================================
   engine-xl.js — كتابة جداول إلى Excel بتنسيق جيد (ExcelJS) مع بديل SheetJS
   - الأرقام والتواريخ تُكتب كقيم فعلية، والأرقام الطويلة (أرقام حسابات/هواتف) تبقى نصاً
   - صفوف مشكوك فيها تُلوَّن ويُضاف عمود «ملاحظة التحقق»
   ============================================================ */
(function(g){'use strict';
var PX=g.PX||(typeof require==='function'?require('./engine-pdf.js'):null),C=g.TGC||{},XL={};
XL.typed=function(t,num){
  if(t===''||t==null)return null;
  if(typeof t==='number')return{v:t};
  t=String(t);
  if(!num)return{v:t};
  var dv=PX.date(t);if(dv!==null)return{v:dv,fmt:'yyyy/mm/dd'};
  var n=PX.num(t);if(!n)return{v:t};
  var fmt=null;
  if(n.pct)fmt=n.dec?'0.'+new Array(n.dec+1).join('0')+'%':'0%';
  else if(n.dec)fmt=(n.grp?'#,##0.':'0.')+new Array(n.dec+1).join('0');
  else if(n.grp)fmt='#,##0';
  return{v:n.v,fmt:fmt}};
/* sheets: [{name, rows, flags:{rowIndex:msg}, header:rowIndex|-1}] */
XL.save=async function(sheets,o){
  o=o||{};var sign=(o.sign||C['توقيع ملفات Excel']||'').trim(),num=o.num!==false,ok=true,textCols=Array.isArray(o.textColumns)?o.textColumns:[];
  try{await g.TG.lib('exc')}catch(e){ok=false}
  if(!ok||typeof ExcelJS==='undefined')return XL.lite(sheets,o);
  var wb=new ExcelJS.Workbook();if(sign){wb.creator=sign;wb.lastModifiedBy=sign;wb.company=sign}if(o.title)wb.title=o.title;
  var th={style:'thin',color:{argb:'FFBFBFBF'}},BD={top:th,left:th,bottom:th,right:th},used={};
  sheets.forEach(function(sh,si){
    var nm=String(sh.name||('ورقة '+(si+1))).replace(/[\\\/\?\*\[\]:]/g,' ').slice(0,28)||('ورقة '+(si+1));
    while(used[nm])nm=nm.slice(0,24)+' '+(si+1);used[nm]=1;
    var hasFlags=sh.flags&&Object.keys(sh.flags).length,hdr=sh.header==null?-1:sh.header;
    var views=[{rightToLeft:!!o.rtl}];if(hdr>=0&&hdr<6)views=[{rightToLeft:!!o.rtl,state:'frozen',ySplit:hdr+1}];
    var ws=wb.addWorksheet(nm,{views:views}),W=0,wd=[];
    sh.rows.forEach(function(r){W=Math.max(W,r.length)});
    sh.rows.forEach(function(r,ri){
      r.forEach(function(t,ci){
        var tv=XL.typed(t,num&&ri!==hdr&&textCols.indexOf(ci)<0);if(!tv)return;
        var c=ws.getCell(ri+1,ci+1);c.value=tv.v;if(tv.fmt)c.numFmt=tv.fmt;c.font={name:'Arial',size:11};
        var len=String(t).length;wd[ci]=Math.max(wd[ci]||0,Math.min(60,len));
        if(ri===hdr){c.font={name:'Arial',size:11,bold:true};c.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFFFC000'}};c.alignment={horizontal:'center',vertical:'middle',wrapText:true};c.border=BD}
        else if(sh.flags&&sh.flags[ri]!=null){c.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFFDE2E1'}}}});
      if(hasFlags&&sh.flags[ri]!=null){var fc=ws.getCell(ri+1,W+1);fc.value=sh.flags[ri];fc.font={name:'Arial',size:10,color:{argb:'FFB91C1C'}}}});
    for(var c=0;c<W;c++)ws.getColumn(c+1).width=Math.max(8,Math.min(60,(wd[c]||0)+3));
    if(hasFlags){ws.getColumn(W+1).width=70;if(hdr>=0){var hc=ws.getCell(hdr+1,W+1);hc.value='ملاحظة التحقق';hc.font={name:'Arial',size:11,bold:true};hc.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFFFC000'}}}}
    if(hdr>=0&&sh.rows.length>hdr+1)ws.autoFilter={from:{row:hdr+1,column:1},to:{row:sh.rows.length,column:W}};
    if(sign){var sc=ws.getCell(sh.rows.length+2,1);sc.value=sign;sc.font={name:'Arial',size:9,italic:true,color:{argb:'FF7F7F7F'}}}});
  var buf=await wb.xlsx.writeBuffer();
  g.TG.dl(new Blob([buf],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),o.fileName||'export.xlsx')};
XL.lite=async function(sheets,o){
  await g.TG.lib('xlsx');var sign=(o.sign||C['توقيع ملفات Excel']||'').trim(),wb=XLSX.utils.book_new(),num=o.num!==false,used={},textCols=Array.isArray(o.textColumns)?o.textColumns:[];
  sheets.forEach(function(sh,si){
    var rows=sh.rows.map(function(r,ri){var x=r.slice();if(sh.flags&&sh.flags[ri]!=null){while(x.length<(sh.rows.reduce(function(m,q){return Math.max(m,q.length)},0)))x.push('');x.push(sh.flags[ri])}return x});
    var ws=PX.sheet(rows,num),nm=String(sh.name||('ورقة '+(si+1))).replace(/[\\\/\?\*\[\]:]/g,' ').slice(0,28)||('ورقة '+(si+1));while(used[nm])nm=nm.slice(0,24)+' '+(si+1);used[nm]=1;
    textCols.forEach(function(ci){rows.forEach(function(row,ri){var v=row[ci];if(v==null||v==='')return;var a=XLSX.utils.encode_cell({r:ri,c:ci}),cell=ws[a]||{};cell.t='s';cell.v=String(v);delete cell.w;delete cell.z;ws[a]=cell})});
    if(sign){var r=rows.length+1,rg=XLSX.utils.decode_range(ws['!ref']);ws[XLSX.utils.encode_cell({r:r,c:0})]={t:'s',v:sign};rg.e.r=Math.max(rg.e.r,r);ws['!ref']=XLSX.utils.encode_range(rg)}
    XLSX.utils.book_append_sheet(wb,ws,nm)});
  if(sign)wb.Props={Author:sign,LastAuthor:sign,Company:sign};
  wb.Workbook={Views:[{RTL:!!o.rtl}]};
  XLSX.writeFile(wb,o.fileName||'export.xlsx')};
g.XL=XL;
if(typeof module!=='undefined'&&module.exports)module.exports=XL;
})(typeof window!=='undefined'?window:globalThis);
