(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const config = window.TGC || {};
  const BASE = String(config['رابط خادم الذكاء الاصطناعي'] || '').replace(/\/+$/, '');
  const API = '/api/platform-core/preview';
  let token = '';
  let snapshot = null;
  const inviteCache = new Map();

  function status(message, kind) {
    const node = $('prm-status');
    node.textContent = message;
    node.className = 'prm-status' + (kind ? ' ' + kind : '');
  }
  function show(id, value) { $(id).hidden = !value; }
  function button(label, handler, extraClass) {
    const node = document.createElement('button');
    node.type = 'button'; node.className = 'prm-button' + (extraClass ? ' ' + extraClass : '');
    node.textContent = label; node.addEventListener('click', handler); return node;
  }
  async function api(path, method, body) {
    if (!BASE) throw new Error('إعداد خادم Preview غير موجود.');
    const response = await fetch(BASE + API + path, {
      method: method || 'GET',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: body == null ? undefined : JSON.stringify(body),
      cache: 'no-store'
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(result.error && result.error.message || 'تعذّر إكمال الطلب.');
      error.status = response.status; error.code = result.error && result.error.code || ''; throw error;
    }
    return result;
  }
  async function copy(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
    const input = document.createElement('textarea'); input.value = text; input.style.position = 'fixed'; input.style.opacity = '0';
    document.body.appendChild(input); input.focus(); input.select(); document.execCommand('copy'); input.remove();
  }
  function renderApplication(application) {
    const labels = { pending: 'بانتظار المراجعة', pending_verification: 'بانتظار تأكيد البريد', approved: 'تم الاعتماد', rejected: 'مرفوض' };
    const stateClass = application.status === 'approved' ? 'approved'
      : application.status === 'rejected' ? 'rejected'
      : application.status === 'pending' ? '' : 'waiting';
    const card = document.createElement('article'); card.className = 'prm-app-card';
    const head = document.createElement('div'); head.className = 'prm-app-title';
    const name = document.createElement('strong'); name.textContent = application.displayName || 'متقدم';
    const badge = document.createElement('span'); badge.className = 'prm-app-status ' + stateClass;
    badge.textContent = labels[application.status] || application.status;
    head.append(name, badge);
    const fields = document.createElement('div'); fields.className = 'prm-app-fields';
    const accountRows = application.provider === 'internal'
      ? [['نوع الحساب', 'يوزر محلي'], ['اسم المستخدم', application.providerSubject || 'غير محدد']]
      : [['نوع الحساب', 'بريد إلكتروني'], ['البريد الإلكتروني', application.email || 'غير محدد']];
    accountRows.concat([
      ['المسمى الوظيفي', application.jobTitle],
      ['القسم / الإدارة', application.department || 'غير محدد'],
      ['الرقم الوظيفي', application.employeeNumber || 'غير محدد'],
      ['تاريخ التقديم', new Date(application.createdAt).toLocaleString('ar')]
    ]).forEach(([label, value]) => {
      const span = document.createElement('span'); span.textContent = label + ': ' + value; fields.appendChild(span);
    });
    card.append(head, fields);
    if (application.status === 'pending') {
      const actions = document.createElement('div'); actions.className = 'prm-app-actions';
      actions.append(
        button('اعتماد الحساب', async (event) => {
          if (!window.confirm('هل راجعت بيانات «' + application.displayName + '» وتريد اعتماد الحساب؟')) return;
          try {
            const result = await api('/registration-applications/' + encodeURIComponent(application.applicationId) + '/decision', 'POST', { decision: 'approved' });
            await refresh();
            status('تم اعتماد «' + result.personName + '» وإضافته إلى المجموعة.', 'ok');
          } catch (error) { status(error.message, 'error'); }
        }, 'prm-button-primary'),
        button('رفض الطلب', async () => {
          const reason = window.prompt('اكتب سبب رفض طلب «' + application.displayName + '»:');
          if (!reason || reason.trim().length < 3) return;
          try {
            await api('/registration-applications/' + encodeURIComponent(application.applicationId) + '/decision', 'POST', { decision: 'rejected', rejectionReason: reason.trim() });
            await refresh(); status('تم رفض الطلب وتسجيل السبب.', 'ok');
          } catch (error) { status(error.message, 'error'); }
        }, 'reject')
      );
      card.appendChild(actions);
    } else if (application.status === 'pending_verification') {
      const note = document.createElement('p'); note.className = 'prm-muted';
      note.textContent = 'لن يظهر زر الاعتماد حتى يؤكد المتقدم بريده الإلكتروني.'; card.appendChild(note);
    } else if (application.status === 'rejected' && application.rejectionReason) {
      const note = document.createElement('p'); note.className = 'prm-muted'; note.textContent = 'سبب الرفض: ' + application.rejectionReason; card.appendChild(note);
    }
    return card;
  }
  function render() {
    const root = $('prm-groups'); root.replaceChildren();
    $('prm-manager-name').textContent = 'المسؤول: ' + (snapshot.manager.displayName || 'مدير المجموعة');
    $('prm-group-count').textContent = snapshot.groups.length + ' مجموعة مصرح بها';
    snapshot.groups.forEach((group) => {
      const apps = snapshot.applications.filter((item) => item.groupId === group.groupId);
      const card = document.createElement('section'); card.className = 'prm-group-card';
      const head = document.createElement('div'); head.className = 'prm-group-head';
      const title = document.createElement('h2'); title.textContent = group.name;
      const count = document.createElement('span'); count.className = 'prm-group-count'; count.textContent = apps.filter((item) => item.status === 'pending').length + ' طلب بانتظار المراجعة';
      head.append(title, count);
      const invitePanel = document.createElement('div'); invitePanel.className = 'prm-invite-panel';
      const inviteInfo = document.createElement('div'); inviteInfo.className = 'prm-invite-copy';
      const inviteTitle = document.createElement('strong'); inviteTitle.textContent = 'دعوة موظف جديد للتسجيل';
      const inviteHint = document.createElement('span'); inviteHint.textContent = 'أنشئ رابطاً وأرسله للموظف. سيكتب بياناته بنفسه، ثم يظهر طلبه هنا للمراجعة.';
      inviteInfo.append(inviteTitle, inviteHint);
      const inviteButton = button('إنشاء رابط تسجيل', async () => {
        inviteButton.disabled = true;
        try {
          const result = await api('/registration-invitations', 'POST', { groupId: group.groupId });
          inviteCache.set(group.groupId, { url: result.claimUrl, expiresAt: result.expiresAt });
          render();
          status('تم إنشاء رابط تسجيل جديد لمجموعة «' + group.name + '».', 'ok');
        } catch (error) { status(error.message, 'error'); inviteButton.disabled = false; }
      }, 'prm-button-primary');
      invitePanel.append(inviteInfo, inviteButton);
      const invite = inviteCache.get(group.groupId);
      const inviteResult = document.createElement('div'); inviteResult.className = 'prm-invite-result';
      inviteResult.hidden = !invite;
      if (invite) {
        const url = document.createElement('input'); url.readOnly = true; url.value = invite.url;
        const copyButton = button('نسخ الرابط', async () => {
          try { await copy(invite.url); status('تم نسخ الرابط. أرسله للمتقدم؛ صالح حتى ' + new Date(invite.expiresAt).toLocaleString('ar') + '.', 'ok'); }
          catch { status('تعذر النسخ التلقائي. حدد الرابط وانسخه يدوياً.', 'error'); }
        }, 'prm-button-primary');
        inviteResult.append(url, copyButton);
      }
      const list = document.createElement('div'); list.className = 'prm-applications';
      const listHead = document.createElement('div'); listHead.className = 'prm-applications-head';
      const listTitle = document.createElement('strong'); listTitle.textContent = 'طلبات التسجيل';
      const listCount = document.createElement('span'); listCount.className = 'prm-muted'; listCount.textContent = apps.length + ' طلب';
      listHead.append(listTitle, listCount); list.appendChild(listHead);
      if (!apps.length) {
        const empty = document.createElement('div'); empty.className = 'prm-empty'; empty.textContent = 'لم تصل طلبات تسجيل لهذه المجموعة بعد.'; list.appendChild(empty);
      } else apps.forEach((application) => list.appendChild(renderApplication(application)));
      card.append(head, invitePanel, inviteResult, list); root.appendChild(card);
    });
    show('prm-groups', snapshot.groups.length > 0);
    show('prm-no-access', snapshot.groups.length === 0);
  }
  async function refresh() {
    status('جارٍ تحديث المجموعات والطلبات…');
    try {
      snapshot = await api('/registration-manager/snapshot', 'GET');
      render(); status('تم تحديث البيانات.', 'ok');
    } catch (error) {
      if (error.status === 403) show('prm-no-access', true);
      status(error.message, 'error'); throw error;
    }
  }
  async function start() {
    if (!window.TG || !TG.loggedIn()) {
      show('prm-login-card', true); show('prm-groups', false);
      status('سجّل الدخول بحسابك المعتمد في مركز الأدوات.'); return;
    }
    token = await TG.getIdToken();
    if (!token) { show('prm-login-card', true); status('انتهت جلسة الدخول. سجّل الدخول مجدداً.', 'error'); return; }
    await refresh();
  }
  document.addEventListener('DOMContentLoaded', () => {
    $('prm-login').addEventListener('click', () => {
      if (window.TG && typeof TG.goLogin === 'function') TG.goLogin();
      else location.href = 'login.html';
    });
    $('prm-refresh').addEventListener('click', () => refresh().catch(() => {}));
    start().catch((error) => status(error.message, 'error'));
  });
})();
