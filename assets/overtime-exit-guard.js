(function(){
"use strict";
function ready(fn){if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",fn,{once:true});else fn();}
ready(function(){
 var root=document.getElementById("ot-app");if(!root)return;
 var dirty=false,pendingUrl="",busy=false,lastChange="";
 var ignored=/^(ot-help-button|ot-sync-workspaces|ot-dashboard-refresh|ot-assignment-refresh-groups|ot-assignment-cancel-edit|ot-employee-cancel|ot-reset-workspace-close|ot-reset-workspace-cancel)$/;
 function setDirty(reason){
  dirty=true;lastChange=reason||"تغييرات في بيانات العمل";
  var status=document.getElementById("ot-save-state");
  if(status){status.textContent="توجد تغييرات تحتاج إلى نسخة احتياطية";status.style.color="#b54708";}
  var badge=document.getElementById("ot-backup-required");if(badge)badge.hidden=false;
 }
 function setClean(){
  dirty=false;lastChange="";
  var status=document.getElementById("ot-save-state");
  if(status){status.textContent="تم تنزيل النسخة الاحتياطية";status.style.color="#067647";}
  var badge=document.getElementById("ot-backup-required");if(badge)badge.hidden=true;
 }
 var style=document.createElement("style");
 style.textContent="#ot-backup-required{display:inline-flex;align-items:center;gap:7px;padding:7px 11px;border-radius:9px;background:#fff4e5;color:#9a3412;font-size:12px;font-weight:700}#ot-backup-guard{position:fixed;inset:0;z-index:100000;background:#101828b8;display:none;align-items:center;justify-content:center;padding:18px}#ot-backup-guard.open{display:flex}#ot-backup-guard .box{width:min(520px,100%);background:#fff;color:#172b4d;border-radius:18px;padding:24px;box-shadow:0 24px 80px #0004;text-align:right}#ot-backup-guard h2{margin:0 0 10px;font-size:21px}#ot-backup-guard p{line-height:1.8;color:#475467}#ot-backup-guard .actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:18px}#ot-backup-guard button{border:0;border-radius:10px;padding:11px 16px;font:inherit;font-weight:700;cursor:pointer}#ot-backup-download{background:#175cd3;color:#fff}#ot-backup-cancel{background:#f2f4f7;color:#344054}";
 document.head.appendChild(style);
 var badge=document.createElement("span");badge.id="ot-backup-required";badge.hidden=true;badge.textContent="⚠ يلزم تنزيل نسخة احتياطية قبل المغادرة";
 var top=document.querySelector(".ot-topbar-actions");if(top)top.insertBefore(badge,top.firstChild);
 var modal=document.createElement("div");modal.id="ot-backup-guard";modal.setAttribute("role","dialog");modal.setAttribute("aria-modal","true");
 modal.innerHTML='<div class="box" dir="rtl"><h2>حماية بيانات التكليف</h2><p>توجد تغييرات لم تُدرج في نسخة احتياطية حديثة. لا يمكنك الانتقال من الأداة قبل تنزيل نسخة احتياطية صالحة. نزّل الملف واحتفظ به على جهازك، ثم ستتم متابعة الانتقال المطلوب.</p><p id="ot-backup-reason"></p><div class="actions"><button id="ot-backup-download" type="button">تنزيل النسخة الاحتياطية والمتابعة</button><button id="ot-backup-cancel" type="button">العودة إلى العمل</button></div></div>';
 document.body.appendChild(modal);
 function snapshot(){
  var api=window.TGOT;if(!api||!api.getState)throw new Error("لم تجهز بيانات الأداة بعد.");
  var s=api.getState(),spaces=Array.isArray(s.spaces)?s.spaces.slice():[];
  if(s.active&&!spaces.some(function(x){return x&&x.id===s.active.id;}))spaces.push(s.active);
  var cleaned=spaces.map(function(x){return JSON.parse(JSON.stringify(x));});
  if(!cleaned.length)throw new Error("لا توجد مساحة عمل لتصديرها.");
  return {format:"TG_OVERTIME_SESSION_BACKUP",version:1,createdAt:new Date().toISOString(),app:"حساب الأجر الإضافي",activeWorkspaceId:s.active&&s.active.id||"",workspaces:cleaned};
 }
 function download(){
  if(busy)return;busy=true;
  var button=document.getElementById("ot-backup-download"),old=button.textContent;
  button.disabled=true;button.textContent="يجري تجهيز النسخة...";
  try{
   var data=snapshot(),blob=new Blob([JSON.stringify(data,null,2)],{type:"application/json;charset=utf-8"});
   var url=URL.createObjectURL(blob),a=document.createElement("a");
   var stamp=new Date().toISOString().replace(/[:.]/g,"-");
   a.href=url;a.download="نسخة-احتياطية-الأجر-الإضافي-"+stamp+".json";
   document.body.appendChild(a);a.click();a.remove();
   window.setTimeout(function(){URL.revokeObjectURL(url);},30000);
   setClean();modal.classList.remove("open");
   var destination=pendingUrl;pendingUrl="";
   if(destination)window.location.assign(destination);
  }catch(error){alert(error.message||"تعذر إنشاء النسخة الاحتياطية.");}
  finally{busy=false;button.disabled=false;button.textContent=old;}
 }
 document.getElementById("ot-backup-download").addEventListener("click",download);
 document.getElementById("ot-backup-cancel").addEventListener("click",function(){pendingUrl="";modal.classList.remove("open");});
 function requestExit(url){
  if(!dirty){if(url)window.location.assign(url);return;}
  pendingUrl=url||"";
  document.getElementById("ot-backup-reason").textContent="سبب الحماية: "+lastChange;
  modal.classList.add("open");
 }
 root.addEventListener("input",function(e){if(e.target&&e.target.matches("input,select,textarea"))setDirty("تعديل حقل: "+(e.target.id||e.target.name||"بيانات"));},true);
 root.addEventListener("change",function(e){if(e.target&&e.target.matches("input,select,textarea"))setDirty("تغيير بيانات");},true);
 root.addEventListener("click",function(e){
  var b=e.target.closest("button");if(!b||b.disabled)return;
  if(b.id==="ot-backup-download"||b.id==="ot-backup-cancel")return;
  if(b.matches(".ot-tab,[data-goto],[data-settings-target]"))return;
  if(ignored.test(b.id||""))return;
  if(b.type==="submit"||/save|add|delete|remove|approve|submit|import|restore|reset|employee|assignment|policy|brand|export/i.test((b.id||"")+" "+b.textContent))setDirty("تنفيذ عملية أو تعديل بيانات");
 },true);
 document.addEventListener("click",function(e){
  var a=e.target.closest("a[href]");if(!a||a.hasAttribute("download")||a.target==="_blank")return;
  var href=a.getAttribute("href");if(!href||href.charAt(0)==="#")return;
  var dest=new URL(href,location.href);if(dest.href===location.href)return;
  if(dirty){e.preventDefault();e.stopPropagation();requestExit(dest.href);}
 },true);
 window.addEventListener("beforeunload",function(e){if(!dirty)return;e.preventDefault();e.returnValue="لديك تغييرات لم تُحفظ في نسخة احتياطية. نزّل النسخة قبل إغلاق الصفحة.";return e.returnValue;});
 var restoreButton=document.createElement("button");restoreButton.type="button";restoreButton.className="btn";restoreButton.id="ot-backup-restore";restoreButton.textContent="استعادة نسخة احتياطية";
 var fileInput=document.createElement("input");fileInput.type="file";fileInput.accept=".json,application/json";fileInput.hidden=true;fileInput.id="ot-backup-restore-file";
 if(top){top.insertBefore(restoreButton,badge.nextSibling);top.appendChild(fileInput);}
 restoreButton.addEventListener("click",function(){if(dirty&&!window.confirm("لديك تغييرات غير مدرجة في نسخة احتياطية. هل تريد استبدالها بالنسخة المختارة؟"))return;fileInput.click();});
 fileInput.addEventListener("change",function(){
  var file=fileInput.files&&fileInput.files[0];if(!file)return;
  var reader=new FileReader();
  reader.onload=function(){
   try{
    var data=JSON.parse(String(reader.result||""));
    if(!data||data.format!=="TG_OVERTIME_SESSION_BACKUP"||data.version!==1||!Array.isArray(data.workspaces)||!data.workspaces.length)throw new Error("ملف النسخة غير صالح أو غير مدعوم.");
    data.workspaces.forEach(function(w){if(!w||!w.id||!w.company||!Array.isArray(w.employees)||!Array.isArray(w.entries)||!Array.isArray(w.assignments))throw new Error("بنية إحدى مساحات العمل داخل النسخة غير مكتملة.");});
    var api=window.TGOT;if(!api||!api.getState)throw new Error("الأداة لم تكتمل تهيئتها.");
    var state=api.getState();state.spaces=data.workspaces;state.active=data.workspaces.find(function(w){return w.id===data.activeWorkspaceId;})||data.workspaces[0];
    state.remoteIds=new Set(data.workspaces.map(function(w){return w.id;}));
    if(api.render)api.render();setClean();alert("تمت استعادة النسخة إلى جلسة العمل الحالية. احتفظ بالملف الأصلي كنسخة أمان.");
   }catch(error){alert(error.message||"تعذرت استعادة النسخة.");}
   fileInput.value="";
  };
  reader.onerror=function(){alert("تعذرت قراءة ملف النسخة الاحتياطية.");fileInput.value="";};
  reader.readAsText(file,"utf-8");
 });
 window.TGOT_BACKUP_GUARD={isDirty:function(){return dirty;},markDirty:setDirty,download:download};
});
})();