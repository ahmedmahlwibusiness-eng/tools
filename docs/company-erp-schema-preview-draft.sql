-- COMPANY ERP schema design draft.
-- NOT A CLOUDFLARE D1 MIGRATION. NOT APPLIED TO PREVIEW OR PRODUCTION.
-- Review constraints, indexes, retention, and company isolation before adopting.
-- Existing foundation tables: companies, org_units, people, employments,
-- job_titles, cost_centers, access_grants and account_links.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS fiscal_years_draft (
  fiscal_year_id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','closing','closed')),
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  UNIQUE(company_id, fiscal_year_id),
  UNIQUE(company_id, code),
  FOREIGN KEY(company_id) REFERENCES companies(company_id),
  CHECK(end_date >= start_date)
);

CREATE TABLE IF NOT EXISTS fiscal_periods_draft (
  fiscal_period_id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  fiscal_year_id TEXT NOT NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','soft_closed','closed')),
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  UNIQUE(company_id, fiscal_period_id),
  UNIQUE(company_id, fiscal_year_id, code),
  FOREIGN KEY(fiscal_year_id, company_id) REFERENCES fiscal_years_draft(fiscal_year_id, company_id),
  CHECK(end_date >= start_date)
);

CREATE TABLE IF NOT EXISTS currencies_draft (
  currency_code TEXT PRIMARY KEY,
  currency_name TEXT NOT NULL,
  minor_units INTEGER NOT NULL DEFAULT 2,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive'))
);

CREATE TABLE IF NOT EXISTS company_currency_settings_draft (
  company_id TEXT NOT NULL,
  currency_code TEXT NOT NULL,
  is_base_currency INTEGER NOT NULL DEFAULT 0 CHECK(is_base_currency IN (0,1)),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive')),
  PRIMARY KEY(company_id, currency_code),
  FOREIGN KEY(company_id) REFERENCES companies(company_id),
  FOREIGN KEY(currency_code) REFERENCES currencies_draft(currency_code)
);

CREATE TABLE IF NOT EXISTS exchange_rates_draft (
  exchange_rate_id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  from_currency TEXT NOT NULL,
  to_currency TEXT NOT NULL,
  effective_date TEXT NOT NULL,
  rate REAL NOT NULL CHECK(rate > 0),
  source TEXT,
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  UNIQUE(company_id, from_currency, to_currency, effective_date),
  FOREIGN KEY(company_id) REFERENCES companies(company_id),
  FOREIGN KEY(from_currency) REFERENCES currencies_draft(currency_code),
  FOREIGN KEY(to_currency) REFERENCES currencies_draft(currency_code)
);

CREATE TABLE IF NOT EXISTS chart_of_accounts_draft (
  account_id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  parent_account_id TEXT,
  account_code TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  name_en TEXT,
  account_class TEXT NOT NULL CHECK(account_class IN ('asset','liability','equity','revenue','expense')),
  normal_balance TEXT NOT NULL CHECK(normal_balance IN ('debit','credit')),
  is_control_account INTEGER NOT NULL DEFAULT 0 CHECK(is_control_account IN (0,1)),
  allows_posting INTEGER NOT NULL DEFAULT 1 CHECK(allows_posting IN (0,1)),
  requires_cost_center INTEGER NOT NULL DEFAULT 0 CHECK(requires_cost_center IN (0,1)),
  requires_project INTEGER NOT NULL DEFAULT 0 CHECK(requires_project IN (0,1)),
  currency_code TEXT,
  report_mapping TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive','blocked')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  UNIQUE(company_id, account_id),
  UNIQUE(company_id, account_code),
  FOREIGN KEY(company_id) REFERENCES companies(company_id),
  FOREIGN KEY(parent_account_id, company_id) REFERENCES chart_of_accounts_draft(account_id, company_id),
  FOREIGN KEY(currency_code) REFERENCES currencies_draft(currency_code)
);

CREATE TABLE IF NOT EXISTS journal_entries_draft (
  journal_id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  branch_org_unit_id TEXT,
  fiscal_period_id TEXT NOT NULL,
  journal_number TEXT NOT NULL,
  journal_date TEXT NOT NULL,
  source_module TEXT NOT NULL DEFAULT 'manual',
  source_document_type TEXT,
  source_document_id TEXT,
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK(status IN ('draft','submitted','approved','posted','reversed','cancelled')),
  total_debit_base REAL NOT NULL DEFAULT 0,
  total_credit_base REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  approved_at TEXT,
  approved_by TEXT,
  posted_at TEXT,
  posted_by TEXT,
  UNIQUE(company_id, journal_id),
  UNIQUE(company_id, journal_number),
  FOREIGN KEY(company_id) REFERENCES companies(company_id),
  FOREIGN KEY(branch_org_unit_id, company_id) REFERENCES org_units(org_unit_id, company_id),
  FOREIGN KEY(fiscal_period_id, company_id) REFERENCES fiscal_periods_draft(fiscal_period_id, company_id)
);

