(function(){
'use strict';
const TG=window.TG,root=document.getElementById('chat-app');
if(!TG||!root)return;
const state={me:null,users:[],conversations:[],activeId:'',messages:[],poll:null,presencePoll:null,refreshBusy:false,messageBusy:false,pendingFile:null,recorder:null,recordChunks:[],meeting:null,fileUrls:new Map(),picker:null,groupAccess:{isManager:false,canCreateGroups:false,employees:[]},onlineUsers:[],onlineByKey:new Map(),totalUnread:0};
const $=(selector,scope)=> (scope||root).querySelector(selector);
const esc=(value)=>String(value==null?'':value);
const apiBase=String(TG.C['رابط خادم الذكاء الاصطناعي']||'').replace(/\/+$/,'');
function notify(message){TG.toast(message)}
async function request(path,options){
 const token=await TG.getIdToken();if(!token){TG.goLogin();throw new Error('انتهت جلسة الدخول. سجّل الدخول مجدداً.')}
 const opts=options||{},headers=new Headers(opts.headers||{});headers.set('Authorization','Bearer '+token);
 if(opts.body&&typeof opts.body!=='string'){headers.set('Content-Type','application/json');opts.body=JSON.stringify(opts.body)}
 const response=await fetch(apiBase+path,{...opts,headers,cache:'no-store'});
 const contentType=response.headers.get('content-type')||'';
 if(!response.ok){let payload={};try{payload=contentType.includes('application/json')?await response.json():{}}catch(e){};throw new Error(payload.error&&payload.error.message||'تعذّر تنفيذ الطلب ('+response.status+').')}
 return contentType.includes('application/json')?response.json():response;
}
function formatTime(value){const date=new Date(value);return Number.isNaN(date.getTime())?'':new Intl.DateTimeFormat('ar',{hour:'2-digit',minute:'2-digit'}).format(date)}
function formatDate(value){const date=new Date(value);return Number.isNaN(date.getTime())?'':new Intl.DateTimeFormat('ar',{day:'numeric',month:'short'}).format(date)}
function initials(name){return String(name||'؟').trim().split(/\s+/).slice(0,2).map(x=>x.charAt(0)).join('')||'؟'}
function activeConversation(){return state.conversations.find(item=>item.id===state.activeId)||null}
function conversationTitle(conversation){
 if(!conversation)return'';
 if(conversation.type==='group')return conversation.title||'مجموعة';
 const other=(conversation.participants||[]).find(person=>person.key!==state.me.key);
 return other&&other.displayName||'محادثة';
}
function conversationSubtitle(conversation){
 if(!conversation)return'';
 if(conversation.type==='group')return (conversation.participants||[]).length+' أعضاء';
 const other=(conversation.participants||[]).find(person=>person.key!==state.me.key);
 return other&&other.kind==='internal'?'حساب موظف داخلي':'عضو';
}
function isOnline(key){return !!(key&&state.onlineByKey.has(key))}
function presenceBadge(key){
 const online=isOnline(key),badge=document.createElement('span');
 badge.className='chat-presence-badge '+(online?'online':'offline');
 badge.textContent=online?'متصل':'غير متصل';
 badge.setAttribute('aria-label',online?'المستخدم متصل الآن':'المستخدم غير متصل');
 return badge;
}
async function refreshOnlineUsers(){
 try{
  const data=await request('/api/presence/online');
  state.onlineUsers=Array.isArray(data.users)?data.users:[];
  state.onlineByKey=new Map(state.onlineUsers.map(user=>[user.key,user]));
  renderOnlineUsers();renderConversations();paintActivePresence();
 }catch(error){}
}
function renderOnlineUsers(){
 const list=$('#chat-online-list'),count=$('#chat-online-count');if(!list)return;
 const users=state.onlineUsers.slice();
 if(count)count.textContent=String(users.length);
 list.textContent='';
 if(!users.length){const empty=document.createElement('div');empty.className='chat-online-empty';empty.textContent='لا يوجد مستخدمون متصلون الآن.';list.appendChild(empty);return}
 users.forEach(user=>{
  const self=state.me&&user.key===state.me.key;
  const button=document.createElement('button');button.type='button';button.className='chat-online-person';button.disabled=self;
  const dot=document.createElement('span');dot.className='chat-online-dot';
  const copy=document.createElement('span');copy.className='chat-online-copy';
  const name=document.createElement('strong');name.textContent=String(user.displayName||'مستخدم')+(self?' (أنت)':'');
  const sub=document.createElement('small');sub.textContent=self?'أنت متصل الآن':(user.kind==='internal'?(user.jobTitle||'موظف داخلي'):'عضو');
  const status=document.createElement('span');status.className='chat-presence-badge online';status.textContent='متصل';
  copy.append(name,sub);button.append(dot,copy,status);
  if(!self)button.addEventListener('click',()=>openDirectWith(user));
  list.appendChild(button);
 });
}
async function openDirectWith(user){
 if(!user||!user.key)return;
 try{
  const data=await request('/api/chat/conversations',{method:'POST',body:{type:'direct',participantKeys:[user.key]}});
  await refreshConversations();await openConversation(data.conversation.id);
 }catch(error){notify(error.message)}
}
function paintActivePresence(){
 const conversation=activeConversation(),badge=$('#chat-active-presence');
 if(!badge||!conversation||conversation.type!=='direct')return;
 const other=(conversation.participants||[]).find(person=>person.key!==state.me.key);
 const online=!!(other&&isOnline(other.key));
 badge.className='chat-presence-badge '+(online?'online':'offline');
 badge.textContent=online?'متصل':'غير متصل';
 badge.setAttribute('aria-label',online?'المستخدم متصل الآن':'المستخدم غير متصل');
}
function buildShell(){
 root.textContent='';
 const shell=document.createElement('div');shell.className='chat-shell';shell.id='chat-shell';
 shell.innerHTML=
 '<aside class="chat-sidebar">'+
  '<div class="chat-side-head">'+
   '<div class="chat-side-title"><h2>المحادثات <span id="chat-total-unread" class="chat-total-unread" hidden>0</span></h2><span class="chat-status-dot" aria-label="الاتصال يعمل">●</span></div>'+
   '<div class="chat-actions"><button class="btn primary" type="button" id="chat-new">محادثة جديدة</button><button class="btn" type="button" id="chat-group" hidden>إنشاء مجموعة</button><button class="btn" type="button" id="chat-group-permissions" hidden>صلاحيات المجموعات</button><button class="btn" type="button" id="chat-enable-notifications">تفعيل التنبيهات</button></div>'+
   '<input class="chat-search" id="chat-search" type="search" placeholder="ابحث في المحادثات…" aria-label="البحث في المحادثات">'+
  '</div>'+
  '<section class="chat-online-section" aria-label="المستخدمون المتصلون">'+
   '<div class="chat-online-heading"><strong>المستخدمون المتصلون الآن</strong><span id="chat-online-count">0</span></div>'+
   '<div class="chat-online-list" id="chat-online-list"><div class="chat-online-empty">جارٍ تحميل القائمة…</div></div>'+
  '</section>'+
  '<div class="chat-conversation-list" id="chat-conversation-list"><div class="chat-status">جارٍ تحميل المحادثات…</div></div>'+
 '</aside>'+
 '<section class="chat-main" id="chat-main">'+
  '<div class="chat-main-empty"><div><div class="chat-empty-icon">✉</div><h2>ابدأ محادثة جديدة</h2><p class="chat-empty-copy">اختر عضواً أو موظفاً من دليل التواصل، أو أنشئ مجموعة عمل لمشاركة الرسائل والملفات والصوت.</p></div></div>'+
 '</section>';
 root.appendChild(shell);
 $('#chat-new').addEventListener('click',()=>openPicker('direct'));
 $('#chat-group').addEventListener('click',()=>openPicker('group'));
 $('#chat-group-permissions').addEventListener('click',openGroupPermissions);
 $('#chat-enable-notifications').addEventListener('click',async()=>{
  const button=$('#chat-enable-notifications');button.disabled=true;
  try{
   const result=TG.enableChatAlerts?await TG.enableChatAlerts():{permission:'unsupported'};
   button.textContent=result.permission==='granted'?'التنبيهات مفعّلة ✓':'جرّب التنبيهات أثناء فتح المركز';
   notify(result.permission==='granted'?'تم تفعيل تنبيهات الرسائل على هذا المتصفح.':'تم تفعيل التنبيه داخل المركز؛ اسمح بإشعارات المتصفح لظهورها خارجه.');
  }catch(error){notify(error.message)}
  finally{button.disabled=false}
 });
 $('#chat-search').addEventListener('input',renderConversations);
}
async function refreshDirectory(){
 const results=await Promise.all([request('/api/chat/directory'),request('/api/chat/group-permissions')]);
 const data=results[0],permissions=results[1]||{};
 state.me=data.me;state.users=Array.isArray(data.users)?data.users:[];
 state.groupAccess={
  isManager:permissions.isManager===true,
  canCreateGroups:permissions.canCreateGroups===true,
  employees:Array.isArray(permissions.employees)?permissions.employees:[]
 };
 const groupButton=$('#chat-group'),permissionButton=$('#chat-group-permissions');
 if(groupButton)groupButton.hidden=!state.groupAccess.canCreateGroups;
 if(permissionButton)permissionButton.hidden=!state.groupAccess.isManager;
}
async function refreshConversations(){
 if(state.refreshBusy)return;state.refreshBusy=true;
 try{
  const data=await request('/api/chat/conversations');
  state.conversations=Array.isArray(data.conversations)?data.conversations:[];
  state.totalUnread=Number(data.totalUnread)||state.conversations.reduce((sum,item)=>sum+(Number(item.unreadCount)||0),0);
  updateUnreadSummary();renderConversations();
 }
 catch(error){const list=$('#chat-conversation-list');if(list&&!state.conversations.length)list.innerHTML='<div class="chat-status chat-error"></div>';const err=$('#chat-conversation-list .chat-status');if(err)err.textContent=error.message}
 finally{state.refreshBusy=false}
}
function renderConversations(){
 const list=$('#chat-conversation-list');if(!list)return;
 const term=String($('#chat-search')&&$('#chat-search').value||'').trim().toLocaleLowerCase();
 const items=state.conversations.filter(item=>(conversationTitle(item)+' '+String(item.lastMessagePreview||'')).toLocaleLowerCase().includes(term));
 list.textContent='';
 if(!items.length){const empty=document.createElement('div');empty.className='chat-status';empty.textContent=term?'لا توجد محادثات مطابقة.':'لا توجد محادثات بعد. ابدأ محادثة جديدة.';list.appendChild(empty);return}
 items.forEach(conversation=>{
  const button=document.createElement('button');button.type='button';button.className='chat-conversation'+(conversation.id===state.activeId?' active':'');
  const avatar=document.createElement('span');avatar.className='chat-avatar';avatar.textContent=initials(conversationTitle(conversation));
  const copy=document.createElement('span');copy.className='chat-conversation-copy';
  const top=document.createElement('span');top.className='chat-conversation-top';
  const name=document.createElement('span');name.className='chat-conversation-name';name.textContent=conversationTitle(conversation);
  const other=conversation.type==='direct'?(conversation.participants||[]).find(person=>person.key!==state.me.key):null;
  const time=document.createElement('span');time.className='chat-conversation-time';time.textContent=formatDate(conversation.lastMessageAt||conversation.updatedAt);
  top.append(name);if(other)top.appendChild(presenceBadge(other.key));top.appendChild(time);
  const bottom=document.createElement('span');bottom.className='chat-conversation-top';
  const preview=document.createElement('span');preview.className='chat-conversation-preview';preview.textContent=conversation.lastMessagePreview||conversationSubtitle(conversation);
  bottom.appendChild(preview);
  if(Number(conversation.unreadCount)>0){const unread=document.createElement('span');unread.className='chat-unread';unread.textContent=conversation.unreadCount>99?'99+':String(conversation.unreadCount);unread.setAttribute('aria-label',conversation.unreadCount+' رسائل غير مقروءة');bottom.appendChild(unread)}
  copy.append(top,bottom);button.append(avatar,copy);button.addEventListener('click',()=>openConversation(conversation.id));list.appendChild(button);
 });
}
function updateUnreadSummary(){
 const badge=$('#chat-total-unread');if(!badge)return;
 badge.textContent=state.totalUnread>99?'99+':String(state.totalUnread);
 badge.hidden=state.totalUnread<1;
}
async function openGroupPermissions(){
 if(!state.groupAccess.isManager){notify('إدارة صلاحيات المجموعات متاحة للمدير فقط.');return}
 try{
  const data=await request('/api/chat/group-permissions');
  state.groupAccess=data;
  const dialog=document.createElement('dialog');dialog.className='chat-picker chat-group-permissions-dialog';
  const head=document.createElement('div');head.className='chat-picker-head';
  const title=document.createElement('h2');title.textContent='صلاحيات إنشاء المجموعات';
  const close=document.createElement('button');close.type='button';close.className='btn';close.textContent='إغلاق';close.addEventListener('click',()=>dialog.close());
  head.append(title,close);
  const body=document.createElement('div');body.className='chat-picker-body';
  const note=document.createElement('p');note.className='chat-permissions-note';note.textContent='المدير يملك الصلاحية دائماً. حدّد الموظفين الذين تسمح لهم بإنشاء مجموعات عمل وإضافة المشاركين. يمكنك سحب الصلاحية في أي وقت.';
  body.appendChild(note);
  const list=document.createElement('div');list.className='chat-contact-list';
  const employees=Array.isArray(data.employees)?data.employees:[];
  if(!employees.length){const empty=document.createElement('p');empty.className='chat-status';empty.textContent='لا توجد حسابات موظفين نشطة لمنحها الصلاحية.';list.appendChild(empty)}
  const selected=new Set(Array.isArray(data.usernames)?data.usernames:[]);
  employees.forEach(user=>{
   const label=document.createElement('label');label.className='chat-contact';
   const input=document.createElement('input');input.type='checkbox';input.value=user.username;input.checked=selected.has(user.username);
   const avatar=document.createElement('span');avatar.className='chat-avatar';avatar.textContent=initials(user.displayName);
   const info=document.createElement('span');const name=document.createElement('strong');name.textContent=user.displayName;
   const detail=document.createElement('small');detail.textContent=(user.jobTitle||'موظف')+' · '+user.username;
   info.append(name,detail);label.append(input,avatar,info);list.appendChild(label);
  });
  body.appendChild(list);
  const actions=document.createElement('div');actions.className='chat-picker-actions';
  const cancel=document.createElement('button');cancel.type='button';cancel.className='btn';cancel.textContent='إلغاء';cancel.addEventListener('click',()=>dialog.close());
  const save=document.createElement('button');save.type='button';save.className='btn primary';save.textContent='حفظ الصلاحيات';
  save.addEventListener('click',async()=>{
   const usernames=Array.from(list.querySelectorAll('input[type=checkbox]:checked')).map(input=>input.value);
   save.disabled=true;save.textContent='جارٍ الحفظ…';
   try{
    await request('/api/chat/group-permissions',{method:'PUT',body:{usernames}});
    await refreshDirectory();notify('تم تحديث صلاحيات إنشاء المجموعات.');
    dialog.close();
   }catch(error){notify(error.message);save.disabled=false;save.textContent='حفظ الصلاحيات'}
  });
  actions.append(cancel,save);body.appendChild(actions);
  dialog.append(head,body);document.body.appendChild(dialog);
  dialog.addEventListener('close',()=>dialog.remove());dialog.showModal();
 }catch(error){notify(error.message)}
}
async function openPicker(mode){
 const group=mode==='group';
 if(group&&!state.groupAccess.canCreateGroups){notify('إنشاء المجموعات متاح للمدير أو الموظف المفوّض فقط.');return}
 if(state.picker){state.picker.close();state.picker.remove()}
 const dialog=document.createElement('dialog');dialog.className='chat-picker';state.picker=dialog;
 const head=document.createElement('div');head.className='chat-picker-head';
 const title=document.createElement('h2');title.textContent=group?'إنشاء مجموعة عمل':'بدء محادثة جديدة';
 const close=document.createElement('button');close.className='btn';close.type='button';close.textContent='إغلاق';close.addEventListener('click',()=>dialog.close());
 head.append(title,close);
 const body=document.createElement('div');body.className='chat-picker-body';
 let groupTitle=null;
 if(group){groupTitle=document.createElement('input');groupTitle.className='chat-group-title';groupTitle.maxLength=80;groupTitle.placeholder='اسم المجموعة';groupTitle.setAttribute('aria-label','اسم المجموعة');body.appendChild(groupTitle)}
 const search=document.createElement('input');search.className='chat-search';search.placeholder='ابحث بالاسم…';search.setAttribute('aria-label','بحث في دليل الأعضاء');body.appendChild(search);
 const list=document.createElement('div');list.className='chat-contact-list';body.appendChild(list);
 const actions=document.createElement('div');actions.className='chat-picker-actions';
 const cancel=document.createElement('button');cancel.type='button';cancel.className='btn';cancel.textContent='إلغاء';cancel.addEventListener('click',()=>dialog.close());
 const create=document.createElement('button');create.type='button';create.className='btn primary';create.textContent=group?'إنشاء المجموعة':'فتح المحادثة';
 actions.append(cancel,create);body.appendChild(actions);
 dialog.append(head,body);document.body.appendChild(dialog);
 const selected=new Set();
 function paintContacts(){
  const query=search.value.trim().toLocaleLowerCase();list.textContent='';
  const users=state.users.filter(user=>String(user.displayName||'').toLocaleLowerCase().includes(query));
  if(!users.length){const p=document.createElement('p');p.className='chat-status';p.textContent='لا توجد جهات اتصال متاحة.';list.appendChild(p);return}
  users.forEach(user=>{
   const label=document.createElement('label');label.className='chat-contact';
   const input=document.createElement('input');input.type=group?'checkbox':'radio';input.name='chat-contact-choice';input.value=user.key;input.checked=selected.has(user.key);
   input.addEventListener('change',()=>{
    if(!group)selected.clear();
    if(input.checked)selected.add(user.key);else selected.delete(user.key);
    if(!group)paintContacts();
   });
   const avatar=document.createElement('span');avatar.className='chat-avatar';avatar.textContent=initials(user.displayName);
   const info=document.createElement('span');const strong=document.createElement('strong');strong.textContent=user.displayName;const small=document.createElement('small');small.textContent=user.kind==='internal'?(user.jobTitle||'موظف داخلي'):'عضو';
   info.append(strong,small);if(user.key)info.appendChild(presenceBadge(user.key));label.append(input,avatar,info);list.appendChild(label);
  });
 }
 search.addEventListener('input',paintContacts);paintContacts();
 create.addEventListener('click',async()=>{
  if(!selected.size){notify('اختر جهة اتصال واحدة على الأقل.');return}
  if(group&&!groupTitle.value.trim()){notify('اكتب اسم المجموعة أولاً.');groupTitle.focus();return}
  create.disabled=true;create.textContent='جارٍ الإنشاء…';
  try{
   const data=await request('/api/chat/conversations',{method:'POST',body:{type:group?'group':'direct',participantKeys:Array.from(selected),title:groupTitle?groupTitle.value.trim():''}});
   dialog.close();dialog.remove();state.picker=null;await refreshConversations();await openConversation(data.conversation.id);
  }catch(error){notify(error.message);create.disabled=false;create.textContent=group?'إنشاء المجموعة':'فتح المحادثة'}
 });
 dialog.addEventListener('close',()=>{dialog.remove();if(state.picker===dialog)state.picker=null});
 dialog.showModal();
}
async function openConversation(id){
 state.activeId=id;
 const shell=$('#chat-shell');if(shell)shell.classList.add('has-active');
 renderConversations();
 const conversation=activeConversation();
 if(!conversation)return;
 renderConversationFrame(conversation);
 await refreshMessages(true);
}
function renderConversationFrame(conversation){
 const main=$('#chat-main');if(!main)return;main.textContent='';
 const top=document.createElement('div');top.className='chat-topbar';
 const identity=document.createElement('div');identity.className='chat-topbar-identity';
 const back=document.createElement('button');back.type='button';back.className='btn chat-mobile-back';back.textContent='‹';back.title='العودة إلى المحادثات';back.addEventListener('click',()=>{$('#chat-shell').classList.remove('has-active');state.activeId=''});
 const avatar=document.createElement('span');avatar.className='chat-avatar';avatar.textContent=initials(conversationTitle(conversation));
 const copy=document.createElement('div');const name=document.createElement('h2');name.textContent=conversationTitle(conversation);const sub=document.createElement('p');sub.textContent=conversationSubtitle(conversation);copy.append(name,sub);if(conversation.type==='direct'){const status=presenceBadge((conversation.participants||[]).find(person=>person.key!==state.me.key)?.key);status.id='chat-active-presence';copy.appendChild(status)}identity.append(back,avatar,copy);
 const actions=document.createElement('div');actions.className='chat-topbar-actions';
 const call=document.createElement('button');call.type='button';call.className='btn primary';call.textContent='📹 اجتماع';call.addEventListener('click',()=>startMeeting(true));
 const details=document.createElement('button');details.type='button';details.className='btn';details.textContent='الأعضاء';details.addEventListener('click',()=>showMembers(conversation));
 actions.append(details,call);top.append(identity,actions);
 const messages=document.createElement('div');messages.className='chat-messages';messages.id='chat-messages';
 const composer=document.createElement('div');composer.className='chat-composer';
 const tools=document.createElement('div');tools.className='chat-composer-tools';
 const attach=document.createElement('button');attach.type='button';attach.className='chat-tool-btn';attach.title='إرفاق ملف أو صورة';attach.textContent='📎';attach.addEventListener('click',()=>$('#chat-file').click());
 const record=document.createElement('button');record.type='button';record.className='chat-tool-btn';record.title='تسجيل رسالة صوتية';record.id='chat-record';record.textContent='🎙';record.addEventListener('click',toggleRecording);
 tools.append(attach,record);
 const input=document.createElement('textarea');input.className='chat-text-input';input.id='chat-message-input';input.rows=1;input.maxLength=4000;input.placeholder='اكتب رسالة…';input.setAttribute('aria-label','نص الرسالة');input.addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();sendMessage()}});input.addEventListener('input',()=>{input.style.height='auto';input.style.height=Math.min(120,input.scrollHeight)+'px'});
 const send=document.createElement('button');send.type='button';send.className='chat-send-btn';send.textContent='إرسال';send.addEventListener('click',sendMessage);
 composer.append(tools,input,send);
 const pending=document.createElement('div');pending.className='chat-pending-file';pending.id='chat-pending-file';pending.hidden=true;
 const fileInput=document.createElement('input');fileInput.type='file';fileInput.id='chat-file';fileInput.accept='.xlsx,.xls,.csv,.png,.jpg,.jpeg,.webp,.gif,.mp3,.wav,.m4a,.aac,.ogg,.opus,.webm';fileInput.hidden=true;fileInput.addEventListener('change',()=>setPendingFile(fileInput.files&&fileInput.files[0]));
 const foot=document.createElement('div');foot.className='chat-footnote';foot.textContent='المرفقات: Excel وصور وصوت — الحد الأقصى 2 ميجابايت للملف الواحد.';
 main.append(top,messages,pending,composer,foot,fileInput);
}
function showMembers(conversation){
 const names=(conversation.participants||[]).map(person=>person.displayName).join('، ');
 notify(names||'لا يوجد أعضاء');
}
async function refreshMessages(scrollBottom){
 if(!state.activeId||state.messageBusy)return;state.messageBusy=true;
 try{
  const data=await request('/api/chat/conversations/'+encodeURIComponent(state.activeId)+'/messages');
  state.messages=data.messages||[];renderMessages(scrollBottom===true);await refreshConversations();
 }catch(error){const box=$('#chat-messages');if(box&&!state.messages.length){box.textContent=error.message;box.classList.add('chat-error')}}
 finally{state.messageBusy=false}
}
function renderMessages(scrollBottom){
 const box=$('#chat-messages');if(!box)return;
 const priorBottom=box.scrollHeight-box.scrollTop-box.clientHeight<90;
 box.textContent='';
 if(!state.messages.length){const empty=document.createElement('div');empty.className='chat-status';empty.textContent='ابدأ المحادثة بإرسال رسالة أو ملف.';box.appendChild(empty);return}
 state.messages.forEach(message=>{
  const row=document.createElement('article');row.className='chat-message-row'+(message.type==='system'?' system':message.senderKey===state.me.key?' own':'');
  if(message.type!=='system'&&message.senderKey!==state.me.key&&activeConversation()&&activeConversation().type==='group'){
   const sender=document.createElement('div');sender.className='chat-message-sender';sender.textContent=message.senderName||'عضو';row.appendChild(sender);if(isOnline(message.senderKey))row.appendChild(presenceBadge(message.senderKey));
  }
  const bubble=document.createElement('div');bubble.className='chat-bubble';
  if(message.text){const text=document.createElement('div');text.className='chat-message-text';text.textContent=message.text;bubble.appendChild(text)}
  if(message.attachment)renderAttachment(message.attachment,bubble);
  if(message.type==='meeting')renderMeetingAction(message,bubble);
  const meta=document.createElement('div');meta.className='chat-message-meta';meta.textContent=formatTime(message.createdAt);bubble.appendChild(meta);
  row.appendChild(bubble);box.appendChild(row);
 });
 if(scrollBottom||priorBottom)box.scrollTop=box.scrollHeight;
}
async function getFileUrl(file){
 if(state.fileUrls.has(file.id))return state.fileUrls.get(file.id);
 const response=await request('/api/chat/files/'+encodeURIComponent(file.id));
 const blob=await response.blob();const objectUrl=URL.createObjectURL(blob);state.fileUrls.set(file.id,objectUrl);return objectUrl;
}
function renderAttachment(file,bubble){
 const type=String(file.type||''),name=String(file.name||'مرفق');
 const card=document.createElement('div');card.className='chat-file-card';
 const symbol=document.createElement('span');symbol.className='chat-file-symbol';symbol.textContent=type.startsWith('image/')?'🖼':type.startsWith('audio/')?'🎧':'📊';
 const info=document.createElement('span');info.className='chat-file-info';const strong=document.createElement('strong');strong.textContent=name;const small=document.createElement('small');small.textContent=(file.size/1024).toFixed(0)+' كيلوبايت';info.append(strong,small);
 const action=document.createElement('button');action.type='button';action.className='chat-file-action';action.textContent='تنزيل';action.addEventListener('click',async()=>{try{const url=await getFileUrl(file);const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove()}catch(error){notify(error.message)}});
 card.append(symbol,info,action);bubble.appendChild(card);
 if(type.startsWith('image/')){const image=document.createElement('img');image.className='chat-image-preview';image.alt=name;image.loading='lazy';getFileUrl(file).then(url=>{image.src=url}).catch(()=>{});bubble.appendChild(image)}
 if(type.startsWith('audio/')){const audio=document.createElement('audio');audio.className='chat-audio-player';audio.controls=true;audio.preload='none';getFileUrl(file).then(url=>{audio.src=url}).catch(()=>{});bubble.appendChild(audio)}
}
function renderMeetingAction(message,bubble){
 const card=document.createElement('div');card.className='chat-meeting-card';
 const label=document.createElement('strong');label.textContent='اجتماع مرئي';
 const join=document.createElement('button');join.type='button';join.className='btn primary';join.textContent='الانضمام للاجتماع';join.addEventListener('click',()=>startMeeting(false,message.meetingId));
 card.append(label,join);bubble.appendChild(card);
}
function setPendingFile(file){
 if(!file)return;
 if(file.size>2*1024*1024){notify('حجم الملف أكبر من 2 ميجابايت.');$('#chat-file').value='';return}
 state.pendingFile=file;
 const pending=$('#chat-pending-file');pending.hidden=false;pending.textContent='';
 const label=document.createElement('span');label.textContent='📎 '+file.name+' ('+(file.size/1024).toFixed(0)+' KB)';
 const remove=document.createElement('button');remove.type='button';remove.textContent='×';remove.title='إزالة المرفق';remove.addEventListener('click',()=>{state.pendingFile=null;$('#chat-file').value='';pending.hidden=true});
 pending.append(label,remove);
}
function readFile(file){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result||''));reader.onerror=()=>reject(new Error('تعذّرت قراءة الملف.'));reader.readAsDataURL(file)})}
async function sendMessage(){
 const input=$('#chat-message-input');if(!input||!state.activeId)return;
 const text=input.value.trim(),file=state.pendingFile;if(!text&&!file)return;
 const send=$('.chat-send-btn');send.disabled=true;send.textContent='جارٍ الإرسال…';
 try{
  const attachment=file?{name:file.name,type:file.type,size:file.size,data:await readFile(file)}:null;
  await request('/api/chat/messages',{method:'POST',body:{conversationId:state.activeId,text,attachment}});
  input.value='';input.style.height='auto';state.pendingFile=null;
  const pending=$('#chat-pending-file');if(pending){pending.hidden=true;pending.textContent=''}
  const fileInput=$('#chat-file');if(fileInput)fileInput.value='';
  await refreshMessages(true);
 }catch(error){notify(error.message)}
 finally{send.disabled=false;send.textContent='إرسال'}
}
async function toggleRecording(){
 const button=$('#chat-record');if(!button)return;
 if(state.recorder&&state.recorder.state==='recording'){state.recorder.stop();button.classList.remove('recording');button.textContent='🎙';return}
 if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia||!window.MediaRecorder){notify('تسجيل الصوت غير مدعوم في هذا المتصفح.');return}
 try{
  const stream=await navigator.mediaDevices.getUserMedia({audio:true});
  const mime=MediaRecorder.isTypeSupported('audio/webm;codecs=opus')?'audio/webm;codecs=opus':(MediaRecorder.isTypeSupported('audio/webm')?'audio/webm':'');
  state.recordChunks=[];state.recorder=new MediaRecorder(stream,mime?{mimeType:mime}:undefined);
  state.recorder.ondataavailable=event=>{if(event.data&&event.data.size)state.recordChunks.push(event.data)};
  state.recorder.onstop=()=>{
   stream.getTracks().forEach(track=>track.stop());
   const blob=new Blob(state.recordChunks,{type:state.recorder.mimeType||'audio/webm'});
   if(blob.size>2*1024*1024){notify('تجاوز التسجيل حد 2 ميجابايت.');return}
   const file=new File([blob],'رسالة صوتية.webm',{type:blob.type||'audio/webm'});setPendingFile(file);
  };
  state.recorder.start(500);button.classList.add('recording');button.textContent='■';notify('بدأ التسجيل. اضغط مرة أخرى لإيقافه.');
 }catch(error){notify('لم نتمكن من استخدام الميكروفون. تحقق من إذن المتصفح.')}
}
async function loadLiveKit(){
 if(window.LivekitClient)return window.LivekitClient;
 await new Promise((resolve,reject)=>{
  const script=document.createElement('script');script.src='https://cdn.jsdelivr.net/npm/livekit-client/dist/livekit-client.umd.min.js';script.async=true;
  script.onload=resolve;script.onerror=()=>reject(new Error('تعذّر تحميل مكتبة الاجتماعات المرئية.'));document.head.appendChild(script);
 });
 if(!window.LivekitClient)throw new Error('مكتبة الاجتماعات غير متاحة في المتصفح.');
 return window.LivekitClient;
}
function meetingDialog(){
 const dialog=document.createElement('dialog');dialog.className='chat-meeting-dialog';
 const layout=document.createElement('div');layout.className='chat-meeting-layout';
 const head=document.createElement('div');head.className='chat-meeting-head';const title=document.createElement('h2');title.textContent='الاجتماع المرئي';const stateText=document.createElement('span');stateText.className='chat-status';stateText.textContent='جارٍ الاتصال…';head.append(title,stateText);
 const videos=document.createElement('div');videos.className='chat-meeting-videos';videos.id='chat-meeting-videos';
 const controls=document.createElement('div');controls.className='chat-meeting-controls';
 const mic=document.createElement('button');mic.type='button';mic.className='btn';mic.textContent='🎙 كتم الصوت';
 const camera=document.createElement('button');camera.type='button';camera.className='btn';camera.textContent='📷 إيقاف الكاميرا';
 const leave=document.createElement('button');leave.type='button';leave.className='btn end-call';leave.textContent='إنهاء الاتصال';
 controls.append(mic,camera,leave);layout.append(head,videos,controls);dialog.appendChild(layout);document.body.appendChild(dialog);
 return {dialog,videos,stateText,mic,camera,leave};
}
function addVideoTrack(container,track,participant){
 const wrapper=document.createElement('div');wrapper.className='chat-video-tile';
 const media=track.attach();media.className='chat-video';wrapper.appendChild(media);
 const name=document.createElement('span');name.className='chat-video-name';name.textContent=participant.name||participant.identity||'مشارك';wrapper.appendChild(name);
 wrapper.dataset.trackSid=track.sid||'';container.appendChild(wrapper);
}
async function startMeeting(start,meetingId){
 const conversation=activeConversation();if(!conversation)return;
 try{
  const data=await request('/api/chat/meetings/token',{method:'POST',body:{conversationId:conversation.id,start:start===true,meetingId:meetingId||''}});
  const lk=await loadLiveKit();const ui=meetingDialog();const room=new lk.Room({adaptiveStream:true,dynacast:true});
  state.meeting={room,ui,meetingId:data.meetingId,startedByMe:start===true,conversationId:conversation.id,micOn:true,cameraOn:true};
  room.on(lk.RoomEvent.TrackSubscribed,(track,publication,participant)=>addVideoTrack(ui.videos,track,participant));
  room.on(lk.RoomEvent.TrackUnsubscribed,(track)=>{const detached=track.detach();(Array.isArray(detached)?detached:[detached]).forEach(node=>node&&node.remove())});
  room.on(lk.RoomEvent.ParticipantDisconnected,()=>{});
  room.on(lk.RoomEvent.ConnectionStateChanged,connection=>{ui.stateText.textContent=connection==='connected'?'متصل بالاجتماع':String(connection)});
  await room.connect(data.url,data.token);
  await room.localParticipant.enableCameraAndMicrophone();
  room.localParticipant.videoTrackPublications.forEach(publication=>{if(publication.track)addVideoTrack(ui.videos,publication.track,room.localParticipant)});
  ui.mic.addEventListener('click',async()=>{const current=state.meeting;if(!current)return;current.micOn=!current.micOn;await room.localParticipant.setMicrophoneEnabled(current.micOn);ui.mic.textContent=current.micOn?'🎙 كتم الصوت':'🎙 تشغيل الصوت'});
  ui.camera.addEventListener('click',async()=>{const current=state.meeting;if(!current)return;current.cameraOn=!current.cameraOn;await room.localParticipant.setCameraEnabled(current.cameraOn);ui.camera.textContent=current.cameraOn?'📷 إيقاف الكاميرا':'📷 تشغيل الكاميرا'});
  ui.leave.addEventListener('click',leaveMeeting);
  ui.dialog.addEventListener('cancel',event=>{event.preventDefault();leaveMeeting()});
  ui.dialog.showModal();ui.stateText.textContent='أنت داخل الاجتماع';
 }catch(error){notify(error.message)}
}
async function leaveMeeting(){
 const meeting=state.meeting;if(!meeting)return;
 state.meeting=null;
 try{await meeting.room.disconnect()}catch(e){}
 try{meeting.ui.dialog.close();meeting.ui.dialog.remove()}catch(e){}
 if(meeting.startedByMe){try{await request('/api/chat/meetings/end',{method:'POST',body:{conversationId:meeting.conversationId,meetingId:meeting.meetingId}})}catch(error){notify(error.message)}}
 await refreshMessages(false);
}
async function boot(container){
 try{
  if(!apiBase)throw new Error('عنوان خادم مركز الأدوات غير مضبوط.');
  buildShell();await refreshDirectory();await refreshOnlineUsers();await refreshConversations();
  if(!state.users.length){const list=$('#chat-conversation-list');if(list&&!state.conversations.length)list.innerHTML='<div class="chat-status">لا توجد حسابات أعضاء أو موظفين مفعّلة في دليل التواصل حتى الآن.</div>'}
  if(state.conversations.length)await openConversation(state.conversations[0].id);
  state.poll=setInterval(async()=>{await refreshConversations();if(state.activeId)await refreshMessages(false)},5000);
  state.presencePoll=setInterval(refreshOnlineUsers,15000);
  window.addEventListener('beforeunload',()=>{if(state.poll)clearInterval(state.poll);if(state.presencePoll)clearInterval(state.presencePoll);state.fileUrls.forEach(url=>URL.revokeObjectURL(url))});
 }catch(error){container.innerHTML='<div class="auth-card"><h2>تعذّر فتح مركز التواصل</h2><p class="chat-error"></p><a class="btn" href="./">العودة إلى الأدوات</a></div>';const p=container.querySelector('p');if(p)p.textContent=error.message}
}
TG.gate(root,boot);
})();