(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const BASE = String((window.TGC || {})['رابط خادم الذكاء الاصطناعي'] || '').replace(/\\/+$/, '');
  const API = '/api/platform-core/preview';
  let token = new URLSearchParams(String(location.hash || '').replace(/^#/, '')).get('token') || '';
  let targetPersonName = '';

  function setStatus(message, type) {
    const node = $('account-link-status');
    node.textContent = message;
    node.className = 'pp-link-status' + (type ? ' ' + type : '');
  }

  function show(id, visible) {
    $(id).hidden = !visible;
  }

  async function request(path, body) {
    if (!BASE) throw new Error('رابط خادم مركز الأدوات غير مضبوط.');
    const authToken = await window.TG.getIdToken();
    if (!authToken) throw new Error('انتهت جلسة الدخول. سجّل الدخول مجدداً.');
    const response = await fetch(BASE + API + path, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + authToken,
        'Content-Type': 'application/json'
      },
      cache: 'no-store',
      body: JSON.stringify(body || {})
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(result.error && result.error.message || 'تعذّر إكمال طلب ربط الحساب.');
      error.code = result.error && result.error.code || '';
      error.status = response.status;
      throw error;
    }
    return result;
  }

  function removeTokenFromAddress() {
    try {
      history.replaceState(null, document.title, location.pathname + location.search);
    } catch {}
  }

  async function inspectLink() {
    if (!token) {
      setStatus('رابط الربط غير مكتمل. اطلب رابطاً جديداً من مالك المنصة.', 'error');
      return;
    }
    if (!window.TG || !TG.loggedIn()) {
      show('account-link-login', true);
      setStatus('سجّل الدخول بحساب العضو المطلوب ربطه، ثم ارجع لإكمال التأكيد.');
      return;
    }
    removeTokenFromAddress();
    setStatus('جارٍ التحقق من الرابط وحساب الدخول…');
    try {
      const result = await request('/account-link-claims/inspect', { token });
      targetPersonName = String(result.person && result.person.displayName || '');
      if (!targetPersonName) throw new Error('لم يتم تحديد الشخص المستهدف. اطلب رابطاً جديداً.');
      $('account-link-person-name').textContent = targetPersonName;
      show('account-link-preview', true);
      setStatus('الرابط صالح. راجع اسم الشخص قبل تأكيد الربط.', 'ok');
    } catch (error) {
      setStatus(error.message, 'error');
      show('account-link-preview', false);
    }
  }

  async function completeLink() {
    const button = $('account-link-confirm');
    button.disabled = true;
    setStatus('جارٍ إتمام الربط وحفظه…');
    try {
      const result = await request('/account-link-claims/complete', { token });
      targetPersonName = String(result.person && result.person.displayName || targetPersonName);
      $('account-link-success-name').textContent = targetPersonName;
      show('account-link-preview', false);
      show('account-link-success', true);
      setStatus('اكتمل التحقق وربط حساب الدخول بنجاح.', 'ok');
      token = '';
    } catch (error) {
      setStatus(error.message, 'error');
      button.disabled = false;
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    $('account-link-login-button').addEventListener('click', () => {
      if (window.TG && typeof TG.goLogin === 'function') TG.goLogin();
      else location.href = 'login.html';
    });
    $('account-link-confirm').addEventListener('click', completeLink);
    inspectLink().catch((error) => setStatus(error.message, 'error'));
  });
})();
