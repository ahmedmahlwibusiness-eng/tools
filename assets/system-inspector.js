/* Shared quality inspector — local, read-only, permission-gated. */
(function(){
'use strict';
var D=document,TG=window.TG||{},C=TG.C||window.TGC||{};
var base=String(C['رابط خادم الذكاء الاصطناعي']||C['رابط خادم الأدوات']||'').trim().replace(/\/+$/,'');
if(!base||!TG.loggedIn||!TG.loggedIn()||D.querySelector('[data-tg-system-inspector]'))return;
function node(tag,cls,content){var n=D.createElement(tag);if(cls)n.className=cls;if(content!==undefined&&content!==null)n.textContent=String(content);return n}
function button(label,id,fn,cls){var n=node('button','tg-si-inspector-action'+(cls?' '+cls:''),label);n.type='button';if(id)n.id=id;n.addEventListener('click',fn);return n}
function visible(n){if(!n||n.closest('[hidden]')||n.closest('[aria-hidden="true"]')||n.closest('[data-tg-system-inspector]'))return false;var s=window.getComputedStyle(n),r=n.getBoundingClientRect();return s.display!=='none'&&s.visibility!=='hidden'&&Number(s.opacity)!==0&&r.width>0&&r.height>0}
function hasName(n){
 if(String(n.getAttribute('aria-label')||'').trim())return true;
 var refs=String(n.getAttribute('aria-labelledby')||'').trim().split(/\s+/).filter(Boolean);
 if(refs.some(function(id){var x=D.getElementById(id);return x&&String(x.textContent||'').trim()}))return true;
 if(n.labels&&n.labels.length)return true;
 if(n.closest('label'))return true;
 var tag=n.tagName.toLowerCase();
 if(tag==='button'||tag==='a'||tag==='summary')return !!String(n.textContent||'').replace(/\s+/g,' ').trim();
 if(tag==='input'&&n.type==='image')return !!String(n.getAttribute('alt')||'').trim();
 return false;
}
function selectorFor(n){
 if(!n||n.nodeType!==1)return '';
 function escapeId(value){return window.CSS&&typeof window.CSS.escape==='function'?window.CSS.escape(value):String(value).replace(/[^a-zA-Z0-9_-]/g,function(ch){return '\\'+ch})}
 var parts=[],current=n;
 while(current&&current.nodeType===1&&current!==D.documentElement){
  if(current.id){parts.unshift('#'+escapeId(current.id));return parts.join(' > ')}
  var tag=current.tagName.toLowerCase(),parent=current.parentElement;
  if(parent){
   var siblings=Array.prototype.filter.call(parent.children,function(sibling){return sibling.tagName===current.tagName});
   if(siblings.length>1)tag+=':nth-of-type('+(siblings.indexOf(current)+1)+')';
  }
  parts.unshift(tag);current=parent;
 }
 if(current===D.documentElement)parts.unshift('html');
 return parts.join(' > ');
}

function pageRoot(){
 var candidates=Array.prototype.filter.call(D.querySelectorAll('main'),function(n){
  return !n.closest('#chrome,[data-tg-system-inspector],[hidden],[aria-hidden="true"]');
 });
 if(!candidates.length)return D.body;
 function priority(n){
  var score=0;
  if(n.id==='si-app')score+=1000;
  if(n.classList&&n.classList.contains('wrap'))score+=120;
  if(n.parentElement===D.body)score+=60;
  if(n.getAttribute('role')==='main')score+=10;
  var r=n.getBoundingClientRect();
  score+=Math.min(20,Math.round((r.width*r.height)/100000));
  return score;
 }
 candidates.sort(function(a,b){return priority(b)-priority(a)});
 return candidates[0]||D.body;
}
function pageNodes(root,selector){
 var scope=root||D.body;
 if(!scope)return [];
 var nodes=Array.prototype.slice.call(scope.querySelectorAll(selector));
 if(scope.matches&&scope.matches(selector))nodes.unshift(scope);
 if(selector==='main'&&scope!==D.body){
  Array.prototype.forEach.call(D.querySelectorAll('main'),function(n){
   if(n!==scope&&n.parentElement===D.body&&!n.closest('#chrome,[data-tg-system-inspector],[hidden],[aria-hidden="true"]')&&nodes.indexOf(n)<0)nodes.push(n);
  });
 }
 return nodes.filter(function(n){
  return !n.closest('[data-tg-system-inspector]')&&(scope!==D.body||!n.closest('#chrome'));
 });
}

function audit(){
 var checks=[],findings=[],doc=D.documentElement,body=D.body,root=pageRoot();
 function record(title,ok,detail,severity,target,evidence){
  var c={title:title,ok:!!ok,detail:detail,severity:ok?'info':(severity||'low'),target:selectorFor(target)};
  if(evidence)c.evidence=evidence;
  checks.push(c);if(!ok)findings.push(c);
 }
 var vw=doc.clientWidth||window.innerWidth,vh=window.innerHeight,dw=Math.max(doc.scrollWidth,body?body.scrollWidth:0),dh=Math.max(doc.scrollHeight,body?body.scrollHeight:0);
 record('التمدد الأفقي للصفحة',dw<=vw+4,'عرض المستند '+dw+'px مقابل عرض الشاشة '+vw+'px.', 'high',root);
 var fixed=pageNodes(root,'*').filter(function(n){if(!visible(n)||window.getComputedStyle(n).position!=='fixed')return false;var r=n.getBoundingClientRect();return r.left<-3||r.top<-3||r.right>vw+3||r.bottom>vh+3});
 record('العناصر الثابتة خارج الشاشة',!fixed.length,fixed.length+' عنصر ثابت يتجاوز حدود إطار العرض.','medium',fixed[0]);
 var h1Nodes=pageNodes(root,'h1'),h1=h1Nodes.length,mainNodes=pageNodes(root,'main'),main=mainNodes.length;
 record('العنوان الرئيسي H1',h1===1,'عدد العناوين الرئيسية داخل محتوى الصفحة: '+h1+'.','low',h1Nodes[0]||root);
 var duplicateMain=mainNodes.length>1?mainNodes[1]:null;
 record('منطقة المحتوى الرئيسية',main===1,'عدد عناصر main داخل محتوى الصفحة: '+main+'.'+(duplicateMain?' العنصر الإضافي الذي يحتاج مراجعة: '+selectorFor(duplicateMain):''),'low',duplicateMain||(main===0?root:null));
 var vm=D.querySelector('meta[name="viewport"]');
 record('إعداد عرض الأجهزة',!!vm&&/width\s*=\s*device-width/i.test(vm.getAttribute('content')||''),vm?'تم العثور على إعداد viewport.':'إعداد viewport المناسب للأجهزة غير موجود.','medium',vm);
 record('لغة الصفحة العربية',/^ar(?:-|$)/i.test(doc.getAttribute('lang')||''),'قيمة lang: '+(doc.getAttribute('lang')||'غير محددة')+'.','low',doc);
 record('اتجاه الصفحة RTL',String(doc.getAttribute('dir')||'').toLowerCase()==='rtl','قيمة dir: '+(doc.getAttribute('dir')||'غير محدد')+'.','low',doc);
 var fields=pageNodes(root,'input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="reset"]),select,textarea').filter(visible);
 var badFields=fields.filter(function(n){return !hasName(n)});
 record('تسمية حقول الإدخال',!badFields.length,badFields.length+' حقل ظاهر بلا تسمية وصول واضحة.','medium',badFields[0]);
 var actions=pageNodes(root,'button,a[href],summary,[role="button"]').filter(visible);
 var unnamed=actions.filter(function(n){return !hasName(n)});
 record('تسمية الأزرار والروابط',!unnamed.length,unnamed.length+' عنصر تفاعلي ظاهر بلا اسم واضح.','medium',unnamed[0]);
 var emptyActions=actions.filter(function(n){var tag=n.tagName.toLowerCase();return (tag==='button'||n.getAttribute('role')==='button'||tag==='a')&&!String(n.textContent||'').trim()&&!String(n.getAttribute('aria-label')||'').trim()&&!String(n.getAttribute('aria-labelledby')||'').trim()});
 record('الأزرار والروابط الفارغة',!emptyActions.length,emptyActions.length+' عنصر تفاعلي بلا نص أو تسمية.','high',emptyActions[0]);
 var badLinks=actions.filter(function(n){if(n.tagName.toLowerCase()!=='a')return false;var href=String(n.getAttribute('href')||'').trim();return !href||/^javascript:/i.test(href)});
 record('وجهات الروابط',!badLinks.length,badLinks.length+' رابط بلا وجهة صالحة أو يستخدم javascript:.','medium',badLinks[0]);
 var imgs=pageNodes(root,'img').filter(visible),badAlt=imgs.filter(function(n){return !n.hasAttribute('alt')});
 record('النص البديل للصور',!badAlt.length,badAlt.length+' صورة ظاهرة بلا خاصية alt.','low',badAlt[0]);
 var broken=imgs.filter(function(n){return n.complete&&n.naturalWidth===0&&!!n.getAttribute('src')});
 record('تحميل الصور',!broken.length,broken.length+' صورة مكتملة التحميل لكن مصدرها لا يعرض صورة.','medium',broken[0]);
 var idNodes=pageNodes(root,'[id]'),idGroups=Object.create(null),emptyIdNodes=[];
 idNodes.forEach(function(n){
  var raw=n.getAttribute('id'),id=raw===null?'':String(raw);
  if(!id.trim()){emptyIdNodes.push(n);return}
  if(!idGroups[id])idGroups[id]=[];
  idGroups[id].push(n);
 });
 var duplicateIds=Object.keys(idGroups).filter(function(id){return idGroups[id].length>1});
 var duplicateEvidence=duplicateIds.map(function(id){return {identifier:id,count:idGroups[id].length,targets:idGroups[id].map(selectorFor)}});
 var emptyIdTargets=emptyIdNodes.map(selectorFor);
 var idDetails=[];
 if(duplicateEvidence.length)idDetails.push('معرفات مكررة: '+duplicateEvidence.slice(0,5).map(function(x){return '«'+x.identifier+'» ('+x.count+') في '+x.targets.slice(0,3).join('، ')}).join('؛ '));
 if(emptyIdTargets.length)idDetails.push('عناصر بمعرف فارغ: '+emptyIdTargets.slice(0,5).join('، '));
 record('تفرد معرفات العناصر',!duplicateEvidence.length&&!emptyIdNodes.length,idDetails.join('؛ ')||'لا توجد معرفات مكررة أو فارغة داخل محتوى الصفحة.','medium',duplicateEvidence.length?idGroups[duplicateEvidence[0].identifier][0]:(emptyIdNodes[0]||root),{duplicateIds:duplicateEvidence,emptyIdCount:emptyIdNodes.length,emptyIdTargets:emptyIdTargets});
 var category=vw<=560?'هاتف':vw<=900?'جهاز لوحي':'حاسوب';
 record('ملاءمة عرض الشاشة',true,'الفحص الحالي يعمل على '+category+' بعرض '+vw+'px وارتفاع '+vh+'px. لإكمال المقارنة افتح الصفحة على مقاس آخر.','info');
 var weight={high:18,medium:9,low:3,info:0},score=Math.max(0,100-findings.reduce(function(s,x){return s+(weight[x.severity]||0)},0));
 var counts={high:0,medium:0,low:0};findings.forEach(function(x){if(counts[x.severity]!==undefined)counts[x.severity]++});
 return {schemaVersion:3,generatedAt:new Date().toISOString(),page:{path:location.pathname,title:D.title||'',contentRoot:selectorFor(root)||'body',rootStrategy:root===body?'body fallback':'main landmark'},viewport:{width:vw,height:vh,documentWidth:dw,documentHeight:dh,horizontalOverflow:dw>vw+4,device:category},summary:{checks:checks.length,passed:checks.filter(function(x){return x.ok}).length,findings:findings.length,score:score,severity:counts},checks:checks,findings:findings,privacy:'فحص محلي لمحتوى الصفحة الفعلي فقط. تُستبعد منطقة التنقل العامة وأداة الفحص من تعداد المكونات. لا تُقرأ قيم الحقول أو محتويات النماذج ولا تُرسل بيانات الصفحة.'};
}
function install(){
 if(!D.body||D.querySelector('[data-tg-system-inspector]'))return;
 var style=node('style','');style.id='tg-si-inspector-style';
 style.textContent='.tg-si-inspector-open{position:fixed;z-index:99980;inset-inline-start:18px;bottom:22px;display:inline-flex;align-items:center;gap:8px;padding:11px 15px;border:1px solid rgba(255,255,255,.2);border-radius:999px;background:#172b46;color:#fff;box-shadow:0 10px 30px rgba(15,35,60,.25);font:800 13px/1.2 Arial,sans-serif;font-family:inherit;cursor:pointer}.tg-si-inspector-open:hover{background:#23466c}.tg-si-inspector-open:focus-visible,.tg-si-inspector-action:focus-visible{outline:3px solid #65b9e8;outline-offset:3px}.tg-si-inspector-overlay[hidden]{display:none!important}.tg-si-inspector-overlay{position:fixed;z-index:99990;inset:0;display:grid;place-items:center;padding:18px;background:rgba(8,18,32,.58);backdrop-filter:blur(4px);direction:rtl;font-family:inherit;color:#1b2b40}.tg-si-inspector-dialog{width:min(760px,calc(100vw - 28px));max-height:min(86vh,800px);display:flex;flex-direction:column;overflow:hidden;border:1px solid #dce5ef;border-radius:20px;background:#fff;box-shadow:0 24px 80px rgba(0,0,0,.28)}.tg-si-inspector-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:18px 20px;border-bottom:1px solid #e8edf3}.tg-si-inspector-title{margin:0;color:#172b46;font-size:1.05rem;font-weight:900}.tg-si-inspector-subtitle{margin:6px 0 0;color:#64748b;font-size:.78rem;line-height:1.7;overflow-wrap:anywhere}.tg-si-inspector-close{width:36px;height:36px;border:0;border-radius:10px;background:#f0f3f7;color:#334155;font-size:22px;cursor:pointer}.tg-si-inspector-body{padding:16px 20px 20px;overflow:auto}.tg-si-inspector-privacy{margin:0 0 14px;padding:10px 12px;border:1px solid #d9e8f3;border-radius:11px;background:#f5faff;color:#36536e;font-size:.74rem;line-height:1.7}.tg-si-inspector-actions{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px}.tg-si-inspector-action{border:1px solid #d9e2ec;border-radius:10px;padding:9px 13px;background:#fff;color:#28425e;font:700 .78rem Arial,sans-serif;font-family:inherit;cursor:pointer}.tg-si-inspector-action.primary{border-color:#1d5e83;background:#1d5e83;color:#fff}.tg-si-inspector-action:disabled{opacity:.5;cursor:not-allowed}.tg-si-inspector-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-bottom:12px}.tg-si-inspector-kpi{padding:11px;border:1px solid #e4eaf1;border-radius:12px;background:#f8fafc}.tg-si-inspector-kpi strong{display:block;color:#173451;font-size:1.2rem}.tg-si-inspector-kpi span{color:#64748b;font-size:.7rem}.tg-si-inspector-summary{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px;padding:13px;border:1px solid #e4eaf1;border-radius:13px;background:#f8fafc}.tg-si-inspector-summary strong{font-size:.92rem;color:#173451}.tg-si-inspector-summary span{font-size:.75rem;color:#53677e}.tg-si-inspector-results{display:grid;gap:8px;margin:0;padding:0;list-style:none}.tg-si-inspector-result{display:flex;align-items:flex-start;gap:10px;padding:11px 12px;border:1px solid #e4eaf1;border-radius:12px;background:#fff}.tg-si-inspector-mark{width:9px;height:9px;flex:none;margin-top:6px;border-radius:50%;background:#14845b}.tg-si-inspector-result.high .tg-si-inspector-mark{background:#c43d45}.tg-si-inspector-result.medium .tg-si-inspector-mark{background:#d28a24}.tg-si-inspector-result p{flex:1;margin:0;color:#30465d;font-size:.79rem;line-height:1.7}.tg-si-inspector-result strong{display:block;color:#1b334d;font-size:.82rem}.tg-si-inspector-locate{flex:none;border:1px solid #d9e2ec;border-radius:8px;padding:6px 8px;background:#f8fafc;color:#28425e;font:700 .7rem inherit;cursor:pointer}.tg-si-inspector-highlight{outline:3px solid #e09b35!important;outline-offset:4px!important;animation:tg-si-inspector-pulse .65s ease-in-out 2}@keyframes tg-si-inspector-pulse{50%{outline-color:#f6ce77}}.tg-si-inspector-status{min-height:20px;margin:10px 0 0;color:#64748b;font-size:.74rem}@media(max-width:650px){.tg-si-inspector-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:560px){.tg-si-inspector-open{inset-inline-start:12px;bottom:14px;padding:10px 12px;font-size:12px}.tg-si-inspector-overlay{padding:0;align-items:end}.tg-si-inspector-dialog{width:100%;max-height:88vh;border-radius:18px 18px 0 0}.tg-si-inspector-head{padding:14px}.tg-si-inspector-body{padding:12px 14px 18px}.tg-si-inspector-summary{align-items:flex-start;flex-direction:column}}';
 D.head.appendChild(style);
 var trigger=node('button','tg-si-inspector-open','◉ فحص بصري');trigger.id='tg-si-inspector-open';trigger.type='button';trigger.setAttribute('aria-label','فتح مركز فحص جودة الصفحة');trigger.setAttribute('data-tg-system-inspector','');
 var overlay=node('div','tg-si-inspector-overlay');overlay.id='tg-si-inspector-panel';overlay.hidden=true;overlay.setAttribute('data-tg-system-inspector','');
 var dialog=node('section','tg-si-inspector-dialog');dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');dialog.setAttribute('aria-labelledby','tg-si-inspector-title');
 var head=node('header','tg-si-inspector-head'),headCopy=node('div','');
 var title=node('h2','tg-si-inspector-title','مركز فحص جودة الصفحة');title.id='tg-si-inspector-title';
 var subtitle=node('p','tg-si-inspector-subtitle',(D.title||'صفحة مركز الأدوات')+' · '+location.pathname);headCopy.append(title,subtitle);
 var close=node('button','tg-si-inspector-close','×');close.type='button';close.setAttribute('aria-label','إغلاق الفحص');close.addEventListener('click',closePanel);head.append(headCopy,close);
 var body=node('div','tg-si-inspector-body');
 var privacy=node('p','tg-si-inspector-privacy','فحص محلي آمن: لا يقرأ قيم الحقول أو كلمات المرور أو محتويات النماذج، ولا يرسل محتوى الصفحة أو يحفظ التقارير.');
 var actions=node('div','tg-si-inspector-actions'),runButton=button('إعادة الفحص','tg-si-inspector-run',runAudit,'primary'),exportButton=button('تنزيل تقرير JSON','tg-si-inspector-export',exportReport);
 exportButton.disabled=true;actions.append(runButton,exportButton);
 var kpis=node('div','tg-si-inspector-kpis'),summary=node('div','tg-si-inspector-summary'),resultList=node('ul','tg-si-inspector-results'),status=node('p','tg-si-inspector-status','أُجري فحص أولي تلقائي خفيف لهذه الصفحة.');
 kpis.id='tg-si-inspector-kpis';summary.id='tg-si-inspector-summary';resultList.id='tg-si-inspector-results';status.id='tg-si-inspector-status';
 body.append(privacy,actions,kpis,summary,resultList,status);dialog.append(head,body);overlay.appendChild(dialog);D.body.append(trigger,overlay);
 var lastReport=null,previousSignature='';
 function closePanel(){overlay.hidden=true;trigger.focus()}
 function signature(report){return report.findings.map(function(x){return x.title+'|'+x.severity}).sort().join(';')}
 function renderReport(report,delta){
  kpis.textContent='';
  [{v:report.summary.score+'/100',l:'تقييم الجودة'},{v:report.summary.findings,l:'الملاحظات'},{v:report.summary.passed+'/'+report.summary.checks,l:'فحوصات ناجحة'},{v:report.summary.severity.high,l:'مشكلات حرجة'}].forEach(function(x){var card=node('div','tg-si-inspector-kpi');card.append(node('strong','',x.v),node('span','',x.l));kpis.appendChild(card)});
  summary.textContent='';summary.append(node('strong','',report.summary.findings?'توجد '+report.summary.findings+' ملاحظات تحتاج مراجعة':'لا توجد مشكلات مكتشفة'),node('span','',report.viewport.device+' · '+report.viewport.width+'px'+(delta===null?'':' · '+delta+' مشكلة جديدة')));
  resultList.textContent='';
  report.checks.forEach(function(check){
   var item=node('li','tg-si-inspector-result'+(check.ok?'':' '+check.severity)),mark=node('i','tg-si-inspector-mark',''),copy=node('p','');
   copy.append(node('strong','',check.title),D.createTextNode(check.detail));item.append(mark,copy);
   var targetSelector=check.target;
    if(!targetSelector&&check.title==='منطقة المحتوى الرئيسية'){
     var mainTargets=Array.prototype.slice.call(D.querySelectorAll('main'));
     targetSelector=selectorFor(mainTargets[1]||mainTargets[0]||body);
    }
    if(!check.ok&&targetSelector){
     var locate=button('تحديد الموضع','',function(){
      var target=null;try{target=D.querySelector(targetSelector)}catch(ignore){}
      if(!target){status.textContent='تعذر العثور على العنصر؛ ربما تغير محتوى الصفحة بعد الفحص. أعد الفحص.';return}
      target.scrollIntoView({behavior:'smooth',block:'center',inline:'nearest'});
      target.classList.add('tg-si-inspector-highlight');
      window.setTimeout(function(){target.classList.remove('tg-si-inspector-highlight')},2400);
      status.textContent='تم تحديد موضع المشكلة: '+check.title+'.';
     },'');
     locate.className='tg-si-inspector-locate';locate.setAttribute('aria-label','تحديد الموضع');
     item.appendChild(locate);
    }
   resultList.appendChild(item);
  });
  exportButton.disabled=false;
 }
 function runAudit(){
  runButton.disabled=true;exportButton.disabled=true;status.textContent='جارٍ فحص أبعاد الصفحة والعناصر وتسميات الوصول…';
  try{
   var report=audit(),sig=signature(report),delta=previousSignature?report.findings.filter(function(x){return previousSignature.split(';').indexOf(x.title+'|'+x.severity)<0}).length:null;
   lastReport=report;renderReport(report,delta);previousSignature=sig;
   status.textContent='اكتمل الفحص المحلي. '+new Intl.DateTimeFormat('ar',{timeStyle:'short'}).format(new Date(report.generatedAt))+'. المقارنة مؤقتة خلال الجلسة الحالية فقط.';
  }catch(error){status.textContent='تعذر إكمال الفحص: '+String(error&&error.message||error)}
  finally{runButton.disabled=false}
 }
 function exportReport(){
  if(!lastReport)return;
  var blob=new Blob([JSON.stringify(lastReport,null,2)],{type:'application/json;charset=utf-8'}),url=URL.createObjectURL(blob),link=D.createElement('a');
  link.href=url;link.download='page-quality-audit-'+new Date().toISOString().slice(0,10)+'.json';D.body.appendChild(link);link.click();link.remove();window.setTimeout(function(){URL.revokeObjectURL(url)},1200);
 }
 trigger.addEventListener('click',function(){overlay.hidden=false;runAudit();close.focus()});
 overlay.addEventListener('click',function(e){if(e.target===overlay)closePanel()});
 D.addEventListener('keydown',function(e){if(e.key==='Escape'&&!overlay.hidden)closePanel()});
 runAudit();
}
async function authorize(){
 try{var token=TG.getIdToken?await TG.getIdToken():'';if(!token)return false;var response=await fetch(base+'/api/admin/context',{method:'GET',headers:{Authorization:'Bearer '+token,'Accept':'application/json'},cache:'no-store'});if(!response.ok)return false;var context=await response.json();return context&&context.canManageSystemIntelligence===true}catch(ignore){return false}
}
function start(){authorize().then(function(allowed){if(allowed)install()})}
if(D.readyState==='loading')D.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();