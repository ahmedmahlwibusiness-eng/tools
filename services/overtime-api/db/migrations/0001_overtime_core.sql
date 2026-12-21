CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE TABLE companies (
 company_id UUID PRIMARY KEY DEFAULT gen_random_uuid(), code TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
 time_zone TEXT NOT NULL DEFAULT 'Asia/Aden', default_currency CHAR(3) NOT NULL DEFAULT 'YER',
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(), CHECK(length(trim(name))>0)
);
CREATE TABLE departments (
 department_id UUID PRIMARY KEY DEFAULT gen_random_uuid(), company_id UUID NOT NULL REFERENCES companies(company_id) ON DELETE CASCADE,
 code TEXT NOT NULL, name TEXT NOT NULL, is_active BOOLEAN NOT NULL DEFAULT TRUE, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 UNIQUE(company_id,code), UNIQUE(department_id,company_id), CHECK(length(trim(name))>0)
);
CREATE INDEX departments_company_idx ON departments(company_id,is_active,name);
CREATE TABLE employees (
 employee_id UUID PRIMARY KEY DEFAULT gen_random_uuid(), company_id UUID NOT NULL REFERENCES companies(company_id) ON DELETE CASCADE,
 department_id UUID NOT NULL, employee_no TEXT NOT NULL, full_name TEXT NOT NULL, job_title TEXT NOT NULL DEFAULT '',
 cost_center_code TEXT, hourly_rate NUMERIC(14,4) NOT NULL CHECK(hourly_rate>=0), currency_code CHAR(3) NOT NULL DEFAULT 'YER',
 is_active BOOLEAN NOT NULL DEFAULT TRUE, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 UNIQUE(company_id,employee_no), UNIQUE(employee_id,company_id),
 FOREIGN KEY(department_id,company_id) REFERENCES departments(department_id,company_id), CHECK(length(trim(full_name))>0)
);
CREATE INDEX employees_department_idx ON employees(company_id,department_id,is_active,full_name);
CREATE TABLE employee_department_history (
 history_id UUID PRIMARY KEY DEFAULT gen_random_uuid(), employee_id UUID NOT NULL, company_id UUID NOT NULL, department_id UUID NOT NULL,
 valid_from DATE NOT NULL, valid_to DATE, changed_by UUID, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 FOREIGN KEY(employee_id,company_id) REFERENCES employees(employee_id,company_id),
 FOREIGN KEY(department_id,company_id) REFERENCES departments(department_id,company_id),
 CHECK(valid_to IS NULL OR valid_to>=valid_from),
 EXCLUDE USING gist(employee_id WITH =,daterange(valid_from,COALESCE(valid_to,'infinity'::date),'[]') WITH &&)
);
CREATE TABLE users (
 user_id UUID PRIMARY KEY DEFAULT gen_random_uuid(), company_id UUID NOT NULL REFERENCES companies(company_id) ON DELETE CASCADE,
 department_id UUID, username TEXT NOT NULL UNIQUE, full_name TEXT NOT NULL, password_hash TEXT NOT NULL,
 role TEXT NOT NULL CHECK(role IN ('department_head','admin_affairs','auditor','system_admin')),
 is_active BOOLEAN NOT NULL DEFAULT TRUE, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 FOREIGN KEY(department_id,company_id) REFERENCES departments(department_id,company_id),
 CHECK(role<>'department_head' OR department_id IS NOT NULL)
);
CREATE INDEX users_scope_idx ON users(company_id,department_id,role,is_active);
CREATE TABLE overtime_settings (
 settings_id UUID PRIMARY KEY DEFAULT gen_random_uuid(), company_id UUID NOT NULL REFERENCES companies(company_id) ON DELETE CASCADE,
 version_no INTEGER NOT NULL, effective_from DATE NOT NULL,
 regular_multiplier NUMERIC(5,2) NOT NULL DEFAULT 1.50 CHECK(regular_multiplier BETWEEN 1.00 AND 5.00),
 friday_multiplier NUMERIC(5,2) NOT NULL DEFAULT 2.00 CHECK(friday_multiplier BETWEEN 1.00 AND 5.00),
 holiday_multiplier NUMERIC(5,2) NOT NULL DEFAULT 2.00 CHECK(holiday_multiplier BETWEEN 1.00 AND 5.00),
 max_daily_hours NUMERIC(6,2), max_weekly_hours NUMERIC(6,2), max_monthly_hours NUMERIC(7,2),
 max_shift_hours NUMERIC(6,2) NOT NULL DEFAULT 12 CHECK(max_shift_hours BETWEEN 1 AND 24),
 min_rest_hours NUMERIC(6,2) NOT NULL DEFAULT 0 CHECK(min_rest_hours BETWEEN 0 AND 48),
 require_preapproval BOOLEAN NOT NULL DEFAULT FALSE, is_active BOOLEAN NOT NULL DEFAULT TRUE,
 reason TEXT NOT NULL, created_by UUID REFERENCES users(user_id), created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 UNIQUE(company_id,version_no), UNIQUE(company_id,effective_from),
 CHECK(max_daily_hours IS NULL OR max_daily_hours>0), CHECK(max_weekly_hours IS NULL OR max_weekly_hours>0),
 CHECK(max_monthly_hours IS NULL OR max_monthly_hours>0)
);
CREATE INDEX overtime_settings_effective_idx ON overtime_settings(company_id,effective_from DESC);
CREATE TABLE holidays (
 holiday_id UUID PRIMARY KEY DEFAULT gen_random_uuid(), company_id UUID NOT NULL REFERENCES companies(company_id) ON DELETE CASCADE,
 department_id UUID, name TEXT NOT NULL, start_date DATE NOT NULL, end_date DATE NOT NULL,
 is_active BOOLEAN NOT NULL DEFAULT TRUE, notes TEXT, created_by UUID REFERENCES users(user_id), created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 FOREIGN KEY(department_id,company_id) REFERENCES departments(department_id,company_id),
 CHECK(end_date>=start_date), CHECK(length(trim(name))>0)
);
CREATE INDEX holidays_company_dates_idx ON holidays(company_id,start_date,end_date) WHERE is_active=TRUE;
CREATE TABLE overtime_batches (
 batch_id UUID PRIMARY KEY DEFAULT gen_random_uuid(), batch_no BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE,
 company_id UUID NOT NULL REFERENCES companies(company_id) ON DELETE CASCADE, department_id UUID NOT NULL,
 period_type TEXT NOT NULL CHECK(period_type IN ('daily','weekly','monthly','custom')),
 from_date DATE NOT NULL, to_date DATE NOT NULL,
 status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','pending_admin','pending_audit','returned_for_edit','approved_for_print','rejected','paid')),
 purpose TEXT, created_by UUID NOT NULL REFERENCES users(user_id), submitted_at TIMESTAMPTZ,
 admin_approved_at TIMESTAMPTZ,audit_approved_at TIMESTAMPTZ,returned_at TIMESTAMPTZ,paid_at TIMESTAMPTZ,rejected_at TIMESTAMPTZ,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 FOREIGN KEY(department_id,company_id) REFERENCES departments(department_id,company_id),CHECK(to_date>=from_date)
);
CREATE INDEX overtime_batches_scope_idx ON overtime_batches(company_id,department_id,status,from_date DESC);
CREATE TABLE overtime_shifts (
 shift_id UUID PRIMARY KEY DEFAULT gen_random_uuid(), batch_id UUID NOT NULL REFERENCES overtime_batches(batch_id) ON DELETE CASCADE,
 company_id UUID NOT NULL REFERENCES companies(company_id) ON DELETE CASCADE, department_id UUID NOT NULL, employee_id UUID NOT NULL,
 started_at TIMESTAMPTZ NOT NULL,ended_at TIMESTAMPTZ NOT NULL,time_zone_snapshot TEXT NOT NULL,purpose TEXT NOT NULL,notes TEXT,
 hourly_rate_snapshot NUMERIC(14,4) NOT NULL CHECK(hourly_rate_snapshot>=0),currency_code CHAR(3) NOT NULL,
 multiplier_override NUMERIC(5,2) CHECK(multiplier_override IS NULL OR multiplier_override BETWEEN 1.00 AND 5.00),
 override_reason TEXT,override_by UUID REFERENCES users(user_id),is_reserved BOOLEAN NOT NULL DEFAULT FALSE,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 FOREIGN KEY(department_id,company_id) REFERENCES departments(department_id,company_id),
 FOREIGN KEY(employee_id,company_id) REFERENCES employees(employee_id,company_id),
 CHECK(ended_at>started_at),CHECK(length(trim(purpose))>0),
 CHECK((multiplier_override IS NULL AND override_reason IS NULL AND override_by IS NULL) OR
       (multiplier_override IS NOT NULL AND length(trim(override_reason))>0 AND override_by IS NOT NULL))
);
CREATE INDEX overtime_shifts_batch_idx ON overtime_shifts(batch_id,started_at);
CREATE INDEX overtime_shifts_employee_idx ON overtime_shifts(employee_id,started_at,ended_at);
ALTER TABLE overtime_shifts ADD CONSTRAINT overtime_employee_time_no_overlap
 EXCLUDE USING gist(employee_id WITH =,tstzrange(started_at,ended_at,'[)') WITH &&) WHERE(is_reserved=TRUE);
