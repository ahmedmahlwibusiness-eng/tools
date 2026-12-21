CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS tc_users (
  user_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('system_owner','system_assistant','user','admin')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','pending')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS tc_one_active_owner
  ON tc_users(role) WHERE role='system_owner' AND status='active';

CREATE TABLE IF NOT EXISTS tc_system_state (
  singleton_id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (singleton_id=1),
  mode TEXT NOT NULL DEFAULT 'normal'
    CHECK (mode IN ('normal','notice','read_only','maintenance','emergency_stop','updating','health_check')),
  message TEXT NOT NULL DEFAULT '',
  planned_until TIMESTAMPTZ,
  changed_by UUID REFERENCES tc_users(user_id),
  changed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reason TEXT NOT NULL DEFAULT ''
);

INSERT INTO tc_system_state(singleton_id) VALUES (1) ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS tc_sessions (
  session_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES tc_users(user_id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  csrf_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS tc_sessions_user_idx ON tc_sessions(user_id, expires_at);

CREATE TABLE IF NOT EXISTS tc_devices (
  device_id TEXT PRIMARY KEY CHECK (length(device_id) BETWEEN 8 AND 80),
  user_id UUID NOT NULL REFERENCES tc_users(user_id),
  device_name TEXT NOT NULL,
  host_name TEXT NOT NULL,
  platform TEXT NOT NULL,
  client_version TEXT NOT NULL DEFAULT '0.0.0',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','blocked','retired')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS tc_devices_user_idx ON tc_devices(user_id);
CREATE INDEX IF NOT EXISTS tc_devices_seen_idx ON tc_devices(last_seen DESC);

CREATE TABLE IF NOT EXISTS tc_releases (
  release_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  version TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('stable','preview')),
  manifest JSONB NOT NULL,
  release_notes TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT 'staged'
    CHECK (state IN ('staged','announced','approved','cancelled')),
  created_by UUID NOT NULL REFERENCES tc_users(user_id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  approved_by UUID REFERENCES tc_users(user_id),
  approved_at TIMESTAMPTZ,
  UNIQUE(version, channel)
);

CREATE TABLE IF NOT EXISTS tc_release_artifacts (
  release_id UUID NOT NULL REFERENCES tc_releases(release_id) ON DELETE CASCADE,
  component_id TEXT NOT NULL CHECK (component_id IN ('server_bundle','desktop_client')),
  file_path TEXT NOT NULL,
  sha256 TEXT NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}
  campaign_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  release_id UUID NOT NULL UNIQUE REFERENCES tc_releases(release_id),
  state TEXT NOT NULL DEFAULT 'announced'
    CHECK (state IN ('announced','approved','deploying','paused','completed','failed','cancelled')),
  server_status TEXT NOT NULL DEFAULT 'not_required'
    CHECK (server_status IN ('not_required','pending','installing','installed','failed')),
  server_detail TEXT NOT NULL DEFAULT '',
  server_updated_at TIMESTAMPTZ,
  created_by UUID NOT NULL REFERENCES tc_users(user_id),
  approved_by UUID REFERENCES tc_users(user_id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  approved_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  pause_reason TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS tc_device_updates (
  campaign_id UUID NOT NULL REFERENCES tc_update_campaigns(campaign_id) ON DELETE CASCADE,
  device_id TEXT NOT NULL REFERENCES tc_devices(device_id),
  component_id TEXT NOT NULL CHECK (component_id='desktop_client'),
  status TEXT NOT NULL DEFAULT 'offered'
    CHECK (status IN ('offered','downloading','downloaded','installing','installed','failed','deferred')),
  progress SMALLINT NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  error_message TEXT,
  installed_version TEXT,
  verified_sha256 TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY(campaign_id, device_id, component_id)
);
CREATE INDEX IF NOT EXISTS tc_device_updates_campaign_idx ON tc_device_updates(campaign_id, status);

CREATE TABLE IF NOT EXISTS tc_backups (
  backup_id TEXT PRIMARY KEY,
  file_path TEXT NOT NULL,
  sha256 TEXT NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
  size_bytes BIGINT NOT NULL CHECK (size_bytes > 0),
  status TEXT NOT NULL CHECK (status IN ('verified','failed')),
  verified_by UUID NOT NULL REFERENCES tc_users(user_id),
  verified_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS tc_audit_events (
  event_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_user_id UUID REFERENCES tc_users(user_id),
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tc_audit_events_created_idx ON tc_audit_events(created_at DESC);
CREATE INDEX IF NOT EXISTS tc_audit_events_entity_idx ON tc_audit_events(entity_type, entity_id);
),
  size_bytes BIGINT NOT NULL CHECK (size_bytes > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY(release_id, component_id)
);

CREATE TABLE IF NOT EXISTS tc_update_campaigns (
  campaign_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  release_id UUID NOT NULL UNIQUE REFERENCES tc_releases(release_id),
  state TEXT NOT NULL DEFAULT 'announced'
    CHECK (state IN ('announced','approved','deploying','paused','completed','failed','cancelled')),
  server_status TEXT NOT NULL DEFAULT 'not_required'
    CHECK (server_status IN ('not_required','pending','installing','installed','failed')),
  server_detail TEXT NOT NULL DEFAULT '',
  server_updated_at TIMESTAMPTZ,
  created_by UUID NOT NULL REFERENCES tc_users(user_id),
  approved_by UUID REFERENCES tc_users(user_id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  approved_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  pause_reason TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS tc_device_updates (
  campaign_id UUID NOT NULL REFERENCES tc_update_campaigns(campaign_id) ON DELETE CASCADE,
  device_id TEXT NOT NULL REFERENCES tc_devices(device_id),
  component_id TEXT NOT NULL CHECK (component_id='desktop_client'),
  status TEXT NOT NULL DEFAULT 'offered'
    CHECK (status IN ('offered','downloading','downloaded','installing','installed','failed','deferred')),
  progress SMALLINT NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  error_message TEXT,
  installed_version TEXT,
  verified_sha256 TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY(campaign_id, device_id, component_id)
);
CREATE INDEX IF NOT EXISTS tc_device_updates_campaign_idx ON tc_device_updates(campaign_id, status);

CREATE TABLE IF NOT EXISTS tc_backups (
  backup_id TEXT PRIMARY KEY,
  file_path TEXT NOT NULL,
  sha256 TEXT NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
  size_bytes BIGINT NOT NULL CHECK (size_bytes > 0),
  status TEXT NOT NULL CHECK (status IN ('verified','failed')),
  verified_by UUID NOT NULL REFERENCES tc_users(user_id),
  verified_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS tc_audit_events (
  event_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_user_id UUID REFERENCES tc_users(user_id),
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tc_audit_events_created_idx ON tc_audit_events(created_at DESC);
CREATE INDEX IF NOT EXISTS tc_audit_events_entity_idx ON tc_audit_events(entity_type, entity_id);
