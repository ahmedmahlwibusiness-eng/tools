/* opening-report-python.js — keeps the v6 Excel dashboard generator in Python */
(function(g){
'use strict';
var OR=g.OR;
if(!OR)throw new Error('محرك مطابقة الأرصدة غير محمّل.');
var worker=null,nextId=1,pending={};
var scriptUrl=(document.currentScript&&document.currentScript.src)||document.baseURI;

function statusMessage(message){
 var node=document.querySelector('.tgt-card [role="status"]');
 if(node)node.textContent=message;
}
function plainRecord(r){
 return{
  id:String(r.id),
  category:r.category||'أخرى',
  region:r.region||'',
  source:r.source||'',
  sheet:r.sheet||'',
  row:r.row||0,
  code:r.code||'',
  name:r.name||'',
  currency:r.currency||'',
  debit:Number(r.debit||0),
  credit:Number(r.credit||0),
  net:Number(r.net||0),
  amountValid:r.amountValid!==false,
  currencyKnown:r.currencyKnown!==false,
  glCode:r.glCode||'',
  glName:r.glName||''
 };
}
function reviewRecord(r){
 return plainRecord(r||{});
}
function buildPayload(result,controls){
 var coverage=OR.auditCoverage(result);
 var reviews=(result.review||[]).filter(function(x){return !x.resolved}).map(function(item){
  return{
   id:item.id,reason:item.reason||'',
   old:(item.old||[]).map(reviewRecord),
   candidates:(item.candidates||[]).map(reviewRecord)
  };
 });
 return{
  old:(result.old||[]).map(plainRecord),
  fresh:(result.fresh||[]).map(plainRecord),
  matches:(result.matches||[]).map(function(pair){
   return{
    oldIds:(pair.old||[]).map(function(x){return String(x.id)}),
    newIds:(pair.fresh||[]).map(function(x){return String(x.id)}),
    status:pair.status,note:pair.note||'',kind:pair.kind||'',confidence:pair.confidence||''
   };
  }),
  controls:(controls||result.controls||[]).map(function(c){return{
   source:c.source||'',region:c.region||'',sheet:c.sheet||'',code:c.code||'',
   name:c.name||'',currency:c.currency||'',
   mainDebit:Number(c.mainDebit||0),detailDebit:Number(c.detailDebit||0),
   debitDifference:Number(c.debitDifference||0),mainCredit:Number(c.mainCredit||0),
   detailCredit:Number(c.detailCredit||0),creditDifference:Number(c.creditDifference||0),
   mainNet:Number(c.mainNet||0),detailNet:Number(c.detailNet||0),
   difference:Number(c.difference||0),amountValid:c.amountValid!==false,note:c.note||''
  }}),
  warnings:result.warnings||[],
  reviews:reviews,
  coverage:coverage
 };
}
function startWorker(){
 if(worker)return worker;
 if(typeof g.Worker!=='function')throw new Error('هذا المتصفح لا يدعم تشغيل محرك Python في الخلفية.');
 var url=new URL('opening-report-worker.js?v=2',scriptUrl);
 worker=new Worker(url.href,{type:'module'});
 worker.onmessage=function(event){
  var data=event.data||{};
  if(data.type==='progress'){
   statusMessage(data.message||'جارٍ إنشاء تقرير Excel بواسطة Python…');
   return;
  }
  var item=pending[data.id];
  if(!item)return;
  delete pending[data.id];
  if(data.type==='error'){
   item.reject(new Error(data.message||'تعذر إنشاء تقرير Excel بواسطة Python.'));
   return;
  }
  if(data.type==='done'){
   try{
    var blob=new Blob([data.buffer],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
    if(g.TG&&typeof g.TG.dl==='function')g.TG.dl(blob,'تقرير_مطابقة_الأرصدة_الافتتاحية_v6.xlsx');
    else{
     var a=document.createElement('a');a.href=URL.createObjectURL(blob);
     a.download='تقرير_مطابقة_الأرصدة_الافتتاحية_v6.xlsx';
     document.body.appendChild(a);a.click();
     setTimeout(function(){URL.revokeObjectURL(a.href);a.remove()},1500);
    }
    var summary=data.summary||{};
    statusMessage('تم إنشاء تقرير Python بنجاح: '+(summary.sheets||0)+' ورقة، '+(summary.charts||0)+' رسوم أصلية، '+(summary.validations||0)+' قوائم منسدلة، '+(summary.formulas||0).toLocaleString('en-US')+' معادلة.');
    item.resolve(summary);
   }catch(e){item.reject(e)}
  }
 };
 worker.onerror=function(event){
  var error=new Error(event.message||'حدث خطأ في عامل تشغيل Python.');
  Object.keys(pending).forEach(function(id){pending[id].reject(error);delete pending[id]});
  worker.terminate();worker=null;
 };
 return worker;
}
OR.export=function(result,controls){
 if(!result) return Promise.reject(new Error('لا توجد نتيجة مطابقة لإنشاء التقرير.'));
 var payload;
 try{
  payload=buildPayload(result,controls);
  if(!payload.coverage.ok){
   return Promise.reject(new Error('توقف التصدير: فشل تدقيق تغطية السجلات. راجع السجلات المكررة أو غير المحتسبة أولاً.'));
  }
 }catch(e){return Promise.reject(e)}
 return new Promise(function(resolve,reject){
  try{
   var w=startWorker(),id=nextId++;
   pending[id]={resolve:resolve,reject:reject};
   statusMessage('جارٍ تجهيز بيئة Python لأول استخدام ثم إنشاء لوحة Excel الأصلية…');
   w.postMessage({type:'generate',id:id,payload:payload});
  }catch(e){reject(e)}
 });
};
g.TG_OPENING_PYTHON={version:'314.0.8',buildPayload:buildPayload};
})(window);