CREATE TABLE IF NOT EXISTS journal_lines_draft (
  journal_line_id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  journal_id TEXT NOT NULL,
  line_number INTEGER NOT NULL,
  account_id TEXT NOT NULL,
  cost_center_id TEXT,
  description TEXT,
  transaction_currency TEXT NOT NULL,
  exchange_rate REAL NOT NULL DEFAULT 1 CHECK(exchange_rate > 0),
  debit_transaction REAL NOT NULL DEFAULT 0 CHECK(debit_transaction >= 0),
  credit_transaction REAL NOT NULL DEFAULT 0 CHECK(credit_transaction >= 0),
  debit_base REAL NOT NULL DEFAULT 0 CHECK(debit_base >= 0),
  credit_base REAL NOT NULL DEFAULT 0 CHECK(credit_base >= 0),
  created_at TEXT NOT NULL,
  UNIQUE(company_id, journal_id, line_number),
  FOREIGN KEY(company_id, journal_id) REFERENCES journal_entries_draft(journal_id, company_id),
  FOREIGN KEY(company_id, account_id) REFERENCES chart_of_accounts_draft(account_id, company_id),
  FOREIGN KEY(cost_center_id, company_id) REFERENCES cost_centers(cost_center_id, company_id),
  FOREIGN KEY(transaction_currency) REFERENCES currencies_draft(currency_code),
  CHECK(NOT (debit_transaction > 0 AND credit_transaction > 0)),
  CHECK(NOT (debit_base > 0 AND credit_base > 0))
);

CREATE TABLE IF NOT EXISTS warehouses_draft (
  warehouse_id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  branch_org_unit_id TEXT NOT NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  warehouse_type TEXT NOT NULL DEFAULT 'general'
    CHECK(warehouse_type IN ('raw_material','work_in_progress','finished_goods','spares','general')),
  cost_center_id TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive')),
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  UNIQUE(company_id, warehouse_id),
  UNIQUE(company_id, code),
  FOREIGN KEY(company_id) REFERENCES companies(company_id),
  FOREIGN KEY(branch_org_unit_id, company_id) REFERENCES org_units(org_unit_id, company_id),
  FOREIGN KEY(cost_center_id, company_id) REFERENCES cost_centers(cost_center_id, company_id)
);

CREATE TABLE IF NOT EXISTS item_categories_draft (
  category_id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  parent_category_id TEXT,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive')),
  UNIQUE(company_id, category_id),
  UNIQUE(company_id, code),
  FOREIGN KEY(company_id) REFERENCES companies(company_id),
  FOREIGN KEY(parent_category_id, company_id) REFERENCES item_categories_draft(category_id, company_id)
);

CREATE TABLE IF NOT EXISTS units_of_measure_draft (
  uom_id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  precision_digits INTEGER NOT NULL DEFAULT 3 CHECK(precision_digits BETWEEN 0 AND 6),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive')),
  UNIQUE(company_id, uom_id),
  UNIQUE(company_id, code),
  FOREIGN KEY(company_id) REFERENCES companies(company_id)
);

