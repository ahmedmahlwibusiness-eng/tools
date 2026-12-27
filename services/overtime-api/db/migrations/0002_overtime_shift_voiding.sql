ALTER TABLE overtime_shifts
  ADD COLUMN voided_at TIMESTAMPTZ,
  ADD COLUMN voided_by UUID REFERENCES users(user_id),
  ADD COLUMN void_reason TEXT,
  ADD CONSTRAINT overtime_shift_void_fields_check CHECK (
    (voided_at IS NULL AND voided_by IS NULL AND void_reason IS NULL) OR
    (voided_at IS NOT NULL AND voided_by IS NOT NULL AND length(trim(void_reason)) > 0)
  );

CREATE OR REPLACE FUNCTION set_shift_reservation_from_batch() RETURNS TRIGGER AS $$
DECLARE current_status TEXT;
BEGIN
  SELECT status INTO current_status FROM overtime_batches WHERE batch_id = NEW.batch_id;
  NEW.is_reserved := current_status IN ('pending_admin','pending_audit','approved_for_print','paid')
                    AND NEW.voided_at IS NULL;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION sync_batch_shift_reservations() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    UPDATE overtime_shifts
      SET is_reserved = NEW.status IN ('pending_admin','pending_audit','approved_for_print','paid')
                        AND voided_at IS NULL,
          updated_at = now()
      WHERE batch_id = NEW.batch_id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION guard_overtime_shift_void() RETURNS TRIGGER AS $$
DECLARE current_status TEXT;
BEGIN
  IF OLD.voided_at IS NOT NULL AND NEW.voided_at IS DISTINCT FROM OLD.voided_at THEN
    RAISE EXCEPTION 'Voided overtime shifts cannot be restored' USING ERRCODE = '55000';
  END IF;
  IF OLD.voided_at IS NULL AND NEW.voided_at IS NOT NULL THEN
    SELECT status INTO current_status FROM overtime_batches WHERE batch_id = OLD.batch_id;
    IF current_status NOT IN ('draft','returned_for_edit') THEN
      RAISE EXCEPTION 'Only editable overtime batches can void shifts' USING ERRCODE = '55000';
    END IF;
    IF NEW.voided_by IS NULL OR length(trim(COALESCE(NEW.void_reason,''))) = 0 THEN
      RAISE EXCEPTION 'Void actor and reason are required' USING ERRCODE = '23514';
    END IF;
    NEW.is_reserved := FALSE;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER overtime_shift_void_guard
BEFORE UPDATE OF voided_at,voided_by,void_reason ON overtime_shifts
FOR EACH ROW EXECUTE FUNCTION guard_overtime_shift_void();