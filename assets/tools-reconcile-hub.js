/* Reconciliation workspace: embeds the updated standalone Universal Reconciler directly. */
(function (g) {
  'use strict';
  function node(tag, className, text) {
    var item = document.createElement(tag);
    if (className) item.className = className;
    if (text != null) item.textContent = text;
    return item;
  }
  g.TG_RECON = function (root) {
    var shell = node('section', 'rc-hub rc-hub-single');
    var header = node('div', 'rc-hub-header');
    var title = node('div', 'rc-hub-title');
    title.appendChild(node('span', 'rc-hub-kicker', 'ACCOUNT RECONCILIATION WORKSPACE'));
    title.appendChild(node('h2', '', 'مركز مطابقة الحسابات'));
    title.appendChild(node('p', '', 'المحرك المعتمد للمطابقة الشاملة للحسابات.'));
    var mark = node('div', 'rc-hub-mark', '⇄');
    mark.setAttribute('aria-hidden', 'true');
    header.appendChild(title);
    header.appendChild(mark);

    var panel = node('div', 'rc-hub-panel rc-hub-panel-single');
    panel.id = 'reconcile-mode-panel';
    panel.setAttribute('role', 'region');
    panel.setAttribute('aria-label', 'محرك المطابقة الشامل');
    var view = node('div', 'rc-mode-view rc-mode-view-universal');
    panel.appendChild(view);

    var universalFrame = null;
    var universalRouteRestore = null;
    var lastAppliedHeight = 0;

    function applyFrameHeight(rawHeight) {
      if (!universalFrame) return;
      var parsed = Number(rawHeight);
      if (!Number.isFinite(parsed) || parsed <= 0) return;
      var minH = g.innerWidth <= 700 ? 640 : 720;
      var nextHeight = Math.max(minH, Math.ceil(parsed + 8));
      if (Math.abs(nextHeight - lastAppliedHeight) < 2) return;
      lastAppliedHeight = nextHeight;
      universalFrame.style.height = nextHeight + 'px';
    }

    function fitNativeFrame() {
      try {
        if (!universalFrame) return;
        var doc = universalFrame.contentDocument;
        var win = universalFrame.contentWindow;
        if (!doc || !win) return;
        var mainEl = doc.querySelector('main');
        var cs = doc.body ? win.getComputedStyle(doc.body) : null;
        var padY = cs ? (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0) : 0;
        var h = mainEl
          ? Math.ceil(mainEl.getBoundingClientRect().height + padY)
          : Math.ceil(doc.body ? doc.body.offsetHeight : 0);
        if (h > 0) {
          g.requestAnimationFrame(function () { applyFrameHeight(h); });
        }
      } catch (_) {}
    }

    function mountUniversal() {
      if (universalFrame) return;
      var originalUrl = g.location.href;
      var originalPath = g.location.pathname;
      var routeName = originalPath.replace(/\/+$/, '').split('/').pop();
      var restoreRoute = routeName === 'reconcile';
      var canonicalPath = restoreRoute ? originalPath + '.html' : originalPath;
      if (restoreRoute) {
        g.history.replaceState(g.history.state, '', canonicalPath + g.location.search + g.location.hash);
      }
      var frame = node('iframe', 'rc-universal-frame');
      if (restoreRoute) {
        universalRouteRestore = { originalUrl: originalUrl, canonicalPath: canonicalPath };
      }
      frame.title = 'محرك المطابقة الشامل';
      frame.src = 'assets/reconcile-v15.3/universal-reconciler-v15.3.html?v=7';
      frame.loading = 'eager';
      frame.setAttribute('referrerpolicy', 'same-origin');
      frame.style.cssText = 'display:block;width:100%;min-height:720px;height:780px;border:0;border-radius:0;background:transparent;overflow:hidden;';
      frame.addEventListener('load', function () {
        fitNativeFrame();
      });
      universalFrame = frame;
      view.appendChild(frame);
    }

    if (!g.__TGUniversalReconcilerMessageBound) {
      g.__TGUniversalReconcilerMessageBound = true;
      g.addEventListener('message', function (event) {
        var data = event && event.data;
        if (!universalFrame || event.origin !== g.location.origin || event.source !== universalFrame.contentWindow) return;
        if (!data || data.type !== 'tg-universal-reconciler-height') return;
        var height = Number(data.height);
        if (!Number.isFinite(height)) return;
        g.requestAnimationFrame(function () { applyFrameHeight(height); });
        if (universalRouteRestore && g.location.pathname === universalRouteRestore.canonicalPath) {
          g.history.replaceState(g.history.state, '', universalRouteRestore.originalUrl);
          universalRouteRestore = null;
        }
      });
    }

    shell.appendChild(header);
    root.textContent = '';
    root.appendChild(shell);

    // Integrated column-mapping step inside the account reconciliation workspace.
    var mapperBar = node('div', 'rc-mapper-toolbar');
    mapperBar.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:12px 16px;margin:0 0 12px;background:var(--card,#fff);border:1px solid var(--line,#dbe4ee);border-radius:12px;';
    var mapperInfo = node('div', '');
    mapperInfo.appendChild(node('strong', '', 'ملفات غير متطابقة الأعمدة؟'));
    mapperInfo.appendChild(node('div', 'muted', 'عرّف أعمدة كل ملف قبل إجراء المطابقة، مع الاحتفاظ بمصدر الملف والورقة والصف.'));
    var mapperActions = node('div', '');
    mapperActions.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;';
    var mapperOpen = node('button', 'btn primary', 'تهيئة أعمدة الملفات');
    mapperOpen.type = 'button';
    var mapperClose = node('button', 'btn', 'العودة إلى المطابقة');
    mapperClose.type = 'button';
    mapperClose.hidden = true;
    mapperActions.appendChild(mapperOpen);
    mapperActions.appendChild(mapperClose);
    mapperBar.appendChild(mapperInfo);
    mapperBar.appendChild(mapperActions);
    var mapperPanel = node('section', 'rc-column-mapper-panel');
    mapperPanel.style.cssText = 'display:none;margin:0 0 16px;border:1px solid var(--line,#dbe4ee);border-radius:12px;overflow:hidden;background:var(--card,#fff);';
    var mapperFrame = node('iframe', 'rc-column-mapper-frame');
    mapperFrame.title = 'معالج تهيئة أعمدة ملفات المطابقة';
    mapperFrame.src = 'assets/reconcile-v15.3/column-mapper.html';
    mapperFrame.loading = 'lazy';
    mapperFrame.style.cssText = 'display:block;width:100%;height:1100px;min-height:780px;border:0;background:#f3f6fb;';
    mapperPanel.appendChild(mapperFrame);
    shell.insertBefore(mapperBar, panel);
    shell.insertBefore(mapperPanel, panel);
    mapperOpen.addEventListener('click', function () {
      mapperPanel.style.display = 'block';
      panel.style.display = 'none';
      mapperOpen.hidden = true;
      mapperClose.hidden = false;
      mapperPanel.scrollIntoView({behavior:'smooth',block:'start'});
    });
    mapperClose.addEventListener('click', function () {
      mapperPanel.style.display = 'none';
      panel.style.display = '';
      mapperOpen.hidden = false;
      mapperClose.hidden = true;
      panel.scrollIntoView({behavior:'smooth',block:'start'});
    });
    function showGuestShareControls(){
      if(!g.TG||!g.TG.loggedIn||!g.TG.loggedIn()||!g.TG.getIdToken)return;
      var base=String((g.TG.C||{})['رابط خادم الذكاء الاصطناعي']||'').replace(/\/$/,'');
      if(!base)return;
      g.TG.getIdToken().then(function(token){
        if(!token)return null;
        return fetch(base+'/api/guest-links',{headers:{Authorization:'Bearer '+token},cache:'no-store'}).then(function(response){
          if(!response.ok)return null;
          return response.json();
        });
      }).then(function(data){
        if(!data||!g.TG.loggedIn())return;
        var actions=node('div','guest-share-toolbar');
        actions.style.cssText='display:flex;justify-content:center;align-items:center;gap:10px;flex-wrap:wrap;padding:12px 16px;border-bottom:1px solid var(--line,#dbe4ee)';
        var share=g.TG.btn('إنشاء رابط ضيف للمطابقة','external-link',function(){
          var days=Number(g.prompt('مدة رابط المطابقة بالأيام (1 إلى 90):','7'));
          if(!Number.isInteger(days)||days<1||days>90)return;
          var raw=g.prompt('الحد الأقصى لمرات الاستخدام؟ اتركه فارغاً دون حد.','');
          if(raw===null)return;
          var maxUses=raw.trim()===''?null:Number(raw);
          if(maxUses!==null&&(!Number.isInteger(maxUses)||maxUses<1||maxUses>10000)){g.TG.toast('أدخل عدداً صحيحاً من 1 إلى 10000.');return}
          share.disabled=true;
          g.TG.getIdToken().then(function(idToken){
            return fetch(base+'/api/guest-links',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+idToken},body:JSON.stringify({toolId:'rec',label:'رابط ضيف — مطابقة الحسابات',expiresInDays:days,maxUses:maxUses}),cache:'no-store'});
          }).then(function(response){return response.json().then(function(payload){if(!response.ok)throw new Error(payload.error&&payload.error.message||'تعذّر إنشاء الرابط.');return payload})})
          .then(function(payload){
            var target=new URL('reconcile.html',g.location.href);target.search='';target.hash='';target.searchParams.set('guest',payload.token);
            var value=target.href;
            if(g.navigator.clipboard&&g.navigator.clipboard.writeText){
              return g.navigator.clipboard.writeText(value).then(function(){g.TG.toast('تم إنشاء رابط ضيف المطابقة ونسخه ✓')},function(){fallbackCopy(value);g.TG.toast('تم إنشاء الرابط؛ انسخه من الحافظة إذا لم يظهر تلقائياً.')});
            }
            fallbackCopy(value);g.TG.toast('تم إنشاء رابط ضيف المطابقة.');
          }).catch(function(error){g.TG.toast(error.message||'تعذّر إنشاء رابط الضيف.')}).finally(function(){share.disabled=false});
        },'primary');
        var manage=node('a','btn','إدارة روابط المطابقة');manage.href='guest-links.html';
        actions.appendChild(share);actions.appendChild(manage);shell.insertBefore(actions,panel);
      }).catch(function(){});
    }
    function fallbackCopy(value){
      try{var input=node('textarea','');input.value=value;input.style.cssText='position:fixed;opacity:0';g.document.body.appendChild(input);input.select();g.document.execCommand('copy');input.remove()}catch(_){}
    }
    showGuestShareControls();
    shell.appendChild(panel);
    mountUniversal();
  };
})(window);
