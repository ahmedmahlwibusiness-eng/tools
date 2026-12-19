-- Extend workforce history to include employee number changes.
-- Preview D1 only; never apply this migration to production without a separate rollout.
CREATE TABLE employment_history_new (
  history_id TEXT PRIMARY KEY,
  employment_id TEXT NOT NULL,
  company_id TEXT NOT NULL,
  change_type TEXT NOT NULL CHECK(change_type IN (
    'created','employee_number_changed','org_unit_changed','job_title_changed',
    'manager_changed','cost_center_changed','status_changed','dates_changed'
  )),
  old_value_json TEXT,
  new_value_json TEXT,
  effective_date TEXT NOT NULL,
  created_at TEXT NOT NULL,
  created_by TEXT,
  FOREIGN KEY(employment_id,company_id) REFERENCES employments(employment_id,company_id)
);
INSERT INTO employment_history_new (
  history_id,employment_id,company_id,change_type,old_value_json,new_value_json,effective_date,created_at,created_by
)
SELECT history_id,employment_id,company_id,change_type,old_value_json,new_value_json,effective_date,created_at,created_by
FROM employment_history;
DROP TABLE employment_history;
ALTER TABLE employment_history_new RENAME TO employment_history;
CREATE INDEX IF NOT EXISTS idx_employment_history_company_employment
  ON employment_history(company_id,employment_id,effective_date);
