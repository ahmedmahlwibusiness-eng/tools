import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.js';

const textEncoder = new TextEncoder();
const base64url = bytes => Buffer.from(bytes).toString('base64url');
const encodeJson = value => base64url(textEncoder.encode(JSON.stringify(value)));
const nowSeconds = Math.floor(Date.now() / 1000);
const projectId = 'enterprise-api-security-test';

const signingKeys = await crypto.subtle.generateKey({
  name: 'RSASSA-PKCS1-v1_5',
  modulusLength: 2048,
  publicExponent: new Uint8Array([1, 0, 1]),
  hash: 'SHA-256'
}, true, ['sign', 'verify']);
const jwk = await crypto.subtle.exportKey('jwk', signingKeys.publicKey);
jwk.kid = 'enterprise-api-test-key';
jwk.alg = 'RS256';
jwk.use = 'sig';

const originalFetch = globalThis.fetch;
globalThis.fetch = async input => {
  if (String(input).includes('securetoken@system.gserviceaccount.com')) {
    return new Response(JSON.stringify({ keys: [jwk] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'max-age=300' }
    });
  }
  return originalFetch(input);
};

async function firebaseToken(uid, email) {
  const header = encodeJson({ alg: 'RS256', typ: 'JWT', kid: jwk.kid });
  const payload = encodeJson({
    aud: projectId,
    iss: 'https://securetoken.google.com/' + projectId,
    sub: uid,
    email,
    email_verified: true,
    firebase: { sign_in_provider: 'password', identities: { email: [email] } },
    iat: nowSeconds,
    auth_time: nowSeconds,
    exp: nowSeconds + 3600
  });
  const unsigned = header + '.' + payload;
  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5', signingKeys.privateKey, textEncoder.encode(unsigned)
  );
  return unsigned + '.' + base64url(new Uint8Array(signature));
}

class TestKv {
  constructor() { this.values = new Map(); }
  async get(key, type) {
    const value = this.values.get(key);
    if (value === undefined) return null;
    return type === 'json' && typeof value === 'string' ? JSON.parse(value) : value;
  }
  async put(key, value) { this.values.set(key, value); }
  async delete(key) { return this.values.delete(key); }
}

