(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const config = window.TGC || {};
  const base = String(config['رابط خادم الذكاء الاصطناعي'] || '').replace(/\/+$/, '');
  const apiBase = '/api/platform-core/preview';
  const hash = new URLSearchParams(String(location.hash || '').replace(/^#/, ''));
  let inviteToken = hash.get('invite') || '';
  let invitation = null;
  let auth = null;
  let currentUser = null;
  let authMode = 'create';
  let registrationMethod = 'email';
  let submissionDone = false;

  function status(message, kind) {
    const node = $('register-status');
    node.textContent = message;
    node.className = 'pp-register-status' + (kind ? ' ' + kind : '');
  }
  function show(id, on) { $(id).hidden = !on; }
  function cleanTokenFromUrl() {
    try { history.replaceState(null, document.title, location.pathname + location.search); } catch {}
  }
  async function api(path, body, token) {
    if (!base) throw new Error('إعداد رابط خادم Preview غير موجود.');
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    const response = await fetch(base + apiBase + path, {
      method: 'POST', headers, cache: 'no-store', body: JSON.stringify(body || {})
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(result.error && result.error.message || 'تعذّر إكمال العملية.');
      error.status = response.status; error.code = result.error && result.error.code || '';
      throw error;
    }
    return result;
  }
  function firebaseReady() {
    if (!window.firebase || !firebase.auth) throw new Error('خدمة تسجيل الدخول غير متاحة.');
    if (!firebase.apps.length) {
      firebase.initializeApp({
        apiKey: config['مفتاح Firebase'],
        authDomain: config['نطاق Firebase'],
        projectId: config['معرف مشروع Firebase']
      });
    }
    auth = firebase.auth();
    return auth;
  }
  function profileData() {
    const displayName = $('register-name').value.trim();
    const jobTitle = $('register-job-title').value.trim();
    if (displayName.length < 2) throw new Error('اكتب اسمك الكامل بشكل صحيح.');
    if (jobTitle.length < 2) throw new Error('المسمى الوظيفي مطلوب.');
    return {
      displayName, jobTitle,
      department: $('register-department').value.trim(),
      employeeNumber: $('register-employee-number').value.trim()
    };
  }
  function setAuthUser(user) {
    currentUser = user || null;
    show('register-account-choice', !user);
    show('register-signed-in', !!user);
    if (!user) return;
    $('register-account-name').textContent = user.displayName || user.email || 'حساب مسجل';
    $('register-account-email').textContent = user.email || '';
    refreshVerificationState().catch((error) => status(error.message, 'error'));
  }
  async function refreshVerificationState() {
    if (!currentUser) return false;
    await currentUser.reload();
    currentUser = auth.currentUser;
    const verified = currentUser && currentUser.emailVerified === true;
    $('register-verification-note').textContent = verified
      ? 'تم تأكيد البريد الإلكتروني. يمكنك الآن إرسال بيانات التسجيل إلى المدير.'
      : 'البريد غير مؤكد بعد. افتح رسالة Firebase واضغط رابط التأكيد، ثم اضغط «تحديث حالة تأكيد البريد».';
    $('register-verification-note').classList.toggle('verified', verified);
    $('register-submit').disabled = !verified || submissionDone;
    return !!verified;
  }
  async function createAccount() {
    const email = $('register-email').value.trim().toLowerCase();
    const password = $('register-password').value;
    const confirm = $('register-password-confirm').value;
    const info = profileData();
    if (!email || password.length < 6) throw new Error('أدخل بريداً صحيحاً وكلمة مرور من 6 أحرف على الأقل.');
    if (password !== confirm) throw new Error('كلمتا المرور غير متطابقتين.');
    const button = $('register-create-account');
    button.disabled = true;
    try {
      const result = await auth.createUserWithEmailAndPassword(email, password);
      currentUser = result.user;
      await currentUser.updateProfile({ displayName: info.displayName });
      await currentUser.sendEmailVerification();
      setAuthUser(currentUser);
      status('تم إنشاء حساب الدخول وإرسال رسالة تأكيد إلى بريدك. أكد البريد ثم اضغط تحديث حالة التأكيد.', 'ok');
    } finally { button.disabled = false; }
  }
  async function signIn() {
    const email = $('register-login-email').value.trim().toLowerCase();
    const password = $('register-login-password').value;
    if (!email || !password) throw new Error('أدخل البريد الإلكتروني وكلمة المرور.');
    const button = $('register-sign-in');
    button.disabled = true;
    try {
      const result = await auth.signInWithEmailAndPassword(email, password);
      setAuthUser(result.user);
      status('تم تسجيل الدخول. أكمل بياناتك وتأكد من البريد قبل الإرسال.', 'ok');
    } finally { button.disabled = false; }
  }
  async function googleSignIn() {
    const button = $('register-google');
    button.disabled = true;
    try {
      const provider = new firebase.auth.GoogleAuthProvider();
      const result = await auth.signInWithPopup(provider);
      setAuthUser(result.user);
      if (result.user.displayName && !$('register-name').value.trim()) {
        $('register-name').value = result.user.displayName;
      }
      status('تم التحقق من حساب Google. أكمل بقية بياناتك ثم أرسل الطلب.', 'ok');
    } finally { button.disabled = false; }
  }
  function completeSubmission(result, accountLabel) {
    submissionDone = true;
    cleanTokenFromUrl();
    show('register-form-card', false);
    show('register-pending-card', true);
    $('register-pending-message').textContent =
      'تم استلام طلبك للانضمام إلى «' + (result.groupName || invitation.group.name) +
      '» باستخدام ' + accountLabel + '. سيراجع المدير بياناتك. لن تتمكن من استخدام أدوات المركز قبل اعتماد الحساب.';
    status('تم إرسال طلب التسجيل بنجاح. انتظر مراجعة مدير المجموعة.', 'ok');
  }
  async function submitApplication() {
    if (!currentUser) throw new Error('سجّل الدخول أولاً.');
    const verified = await refreshVerificationState();
    if (!verified) throw new Error('أكد بريدك الإلكتروني قبل إرسال الطلب.');
    const profile = profileData();
    const token = await currentUser.getIdToken(true);
    const button = $('register-submit');
    button.disabled = true;
    try {
      const result = await api('/registration-applications', {
        token: inviteToken,
        ...profile
      }, token);
      completeSubmission(result, 'حساب البريد الإلكتروني أو Google');
      try { await auth.signOut(); } catch {}
    } catch (error) {
      button.disabled = false;
      throw error;
    }
  }
  async function submitLocalApplication() {
    const username = $('register-local-username').value.normalize('NFKC').trim().toLowerCase();
    const password = $('register-local-password').value;
    const confirm = $('register-local-password-confirm').value;
    const profile = profileData();
    if (!/^[\\p{L}\\p{N}][\\p{L}\\p{N}._-]{2,31}$/u.test(username)) {
      throw new Error('اسم المستخدم يجب أن يكون من 3 إلى 32 حرفاً أو رقماً، ويمكن استخدام النقطة والشرطة.');
    }
    if (password.length < 10 || password.length > 128) throw new Error('كلمة المرور يجب أن تكون من 10 إلى 128 حرفاً.');
    if (password !== confirm) throw new Error('كلمتا المرور غير متطابقتين.');
    const button = $('register-local-submit');
    button.disabled = true;
    try {
      const result = await api('/registration-applications/local', {
        token: inviteToken,
        username,
        password,
        ...profile
      });
      $('register-local-password').value = '';
      $('register-local-password-confirm').value = '';
      completeSubmission(result, 'اليوزر المحلي «' + username + '»');
    } catch (error) {
      button.disabled = false;
      throw error;
    }
  }
  function chooseMode(mode) {
    authMode = mode;
    $('register-create-mode').classList.toggle('active', mode === 'create');
    $('register-login-mode').classList.toggle('active', mode === 'login');
    show('register-create-fields', mode === 'create');
    show('register-login-fields', mode === 'login');
  }
  function chooseRegistrationMethod(method) {
    registrationMethod = method === 'local' ? 'local' : 'email';
    $('register-email-method').classList.toggle('active', registrationMethod === 'email');
    $('register-local-method').classList.toggle('active', registrationMethod === 'local');
    $('register-email-method').setAttribute('aria-selected', String(registrationMethod === 'email'));
    $('register-local-method').setAttribute('aria-selected', String(registrationMethod === 'local'));
    show('register-email-auth', registrationMethod === 'email');
    show('register-local-auth', registrationMethod === 'local');
    status(registrationMethod === 'local'
      ? 'أدخل اسم المستخدم وكلمة المرور، ثم أرسل الطلب لمراجعته.'
      : 'اختر إنشاء حساب بالبريد أو الدخول بحسابك الحالي أو المتابعة باستخدام Google.');
  }
  async function init() {
    if (!inviteToken) {
      status('رابط الدعوة غير مكتمل. اطلب رابط تسجيل جديداً من المدير.', 'error');
      show('register-invalid-card', true);
      return;
    }
    if (!base) throw new Error('إعداد رابط خادم Preview غير موجود.');
    const inspected = await api('/registration-invitations/inspect', { token: inviteToken });
    invitation = inspected;
    $('register-group-name').textContent = inspected.group.name;
    show('register-group', true);
    show('register-form-card', true);
    $('register-email-method').addEventListener('click', () => chooseRegistrationMethod('email'));
    $('register-local-method').addEventListener('click', () => chooseRegistrationMethod('local'));
    $('register-local-submit').addEventListener('click', () => submitLocalApplication().catch((error) => status(error.message, 'error')));
    try {
      firebaseReady();
      auth.onAuthStateChanged((user) => {
        setAuthUser(user);
        if (user && registrationMethod === 'email') status('أكمل بياناتك وتأكد من بريدك الإلكتروني لإرسال الطلب.');
      });
    } catch (error) {
      chooseRegistrationMethod('local');
      status('يمكنك التسجيل باليوزر المحلي الآن. طريقة البريد الإلكتروني غير متاحة في هذه الجلسة: ' + error.message, 'error');
    }
    $('register-create-mode').addEventListener('click', () => chooseMode('create'));
    $('register-login-mode').addEventListener('click', () => chooseMode('login'));
    $('register-create-account').addEventListener('click', () => createAccount().catch((error) => status(error.message, 'error')));
    $('register-sign-in').addEventListener('click', () => signIn().catch((error) => status(error.message, 'error')));
    $('register-google').addEventListener('click', () => googleSignIn().catch((error) => status(error.message, 'error')));
    $('register-refresh-verification').addEventListener('click', () => refreshVerificationState()
      .then((verified) => status(verified ? 'تم تأكيد بريدك. يمكنك إرسال طلب التسجيل.' : 'لم يتم تأكيد البريد بعد.', verified ? 'ok' : 'error'))
      .catch((error) => status(error.message, 'error')));
    $('register-submit').addEventListener('click', () => submitApplication().catch((error) => status(error.message, 'error')));
    $('register-sign-out').addEventListener('click', () => auth.signOut().then(() => {
      currentUser = null; setAuthUser(null); chooseMode('create'); status('اختر طريقة الدخول أو إنشاء الحساب.');
    }));
    if (auth) {
      auth.getRedirectResult().catch(() => {});
      const existing = auth.currentUser;
      if (existing) setAuthUser(existing);
      else chooseMode('create');
    }
    if (registrationMethod === 'email') {
      status('الدعوة صالحة للتسجيل في مجموعة «' + inspected.group.name + '». أكمل البيانات ثم تحقق من بريدك.', 'ok');
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    init().catch((error) => {
      status(error.message, 'error');
      show('register-invalid-card', true);
      show('register-form-card', false);
    });
  });
})();
