-- Enterprise Core phase 3: explicit account-link requests and approval.
-- Preview D1 only. No account is linked until an authorized administrator approves.
CREATE TABLE IF NOT EXISTS account_link_requests (
  request_id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  person_id TEXT NOT NULL,
  provider TEXT NOT NULL CHECK(provider IN ('firebase','internal')),
  provider_subject_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','cancelled')),
  requested_at TEXT NOT NULL,
  requested_by TEXT NOT NULL,
  reviewed_at TEXT,
  reviewed_by TEXT,
  review_note TEXT,
  FOREIGN KEY(company_id) REFERENCES companies(company_id),
  FOREIGN KEY(person_id) REFERENCES people(person_id)
);
CREATE INDEX IF NOT EXISTS idx_account_link_requests_status
  ON account_link_requests(company_id,status,requested_at);
CREATE INDEX IF NOT EXISTS idx_account_link_requests_subject
  ON account_link_requests(provider,provider_subject_hash,status);