class EnterpriseD1Mock {
  constructor({ companies, units, employments, grants, history, people = [], accountLinkRequests = [], jobTitles = [] }) {
    Object.assign(this, { companies, units, employments, grants, history, people, accountLinkRequests, jobTitles });
  }
  prepare(sql) {
    const db = this;
    let bindings = [];
    return {
      bind(...values) { bindings = values; return this; },
      async first() {
        if (sql.includes('SELECT * FROM account_link_requests WHERE request_id=?')) {
          return db.accountLinkRequests.find(row => row.request_id === bindings[0]) || null;
        }
        if (sql.includes("FROM people WHERE person_id=? AND status='active'")) {
          return db.people.find(row => row.person_id === bindings[0] && row.status === 'active') || null;
        }
        if (sql.includes("FROM employments WHERE company_id=? AND person_id=? AND employment_status IN")) {
          return db.employments.find(row =>
            row.company_id === bindings[0] && row.person_id === bindings[1] &&
            ['active', 'on_leave'].includes(row.employment_status || 'active') &&
            (!row.valid_from || row.valid_from <= bindings[2]) &&
            (!row.valid_to || row.valid_to >= bindings[3])
          ) || null;
        }
        if (sql.includes('FROM account_links')) return null;
        if (sql.includes('FROM account_link_requests WHERE provider=? AND provider_subject_hash=?')) return null;
        if (sql.includes('FROM companies WHERE code=? AND status=\'active\'')) {
          return db.companies.find(row => row.code === bindings[0] && row.status === 'active') || null;
        }
        if (sql.includes('SELECT e.person_id,p.status AS person_status,e.employment_status FROM employments')) {
          const row=db.employments.find(item=>item.company_id===bindings[0]&&item.employee_number===bindings[1]);
          return row?{person_id:row.person_id,person_status:row.person_status||'active',employment_status:row.employment_status||'active'}:null;
        }
        if (sql.includes('FROM companies WHERE company_id=?')) {
          return db.companies.find(row => row.company_id === bindings[0]) || null;
        }
        if (sql.includes('FROM employments e JOIN people p') && sql.includes('WHERE e.employment_id=?')) {
          return db.employments.find(row =>
            row.employment_id === bindings[0] && row.company_id === bindings[1]
          ) || null;
        }
        if (sql.includes('SELECT * FROM employments WHERE employment_id=? AND company_id=?')) {
          return db.employments.find(row =>
            row.employment_id === bindings[0] && row.company_id === bindings[1]
          ) || null;
        }
        if (sql.includes('SELECT employment_id,org_unit_id FROM employments')) {
          return db.employments.find(row =>
            row.employment_id === bindings[0] && row.company_id === bindings[1]
          ) || null;
        }
        if (sql.includes('FROM org_units WHERE org_unit_id=? AND company_id=?')) {
          return db.units.find(row =>
            row.org_unit_id === bindings[0] && row.company_id === bindings[1]
          ) || null;
        }
        return null;
      },
      async all() {
        if (sql.includes("FROM job_titles WHERE company_id=? AND status='active'")) {
          return { results: db.jobTitles.filter(row => row.company_id === bindings[0] && row.status === 'active') };
        }
        if (sql.includes('SELECT company_id,subject_type,subject_id,actions_json FROM access_grants')) {
          return { results: db.grants };
        }
        if (sql.includes('FROM account_link_requests r JOIN companies')) {
          return { results: [] };
        }
        if (sql.includes('FROM access_grants')) {
          return { results: db.grants.filter(row => row.company_id === bindings[0]) };
        }
        if (sql.includes('SELECT org_unit_id,parent_org_unit_id FROM org_units')) {
          return { results: db.units.filter(row => row.company_id === bindings[0]) };
        }
        if (sql.includes('FROM org_units WHERE company_id=?')) {
          return { results: db.units.filter(row => row.company_id === bindings[0] && row.status !== 'inactive') };
        }
        if (sql.includes('FROM employment_history')) {
          return { results: db.history.filter(row =>
            row.employment_id === bindings[0] && row.company_id === bindings[1]
          ) };
        }
        if (sql.includes('FROM employments e JOIN people p')) {
          const companyId = bindings[0];
          let rows = db.employments.filter(row => row.company_id === companyId);
          if (sql.includes('e.org_unit_id NOT IN (SELECT value FROM json_each(?))')) {
            const ids = new Set(JSON.parse(bindings[1]));
            rows = rows.filter(row => row.org_unit_id === null || !ids.has(row.org_unit_id));
          } else if (sql.includes('e.org_unit_id IN (SELECT value FROM json_each(?))')) {
            const ids = new Set(JSON.parse(bindings[1]));
            rows = rows.filter(row => ids.has(row.org_unit_id));
          }
          return { results: rows };
        }
        return { results: [] };
      },
      async run() { return { meta: { changes: 1 } }; }
    };
  }
}

