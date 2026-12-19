/* Global current-page visual inspector — local, read-only and permission-gated. */
(function(){
'use strict';
var D=document,TG=window.TG||{},C=TG.C||window.TGC||{};
var base=String(C['رابط خادم الذكاء الاصطناعي']||C['رابط خادم الأدوات']||'').trim().replace(/\/+$/,'');
if(!base||!TG.loggedIn||!TG.loggedIn()||D.querySelector('[data-tg-system-inspector]'))return;
function node(tag,className,content){var item=D.createElement(tag);if(className)item.className=className;if(content!==undefined&&content!==null)item.textContent=String(content);return item;}
function button(label,id,handler,extraClass){var item=node('button','tg-si-inspector-action'+(extraClass?' '+extraClass:''),label);item.type='button';item.id=id;item.addEventListener('click',handler);return item;}
function visible(item){
 if(!item||item.closest('[hidden]')||item.closest('[aria-hidden="true"]')||item.closest('[data-tg-system-inspector]'))return false;
 var style=window.getComputedStyle(item),rect=item.getBoundingClientRect();
 return style.display!=='none'&&style.visibility!=='hidden'&&Number(style.opacity)!==0&&rect.width>0&&rect.height>0;
}
function labelledByText(item){
 var ids=String(item.getAttribute('aria-labelledby')||'').trim().split(/\s+/).filter(Boolean);
 return ids.some(function(id){var target=D.getElementById(id);return target&&String(target.textContent||'').trim()});
}
function hasAccessibleName(item){
 if(String(item.getAttribute('aria-label')||'').trim()||labelledByText(item))return true;
 if(item.labels&&item.labels.length)return true;
 if(item.closest('label'))return true;
 var tag=item.tagName.toLowerCase();
 if(tag==='button'||tag==='a'||tag==='summary')return !!String(item.textContent||'').replace(/\s+/g,' ').trim();
 if(tag==='input'&&item.type==='image')return !!String(item.getAttribute('alt')||'').trim();
 return false;
}
function audit(){
 var checks=[],findings=[];
 function record(title,ok,detail,severity){
  var check={title:title,ok:!!ok,detail:detail,severity:ok?'info':(severity||'low')};
  checks.push(check);if(!ok)findings.push(check);
 }
 var doc=D.documentElement,body=D.body;
 var viewportWidth=doc.clientWidth||window.innerWidth,viewportHeight=window.innerHeight||doc.clientHeight;
 var documentWidth=Math.max(doc.scrollWidth,body?body.scrollWidth:0);
 var documentHeight=Math.max(doc.scrollHeight,body?body.scrollHeight:0);
 var overflow=documentWidth>viewportWidth+4;
 record('التمدد الأفقي للصفحة',!overflow,'عرض الصفحة '+documentWidth+'px مقابل عرض إطار العرض '+viewportWidth+'px.','medium');
 var fixedOutside=Array.prototype.slice.call(D.querySelectorAll('body *')).filter(function(item){
  if(!visible(item))return false;
  var style=window.getComputedStyle(item);if(style.position!=='fixed')return false;
  var rect=item.getBoundingClientRect();
  return rect.left<-3||rect.top<-3||rect.right>viewportWidth+3||rect.bottom>viewportHeight+3;
 });
 record('العناصر الثابتة خارج إطار الشاشة',fixedOutside.length===0,fixedOutside.length?fixedOutside.length+' عنصر ثابت يتجاوز حدود إطار العرض.':'لا توجد عناصر ثابتة مقصوصة خارج إطار العرض.','low');
 var h1Count=D.querySelectorAll('h1').length;
 record('العنوان الرئيسي H1',h1Count>0,h1Count?'تم العثور على '+h1Count+' عنوان رئيسي.':'لا يوجد عنوان H1 في الصفحة الحالية.','low');
 if(h1Count>1)record('تعدد العناوين الرئيسية',false,'تم العثور على أكثر من H1؛ راجع التسلسل الهرمي للعناوين.','info');
 var mainCount=D.querySelectorAll('main').length;
 record('منطقة المحتوى الرئيسية',mainCount===1,'عدد عناصر main في الصفحة: '+mainCount+'.','low');
 var viewportMeta=D.querySelector('meta[name="viewport"]');
 record('إعداد عرض الأجهزة',!!viewportMeta&&/width\s*=\s*device-width/i.test(viewportMeta.getAttribute('content')||''),viewportMeta?'تم العثور على إعداد viewport.':'إعداد viewport المناسب للأجهزة غير موجود.','low');
 record('لغة الصفحة',/^ar(?:-|$)/i.test(doc.getAttribute('lang')||''),'قيمة lang الحالية: '+(doc.getAttribute('lang')||'غير محددة')+'.','low');
 record('اتجاه الصفحة',String(doc.getAttribute('dir')||'').toLowerCase()==='rtl','اتجاه الصفحة الحالي: '+(doc.getAttribute('dir')||'غير محدد')+'.','low');
 var fields=Array.prototype.slice.call(D.querySelectorAll('input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="reset"]),select,textarea')).filter(visible);
 var missingFields=fields.filter(function(item){return !hasAccessibleName(item)});
 record('تسمية حقول الإدخال',missingFields.length===0,missingFields.length?missingFields.length+' حقل ظاهر بلا تسمية وصول واضحة؛ لا تُحتسب placeholder كتسمية.':'كل حقول الإدخال الظاهرة تحمل تسمية وصول واضحة.','low');
 var actions=Array.prototype.slice.call(D.querySelectorAll('button,a[href],summary,[role="button"]')).filter(visible);
 var missingActions=actions.filter(function(item){return !hasAccessibleName(item)});
 record('تسمية الأزرار والروابط',missingActions.length===0,missingActions.length?missingActions.length+' عنصر تفاعلي ظاهر بلا اسم واضح.':'الأزرار والروابط الظاهرة تحمل أسماء مفهومة.','low');
 var images=Array.prototype.slice.call(D.querySelectorAll('img')).filter(visible);
 var missingImages=images.filter(function(item){return !item.hasAttribute('alt')});
 record('النص البديل للصور',missingImages.length===0,missingImages.length?missingImages.length+' صورة ظاهرة بلا خاصية alt.':'كل الصور الظاهرة تحمل خاصية alt.','low');
 return {
  schemaVersion:1,generatedAt:new Date().toISOString(),
  page:{path:location.pathname,title:D.title||''},
  viewport:{width:viewportWidth,height:viewportHeight,documentWidth:documentWidth,documentHeight:documentHeight,horizontalOverflow:overflow},
  summary:{checks:checks.length,passed:checks.filter(function(x){return x.ok}).length,findings:findings.length},
  checks:checks,findings:findings,
  privacy:'فحص محلي للقياسات والعناصر وتسميات الوصول فقط. لا تُقرأ قيم الحقول أو محتويات النماذج ولا تُرسل بيانات الصفحة.'
 };
}
function install(){
 if(!D.body||D.querySelector('[data-tg-system-inspector]'))return;
 var style=node('style','');style.id='tg-si-inspector-style';
 style.textContent='.tg-si-inspector-open{position:fixed;z-index:99980;inset-inline-start:18px;bottom:22px;display:inline-flex;align-items:center;gap:8px;padding:11px 15px;border:1px solid rgba(255,255,255,.2);border-radius:999px;background:#172b46;color:#fff;box-shadow:0 10px 30px rgba(15,35,60,.25);font:800 13px/1.2 Arial,sans-serif;font-family:inherit;cursor:pointer}.tg-si-inspector-open:hover{background:#23466c}.tg-si-inspector-open:focus-visible,.tg-si-inspector-action:focus-visible{outline:3px solid #65b9e8;outline-offset:3px}.tg-si-inspector-overlay[hidden]{display:none!important}.tg-si-inspector-overlay{position:fixed;z-index:99990;inset:0;display:grid;place-items:center;padding:18px;background:rgba(8,18,32,.58);backdrop-filter:blur(4px);direction:rtl;font-family:inherit;color:#1b2b40}.tg-si-inspector-dialog{width:min(720px,calc(100vw - 28px));max-height:min(82vh,760px);display:flex;flex-direction:column;overflow:hidden;border:1px solid #dce5ef;border-radius:20px;background:#fff;box-shadow:0 24px 80px rgba(0,0,0,.28)}.tg-si-inspector-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:18px 20px;border-bottom:1px solid #e8edf3}.tg-si-inspector-title{margin:0;color:#172b46;font-size:1.05rem;font-weight:900}.tg-si-inspector-subtitle{margin:6px 0 0;color:#64748b;font-size:.78rem;line-height:1.7;overflow-wrap:anywhere}.tg-si-inspector-close{width:36px;height:36px;border:0;border-radius:10px;background:#f0f3f7;color:#334155;font-size:22px;cursor:pointer}.tg-si-inspector-body{padding:16px 20px 20px;overflow:auto}.tg-si-inspector-privacy{margin:0 0 14px;padding:10px 12px;border:1px solid #d9e8f3;border-radius:11px;background:#f5faff;color:#36536e;font-size:.74rem;line-height:1.7}.tg-si-inspector-actions{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px}.tg-si-inspector-action{border:1px solid #d9e2ec;border-radius:10px;padding:9px 13px;background:#fff;color:#28425e;font:700 .78rem Arial,sans-serif;font-family:inherit;cursor:pointer}.tg-si-inspector-action.primary{border-color:#1d5e83;background:#1d5e83;color:#fff}.tg-si-inspector-action:disabled{opacity:.5;cursor:not-allowed}.tg-si-inspector-summary{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px;padding:13px;border:1px solid #e4eaf1;border-radius:13px;background:#f8fafc}.tg-si-inspector-summary strong{font-size:.92rem;color:#173451}.tg-si-inspector-summary span{font-size:.75rem;color:#53677e}.tg-si-inspector-results{display:grid;gap:8px;margin:0;padding:0;list-style:none}.tg-si-inspector-result{display:flex;align-items:flex-start;gap:10px;padding:11px 12px;border:1px solid #e4eaf1;border-radius:12px;background:#fff}.tg-si-inspector-mark{width:9px;height:9px;flex:none;margin-top:6px;border-radius:50%;background:#14845b}.tg-si-inspector-result.bad .tg-si-inspector-mark,.tg-si-inspector-result.medium .tg-si-inspector-mark{background:#d28a24}.tg-si-inspector-result p{margin:0;color:#30465d;font-size:.79rem;line-height:1.7}.tg-si-inspector-result strong{display:block;color:#1b334d;font-size:.82rem}.tg-si-inspector-status{min-height:20px;margin:10px 0 0;color:#64748b;font-size:.74rem}@media(max-width:560px){.tg-si-inspector-open{inset-inline-start:12px;bottom:14px;padding:10px 12px;font-size:12px}.tg-si-inspector-overlay{padding:0;align-items:end}.tg-si-inspector-dialog{width:100%;max-height:86vh;border-radius:18px 18px 0 0}.tg-si-inspector-head{padding:14px}.tg-si-inspector-body{padding:12px 14px 18px}.tg-si-inspector-summary{align-items:flex-start;flex-direction:column}}';
 D.head.appendChild(style);
 var trigger=node('button','tg-si-inspector-open','◉ فحص بصري');trigger.id='tg-si-inspector-open';trigger.type='button';trigger.setAttribute('aria-label','فتح الفحص البصري للصفحة الحالية');trigger.setAttribute('data-tg-system-inspector','');
 var overlay=node('div','tg-si-inspector-overlay');overlay.id='tg-si-inspector-panel';overlay.hidden=true;overlay.setAttribute('data-tg-system-inspector','');
 var dialog=node('section','tg-si-inspector-dialog');dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');dialog.setAttribute('aria-labelledby','tg-si-inspector-title');
 var head=node('header','tg-si-inspector-head'),headCopy=node('div','');
 var title=node('h2','tg-si-inspector-title','فحص الصفحة الحالية');title.id='tg-si-inspector-title';
 var subtitle=node('p','tg-si-inspector-subtitle',(D.title||'صفحة مركز الأدوات')+' · '+location.pathname);headCopy.append(title,subtitle);
 var close=node('button','tg-si-inspector-close','×');close.type='button';close.setAttribute('aria-label','إغلاق الفحص');close.addEventListener('click',closePanel);head.append(headCopy,close);
 var body=node('div','tg-si-inspector-body');
 var privacy=node('p','tg-si-inspector-privacy','يعمل الفحص داخل هذه الصفحة. لا يقرأ قيم الحقول أو نصوص المستندات ولا يرسل محتوى الصفحة إلى الخادم.');
 var actions=node('div','tg-si-inspector-actions'),runButton=button('إعادة الفحص','tg-si-inspector-run',runAudit,'primary'),exportButton=button('تنزيل تقرير JSON','tg-si-inspector-export',exportReport);
 exportButton.disabled=true;actions.append(runButton,exportButton);
 var summary=node('div','tg-si-inspector-summary');summary.id='tg-si-inspector-summary';
 var resultList=node('ul','tg-si-inspector-results');resultList.id='tg-si-inspector-results';
 var status=node('p','tg-si-inspector-status','اضغط «فحص بصري» لبدء الفحص.');
 body.append(privacy,actions,summary,resultList,status);dialog.append(head,body);overlay.appendChild(dialog);D.body.append(trigger,overlay);
 var lastReport=null;
 function closePanel(){overlay.hidden=true;trigger.focus()}
 function renderReport(report){
  summary.textContent='';summary.append(node('strong','',report.summary.findings?'توجد '+report.summary.findings+' ملاحظات تحتاج مراجعة':'لا توجد ملاحظات مكتشفة'),node('span','',report.summary.passed+' من '+report.summary.checks+' فحوصات سليمة'));
  resultList.textContent='';
  report.checks.forEach(function(check){
   var item=node('li','tg-si-inspector-result'+(check.ok?'':' '+check.severity)),mark=node('i','tg-si-inspector-mark',''),copy=node('p','');
   copy.append(node('strong','',check.title),D.createTextNode(check.detail));item.append(mark,copy);resultList.appendChild(item);
  });
  exportButton.disabled=false;
 }
 function runAudit(){
  runButton.disabled=true;exportButton.disabled=true;status.textContent='جارٍ فحص أبعاد الصفحة والعناصر الظاهرة…';
  try{lastReport=audit();renderReport(lastReport);status.textContent='اكتمل الفحص المحلي في '+new Intl.DateTimeFormat('ar',{timeStyle:'short'}).format(new Date(lastReport.generatedAt))+'.'}
  catch(error){status.textContent='تعذر إكمال الفحص: '+String(error&&error.message||error)}
  finally{runButton.disabled=false}
 }
 function exportReport(){
  if(!lastReport)return;
  var blob=new Blob([JSON.stringify(lastReport,null,2)],{type:'application/json;charset=utf-8'}),url=URL.createObjectURL(blob),link=D.createElement('a');
  link.href=url;link.download='visual-page-audit-'+new Date().toISOString().slice(0,10)+'.json';D.body.appendChild(link);link.click();link.remove();window.setTimeout(function(){URL.revokeObjectURL(url)},1200);
 }
 trigger.addEventListener('click',function(){overlay.hidden=false;runAudit();close.focus()});
 overlay.addEventListener('click',function(event){if(event.target===overlay)closePanel()});
 D.addEventListener('keydown',function(event){if(event.key==='Escape'&&!overlay.hidden)closePanel()});
}
async function authorize(){
 try{
  var token=TG.getIdToken?await TG.getIdToken():'';if(!token)return false;
  var response=await fetch(base+'/api/admin/context',{method:'GET',headers:{Authorization:'Bearer '+token,'Accept':'application/json'},cache:'no-store'});
  if(!response.ok)return false;
  var context=await response.json();return context&&context.canManageSystemIntelligence===true;
 }catch(ignore){return false}
}
function start(){authorize().then(function(allowed){if(allowed)install()})}
if(D.readyState==='loading')D.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();