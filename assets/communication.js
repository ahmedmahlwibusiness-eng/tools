(function(){
"use strict";
var root=document.getElementById("communication-root");
if(!root)return;
var TG=window.TG;
var state={self:null,users:[],conversations:[],active:null,messages:[],socket:null,tab:"chats",search:"",recording:null,recorder:null,recordChunks:[],call:null,localStream:null,peers:{},remoteStreams:{},screenStream:null,callId:null,pendingCandidates:{}};
var allowedExt=["xlsx","xls","csv","png","jpg","jpeg","webp","gif","mp3","m4a","wav","ogg","webm"];
var $=function(s,c){return(c||root).querySelector(s)};
function node(tag,cls,text){var n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n}
function button(label,cls,fn){var b=node("button",cls||"comms-icon-btn",label);b.type="button";b.addEventListener("click",fn);return b}
function workerBase(){return String(TG.C["رابط خادم الذكاء الاصطناعي"]||"").replace(/\/$/,"")}
function authToken(){return TG.getIdToken().then(function(t){if(!t)throw new Error("انتهت جلسة الدخول. سجّل الدخول مرة أخرى.");return t})}
function api(path,options){
 options=options||{};
 return authToken().then(function(token){
  var headers=new Headers(options.headers||{});headers.set("Authorization","Bearer "+token);
  if(options.json){headers.set("Content-Type","application/json");options.body=JSON.stringify(options.json)}
  return fetch(workerBase()+"/api/comms"+path,{method:options.method||"GET",headers:headers,body:options.body,cache:"no-store"});
 }).then(function(response){
  if(!response.ok)return response.json().catch(function(){return {}}).then(function(data){throw new Error(data.error&&data.error.message||"تعذّر تنفيذ الطلب ("+response.status+").")});
  if(options.raw)return response;
  return response.json();
 });
}
function toast(message){if(TG&&TG.toast)TG.toast(message);else alert(message)}
function initials(name){return String(name||"؟").trim().slice(0,1).toUpperCase()}
function formatTime(value){try{return new Intl.DateTimeFormat("ar",{hour:"2-digit",minute:"2-digit"}).format(new Date(value))}catch(e){return ""}}
function formatDate(value){try{return new Intl.DateTimeFormat("ar",{day:"numeric",month:"short"}).format(new Date(value))}catch(e){return ""}}
function sizeLabel(bytes){var n=Number(bytes)||0;return n<1024? n+" بايت":n<1048576?(n/1024).toFixed(0)+" ك.ب":(n/1048576).toFixed(1)+" م.ب"}
function setStatus(text,error){var box=$("#comms-status");if(box){box.textContent=text||"";box.classList.toggle("error",!!error)}}
function renderShell(){
 root.innerHTML='<div class="comms-layout"><aside class="comms-sidebar"><div class="comms-side-head"><div class="comms-side-title"><h2>المحادثات</h2><div class="comms-actions"><button class="comms-icon-btn" id="comms-new-group" title="مجموعة جديدة" aria-label="مجموعة جديدة">＋</button><button class="comms-icon-btn" id="comms-new-chat" title="محادثة جديدة" aria-label="محادثة جديدة">✎</button></div></div><input class="comms-search" id="comms-search" type="search" placeholder="ابحث في الأعضاء والمحادثات"><div class="comms-side-tabs"><button class="comms-tab" data-tab="chats" aria-selected="true">المحادثات</button><button class="comms-tab" data-tab="contacts" aria-selected="false">الأعضاء</button></div></div><div class="comms-list" id="comms-list"></div></aside><section class="comms-content" id="comms-content"><div class="comms-empty"><div class="comms-empty-icon">✉</div><strong>مساحة تواصل فريقك</strong><span>اختر محادثة أو ابدأ محادثة جديدة مع أحد الأعضاء.</span></div></section></div><dialog class="comms-dialog" id="comms-group-dialog"><div class="comms-dialog-head"><h3>إنشاء مجموعة جديدة</h3><button class="comms-icon-btn" type="button" data-close-dialog aria-label="إغلاق">×</button></div><div class="comms-dialog-body"><label>اسم المجموعة<input id="comms-group-name" class="comms-field" maxlength="70" placeholder="مثلاً: فريق المحاسبة"></label><p class="comms-hint">اختر الأعضاء الذين تريد إضافتهم إلى المجموعة.</p><div id="comms-group-users"></div></div><div class="comms-dialog-foot"><button class="btn" type="button" data-close-dialog>إلغاء</button><button class="btn primary" id="comms-create-group" type="button">إنشاء المجموعة</button></div></dialog><div class="comms-call-overlay" id="comms-call-overlay" hidden><section class="comms-call-window"><div class="comms-call-head"><div><strong id="comms-call-title">اجتماع مرئي</strong><br><span id="comms-call-status">جارٍ الاتصال…</span></div><button class="comms-icon-btn" id="comms-close-call" aria-label="إغلاق">×</button></div><div class="comms-call-videos" id="comms-call-videos"></div><div class="comms-call-controls"><button id="comms-mute" type="button">كتم الصوت</button><button id="comms-camera" type="button">إيقاف الكاميرا</button><button id="comms-screen" type="button">مشاركة الشاشة</button><button id="comms-leave-call" class="danger" type="button">إنهاء الاجتماع</button></div><div class="comms-call-note">الاتصال المرئي المباشر يدعم حتى 4 مشاركين في هذه النسخة. قد تحتاج بعض الشبكات المقيدة إلى خادم TURN إضافي.</div></section></div>';
 $("#comms-new-chat").addEventListener("click",function(){state.tab="contacts";syncTabs();drawList()});
 $("#comms-new-group").addEventListener("click",openGroupDialog);
 $("#comms-search").addEventListener("input",function(){state.search=this.value.trim().toLowerCase();drawList()});
 root.querySelectorAll("[data-tab]").forEach(function(b){b.addEventListener("click",function(){state.tab=b.dataset.tab;syncTabs();drawList()})});
 root.querySelectorAll("[data-close-dialog]").forEach(function(b){b.addEventListener("click",function(){$("#comms-group-dialog").close()})});
 $("#comms-create-group").addEventListener("click",createGroup);
 $("#comms-close-call").addEventListener("click",leaveCall);
 $("#comms-leave-call").addEventListener("click",leaveCall);
 $("#comms-mute").addEventListener("click",toggleMute);
 $("#comms-camera").addEventListener("click",toggleCamera);
 $("#comms-screen").addEventListener("click",toggleScreenShare);
}
function syncTabs(){root.querySelectorAll("[data-tab]").forEach(function(b){b.setAttribute("aria-selected",String(b.dataset.tab===state.tab))})}
function loadDirectory(){
 return api("/users").then(function(data){state.self=data.self;state.users=data.users||[];return state});
}
function loadConversations(){
 return api("/conversations").then(function(data){state.conversations=data.conversations||[];drawList()});
}
function drawList(){
 var list=$("#comms-list");if(!list)return;list.textContent="";
 var source=state.tab==="contacts"?state.users:state.conversations;
 var filtered=source.filter(function(item){
  var hay=(item.displayName||item.name||item.title||"")+" "+(item.jobTitle||item.preview||"");
  return hay.toLowerCase().indexOf(state.search)>=0 && (state.tab!=="contacts"||item.key!==state.self.key);
 });
 if(!filtered.length){list.appendChild(node("div","comms-empty",state.tab==="contacts"?"لا توجد حسابات أعضاء ظاهرة حالياً.":"لا توجد محادثات بعد."));return}
 filtered.forEach(function(item){
  var isContact=state.tab==="contacts",name=isContact?item.displayName:(item.title||item.name||"محادثة");
  var b=node("button","comms-item");b.type="button";b.setAttribute("aria-current",String(!isContact&&state.active&&state.active.id===item.id));
  b.appendChild(node("span","comms-avatar",initials(name)));
  var main=node("span","comms-item-main");main.appendChild(node("span","comms-item-name",name));
  main.appendChild(node("span","comms-item-preview",isContact?(item.jobTitle||"عضو في مركز الأدوات"):(item.preview||"ابدأ المحادثة")));
  b.appendChild(main);
  if(!isContact){var meta=node("span","comms-item-meta");if(item.lastAt)meta.appendChild(node("span","",formatTime(item.lastAt)));if(item.unread)meta.appendChild(node("i","comms-new-dot"));b.appendChild(meta)}
  b.addEventListener("click",function(){if(isContact)startDirect(item);else openConversation(item.id)});
  list.appendChild(b);
 });
}
function startDirect(person){
 api("/conversations",{method:"POST",json:{type:"direct",members:[person.key]}}).then(function(data){return loadConversations().then(function(){state.tab="chats";syncTabs();drawList();openConversation(data.conversation.id)})}).catch(function(e){toast(e.message)});
}
function openGroupDialog(){
 var dialog=$("#comms-group-dialog"),container=$("#comms-group-users");container.textContent="";
 state.users.forEach(function(person){
  if(person.key===state.self.key)return;
  var label=node("label","comms-contact-check");var input=node("input");input.type="checkbox";input.value=person.key;
  label.appendChild(input);label.appendChild(node("span","comms-avatar",initials(person.displayName)));
  var name=node("span","");name.appendChild(node("strong","",person.displayName));name.appendChild(node("small","",person.jobTitle||"عضو"));label.appendChild(name);container.appendChild(label);
 });
 $("#comms-group-name").value="";
 dialog.showModal();
}
function createGroup(){
 var title=$("#comms-group-name").value.trim();
 var members=Array.from($("#comms-group-users").querySelectorAll("input:checked")).map(function(x){return x.value});
 if(!title){toast("اكتب اسم المجموعة أولاً.");return}
 if(!members.length){toast("اختر عضواً واحداً على الأقل.");return}
 api("/conversations",{method:"POST",json:{type:"group",title:title,members:members}}).then(function(data){
  $("#comms-group-dialog").close();return loadConversations().then(function(){state.tab="chats";syncTabs();drawList();openConversation(data.conversation.id)});
 }).catch(function(e){toast(e.message)});
}
function openConversation(id){
 var item=state.conversations.find(function(c){return c.id===id});if(!item)return;
 closeSocket();state.active=item;state.messages=[];drawList();
 var content=$("#comms-content");content.textContent="";
 var head=node("header","comms-chat-head"),person=node("div","comms-chat-person");
 person.appendChild(node("span","comms-avatar",initials(item.title||item.name)));
 var identity=node("div","");identity.appendChild(node("strong","",item.title||item.name));identity.appendChild(node("small","",item.type==="group"?"مجموعة · "+(item.membersCount||0)+" أعضاء":"محادثة خاصة"));person.appendChild(identity);head.appendChild(person);
 var actions=node("div","comms-chat-actions");
 actions.appendChild(button("📹","comms-icon-btn",startCall));
 head.appendChild(actions);content.appendChild(head);
 var incoming=node("div","comms-incoming");incoming.id="comms-incoming";incoming.hidden=true;content.appendChild(incoming);
 var status=node("div","comms-status");status.id="comms-status";status.textContent="جارٍ الاتصال بالمحادثة…";content.appendChild(status);
 var messages=node("div","comms-messages");messages.id="comms-messages";content.appendChild(messages);
 var composer=node("div","comms-composer");
 var row=node("div","comms-compose-row");
 var fileBtn=button("＋","comms-icon-btn",function(){$("#comms-file-input").click()});fileBtn.title="إرفاق Excel أو صورة أو صوت";row.appendChild(fileBtn);
 var voiceBtn=button("🎙","comms-icon-btn",toggleRecording);voiceBtn.id="comms-voice";voiceBtn.title="تسجيل رسالة صوتية";row.appendChild(voiceBtn);
 var input=node("textarea","comms-input");input.id="comms-message-input";input.rows=1;input.maxLength=4000;input.placeholder="اكتب رسالتك هنا…";row.appendChild(input);
 var send=button("➤","comms-send-btn",sendMessage);send.title="إرسال الرسالة";row.appendChild(send);
 composer.appendChild(row);
 var hint=node("div","comms-hint","المرفقات المسموحة: Excel وCSV والصور والصوت · الحد الأقصى للملف 7 ميجابايت.");composer.appendChild(hint);
 var fileInput=node("input");fileInput.type="file";fileInput.id="comms-file-input";fileInput.hidden=true;fileInput.accept=".xlsx,.xls,.csv,.png,.jpg,.jpeg,.webp,.gif,.mp3,.m4a,.wav,.ogg,.webm";fileInput.addEventListener("change",function(){if(fileInput.files&&fileInput.files[0])uploadFile(fileInput.files[0]);fileInput.value=""});composer.appendChild(fileInput);
 input.addEventListener("keydown",function(e){if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();sendMessage()}});
 content.appendChild(composer);
 api("/history?conversation="+encodeURIComponent(id)).then(function(data){state.messages=data.messages||[];drawMessages();markRead();connectSocket(id)}).catch(function(e){setStatus(e.message,true)});
}
function drawMessages(){
 var box=$("#comms-messages");if(!box)return;box.textContent="";
 state.messages.forEach(function(message){appendMessage(message,false)});
 box.scrollTop=box.scrollHeight;
}
function appendMessage(message,scroll){
 var box=$("#comms-messages");if(!box)return;
 var mine=message.senderKey===state.self.key;
 var item=node("article","comms-message"+(mine?" mine":""));
 if(!mine)item.appendChild(node("span","comms-message-sender",message.senderName||"عضو"));
 var bubble=node("div","comms-bubble");
 if(message.text)bubble.appendChild(node("div","",message.text));
 if(message.attachment)renderAttachment(bubble,message.attachment);
 item.appendChild(bubble);item.appendChild(node("span","comms-message-time",formatTime(message.createdAt)));
 box.appendChild(item);if(scroll!==false)box.scrollTop=box.scrollHeight;
}
function renderAttachment(parent,file){
 var card=node("div","comms-attachment");var ext=String(file.name||"").split(".").pop().toLowerCase();
 var isImage=["png","jpg","jpeg","webp","gif"].includes(ext),isAudio=["mp3","m4a","wav","ogg","webm"].includes(ext);
 card.appendChild(node("span","comms-attachment-icon",isImage?"▧":isAudio?"♫":"▤"));
 var info=node("span","comms-attachment-info");info.appendChild(node("strong","",file.name||"مرفق"));info.appendChild(node("small","",sizeLabel(file.size)));card.appendChild(info);
 if(isAudio){var audio=node("audio");audio.controls=true;audio.preload="none";loadAttachment(file.id,state.active&&state.active.id).then(function(url){audio.src=url}).catch(function(){});card.appendChild(audio)}
 var download=button("↓","comms-icon-btn",function(){loadAttachment(file.id,state.active&&state.active.id).then(function(url){var a=node("a");a.href=url;a.download=file.name||"attachment";a.click()}).catch(function(e){toast(e.message)})});download.title="تنزيل المرفق";card.appendChild(download);
 parent.appendChild(card);
 if(isImage){loadAttachment(file.id,state.active&&state.active.id).then(function(url){var img=node("img","comms-image-preview");img.src=url;img.alt=file.name||"صورة مرفقة";parent.appendChild(img)}).catch(function(){})}
}
var objectUrls={};
function loadAttachment(id,conversationId){
 if(objectUrls[id])return Promise.resolve(objectUrls[id]);
 var roomId=conversationId||(state.active&&state.active.id)||"";
 return api("/files/"+encodeURIComponent(id)+"?conversation="+encodeURIComponent(roomId),{raw:true}).then(function(r){return r.blob()}).then(function(blob){var url=URL.createObjectURL(blob);objectUrls[id]=url;return url});
}
function markRead(){if(!state.active)return;api("/read",{method:"POST",json:{conversationId:state.active.id}}).then(function(){var item=state.conversations.find(function(c){return c.id===state.active.id});if(item)item.unread=false;drawList()}).catch(function(){});}
function connectSocket(id){
 authToken().then(function(token){
  var base=new URL(workerBase());base.protocol=base.protocol==="https:"?"wss:":"ws:";
  var url=base.origin+"/api/comms/socket?conversation="+encodeURIComponent(id);
  var ws=new WebSocket(url,["comms.v1","auth."+token]);state.socket=ws;
  ws.onopen=function(){setStatus("متصل · الرسائل الفورية تعمل")};
  ws.onclose=function(){if(state.active&&state.active.id===id)setStatus("انقطع الاتصال المباشر. حدّث الصفحة لإعادة الاتصال.",true)};
  ws.onerror=function(){setStatus("تعذّر الاتصال الفوري. تحقق من الشبكة.",true)};
  ws.onmessage=function(event){var data;try{data=JSON.parse(event.data)}catch(e){return}handleSocket(data)};
 }).catch(function(e){setStatus(e.message,true)});
}
function closeSocket(){if(state.socket){try{state.socket.close()}catch(e){}state.socket=null}}
function socketSend(data){if(!state.socket||state.socket.readyState!==WebSocket.OPEN){toast("الاتصال غير جاهز. حاول بعد لحظة.");return false}state.socket.send(JSON.stringify(data));return true}
function handleSocket(data){
 if(data.type==="message"){
  if(!state.messages.some(function(m){return m.id===data.message.id})){state.messages.push(data.message);appendMessage(data.message,true);markRead()}
  return;
 }
 if(data.type==="presence"){setStatus((data.users||[]).length+" متصلون الآن");return}
 if(data.type==="error"){toast(data.message||"تعذّر تنفيذ العملية.");return}
 if(data.type==="call-state"){receiveCallState(data.call);return}
 if(data.type==="call-ended"){finishCallUi(data.reason||"انتهى الاجتماع");return}
 if(data.type==="rtc-signal"){handleRtcSignal(data);return}
}
function sendMessage(){
 var input=$("#comms-message-input");if(!input)return;var text=input.value.trim();if(!text)return;
 if(socketSend({type:"message",text:text})){input.value="";input.focus()}
}
function uploadFile(file){
 if(!file||!state.active)return;
 var ext=(file.name.split(".").pop()||"").toLowerCase();
 if(allowedExt.indexOf(ext)<0){toast("نوع الملف غير مسموح به.");return}
 if(file.size>7*1024*1024){toast("الحد الأقصى لحجم الملف 7 ميجابايت.");return}
 setStatus("جارٍ رفع "+file.name+"…");
 authToken().then(function(token){return fetch(workerBase()+"/api/comms/files?conversation="+encodeURIComponent(state.active.id),{method:"POST",headers:{"Authorization":"Bearer "+token,"X-File-Name":encodeURIComponent(file.name),"Content-Type":file.type||"application/octet-stream"},body:file})})
 .then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j.error&&j.error.message||"تعذّر رفع الملف.");return j})})
 .then(function(data){if(!socketSend({type:"message",text:"",attachment:data.file}))throw new Error("تم رفع الملف لكن الاتصال انقطع؛ أعد فتح المحادثة لإرسال المرفق.");setStatus("تم رفع المرفق وإرساله.")})
 .catch(function(e){setStatus(e.message,true);toast(e.message)});
}
function toggleRecording(){
 if(state.recorder&&state.recorder.state==="recording"){state.recorder.stop();return}
 if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia||!window.MediaRecorder){toast("المتصفح لا يدعم تسجيل الصوت.");return}
 navigator.mediaDevices.getUserMedia({audio:true}).then(function(stream){
  var options={};if(MediaRecorder.isTypeSupported("audio/webm"))options.mimeType="audio/webm";else if(MediaRecorder.isTypeSupported("audio/ogg"))options.mimeType="audio/ogg";
  var recorder=new MediaRecorder(stream,options);state.recordChunks=[];state.recorder=recorder;
  recorder.ondataavailable=function(e){if(e.data&&e.data.size)state.recordChunks.push(e.data)};
  recorder.onstop=function(){
   stream.getTracks().forEach(function(t){t.stop()});
   var type=recorder.mimeType||"audio/webm";var blob=new Blob(state.recordChunks,{type:type});var ext=type.indexOf("ogg")>=0?"ogg":(type.indexOf("mp4")>=0?"m4a":"webm");
   var file=new File([blob],"رسالة صوتية."+ext,{type:type,lastModified:Date.now()});uploadFile(file);state.recorder=null;var b=$("#comms-voice");if(b)b.textContent="🎙";
  };
  recorder.start();var b=$("#comms-voice");if(b)b.textContent="■";setStatus("جارٍ تسجيل الرسالة الصوتية… اضغط زر التسجيل للإيقاف.");
 }).catch(function(){toast("لم يتم السماح باستخدام الميكروفون.")});
}
function callOverlay(show){var box=$("#comms-call-overlay");if(box)box.hidden=!show}
function renderCallTiles(){
 var box=$("#comms-call-videos");if(!box)return;box.textContent="";
 if(state.localStream){var local=node("div","comms-video-tile");var video=node("video");video.autoplay=true;video.muted=true;video.playsInline=true;video.srcObject=state.localStream;local.appendChild(video);local.appendChild(node("span","comms-video-label","أنت"));box.appendChild(local)}
 Object.keys(state.remoteStreams).forEach(function(key){var data=state.remoteStreams[key];var tile=node("div","comms-video-tile");var video=node("video");video.autoplay=true;video.playsInline=true;video.srcObject=data.stream;tile.appendChild(video);tile.appendChild(node("span","comms-video-label",data.name||"مشارك"));box.appendChild(tile)});
}
function setCallStatus(text){var el=$("#comms-call-status");if(el)el.textContent=text}
function prepareMedia(){
 if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia)return Promise.reject(new Error("المتصفح لا يدعم الاتصال المرئي."));
 return navigator.mediaDevices.getUserMedia({video:true,audio:true}).then(function(stream){state.localStream=stream;callOverlay(true);renderCallTiles();return stream});
}
function startCall(){
 if(!state.active||!state.socket||state.socket.readyState!==WebSocket.OPEN){toast("افتح محادثة نشطة أولاً.");return}
 if(state.callId){toast("يوجد اجتماع نشط بالفعل.");return}
 prepareMedia().then(function(){state.callId=(crypto.randomUUID?crypto.randomUUID():String(Date.now())+"-"+Math.random().toString(36).slice(2));$("#comms-call-title").textContent="اجتماع: "+(state.active.title||state.active.name);setCallStatus("بانتظار انضمام الآخرين…");socketSend({type:"call-start",callId:state.callId})})
 .catch(function(e){toast(e.message||"تعذّر تشغيل الكاميرا والميكروفون.")});
}
function receiveCallState(call){
 if(!call){return}
 state.call=call;state.callId=call.id;
 if(!state.localStream){
  callOverlay(true);$("#comms-call-title").textContent="دعوة إلى اجتماع مرئي";
  setCallStatus((call.participants||[]).map(function(p){return p.name}).join("، ")+" يدعوك للاجتماع.");
  var head=$("#comms-call-status");if(head)head.textContent="يوجد اجتماع جارٍ. استخدم زر الانضمام للمتابعة.";
  if(!$("#comms-join-call")){var b=button("انضم للاجتماع","btn primary",joinCall);b.id="comms-join-call";$("#comms-call-window")||$("#comms-call-overlay").querySelector(".comms-call-window").insertBefore(b,$("#comms-call-videos"))}
 }
 if((call.participants||[]).some(function(p){return p.key===state.self.key})){
  var join=$("#comms-join-call");if(join)join.remove();
  setCallStatus("المشاركون: "+call.participants.map(function(p){return p.name}).join("، "));
  syncPeers(call.participants);
 }
}
function joinCall(){
 if(!state.callId)return;
 prepareMedia().then(function(){var b=$("#comms-join-call");if(b)b.remove();socketSend({type:"call-join",callId:state.callId});setCallStatus("جارٍ الانضمام للاجتماع…")})
 .catch(function(e){toast(e.message||"تعذّر تشغيل الكاميرا والميكروفون.")});
}
function syncPeers(participants){
 var keys=(participants||[]).map(function(p){return p.key}).filter(function(k){return k&&k!==state.self.key});
 keys.forEach(function(key){if(!state.peers[key])createPeer(key,participants.find(function(p){return p.key===key})||{})});
 Object.keys(state.peers).forEach(function(key){if(keys.indexOf(key)<0){try{state.peers[key].close()}catch(e){}delete state.peers[key];delete state.remoteStreams[key];delete state.pendingCandidates[key]}});
 renderCallTiles();
}
function sendRtc(target,signal){socketSend({type:"rtc-signal",callId:state.callId,target:target,signal:signal})}
function createPeer(remoteKey,person){
 var pc=new RTCPeerConnection({iceServers:[{urls:"stun:stun.l.google.com:19302"},{urls:"stun:stun1.l.google.com:19302"}]});state.peers[remoteKey]=pc;state.pendingCandidates[remoteKey]=[];
 if(state.localStream)state.localStream.getTracks().forEach(function(track){pc.addTrack(track,state.localStream)});
 pc.onicecandidate=function(e){if(e.candidate)sendRtc(remoteKey,{candidate:e.candidate})};
 pc.ontrack=function(e){var stream=e.streams&&e.streams[0];if(stream){state.remoteStreams[remoteKey]={stream:stream,name:person.name||"مشارك"};renderCallTiles()}};
 pc.onconnectionstatechange=function(){if(["failed","disconnected","closed"].includes(pc.connectionState)){delete state.remoteStreams[remoteKey];renderCallTiles()}};
 if(String(state.self.key)<String(remoteKey)){
  pc.createOffer().then(function(offer){return pc.setLocalDescription(offer)}).then(function(){sendRtc(remoteKey,{description:pc.localDescription})}).catch(function(){});
 }
 return pc;
}
function handleRtcSignal(data){
 if(!state.callId||data.callId!==state.callId||!data.from)return;
 var pc=state.peers[data.from]||createPeer(data.from,{name:data.fromName||"مشارك"});var signal=data.signal||{};
 if(signal.description){
  var desc=new RTCSessionDescription(signal.description);
  pc.setRemoteDescription(desc).then(function(){
   var queued=state.pendingCandidates[data.from]||[];state.pendingCandidates[data.from]=[];
   return queued.reduce(function(chain,candidate){return chain.then(function(){return pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(function(){})})},Promise.resolve());
  }).then(function(){if(desc.type==="offer")return pc.createAnswer().then(function(answer){return pc.setLocalDescription(answer)}).then(function(){sendRtc(data.from,{description:pc.localDescription})})}).catch(function(){});
 }else if(signal.candidate){
  if(pc.remoteDescription&&pc.remoteDescription.type)pc.addIceCandidate(new RTCIceCandidate(signal.candidate)).catch(function(){});
  else{state.pendingCandidates[data.from]=state.pendingCandidates[data.from]||[];state.pendingCandidates[data.from].push(signal.candidate)}
 }
}
function toggleMute(){
 if(!state.localStream)return;
 var track=state.localStream.getAudioTracks()[0];if(!track)return;track.enabled=!track.enabled;$("#comms-mute").textContent=track.enabled?"كتم الصوت":"تشغيل الصوت";
}
function toggleCamera(){
 if(!state.localStream)return;
 var track=state.localStream.getVideoTracks()[0];if(!track)return;track.enabled=!track.enabled;$("#comms-camera").textContent=track.enabled?"إيقاف الكاميرا":"تشغيل الكاميرا";
}
function toggleScreenShare(){
 if(!state.localStream||!navigator.mediaDevices.getDisplayMedia){toast("مشاركة الشاشة غير مدعومة في هذا المتصفح.");return}
 if(state.screenStream){state.screenStream.getTracks().forEach(function(t){t.stop()});state.screenStream=null;restoreCameraTrack();$("#comms-screen").textContent="مشاركة الشاشة";return}
 navigator.mediaDevices.getDisplayMedia({video:true}).then(function(stream){
  state.screenStream=stream;var track=stream.getVideoTracks()[0];
  Object.keys(state.peers).forEach(function(key){var sender=state.peers[key].getSenders().find(function(s){return s.track&&s.track.kind==="video"});if(sender)sender.replaceTrack(track).catch(function(){})});
  track.onended=function(){state.screenStream=null;restoreCameraTrack();$("#comms-screen").textContent="مشاركة الشاشة"};
  $("#comms-screen").textContent="إيقاف المشاركة";
 }).catch(function(){toast("لم يتم السماح بمشاركة الشاشة.")});
}
function restoreCameraTrack(){
 var track=state.localStream&&state.localStream.getVideoTracks()[0];if(!track)return;
 Object.keys(state.peers).forEach(function(key){var sender=state.peers[key].getSenders().find(function(s){return s.track&&s.track.kind==="video"});if(sender)sender.replaceTrack(track).catch(function(){})});
}
function leaveCall(){
 if(state.callId)socketSend({type:"call-leave",callId:state.callId});
 cleanupCall("تم إنهاء الاجتماع.");
}
function cleanupCall(message){
 if(state.screenStream)state.screenStream.getTracks().forEach(function(t){t.stop()});
 if(state.localStream)state.localStream.getTracks().forEach(function(t){t.stop()});
 Object.keys(state.peers).forEach(function(k){try{state.peers[k].close()}catch(e){}});
 state.peers={};state.remoteStreams={};state.localStream=null;state.screenStream=null;state.call=null;state.callId=null;callOverlay(false);
 var join=$("#comms-join-call");if(join)join.remove();if(message)setCallStatus(message);
}
function finishCallUi(reason){cleanupCall(reason||"انتهى الاجتماع.");}
function boot(){
 if(!TG||!TG.loggedIn()){root.innerHTML='<div class="comms-empty"><strong>يلزم تسجيل الدخول</strong><span>سجّل الدخول إلى حسابك في مركز الأدوات لاستخدام التواصل الداخلي.</span><a class="btn primary" href="login.html">تسجيل الدخول</a></div>';return}
 TG.verify().then(function(ok){if(!ok)throw new Error("تعذّر التحقق من جلسة الحساب. سجّل الدخول مجدداً.");renderShell();return loadDirectory()}).then(function(){return loadConversations()}).catch(function(e){root.innerHTML="";var box=node("div","comms-empty");box.appendChild(node("strong","", "تعذّر تحميل مركز التواصل"));box.appendChild(node("span","",e.message));box.appendChild(button("إعادة المحاولة","btn primary",boot));root.appendChild(box)});
}
boot();
window.addEventListener("beforeunload",function(){closeSocket();cleanupCall()});
})();