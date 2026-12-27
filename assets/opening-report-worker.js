/* opening-report-worker.js — Pyodide module worker for native Excel generation */
'use strict';
var VERSION='314.0.8';
var pyodidePromise=null;
var queue=[];
var busy=false;

function send(type,data,transfer){
 self.postMessage(Object.assign({type:type},data||{}),transfer||[]);
}
async function loadPython(){
 if(pyodidePromise)return pyodidePromise;
 pyodidePromise=(async function(){
  var bases=[
   'https://cdn.jsdelivr.net/pyodide/v'+VERSION+'/full/',
   'https://fastly.jsdelivr.net/pyodide/v'+VERSION+'/full/'
  ];
  var py=null,lastError=null;
  for(var i=0;i<bases.length;i++){
   try{
    var module=await import(bases[i]+'pyodide.mjs');
    py=await module.loadPyodide({indexURL:bases[i]});
    break;
   }catch(e){lastError=e}
  }
  if(!py)throw new Error('تعذر تحميل بيئة Python داخل المتصفح. تحقق من الاتصال بمصدر Pyodide. '+(lastError&&lastError.message||''));
  send('progress',{message:'تم تشغيل Python؛ جارٍ تجهيز مكتبة إنشاء Excel…'});
  await py.loadPackage('micropip');
  await py.runPythonAsync("import micropip\nawait micropip.install('openpyxl==3.1.5')");
  send('progress',{message:'تم تجهيز openpyxl؛ جارٍ تحميل مولّد لوحة v6…'});
  var response=await fetch(new URL('opening-report-python.py?v=8',self.location.href).href,{cache:'no-store'});
  if(!response.ok)throw new Error('تعذر تحميل ملف مولّد التقرير Python ('+response.status+').');
  var source=await response.text();
  await py.runPythonAsync(source);
  send('progress',{message:'محرك Python جاهز؛ جارٍ إنشاء لوحة المعلومات والرسوم الأصلية…'});
  return py;
 })().catch(function(e){pyodidePromise=null;throw e});
 return pyodidePromise;
}
async function runTask(task){
 var py=await loadPython();
 py.globals.set('payload_json',JSON.stringify(task.payload));
 if(task.type==='match'){
  var matchText=await py.runPythonAsync("match_payload_json(payload_json)");
  var matchResult=JSON.parse(matchText);
  if(!matchResult.ok)throw new Error('لم يؤكد محرك Python v6 اكتمال المطابقة.');
  send('matched',{id:task.id,result:matchResult});
  return;
 }
 if(task.type!=='generate')throw new Error('نوع مهمة غير معروف لمحرك Python.');
 if(!py.FS.analyzePath('/tmp').exists)py.FS.mkdirTree('/tmp');
 py.globals.set('report_path','/tmp/opening-reconciliation-v6.xlsx');
 var summaryText=await py.runPythonAsync("build_report_from_payload(payload_json, report_path)");
 var summary=JSON.parse(summaryText);
 if(!summary.ok)throw new Error('لم يؤكد محرك Python اكتمال إنشاء التقرير.');
 var bytes=py.FS.readFile('/tmp/opening-reconciliation-v6.xlsx');
 var buffer=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
 if(!summary.bytes||summary.bytes!==buffer.byteLength)throw new Error('حجم ملف Excel بعد قراءته لا يطابق الحجم الذي تحقّق منه Python.');
 send('done',{id:task.id,buffer:buffer,summary:summary},[buffer]);
}
async function processQueue(){
 if(busy)return;
 busy=true;
 while(queue.length){
  var task=queue.shift();
  try{await runTask(task)}
  catch(e){send('error',{id:task.id,message:e&&e.message?e.message:String(e)})}
 }
 busy=false;
}
self.onmessage=function(event){
 var data=event.data||{};
 if(data.type!=='generate'&&data.type!=='match')return;
 queue.push(data);
 processQueue();
};