const companyA = 'company-A-0001';
const companyB = 'company-B-0001';
const today = new Date().toISOString().slice(0, 10);
const units = [
  { org_unit_id: 'dept-a-0001', company_id: companyA, parent_org_unit_id: null, unit_type:'department', code:'A', status:'active', name: 'A' },
  { org_unit_id: 'section-a1-001', company_id: companyA, parent_org_unit_id: 'dept-a-0001', unit_type:'section', code:'A1', status:'active', name: 'A1' },
  { org_unit_id: 'section-a2-001', company_id: companyA, parent_org_unit_id: 'dept-a-0001', unit_type:'section', code:'A2', status:'active', name: 'A2 denied' },
  { org_unit_id: 'dept-b-0001', company_id: companyA, parent_org_unit_id: null, unit_type:'department', code:'B', status:'active', name: 'B' },
  { org_unit_id: 'section-b1-001', company_id: companyA, parent_org_unit_id: 'dept-b-0001', unit_type:'section', code:'B1', status:'active', name: 'B1' },
  { org_unit_id: 'dept-other-01', company_id: companyB, parent_org_unit_id: null, unit_type:'department', code:'OTHER', status:'active', name: 'Other company' }
];
const employments = [
  { employment_id: 'employee-a-001', company_id: companyA, org_unit_id: 'dept-a-0001', employee_number: '001', display_name: 'Allowed root', job_title: 'Test role', job_title_id: null, employment_status: 'active', valid_from: '2020-01-01', valid_to: null, manager_employment_id: null, cost_center_id: null, updated_at: '2026-12-19T00:00:00.000Z' },
  { employment_id: 'employee-a1-01', company_id: companyA, person_id:'person-a1-001', person_status:'active', org_unit_id: 'section-a1-001', employee_number: '002', employment_status:'active', display_name: 'Allowed child' },
  { employment_id: 'employee-a2-01', company_id: companyA, org_unit_id: 'section-a2-001', employee_number: '003', display_name: 'Denied child' },
  { employment_id: 'employee-b-001', company_id: companyA, org_unit_id: 'dept-b-0001', employee_number: '004', display_name: 'Sibling' },
  { employment_id: 'employee-b1-001', company_id: companyA, org_unit_id: 'section-b1-001', employee_number: '004A', display_name: 'Sibling child' },
  { employment_id: 'employee-null1', company_id: companyA, org_unit_id: null, employee_number: '005', display_name: 'Unassigned' },
  { employment_id: 'employee-other', company_id: companyB, org_unit_id: 'dept-other-01', employee_number: '006', display_name: 'Other company' }
];
const scopeGrant = {
  grant_id: 'grant-scope-001',
  company_id: companyA,
  subject_type: 'account',
  subject_id: 'scoped-user-001',
  resource_type: 'tool',
  resource_id: 'enterprise_directory',
  actions_json: JSON.stringify(['view', 'edit']),
  org_unit_id: 'dept-a-0001',
  effect: 'allow',
  status: 'active',
  valid_from: '2020-01-01',
  valid_to: null
};
const denyGrant = {
  ...scopeGrant,
  grant_id: 'grant-deny-001',
  org_unit_id: 'section-a2-001',
  effect: 'deny'
};
const globalViewGrant = {
  ...scopeGrant,
  grant_id: 'grant-global-001',
  subject_id: 'global-viewer-001',
  actions_json: JSON.stringify(['view']),
  org_unit_id: null,
  effect: 'allow'
};
const globalDenyGrant = {
  ...globalViewGrant,
  grant_id: 'grant-global-deny-001',
  org_unit_id: 'dept-b-0001',
  effect: 'deny'
};

const kv = new TestKv();
kv.values.set('member-directory:scoped-user-001', JSON.stringify({
  uid: 'scoped-user-001',
  email: 'scoped@example.test',
  emailVerified: true,
  accountStatus: 'active',
  approvalStatus: 'approved'
}));
kv.values.set('member-directory:global-viewer-001', JSON.stringify({
  uid: 'global-viewer-001',
  email: 'global@example.test',
  emailVerified: true,
  accountStatus: 'active',
  approvalStatus: 'approved'
}));

const db = new EnterpriseD1Mock({
  companies: [
    { company_id: companyA, code:'ACMEA', name:'شركة الاختبار أ', default_currency:'YER', status: 'active' },
    { company_id: companyB, code:'ACMEB', name:'شركة الاختبار ب', default_currency:'USD', status: 'active' }
  ],
  units,
  employments,
  grants: [scopeGrant, denyGrant, globalViewGrant, globalDenyGrant],
  jobTitles: [
    { job_title_id: 'job-accountant-001', company_id: companyA, code: 'ACCOUNTANT', name: 'محاسب', status: 'active' },
    { job_title_id: 'job-other-001', company_id: companyB, code: 'OTHER', name: 'وظيفة شركة أخرى', status: 'active' }
  ],
  history: [
    { history_id: 'history-allowed', employment_id: 'employee-a1-01', company_id: companyA, change_type: 'created' },
    { history_id: 'history-denied', employment_id: 'employee-a2-01', company_id: companyA, change_type: 'created' }
  ]
});
const env = {
  ALLOWED_ORIGINS: 'https://enterprise-test.example',
  TOOLS_ORIGIN: 'https://enterprise-test.example',
  FIREBASE_PROJECT_ID: projectId,
  ADMIN_EMAILS: 'system-admin@example.test',
  ACCESS_KV: kv,
  CORE_DIRECTORY_ENABLED: 'true',
  CORE_DB: db
};

