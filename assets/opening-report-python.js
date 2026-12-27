/* opening-report-python.js — keeps the v6 Excel dashboard generator in Python */
(function(g){
'use strict';
var OR=g.OR;
if(!OR)throw new Error('محرك مطابقة الأرصدة غير محمّل.');
var worker=null,nextId=1,pending={},activeDownloadUrl=null;
var scriptUrl=(document.currentScript&&document.currentScript.src)||document.baseURI;

function clearDownload(){
 if(activeDownloadUrl){try{URL.revokeObjectURL(activeDownloadUrl)}catch(e){}activeDownloadUrl=null}
}
function statusMessage(message){
 clearDownload();
 var node=document.querySelector('.tgt-card [role="status"]');
 if(node)node.textContent=message;
}
function addFallbackDownload(blob,filename){
 var node=document.querySelector('.tgt-card [role="status"]');
 if(!node){
  var card=document.querySelector('.tgt-card')||document.body;
  node=document.createElement('p');node.className='tgt-note';node.setAttribute('role','status');card.appendChild(node);
 }
 clearDownload();
 activeDownloadUrl=URL.createObjectURL(blob);
 var link=document.createElement('a');
 link.href=activeDownloadUrl;
 link.download=filename;
 link.className='btn primary';
 link.textContent='تنزيل ملف Excel الآن';
 link.setAttribute('data-tg-excel-download','');
 link.style.display='inline-flex';
 link.style.marginInlineStart='10px';
 node.appendChild(document.createTextNode(' '));
 node.appendChild(link);
}
async function verifyWorkbookBlob(blob,summary){
 var expected=Number(summary&&summary.bytes||0);
 if(!expected||blob.size!==expected)throw new Error('حجم ملف التنزيل لا يطابق ملف Excel الذي أنشأه Python. أُوقف التنزيل لمنع حفظ ملف تالف.');
 var head=new Uint8Array(await blob.slice(0,4).arrayBuffer());
 if(head.length!==4||head[0]!==0x50||head[1]!==0x4b||head[2]!==0x03||head[3]!==0x04){
  throw new Error('محتوى الملف ليس حزمة Excel XLSX صالحة (توقيع ZIP غير موجود). أُوقف التنزيل.');
 }
 var tail=new Uint8Array(await blob.slice(Math.max(0,blob.size-65557)).arrayBuffer());
 var hasEnd=false;
 for(var i=tail.length-22;i>=Math.max(0,tail.length-65557);i--){
  if(tail[i]===0x50&&tail[i+1]===0x4b&&tail[i+2]===0x05&&tail[i+3]===0x06){hasEnd=true;break}
 }
 if(!hasEnd)throw new Error('نهاية حزمة Excel غير مكتملة؛ أُوقف التنزيل.');
 if(summary&&summary.sha256&&g.crypto&&g.crypto.subtle){
  var digest=await g.crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
  var actual=Array.from(new Uint8Array(digest)).map(function(x){return x.toString(16).padStart(2,'0')}).join('');
  if(actual!==summary.sha256)throw new Error('بصمة ملف Excel بعد نقله من Python لا تطابق الملف الأصلي. أُوقف التنزيل.');
 }
 return true;
}
function requestSaveHandle(filename){
 if(typeof g.showSaveFilePicker!=='function')return Promise.resolve(null);
 try{
  return g.showSaveFilePicker({
   suggestedName:filename,
   types:[{description:'Excel Workbook',accept:{'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':['.xlsx']}}]
  }).catch(function(){return null});
 }catch(e){return Promise.resolve(null)}
}
async function writeWorkbook(handle,blob){
 var writable=await handle.createWritable();
 try{await writable.write(blob);await writable.close()}
 catch(error){try{await writable.abort()}catch(ignore){}throw error}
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
  debitRaw:Number(r.debitRaw==null?(Number(r.debit||0)/100):r.debitRaw),
  creditRaw:Number(r.creditRaw==null?(Number(r.credit||0)/100):r.creditRaw),
  netRaw:Number(r.netRaw==null?(Number(r.net||0)/100):r.netRaw),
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
 var url=new URL('opening-report-worker.js?v=5',scriptUrl);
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
  if(data.type==='matched'){
   item.resolve(data.result||{});
   return;
  }
  if(data.type==='error'){
   item.reject(new Error(data.message||'تعذر إنشاء تقرير Excel بواسطة Python.'));
   return;
  }
  if(data.type==='done'){
   try{
    var blob=new Blob([data.buffer],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
    var filename='تقرير_مطابقة_الأرصدة_الافتتاحية_v6.xlsx';
    var summary=data.summary||{};
    var detail=(summary.sheets||0)+' ورقة، '+(summary.charts||0)+' رسوم أصلية، '+(summary.validations||0)+' قوائم منسدلة، '+(summary.formulas||0).toLocaleString('en-US')+' معادلة.';
    var savePromise=item.saveHandlePromise||Promise.resolve(null);
    savePromise.then(async function(handle){
     await verifyWorkbookBlob(blob,summary);
     if(handle){
      try{
       await writeWorkbook(handle,blob);
       statusMessage('تم حفظ ملف Excel في الموقع الذي اخترته بنجاح. '+detail);
      }catch(saveError){
       statusMessage('تم إنشاء الملف لكن تعذرت الكتابة إلى الموقع المختار. استخدم رابط التنزيل الاحتياطي: '+detail);
       addFallbackDownload(blob,filename);
      }
     }else{
      statusMessage('تم تجهيز ملف Excel. اضغط رابط التنزيل التالي لحفظه على جهازك. '+detail);
      addFallbackDownload(blob,filename);
     }
     item.resolve(summary);
    }).catch(function(error){
     statusMessage('أوقفنا تنزيل الملف لأن التحقق من سلامة XLSX فشل: '+(error&&error.message||error));
     item.reject(error instanceof Error?error:new Error(String(error||'فشل التحقق من ملف Excel.')));
    });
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
OR.matchPython=function(oldRecords,freshRecords){
 var payload={
  old:(oldRecords||[]).map(plainRecord),
  fresh:(freshRecords||[]).map(plainRecord)
 };
 return new Promise(function(resolve,reject){
  try{
   var w=startWorker(),id=nextId++;
   pending[id]={resolve:resolve,reject:reject};
   statusMessage('جارٍ تشغيل خوارزمية المطابقة الأصلية Python v6…');
   w.postMessage({type:'match',id:id,payload:payload});
  }catch(e){reject(e)}
 });
};
OR.export=function(result,controls){
 if(!result) return Promise.reject(new Error('لا توجد نتيجة مطابقة لإنشاء التقرير.'));
 var payload;
 try{
  payload=buildPayload(result,controls);
  if(!payload.coverage.ok){
   return Promise.reject(new Error('توقف التصدير: فشل تدقيق تغطية السجلات. راجع السجلات المكررة أو غير المحتسبة أولاً.'));
  }
 }catch(e){return Promise.reject(e)}
 var filename='تقرير_مطابقة_الأرصدة_الافتتاحية_v6.xlsx';
 var saveHandlePromise=requestSaveHandle(filename);
 return new Promise(function(resolve,reject){
  try{
   var w=startWorker(),id=nextId++;
   pending[id]={resolve:resolve,reject:reject,saveHandlePromise:saveHandlePromise};
   statusMessage('جارٍ تجهيز Python وإنشاء تقرير Excel…');
   w.postMessage({type:'generate',id:id,payload:payload});
  }catch(e){reject(e)}
 });
};
g.TG_OPENING_PYTHON={version:'314.0.8',buildPayload:buildPayload,match:OR.matchPython};
})(window);