-- W4-004: persist the original settlement idempotency identity.
-- Additive and nullable for historical rows; legacy settled rows remain untouched.
-- Apply only to disposable acceptance databases until a shared-environment
-- migration plan is separately approved.
ALTER TABLE saas_ai_usage_reservations
  ADD COLUMN IF NOT EXISTS settlement_idempotency_key TEXT;

-- Preserve historical settled rows, but require identity on every new
-- reserved -> settled transition at the database boundary as well.
CREATE OR REPLACE FUNCTION saas_guard_ai_reservation_transition()
RETURNS trigger LANGUAGE plpgsql AS $w4_ai_reservation_guard$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'AI usage reservations are retained' USING ERRCODE = '55000';
  END IF;
  IF ROW(NEW.id, NEW.tenant_id, NEW.user_id, NEW.category, NEW.operation_id, NEW.estimated_credits, NEW.expires_at, NEW.created_at)
     IS DISTINCT FROM
     ROW(OLD.id, OLD.tenant_id, OLD.user_id, OLD.category, OLD.operation_id, OLD.estimated_credits, OLD.expires_at, OLD.created_at)
  THEN
    RAISE EXCEPTION 'AI usage reservation identity is immutable' USING ERRCODE = '55000';
  END IF;
  IF OLD.status <> 'reserved' OR NEW.status NOT IN ('settled', 'released', 'expired') THEN
    RAISE EXCEPTION 'invalid AI usage reservation transition' USING ERRCODE = '55000';
  END IF;
  IF NEW.status = 'settled' AND NEW.settlement_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'AI settlement idempotency identity is required' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$w4_ai_reservation_guard$;