CREATE TABLE overtime_segments (
 segment_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),shift_id UUID NOT NULL REFERENCES overtime_shifts(shift_id) ON DELETE CASCADE,
 settings_id UUID REFERENCES overtime_settings(settings_id),work_date DATE NOT NULL,started_at TIMESTAMPTZ NOT NULL,ended_at TIMESTAMPTZ NOT NULL,
 raw_hours NUMERIC(10,4) NOT NULL CHECK(raw_hours>0),day_type TEXT NOT NULL CHECK(day_type IN ('regular','friday','holiday')),
 multiplier_snapshot NUMERIC(5,2) NOT NULL CHECK(multiplier_snapshot BETWEEN 1.00 AND 5.00),
 equivalent_hours NUMERIC(10,4) NOT NULL CHECK(equivalent_hours>0),hourly_rate_snapshot NUMERIC(14,4) NOT NULL CHECK(hourly_rate_snapshot>=0),
 overtime_amount NUMERIC(14,2) NOT NULL CHECK(overtime_amount>=0),currency_code CHAR(3) NOT NULL,override_reason TEXT,
 override_by UUID REFERENCES users(user_id),created_at TIMESTAMPTZ NOT NULL DEFAULT now(),CHECK(ended_at>started_at)
);
CREATE INDEX overtime_segments_shift_idx ON overtime_segments(shift_id,work_date);
CREATE INDEX overtime_segments_work_date_idx ON overtime_segments(work_date,day_type);
CREATE TABLE overtime_requests (
 request_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),company_id UUID NOT NULL REFERENCES companies(company_id) ON DELETE CASCADE,
 department_id UUID NOT NULL,employee_id UUID NOT NULL,requested_start TIMESTAMPTZ NOT NULL,requested_end TIMESTAMPTZ NOT NULL,
 purpose TEXT NOT NULL,justification TEXT NOT NULL,estimated_hours NUMERIC(10,4) NOT NULL CHECK(estimated_hours>0),
 estimated_amount NUMERIC(14,2),status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','cancelled','consumed')),
 requested_by UUID NOT NULL REFERENCES users(user_id),reviewed_by UUID REFERENCES users(user_id),review_reason TEXT,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),reviewed_at TIMESTAMPTZ,
 FOREIGN KEY(department_id,company_id) REFERENCES departments(department_id,company_id),
 FOREIGN KEY(employee_id,company_id) REFERENCES employees(employee_id,company_id),
 CHECK(requested_end>requested_start),CHECK(length(trim(purpose))>0),CHECK(length(trim(justification))>0)
);
CREATE TABLE payment_records (
 payment_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),batch_id UUID NOT NULL REFERENCES overtime_batches(batch_id),
 payment_reference TEXT NOT NULL UNIQUE,amount NUMERIC(14,2) NOT NULL CHECK(amount>=0),currency_code CHAR(3) NOT NULL,
 paid_at TIMESTAMPTZ NOT NULL DEFAULT now(),paid_by UUID NOT NULL REFERENCES users(user_id),notes TEXT,
 UNIQUE(batch_id,currency_code)
);
CREATE TABLE approval_logs (
 log_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),company_id UUID NOT NULL REFERENCES companies(company_id) ON DELETE CASCADE,
 batch_id UUID REFERENCES overtime_batches(batch_id),shift_id UUID REFERENCES overtime_shifts(shift_id),actor_id UUID REFERENCES users(user_id),
 actor_role TEXT NOT NULL,action TEXT NOT NULL,old_value JSONB,new_value JSONB,reason TEXT,request_ip INET,created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX approval_logs_batch_time_idx ON approval_logs(batch_id,created_at);
