(function(){
'use strict';
function openConfirmDialog(opts){
 opts=opts||{};
 return new Promise(function(resolve){
  var settled=false;
  var finish=function(val){if(settled)return;settled=true;dialog.close();dialog.remove();resolve(val)};
  var dialog=document.createElement('dialog');
  dialog.className='admin-dialog'+(opts.danger?' is-danger':'');
  dialog.setAttribute('dir','rtl');
  var form=document.createElement('form');
  form.className='admin-dialog-card';
  form.noValidate=true;
  var head=document.createElement('div');
  head.className='admin-dialog-head';
  if(opts.danger){
   var badge=document.createElement('span');
   badge.className='admin-dialog-badge';
   badge.textContent='إجراء حساس';
   head.appendChild(badge);
  }
  var title=document.createElement('h3');
  title.textContent=opts.title||'تأكيد الإجراء';
  head.appendChild(title);
  form.appendChild(head);
  if(opts.message){
   var body=document.createElement('p');
   body.className='admin-dialog-message';
   body.textContent=String(opts.message);
   form.appendChild(body);
  }
  var actions=document.createElement('div');
  actions.className='admin-dialog-actions';
  var okBtn=document.createElement('button');
  okBtn.type='submit';
  okBtn.className='btn '+(opts.danger?'admin-btn-danger':'primary');
  okBtn.textContent=opts.confirmText||'تأكيد';
  var cancelBtn=document.createElement('button');
  cancelBtn.type='button';
  cancelBtn.className='btn';
  cancelBtn.textContent=opts.cancelText||'إلغاء';
  cancelBtn.addEventListener('click',function(){finish(false)});
  actions.appendChild(okBtn);
  actions.appendChild(cancelBtn);
  form.appendChild(actions);
  form.addEventListener('submit',function(e){e.preventDefault();finish(true)});
  dialog.addEventListener('cancel',function(e){e.preventDefault();finish(false)});
  dialog.addEventListener('close',function(){if(!settled){settled=true;dialog.remove();resolve(false)}});
  dialog.appendChild(form);
  document.body.appendChild(dialog);
  dialog.showModal();
  okBtn.focus();
 });
}
function openPromptDialog(opts){
 opts=opts||{};
 return new Promise(function(resolve){
  var settled=false;
  var finish=function(val){if(settled)return;settled=true;dialog.close();dialog.remove();resolve(val)};
  var dialog=document.createElement('dialog');
  dialog.className='admin-dialog'+(opts.danger?' is-danger':'');
  dialog.setAttribute('dir','rtl');
  var form=document.createElement('form');
  form.className='admin-dialog-card';
  form.noValidate=true;
  var head=document.createElement('div');
  head.className='admin-dialog-head';
  if(opts.danger){
   var badge=document.createElement('span');
   badge.className='admin-dialog-badge';
   badge.textContent='تأكيد مطلوب';
   head.appendChild(badge);
  }
  var title=document.createElement('h3');
  title.textContent=opts.title||'إدخال مطلوب';
  head.appendChild(title);
  form.appendChild(head);
  if(opts.message){
   var body=document.createElement('p');
   body.className='admin-dialog-message';
   body.textContent=String(opts.message);
   form.appendChild(body);
  }
  var err=document.createElement('p');
  err.className='admin-dialog-error';
  err.setAttribute('role','alert');
  err.hidden=true;
  form.appendChild(err);
  var field=document.createElement('label');
  field.className='admin-field';
  var labelText=document.createElement('span');
  labelText.textContent=opts.label||'السبب أو النص المطلوب';
  field.appendChild(labelText);
  var input=opts.multiline?document.createElement('textarea'):document.createElement('input');
  if(opts.multiline)input.rows=3;else input.type='text';
  input.placeholder=opts.placeholder||'';
  input.value=opts.value||'';
  input.autocomplete='off';
  if(opts.expectedValue)input.setAttribute('dir','ltr');
  field.appendChild(input);
  form.appendChild(field);
  var actions=document.createElement('div');
  actions.className='admin-dialog-actions';
  var okBtn=document.createElement('button');
  okBtn.type='submit';
  okBtn.className='btn '+(opts.danger?'admin-btn-danger':'primary');
  okBtn.textContent=opts.confirmText||'متابعة';
  var cancelBtn=document.createElement('button');
  cancelBtn.type='button';
  cancelBtn.className='btn';
  cancelBtn.textContent=opts.cancelText||'إلغاء';
  cancelBtn.addEventListener('click',function(){finish(null)});
  actions.appendChild(okBtn);
  actions.appendChild(cancelBtn);
  form.appendChild(actions);
  form.addEventListener('submit',function(e){
   e.preventDefault();
   var raw=String(input.value||'').trim();
   if(opts.expectedValue){
    if(raw.toLowerCase()!==String(opts.expectedValue).trim().toLowerCase()){
     err.hidden=false;
     err.textContent=opts.mismatchMessage||'النص المدخل غير مطابق للقيمة المطلوبة.';
     input.focus();
     return;
    }
   }else if(opts.required&&!raw){
    err.hidden=false;
    err.textContent='هذا الحقل مطلوب للمتابعة.';
    input.focus();
    return;
   }
   finish(raw);
  });
  dialog.addEventListener('cancel',function(e){e.preventDefault();finish(null)});
  dialog.addEventListener('close',function(){if(!settled){settled=true;dialog.remove();resolve(null)}});
  dialog.appendChild(form);
  document.body.appendChild(dialog);
  dialog.showModal();
  input.focus();
 });
}

var $=function(id){return document.getElementById(id)};
var labels={
 ai_workspace:'المساعد الذكي',
 pdf:'تحويل PDF إلى Excel',
 ocr:'استخراج النص من الصور',
 rec:'مطابقة الملفات',
 account_tree:'صانع شجرة دليل الحسابات',
 budget:'الموازنة التقديرية',
 whiteboard:'استوديو الإبداع والتخطيط الذكي',
 certificates:'مصمم الشهادات',
 overtime:'نظام الأجر الإضافي',
 transfer_memos:'مذكرات التحويل',
 employee_academy:'أكاديمية تطوير الموظفين',
 forms_center:'مركز النماذج والمستندات',team_tasks:'إدارة التكليفات المشتركة',employee_custody:'إدارة عهد الموظفين',employee_goals:'منظومة الأهداف والإنجازات',
};
var internalToolLabels={transfer_memos:'مذكرات التحويل',overtime:'نظام الأجر الإضافي',employee_academy:'أكاديمية تطوير الموظفين'};
internalToolLabels.account_tree='صانع شجرة دليل الحسابات';
internalToolLabels.forms_center='مركز النماذج والمستندات';
internalToolLabels.team_tasks='إدارة التكليفات المشتركة';
internalToolLabels.employee_goals='منظومة الأهداف والإنجازات';
internalToolLabels.employee_custody='إدارة عهد الموظفين';

var memoSignLabels={
 memo_sign_accounts:'توقيع: الحسابات المالية',
 memo_sign_audit:'توقيع: المراجعة والتدقيق',
 memo_sign_finance:'توقيع: الإدارة المالية',
 memo_sign_management:'توقيع: الإدارة (الاعتماد النهائي)'
};
var aiIds=['ai_workspace'];
var memoSignIds=['memo_sign_accounts','memo_sign_audit','memo_sign_finance','memo_sign_management'];
var access={schemaVersion:2,defaults:{ai_workspace:false,ai_assistant:false,ai_writer:false,ai_report:false,ai_translate:false,ai_summarize:false,ai_self:false,ai_ideas:false,ai_proofread:false,pdf:true,ocr:true,rec:true,account_tree:false,budget:false,whiteboard:false,certificates:false,transfer_memos:false,overtime:false,employee_academy:true,forms_center:true,team_tasks:false,employee_custody:false,employee_goals:false},users:{},userNames:{}};
var registeredUsers=[],memberRequests=[],internalUserRequests=[],nextUserPage=null,adminToken='',usersLoading=false,accessDirty=false;
var adminContext=null,managementAccess={schemaVersion:1,users:{}},managementUsers=[],managementDirty=false;
var reminders=[],editingReminderId='';
var internalUsers=[],canCreateAdmins=false,internalSetupRequired=false,canReplaceOwner=false,replaceablePreviousUsername='';
var pendingSecurityRestore=null,securityRestoreRunning=false;
var systemSettingsState=null;
var systemModuleLabels={
 ai_workspace:'المساعد الذكي',
 pdf:'تحويل PDF إلى Excel',ocr:'استخراج النص من الصور',rec:'مطابقة الملفات',
 account_tree:'صانع شجرة دليل الحسابات',budget:'الموازنة التقديرية',whiteboard:'استوديو الإبداع والتخطيط الذكي',
 certificates:'مصمم الشهادات',transfer_memos:'مذكرات التحويل',forms_center:'مركز النماذج والمستندات',team_tasks:'إدارة التكليفات المشتركة',employee_goals:'منظومة الأهداف والإنجازات'
};

var base=String((window.TGC||{})['رابط خادم الذكاء الاصطناعي']||'').trim();while(base.charAt(base.length-1)==='/')base=base.slice(0,-1);
function say(message,bad){$('admin-status').textContent=message;$('admin-status').className='auth-card'+(bad?' danger':'')}
function markAccessDirty(){
 accessDirty=true;
 var bar=$('member-permissions-save-bar');if(bar)bar.hidden=false;
 var message=$('save-msg');
 if(message)message.textContent='توجد تغييرات غير محفوظة. اضغط «حفظ الصلاحيات» قبل مغادرة الصفحة.';
}
window.addEventListener('beforeunload',function(event){
 if(!accessDirty)return;
 event.preventDefault();event.returnValue='';
});
function request(path,method,data,token){
 return fetch(base+path,{method:method||'GET',headers:{'Authorization':'Bearer '+token,'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined})
 .then(function(r){return r.json().catch(function(){return{}}).then(function(j){if(!r.ok)throw new Error(j.error&&j.error.message||'فشل الطلب ('+r.status+')');return j})});
}
function renderBudgetMultiStageSummary(settings){
 var enabled=settings.multiStageEnabled===true;
 var count=Array.isArray(settings.approverUsernames)?settings.approverUsernames.length:0;
 $('budget-multi-stage-enabled').checked=enabled;
 $('budget-multi-stage-summary').textContent=enabled
  ?'الاعتماد متعدد المراحل مفعّل. عدد المسؤولين المحددين حالياً: '+count+' من 5.'
  :'الاعتماد متعدد المراحل متوقف. ستُستخدم المرحلة الأولى فقط، مع الاحتفاظ ببقية المراحل المحفوظة.';
}
function loadBudgetMultiStageSetting(){
 $('budget-multi-stage-status').textContent='جارٍ تحميل الإعداد…';
 request('/api/budgets/settings','GET',null,adminToken).then(function(settings){
  renderBudgetMultiStageSummary(settings);
  $('budget-multi-stage-status').textContent='تم تحميل إعداد الاعتماد.';
 }).catch(function(error){
  $('budget-multi-stage-status').textContent='تعذّر تحميل الإعداد: '+error.message;
 });
}
function saveBudgetMultiStageSetting(){
 var button=$('save-budget-multi-stage');
 button.disabled=true;
 request('/api/budgets/settings','PUT',{multiStageEnabled:$('budget-multi-stage-enabled').checked},adminToken).then(function(settings){
  renderBudgetMultiStageSummary(settings);
  $('budget-multi-stage-status').textContent='تم حفظ إعداد الاعتماد بنجاح.';
  say('تم حفظ إعداد الاعتماد متعدد المراحل.');
 }).catch(function(error){
  $('budget-multi-stage-status').textContent='تعذّر حفظ الإعداد: '+error.message;
 }).finally(function(){button.disabled=false});
}
function makeEmpty(message){var div=document.createElement('div');div.className='directory-empty';div.textContent=message;return div}
function makeCheck(labelText,checked,onChange,extraClass){
 var label=document.createElement('label');label.className=extraClass||'admin-check';
 var input=document.createElement('input');input.type='checkbox';input.checked=!!checked;input.addEventListener('change',function(){onChange(input.checked)});
 label.appendChild(input);label.appendChild(document.createTextNode(labelText));return label;
}
function renderDefaults(){
  var box=$('defaults');box.textContent='';
  var aiGroup=document.createElement('div');aiGroup.className='admin-default-group';
  var toolsGroup=document.createElement('div');toolsGroup.className='admin-default-group';
  var aiTitle=document.createElement('strong');aiTitle.textContent='أدوات الذكاء الاصطناعي';
  var toolsTitle=document.createElement('strong');toolsTitle.textContent='أدوات الملفات والميزانية والتصميم والتحويلات';
  var aiList=document.createElement('div');aiList.className='admin-default-list';
  var toolsList=document.createElement('div');toolsList.className='admin-default-list';
  Object.keys(labels).forEach(function(id){
   var control=makeCheck(labels[id],access.defaults[id]!==false,function(value){access.defaults[id]=value;markAccessDirty();renderDirectory()},'admin-check admin-default-check');
   control.querySelector('input').dataset.tool=id;
   (aiIds.indexOf(id)>=0?aiList:toolsList).appendChild(control);
  });
  aiGroup.appendChild(aiTitle);aiGroup.appendChild(aiList);
  toolsGroup.appendChild(toolsTitle);toolsGroup.appendChild(toolsList);
  box.appendChild(aiGroup);box.appendChild(toolsGroup);
}
function effective(email,id){
 var own=(access.users||{})[email]||{};
 return own[id]===undefined?access.defaults[id]!==false:own[id]===true;
}
function setPermission(email,id,value){
 if(!access.users[email])access.users[email]={};
 if(value===(access.defaults[id]!==false))delete access.users[email][id];
 else access.users[email][id]=value;
 if(!Object.keys(access.users[email]).length)delete access.users[email];
 markAccessDirty();
}
function renderDirectory(){
 var box=$('directory-list');if(!box)return;
 var search=String($('directory-search').value||'').trim().toLowerCase();
 var filtered=registeredUsers.filter(function(user){
  var name=String(user.displayName||(access.userNames||{})[user.email]||'').toLowerCase();
  var title=String(user.jobTitle||'').toLowerCase();
  var department=String(user.department||'').toLowerCase();
  return !search||user.email.indexOf(search)>=0||name.indexOf(search)>=0||title.indexOf(search)>=0||department.indexOf(search)>=0;
 });
 $('directory-count').textContent=registeredUsers.length
  ?'تم تحميل '+registeredUsers.length+' حساب'+(nextUserPage?' — توجد نتائج أخرى':' — اكتمل التحميل')
  :'لم يتم تحميل الحسابات بعد';
 box.textContent='';
 if(!filtered.length){
  box.appendChild(makeEmpty(registeredUsers.length?'لا توجد نتائج مطابقة للبحث.':'ستظهر الحسابات المسجلة هنا بعد تسجيل دخولها إلى مركز الأدوات.'));
 }
 filtered.forEach(function(user){
  var email=String(user.email||'').trim().toLowerCase();if(!email)return;
  var row=document.createElement('section');row.className='directory-row';
  var identity=document.createElement('div');identity.className='directory-email';
  var address=document.createElement('strong');address.dir=user.internal?'auto':'ltr';address.textContent=user.internal?(user.username+' · حساب داخلي'):email;identity.appendChild(address);
  var meta=document.createElement('div');meta.className='directory-meta';
  var state=document.createElement('span');state.className='status-pill'+(user.internal?(user.enabled?'':' pending'):(user.accountStatus==='suspended'?' pending':''));state.textContent=user.internal?(user.enabled?'حساب داخلي نشط':'حساب داخلي موقوف'):(user.accountStatus==='suspended'?'عضوية موقوفة':'عضوية نشطة');meta.appendChild(state);
  if(!user.internal&&user.emailVerified){var verified=document.createElement('span');verified.className='status-pill';verified.textContent='بريد مؤكد';meta.appendChild(verified)}
  if(!user.internal){
   var providerNames={password:'البريد وكلمة المرور','google.com':'Google'};
   var linked=(Array.isArray(user.linkedProviders)?user.linkedProviders:[]).map(function(id){return providerNames[id]||id});
   if(linked.length){var provider=document.createElement('span');provider.textContent='طرق الدخول المرتبطة: '+linked.join(' + ');meta.appendChild(provider)}
  }
  if(user.department){var department=document.createElement('span');department.textContent='القسم: '+user.department;meta.appendChild(department)}
  if(user.jobTitle){var title=document.createElement('span');title.textContent='المسمى: '+user.jobTitle;meta.appendChild(title)}
  if(user.isAdmin===true){var adminTag=document.createElement('span');adminTag.className='status-pill';adminTag.textContent=user.internal?(user.role==='owner'?'مدير النظام الرئيسي':'مدير نظام'):'مدير النظام';meta.appendChild(adminTag)}
  if(user.createdAt){var created=document.createElement('span');created.textContent='تاريخ التسجيل: '+formatDate(user.createdAt);meta.appendChild(created)}
  identity.appendChild(meta);
  var nameWrap=document.createElement('div');nameWrap.className='directory-name';
  var profileFields=document.createElement('div');profileFields.className='admin-grid';
  function profileField(labelText,value,maxLength,placeholder){
   var label=document.createElement('label');label.className='admin-field';label.appendChild(document.createTextNode(labelText));
   var input=document.createElement('input');input.type='text';input.maxLength=maxLength;input.value=value||'';input.placeholder=placeholder||'';label.appendChild(input);profileFields.appendChild(label);return input;
  }
  var nameInput=profileField('الاسم الظاهر',user.displayName||(access.userNames||{})[email]||'',80,'اسم العضو');
  var jobTitleInput=profileField('المسمى الوظيفي',user.jobTitle||'',100,'مثال: محاسب، مدير مالي');
  var employeeNumberInput=profileField('الرقم الوظيفي',user.employeeNumber||'',50,'اختياري');
  var departmentInput=profileField('القسم',user.department||'',100,'مثال: الشؤون المالية');
  var specializationInput=profileField('التخصص',user.specialization||'',120,'مثال: المحاسبة المالية');
  if(user.internal){nameInput.disabled=true;jobTitleInput.disabled=true;employeeNumberInput.disabled=true;departmentInput.disabled=true;specializationInput.disabled=true;}
  else{
   var saveProfile=document.createElement('button');saveProfile.type='button';saveProfile.className='btn';saveProfile.textContent='حفظ بيانات الحساب';
   saveProfile.addEventListener('click',function(){
    saveProfile.disabled=true;
    request('/api/admin/users/profile','POST',{uid:user.uid,displayName:nameInput.value.trim(),jobTitle:jobTitleInput.value.trim(),employeeNumber:employeeNumberInput.value.trim(),department:departmentInput.value.trim(),specialization:specializationInput.value.trim()},adminToken)
     .then(function(){
      user.displayName=nameInput.value.trim();user.jobTitle=jobTitleInput.value.trim();user.employeeNumber=employeeNumberInput.value.trim();user.department=departmentInput.value.trim();user.specialization=specializationInput.value.trim();
      access.userNames=access.userNames||{};
      if(user.displayName)access.userNames[email]=user.displayName;else delete access.userNames[email];
      $('directory-status').textContent='تم تحديث بيانات الحساب المرتبط بالبريد '+email+' بنجاح.';
      renderDirectory();
     })
     .catch(function(error){$('directory-status').textContent='تعذّر تحديث بيانات الحساب: '+error.message})
     .finally(function(){saveProfile.disabled=false});
   });
   profileFields.appendChild(saveProfile);
  }
  nameWrap.appendChild(profileFields);
  var accessDetails=document.createElement('details');accessDetails.className='directory-access';
  var accessSummary=document.createElement('summary');
  function updateAccessSummary(){
   var count=Object.keys(labels).filter(function(id){return user.isAdmin===true||effective(email,id)}).length;
   accessSummary.textContent=user.isAdmin===true?'صلاحيات المدير محمية':('صلاحيات الأدوات · '+count+' من '+Object.keys(labels).length+' متاحة');
  }
  updateAccessSummary();accessDetails.appendChild(accessSummary);
  var matrix=document.createElement('div');matrix.className='directory-permissions';matrix.setAttribute('aria-label','صلاحيات '+email);
  Object.keys(labels).forEach(function(id){
   var control=makeCheck(labels[id],user.isAdmin===true||effective(email,id),function(value){
    setPermission(email,id,value);updateAccessSummary();
   },'directory-permission');
   if(user.isAdmin===true){control.classList.add('admin-locked');control.querySelector('input').disabled=true}
   matrix.appendChild(control);
  });
  accessDetails.appendChild(matrix);
  row.appendChild(identity);row.appendChild(nameWrap);row.appendChild(accessDetails);
  if(!user.internal){
   var memberActions=document.createElement('div');memberActions.className='reminder-actions';
   var toggleMember=document.createElement('button');toggleMember.type='button';toggleMember.className='btn';
   toggleMember.textContent=user.accountStatus==='suspended'?'إعادة تفعيل العضوية':'إيقاف العضوية مؤقتاً';
   toggleMember.addEventListener('click',async function(){
    var enable=user.accountStatus==='suspended';
    if(!enable&&!(await openConfirmDialog({title:'إيقاف العضوية',message:'سيُمنع هذا العضو من استخدام الأدوات حتى إعادة تفعيله. هل تريد إيقاف العضوية؟',confirmText:'إيقاف العضوية',danger:true})))return;
    toggleMember.disabled=true;
    request('/api/admin/users/status','POST',{uid:user.uid,enabled:enable},adminToken)
     .then(function(result){user.accountStatus=result.accountStatus;return loadRegisteredUsers(true)})
     .catch(function(error){$('directory-status').textContent='تعذّر تغيير حالة العضوية: '+error.message})
     .finally(function(){toggleMember.disabled=false});
   });
   memberActions.appendChild(toggleMember);
    if(adminContext&&adminContext.canManageMemberPermissions&&user.isAdmin!==true&&user.accountStatus!=='deleted'){
     var deleteMember=document.createElement('button');deleteMember.type='button';deleteMember.className='btn';deleteMember.textContent='حذف العضوية';
     deleteMember.addEventListener('click',async function(){
      var typed=await openPromptDialog({title:'حذف العضوية نهائياً',message:'لحذف العضوية نهائياً، اكتب البريد الإلكتروني كما يظهر تماماً: '+email,label:'البريد الإلكتروني للتأكيد',placeholder:email,expectedValue:email,mismatchMessage:'لم يتم الحذف: البريد المدخل لا يطابق العضوية.',confirmText:'متابعة',danger:true});
      if(typed===null)return;
      if(!(await openConfirmDialog({title:'تأكيد الحذف النهائي',message:'سيتم حذف صلاحيات وبيانات هذا العضو الخاصة من مركز الأدوات، ومحاولة حذف هوية Firebase أيضاً. لا يمكن التراجع عن هذا الإجراء. هل تريد المتابعة؟',confirmText:'حذف نهائياً',danger:true})))return;
      deleteMember.disabled=true;$('directory-status').textContent='جارٍ حذف العضوية وإنهاء الوصول…';
      try{
       var result=await request('/api/admin/users/delete','POST',{uid:user.uid,confirmEmail:email},adminToken);
       $('directory-status').textContent=result.firebaseIdentityDeleted
        ?'تم حذف عضوية '+email+' وهوية Firebase بنجاح.'
        :'تم حذف العضوية ومنعها من دخول مركز الأدوات، لكن تعذّر حذف هوية Firebase: '+(result.firebaseIdentityNote||'تحقق من صلاحية firebaseauth.users.delete لحساب الخدمة.');
       await Promise.all([loadRegisteredUsers(true),loadMemberRequests()]);
       if(adminContext&&adminContext.canManageGlobalSettings)loadInternalAudit();
      }catch(error){$('directory-status').textContent='تعذّر حذف العضوية: '+error.message}
      finally{deleteMember.disabled=false}
     });
     memberActions.appendChild(deleteMember);
    }
    row.appendChild(memberActions);
  }
  box.appendChild(row);
 });
 $('load-more-users').hidden=!nextUserPage;
}
function formatDate(value){
 var d=new Date(value);if(Number.isNaN(d.getTime()))return String(value);
 return new Intl.DateTimeFormat('ar',{year:'numeric',month:'short',day:'numeric'}).format(d);
}
async function loadRegisteredUsers(reset){
 if(usersLoading)return;
 usersLoading=true;
 var status=$('directory-status'),button=$('refresh-users'),more=$('load-more-users');
 status.textContent=reset?'جارٍ جلب الحسابات المسجلة…':'جارٍ تحميل بقية الحسابات…';
 button.disabled=true;more.disabled=true;
 if(reset){registeredUsers=[];nextUserPage=null}
 try{
  var path='/api/admin/users'+(nextUserPage?'?pageToken='+encodeURIComponent(nextUserPage):'');
  var result=await request(path,'GET',null,adminToken);
  var known=new Set(registeredUsers.map(function(x){return x.email}));
  (result.users||[]).forEach(function(user){if(user.email&&!known.has(user.email)){known.add(user.email);registeredUsers.push(user)}});
  nextUserPage=result.nextPageToken||null;
  status.textContent=nextUserPage?'تم تحميل الدفعة الحالية. يمكنك تحميل المزيد.':'تم تحميل قائمة الحسابات المتاحة بالكامل.';
  var activeCounter=$('member-summary-active');if(activeCounter)activeCounter.textContent=String(registeredUsers.filter(function(user){return !user.internal&&user.accountStatus!=='suspended'}).length);
  var suspendedCounter=$('member-summary-suspended');if(suspendedCounter)suspendedCounter.textContent=String(registeredUsers.filter(function(user){return !user.internal&&user.accountStatus==='suspended'}).length);
  renderDirectory();
 }catch(e){
  status.textContent='تعذّر تحميل الحسابات: '+e.message;
  $('directory-list').textContent='';$('directory-list').appendChild(makeEmpty(status.textContent));
  $('directory-count').textContent='تعذّر جلب القائمة';
 }finally{usersLoading=false;button.disabled=false;more.disabled=false}
}
function renderMemberRequests(){
 var box=$('member-requests-list');if(!box)return;
 box.textContent='';
 var count=memberRequests.length;
 $('member-requests-count').textContent=count+' طلب بانتظار المراجعة';
 if(!count){box.appendChild(makeEmpty('لا توجد طلبات عضوية معلّقة حالياً.'));return}
 memberRequests.forEach(function(application){
  var row=document.createElement('section');row.className='directory-row';
  var identity=document.createElement('div');identity.className='directory-email';
  var email=document.createElement('strong');email.textContent=application.email||'بريد غير معروف';email.dir='ltr';identity.appendChild(email);
  var meta=document.createElement('div');meta.className='directory-meta';
  var pending=document.createElement('span');pending.className='status-pill pending';pending.textContent='بانتظار قرار الإدارة';meta.appendChild(pending);
  var verification=document.createElement('span');verification.className='status-pill'+(application.emailVerified?'':' pending');verification.textContent=application.emailVerified?'البريد مؤكد':'البريد غير مؤكد';meta.appendChild(verification);
  var providerNames={password:'البريد وكلمة المرور','google.com':'Google'};
  var linked=(Array.isArray(application.linkedProviders)?application.linkedProviders:[]).map(function(id){return providerNames[id]||id});
  if(linked.length){var provider=document.createElement('span');provider.textContent='طرق الدخول المرتبطة: '+linked.join(' + ');meta.appendChild(provider)}
  if(application.signInProvider){var lastProvider=document.createElement('span');lastProvider.textContent=application.signInProvider==='google.com'?'آخر دخول: Google':application.signInProvider==='password'?'آخر دخول: البريد':'آخر دخول: '+application.signInProvider;meta.appendChild(lastProvider)}
  if(application.createdAt){var created=document.createElement('span');created.textContent='تاريخ الطلب: '+formatDate(application.createdAt);meta.appendChild(created)}
  identity.appendChild(meta);row.appendChild(identity);
  var fields=document.createElement('div');fields.className='admin-grid';
  function requestField(labelText,value,maxLength,placeholder){
   var label=document.createElement('label');label.className='admin-field';label.appendChild(document.createTextNode(labelText));
   var input=document.createElement('input');input.type='text';input.maxLength=maxLength;input.value=value||'';input.placeholder=placeholder||'';label.appendChild(input);fields.appendChild(label);return input;
  }
  var displayName=requestField('الاسم الظاهر',application.displayName,80,'اسم العضو');
  var jobTitle=requestField('المسمى الوظيفي',application.jobTitle||'',100,'مثال: محاسب، مدير موارد بشرية');
  var department=requestField('القسم',application.department||'',100,'مثال: الشؤون المالية');
  row.appendChild(fields);
  if(user.role==='assistant'&&adminContext&&adminContext.canManageMemberPermissions){
   var scopeBox=document.createElement('div');scopeBox.className='admin-grid';
   var scopeTitle=document.createElement('strong');scopeTitle.textContent='تفويضات المساعد';scopeBox.appendChild(scopeTitle);
   var scopeInputs=[];
   [['manage_tool_permissions','إدارة صلاحيات أدوات الموظفين'],['manage_academy_managers','إدارة مديري الأكاديمية'],['manage_system_intelligence','فحص النظام وإعداد تقارير التشخيص (قراءة فقط)'],['manage_team_tasks','إدارة التكليفات المشتركة ومراجعتها'],['manage_employee_goals','إدارة الأهداف ومؤشرات الأداء ضمن القسم']].forEach(function(item){
    var label=document.createElement('label');label.className='admin-check';var input=document.createElement('input');input.type='checkbox';input.value=item[0];input.checked=(user.assistantScopes||[]).includes(item[0]);label.appendChild(input);label.appendChild(document.createTextNode(item[1]));scopeBox.appendChild(label);scopeInputs.push(input);
   });
   var scopeSave=document.createElement('button');scopeSave.type='button';scopeSave.className='btn';scopeSave.textContent='حفظ تفويضات المساعد';
   scopeSave.addEventListener('click',function(){
    scopeSave.disabled=true;
    var scopes=scopeInputs.filter(function(input){return input.checked}).map(function(input){return input.value});
    request('/api/admin/internal-users/assistant-scopes','PUT',{username:user.username,assistantScopes:scopes},adminToken)
     .then(function(result){user.assistantScopes=result.assistantScopes;$('internal-users-status').textContent='تم تحديث تفويضات المساعد '+user.username+'.';if(adminContext&&adminContext.canManageGlobalSettings)loadInternalAudit()})
     .catch(function(error){$('internal-users-status').textContent='تعذّر تحديث التفويضات: '+error.message})
     .finally(function(){scopeSave.disabled=false});
   });
   scopeBox.appendChild(scopeSave);row.appendChild(scopeBox);
  }
  var actions=document.createElement('div');actions.className='reminder-actions';
  var approve=document.createElement('button');approve.type='button';approve.className='btn primary';approve.textContent='قبول العضوية';approve.disabled=!application.emailVerified;
  approve.title=application.emailVerified?'':'يجب على صاحب الحساب تأكيد البريد أولاً';
  approve.addEventListener('click',function(){
   approve.disabled=true;reject.disabled=true;
   request('/api/admin/member-requests/approve','POST',{uid:application.uid,displayName:displayName.value.trim(),jobTitle:jobTitle.value.trim(),department:department.value.trim()},adminToken)
    .then(function(){ $('member-requests-status').textContent='تم اعتماد عضوية '+application.email+' وتعيين بياناته الوظيفية والقسم.';return Promise.all([loadMemberRequests(),loadRegisteredUsers(true)]) })
    .catch(function(error){$('member-requests-status').textContent='تعذّر قبول الطلب: '+error.message})
    .finally(function(){approve.disabled=!application.emailVerified;reject.disabled=false});
  });
  var reject=document.createElement('button');reject.type='button';reject.className='btn';reject.textContent='رفض الطلب';
  reject.addEventListener('click',async function(){
   var reason=await openPromptDialog({title:'رفض طلب العضوية',message:'يمكنك كتابة سبب رفض طلب العضوية للبريد '+application.email,label:'سبب الرفض (اختياري)',placeholder:'سبب مختصر…',multiline:true,required:false,confirmText:'متابعة',danger:true});
   if(reason===null)return;
   if(!(await openConfirmDialog({title:'تأكيد رفض الطلب',message:'هل تريد رفض طلب العضوية للبريد '+application.email+'؟',confirmText:'رفض الطلب',danger:true})))return;
   approve.disabled=true;reject.disabled=true;
   request('/api/admin/member-requests/reject','POST',{uid:application.uid,reason:reason},adminToken)
    .then(function(){ $('member-requests-status').textContent='تم رفض طلب العضوية للبريد '+application.email+'.';return loadMemberRequests() })
    .catch(function(error){$('member-requests-status').textContent='تعذّر رفض الطلب: '+error.message})
    .finally(function(){approve.disabled=!application.emailVerified;reject.disabled=false});
  });
  actions.appendChild(approve);actions.appendChild(reject);row.appendChild(actions);box.appendChild(row);
 });
}
function renderInternalUserRequests(){
 var box=$('internal-user-requests-list');if(!box)return;
 box.textContent='';
 var count=$('internal-user-requests-count');if(count)count.textContent=internalUserRequests.length+' طلب بانتظار المراجعة';
 if(!internalUserRequests.length){box.appendChild(makeEmpty('لا توجد طلبات مستخدمين محليين معلّقة حالياً.'));return}
 internalUserRequests.forEach(function(application){
  var row=document.createElement('section');row.className='directory-row';
  var identity=document.createElement('div');identity.className='directory-email';
  var title=document.createElement('strong');title.textContent=(application.displayName||'مستخدم جديد')+' — '+application.username;title.dir='auto';identity.appendChild(title);
  var meta=document.createElement('div');meta.className='directory-meta';
  [application.jobTitle,application.department,application.employeeNumber?'الرقم الوظيفي: '+application.employeeNumber:'',application.specialization?'التخصص: '+application.specialization:'',application.createdAt?'تاريخ الطلب: '+formatDate(application.createdAt):''].filter(Boolean).forEach(function(value){
   var item=document.createElement('span');item.textContent=value;meta.appendChild(item);
  });
  var status=document.createElement('span');status.className='status-pill pending';status.textContent='بانتظار موافقة المدير';meta.appendChild(status);
  identity.appendChild(meta);row.appendChild(identity);
  var fields=document.createElement('div');fields.className='admin-grid';
  function requestField(labelText,value,maxLength,placeholder){
   var label=document.createElement('label');label.className='admin-field';label.appendChild(document.createTextNode(labelText));
   var input=document.createElement('input');input.type='text';input.maxLength=maxLength;input.value=value||'';input.placeholder=placeholder||'';input.dir='auto';label.appendChild(input);fields.appendChild(label);return input;
  }
  var displayName=requestField('الاسم الظاهر',application.displayName,80,'الاسم الكامل');
  var jobTitle=requestField('المسمى الوظيفي',application.jobTitle,100,'المسمى الوظيفي');
  var department=requestField('القسم',application.department,100,'القسم أو الإدارة');
  var employeeNumber=requestField('الرقم الوظيفي',application.employeeNumber,50,'اختياري');
  var specialization=requestField('التخصص',application.specialization,120,'اختياري');
  row.appendChild(fields);
  var actions=document.createElement('div');actions.className='reminder-actions';
  var approve=document.createElement('button');approve.type='button';approve.className='btn primary';approve.textContent='قبول وإنشاء الحساب';
  approve.addEventListener('click',async function(){
   if(displayName.value.trim().length<2||jobTitle.value.trim().length<2){$('internal-user-requests-status').textContent='أدخل الاسم الظاهر والمسمى الوظيفي قبل الموافقة.';return}
   if(!(await openConfirmDialog({title:'الموافقة على إنشاء مستخدم',message:'هل تريد الموافقة على إنشاء المستخدم المحلي "'+application.username+'"؟ سيُنشأ كمستخدم عادي دون صلاحيات إدارية.',confirmText:'موافقة وإنشاء'})))return;
   approve.disabled=true;reject.disabled=true;
   request('/api/admin/internal-user-requests/approve','POST',{
    username:application.username,displayName:displayName.value.trim(),jobTitle:jobTitle.value.trim(),
    department:department.value.trim(),employeeNumber:employeeNumber.value.trim(),specialization:specialization.value.trim()
   },adminToken).then(function(){
    $('internal-user-requests-status').textContent='تم اعتماد المستخدم المحلي '+application.username+' وإنشاء حسابه كمستخدم عادي.';
    return Promise.all([loadInternalUserRequests(),loadInternalUsers()]);
   }).catch(function(error){$('internal-user-requests-status').textContent='تعذّرت الموافقة على الطلب: '+error.message})
    .finally(function(){approve.disabled=false;reject.disabled=false});
  });
  var reject=document.createElement('button');reject.type='button';reject.className='btn';reject.textContent='رفض الطلب';
  reject.addEventListener('click',async function(){
   var reason=await openPromptDialog({title:'رفض طلب مستخدم محلي',message:'يمكنك كتابة سبب رفض الطلب لاسم الدخول '+application.username,label:'سبب الرفض (اختياري)',placeholder:'سبب مختصر…',multiline:true,required:false,confirmText:'متابعة',danger:true});
   if(reason===null)return;
   if(!(await openConfirmDialog({title:'تأكيد رفض الطلب',message:'هل تريد رفض طلب المستخدم المحلي "'+application.username+'"؟',confirmText:'رفض الطلب',danger:true})))return;
   approve.disabled=true;reject.disabled=true;
   request('/api/admin/internal-user-requests/reject','POST',{username:application.username,reason:reason},adminToken)
    .then(function(){$('internal-user-requests-status').textContent='تم رفض طلب المستخدم المحلي '+application.username+'.';return loadInternalUserRequests()})
    .catch(function(error){$('internal-user-requests-status').textContent='تعذّر رفض الطلب: '+error.message})
    .finally(function(){approve.disabled=false;reject.disabled=false});
  });
  actions.appendChild(approve);actions.appendChild(reject);row.appendChild(actions);box.appendChild(row);
 });
}
async function loadInternalUserRequests(){
 var status=$('internal-user-requests-status');if(!status)return;
 var button=$('refresh-internal-user-requests');if(button)button.disabled=true;
 status.textContent='جارٍ تحميل طلبات المستخدمين المحليين…';
 try{
  var result=await request('/api/admin/internal-user-requests','GET',null,adminToken);
  internalUserRequests=Array.isArray(result.requests)?result.requests:[];
  renderInternalUserRequests();
  status.textContent=internalUserRequests.length?'تم تحميل الطلبات المحلية المعلّقة.':'لا توجد طلبات مستخدمين محليين معلّقة.';
 }catch(error){internalUserRequests=[];renderInternalUserRequests();status.textContent='تعذّر تحميل الطلبات المحلية: '+error.message}
 finally{if(button)button.disabled=false}
}

async function loadMemberRequests(){
 var status=$('member-requests-status'),button=$('refresh-member-requests');if(!status||!button)return;
 button.disabled=true;status.textContent='جارٍ تحميل طلبات العضوية…';
 try{
  var result=await request('/api/admin/member-requests','GET',null,adminToken);
  memberRequests=Array.isArray(result.requests)?result.requests:[];
  var summary=result.summary||{};
  var pendingCounter=$('member-summary-pending');if(pendingCounter)pendingCounter.textContent=String(summary.pending===undefined?memberRequests.length:summary.pending);
  var rejectedCounter=$('member-summary-rejected');if(rejectedCounter)rejectedCounter.textContent=String(summary.rejected||0);
  renderMemberRequests();
  status.textContent=memberRequests.length?'تظهر الطلبات المعلّقة أدناه. لا يمكن القبول قبل تأكيد البريد.':'لا توجد طلبات عضوية معلّقة.';
 }catch(error){status.textContent='تعذّر تحميل طلبات العضوية: '+error.message;$('member-requests-list').textContent='';}
 finally{button.disabled=false}
}

async function saveAll(){
 var defaults={};
 document.querySelectorAll('#defaults input[data-tool]').forEach(function(input){defaults[input.dataset.tool]=input.checked});
 access.defaults=defaults;
 $('save-all').disabled=true;$('save-msg').textContent='جارٍ حفظ صلاحيات الأدوات والأسماء…';
 try{
  var payload={schemaVersion:2,defaults:access.defaults,users:access.users||{},userNames:access.userNames||{}};
  var result=await request('/api/admin/permissions','PUT',payload,adminToken);
  access=result.access||payload;
  if(!access.userNames)access.userNames={};
  accessDirty=false;$('save-msg').textContent='تم حفظ صلاحيات الأعضاء والأسماء بنجاح ✓';$('member-permissions-save-bar').hidden=true;
  renderDefaults();renderDirectory();
 }catch(e){$('save-msg').textContent='تعذّر الحفظ: '+e.message}
 finally{$('save-all').disabled=false}
}

function internalAuditActionLabel(action){
 var labels={
  login:'تسجيل دخول',owner_bootstrap:'تهيئة مالك النظام',user_created:'إنشاء حساب',user_deleted:'حذف حساب',
  member_deleted:'حذف عضوية بريدية',profile_updated:'تحديث الملف الوظيفي',
  management_permissions_updated:'تحديث صلاحيات موظفي الإدارة',password_reset_issued:'إصدار رمز استرداد',
  password_reset_completed:'إعادة تعيين كلمة المرور',password_changed:'تغيير كلمة المرور',
  account_enabled:'تفعيل حساب',account_disabled:'إيقاف حساب',sessions_revoked:'إنهاء الجلسات',
  owner_recovery_email_verification_sent:'إرسال رمز توثيق بريد الاسترداد',
  owner_recovery_email_verified:'توثيق بريد الاسترداد',owner_password_reset_requested:'طلب استرداد كلمة مرور المالك',
  owner_password_reset_completed:'إتمام استرداد كلمة مرور المالك',
  internal_assistant_deletion_started:'بدء حذف مساعد مدير النظام',
  system_settings_updated:'تحديث إعدادات النظام',system_backup_exported:'إنشاء نسخة احتياطية مشفرة',
  internal_assistant_deleted:'حذف مساعد مدير النظام',
   internal_manager_deletion_started:'بدء حذف مدير الإدارة',internal_manager_deleted:'حذف مدير الإدارة'
 };
 return labels[action]||action;
}
var internalAuditEvents=[],internalAuditNextPageToken=null,internalAuditLoading=false;
function internalAuditRoleLabel(role){
 return role==='owner'?'مالك النظام':role==='assistant'?'مساعد مدير النظام':role==='admin'?'مدير الإدارة':role==='user'?'مستخدم داخلي':role==='member'?'عضو بالبريد':'غير محدد';
}
function internalAuditQuery(reset){
 var params=new URLSearchParams();
 params.set('limit','50');
 var actor=$('internal-audit-actor-filter'),action=$('internal-audit-action-filter');
 var from=$('internal-audit-from'),to=$('internal-audit-to');
 if(actor&&actor.value.trim())params.set('actor',actor.value.trim());
 if(action&&action.value)params.set('action',action.value);
 if(from&&from.value)params.set('from',from.value);
 if(to&&to.value)params.set('to',to.value);
 if(!reset&&internalAuditNextPageToken)params.set('pageToken',internalAuditNextPageToken);
 return params.toString();
}
async function loadInternalAudit(reset){
 var status=$('internal-audit-status'),box=$('internal-audit-list'),more=$('internal-audit-load-more');
 if(!status||!box||internalAuditLoading)return;
 if(reset!==false){internalAuditEvents=[];internalAuditNextPageToken=null;box.textContent='';}
 internalAuditLoading=true;
 status.textContent=internalAuditNextPageToken?'جارٍ تحميل السجلات التالية…':'جارٍ تحميل سجل النشاط وتطبيق عوامل التصفية…';
 if(more)more.disabled=true;
 try{
  var result=await request('/api/admin/internal-audit?'+internalAuditQuery(reset===false),'GET',null,adminToken);
  var events=Array.isArray(result.events)?result.events:[];
  internalAuditEvents=internalAuditEvents.concat(events);
  internalAuditNextPageToken=result.nextPageToken||null;
  if(reset!==false)box.textContent='';
  if(!internalAuditEvents.length)box.appendChild(makeEmpty(result.hasMore?'لا توجد نتائج مطابقة في هذه الصفحة؛ يمكنك تحميل الصفحة التالية.':'لا توجد سجلات مطابقة لعوامل التصفية.'));
  events.forEach(function(event){
   var row=document.createElement('article');row.className='reminder-admin-row';
   var head=document.createElement('div');head.className='reminder-head';
   var action=document.createElement('strong');action.textContent=internalAuditActionLabel(event.action);head.appendChild(action);
   var actor=document.createElement('span');actor.className='status-pill';actor.textContent='بواسطة: '+String(event.actor||'—');head.appendChild(actor);
   row.appendChild(head);
   var meta=document.createElement('small');meta.className='muted';
   var date=event.at?new Intl.DateTimeFormat('ar',{dateStyle:'medium',timeStyle:'short'}).format(new Date(event.at)):'';
   meta.textContent='الصلاحية: '+internalAuditRoleLabel(event.actorRole)+(event.target?' · المستهدف: '+event.target:'')+' · '+date;
   row.appendChild(meta);
   box.appendChild(row);
  });
  status.textContent='المعروض '+internalAuditEvents.length+' سجل'+(internalAuditNextPageToken?' · توجد صفحات أخرى':' · وصلت إلى أحدث/أقدم السجلات المطابقة')+'. مدة الاحتفاظ 180 يوماً.';
  if(more){more.hidden=!internalAuditNextPageToken;more.disabled=false;}
 }catch(error){
  status.textContent='تعذّر تحميل سجل النشاط: '+error.message;
  if(more)more.disabled=false;
 }finally{internalAuditLoading=false;}
}
function internalAuditCsvCell(value){
 var text=String(value==null?'':value);
 var first=text.trim().charAt(0);if(first==='='||first==='+'||first==='-'||first==='@')text="'"+text;
 return '"'+text.replace(/"/g,'""')+'"';
}
async function exportInternalAudit(){
 var button=$('export-internal-audit'),status=$('internal-audit-status');
 if(!button||!status)return;
 button.disabled=true;
 status.textContent='جارٍ تجهيز جميع صفحات سجل النشاط المطابقة للتصفية…';
 try{
  var baseParams=new URLSearchParams(internalAuditQuery(true));
  baseParams.set('limit','100');
  var allEvents=[],cursor=null,pages=0;
  do{
   var pageParams=new URLSearchParams(baseParams.toString());
   if(cursor)pageParams.set('pageToken',cursor);
   var result=await request('/api/admin/internal-audit?'+pageParams.toString(),'GET',null,adminToken);
   var pageEvents=Array.isArray(result.events)?result.events:[];
   allEvents=allEvents.concat(pageEvents);
   cursor=result.nextPageToken||null;
   pages++;
   status.textContent='جارٍ جمع السجلات للتصدير: '+allEvents.length+' سجل…';
   if(allEvents.length>50000)throw new Error('نتائج التصفية تتجاوز 50,000 سجل. ضيّق نطاق التاريخ أو استخدم تصديراً أصغر.');
   if(pages>1000)throw new Error('تجاوز تصدير السجل الحد الآمن لعدد الصفحات.');
  }while(cursor);
  if(!allEvents.length){status.textContent='لا توجد سجلات مطابقة للتصدير.';return;}
  var headers=['التاريخ','الإجراء','المنفذ','نوع الحساب','الصلاحية','الحساب المستهدف','النتيجة'];
  var rows=allEvents.map(function(event){
   return [event.at||'',internalAuditActionLabel(event.action),event.actor||'',event.actorType||'',internalAuditRoleLabel(event.actorRole),event.target||'',event.result||'success'];
  });
  var csv='\uFEFF'+[headers].concat(rows).map(function(row){return row.map(internalAuditCsvCell).join(',')}).join('\r\n');
  var blob=new Blob([csv],{type:'text/csv;charset=utf-8'});
  var url=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=url;link.download='tools-center-audit-'+new Date().toISOString().slice(0,10)+'.csv';
  document.body.appendChild(link);link.click();link.remove();URL.revokeObjectURL(url);
  status.textContent='تم تصدير جميع السجلات المطابقة: '+allEvents.length+' سجل.';
 }catch(error){status.textContent='تعذّر تصدير سجل النشاط: '+error.message}
 finally{button.disabled=false}
}
function internalRoleLabel(role){return role==='owner'?'مالك النظام':role==='admin'?'مدير الإدارة':role==='assistant'?'مساعد مدير النظام':'موظف'}
function renderInternalUsers(){
 var box=$('internal-users-list');if(!box)return;box.textContent='';
 var canResetOwner=window.TG&&typeof TG.canResetOwnerAccount==='function'&&TG.canResetOwnerAccount();
 if(!internalUsers.length){box.appendChild(makeEmpty('لا توجد حسابات داخلية حتى الآن.'));return}
 internalUsers.forEach(function(user){
  var row=document.createElement('article');row.className='reminder-admin-row';
  var head=document.createElement('div');head.className='reminder-head';
  var title=document.createElement('strong');title.textContent=(user.displayName||user.username)+' — '+user.username;head.appendChild(title);
  var status=document.createElement('span');status.className='status-pill'+(user.enabled?'':' pending');status.textContent=user.deletionPending?'الحذف قيد الإكمال':user.enabled?'نشط':'موقوف';head.appendChild(status);
  row.appendChild(head);
  var meta=document.createElement('small');meta.className='muted';
  meta.textContent=internalRoleLabel(user.role)+(user.jobTitle?' · '+user.jobTitle:' · لم يحدد المسمى الوظيفي')+' · '+(user.lastLoginAt?'آخر دخول: '+formatDate(user.lastLoginAt):'لم يسجل الدخول بعد')+' · الجلسات النشطة: '+Number(user.activeSessions||0)+(user.mustChangePassword?' · يتطلب تغيير كلمة المرور':'');
  row.appendChild(meta);
  if(!user.deletionPending&&(user.role==='user'||adminContext&&adminContext.canManageMemberPermissions)){
   var profile=document.createElement('div');profile.className='admin-grid';
   function profileField(labelText,value,maxLength){
    var label=document.createElement('label');label.className='admin-field';label.appendChild(document.createTextNode(labelText));
    var input=document.createElement('input');input.type='text';input.maxLength=maxLength;input.value=value||'';label.appendChild(input);profile.appendChild(label);return input;
   }
   var profileName=profileField('الاسم الظاهر',user.displayName||user.username,80);
   var profileTitle=profileField('المسمى الوظيفي',user.jobTitle||'',100);
   var profileEmployeeNumber=profileField('الرقم الوظيفي',user.employeeNumber||'',50);
    var profileDepartment=profileField('القسم',user.department||'',100);
    var profileSpecialization=profileField('التخصص',user.specialization||'',120);
    var profileSave=document.createElement('button');profileSave.type='button';profileSave.className='btn';profileSave.textContent='حفظ بيانات الحساب';
   profileSave.addEventListener('click',function(){
    profileSave.disabled=true;
    request('/api/admin/internal-users/profile','POST',{username:user.username,displayName:profileName.value.trim(),jobTitle:profileTitle.value.trim(),employeeNumber:profileEmployeeNumber.value.trim(),department:profileDepartment.value.trim(),specialization:profileSpecialization.value.trim()},adminToken)
     .then(function(){ $('internal-users-status').textContent='تم تحديث بيانات '+user.username+' بنجاح.';return loadInternalUsers() })
     .catch(function(error){$('internal-users-status').textContent='تعذّر تحديث البيانات: '+error.message})
     .finally(function(){profileSave.disabled=false});
   });
   profile.appendChild(profileSave);row.appendChild(profile);
  }
  var actions=document.createElement('div');actions.className='reminder-actions';
  if(!user.deletionPending&&(user.role==='user'||adminContext&&adminContext.canManageMemberPermissions)&&(user.role!=='owner'||canResetOwner)){
   var reset=document.createElement('button');reset.type='button';reset.className='btn';reset.textContent='إصدار رمز استرداد';
   reset.addEventListener('click',function(){
    reset.disabled=true;
    request('/api/admin/internal-users/reset-password','POST',{username:user.username},adminToken).then(function(result){
     var out=$('internal-reset-output');out.hidden=false;out.textContent='رمز استرداد حساب '+user.username+' صالح لمدة 30 دقيقة ويُستخدم مرة واحدة: '+result.resetCode+' — سلّمه للمستخدم عبر قناة آمنة. هذا الرمز ليس كلمة المرور الجديدة.';
     $('internal-users-status').textContent='صدر رمز الاسترداد. لم يتم عرض كلمة مرور المستخدم أو إنشاؤها نيابة عنه.';
     if(adminContext&&adminContext.canManageGlobalSettings)loadInternalAudit();
    }).catch(function(error){$('internal-users-status').textContent='تعذّر إصدار رمز الاسترداد: '+error.message}).finally(function(){reset.disabled=false});
   });
   actions.appendChild(reset);
  }
  if(!user.deletionPending&&(user.role==='user'||adminContext&&adminContext.canManageMemberPermissions&&(user.role==='admin'||user.role==='assistant'))){
   var toggle=document.createElement('button');toggle.type='button';toggle.className='btn';toggle.textContent=user.enabled?'إيقاف الحساب':'تفعيل الحساب';
   toggle.addEventListener('click',function(){
    toggle.disabled=true;
    request('/api/admin/internal-users/status','POST',{username:user.username,enabled:!user.enabled},adminToken)
     .then(function(){return loadInternalUsers()})
     .catch(function(error){$('internal-users-status').textContent='تعذّر تحديث الحساب: '+error.message})
     .finally(function(){toggle.disabled=false});
   });
   actions.appendChild(toggle);
   var revoke=document.createElement('button');revoke.type='button';revoke.className='btn';revoke.textContent='إنهاء كل الجلسات';
   revoke.disabled=Number(user.activeSessions||0)===0;
   revoke.addEventListener('click',async function(){
    if(!(await openConfirmDialog({title:'إنهاء جلسات المستخدم',message:'سيتم تسجيل خروج الحساب '+user.username+' من جميع الأجهزة. هل تريد المتابعة؟',confirmText:'إنهاء الجلسات',danger:true})))return;
    revoke.disabled=true;
    request('/api/admin/internal-users/status','POST',{username:user.username,action:'revoke-sessions'},adminToken)
     .then(function(){return adminContext&&adminContext.canManageGlobalSettings?Promise.all([loadInternalUsers(),loadInternalAudit()]):loadInternalUsers()})
     .catch(function(error){$('internal-users-status').textContent='تعذّر إنهاء الجلسات: '+error.message})
     .finally(function(){revoke.disabled=false});
   });
   actions.appendChild(revoke);
  }else if(user.role==='owner'){
   var ownerTag=document.createElement('span');ownerTag.className='muted';ownerTag.textContent='الحساب الرئيسي محمي من الإيقاف والحذف.';actions.appendChild(ownerTag);
  }else if(user.role==='admin'){
   var legacyAdminTag=document.createElement('span');legacyAdminTag.className='muted';legacyAdminTag.textContent='حساب مدير الإدارة؛ لا تظهر إدارة هذا الحساب إلا لمالك النظام.';actions.appendChild(legacyAdminTag);
  }
  if((user.role==='user'||user.role==='assistant'||user.role==='admin')&&adminContext&&adminContext.isOwner===true&&adminContext.role==='owner'){
   var deleteInternal=document.createElement('button');deleteInternal.type='button';deleteInternal.className='btn';
   deleteInternal.textContent=user.deletionPending?'استكمال الحذف':user.role==='admin'?'حذف مدير الإدارة':user.role==='assistant'?'حذف مساعد المدير':'حذف المستخدم';
   deleteInternal.addEventListener('click',async function(){
    var label=user.role==='admin'?'مدير الإدارة':user.role==='assistant'?'مساعد مدير النظام':'المستخدم';
    var typed=await openPromptDialog({title:'حذف '+label+' نهائياً',message:'لحذف '+label+' نهائياً، اكتب اسم المستخدم كما يظهر تماماً: '+user.username,label:'اسم المستخدم للتأكيد',placeholder:user.username,expectedValue:user.username,mismatchMessage:'لم يتم الحذف: اسم المستخدم غير مطابق.',confirmText:'متابعة',danger:true});
    if(typed===null)return;
    var consequences='سيتم حذف '+label+' '+user.username+'، وإنهاء جميع جلساته وإزالة صلاحياته وتفويضاته وبياناته الخاصة. ستبقى بيانات العمل المشتركة وسجل التدقيق. لا يمكن التراجع عن هذا الإجراء.';
    if(!(await openConfirmDialog({title:'تأكيد الحذف النهائي',message:consequences+' هل تريد المتابعة؟',confirmText:'حذف نهائياً',danger:true})))return;
    deleteInternal.disabled=true;$('internal-users-status').textContent='جارٍ حذف '+label+'…';
    try{
     var deleted=await request('/api/admin/internal-users/delete','POST',{username:user.username,confirmUsername:user.username},adminToken);
     $('internal-users-status').textContent='تم حذف '+(deleted.role==='admin'?'مدير الإدارة ':deleted.role==='assistant'?'مساعد مدير النظام ':'الحساب ')+user.username+' وإنهاء جلساته وإلغاء تفويضاته.';
     await Promise.all([loadInternalUsers(),loadManagementPermissions()]);
     if(adminContext&&adminContext.canManageGlobalSettings)loadInternalAudit();
    }catch(error){$('internal-users-status').textContent='تعذّر حذف الحساب: '+error.message}
    finally{deleteInternal.disabled=false}
   });
   actions.appendChild(deleteInternal);
  }
  row.appendChild(actions);box.appendChild(row);
 });
}
async function loadInternalUsers(){
 var status=$('internal-users-status');if(!status)return;
 status.textContent='جارٍ تحميل الحسابات الداخلية…';
 try{
  var result=await request('/api/admin/internal-users','GET',null,adminToken);
  internalUsers=Array.isArray(result.users)?result.users:[];
  internalSetupRequired=result.setupRequired===true;
  canCreateAdmins=result.canCreateAdmins===true;
   canReplaceOwner=result.canReplaceOwner===true;
   replaceablePreviousUsername=String(result.replaceablePreviousUsername||'');
  var previousPicker=$('replacement-owner-current-username');
  if(previousPicker){
   previousPicker.textContent='';
   var prompt=document.createElement('option');prompt.value='';prompt.textContent='تحديد تلقائي عند وجود حساب واحد';previousPicker.appendChild(prompt);
   var candidates=internalUsers.filter(function(user){return user.enabled&&(user.role==='owner'||user.role==='admin')});
   candidates.forEach(function(user){
    var option=document.createElement('option');option.value=user.username;
    option.textContent=(user.displayName||user.username)+' — '+user.username+' ('+internalRoleLabel(user.role)+')';
    previousPicker.appendChild(option);
   });
   if(replaceablePreviousUsername)previousPicker.value=replaceablePreviousUsername;
   else if(candidates.length===1)previousPicker.value=candidates[0].username;
  }
  $('internal-bootstrap-box').hidden=!result.canBootstrap;
  $('internal-create-box').hidden=internalSetupRequired;
  $('owner-replacement-box').hidden=!(adminContext&&(adminContext.isOwner||canReplaceOwner));
   $('owner-replacement-locked').hidden=canReplaceOwner;
   $('replace-owner').disabled=!canReplaceOwner;
  $('internal-role-field').hidden=!canCreateAdmins;
  if(!canCreateAdmins)$('internal-role').value='user';
  var assistantRoleOption=$('internal-assistant-role-option');
  var mayCreateAssistant=!!(adminContext&&adminContext.isOwner===true&&adminContext.role==='owner');
  if(assistantRoleOption)assistantRoleOption.hidden=!mayCreateAssistant;
  if(!mayCreateAssistant&&$('internal-role').value==='assistant')$('internal-role').value='user';
  if(internalSetupRequired&&!result.canBootstrap){
   status.textContent='لم يتم إنشاء مدير النظام الرئيسي بعد. استخدم حساب مدير الموقع الحالي لإتمام التهيئة مرة واحدة.';
  }else{
   status.textContent='تم تحميل '+internalUsers.length+' حساب داخلي.';
  }
  renderInternalUsers();
 }catch(error){status.textContent='تعذّر تحميل الحسابات الداخلية: '+error.message}
}
async function replaceInternalOwner(){
 var username=$('replacement-owner-username').value.trim();
 var displayName=$('replacement-owner-display-name').value.trim()||'مدير النظام';
 var jobTitle=$('replacement-owner-job-title').value.trim()||'مالك النظام';
 if(!username){$('internal-users-status').textContent='أدخل اسم المستخدم الجديد.';return}
 if(!(await openConfirmDialog({title:'نقل ملكية الإدارة الرئيسية',message:'سيُنشأ حساب مدير رئيسي جديد باسم '+username+'، ثم سيُعطّل الحساب السابق وتُنهى جلساته ويُحذف. ستحتاج إلى تسجيل الدخول بالحساب الجديد وتغيير كلمة مروره. هل تريد المتابعة؟',confirmText:'نقل الملكية',danger:true})))return;
 var button=$('replace-owner');button.disabled=true;$('internal-users-status').textContent='جارٍ إنشاء المدير الجديد ونقل صلاحية الإدارة…';
 $('owner-replacement-output').hidden=true;
 try{
  if(!canReplaceOwner){
   $('internal-users-status').textContent='لا تملك الجلسة الحالية صلاحية استبدال المدير الرئيسي. راجع ملاحظة الصلاحيات أسفل قسم الاستبدال.';
   return;
  }
  var previousPicker=$('replacement-owner-current-username');
  var previousUsername=previousPicker?previousPicker.value:replaceablePreviousUsername;
  if(!previousUsername&&replaceablePreviousUsername)previousUsername=replaceablePreviousUsername;
  var result=await request('/api/admin/internal-users/replace-owner','POST',{username:username,displayName:displayName,jobTitle:jobTitle,previousUsername:previousUsername},adminToken);
  $('owner-temp-username').textContent=result.username;
  $('owner-temp-password').textContent=result.temporaryPassword;
  $('owner-replacement-output').hidden=false;
  internalUsers=internalUsers.filter(function(user){return user.username!==result.previousUsername});
  internalUsers.push({username:result.username,displayName:result.displayName,role:'owner',enabled:true,mustChangePassword:true,activeSessions:0});
  renderInternalUsers();
  $('internal-users-status').textContent=result.legacyAdminRevoked?
   'تم إنشاء المدير الجديد وإلغاء صلاحية حساب مدير الموقع القديم داخل مركز الأدوات بنجاح ✓':
   result.previousAccountRemoved?
    'تم إنشاء المدير الجديد وحذف الحساب السابق وإنهاء جلساته بنجاح ✓':
    'تم إنشاء المدير الجديد، لكن توجد ملاحظة في حذف الحساب السابق: '+(result.cleanupWarning||'يرجى مراجعة الحسابات.');
  if(result.cleanupWarning){$('internal-users-status').className=result.legacyAdminRevoked?'muted':'danger'}
 }catch(error){$('internal-users-status').textContent='تعذّر استبدال المدير الرئيسي: '+error.message}
 finally{button.disabled=false}
}
async function bootstrapInternalOwner(){
 var username=$('owner-username').value.trim(),password=$('owner-password').value,displayName=$('owner-display-name').value.trim(),jobTitle=$('owner-job-title').value.trim()||'مالك النظام';
 if(!username||password.length<10){$('internal-users-status').textContent='أدخل اسم المستخدم وكلمة مرور أولية لا تقل عن 10 أحرف.';return}
 var button=$('bootstrap-owner');button.disabled=true;$('internal-users-status').textContent='جارٍ إنشاء الحساب الرئيسي…';
 try{
  await request('/api/admin/internal-users/bootstrap','POST',{username,password,displayName,jobTitle},adminToken);
  $('owner-password').value='';$('internal-bootstrap-box').hidden=true;
  $('internal-users-status').textContent='تم إنشاء الحساب الرئيسي. سجّل الخروج من الحساب الحالي ثم ادخل بالحساب الجديد؛ سيُطلب منك تعيين كلمة مرور خاصة.';
  await loadInternalUsers();await loadInternalAudit();
 }catch(error){$('internal-users-status').textContent='تعذّر إنشاء الحساب الرئيسي: '+error.message}
 finally{button.disabled=false}
}
async function createInternalUser(){
 var username=$('internal-username').value.trim(),password=$('internal-password').value;
 var displayName=$('internal-display-name').value.trim(),jobTitle=$('internal-job-title').value.trim(),employeeNumber=$('internal-employee-number').value.trim(),department=$('internal-department').value.trim(),specialization=$('internal-specialization').value.trim(),role=$('internal-role').value;
 if(!username||password.length<10){$('internal-users-status').textContent='أدخل اسم مستخدم وكلمة مرور أولية لا تقل عن 10 أحرف.';return}
 var button=$('create-internal-user');button.disabled=true;$('internal-users-status').textContent='جارٍ إنشاء الحساب…';
 try{
  var assistantScopes=role==='assistant'?Array.prototype.filter.call(document.querySelectorAll('[data-assistant-scope]:checked'),function(input){return true}).map(function(input){return input.value}):[];
  await request('/api/admin/internal-users','POST',{action:'create',username,password,displayName,jobTitle,employeeNumber,department,specialization,role,assistantScopes},adminToken);
  $('internal-username').value='';$('internal-display-name').value='';$('internal-job-title').value='';$('internal-employee-number').value='';$('internal-department').value='';$('internal-specialization').value='';$('internal-password').value='';document.querySelectorAll('[data-assistant-scope]').forEach(function(input){input.checked=false});$('assistant-scopes-box').hidden=true;$('internal-role').value='user';
  $('internal-users-status').textContent='تم إنشاء الحساب. يجب على المستخدم تغيير كلمة المرور عند أول دخول.';
  await loadInternalUsers();
  if(adminContext&&adminContext.canManageMemberPermissions)await loadRegisteredUsers(true);
  if(adminContext&&adminContext.canManageGlobalSettings)await loadInternalAudit();
  if(adminContext&&adminContext.canManageInternalToolPermissions)await loadManagementPermissions();
 }catch(error){$('internal-users-status').textContent='تعذّر إنشاء الحساب: '+error.message}
 finally{button.disabled=false}
}

function markManagementDirty(){
 managementDirty=true;
 var status=$('management-permissions-status');
 if(status)status.textContent='توجد تغييرات غير محفوظة في صلاحيات موظفي الإدارة.';
}
function renderManagementPermissions(){
 var box=$('management-permissions-list');if(!box)return;box.textContent='';
 if(!managementUsers.length){box.appendChild(makeEmpty('لا توجد حسابات موظفين عادية بعد. أنشئ حساباً من قسم حسابات الدخول الداخلية ليظهر هنا.'));return}
 var search=String(($('management-search')||{}).value||'').trim().toLowerCase();
 var filtered=managementUsers.filter(function(user){return [user.displayName,user.username,user.jobTitle].some(function(value){return String(value||'').toLowerCase().indexOf(search)>=0})});
 var count=$('management-count');if(count)count.textContent='عرض '+filtered.length+' من '+managementUsers.length+' موظفين';
 if(!filtered.length){box.appendChild(makeEmpty('لا توجد نتائج مطابقة. جرّب الاسم أو اسم الدخول أو المسمى الوظيفي.'));return}
 filtered.forEach(function(user){
  var row=document.createElement('article');row.className='reminder-admin-row';
  var head=document.createElement('div');head.className='reminder-head';
  var name=document.createElement('strong');name.textContent=(user.displayName||user.username)+' — '+user.username;head.appendChild(name);
  var accountStatus=document.createElement('span');accountStatus.className='status-pill'+(user.enabled?'':' pending');accountStatus.textContent=user.enabled?'حساب نشط':'حساب موقوف';head.appendChild(accountStatus);
  row.appendChild(head);
  var meta=document.createElement('small');meta.className='muted';meta.textContent=user.jobTitle||'لم يحدد المسمى الوظيفي';row.appendChild(meta);
  var current=managementAccess.users[user.username]||{};
  var aiGroup=document.createElement('div');aiGroup.className='admin-default-group';
  var aiTitle=document.createElement('strong');aiTitle.textContent='أدوات الذكاء الاصطناعي';aiGroup.appendChild(aiTitle);
  var aiList=document.createElement('div');aiList.className='admin-default-list';
  var toolsGroup=document.createElement('div');toolsGroup.className='admin-default-group';
  var toolsTitle=document.createElement('strong');toolsTitle.textContent='أدوات الملفات والميزانيات والتحويلات والأجر الإضافي';toolsGroup.appendChild(toolsTitle);
  var toolsList=document.createElement('div');toolsList.className='admin-default-list';
  var signGroup=document.createElement('div');signGroup.className='admin-default-group';
  var signTitle=document.createElement('strong');signTitle.textContent='اعتمادات مذكرات التحويل';signGroup.appendChild(signTitle);
  var signList=document.createElement('div');signList.className='admin-default-list';
  var allIds=Object.keys(labels).concat(Object.keys(internalToolLabels),memoSignIds);
  allIds.forEach(function(id){
   var label=labels[id]||internalToolLabels[id]||memoSignLabels[id];
    var control=makeCheck(label,current[id]===true,function(value){
    if(!managementAccess.users[user.username])managementAccess.users[user.username]={};
    if(value)managementAccess.users[user.username][id]=true;
    else delete managementAccess.users[user.username][id];
    if(!Object.keys(managementAccess.users[user.username]).length)delete managementAccess.users[user.username];
    markManagementDirty();
   },'admin-check admin-default-check');
   control.querySelector('input').dataset.managementTool=id;
   if(aiIds.indexOf(id)>=0)aiList.appendChild(control);
   else if(memoSignIds.indexOf(id)>=0)signList.appendChild(control);
   else toolsList.appendChild(control);
  });
  function addGroupActions(group,title,ids){
   var actions=document.createElement('div');actions.className='permission-group-actions';actions.setAttribute('role','group');actions.setAttribute('aria-label',title);
   [['تحديد الكل',true],['مسح الكل',false]].forEach(function(action){
    var button=document.createElement('button');button.type='button';button.className='btn';button.textContent=action[0];
    button.addEventListener('click',function(){setManagementGroup(user.username,ids,action[1])});actions.appendChild(button);
   });
   group.insertBefore(actions,group.children[1]);
  }
  addGroupActions(aiGroup,'أدوات الذكاء الاصطناعي',aiIds);
  addGroupActions(toolsGroup,'أدوات الملفات والميزانية والتحويلات',allIds.filter(function(id){return aiIds.indexOf(id)<0&&memoSignIds.indexOf(id)<0}));
  addGroupActions(signGroup,'اعتمادات مذكرات التحويل',memoSignIds);
  aiGroup.appendChild(aiList);toolsGroup.appendChild(toolsList);signGroup.appendChild(signList);
  row.appendChild(aiGroup);row.appendChild(toolsGroup);row.appendChild(signGroup);box.appendChild(row);
 });
}
function setManagementGroup(username,ids,value){
 var current=managementAccess.users[username]||{};
 if(value){var next=Object.assign({},current);ids.forEach(function(id){next[id]=true});managementAccess.users[username]=next}
 else{ids.forEach(function(id){delete current[id]});if(Object.keys(current).length)managementAccess.users[username]=current;else delete managementAccess.users[username]}
 markManagementDirty();renderManagementPermissions();
}
async function loadManagementPermissions(){
 var status=$('management-permissions-status');if(!status)return;
 status.textContent='جارٍ تحميل صلاحيات موظفي الإدارة…';
 try{
  var result=await request('/api/admin/management-permissions','GET',null,adminToken);
  managementAccess=result.access||{schemaVersion:1,users:{}};
  if(!managementAccess.users)managementAccess.users={};
  managementUsers=Array.isArray(result.users)?result.users:[];
  managementDirty=false;renderManagementPermissions();
  status.textContent='تم تحميل '+managementUsers.length+' حساب موظف. اختر الأدوات ثم احفظ التغييرات.';
 }catch(error){status.textContent='تعذّر تحميل صلاحيات موظفي الإدارة: '+error.message}
}
async function saveManagementPermissions(){
 var button=$('save-management-permissions'),status=$('management-permissions-status');
 button.disabled=true;status.textContent='جارٍ حفظ صلاحيات موظفي الإدارة…';
 try{
  var result=await request('/api/admin/management-permissions','PUT',{users:managementAccess.users||{}},adminToken);
  managementAccess=result.access||managementAccess;managementDirty=false;
  status.textContent='تم حفظ صلاحيات موظفي الإدارة بنجاح ✓';
  renderManagementPermissions();
 }catch(error){status.textContent='تعذّر حفظ الصلاحيات: '+error.message}
 finally{button.disabled=false}
}
function localDateTime(value){
 var d=new Date(value);if(!value||Number.isNaN(d.getTime()))return '';
 d.setMinutes(d.getMinutes()-d.getTimezoneOffset());return d.toISOString().slice(0,16);
}
function repeatLabel(minutes){var value=Number(minutes)||0;var labels={5:'كل 5 دقائق',10:'كل 10 دقائق',15:'كل 15 دقيقة',30:'كل 30 دقيقة',60:'كل ساعة',180:'كل 3 ساعات',360:'كل 6 ساعات',720:'كل 12 ساعة',1440:'كل 24 ساعة'};return labels[value]||'مرة واحدة فقط'}
function clearReminderForm(){
 $('rem-title').value='';$('rem-message').value='';$('rem-expires').value='';$('rem-repeat').value='0';
 $('rem-important').checked=false;editingReminderId='';
 $('rem-save').textContent='نشر التذكير';$('rem-cancel').hidden=true;
}
function renderReminders(){
 var box=$('reminders-list');if(!box)return;box.textContent='';
 if(!reminders.length){box.appendChild(makeEmpty('لا توجد تذكيرات منشورة حالياً.'));return}
 reminders.slice().sort(function(a,b){return String(b.createdAt||'').localeCompare(String(a.createdAt||''))}).forEach(function(item){
  var row=document.createElement('article');row.className='reminder-admin-row';
  var head=document.createElement('div');head.className='reminder-head';
  var title=document.createElement('strong');title.textContent=item.title;head.appendChild(title);
  var status=document.createElement('span');status.className='status-pill'+(item.active?'':' pending');status.textContent=item.active?'منشور لجميع الزوار':'متوقف';head.appendChild(status);
  row.appendChild(head);
  var body=document.createElement('div');body.className='reminder-body';body.textContent=item.message;row.appendChild(body);
  var meta=document.createElement('small');meta.className='muted';
  var expiryText=item.expiresAt?'ينتهي: '+new Intl.DateTimeFormat('ar',{dateStyle:'medium',timeStyle:'short'}).format(new Date(item.expiresAt)):'لا يوجد تاريخ انتهاء';meta.textContent=expiryText+' · '+(Number(item.repeatEveryMinutes)>0?'يتكرر '+repeatLabel(item.repeatEveryMinutes):'إشعار مرة واحدة');
  row.appendChild(meta);
  var actions=document.createElement('div');actions.className='reminder-actions';
  var edit=document.createElement('button');edit.type='button';edit.className='btn';edit.textContent='تعديل';
  edit.addEventListener('click',function(){
   editingReminderId=item.id;$('rem-title').value=item.title;$('rem-message').value=item.message;
   $('rem-expires').value=localDateTime(item.expiresAt);$('rem-important').checked=item.priority==='important';$('rem-repeat').value=String(Number(item.repeatEveryMinutes)||0);
   $('rem-save').textContent='حفظ التعديل';$('rem-cancel').hidden=false;
   $('rem-title').focus();$('reminders-msg').textContent='عدّل البيانات ثم اضغط «حفظ التعديل».';
  });actions.appendChild(edit);
  var toggle=document.createElement('button');toggle.type='button';toggle.className='btn';toggle.textContent=item.active?'إيقاف مؤقت':'إعادة النشر';
  toggle.addEventListener('click',function(){item.active=!item.active;if(item.active){item.revision=(Number(item.revision)||1)+1;item.nextNotificationAt=Number(item.repeatEveryMinutes)>0?new Date(Date.now()+Number(item.repeatEveryMinutes)*60000).toISOString():'';}saveReminders()});actions.appendChild(toggle);
  var del=document.createElement('button');del.type='button';del.className='btn';del.textContent='حذف';
  del.addEventListener('click',async function(){if(!(await openConfirmDialog({title:'حذف التذكير',message:'هل تريد حذف هذا التذكير نهائياً؟',confirmText:'حذف نهائياً',danger:true})))return;reminders=reminders.filter(function(x){return x.id!==item.id});saveReminders()});actions.appendChild(del);
  row.appendChild(actions);box.appendChild(row);
 });
}
async function loadReminders(){
 $('reminders-msg').textContent='جارٍ تحميل التذكيرات...';
 try{var result=await request('/api/admin/reminders','GET',null,adminToken);reminders=Array.isArray(result.reminders)?result.reminders:[];renderReminders();$('reminders-msg').textContent='تم تحميل التذكيرات.'}
 catch(e){$('reminders-msg').textContent='تعذّر تحميل التذكيرات: '+e.message}
}
async function saveReminders(){
 $('rem-save').disabled=true;$('reminders-msg').textContent='جارٍ حفظ التذكيرات...';
 try{
  var result=await request('/api/admin/reminders','PUT',{reminders:reminders},adminToken);
  reminders=Array.isArray(result.reminders)?result.reminders:reminders;
  renderReminders();
  var push=result.push||{};
  var delivery=!push.configured?' إشعارات الخلفية تنتظر إعداد مفاتيح VAPID.':(push.deliveryError?' تعذّر إرسال إشعارات الخلفية، لكن تم حفظ التنبيه داخل الموقع.':(typeof push.subscribers!=='number'?' تم الحفظ دون وجود تنبيه جديد لإرساله.':(push.subscribers===0?' لا توجد أجهزة اشتركت في إشعارات الخلفية بعد.':' أُرسلت إشعارات الخلفية إلى '+(push.sent||0)+' جهاز من أصل '+push.subscribers+'.')));
  $('reminders-msg').textContent='تم حفظ التذكيرات ونشر التغييرات ✓'+delivery;
  return true;
 }catch(e){$('reminders-msg').textContent='تعذّر حفظ التذكيرات: '+e.message;return false}
 finally{$('rem-save').disabled=false}
}
async function upsertReminder(){
 var title=$('rem-title').value.trim(),message=$('rem-message').value.trim(),expiry=$('rem-expires').value;
 if(!title||!message){$('reminders-msg').textContent='أدخل عنوان التذكير ونصه أولاً.';return}
 var expiresAt='';if(expiry){var parsed=new Date(expiry);if(Number.isNaN(parsed.getTime())){$('reminders-msg').textContent='تاريخ الانتهاء غير صحيح.';return}expiresAt=parsed.toISOString()}
 var selectedRepeat=Number($('rem-repeat').value)||0;
 if(selectedRepeat&&expiresAt&&Date.parse(expiresAt)<=Date.now()+selectedRepeat*60000){
  $('reminders-msg').textContent='تاريخ الانتهاء يسبق موعد أول إشعار متكرر. اختر تاريخاً لاحقاً أو أوقف التكرار.';
  return;
 }
 if(editingReminderId){
  var current=reminders.find(function(x){return x.id===editingReminderId});
  if(!current){clearReminderForm();return}
  var repeatEveryMinutes=Number($('rem-repeat').value)||0;
  var nextNotificationAt=repeatEveryMinutes?new Date(Date.now()+repeatEveryMinutes*60000).toISOString():'';
  current.title=title;current.message=message;current.expiresAt=expiresAt;
  current.priority=$('rem-important').checked?'important':'normal';current.repeatEveryMinutes=repeatEveryMinutes;current.nextNotificationAt=nextNotificationAt;current.revision=(Number(current.revision)||1)+1;
 }else{
  var id='r'+Date.now().toString(36)+Math.random().toString(36).slice(2,9);
  var repeatEveryMinutes=Number($('rem-repeat').value)||0;
  var nextNotificationAt=repeatEveryMinutes?new Date(Date.now()+repeatEveryMinutes*60000).toISOString():'';
  reminders.unshift({id:id,title:title,message:message,active:true,priority:$('rem-important').checked?'important':'normal',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),expiresAt:expiresAt,revision:1,repeatEveryMinutes:repeatEveryMinutes,nextNotificationAt:nextNotificationAt});
 }
 var ok=await saveReminders();if(ok)clearReminderForm();
}

async function loadOwnerRecoveryEmail(){
 var panel=$('owner-recovery-email-panel');if(!panel)return;
 panel.hidden=true;
 try{
  var result=await request('/api/auth/internal/owner-recovery/settings','GET',null,adminToken);
  panel.hidden=false;
  $('owner-recovery-email').value=result.email||'';
  $('owner-recovery-code-field').hidden=true;
  $('owner-recovery-confirm-code').hidden=true;
  $('owner-recovery-email-state').textContent=result.emailVerified
   ?'البريد الموثّق حالياً: '+result.email
   :'لم يتم تسجيل بريد استرداد موثّق بعد.';
  var relayChecks=[];
  if(result.relayUrlConfigured!==true)relayChecks.push('رابط GMAIL_RELAY_URL غير موجود في إعدادات Production');
  if(result.relaySecretConfigured!==true)relayChecks.push('سر GMAIL_RELAY_SECRET غير موجود أو أقل من 32 حرفاً في إعدادات Production');
  if(relayChecks.length){
   $('owner-recovery-email-state').textContent+=' — يلزم استكمال إعداد Cloudflare: '+relayChecks.join('، ')+'.';
  }else{
   $('owner-recovery-email-state').textContent+=' — ربط Gmail موجود في الخادم.';
  }
  $('owner-recovery-send-code').disabled=false;
  if(!result.mailConfigured)$('owner-recovery-email-state').textContent+=' يمكنك الضغط لإظهار رسالة توضح الإعداد الناقص؛ لن تُرسل رسالة ما لم يكتمل الربط.';
 }catch(_){panel.hidden=true}
}
async function startOwnerRecoveryEmail(){
 var email=$('owner-recovery-email').value.trim();
 var password=$('owner-recovery-current-password').value;
 var button=$('owner-recovery-send-code');
 if(!email||!password){$('owner-recovery-email-status').textContent='أدخل البريد المطلوب وكلمة مرور المدير الحالية.';return}
 button.disabled=true;$('owner-recovery-email-status').textContent='جارٍ إرسال رمز التأكيد…';
 try{
  var result=await request('/api/auth/internal/owner-recovery/email/start','POST',{email:email,currentPassword:password},adminToken);
  $('owner-recovery-code-field').hidden=false;
  $('owner-recovery-confirm-code').hidden=false;
  $('owner-recovery-email-status').textContent=result.message||'تم إرسال رمز التأكيد. أدخله خلال 10 دقائق.';
 }catch(error){
  $('owner-recovery-email-status').textContent='تعذّر إرسال رمز التأكيد: '+error.message;
 }finally{button.disabled=false}
}
async function confirmOwnerRecoveryEmail(){
 var code=$('owner-recovery-code').value.trim();
 var button=$('owner-recovery-confirm-code');
 if(!/^\d{6}$/.test(code)){$('owner-recovery-email-status').textContent='أدخل رمز التأكيد المكوّن من 6 أرقام.';return}
 button.disabled=true;$('owner-recovery-email-status').textContent='جارٍ تأكيد البريد…';
 try{
  var result=await request('/api/auth/internal/owner-recovery/email/confirm','POST',{code:code},adminToken);
  $('owner-recovery-email-status').textContent='تم تأكيد البريد وحفظه بنجاح: '+result.email;
  $('owner-recovery-current-password').value='';
  $('owner-recovery-code').value='';
  await loadOwnerRecoveryEmail();
 }catch(error){
  $('owner-recovery-email-status').textContent='تعذّر تأكيد البريد: '+error.message;
 }finally{button.disabled=false}
}


function securityBytesToBase64(bytes){
 var binary='';for(var i=0;i<bytes.length;i++)binary+=String.fromCharCode(bytes[i]);
 return btoa(binary);
}
function securityBase64ToBytes(value){
 var binary=atob(String(value||'')),bytes=new Uint8Array(binary.length);
 for(var i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
 return bytes;
}
async function securityBackupKey(passphrase,salt,iterations){
 var material=await crypto.subtle.importKey('raw',new TextEncoder().encode(passphrase),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',salt:salt,iterations:iterations,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
async function loadSecurityOverview(){
 var status=$('security-overview-status');if(!status)return;
 status.textContent='جارٍ فحص الحسابات والجلسات ومخزن البيانات…';
 try{
  var result=await request('/api/admin/security/overview','GET',null,adminToken);
  $('security-internal-active').textContent=String(result.internalActive||0);
  $('security-email-active').textContent=String(result.emailActive||0);
  $('security-active-sessions').textContent=String(result.activeSessions||0);
  $('security-backup-records').textContent=String(result.backupRecordCount||0);
  var recoveryStatus=$('security-owner-recovery-status'),recovery=result.ownerRecovery||{};
  if(recoveryStatus){
   if(recovery.ready===true)recoveryStatus.textContent='جاهز للاسترداد عبر البريد: '+(recovery.maskedEmail||'بريد موثّق')+'. إعدادات ربط Gmail مكتملة حسب الفحص الآلي.';
   else if(!recovery.emailVerified&&!recovery.mailRelayConfigured)recoveryStatus.textContent='غير جاهز بعد: لم يتم توثيق بريد الاسترداد ولم يكتمل ربط Gmail. افتح إعدادات حساب المالك لإكمال الخطوتين.';
   else if(!recovery.emailVerified)recoveryStatus.textContent='إعدادات Gmail موجودة، لكن لا يوجد بريد استرداد موثّق. أضف البريد وأكّد رمز التحقق من إعدادات حساب المالك.';
   else recoveryStatus.textContent='البريد موثّق ('+(recovery.maskedEmail||'')+'), لكن إعداد Gmail غير مكتمل. أكمل GMAIL_RELAY_URL وGMAIL_RELAY_SECRET في إعدادات Cloudflare.';
  }
  status.textContent='آخر فحص: '+new Intl.DateTimeFormat('ar',{dateStyle:'medium',timeStyle:'short'}).format(new Date(result.generatedAt))+
   ' · حسابات موقوفة: '+(result.internalDisabled||0)+' · عضويات معلقة/موقوفة: '+(result.emailSuspended||0)+
   ' · سجلات مؤقتة لا تدخل النسخة: '+(result.excludedEphemeralCount||0);
 }catch(error){status.textContent='تعذّر تحميل مركز الأمان: '+error.message}
}
async function createSecurityBackup(){
 var button=$('create-security-backup'),status=$('security-backup-status');
 var passphrase=$('security-backup-passphrase').value;
 if(passphrase.length<12){status.textContent='اختر كلمة مرور لا تقل عن 12 حرفاً لحماية النسخة.';return}
 button.disabled=true;status.textContent='جارٍ جمع السجلات من الخادم…';
 try{
  var records=[],cursor=null,pages=0;
  do{
   var url='/api/admin/security/backup'+(cursor?'?pageToken='+encodeURIComponent(cursor):'');
   var page=await request(url,'GET',null,adminToken);
   if(page.format!=='tools-center-backup'||page.version!==1||!Array.isArray(page.records))throw new Error('استجابة النسخة الاحتياطية غير صالحة.');
   records=records.concat(page.records);cursor=page.nextPageToken||null;pages++;
   if(records.length>100000||pages>20000)throw new Error('تجاوز عدد السجلات الحد الآمن للنسخ.');
   status.textContent='تم جمع '+records.length+' سجل…';
  }while(cursor);
  if(!records.length)throw new Error('لا توجد سجلات لحفظها.');
  status.textContent='جارٍ تشفير '+records.length+' سجل على هذا الجهاز…';
  var iterations=310000,salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
  var key=await securityBackupKey(passphrase,salt,iterations);
  var payload={format:'tools-center-backup',version:1,createdAt:new Date().toISOString(),recordCount:records.length,records:records};
  var clear=new TextEncoder().encode(JSON.stringify(payload));
  var encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv:iv},key,clear);
  var envelope={format:'tools-center-encrypted-backup',version:1,algorithm:'AES-256-GCM',kdf:'PBKDF2-SHA-256',iterations:iterations,salt:securityBytesToBase64(salt),iv:securityBytesToBase64(iv),ciphertext:securityBytesToBase64(new Uint8Array(encrypted)),createdAt:payload.createdAt,recordCount:records.length};
  var blob=new Blob([JSON.stringify(envelope)],{type:'application/json'});
  var objectUrl=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=objectUrl;link.download='tools-center-backup-'+new Date().toISOString().slice(0,10)+'.json';
  document.body.appendChild(link);link.click();link.remove();URL.revokeObjectURL(objectUrl);
  $('security-backup-passphrase').value='';
  var backupRegistrationFailed=false;
  try{
   await request('/api/admin/system-settings/backup-completed','POST',{recordCount:records.length},adminToken);
   if(systemSettingsState){systemSettingsState.backup=systemSettingsState.backup||{};systemSettingsState.backup.lastExportAt=new Date().toISOString();systemSettingsState.backup.lastExportRecords=records.length;renderSystemSettings()}
  }catch(_){backupRegistrationFailed=true}
  status.textContent=backupRegistrationFailed
   ?'تم تنزيل النسخة المشفرة، لكن تعذّر تسجيل تاريخها على الخادم. احتفظ بالملف وكلمة مروره ثم أعد تحديث حالة النسخ لاحقاً.'
   :'تم إنشاء النسخة المشفرة وتنزيلها وتسجيل تاريخها. احتفظ بكلمة المرور منفصلة عن الملف.';
  await loadSecurityOverview();if(adminContext&&adminContext.canManageGlobalSettings)loadInternalAudit();
 }catch(error){status.textContent='تعذّر إنشاء النسخة: '+error.message}
 finally{button.disabled=false}
}
async function inspectSecurityBackup(){
 var fileInput=$('security-restore-file'),passphrase=$('security-restore-passphrase');
 var preview=$('security-restore-preview'),button=$('execute-security-restore'),status=$('security-restore-status');
 pendingSecurityRestore=null;button.disabled=true;preview.hidden=true;
 if(!fileInput.files||!fileInput.files[0]){status.textContent='اختر ملف النسخة المشفرة أولاً.';return}
 if(!passphrase.value){status.textContent='أدخل كلمة مرور النسخة.';return}
 status.textContent='جارٍ قراءة الملف والتحقق من التشفير…';
 try{
  var file=fileInput.files[0];
  if(file.size>250*1024*1024)throw new Error('حجم ملف النسخة يتجاوز الحد الأقصى المسموح للفحص.');
  var envelope=JSON.parse(await file.text());
  if(envelope.format!=='tools-center-encrypted-backup'||envelope.version!==1||envelope.algorithm!=='AES-256-GCM'||envelope.kdf!=='PBKDF2-SHA-256')throw new Error('صيغة النسخة غير مدعومة أو غير صحيحة.');
  var iterations=Number(envelope.iterations);
  if(!Number.isInteger(iterations)||iterations<100000||iterations>1000000)throw new Error('إعدادات اشتقاق مفتاح النسخة غير آمنة أو غير مدعومة.');
  var key=await securityBackupKey(passphrase.value,securityBase64ToBytes(envelope.salt),iterations);
  var clear=await crypto.subtle.decrypt({name:'AES-GCM',iv:securityBase64ToBytes(envelope.iv)},key,securityBase64ToBytes(envelope.ciphertext));
  var payload=JSON.parse(new TextDecoder().decode(clear));
  if(payload.format!=='tools-center-backup'||payload.version!==1||!Array.isArray(payload.records))throw new Error('محتوى النسخة بعد فك التشفير غير صالح.');
  if(payload.records.length>100000)throw new Error('عدد سجلات النسخة يتجاوز الحد الآمن.');
  var byteLength=0,seen=new Set();
  payload.records.forEach(function(record){
   if(!record||typeof record.key!=='string'||typeof record.value!=='string')throw new Error('توجد سجلات غير صحيحة داخل النسخة.');
   if(seen.has(record.key))throw new Error('يتكرر مفتاح داخل النسخة: '+record.key.slice(0,80));
   seen.add(record.key);byteLength+=record.key.length+record.value.length;
  });
  if(byteLength>220*1024*1024)throw new Error('حجم بيانات النسخة بعد فك التشفير يتجاوز الحد الآمن.');
  pendingSecurityRestore=payload;preview.hidden=false;
  preview.textContent='النسخة صالحة بعد فك التشفير. عدد السجلات: '+payload.records.length+
   ' · تاريخ الإنشاء: '+(payload.createdAt||envelope.createdAt||'غير معروف')+
   ' · الحجم التقريبي: '+Math.round(byteLength/1024)+' كيلوبايت. لم يتم تغيير أي بيانات حتى الآن.';
  button.disabled=false;status.textContent='نجح الفحص. راجع نمط الاستعادة ثم نفّذها عند التأكد.';
 }catch(error){pendingSecurityRestore=null;status.textContent='فشل فحص النسخة أو كلمة المرور: '+error.message}
}
async function executeSecurityRestore(){
 var button=$('execute-security-restore'),status=$('security-restore-status');
 if(!pendingSecurityRestore||securityRestoreRunning)return;
 var overwrite=$('security-restore-overwrite').checked;
 if(!(await openConfirmDialog({title:'تأكيد استعادة النسخة الاحتياطية',message:overwrite?'أنت على وشك استبدال السجلات الحالية التي تحمل المفاتيح نفسها. سيظل حساب المالك الحالي وجلساته ومؤشر تهيئته محمياً. هل تريد المتابعة؟':'ستضاف السجلات المفقودة فقط، وستُترك السجلات الموجودة كما هي. هل تريد المتابعة؟',confirmText:'متابعة الاستعادة',danger:overwrite})))return;
 if(overwrite&&!(await openConfirmDialog({title:'تأكيد إضافي للاستبدال',message:'هل راجعت تاريخ النسخة وتأكدت أنها تخص هذا المركز وتريد استبدال السجلات المتعارضة؟',confirmText:'نعم، استبدل السجلات',danger:true})))return;
 securityRestoreRunning=true;button.disabled=true;
 var records=pendingSecurityRestore.records,restored=0,skipped=0,overwritten=0,offset=0;
 try{
  while(offset<records.length){
   var batch=[],batchSize=2;
   while(offset<records.length&&batch.length<6){
    var candidate=records[offset],candidateSize=JSON.stringify(candidate).length;
    if(candidateSize>4200000)throw new Error('يوجد سجل كبير جداً لا يمكن إرساله ضمن دفعة استعادة واحدة.');
    if(batch.length&&batchSize+candidateSize>4200000)break;
    batch.push(candidate);batchSize+=candidateSize;offset++;
   }
   var result=await request('/api/admin/security/restore','POST',{records:batch,overwrite:overwrite},adminToken);
   restored+=Number(result.restored)||0;skipped+=Number(result.skipped)||0;overwritten+=Number(result.overwritten)||0;
   status.textContent='جارٍ الاستعادة: '+offset+' من '+records.length+' سجل…';
  }
  pendingSecurityRestore=null;
  $('security-restore-preview').hidden=true;$('security-restore-file').value='';$('security-restore-passphrase').value='';
  status.textContent='اكتملت الاستعادة. أضيف '+restored+' · تم تجاوز '+skipped+' · تم استبدال '+overwritten+'. أعِد تحميل الصفحات المفتوحة لتحديث بياناتها.';
  await loadSecurityOverview();loadInternalUsers();loadRegisteredUsers(true);
  if(adminContext&&adminContext.canManageGlobalSettings)loadInternalAudit();
 }catch(error){
  status.textContent='توقفت الاستعادة بعد '+offset+' من '+records.length+' سجل. أضيف '+restored+' وتم تجاوز '+skipped+'. السبب: '+error.message+' يمكنك إعادة استيراد الملف؛ النمط الافتراضي يتجاوز ما سبق استعادته.';
 }finally{securityRestoreRunning=false;button.disabled=!pendingSecurityRestore}
}
async function revokeAllEmployeeSessions(){
 var button=$('revoke-all-employee-sessions'),status=$('security-overview-status');
 if(!(await openConfirmDialog({title:'إنهاء جميع جلسات الموظفين',message:'سيتم إنهاء جميع جلسات الحسابات الداخلية باستثناء جلسة مالك النظام الحالية. سيحتاج الموظفون إلى تسجيل الدخول مجدداً. هل تريد المتابعة؟',confirmText:'إنهاء جميع الجلسات',danger:true})))return;
 button.disabled=true;status.textContent='جارٍ إنهاء جلسات حسابات الموظفين…';
 try{
  var result=await request('/api/admin/security/sessions/revoke','POST',{},adminToken);
  status.textContent='تم إنهاء '+(result.revokedSessions||0)+' جلسة داخلية. لم تتأثر جلسة مالك النظام.';
  await loadSecurityOverview();if(adminContext&&adminContext.canManageGlobalSettings)loadInternalAudit();
 }catch(error){status.textContent='تعذّر إنهاء الجلسات: '+error.message}
 finally{button.disabled=false}
}


function renderSystemSettings(){
 var s=systemSettingsState||{},identity=s.identity||{},appearance=s.appearance||{},security=s.security||{},notifications=s.notifications||{},academy=s.academy||{},backup=s.backup||{};
 $('sys-site-name').value=identity.siteName||'مركز أدوات - تطوير الذات';
 $('sys-logo-url').value=identity.logoUrl||'';
 $('sys-primary-color').value=identity.primaryColor||'#4338ca';
 $('sys-secondary-color').value=identity.secondaryColor||'#0d9488';
 $('sys-default-theme').value=appearance.defaultTheme||'auto';
 $('sys-default-size').value=String(appearance.defaultSize||100);
 $('sys-default-font').value=appearance.defaultFont||'بلكس';
 $('sys-default-heading-font').value=appearance.defaultHeadingFont||'لاليزار';
 $('sys-session-minutes').value=String(security.sessionMinutes||720);
 $('sys-audit-days').value=String(security.auditRetentionDays||180);
 $('sys-public-push').checked=notifications.publicPushEnabled!==false;
 $('sys-private-push').checked=notifications.privatePushEnabled!==false;
 $('sys-academy-enabled').checked=academy.enabled!==false;
 $('sys-backup-reminder-days').value=String(backup.reminderDays||30);
 var last=$('sys-backup-last');
 if(backup.lastExportAt){
  var date=new Date(backup.lastExportAt),days=Math.floor((Date.now()-date.getTime())/86400000),due=days>=Number(backup.reminderDays||30);
  last.textContent='آخر تنزيل: '+new Intl.DateTimeFormat('ar',{dateStyle:'medium',timeStyle:'short'}).format(date)+' · '+Number(backup.lastExportRecords||0)+' سجل · منذ '+Math.max(0,days)+' يوم'+(due?' — حان موعد نسخة جديدة':'');
  last.classList.toggle('danger',due);
 }else last.textContent='لم تُسجل نسخة احتياطية بعد. أنشئ أول نسخة مشفرة من مركز الأمان.';
 var modulesBox=$('sys-modules');modulesBox.textContent='';
 Object.keys(systemModuleLabels).forEach(function(id){
  var label=document.createElement('label');label.className='system-module-item';
  var input=document.createElement('input');input.type='checkbox';input.checked=!s.modules||s.modules[id]!==false;input.dataset.systemModule=id;
  var textNode=document.createElement('span');textNode.textContent=systemModuleLabels[id];
  label.appendChild(input);label.appendChild(textNode);modulesBox.appendChild(label);
 });
}
async function loadSystemSettings(){
 var status=$('system-settings-status');if(!status)return;
 status.textContent='جارٍ تحميل الإعدادات المركزية…';
 try{
  var result=await request('/api/admin/system-settings','GET',null,adminToken);
  systemSettingsState=result.settings||{};
  renderSystemSettings();
  status.textContent='تم تحميل الإعدادات المركزية. لم يتم تغيير أي قيمة.';
 }catch(error){status.textContent='تعذّر تحميل إعدادات النظام: '+error.message}
}
async function saveSystemSettings(){
 var button=$('save-system-settings'),status=$('system-settings-status');
 if(!systemSettingsState)return;
 button.disabled=true;status.textContent='جارٍ التحقق من الإعدادات وحفظها…';
 try{
  var modules={};
  Array.prototype.forEach.call(document.querySelectorAll('[data-system-module]'),function(input){modules[input.dataset.systemModule]=input.checked});
  var payload={
   schemaVersion:1,
   identity:{siteName:$('sys-site-name').value.trim(),logoUrl:$('sys-logo-url').value.trim(),primaryColor:$('sys-primary-color').value,secondaryColor:$('sys-secondary-color').value},
   appearance:{defaultTheme:$('sys-default-theme').value,defaultSize:Number($('sys-default-size').value),defaultFont:$('sys-default-font').value,defaultHeadingFont:$('sys-default-heading-font').value},
   modules:modules,
   security:{sessionMinutes:Number($('sys-session-minutes').value),auditRetentionDays:Number($('sys-audit-days').value)},
   notifications:{publicPushEnabled:$('sys-public-push').checked,privatePushEnabled:$('sys-private-push').checked},
   academy:{enabled:$('sys-academy-enabled').checked},
   backup:{reminderDays:Number($('sys-backup-reminder-days').value)}
  };
  var result=await request('/api/admin/system-settings','PUT',payload,adminToken);
  systemSettingsState=result.settings||payload;
  renderSystemSettings();
  status.textContent='تم حفظ الإعدادات بنجاح. ستظهر الهوية والمظهر للمستخدمين بعد تحديث صفحاتهم، وتُطبق السياسات الجديدة على العمليات التالية.';
  if(adminContext&&adminContext.canManageGlobalSettings)loadInternalAudit();
 }catch(error){status.textContent='تعذّر حفظ الإعدادات: '+error.message}
 finally{button.disabled=false}
}
async function loadSystemHealth(){
 var status=$('system-health-status'),box=$('system-health-grid');if(!status||!box)return;
 status.textContent='جارٍ فحص إعدادات الخدمات…';box.textContent='';
 try{
  var result=await request('/api/admin/system-health','GET',null,adminToken);
  (result.checks||[]).forEach(function(check){
   var item=document.createElement('article');item.className='system-health-item';
   var title=document.createElement('strong');title.textContent=check.label;item.appendChild(title);
   var state=document.createElement('span');state.className='system-health-state '+(check.ready?'ready':'missing');state.textContent=check.ready?'جاهز حسب الإعداد':'يحتاج إعداداً';item.appendChild(state);
   var detail=document.createElement('small');detail.textContent=check.detail||'';item.appendChild(detail);
   box.appendChild(item);
  });
  var ready=(result.checks||[]).filter(function(x){return x.ready}).length;
  status.textContent='فحص الإعدادات: '+ready+' من '+(result.checks||[]).length+' عناصر مهيأة · '+new Intl.DateTimeFormat('ar',{dateStyle:'medium',timeStyle:'short'}).format(new Date(result.generatedAt));
 }catch(error){status.textContent='تعذّر فحص حالة النظام: '+error.message}
}

document.addEventListener('DOMContentLoaded',async function(){
 if(!base){say('رابط خادم الذكاء الاصطناعي غير مضبوط في config.js.',true);return}
 if(!window.TG||!TG.loggedIn()){
  say('يجب تسجيل الدخول بحساب المدير.');
  var button=document.createElement('button');button.className='btn primary';button.textContent='تسجيل الدخول';button.onclick=function(){TG.goLogin()};$('admin-status').appendChild(button);return;
 }
 adminToken=await TG.getIdToken();
 if(!adminToken){say('انتهت جلسة الدخول. سجّل الدخول مجدداً.',true);return}
 try{
  adminContext=await request('/api/admin/context','GET',null,adminToken);
  var intelligenceLink=$('system-intelligence-link');
  if(intelligenceLink)intelligenceLink.hidden=!(adminContext.canManageSystemIntelligence===true);
  var intelligenceShortcut=$('system-intelligence-shortcut');
  if(intelligenceShortcut)intelligenceShortcut.hidden=!(adminContext.canManageSystemIntelligence===true);
  $('admin-panel').hidden=false;
  if(adminContext.isAssistant)$('internal-users-panel').hidden=true;
  if(window.TGAdminNavigation&&typeof window.TGAdminNavigation.apply==='function'){
   window.TGAdminNavigation.apply(adminContext);
  }
  $('member-permissions-panel').hidden=!adminContext.canManageMemberPermissions;
  $('member-defaults-panel').hidden=!adminContext.canManageMemberPermissions;
  $('member-permissions-save-bar').hidden=!adminContext.canManageMemberPermissions||!accessDirty;
  $('global-reminders-panel').hidden=!adminContext.canManageGlobalSettings;
  $('internal-audit-panel').hidden=!adminContext.canManageGlobalSettings;
  $('management-permissions-panel').hidden=!adminContext.canManageInternalToolPermissions;
  $('budget-approval-mode-panel').hidden=!(adminContext.isOwner===true&&adminContext.role==='owner');
  $('security-backup-panel').hidden=!(adminContext.isOwner===true&&adminContext.canManageMemberPermissions);
  if(adminContext.canManageMemberPermissions){
   access=await request('/api/admin/permissions','GET',null,adminToken);
   if(!access.defaults)access.defaults={};if(!access.users)access.users={};if(!access.userNames)access.userNames={};
   renderDefaults();renderDirectory();
  }
  say(adminContext.canManageMemberPermissions?'تم التحقق من صلاحيات مالك النظام.':'تم التحقق من صلاحيات مدير الإدارة.');
 }catch(e){say(e.message,true);return}

 if(adminContext.isOwner===true){
  $('save-system-settings').addEventListener('click',saveSystemSettings);
  $('refresh-system-health').addEventListener('click',loadSystemHealth);
  loadSystemSettings();loadSystemHealth();
 }
 if(adminContext.canManageMemberPermissions){
  $('save-all').addEventListener('click',saveAll);
  $('directory-search').addEventListener('input',renderDirectory);
  $('refresh-users').addEventListener('click',function(){loadRegisteredUsers(true)});
  $('load-more-users').addEventListener('click',function(){loadRegisteredUsers(false)});
  $('refresh-member-requests').addEventListener('click',loadMemberRequests);
  $('refresh-internal-user-requests').addEventListener('click',loadInternalUserRequests);
 }
 if(adminContext.canManageGlobalSettings){
  $('rem-save').addEventListener('click',upsertReminder);
  $('rem-cancel').addEventListener('click',function(){clearReminderForm();$('reminders-msg').textContent='تم إلغاء التعديل.'});
 }
 if(adminContext.canManageInternalToolPermissions){
  $('save-management-permissions').addEventListener('click',saveManagementPermissions);
  $('management-search').addEventListener('input',renderManagementPermissions);
  loadManagementPermissions();
 }
 $('bootstrap-owner').addEventListener('click',bootstrapInternalOwner);
 $('replace-owner').addEventListener('click',replaceInternalOwner);
 $('copy-owner-temp-password').addEventListener('click',function(){
  var value=$('owner-temp-password').textContent;
  if(window.TG&&TG.copy)TG.copy(value);
  else if(navigator.clipboard)navigator.clipboard.writeText(value).then(function(){$('internal-users-status').textContent='تم نسخ كلمة المرور المؤقتة.'}).catch(function(){$('internal-users-status').textContent='تعذّر النسخ؛ انسخ كلمة المرور يدوياً.'});
 });

 $('create-internal-user').addEventListener('click',createInternalUser);
 $('internal-role').addEventListener('change',function(){$('assistant-scopes-box').hidden=$('internal-role').value!=='assistant'});
 if(adminContext.canManageMemberPermissions){
  loadRegisteredUsers(true);
  loadMemberRequests();
  loadInternalUserRequests();
 }
 if(!adminContext.isAssistant)loadInternalUsers();
 if(adminContext.isOwner===true&&adminContext.role==='owner'){
  $('save-budget-multi-stage').addEventListener('click',saveBudgetMultiStageSetting);
  loadBudgetMultiStageSetting();
 }
 if(adminContext.isOwner===true&&adminContext.canManageMemberPermissions){
  $('refresh-security-overview').addEventListener('click',loadSecurityOverview);
  $('revoke-all-employee-sessions').addEventListener('click',revokeAllEmployeeSessions);
  $('create-security-backup').addEventListener('click',createSecurityBackup);
  $('inspect-security-backup').addEventListener('click',inspectSecurityBackup);
  $('execute-security-restore').addEventListener('click',executeSecurityRestore);
  loadSecurityOverview();
 }
 if(adminContext.canManageGlobalSettings){
  loadInternalAudit();
  $('refresh-internal-audit').addEventListener('click',function(){loadInternalAudit(true)});
  $('filter-internal-audit').addEventListener('click',function(){loadInternalAudit(true)});
  $('internal-audit-load-more').addEventListener('click',function(){loadInternalAudit(false)});
  $('export-internal-audit').addEventListener('click',exportInternalAudit);
 }
 var recoveryPassword=$('owner-recovery-current-password');
 var recoveryPasswordToggle=$('owner-recovery-password-toggle');
 if(recoveryPassword&&recoveryPasswordToggle){
  recoveryPasswordToggle.addEventListener('click',function(){
   var show=recoveryPassword.type==='password';
   recoveryPassword.type=show?'text':'password';
   recoveryPasswordToggle.classList.toggle('is-visible',show);
   var label=show?'إخفاء كلمة المرور':'إظهار كلمة المرور';
   recoveryPasswordToggle.setAttribute('aria-label',label);
   recoveryPasswordToggle.setAttribute('title',label);
   recoveryPasswordToggle.setAttribute('aria-pressed',String(show));
  });
 }
 if(adminContext.canManageGlobalSettings){
  $('owner-recovery-send-code').addEventListener('click',startOwnerRecoveryEmail);
  $('owner-recovery-confirm-code').addEventListener('click',confirmOwnerRecoveryEmail);
  loadOwnerRecoveryEmail();
  loadReminders();
 }
});
})();