const scopedToken = await firebaseToken('scoped-user-001', 'scoped@example.test');
const systemAdminToken = await firebaseToken('system-admin-001', 'system-admin@example.test');
const globalToken = await firebaseToken('global-viewer-001', 'global@example.test');
const headersFor = token => ({
  Origin: env.TOOLS_ORIGIN,
  Authorization: 'Bearer ' + token
});
async function request(path, token, init = {}) {
  const headers = new Headers({ ...headersFor(token), ...(init.headers || {}) });
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  return worker.fetch(new Request('https://enterprise-test.example' + path, { ...init, headers }), env);
}
async function body(response) { return response.json(); }

test('manager scope discovery returns only the company and organizational units granted to the account', async () => {
  const response = await request('/api/enterprise/v1/my-scopes', scopedToken);
  const payload = await body(response);
  assert.equal(response.status, 200);
  assert.equal(payload.companies.length, 1);
  assert.equal(payload.companies[0].company_id, companyA);
  assert.deepEqual(payload.companies[0].orgUnits.map(unit => unit.org_unit_id).sort(), [
    'dept-a-0001', 'section-a1-001'
  ]);
  assert.equal(payload.companies[0].canEdit, true);
  assert.deepEqual(payload.companies[0].editableOrgUnits.map(unit => unit.org_unit_id).sort(), [
    'dept-a-0001', 'section-a1-001'
  ]);
  assert.deepEqual(payload.companies[0].jobTitles, [
    { job_title_id: 'job-accountant-001', company_id: companyA, code: 'ACCOUNTANT', name: 'محاسب', status: 'active' }
  ]);
});

test('Preview system lab is restricted to system administrators and stays disabled outside Preview', async () => {
  const allowed = await request('/api/enterprise/v1/lab-access', systemAdminToken);
  const allowedBody = await body(allowed);
  assert.equal(allowed.status, 200);
  assert.deepEqual(allowedBody, { allowed: true, environment: 'preview', role: 'system_admin' });

  const memberDenied = await request('/api/enterprise/v1/lab-access', scopedToken);
  assert.equal(memberDenied.status, 403);

  const disabledEnv = { ...env, CORE_DIRECTORY_ENABLED: 'false' };
  const productionDisabled = await worker.fetch(new Request(
    'https://enterprise-test.example/api/enterprise/v1/lab-access',
    { headers: headersFor(systemAdminToken) }
  ), disabledEnv);
  assert.equal(productionDisabled.status, 404);
});

test('production lab gateway authenticates with the current account and serves Preview D1 only', async () => {
  const productionEnv = {
    ...env,
    CORE_DIRECTORY_ENABLED: undefined,
    CORE_DB: undefined,
    CORE_PREVIEW_DB: db,
    ENTERPRISE_LAB_ENABLED: 'true'
  };
  async function labRequest(path, token) {
    return worker.fetch(new Request('https://enterprise-test.example' + path, {
      headers: headersFor(token)
    }), productionEnv);
  }

  const ownerAccess = await labRequest('/api/enterprise-lab/access', systemAdminToken);
  const ownerPayload = await body(ownerAccess);
  assert.equal(ownerAccess.status, 200);
  assert.deepEqual(ownerPayload, { allowed: true, environment: 'preview', role: 'system_admin' });

  const memberAccess = await labRequest('/api/enterprise-lab/access', scopedToken);
  assert.equal(memberAccess.status, 403);

  const managerScopes = await labRequest('/api/enterprise-lab/v1/my-scopes', scopedToken);
  const managerPayload = await body(managerScopes);
  assert.equal(managerScopes.status, 200);
  assert.equal(managerPayload.companies.length, 1);
  assert.equal(managerPayload.companies[0].company_id, companyA);

  const directProduction = await worker.fetch(new Request(
    'https://enterprise-test.example/api/enterprise/v1/employments?companyId=' + companyA,
    { headers: headersFor(scopedToken) }
  ), productionEnv);
  assert.equal(directProduction.status, 404);

  const disabledLab = await worker.fetch(new Request(
    'https://enterprise-test.example/api/enterprise-lab/access',
    { headers: headersFor(systemAdminToken) }
  ), { ...productionEnv, ENTERPRISE_LAB_ENABLED: 'false' });
  assert.equal(disabledLab.status, 404);
});

