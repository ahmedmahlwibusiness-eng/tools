/* واجهة معاينة فقط — لا تتصل بأي API ولا تحفظ بيانات */
(function(){
  'use strict';
  var tabs=Array.prototype.slice.call(document.querySelectorAll('.ot-beta-tabs [data-tab]'));
  var panels=Array.prototype.slice.call(document.querySelectorAll('.ot-beta-tab-panel'));
  function activate(name,moveFocus){
    tabs.forEach(function(tab){
      var active=tab.getAttribute('data-tab')===name;
      tab.classList.toggle('active',active);
      tab.setAttribute('aria-selected',String(active));
      tab.tabIndex=active?0:-1;
      if(active&&moveFocus)tab.focus();
    });
    panels.forEach(function(panel){
      var active=panel.id==='ot-tab-'+name;
      panel.classList.toggle('active',active);
      panel.hidden=!active;
    });
  }
  tabs.forEach(function(tab,index){
    tab.addEventListener('click',function(){activate(tab.getAttribute('data-tab'),false)});
    tab.addEventListener('keydown',function(event){
      if(event.key!=='ArrowLeft'&&event.key!=='ArrowRight'&&event.key!=='Home'&&event.key!=='End')return;
      event.preventDefault();
      var next=index;
      if(event.key==='Home')next=0;
      else if(event.key==='End')next=tabs.length-1;
      else next=(index+(event.key==='ArrowLeft'?1:-1)+tabs.length)%tabs.length;
      activate(tabs[next].getAttribute('data-tab'),true);
    });
  });
  activate('overview',false);
})();