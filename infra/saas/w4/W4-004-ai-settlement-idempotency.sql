-- W4-004: persist the original settlement idempotency identity.
-- Additive and nullable for historical rows; legacy settled rows remain untouched.
-- Apply only to disposable acceptance databases until a shared-environment
-- migration plan is separately approved.
ALTER TABLE saas_ai_usage_reservations
  ADD COLUMN IF NOT EXISTS settlement_idempotency_key TEXT;
