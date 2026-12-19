#!/usr/bin/env bash
set -Eeuo pipefail

CONFIG="worker/wrangler.preview-migrations.toml"
DB="PREVIEW_DB"
STAMP="$(date -u +%Y%m%d%H%M%S)-${GITHUB_RUN_ID:-local}-${RANDOM}"
COMPANY_A="test-company-a-${STAMP}"
COMPANY_B="test-company-b-${STAMP}"
PERSON="test-person-${STAMP}"
ORG_A="test-org-a-${STAMP}"
ORG_A_CHILD="test-org-a-child-${STAMP}"
ORG_B="test-org-b-${STAMP}"
EMP_A="test-employment-a-${STAMP}"
EMP_A_CHILD="test-employment-a-child-${STAMP}"
EMP_B="test-employment-b-${STAMP}"
EMP_DUP="test-employment-duplicate-${STAMP}"
EMP_BAD_ORG="test-employment-bad-org-${STAMP}"
JOB_A="test-job-a-${STAMP}"
COST_A="test-cost-a-${STAMP}"
HISTORY_A="test-history-a-${STAMP}"
HISTORY_NUMBER="test-history-number-${STAMP}"
LINK_REQUEST_A="test-link-request-a-${STAMP}"
LINK_REQUEST_DUP="test-link-request-duplicate-${STAMP}"
NOW="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

d1() {
  npx --yes wrangler@4 d1 execute "$DB" --remote --config "$CONFIG" --command "$1"
}

cleanup() {
  set +e
  d1 "DELETE FROM account_link_requests WHERE request_id = '$LINK_REQUEST_A';" >/dev/null 2>&1
  d1 "DELETE FROM account_link_requests WHERE request_id = '$LINK_REQUEST_DUP';" >/dev/null 2>&1
  d1 "DELETE FROM employment_history WHERE history_id IN ('$HISTORY_A','$HISTORY_NUMBER');" >/dev/null 2>&1
  d1 "DELETE FROM employments WHERE employment_id IN ('$EMP_A','$EMP_A_CHILD','$EMP_B','$EMP_DUP','$EMP_BAD_ORG');" >/dev/null 2>&1
  d1 "DELETE FROM cost_centers WHERE cost_center_id = '$COST_A';" >/dev/null 2>&1
  d1 "DELETE FROM job_titles WHERE job_title_id = '$JOB_A';" >/dev/null 2>&1
  d1 "DELETE FROM org_units WHERE org_unit_id = '$ORG_A_CHILD';" >/dev/null 2>&1
  d1 "DELETE FROM org_units WHERE org_unit_id IN ('$ORG_A','$ORG_B');" >/dev/null 2>&1
  d1 "DELETE FROM people WHERE person_id = '$PERSON';" >/dev/null 2>&1
  d1 "DELETE FROM companies WHERE company_id IN ('$COMPANY_A','$COMPANY_B');" >/dev/null 2>&1
}
trap cleanup EXIT

echo "Creating isolated temporary test fixtures..."
d1 "INSERT INTO companies (company_id,code,name,created_at,updated_at) VALUES ('$COMPANY_A','TEST-A','Temporary test company A','$NOW','$NOW');"
d1 "INSERT INTO companies (company_id,code,name,created_at,updated_at) VALUES ('$COMPANY_B','TEST-B','Temporary test company B','$NOW','$NOW');"
d1 "INSERT INTO people (person_id,display_name,created_at,updated_at) VALUES ('$PERSON','Temporary shared person','$NOW','$NOW');"
d1 "INSERT INTO org_units (org_unit_id,company_id,unit_type,code,name,created_at,updated_at) VALUES ('$ORG_A','$COMPANY_A','department','TEST-A','Test department A','$NOW','$NOW');"
d1 "INSERT INTO org_units (org_unit_id,company_id,unit_type,code,name,created_at,updated_at) VALUES ('$ORG_B','$COMPANY_B','department','TEST-B','Test department B','$NOW','$NOW');"
d1 "INSERT INTO org_units (org_unit_id,company_id,parent_org_unit_id,unit_type,code,name,created_at,updated_at) VALUES ('$ORG_A_CHILD','$COMPANY_A','$ORG_A','section','TEST-A-CH','Test child section A','$NOW','$NOW');"

echo "Creating company-scoped job title and cost center catalog fixtures..."
d1 "INSERT INTO job_titles (job_title_id,company_id,code,name,created_at,updated_at) VALUES ('$JOB_A','$COMPANY_A','TEST-ROLE','Temporary catalog role','$NOW','$NOW');"
d1 "INSERT INTO cost_centers (cost_center_id,company_id,code,name,created_at,updated_at) VALUES ('$COST_A','$COMPANY_A','TEST-COST','Temporary cost center','$NOW','$NOW');"

