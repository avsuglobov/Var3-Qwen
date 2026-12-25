-- W-4-003: bind AI credit reservation idempotency to its accounting period.
-- Additive, nullable by design: historical rows remain untouched and runtime rejects
-- replay when period_key is NULL. Apply only to disposable acceptance databases until
-- a separately approved shared-environment migration plan exists.
ALTER TABLE saas_ai_usage_reservations
  ADD COLUMN IF NOT EXISTS period_key TEXT;