CREATE TABLE IF NOT EXISTS items_draft (
  item_id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  category_id TEXT,
  base_uom_id TEXT NOT NULL,
  sku TEXT NOT NULL,
  name TEXT NOT NULL,
  item_type TEXT NOT NULL CHECK(item_type IN ('raw_material','finished_good','spare_part','consumable','service')),
  inventory_account_id TEXT,
  expense_account_id TEXT,
  valuation_method TEXT NOT NULL DEFAULT 'weighted_average'
    CHECK(valuation_method IN ('weighted_average','fifo')),
  reorder_level REAL NOT NULL DEFAULT 0 CHECK(reorder_level >= 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive')),
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  UNIQUE(company_id, item_id),
  UNIQUE(company_id, sku),
  FOREIGN KEY(company_id) REFERENCES companies(company_id),
  FOREIGN KEY(category_id, company_id) REFERENCES item_categories_draft(category_id, company_id),
  FOREIGN KEY(base_uom_id, company_id) REFERENCES units_of_measure_draft(uom_id, company_id),
  FOREIGN KEY(company_id, inventory_account_id) REFERENCES chart_of_accounts_draft(company_id, account_id),
  FOREIGN KEY(company_id, expense_account_id) REFERENCES chart_of_accounts_draft(company_id, account_id)
);

CREATE TABLE IF NOT EXISTS stock_documents_draft (
  stock_document_id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  branch_org_unit_id TEXT NOT NULL,
  document_number TEXT NOT NULL,
  document_type TEXT NOT NULL CHECK(document_type IN ('receipt','issue','transfer','adjustment','return','opening')),
  document_date TEXT NOT NULL,
  source_warehouse_id TEXT,
  destination_warehouse_id TEXT,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK(status IN ('draft','submitted','approved','posted','reversed','cancelled')),
  source_reference TEXT,
  notes TEXT,
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  approved_at TEXT,
  approved_by TEXT,
  posted_at TEXT,
  posted_by TEXT,
  UNIQUE(company_id, stock_document_id),
  UNIQUE(company_id, document_number),
  FOREIGN KEY(company_id) REFERENCES companies(company_id),
  FOREIGN KEY(branch_org_unit_id, company_id) REFERENCES org_units(org_unit_id, company_id),
  FOREIGN KEY(source_warehouse_id, company_id) REFERENCES warehouses_draft(warehouse_id, company_id),
  FOREIGN KEY(destination_warehouse_id, company_id) REFERENCES warehouses_draft(warehouse_id, company_id)
);

CREATE TABLE IF NOT EXISTS stock_document_lines_draft (
  stock_line_id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  stock_document_id TEXT NOT NULL,
  line_number INTEGER NOT NULL,
  item_id TEXT NOT NULL,
  quantity REAL NOT NULL CHECK(quantity > 0),
  unit_cost_base REAL NOT NULL DEFAULT 0 CHECK(unit_cost_base >= 0),
  line_cost_base REAL NOT NULL DEFAULT 0 CHECK(line_cost_base >= 0),
  cost_center_id TEXT,
  notes TEXT,
  UNIQUE(company_id, stock_document_id, line_number),
  FOREIGN KEY(company_id, stock_document_id) REFERENCES stock_documents_draft(stock_document_id, company_id),
  FOREIGN KEY(company_id, item_id) REFERENCES items_draft(item_id, company_id),
  FOREIGN KEY(cost_center_id, company_id) REFERENCES cost_centers(cost_center_id, company_id)
);

CREATE TABLE IF NOT EXISTS stock_ledger_draft (
  stock_movement_id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  stock_line_id TEXT NOT NULL,
  warehouse_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  movement_date TEXT NOT NULL,
  quantity_in REAL NOT NULL DEFAULT 0 CHECK(quantity_in >= 0),
  quantity_out REAL NOT NULL DEFAULT 0 CHECK(quantity_out >= 0),
  value_in_base REAL NOT NULL DEFAULT 0 CHECK(value_in_base >= 0),
  value_out_base REAL NOT NULL DEFAULT 0 CHECK(value_out_base >= 0),
  posted_at TEXT NOT NULL,
  UNIQUE(company_id, stock_movement_id),
  FOREIGN KEY(company_id, item_id) REFERENCES items_draft(item_id, company_id),
  FOREIGN KEY(warehouse_id, company_id) REFERENCES warehouses_draft(warehouse_id, company_id)
);

CREATE TABLE IF NOT EXISTS asset_categories_draft (
  asset_category_id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  useful_life_months INTEGER NOT NULL CHECK(useful_life_months > 0),
  depreciation_method TEXT NOT NULL CHECK(depreciation_method IN ('straight_line','declining_balance','units_of_production')),
  asset_account_id TEXT NOT NULL,
  accumulated_depreciation_account_id TEXT NOT NULL,
  depreciation_expense_account_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive')),
  UNIQUE(company_id, asset_category_id),
  UNIQUE(company_id, code),
  FOREIGN KEY(company_id) REFERENCES companies(company_id),
  FOREIGN KEY(company_id, asset_account_id) REFERENCES chart_of_accounts_draft(company_id, account_id),
  FOREIGN KEY(company_id, accumulated_depreciation_account_id) REFERENCES chart_of_accounts_draft(company_id, account_id),
  FOREIGN KEY(company_id, depreciation_expense_account_id) REFERENCES chart_of_accounts_draft(company_id, account_id)
);

CREATE TABLE IF NOT EXISTS fixed_assets_draft (
  asset_id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  asset_category_id TEXT NOT NULL,
  branch_org_unit_id TEXT NOT NULL,
  cost_center_id TEXT,
  asset_number TEXT NOT NULL,
  name TEXT NOT NULL,
  acquisition_date TEXT NOT NULL,
  in_service_date TEXT NOT NULL,
  acquisition_cost_base REAL NOT NULL CHECK(acquisition_cost_base >= 0),
  residual_value_base REAL NOT NULL DEFAULT 0 CHECK(residual_value_base >= 0),
  accumulated_depreciation_base REAL NOT NULL DEFAULT 0 CHECK(accumulated_depreciation_base >= 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','under_maintenance','disposed','inactive')),
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  UNIQUE(company_id, asset_id),
  UNIQUE(company_id, asset_number),
  FOREIGN KEY(company_id) REFERENCES companies(company_id),
  FOREIGN KEY(company_id, asset_category_id) REFERENCES asset_categories_draft(company_id, asset_category_id),
  FOREIGN KEY(branch_org_unit_id, company_id) REFERENCES org_units(org_unit_id, company_id),
  FOREIGN KEY(cost_center_id, company_id) REFERENCES cost_centers(cost_center_id, company_id)
);

CREATE TABLE IF NOT EXISTS employee_hr_profiles_draft (
  employment_id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  national_identifier_hash TEXT,
  employment_type TEXT,
  contract_start TEXT,
  contract_end TEXT,
  date_of_birth TEXT,
  contact_json TEXT,
  confidential_notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY(employment_id, company_id) REFERENCES employments(employment_id, company_id)
);

CREATE TABLE IF NOT EXISTS attendance_records_draft (
  attendance_id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  employment_id TEXT NOT NULL,
  work_date TEXT NOT NULL,
  shift_code TEXT,
  check_in TEXT,
  check_out TEXT,
  worked_minutes INTEGER NOT NULL DEFAULT 0 CHECK(worked_minutes >= 0),
  status TEXT NOT NULL DEFAULT 'recorded' CHECK(status IN ('recorded','approved','corrected','voided')),
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  UNIQUE(company_id, employment_id, work_date, shift_code),
  FOREIGN KEY(employment_id, company_id) REFERENCES employments(employment_id, company_id)
);

CREATE TABLE IF NOT EXISTS payroll_runs_draft (
  payroll_run_id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  fiscal_period_id TEXT NOT NULL,
  run_number TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','review','approved','posted','cancelled')),
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  approved_at TEXT,
  approved_by TEXT,
  posted_journal_id TEXT,
  UNIQUE(company_id, payroll_run_id),
  UNIQUE(company_id, run_number),
  FOREIGN KEY(company_id) REFERENCES companies(company_id),
  FOREIGN KEY(fiscal_period_id, company_id) REFERENCES fiscal_periods_draft(fiscal_period_id, company_id),
  FOREIGN KEY(company_id, posted_journal_id) REFERENCES journal_entries_draft(company_id, journal_id)
);

CREATE TABLE IF NOT EXISTS payroll_lines_draft (
  payroll_line_id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  payroll_run_id TEXT NOT NULL,
  employment_id TEXT NOT NULL,
  gross_pay_base REAL NOT NULL DEFAULT 0 CHECK(gross_pay_base >= 0),
  deductions_base REAL NOT NULL DEFAULT 0 CHECK(deductions_base >= 0),
  employer_cost_base REAL NOT NULL DEFAULT 0 CHECK(employer_cost_base >= 0),
  net_pay_base REAL NOT NULL DEFAULT 0 CHECK(net_pay_base >= 0),
  cost_center_id TEXT,
  status TEXT NOT NULL DEFAULT 'calculated' CHECK(status IN ('calculated','approved','paid','cancelled')),
  UNIQUE(company_id, payroll_run_id, employment_id),
  FOREIGN KEY(company_id, payroll_run_id) REFERENCES payroll_runs_draft(company_id, payroll_run_id),
  FOREIGN KEY(employment_id, company_id) REFERENCES employments(employment_id, company_id),
  FOREIGN KEY(cost_center_id, company_id) REFERENCES cost_centers(cost_center_id, company_id)
);

CREATE TABLE IF NOT EXISTS erp_audit_draft (
  audit_id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  module_code TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  action_code TEXT NOT NULL,
  before_json TEXT,
  after_json TEXT,
  actor_id TEXT NOT NULL,
  happened_at TEXT NOT NULL,
  reason TEXT,
  FOREIGN KEY(company_id) REFERENCES companies(company_id)
);

CREATE INDEX IF NOT EXISTS idx_journal_entries_company_date_draft
  ON journal_entries_draft(company_id, journal_date, status);
CREATE INDEX IF NOT EXISTS idx_journal_lines_account_draft
  ON journal_lines_draft(company_id, account_id, journal_id);
CREATE INDEX IF NOT EXISTS idx_stock_ledger_item_wh_date_draft
  ON stock_ledger_draft(company_id, item_id, warehouse_id, movement_date);
CREATE INDEX IF NOT EXISTS idx_assets_company_status_draft
  ON fixed_assets_draft(company_id, status);
CREATE INDEX IF NOT EXISTS idx_attendance_company_date_draft
  ON attendance_records_draft(company_id, work_date);