echo "Checking that one person can have employment in two companies using the same employee number..."
d1 "INSERT INTO employments (employment_id,person_id,company_id,org_unit_id,employee_number,job_title,valid_from,created_at,updated_at) VALUES ('$EMP_A','$PERSON','$COMPANY_A','$ORG_A','00042','Test role A','2026-01-01','$NOW','$NOW');"
d1 "INSERT INTO employments (employment_id,person_id,company_id,org_unit_id,employee_number,job_title,valid_from,created_at,updated_at) VALUES ('$EMP_B','$PERSON','$COMPANY_B','$ORG_B','00042','Test role B','2026-01-01','$NOW','$NOW');"
d1 "INSERT INTO employments (employment_id,person_id,company_id,org_unit_id,employee_number,job_title,valid_from,created_at,updated_at) VALUES ('$EMP_A_CHILD','$PERSON','$COMPANY_A','$ORG_A_CHILD','00044','Test child role A','2026-01-01','$NOW','$NOW');"
echo "Checking JSON1 unit-scope filtering for permitted and denied branches..."
if ! d1 "SELECT CASE WHEN COUNT(*)=2 THEN 'scope-allow-pass' ELSE 'scope-allow-fail' END AS result FROM employments WHERE company_id='$COMPANY_A' AND org_unit_id IN (SELECT value FROM json_each('[\"$ORG_A\",\"$ORG_A_CHILD\"]'));" | grep -q "scope-allow-pass"; then
  echo "ERROR: permitted unit scope did not return its root and child records."
  exit 1
fi
if ! d1 "SELECT CASE WHEN COUNT(*)=1 THEN 'scope-deny-pass' ELSE 'scope-deny-fail' END AS result FROM employments WHERE company_id='$COMPANY_A' AND org_unit_id NOT IN (SELECT value FROM json_each('[\"$ORG_A_CHILD\"]'));" | grep -q "scope-deny-pass"; then
  echo "ERROR: denied unit scope returned records."
  exit 1
fi

echo "Checking that duplicate employee number within the same company is rejected..."
if d1 "INSERT INTO employments (employment_id,person_id,company_id,org_unit_id,employee_number,job_title,valid_from,created_at,updated_at) VALUES ('$EMP_DUP','$PERSON','$COMPANY_A','$ORG_A','00042','Duplicate role','2026-01-01','$NOW','$NOW');"; then
  echo "ERROR: duplicate employee number was unexpectedly accepted."
  exit 1
fi

echo "Checking that an employment cannot reference another company's org unit..."
if d1 "INSERT INTO employments (employment_id,person_id,company_id,org_unit_id,employee_number,job_title,valid_from,created_at,updated_at) VALUES ('$EMP_BAD_ORG','$PERSON','$COMPANY_A','$ORG_B','00043','Invalid org role','2026-01-01','$NOW','$NOW');"; then
  echo "ERROR: cross-company org unit reference was unexpectedly accepted."
  exit 1
fi

echo "Checking that employment history accepts a company-scoped event..."
d1 "INSERT INTO employment_history (history_id,employment_id,company_id,change_type,old_value_json,new_value_json,effective_date,created_at,created_by) VALUES ('$HISTORY_A','$EMP_A','$COMPANY_A','created',NULL,'{}','2026-01-01','$NOW','preview-test');"
d1 "SELECT history_id,employment_id,company_id,change_type FROM employment_history WHERE history_id='$HISTORY_A' AND employment_id='$EMP_A' AND company_id='$COMPANY_A';"
d1 "INSERT INTO employment_history (history_id,employment_id,company_id,change_type,old_value_json,new_value_json,effective_date,created_at,created_by) VALUES ('$HISTORY_NUMBER','$EMP_A','$COMPANY_A','employee_number_changed',json_object('employeeNumber','00041'),json_object('employeeNumber','00042'),'2026-01-01','$NOW','preview-test');"
d1 "SELECT history_id,change_type FROM employment_history WHERE history_id='$HISTORY_NUMBER' AND change_type='employee_number_changed';"

echo "Checking that account-link requests remain pending until reviewed..."
d1 "INSERT INTO account_link_requests (request_id,company_id,person_id,provider,provider_subject_hash,status,requested_at,requested_by) VALUES ('$LINK_REQUEST_A','$COMPANY_A','$PERSON','firebase','test-subject-hash-$STAMP','pending','$NOW','preview-test');"
d1 "SELECT request_id,status FROM account_link_requests WHERE request_id='$LINK_REQUEST_A' AND status='pending';"
echo "Checking that the same account cannot hold two pending requests..."
if d1 "INSERT INTO account_link_requests (request_id,company_id,person_id,provider,provider_subject_hash,status,requested_at,requested_by) VALUES ('$LINK_REQUEST_DUP','$COMPANY_A','$PERSON','firebase','test-subject-hash-$STAMP','pending','$NOW','preview-test');"; then
  echo "ERROR: duplicate pending account-link request was unexpectedly accepted."
  exit 1
fi

echo "Checking phase 2 workforce and access tables..."
d1 "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('job_titles','cost_centers','employment_history','access_grants','account_link_requests') ORDER BY name;"
d1 "SELECT name FROM sqlite_master WHERE type='index' AND name IN ('idx_job_titles_company_status','idx_cost_centers_company_parent','idx_access_grants_subject','idx_account_link_requests_one_pending_per_account') ORDER BY name;"
echo "All Enterprise Core preview D1 constraint tests passed. Temporary fixtures will now be removed."