CREATE INDEX approval_logs_actor_time_idx ON approval_logs(actor_id,created_at);
CREATE OR REPLACE FUNCTION set_shift_reservation_from_batch() RETURNS TRIGGER AS $$
DECLARE current_status TEXT;
BEGIN SELECT status INTO current_status FROM overtime_batches WHERE batch_id=NEW.batch_id;
 NEW.is_reserved:=current_status IN ('pending_admin','pending_audit','approved_for_print','paid');RETURN NEW;END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER overtime_shift_reservation_insert BEFORE INSERT OR UPDATE OF batch_id,is_reserved ON overtime_shifts
FOR EACH ROW EXECUTE FUNCTION set_shift_reservation_from_batch();
CREATE OR REPLACE FUNCTION sync_batch_shift_reservations() RETURNS TRIGGER AS $$
BEGIN IF NEW.status IS DISTINCT FROM OLD.status THEN
 UPDATE overtime_shifts SET is_reserved=NEW.status IN ('pending_admin','pending_audit','approved_for_print','paid'),updated_at=now()
 WHERE batch_id=NEW.batch_id;END IF;RETURN NEW;END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER overtime_batch_reservation_sync AFTER UPDATE OF status ON overtime_batches
FOR EACH ROW EXECUTE FUNCTION sync_batch_shift_reservations();
CREATE OR REPLACE FUNCTION enforce_overtime_batch_state() RETURNS TRIGGER AS $$
BEGIN IF NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW;END IF;
 IF NOT ((OLD.status IN ('draft','returned_for_edit') AND NEW.status='pending_admin') OR
 (OLD.status='pending_admin' AND NEW.status IN ('pending_audit','returned_for_edit','rejected')) OR
 (OLD.status='pending_audit' AND NEW.status IN ('approved_for_print','returned_for_edit','rejected')) OR
 (OLD.status='approved_for_print' AND NEW.status='paid')) THEN
 RAISE EXCEPTION 'Invalid overtime batch state transition: % -> %',OLD.status,NEW.status USING ERRCODE='23514';END IF;RETURN NEW;END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER overtime_batch_state_guard BEFORE UPDATE OF status ON overtime_batches
