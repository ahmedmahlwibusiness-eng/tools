/* In-app approval notifications — shared tools header widget */
(function(){
'use strict';
var T=window.TG,D=document;
if(!T||!D.getElementById('app-notifications-toggle'))return;
var button=D.getElementById('app-notifications-toggle');
var badge=D.getElementById('app-notification-badge');
var loader=D.querySelector('script[data-tg-notification-loader]');
var base=String(loader&&loader.dataset.worker||T.C&&T.C['رابط خادم الذكاء الاصطناعي']||T.C&&T.C['رابط خادم الأدوات']||'').replace(/\/+$/,'');
var panel=null,items=[],unread=0,busy=false,timer=null;
function safeUrl(value){
  try{
    var url=new URL(String(value||'./'),location.href);
    if(url.origin!==location.origin)return './';
    if(!/\.html$/.test(url.pathname))return './';
    return url.pathname.split('/').pop()+url.search+url.hash;
  }catch(e){return './'}
}
function api(path,body){
  return T.getIdToken().then(function(token){
    if(!token)throw new Error('انتهت جلسة الدخول.');
    return fetch(base+path,{
      method:body===undefined?'GET':'POST',
      headers:{'Authorization':'Bearer '+token,'Content-Type':'application/json'},
      body:body===undefined?undefined:JSON.stringify(body),
      cache:'no-store'
    }).then(function(response){
      return response.json().catch(function(){return{}}).then(function(data){
        if(!response.ok)throw new Error(data.error&&data.error.message||'تعذّر تحميل الإشعارات.');
        return data;
      });
    });
  });
}
function node(tag,className,text){
  var element=D.createElement(tag);
  if(className)element.className=className;
  if(text!==undefined)element.textContent=text;
  return element;
}
function formatDate(value){
  if(!value)return '';
  var date=new Date(value);
  if(!Number.isFinite(date.getTime()))return '';
  try{return new Intl.DateTimeFormat('ar-YE',{dateStyle:'medium',timeStyle:'short'}).format(date)}
  catch(e){return date.toLocaleString()}
}
function updateBadge(){
  badge.textContent=unread>99?'99+':String(unread);
  badge.hidden=unread<1;
  button.classList.toggle('has-unread',unread>0);
  button.setAttribute('aria-label',unread?'الإشعارات — '+unread+' غير مقروء':'الإشعارات');
  button.title=unread?'لديك '+unread+' إشعار غير مقروء':'الإشعارات وطلبات الاعتماد';
}
function render(){
  updateBadge();
  if(!panel)return;
  var list=panel.querySelector('.app-notification-list');
  var count=panel.querySelector('.app-notification-count');
  count.textContent=unread?unread+' إشعار غير مقروء':'لا توجد إشعارات غير مقروءة';
  var old=list.scrollTop;list.textContent='';
  if(!items.length){
    list.appendChild(node('div','app-notification-empty','لا توجد إشعارات حالياً. ستظهر هنا طلبات الاعتماد والإجراءات التي تحتاج إلى متابعتك.'));
  }else{
    items.forEach(function(item){
      var card=node('article','app-notification-item'+(item.readAt?' read':' unread'));
      var top=node('div','app-notification-item-top');
      top.appendChild(node('strong','',item.title||'إشعار'));
      top.appendChild(node('small','',formatDate(item.createdAt)));
      card.appendChild(top);
      card.appendChild(node('p','',item.message||''));
      var meta=node('div','app-notification-meta');
      meta.appendChild(node('span','app-notification-source',item.sourceLabel||'مركز الأدوات'));
      if(item.actor&&item.actor.displayName)meta.appendChild(node('span','', 'من: '+item.actor.displayName));
      card.appendChild(meta);
      var actions=node('div','app-notification-actions');
      var open=node('a','btn primary app-notification-open','فتح الشاشة');
      open.href=safeUrl(item.url);
      open.addEventListener('click',function(event){
        var href=open.href;
        event.preventDefault();
        var navigate=function(){location.href=href};
        if(item.readAt){navigate();return}
        api('/api/notifications/read',{id:item.id}).then(function(data){
          items=Array.isArray(data.notifications)?data.notifications:items;
          unread=Number(data.unreadCount)||0;
          navigate();
        }).catch(navigate);
      });
      actions.appendChild(open);
      if(!item.readAt){
        var mark=node('button','btn app-notification-mark','تحديد كمقروء');
        mark.type='button';
        mark.addEventListener('click',function(){markRead(item.id)});
        actions.appendChild(mark);
      }
      card.appendChild(actions);
      list.appendChild(card);
    });
  }
  list.scrollTop=old;
}
function positionPanel(){
  if(!panel||panel.hidden)return;
  var rect=button.getBoundingClientRect();
  var viewportWidth=Math.max(D.documentElement.clientWidth,window.innerWidth||0);
  var viewportHeight=Math.max(D.documentElement.clientHeight,window.innerHeight||0);
  var panelWidth=Math.max(1,Math.min(432,viewportWidth-16));
  var right=Math.max(8,Math.min(viewportWidth-rect.right,viewportWidth-panelWidth-8));
  var top=Math.max(8,Math.min(rect.bottom+8,viewportHeight-180));
  var availableHeight=Math.max(160,viewportHeight-top-8);
  panel.style.left='auto';
  panel.style.right=right+'px';
  panel.style.top=top+'px';
  panel.style.width=panelWidth+'px';
  panel.style.maxHeight=Math.min(Math.round(viewportHeight*.72),availableHeight,592)+'px';
}
function ensurePanel(){
  if(panel)return panel;
  panel=node('section','app-notifications-panel');
  panel.id='app-notifications-panel';
  panel.hidden=true;
  panel.setAttribute('role','dialog');
  panel.setAttribute('aria-label','الإشعارات وطلبات الاعتماد');
  var header=node('div','app-notifications-head');
  var heading=node('div','');
  heading.appendChild(node('strong','','الإشعارات'));
  heading.appendChild(node('small','app-notification-count','جارٍ التحميل…'));
  header.appendChild(heading);
  var headActions=node('div','app-notifications-head-actions');
  var refresh=node('button','btn app-notification-refresh','تحديث');
  refresh.type='button';refresh.addEventListener('click',function(){load(true)});
  var close=node('button','btn app-notification-close','×');
  close.type='button';close.setAttribute('aria-label','إغلاق الإشعارات');
  close.addEventListener('click',togglePanel);
  headActions.appendChild(refresh);headActions.appendChild(close);
  header.appendChild(headActions);
  panel.appendChild(header);
  panel.appendChild(node('div','app-notification-list'));
  var footer=node('div','app-notifications-footer');
  var markAll=node('button','btn app-notification-mark-all','تحديد الكل كمقروء');
  markAll.type='button';markAll.addEventListener('click',markAllRead);
  footer.appendChild(markAll);panel.appendChild(footer);
  D.body.appendChild(panel);
  return panel;
}
function load(showError){
  if(busy)return Promise.resolve();
  busy=true;
  return api('/api/notifications').then(function(data){
    items=Array.isArray(data.notifications)?data.notifications:[];
    unread=Number(data.unreadCount)||0;
    render();
  }).catch(function(error){
    if(showError&&panel){
      var list=panel.querySelector('.app-notification-list');
      list.textContent='';
      list.appendChild(node('div','app-notification-empty',error.message||'تعذّر تحميل الإشعارات.'));
    }
  }).finally(function(){busy=false});
}
function markRead(id){
  api('/api/notifications/read',{id:id}).then(function(data){
    items=Array.isArray(data.notifications)?data.notifications:items.map(function(item){
      return item.id===id?Object.assign({},item,{readAt:new Date().toISOString()}):item;
    });
    unread=Number(data.unreadCount)||0;render();
  }).catch(function(error){T.toast(error.message||'تعذّر تحديث الإشعار')});
}
function markAllRead(){
  api('/api/notifications/read-all',{}).then(function(data){
    items=Array.isArray(data.notifications)?data.notifications:items;
    unread=Number(data.unreadCount)||0;render();
  }).catch(function(error){T.toast(error.message||'تعذّر تحديث الإشعارات')});
}
function togglePanel(){
  ensurePanel();
  panel.hidden=!panel.hidden;
  button.setAttribute('aria-expanded',String(!panel.hidden));
  if(!panel.hidden){
    positionPanel();
    load(true);
  }
}
button.addEventListener('click',togglePanel);
window.addEventListener('resize',positionPanel);
window.addEventListener('scroll',function(){
  if(panel&&!panel.hidden)positionPanel();
},{passive:true});
D.addEventListener('click',function(event){
  if(panel&&!panel.hidden&&!panel.contains(event.target)&&!button.contains(event.target)){
    panel.hidden=true;button.setAttribute('aria-expanded','false');
  }
});
D.addEventListener('keydown',function(event){
  if(event.key==='Escape'&&panel&&!panel.hidden){
    panel.hidden=true;button.setAttribute('aria-expanded','false');button.focus();
  }
});
load(false);
timer=window.setInterval(function(){
  if(D.visibilityState!=='hidden')load(false);
},5000);
D.addEventListener('visibilitychange',function(){
  if(D.visibilityState==='visible')load(false);
});
window.addEventListener('focus',function(){load(false)});
window.addEventListener('beforeunload',function(){if(timer)window.clearInterval(timer)});
})();