-- Enterprise Core phase 2: workforce catalogs, history and scoped grants.
-- Preview D1 only. Production rollout requires separate approval.
CREATE TABLE IF NOT EXISTS job_titles (
 job_title_id TEXT PRIMARY KEY, company_id TEXT NOT NULL, code TEXT NOT NULL, name TEXT NOT NULL,
 description TEXT, status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive')),
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL, created_by TEXT, updated_by TEXT,
 UNIQUE(company_id,job_title_id), UNIQUE(company_id,code),
 FOREIGN KEY(company_id) REFERENCES companies(company_id)
);
CREATE INDEX IF NOT EXISTS idx_job_titles_company_status ON job_titles(company_id,status,name);
CREATE TABLE IF NOT EXISTS cost_centers (
 cost_center_id TEXT PRIMARY KEY, company_id TEXT NOT NULL, parent_cost_center_id TEXT,
 code TEXT NOT NULL, name TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive')),
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL, created_by TEXT, updated_by TEXT,
 UNIQUE(company_id,cost_center_id), UNIQUE(company_id,code),
 FOREIGN KEY(company_id) REFERENCES companies(company_id),
 FOREIGN KEY(parent_cost_center_id,company_id) REFERENCES cost_centers(cost_center_id,company_id)
);
CREATE INDEX IF NOT EXISTS idx_cost_centers_company_parent ON cost_centers(company_id,parent_cost_center_id);
CREATE TABLE IF NOT EXISTS employment_history (
 history_id TEXT PRIMARY KEY, employment_id TEXT NOT NULL, company_id TEXT NOT NULL,
 change_type TEXT NOT NULL CHECK(change_type IN ('created','org_unit_changed','job_title_changed','manager_changed','cost_center_changed','status_changed','dates_changed')),
 old_value_json TEXT, new_value_json TEXT, effective_date TEXT NOT NULL, created_at TEXT NOT NULL, created_by TEXT,
 FOREIGN KEY(employment_id,company_id) REFERENCES employments(employment_id,company_id)
);
CREATE INDEX IF NOT EXISTS idx_employment_history_company_employment ON employment_history(company_id,employment_id,effective_date);
CREATE TABLE IF NOT EXISTS access_grants (
 grant_id TEXT PRIMARY KEY, company_id TEXT NOT NULL,
 subject_type TEXT NOT NULL CHECK(subject_type IN ('account','person','role')), subject_id TEXT NOT NULL,
 resource_type TEXT NOT NULL CHECK(resource_type IN ('tool','module','record')), resource_id TEXT NOT NULL,
 actions_json TEXT NOT NULL, org_unit_id TEXT,
 effect TEXT NOT NULL DEFAULT 'allow' CHECK(effect IN ('allow','deny')),
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','revoked')),
 valid_from TEXT NOT NULL, valid_to TEXT, reason TEXT NOT NULL, created_at TEXT NOT NULL,
 created_by TEXT NOT NULL, revoked_at TEXT, revoked_by TEXT,
 FOREIGN KEY(company_id) REFERENCES companies(company_id),
 FOREIGN KEY(org_unit_id,company_id) REFERENCES org_units(org_unit_id,company_id),
 CHECK(valid_to IS NULL OR valid_to >= valid_from)
);
CREATE INDEX IF NOT EXISTS idx_access_grants_subject ON access_grants(company_id,subject_type,subject_id,status);
CREATE INDEX IF NOT EXISTS idx_access_grants_resource ON access_grants(company_id,resource_type,resource_id,status);
