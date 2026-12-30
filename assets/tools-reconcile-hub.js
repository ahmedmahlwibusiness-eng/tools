/* Reconciliation workspace: opening balances, Python matching, and Universal Reconciler v15.3. */
(function (g) {
  'use strict';
  var openingRenderer = g.TG_RECON;
  var pythonRenderer = g.TG_RECON_PYTHON;
  var modes = ['opening', 'general', 'universal'];
  function node(tag, className, text) {
    var item = document.createElement(tag);
    if (className) item.className = className;
    if (text != null) item.textContent = text;
    return item;
  }
  function tabButton(label, version, mode) {
    var button = node('button', 'rc-mode-tab', '');
    button.type = 'button';
    button.setAttribute('role', 'tab');
    button.id = 'reconcile-tab-' + mode;
    button.setAttribute('aria-controls', 'reconcile-mode-panel');
    button.dataset.mode = mode;
    button.appendChild(node('span', 'rc-mode-tab-label', label));
    button.appendChild(node('span', 'rc-mode-tab-meta', version));
    return button;
  }
  g.TG_RECON = function (root) {
    var shell = node('section', 'rc-hub');
    var header = node('div', 'rc-hub-header');
    var title = node('div', 'rc-hub-title');
    title.appendChild(node('span', 'rc-hub-kicker', 'ACCOUNT RECONCILIATION WORKSPACE'));
    title.appendChild(node('h2', '', 'مركز مطابقة الحسابات'));
    title.appendChild(node('p', '', 'اختر مسار العمل المناسب: المطابقة الشاملة، المطابقة العامة، أو مطابقة الأرصدة الافتتاحية.'));
    var mark = node('div', 'rc-hub-mark', '⇄');
    mark.setAttribute('aria-hidden', 'true');
    header.appendChild(title);
    header.appendChild(mark);
    var tabBar = node('div', 'rc-mode-switch');
    tabBar.setAttribute('role', 'tablist');
    tabBar.setAttribute('aria-label', 'نوع المطابقة');
    var tabs = [
      tabButton('مطابقة الحسابات الشاملة', 'Universal · v15.3', 'universal'),
      tabButton('المطابقة العامة للحسابات', 'Python · v0.6.7', 'general'),
      tabButton('مطابقة الأرصدة الافتتاحية', 'v9.4', 'opening')
    ];
    tabs.forEach(function (tab) { tabBar.appendChild(tab); });
    var panel = node('div', 'rc-hub-panel');
    panel.id = 'reconcile-mode-panel';
    panel.setAttribute('role', 'tabpanel');
    panel.tabIndex = 0;
    var views = Object.create(null);
    var mounted = Object.create(null);
    modes.forEach(function (mode) {
      var view = node('div', 'rc-mode-view rc-mode-view-' + mode);
      view.dataset.mode = mode;
      view.hidden = true;
      views[mode] = view;
      panel.appendChild(view);
    });
    var activeMode = '';
    var universalFrame = null;
    var universalRouteRestore = null;
    function mountUniversal(view) {
      if (universalFrame) return;
      // The Worker serves reconcile.html through the shorter /tools/reconcile route.
      // v15.3 validates its embedding page by filename, so temporarily expose the
      // canonical filename while the iframe initializes, then restore the visible URL.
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
      frame.title = 'مطابقة الحسابات الشاملة — الإصدار 15.3';
      frame.src = 'assets/reconcile-v15.3/universal-reconciler-v15.3.html?v=1';
      frame.loading = 'eager';
      frame.setAttribute('referrerpolicy', 'same-origin');
      frame.style.cssText = 'display:block;width:100%;height:1040px;min-height:900px;border:0;border-radius:14px;background:var(--card,#fff);';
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
        universalFrame.style.height = Math.max(900, Math.min(14000, Math.ceil(height + 16))) + 'px';
        if (universalRouteRestore && g.location.pathname === universalRouteRestore.canonicalPath) {
          g.history.replaceState(g.history.state, '', universalRouteRestore.originalUrl);
          universalRouteRestore = null;
        }
      });
    }
    function mountMode(mode) {
      var view = views[mode];
      if (mounted[mode]) return;
      mounted[mode] = true;
      if (mode === 'opening') {
        if (typeof openingRenderer !== 'function') {
          view.appendChild(node('div', 'auth-card', 'واجهة مطابقة الأرصدة الافتتاحية غير متاحة حالياً.'));
          return;
        }
        openingRenderer(view);
        return;
      }
      if (mode === 'general') {
        if (!pythonRenderer || typeof pythonRenderer.mount !== 'function') {
          view.appendChild(node('div', 'auth-card', 'محرك المطابقة العام غير محمّل. أعد تحديث الصفحة.'));
          return;
        }
        pythonRenderer.mount(view, {
          onBusyChange: function (busy) {
            tabs.forEach(function (tab) { tab.disabled = !!busy; });
          }
        });
        return;
      }
      mountUniversal(view);
    }
    function activate(mode, focus) {
      if (modes.indexOf(mode) < 0 || mode === activeMode) return;
      activeMode = mode;
      tabs.forEach(function (tab) {
        var selected = tab.dataset.mode === mode;
        tab.setAttribute('aria-selected', selected ? 'true' : 'false');
        tab.tabIndex = selected ? 0 : -1;
        tab.classList.toggle('is-active', selected);
      });
      modes.forEach(function (key) { views[key].hidden = key !== mode; });
      panel.dataset.mode = mode;
      panel.setAttribute('aria-labelledby', 'reconcile-tab-' + mode);
      mountMode(mode);
      if (focus) panel.focus();
    }
    tabs.forEach(function (tab) {
      tab.addEventListener('click', function () { activate(tab.dataset.mode, false); });
      tab.addEventListener('keydown', function (event) {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight' && event.key !== 'Home' && event.key !== 'End') return;
        event.preventDefault();
        var index = tabs.indexOf(tab);
        var nextIndex = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 :
          (index + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length;
        var target = tabs[nextIndex];
        activate(target.dataset.mode, false);
        target.focus();
      });
    });
    shell.appendChild(header);
    shell.appendChild(tabBar);
    shell.appendChild(panel);
    root.textContent = '';
    root.appendChild(shell);
    activate('universal', false);
  };
})(window);
