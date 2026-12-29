/* Reconciliation workspace tabs: keep the existing opening-balance engine intact. */
(function (g) {
  'use strict';
  var openingRenderer = g.TG_RECON;
  var pythonRenderer = g.TG_RECON_PYTHON;

  function node(tag, className, text) {
    var item = document.createElement(tag);
    if (className) item.className = className;
    if (text != null) item.textContent = text;
    return item;
  }
  function tabButton(label, version, mode, isNew) {
    var button = node('button', 'rc-mode-tab', '');
    button.type = 'button';
    button.setAttribute('role', 'tab');
    button.id = 'reconcile-tab-' + mode;
    button.setAttribute('aria-controls', 'reconcile-mode-panel');
    button.dataset.mode = mode;
    button.appendChild(node('span', 'rc-mode-tab-label', label));
    var meta = node('span', 'rc-mode-tab-meta' + (isNew ? ' is-new' : ''), version);
    button.appendChild(meta);
    return button;
  }

  g.TG_RECON = function (root) {
    var shell = node('section', 'rc-hub');
    var header = node('div', 'rc-hub-header');
    var title = node('div', 'rc-hub-title');
    title.appendChild(node('span', 'rc-hub-kicker', 'RECONCILIATION WORKSPACE'));
    title.appendChild(node('h2', '', 'مركز مطابقة الملفات'));
    title.appendChild(node('p', '', 'اختر محرك المطابقة بحسب طبيعة الملفات، مع بقاء كل محرك مستقلاً وسياساته وتقاريره منفصلة.'));
    var mark = node('div', 'rc-hub-mark', '⇄');
    mark.setAttribute('aria-hidden', 'true');
    header.appendChild(title); header.appendChild(mark);

    var tabBar = node('div', 'rc-mode-switch');
    tabBar.setAttribute('role', 'tablist');
    tabBar.setAttribute('aria-label', 'نوع المطابقة');
    var openingTab = tabButton('مطابقة الأرصدة الافتتاحية', 'v9.4', 'opening', false);
    var generalTab = tabButton('المطابقة العامة للحسابات', 'v2.3.7', 'general', true);
    var pythonTab = tabButton('محرك Python التجريبي', 'v0.6.1 · Beta', 'python', true);
    var tabs = [openingTab, generalTab, pythonTab];
    tabs.forEach(function (tab) { tabBar.appendChild(tab); });

    var panel = node('div', 'rc-hub-panel');
    panel.id = 'reconcile-mode-panel';
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', 'reconcile-tab-opening');
    panel.tabIndex = 0;

    var activeMode = '';
    function activate(mode, focus) {
      if (mode === activeMode) return;
      if (mode === 'opening' && typeof openingRenderer !== 'function') {
        panel.textContent = 'واجهة مطابقة الأرصدة الافتتاحية غير متاحة حالياً.';
        return;
      }
      if (mode === 'general' && (!g.TG_RECON_V237 || typeof g.TG_RECON_V237.mount !== 'function')) {
        panel.textContent = 'واجهة المطابقة العامة غير محمّلة. أعد تحديث الصفحة.';
        return;
      }
      if (mode === 'python' && (!pythonRenderer || typeof pythonRenderer.mount !== 'function')) {
        panel.textContent = 'محرك Python غير محمّل. أعد تحديث الصفحة.';
        return;
      }
      activeMode = mode;
      tabs.forEach(function (tab) {
        var selected = tab.dataset.mode === mode;
        tab.setAttribute('aria-selected', selected ? 'true' : 'false');
        tab.tabIndex = selected ? 0 : -1;
        tab.classList.toggle('is-active', selected);
      });
      panel.dataset.mode = mode;
      panel.setAttribute('aria-labelledby', 'reconcile-tab-' + mode);
      panel.textContent = '';
      if (mode === 'opening') openingRenderer(panel);
      else if (mode === 'general') g.TG_RECON_V237.mount(panel, {
        onBusyChange: function (busy) { tabs.forEach(function (tab) { tab.disabled = !!busy; }); }
      });
      else pythonRenderer.mount(panel, {
        onBusyChange: function (busy) { tabs.forEach(function (tab) { tab.disabled = !!busy; }); }
      });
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
    activate('opening', false);
  };
})(window);

