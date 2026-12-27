CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE SCHEMA IF NOT EXISTS overtime;

CREATE TABLE IF NOT EXISTS overtime.company_profile (
  profile_id SMALLINT PRIMARY KEY DEFAULT 1 CHECK(profile_id=1),
  company_name TEXT NOT NULL DEFAULT 'الشركة',
  currency_code CHAR(3) NOT NULL DEFAULT 'YER',
  time_zone TEXT NOT NULL DEFAULT 'Asia/Aden',
  logo_data TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by UUID REFERENCES public.tc_users(user_id)
);
INSERT INTO overtime.company_profile(profile_id) VALUES(1) ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS overtime.departments (
  department_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK(length(trim(name)) > 0)
);

CREATE TABLE IF NOT EXISTS overtime.user_roles (
  user_id UUID PRIMARY KEY REFERENCES public.tc_users(user_id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK(role IN ('department_head','admin_affairs','auditor','system_admin')),
  department_id UUID REFERENCES overtime.departments(department_id),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  assigned_by UUID REFERENCES public.tc_users(user_id),
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK(role <> 'department_head' OR department_id IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS overtime_user_roles_scope_idx ON overtime.user_roles(role,department_id,is_active);

CREATE TABLE IF NOT EXISTS overtime.employees (
  employee_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_no TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  job_title TEXT NOT NULL DEFAULT '',
  department_id UUID NOT NULL REFERENCES overtime.departments(department_id),
  cost_center TEXT,
  hourly_rate NUMERIC(14,4) NOT NULL CHECK(hourly_rate >= 0),
  currency_code CHAR(3) NOT NULL DEFAULT 'YER',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK(length(trim(full_name)) > 0)
);
CREATE INDEX IF NOT EXISTS overtime_employees_department_idx ON overtime.employees(department_id,is_active,full_name);

CREATE TABLE IF NOT EXISTS overtime.settings (
  settings_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  version_no INTEGER NOT NULL UNIQUE,
  effective_from DATE NOT NULL UNIQUE,
  regular_multiplier NUMERIC(5,2) NOT NULL DEFAULT 1.50 CHECK(regular_multiplier BETWEEN 1.00 AND 5.00),
  friday_multiplier NUMERIC(5,2) NOT NULL DEFAULT 2.00 CHECK(friday_multiplier BETWEEN 1.00 AND 5.00),
  holiday_multiplier NUMERIC(5,2) NOT NULL DEFAULT 2.00 CHECK(holiday_multiplier BETWEEN 1.00 AND 5.00),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  reason TEXT NOT NULL,
  created_by UUID REFERENCES public.tc_users(user_id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS overtime_settings_effective_idx ON overtime.settings(effective_from);

CREATE TABLE IF NOT EXISTS overtime.holidays (
  holiday_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  department_id UUID REFERENCES overtime.departments(department_id),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  notes TEXT,
  created_by UUID REFERENCES public.tc_users(user_id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK(end_date >= start_date),
  CHECK(length(trim(name)) > 0)
);
CREATE INDEX IF NOT EXISTS overtime_holidays_dates_idx ON overtime.holidays(start_date,end_date) WHERE is_active=TRUE;

CREATE TABLE IF NOT EXISTS overtime.batches (
  batch_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_no BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE,
  department_id UUID NOT NULL REFERENCES overtime.departments(department_id),
  period_type TEXT NOT NULL CHECK(period_type IN ('daily','weekly','monthly','custom')),
  from_date DATE NOT NULL,
  to_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','pending_admin','pending_audit','returned_for_edit','approved_for_print','rejected','paid')),
  purpose TEXT,
  created_by UUID NOT NULL REFERENCES public.tc_users(user_id),
  submitted_at TIMESTAMPTZ,
  admin_approved_at TIMESTAMPTZ,
  audit_approved_at TIMESTAMPTZ,
  returned_at TIMESTAMPTZ,
  rejected_at TIMESTAMPTZ,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK(to_date >= from_date)
);
CREATE INDEX IF NOT EXISTS overtime_batches_status_idx ON overtime.batches(status,created_at DESC);

CREATE TABLE IF NOT EXISTS overtime.shifts (
  shift_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id UUID NOT NULL REFERENCES overtime.batches(batch_id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES overtime.employees(employee_id),
  started_at TIMESTAMPTZ NOT NULL,
  ended_at TIMESTAMPTZ NOT NULL,
  work_date_range DATERANGE NOT NULL,
  time_zone_snapshot TEXT NOT NULL,
  purpose TEXT NOT NULL,
  notes TEXT,
  hourly_rate_snapshot NUMERIC(14,4) NOT NULL CHECK(hourly_rate_snapshot >= 0),
  currency_code CHAR(3) NOT NULL,
  multiplier_override NUMERIC(5,2) CHECK(multiplier_override IS NULL OR multiplier_override BETWEEN 1.00 AND 5.00),
  override_reason TEXT,
  override_by UUID REFERENCES public.tc_users(user_id),
  is_reserved BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK(ended_at > started_at),
  CHECK(length(trim(purpose)) > 0),
  CHECK((multiplier_override IS NULL AND override_reason IS NULL AND override_by IS NULL)
     OR (multiplier_override IS NOT NULL AND length(trim(override_reason)) > 0 AND override_by IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS overtime_shifts_batch_idx ON overtime.shifts(batch_id,started_at);
CREATE INDEX IF NOT EXISTS overtime_shifts_employee_idx ON overtime.shifts(employee_id,started_at,ended_at);

ALTER TABLE overtime.shifts DROP CONSTRAINT IF EXISTS overtime_employee_time_no_overlap;
ALTER TABLE overtime.shifts
  ADD CONSTRAINT overtime_employee_time_no_overlap
  EXCLUDE USING gist (
    employee_id WITH =,
    tstzrange(started_at,ended_at,'[)') WITH &&
  ) WHERE (is_reserved=TRUE);

ALTER TABLE overtime.shifts DROP CONSTRAINT IF EXISTS overtime_employee_calendar_no_overlap;
ALTER TABLE overtime.shifts
  ADD CONSTRAINT overtime_employee_calendar_no_overlap
  EXCLUDE USING gist (employee_id WITH =, work_date_range WITH &&) WHERE (is_reserved=TRUE);

CREATE TABLE IF NOT EXISTS overtime.segments (
  segment_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shift_id UUID NOT NULL REFERENCES overtime.shifts(shift_id) ON DELETE CASCADE,
  settings_id UUID REFERENCES overtime.settings(settings_id),
  work_date DATE NOT NULL,
  started_at TIMESTAMPTZ NOT NULL,
  ended_at TIMESTAMPTZ NOT NULL,
  raw_hours NUMERIC(10,4) NOT NULL CHECK(raw_hours > 0),
  day_type TEXT NOT NULL CHECK(day_type IN ('regular','friday','holiday')),
  multiplier_snapshot NUMERIC(5,2) NOT NULL CHECK(multiplier_snapshot BETWEEN 1.00 AND 5.00),
  equivalent_hours NUMERIC(10,4) NOT NULL CHECK(equivalent_hours > 0),
  hourly_rate_snapshot NUMERIC(14,4) NOT NULL CHECK(hourly_rate_snapshot >= 0),
  overtime_amount NUMERIC(14,2) NOT NULL CHECK(overtime_amount >= 0),
  currency_code CHAR(3) NOT NULL,
  override_reason TEXT,
  override_by UUID REFERENCES public.tc_users(user_id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK(ended_at > started_at)
);
CREATE INDEX IF NOT EXISTS overtime_segments_shift_idx ON overtime.segments(shift_id,work_date);

CREATE TABLE IF NOT EXISTS overtime.payment_records (
  payment_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id UUID NOT NULL UNIQUE REFERENCES overtime.batches(batch_id),
  payment_reference TEXT NOT NULL UNIQUE,
  amount NUMERIC(14,2) NOT NULL CHECK(amount >= 0),
  currency_code CHAR(3) NOT NULL,
  paid_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  paid_by UUID NOT NULL REFERENCES public.tc_users(user_id),
  notes TEXT
);

CREATE TABLE IF NOT EXISTS overtime.approval_logs (
  log_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  batch_id UUID REFERENCES overtime.batches(batch_id),
  shift_id UUID REFERENCES overtime.shifts(shift_id),
  actor_id UUID REFERENCES public.tc_users(user_id),
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  old_value JSONB,
  new_value JSONB,
  reason TEXT,
  request_ip INET,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS overtime_approval_logs_batch_idx ON overtime.approval_logs(batch_id,created_at DESC);

CREATE TABLE IF NOT EXISTS overtime.requests (
  request_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES overtime.employees(employee_id),
  department_id UUID NOT NULL REFERENCES overtime.departments(department_id),
  requested_start TIMESTAMPTZ NOT NULL,
  requested_end TIMESTAMPTZ NOT NULL,
  purpose TEXT NOT NULL,
  justification TEXT NOT NULL,
  estimated_hours NUMERIC(10,4) NOT NULL CHECK(estimated_hours > 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','consumed','cancelled')),
  requested_by UUID NOT NULL REFERENCES public.tc_users(user_id),
  reviewed_by UUID REFERENCES public.tc_users(user_id),
  review_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_at TIMESTAMPTZ,
  CHECK(requested_end > requested_start),
  CHECK(length(trim(purpose)) > 0),
  CHECK(length(trim(justification)) > 0)
);

CREATE OR REPLACE FUNCTION overtime.prevent_log_mutation() RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Overtime audit logs are append-only' USING ERRCODE='55000';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS overtime_logs_no_update ON overtime.approval_logs;
CREATE TRIGGER overtime_logs_no_update
BEFORE UPDATE OR DELETE ON overtime.approval_logs
FOR EACH ROW EXECUTE FUNCTION overtime.prevent_log_mutation();

CREATE OR REPLACE FUNCTION overtime.prevent_paid_mutation() RETURNS TRIGGER AS $$
DECLARE
  current_status TEXT;
  target_shift UUID;
BEGIN
  target_shift := CASE WHEN TG_OP='DELETE' THEN OLD.shift_id ELSE NEW.shift_id END;
  SELECT b.status INTO current_status
    FROM overtime.batches b JOIN overtime.shifts s ON s.batch_id=b.batch_id
    WHERE s.shift_id=target_shift;
  IF current_status IN ('approved_for_print','paid') THEN
    RAISE EXCEPTION 'Approved overtime data is immutable' USING ERRCODE='55000';
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS overtime_segments_immutable ON overtime.segments;
CREATE TRIGGER overtime_segments_immutable
BEFORE INSERT OR UPDATE OR DELETE ON overtime.segments
FOR EACH ROW EXECUTE FUNCTION overtime.prevent_paid_mutation();

CREATE OR REPLACE FUNCTION overtime.prevent_approved_shift_update() RETURNS TRIGGER AS $$
DECLARE current_status TEXT;
BEGIN
  SELECT status INTO current_status FROM overtime.batches WHERE batch_id=OLD.batch_id;
  IF current_status IN ('approved_for_print','paid') THEN
    IF TG_OP='DELETE' THEN
      RAISE EXCEPTION 'Approved overtime shifts are immutable' USING ERRCODE='55000';
    END IF;
    IF NEW.employee_id IS DISTINCT FROM OLD.employee_id OR
      NEW.started_at IS DISTINCT FROM OLD.started_at OR
      NEW.ended_at IS DISTINCT FROM OLD.ended_at OR
      NEW.work_date_range IS DISTINCT FROM OLD.work_date_range OR
      NEW.purpose IS DISTINCT FROM OLD.purpose OR
      NEW.hourly_rate_snapshot IS DISTINCT FROM OLD.hourly_rate_snapshot OR
      NEW.currency_code IS DISTINCT FROM OLD.currency_code OR
      NEW.multiplier_override IS DISTINCT FROM OLD.multiplier_override OR
      NEW.override_reason IS DISTINCT FROM OLD.override_reason
    THEN
      RAISE EXCEPTION 'Approved overtime shifts are immutable' USING ERRCODE='55000';
    END IF;
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS overtime_shifts_immutable ON overtime.shifts;
CREATE TRIGGER overtime_shifts_immutable
BEFORE UPDATE OR DELETE ON overtime.shifts
FOR EACH ROW EXECUTE FUNCTION overtime.prevent_approved_shift_update();

INSERT INTO overtime.settings(version_no,effective_from,reason)
VALUES(1,'2000-01-01','السياسة الافتراضية الأولية')
ON CONFLICT(effective_from) DO NOTHING;

CREATE OR REPLACE FUNCTION overtime.sync_reservation() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    UPDATE overtime.shifts
      SET is_reserved = NEW.status IN ('pending_admin','pending_audit','approved_for_print','paid'), updated_at=now()
      WHERE batch_id=NEW.batch_id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS overtime_batch_reservation_sync ON overtime.batches;
CREATE TRIGGER overtime_batch_reservation_sync
AFTER UPDATE OF status ON overtime.batches
FOR EACH ROW EXECUTE FUNCTION overtime.sync_reservation();
