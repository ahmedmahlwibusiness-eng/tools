-- Dedicated Preview-only storage for the Tools Center platform core.
-- Never apply this migration to the production Worker database or an existing tool database.
CREATE TABLE IF NOT EXISTS platform_core_preview_meta (
  meta_id TEXT PRIMARY KEY CHECK (meta_id = 'primary'),
  environment_marker TEXT NOT NULL,
  contract_version TEXT NOT NULL,
  created_at TEXT NOT NULL
);

INSERT INTO platform_core_preview_meta (
  meta_id, environment_marker, contract_version, created_at
)
VALUES (
  'primary',
  'tools-center-platform-core-preview-v1',
  '2.0.0',
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
)
ON CONFLICT(meta_id) DO NOTHING;

CREATE TABLE IF NOT EXISTS platform_core_preview_state (
  state_id TEXT PRIMARY KEY CHECK (state_id = 'primary'),
  revision INTEGER NOT NULL CHECK (revision >= 1),
  snapshot_json TEXT NOT NULL CHECK (json_valid(snapshot_json)),
  updated_at TEXT NOT NULL
);
