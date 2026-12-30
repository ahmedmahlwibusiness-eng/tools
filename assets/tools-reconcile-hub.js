/* Reconciliation workspace: Universal Reconciler v15.3 is the sole visible model. */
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
    title.appendChild(node('p', '', 'المحرك المعتمد للمطابقة الشاملة للحسابات — Universal Reconciler v15.3.'));
    var mark = node('div', 'rc-hub-mark', '⇄');
    mark.setAttribute('aria-hidden', 'true');
    header.appendChild(title);
    header.appendChild(mark);

    var panel = node('div', 'rc-hub-panel rc-hub-panel-single');
    panel.id = 'reconcile-mode-panel';
    panel.setAttribute('role', 'region');
    panel.setAttribute('aria-label', 'مطابقة الحسابات الشاملة');
    var view = node('div', 'rc-mode-view rc-mode-view-universal');
    panel.appendChild(view);

    var universalFrame = null;
    var universalRouteRestore = null;
    function mountUniversal() {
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
      frame.src = 'assets/reconcile-v15.3/universal-reconciler-v15.3.html?v=4';
      frame.loading = 'eager';
      frame.setAttribute('referrerpolicy', 'same-origin');
      frame.style.cssText = 'display:block;width:100%;height:calc(100vh - 112px);min-height:720px;border:0;border-radius:0;background:var(--card,#fff);';
      // The v15.3 document reports its own content height through postMessage.
      // Do not observe the iframe document with ResizeObserver: changing iframe height
      // changes its viewport and can create an undelivered-notifications loop.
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
        universalFrame.style.height = Math.max(720, Math.min(1250, Math.ceil(height + 16))) + 'px';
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