test('employee self-service account link uses company code and employee number, not client person identifiers', async () => {
  const valid = await request('/api/enterprise/v1/account-link-requests', scopedToken, {
    method: 'POST',
    body: JSON.stringify({ companyCode: 'ACMEA', employeeNumber: '002' })
  });
  const validBody = await body(valid);
  assert.equal(valid.status, 201);
  assert.equal(validBody.status, 'pending');
  assert.match(validBody.message, /لن يتم ربط الحساب قبل اعتماده/);

  const spoofed = await request('/api/enterprise/v1/account-link-requests', scopedToken, {
    method: 'POST',
    body: JSON.stringify({ companyId: companyA, personId: 'someone-else-person' })
  });
  assert.equal(spoofed.status, 400);
});

test('account-link status is private to the authenticated account and preview-gated', async () => {
  const response = await request('/api/enterprise/v1/account-link-status', scopedToken);
  const payload = await body(response);
  assert.equal(response.status, 200);
  assert.deepEqual(payload.requests, []);
});

test('account-link approval refuses a person whose employment ended before review', async () => {
  const personId = 'person-link-ended-001';
  const requestId = 'account-link-ended-001';
  db.people.push({ person_id: personId, status: 'active' });
  db.employments.push({
    employment_id: 'employment-ended-001',
    company_id: companyA,
    person_id: personId,
    employment_status: 'ended',
    valid_from: '2025-01-01',
    valid_to: '2026-01-01'
  });
  db.accountLinkRequests.push({
    request_id: requestId,
    company_id: companyA,
    person_id: personId,
    provider: 'firebase',
    provider_subject_hash: 'subject-hash-ended',
    status: 'pending'
  });

  try {
    const response = await request('/api/enterprise/v1/account-link-requests/' + requestId, systemAdminToken, {
      method: 'PUT',
      body: JSON.stringify({ decision: 'approve' })
    });
    const payload = await body(response);
    assert.equal(response.status, 409);
    assert.match(payload.error.message, /لم تعد نشطة/);
  } finally {
    db.people = db.people.filter(row => row.person_id !== personId);
    db.employments = db.employments.filter(row => row.person_id !== personId);
    db.accountLinkRequests = db.accountLinkRequests.filter(row => row.request_id !== requestId);
  }
});

test('scoped member can list only its allowed unit and descendants, with deny subtree taking precedence', async () => {
  const response = await request('/api/enterprise/v1/employments?companyId=' + companyA, scopedToken);
  const payload = await body(response);
  assert.equal(response.status, 200);
  assert.deepEqual(payload.employments.map(row => row.employment_id).sort(), [
    'employee-a-001', 'employee-a1-01'
  ]);
});

test('scoped member cannot fetch sibling, denied descendant, or unassigned employment by direct identifier', async () => {
  for (const id of ['employee-a2-01', 'employee-b-001', 'employee-null1']) {
    const response = await request('/api/enterprise/v1/employments/' + id + '?companyId=' + companyA, scopedToken);
    assert.equal(response.status, 404, 'unexpected direct read access to ' + id);
  }
  const allowed = await request('/api/enterprise/v1/employments/employee-a1-01?companyId=' + companyA, scopedToken);
  assert.equal(allowed.status, 200);
});

test('scoped member cannot update out-of-scope employment or move a record outside its scope', async () => {
  const directDenied = await request('/api/enterprise/v1/employments/employee-a2-01?companyId=' + companyA, scopedToken, {
    method: 'PUT',
    body: JSON.stringify({ employeeNumber: 'CHANGED' })
  });
  assert.equal(directDenied.status, 404);

  const moveToSibling = await request('/api/enterprise/v1/employments/employee-a-001?companyId=' + companyA, scopedToken, {
    method: 'PUT',
    body: JSON.stringify({ orgUnitId: 'dept-b-0001' })
  });
  assert.equal(moveToSibling.status, 400);

  const moveToUnassigned = await request('/api/enterprise/v1/employments/employee-a-001?companyId=' + companyA, scopedToken, {
    method: 'PUT',
    body: JSON.stringify({ orgUnitId: null })
  });
  assert.equal(moveToUnassigned.status, 403);
});

