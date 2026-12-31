(function(){
'use strict';
var $=function(id){return document.getElementById(id)},base=String((window.TGC||{})['رابط خادم الذكاء الاصطناعي']||'').replace(/\/$/,'');
var paths={pdf:'pdf-to-excel.html',ocr:'image-to-text.html',rec:'reconcile.html',account_tree:'account-tree.html',whiteboard:'whiteboard.html',certificates:'certificate-designer.html',transfer_memos:'transfer-memos.html',forms_center:'forms-center.html',team_tasks:'team-tasks.html',employee_academy:'academy.html',budget:'budget.html'};
function api(path,method,data,token){return fetch(base+path,{method:method||'GET',headers:Object.assign({'Accept':'application/json','Content-Type':'application/json'},token?{Authorization:'Bearer '+token}:{}),body:data?JSON.stringify(data):undefined,cache:'no-store'}).then(function(r){return r.json().catch(function(){return{}}).then(function(j){if(!r.ok)throw new Error(j.error&&j.error.message||'فشل الطلب ('+r.status+')');return j})})}
function token(){return TG.getIdToken().then(function(t){if(!t)throw new Error('سجّل الدخول بحساب مدير النظام.');return t})}
function status(message,bad){$('guest-status').textContent=message;$('guest-status').style.color=bad?'#b42318':''}
function copy(value){if(navigator.clipboard)return navigator.clipboard.writeText(value);var input=document.createElement('textarea');input.value=value;document.body.appendChild(input);input.select();document.execCommand('copy');input.remove();return Promise.resolve()}
function render(links){
 var box=$('guest-links-list');box.textContent='';
 if(!links.length){var empty=document.createElement('p');empty.className='guest-note';empty.textContent='لا توجد روابط ضيوف حتى الآن.';box.appendChild(empty);return}
 links.forEach(function(link){
  var row=document.createElement('article');row.className='guest-row';var info=document.createElement('div'),title=document.createElement('strong');title.textContent=link.label||link.toolId;info.appendChild(title);
  var meta=document.createElement('div');meta.className='guest-meta';
  [ 'الأداة: '+link.toolId,'الاستخدامات: '+link.uses+(link.maxUses===null?'':' / '+link.maxUses),'ينتهي: '+new Date(link.expiresAt).toLocaleString('ar') ].forEach(function(value){var span=document.createElement('span');span.textContent=value;meta.appendChild(span)});
  var state=document.createElement('span');state.className='guest-status';state.textContent=link.revokedAt?'ملغى':Number(link.expiresAt)<=Date.now()?'منتهي':'نشط';meta.appendChild(state);info.appendChild(meta);
  var actions=document.createElement('div');actions.className='guest-actions';
  var revoke=document.createElement('button');revoke.type='button';revoke.className='btn';revoke.textContent='إلغاء الرابط';revoke.disabled=!!link.revokedAt||Number(link.expiresAt)<=Date.now();
  revoke.addEventListener('click',function(){if(!confirm('هل تريد إلغاء رابط الضيف هذا فوراً؟'))return;revoke.disabled=true;token().then(function(t){return api('/api/guest-links/'+encodeURIComponent(link.id),'DELETE',null,t)}).then(load).catch(function(e){status(e.message,true);revoke.disabled=false})});
  actions.appendChild(revoke);row.appendChild(info);row.appendChild(actions);box.appendChild(row);
 });
}
function load(){return token().then(function(t){return api('/api/guest-links','GET',null,t)}).then(function(data){render(Array.isArray(data.links)?data.links:[])}).catch(function(e){$('guest-links-list').textContent='';var p=document.createElement('p');p.className='guest-note';p.textContent=e.message;$('guest-links-list').appendChild(p)})}
$('guest-create-form').addEventListener('submit',function(event){
 event.preventDefault();var button=$('guest-create'),days=Number($('guest-days').value),maxRaw=$('guest-max-uses').value.trim(),maxUses=maxRaw===''?null:Number(maxRaw);
 if(!Number.isInteger(days)||days<1||days>90){status('مدة الرابط يجب أن تكون من يوم إلى 90 يوماً.',true);return}
 if(maxUses!==null&&(!Number.isInteger(maxUses)||maxUses<1||maxUses>10000)){status('عدد الاستخدامات يجب أن يكون من 1 إلى 10000.',true);return}
 button.disabled=true;status('جارٍ إنشاء الرابط…');
 token().then(function(t){return api('/api/guest-links','POST',{toolId:$('guest-tool').value,label:$('guest-label').value.trim(),expiresInDays:days,maxUses:maxUses},t)})
 .then(function(data){var target=new URL(paths[data.toolId]||'index.html',location.href);target.searchParams.set('guest',data.token);return copy(target.href).then(function(){status('تم إنشاء الرابط ونسخه. احتفظ به؛ لا يمكن استعادة الرمز السري من القائمة لاحقاً.');$('guest-created-link').hidden=false;$('guest-created-link').textContent=target.href;return load()})})
 .catch(function(e){status(e.message,true)}).finally(function(){button.disabled=false});
});
$('guest-refresh').addEventListener('click',load);
load();
})();