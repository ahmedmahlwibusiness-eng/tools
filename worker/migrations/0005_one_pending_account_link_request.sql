-- Prevent concurrent self-service requests from creating multiple pending employee links for one account.
-- Preview D1 only. Production rollout requires separate approval.
CREATE UNIQUE INDEX IF NOT EXISTS idx_account_link_requests_one_pending_per_account
  ON account_link_requests(provider, provider_subject_hash)
  WHERE status = 'pending';