FOR EACH ROW EXECUTE FUNCTION enforce_overtime_batch_state();
CREATE OR REPLACE FUNCTION prevent_approved_segment_mutation() RETURNS TRIGGER AS $$
DECLARE current_status TEXT;DECLARE current_shift UUID;
BEGIN current_shift:=CASE WHEN TG_OP='DELETE' THEN OLD.shift_id ELSE NEW.shift_id END;
 SELECT b.status INTO current_status FROM overtime_batches b JOIN overtime_shifts s ON s.batch_id=b.batch_id WHERE s.shift_id=current_shift;
 IF current_status IN ('pending_audit','approved_for_print','paid') THEN RAISE EXCEPTION 'Reviewed or approved overtime segments are immutable' USING ERRCODE='55000';END IF;
 IF TG_OP='DELETE' THEN RETURN OLD;ELSE RETURN NEW;END IF;END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER overtime_segments_immutable BEFORE UPDATE OR DELETE ON overtime_segments
FOR EACH ROW EXECUTE FUNCTION prevent_approved_segment_mutation();
CREATE OR REPLACE FUNCTION prevent_approved_shift_mutation() RETURNS TRIGGER AS $$
DECLARE current_status TEXT;
BEGIN SELECT status INTO current_status FROM overtime_batches WHERE batch_id=OLD.batch_id;
 IF current_status IN ('approved_for_print','paid') AND (
 NEW.employee_id IS DISTINCT FROM OLD.employee_id OR NEW.started_at IS DISTINCT FROM OLD.started_at OR
 NEW.ended_at IS DISTINCT FROM OLD.ended_at OR NEW.purpose IS DISTINCT FROM OLD.purpose OR
 NEW.hourly_rate_snapshot IS DISTINCT FROM OLD.hourly_rate_snapshot OR NEW.currency_code IS DISTINCT FROM OLD.currency_code OR
 NEW.multiplier_override IS DISTINCT FROM OLD.multiplier_override OR NEW.override_reason IS DISTINCT FROM OLD.override_reason
 ) THEN RAISE EXCEPTION 'Approved overtime shifts are immutable' USING ERRCODE='55000';END IF;
 IF current_status IN ('pending_audit','approved_for_print','paid') AND (
 NEW.employee_id IS DISTINCT FROM OLD.employee_id OR NEW.started_at IS DISTINCT FROM OLD.started_at OR
 NEW.ended_at IS DISTINCT FROM OLD.ended_at OR NEW.purpose IS DISTINCT FROM OLD.purpose OR
 NEW.hourly_rate_snapshot IS DISTINCT FROM OLD.hourly_rate_snapshot OR NEW.currency_code IS DISTINCT FROM OLD.currency_code
 ) THEN RAISE EXCEPTION 'Reviewed overtime shifts are immutable' USING ERRCODE='55000';END IF;
 RETURN NEW;END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER overtime_shifts_immutable BEFORE UPDATE ON overtime_shifts
