import { assertPlatformState } from '../platform/core.mjs';

export const PLATFORM_CORE_PREVIEW_MARKER = 'tools-center-platform-core-preview-v1';
export const PLATFORM_CORE_PREVIEW_CONTRACT = '2.0.0';
const SINGLETON_ID = 'primary';

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function changedRows(result) {
  const changes = result && result.meta && (
    result.meta.changes ?? result.meta.rows_written ?? result.meta.rowsWritten
  );
  return Number(changes || 0);
}

export class D1PlatformCorePreviewStore {
  constructor(database) {
    if (!database || typeof database.prepare !== 'function') {
      fail('preview_database_unavailable', 'A dedicated Preview D1 binding is required');
    }
    this.database = database;
  }

  async assertPreviewDatabase() {
    let marker;
    try {
      marker = await this.database.prepare(
        "SELECT environment_marker, contract_version FROM platform_core_preview_meta WHERE meta_id = ?"
      ).bind(SINGLETON_ID).first();
    } catch {
      fail('preview_database_not_initialized', 'The dedicated Preview database schema has not been installed');
    }
    if (!marker ||
        marker.environment_marker !== PLATFORM_CORE_PREVIEW_MARKER ||
        marker.contract_version !== PLATFORM_CORE_PREVIEW_CONTRACT) {
      fail('preview_database_marker_mismatch', 'Refusing to use a database that is not marked for this Preview core');
    }
    return true;
  }

  async load() {
    await this.assertPreviewDatabase();
    const row = await this.database.prepare(
      "SELECT revision, snapshot_json, updated_at FROM platform_core_preview_state WHERE state_id = ?"
    ).bind(SINGLETON_ID).first();
    if (!row) return { revision: 0, state: null, updatedAt: null };
    let state;
    try {
      state = JSON.parse(row.snapshot_json);
      // Backward-compatible extension: earlier Preview v2 snapshots predate
      // one-time account-link challenges. Add the empty collection in memory;
      // the next legitimate save persists it without resetting D1.
      if (!Array.isArray(state.personAccountLinkChallenges)) {
        state.personAccountLinkChallenges = [];
      }
      if (!Array.isArray(state.registrationInvitations)) {
        state.registrationInvitations = [];
      }
      if (!Array.isArray(state.registrationApplications)) {
        state.registrationApplications = [];
      }
      assertPlatformState(state);
    } catch (error) {
      fail('preview_snapshot_invalid', 'The Preview platform snapshot is invalid: ' + String(error && error.message || 'invalid snapshot'));
    }
    const revision = Number(row.revision);
    if (!Number.isSafeInteger(revision) || revision < 1) {
      fail('preview_revision_invalid', 'The Preview snapshot revision is invalid');
    }
    return {
      revision,
      state,
      updatedAt: String(row.updated_at || '')
    };
  }

  async save(expectedRevision, state, updatedAt) {
    await this.assertPreviewDatabase();
    if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) {
      fail('invalid_preview_revision', 'Expected Preview revision must be a non-negative integer');
    }
    assertPlatformState(state);
    const serialized = JSON.stringify(state);
    if (new TextEncoder().encode(serialized).byteLength > 900_000) {
      fail('preview_snapshot_too_large', 'The Preview snapshot exceeds the safe size limit');
    }
    if (typeof updatedAt !== 'string' || !Number.isFinite(Date.parse(updatedAt))) {
      fail('invalid_preview_timestamp', 'A valid Preview update timestamp is required');
    }

    let result;
    if (expectedRevision === 0) {
      result = await this.database.prepare(
        "INSERT OR IGNORE INTO platform_core_preview_state (state_id, revision, snapshot_json, updated_at) VALUES (?, 1, ?, ?)"
      ).bind(SINGLETON_ID, serialized, updatedAt).run();
    } else {
      result = await this.database.prepare(
        "UPDATE platform_core_preview_state SET revision = revision + 1, snapshot_json = ?, updated_at = ? WHERE state_id = ? AND revision = ?"
      ).bind(serialized, updatedAt, SINGLETON_ID, expectedRevision).run();
    }

    if (changedRows(result) !== 1) {
      const current = await this.load();
      return {
        saved: false,
        conflict: true,
        revision: current.revision,
        state: current.state
      };
    }
    const current = await this.load();
    return {
      saved: true,
      conflict: false,
      revision: current.revision,
      state: current.state,
      updatedAt: current.updatedAt
    };
  }
}
