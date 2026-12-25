import test from 'node:test';
import assert from 'node:assert/strict';
import {
  D1PlatformCorePreviewStore,
  PLATFORM_CORE_PREVIEW_MARKER,
  PLATFORM_CORE_PREVIEW_CONTRACT
} from '../worker/platform-core-preview-store.mjs';
import { createEmptyPlatformState, registerPerson } from '../platform/core.mjs';

const NOW = '2026-12-25T21:00:00.000Z';

class FakeD1 {
  constructor(marker = PLATFORM_CORE_PREVIEW_MARKER, contract = PLATFORM_CORE_PREVIEW_CONTRACT) {
    this.marker = { environment_marker: marker, contract_version: contract, meta_id: 'primary' };
    this.row = null;
  }

  prepare(sql) {
    const database = this;
    return {
      bind(...values) {
        return {
          async first() {
            if (sql.includes('platform_core_preview_meta')) {
              return database.marker ? { ...database.marker } : null;
            }
            if (sql.includes('platform_core_preview_state')) {
              return database.row ? { ...database.row } : null;
            }
            throw new Error('Unexpected SELECT in FakeD1');
          },
          async run() {
            if (sql.startsWith('INSERT OR IGNORE INTO platform_core_preview_state')) {
              const [stateId, snapshotJson, updatedAt] = values;
              if (database.row) return { meta: { changes: 0 } };
              database.row = { state_id: stateId, revision: 1, snapshot_json: snapshotJson, updated_at: updatedAt };
              return { meta: { changes: 1 } };
            }
            if (sql.startsWith('UPDATE platform_core_preview_state')) {
              const [snapshotJson, updatedAt, stateId, expectedRevision] = values;
              if (!database.row || database.row.state_id !== stateId ||
                  database.row.revision !== expectedRevision) {
                return { meta: { changes: 0 } };
              }
              database.row = {
                ...database.row,
                revision: database.row.revision + 1,
                snapshot_json: snapshotJson,
                updated_at: updatedAt
              };
              return { meta: { changes: 1 } };
            }
            throw new Error('Unexpected mutation in FakeD1');
          }
        };
      }
    };
  }
}

function emptyState() {
  return createEmptyPlatformState({ platformId: 'web-preview-test', createdAt: NOW });
}

test('preview D1 adapter refuses unmarked or incompatible databases', async () => {
  const wrongMarker = new D1PlatformCorePreviewStore(new FakeD1('production-tools-kv', '2.0.0'));
  await assert.rejects(() => wrongMarker.load(), { code: 'preview_database_marker_mismatch' });

  const wrongVersion = new D1PlatformCorePreviewStore(new FakeD1(PLATFORM_CORE_PREVIEW_MARKER, '1.0.0'));
  await assert.rejects(() => wrongVersion.load(), { code: 'preview_database_marker_mismatch' });

  const missingBinding = new D1PlatformCorePreviewStore(null);
  await assert.rejects(() => missingBinding.load(), { code: 'preview_database_unavailable' });
});

test('preview D1 adapter requires its schema marker before reading snapshots', async () => {
  const db = new FakeD1();
  db.marker = null;
  const store = new D1PlatformCorePreviewStore(db);
  await assert.rejects(() => store.load(), { code: 'preview_database_marker_mismatch' });
});

test('preview D1 adapter initializes the first immutable snapshot at revision one', async () => {
  const store = new D1PlatformCorePreviewStore(new FakeD1());
  const first = await store.load();
  assert.equal(first.revision, 0);
  assert.equal(first.state, null);

  const saved = await store.save(0, emptyState(), NOW);
  assert.equal(saved.saved, true);
  assert.equal(saved.conflict, false);
  assert.equal(saved.revision, 1);
  assert.equal(saved.state.platform.platformId, 'web-preview-test');
});

test('preview D1 adapter uses optimistic revisions and never overwrites a newer snapshot', async () => {
  const db = new FakeD1();
  const store = new D1PlatformCorePreviewStore(db);
  const firstState = emptyState();
  await store.save(0, firstState, NOW);

  const secondState = registerPerson(firstState, {
    personId: 'person-next',
    displayName: 'عضو تجريبي',
    status: 'active',
    createdAt: NOW,
    updatedAt: NOW
  });
  const second = await store.save(1, secondState, NOW);
  assert.equal(second.saved, true);
  assert.equal(second.revision, 2);
  assert.equal(second.state.persons.length, 1);

  const staleState = registerPerson(firstState, {
    personId: 'stale-write',
    displayName: 'كتابة قديمة',
    status: 'active',
    createdAt: NOW,
    updatedAt: NOW
  });
  const stale = await store.save(1, staleState, NOW);
  assert.equal(stale.saved, false);
  assert.equal(stale.conflict, true);
  assert.equal(stale.revision, 2);
  assert.deepEqual(stale.state.persons.map((item) => item.personId), ['person-next']);
});

test('preview D1 adapter validates snapshots, payload size and update timestamp before writing', async () => {
  const db = new FakeD1();
  const store = new D1PlatformCorePreviewStore(db);
  await assert.rejects(() => store.save(0, { contractVersion: '1.0.0' }, NOW), {
    code: 'unsupported_contract_version'
  });
  await assert.rejects(() => store.save(0, emptyState(), 'not-a-date'), {
    code: 'invalid_preview_timestamp'
  });
  const tooLarge = emptyState();
  tooLarge.padding = 'x'.repeat(900_001);
  await assert.rejects(() => store.save(0, tooLarge, NOW), {
    code: 'preview_snapshot_too_large'
  });
  assert.equal(db.row, null);
});

test('Preview migration declares a unique marker and dedicated snapshot table only', async () => {
  const { readFile } = await import('node:fs/promises');
  const migration = await readFile(new URL('../worker/migrations-platform-core-preview/0001_initial.sql', import.meta.url), 'utf8');
  assert.ok(migration.includes(PLATFORM_CORE_PREVIEW_MARKER));
  assert.ok(migration.includes('platform_core_preview_meta'));
  assert.ok(migration.includes('platform_core_preview_state'));
  assert.ok(migration.includes('json_valid(snapshot_json)'));
  assert.ok(!/ACCESS_KV|central-team-tasks|employee-custody|transfer-memos/i.test(migration));
});