test('scoped member cannot fetch employment history outside its unit scope', async () => {
  const denied = await request('/api/enterprise/v1/employment-history?companyId=' + companyA + '&employmentId=employee-a2-01', scopedToken);
  assert.equal(denied.status, 404);
  const allowed = await request('/api/enterprise/v1/employment-history?companyId=' + companyA + '&employmentId=employee-a1-01', scopedToken);
  const payload = await body(allowed);
  assert.equal(allowed.status, 200);
  assert.equal(payload.history.length, 1);
  assert.equal(payload.history[0].history_id, 'history-allowed');
});

test('scoped member sees only allowed organization units and cannot fetch denied units directly', async () => {
  const list = await request('/api/enterprise/v1/org-units?companyId=' + companyA, scopedToken);
  const listBody = await body(list);
  assert.equal(list.status, 200);
  assert.deepEqual(listBody.orgUnits.map(row => row.org_unit_id).sort(), [
    'dept-a-0001', 'section-a1-001'
  ]);
  const directDenied = await request('/api/enterprise/v1/org-units/section-a2-001?companyId=' + companyA, scopedToken);
  assert.equal(directDenied.status, 404);
});

test('scoped grants do not permit cross-company access, writes, global people search, or grant management', async () => {
  const crossCompany = await request('/api/enterprise/v1/employments?companyId=' + companyB, scopedToken);
  assert.equal(crossCompany.status, 403);

  const create = await request('/api/enterprise/v1/employments?companyId=' + companyA, scopedToken, {
    method: 'POST',
    body: JSON.stringify({
      personId: 'person-001',
      employeeNumber: '999',
      jobTitle: 'Test',
      validFrom: today,
      orgUnitId: 'dept-a-0001'
    })
  });
  assert.equal(create.status, 403);

  const people = await request('/api/enterprise/v1/people', scopedToken);
  assert.equal(people.status, 403);

  const grants = await request('/api/enterprise/v1/grants?companyId=' + companyA, scopedToken, {
    method: 'POST',
    body: JSON.stringify({
      subjectType: 'account',
      subjectId: 'attacker-controlled-account',
      resourceType: 'tool',
      resourceId: 'enterprise_directory',
      actions: ['view', 'edit'],
      effect: 'allow',
      reason: 'must not be accepted'
    })
  });
  assert.equal(grants.status, 403);
});

test('company-wide view grant can be narrowed by a denied subtree while preserving unassigned records', async () => {
  const response = await request('/api/enterprise/v1/employments?companyId=' + companyA, globalToken);
  const payload = await body(response);
  assert.equal(response.status, 200);
  assert.deepEqual(payload.employments.map(row => row.employment_id).sort(), [
    'employee-a-001', 'employee-a1-01', 'employee-a2-01', 'employee-null1'
  ]);
  const deniedChild = await request('/api/enterprise/v1/employments/employee-b1-001?companyId=' + companyA, globalToken);
  assert.equal(deniedChild.status, 404);
});

test('public enterprise availability probe exposes preview-only availability without exposing database details', async () => {
  const enabled = await request('/api/enterprise/v1/status', scopedToken);
  const enabledBody = await body(enabled);
  assert.equal(enabled.status, 200);
  assert.deepEqual(enabledBody, { enabled: true, environment: 'preview' });

  const disabledEnv = { ...env, CORE_DIRECTORY_ENABLED: 'false' };
  const disabled = await worker.fetch(new Request(
    'https://enterprise-test.example/api/enterprise/v1/status',
    { headers: headersFor(scopedToken) }
  ), disabledEnv);
  const disabledBody = await body(disabled);
  assert.equal(disabled.status, 404);
  assert.equal(disabledBody.enabled, false);
  assert.equal(disabledBody.databaseId, undefined);
});

test('enterprise API remains inaccessible when the preview feature flag is disabled', async () => {
  const disabledEnv = { ...env, CORE_DIRECTORY_ENABLED: 'false' };
  const response = await worker.fetch(new Request(
    'https://enterprise-test.example/api/enterprise/v1/employments?companyId=' + companyA,
    { headers: headersFor(scopedToken) }
  ), disabledEnv);
  assert.equal(response.status, 404);
});

test.after(() => {
  globalThis.fetch = originalFetch;
});