FOR EACH ROW EXECUTE FUNCTION prevent_approved_shift_mutation();
CREATE OR REPLACE FUNCTION prevent_settings_mutation() RETURNS TRIGGER AS $$
BEGIN RAISE EXCEPTION 'Overtime policy versions are immutable; create a new version' USING ERRCODE='55000';END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER overtime_settings_no_update BEFORE UPDATE OR DELETE ON overtime_settings
FOR EACH ROW EXECUTE FUNCTION prevent_settings_mutation();
CREATE OR REPLACE FUNCTION prevent_approval_log_mutation() RETURNS TRIGGER AS $$
BEGIN RAISE EXCEPTION 'Approval audit log is append-only' USING ERRCODE='55000';END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER approval_logs_no_update BEFORE UPDATE OR DELETE ON approval_logs
FOR EACH ROW EXECUTE FUNCTION prevent_approval_log_mutation();
CREATE OR REPLACE FUNCTION prevent_payment_mutation() RETURNS TRIGGER AS $$
BEGIN RAISE EXCEPTION 'Payment records are immutable; record a separate adjustment' USING ERRCODE='55000';END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER payment_records_no_update BEFORE UPDATE OR DELETE ON payment_records
FOR EACH ROW EXECUTE FUNCTION prevent_payment_mutation();