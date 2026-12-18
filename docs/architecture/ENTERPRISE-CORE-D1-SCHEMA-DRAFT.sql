-- Enterprise Core v1 — D1 schema draft only.
-- NOT applied to any database. Review, backup/restore plan and Preview migration
-- are required before creating a D1 database or binding it to the Worker.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS companies (
  company_id TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  default_currency TEXT NOT NULL DEFAULT 'YER',
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'inactive')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  created_by TEXT,
  updated_by TEXT
  -- Company-code uniqueness is intentionally not imposed until the business rule is approved.
);

CREATE TABLE IF NOT EXISTS people (
  person_id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  preferred_name TEXT,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'inactive')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  created_by TEXT,
  updated_by TEXT
);

CREATE TABLE IF NOT EXISTS org_units (
  org_unit_id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  parent_org_unit_id TEXT,
  unit_type TEXT NOT NULL
    CHECK (unit_type IN ('branch', 'department', 'section', 'team', 'other')),
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'inactive')),
  valid_from TEXT,
  valid_to TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  created_by TEXT,
  updated_by TEXT,
  UNIQUE (org_unit_id, company_id),
  -- Unit-code uniqueness is intentionally not imposed until numbering rules are approved.
  FOREIGN KEY (company_id) REFERENCES companies(company_id),
  FOREIGN KEY (parent_org_unit_id, company_id)
    REFERENCES org_units(org_unit_id, company_id)
);

CREATE TABLE IF NOT EXISTS employments (
  employment_id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL,
  company_id TEXT NOT NULL,
  org_unit_id TEXT,
  employee_number TEXT NOT NULL,
  job_title_id TEXT,
  job_title TEXT NOT NULL,
  employment_status TEXT NOT NULL DEFAULT 'active'
    CHECK (employment_status IN ('active', 'on_leave', 'ended')),
  valid_from TEXT NOT NULL,
  valid_to TEXT,
  manager_employment_id TEXT,
  cost_center_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  created_by TEXT,
  updated_by TEXT,
  -- Employee numbers are unique within one company, never across the group.
  UNIQUE (company_id, employee_number),
  UNIQUE (employment_id, company_id),
  FOREIGN KEY (person_id) REFERENCES people(person_id),
  FOREIGN KEY (company_id) REFERENCES companies(company_id),
  FOREIGN KEY (org_unit_id, company_id)
    REFERENCES org_units(org_unit_id, company_id),
  FOREIGN KEY (manager_employment_id, company_id)
    REFERENCES employments(employment_id, company_id),
  CHECK (manager_employment_id IS NULL OR manager_employment_id <> employment_id),
  CHECK (valid_to IS NULL OR valid_to >= valid_from)
);

CREATE INDEX IF NOT EXISTS idx_employments_person
  ON employments(person_id);
CREATE INDEX IF NOT EXISTS idx_employments_company_status
  ON employments(company_id, employment_status);
CREATE INDEX IF NOT EXISTS idx_employments_org_unit
  ON employments(company_id, org_unit_id);
CREATE INDEX IF NOT EXISTS idx_employments_manager
  ON employments(company_id, manager_employment_id);
CREATE INDEX IF NOT EXISTS idx_org_units_company_parent
  ON org_units(company_id, parent_org_unit_id);

-- Account links remain a separate identity-security decision and are not
-- migrated from Firebase/internal accounts by this draft.
CREATE TABLE IF NOT EXISTS account_links (
  account_link_id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL,
  provider TEXT NOT NULL CHECK (provider IN ('firebase', 'internal')),
  provider_subject_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'suspended', 'unlinked')),
  linked_at TEXT NOT NULL,
  linked_by TEXT NOT NULL,
  unlinked_at TEXT,
  unlinked_by TEXT,
  UNIQUE (provider, provider_subject_hash),
  FOREIGN KEY (person_id) REFERENCES people(person_id)
);

CREATE INDEX IF NOT EXISTS idx_account_links_person
  ON account_links(person_id);

-- Application authorization must still scope every query and mutation by
-- the authenticated actor's explicit company grants. SQLite/D1 does not
-- provide row-level security; company_id is not trusted merely because a
-- client supplied it.
