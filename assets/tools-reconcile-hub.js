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
      frame.src = 'assets/reconcile-v15.3/universal-reconciler-v15.3.html?v=6';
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
    shell.appendChild(panel);
    root.textContent = '';
    root.appendChild(shell);
    mountUniversal();
  };
})(window);
