import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanAccountTreeState, OrgChartRoom } from '../worker/index.js';

test('account-tree share state is cleaned and retains only supported tree fields', () => {
  const state = cleanAccountTreeState({
    mode: 'cost_centers',
    accounts: [
      { id: 'root', code: '1', name: 'الإنتاج', accountType: 'رئيسي', modeType: 'إنتاجي' },
      { id: 'line-a', code: '11', name: 'خط الإنتاج الأول', parentId: 'root', accountType: 'فرعي',
        responsible: 'مدير الخط', notes: 'مركز تشغيل', injected: '<script>no</script>' }
    ],
    injected: 'discarded'
  });
  assert.equal(state.mode, 'cost_centers');
  assert.equal(state.accounts.length, 2);
  assert.equal(state.accounts[1].parentId, 'root');
  assert.equal(state.accounts[1].responsible, 'مدير الخط');
  assert.equal(Object.hasOwn(state.accounts[1], 'injected'), false);
});

test('account-tree share validator rejects duplicate codes, dangling parents and cycles', () => {
  assert.throws(() => cleanAccountTreeState({
    mode: 'accounts',
    accounts: [
      { id: 'a', code: '1', name: 'الأصول' },
      { id: 'b', code: '1', name: 'أصول أخرى' }
    ]
  }), /فريدان/);

  assert.throws(() => cleanAccountTreeState({
    mode: 'org_structure',
    accounts: [{ id: 'a', code: '1', name: 'الإدارة', parentId: 'missing' }]
  }), /العنصر الأعلى/);

  assert.throws(() => cleanAccountTreeState({
    mode: 'accounts',
    accounts: [
      { id: 'a', code: '1', name: 'الأصول', parentId: 'b' },
      { id: 'b', code: '11', name: 'الأصول المتداولة', parentId: 'a' }
    ]
  }), /دائرية/);
});

test('account-tree live room requires the current version when saving shared edits', async () => {
  const data = new Map();
  const ctx = {
    storage: {
      get: async key => data.get(key),
      put: async values => Object.entries(values).forEach(([key, value]) => data.set(key, value)),
      deleteAll: async () => data.clear()
    }
  };
  const room = new OrgChartRoom(ctx, { ACCESS_KV: {} });
  const initial = { mode: 'accounts', accounts: [{ id: 'a', code: '1', name: 'الأصول' }] };
  const initialize = await room.fetch(new Request('https://room.test/initialize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ state: initial, documentKind: 'account-tree' })
  }));
  assert.equal(initialize.status, 201);

  const updated = { mode: 'accounts', accounts: [{ id: 'a', code: '1', name: 'الأصول الرئيسية' }] };
  const firstSave = await room.fetch(new Request('https://room.test/save', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ state: updated, expectedVersion: 1, clientId: 'editor-a', name: 'مشارك أ' })
  }));
  assert.equal(firstSave.status, 200);
  assert.equal((await firstSave.json()).version, 2);

  const staleSave = await room.fetch(new Request('https://room.test/save', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ state: initial, expectedVersion: 1, clientId: 'editor-b', name: 'مشارك ب' })
  }));
  assert.equal(staleSave.status, 409);

  const snapshot = await room.fetch(new Request('https://room.test/snapshot'));
  const latest = await snapshot.json();
  assert.equal(latest.version, 2);
  assert.equal(latest.state.accounts[0].name, 'الأصول الرئيسية');
});
