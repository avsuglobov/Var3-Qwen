-- TC-W4-002 — AI usage reservation / Transaction Core operation identity bridge.
-- Additive extension only. Do NOT edit immutable TC-0101..TC-0108 or the v1.5.1
-- reference slice. This extension is applied only to disposable PG16/PG17
-- acceptance clusters by .github/workflows/w4-txcore-postgres.yml.
-- Staging/production application requires a separate owner-approved migration plan.
--
-- Compatibility contract:
--   * historical reservations/ledger rows keep NULL tc_operation_id;
--   * historical unreserved charge rows are not rewritten or reclassified;
--   * every NEW charge row must carry a TC operation and a matching reservation;
--   * diagnostic provider probes remain raw telemetry, not charge ledger rows;
--   * corrections/releases remain append-only adjustment entries and may be
--     unreserved where the existing v1.5.1 contract permits that.
--
-- Identity chain:
--   operations(operation_id, tenant_id, workspace_id)
--       <- usage_reservations(tc_operation_id, tenant_id, workspace_id)
--       <- ai_usage_ledger(tc_operation_id, reservation_id, ai_operation_id, tenant_id)
--
-- The nullable bridge columns preserve existing data. NOT VALID CHECK/FK
-- constraints enforce all new writes while avoiding an unapproved historical
-- data rewrite. FKs are validated because NULL legacy bridge values are exempt
-- under MATCH SIMPLE and non-NULL references must already resolve.

ALTER TABLE app.operations
  ADD CONSTRAINT operations_tenant_workspace_operation_uk
  UNIQUE (tenant_id, workspace_id, operation_id);

ALTER TABLE app.usage_reservations
  ADD COLUMN tc_operation_id uuid;

ALTER TABLE app.ai_usage_ledger
  ADD COLUMN tc_operation_id uuid;

ALTER TABLE app.usage_reservations
  ADD CONSTRAINT reservations_tc_operation_scope_ck
  CHECK (tc_operation_id IS NULL OR workspace_id IS NOT NULL) NOT VALID;

-- A reservation may be linked only to a TC operation that has entered TX-2
-- (executing) or has already committed. Once linked, both operation IDs are
-- immutable on the reservation. The trigger runs as invoker, so aiws_app sees
-- only the operation row admitted by its existing Tenant/Workspace RLS policy.
CREATE OR REPLACE FUNCTION app.fn_guard_reservation_tc_operation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = app, pg_temp
AS $guard$
DECLARE
  v_status text;
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.tc_operation_id IS NOT NULL
     AND (
       NEW.tc_operation_id IS DISTINCT FROM OLD.tc_operation_id
       OR NEW.ai_operation_id IS DISTINCT FROM OLD.ai_operation_id
     ) THEN
    RAISE EXCEPTION 'linked AI reservation operation identity is immutable'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.tc_operation_id IS NOT NULL THEN
    SELECT o.status INTO v_status
      FROM app.operations o
     WHERE o.operation_id = NEW.tc_operation_id
       AND o.tenant_id = NEW.tenant_id
       AND o.workspace_id = NEW.workspace_id;
    IF NOT FOUND OR v_status NOT IN ('executing', 'committed') THEN
      RAISE EXCEPTION 'AI reservation must reference an executing or committed TC operation'
        USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$guard$;
ALTER FUNCTION app.fn_guard_reservation_tc_operation() OWNER TO aiws_migrator;
REVOKE ALL ON FUNCTION app.fn_guard_reservation_tc_operation() FROM PUBLIC;

DROP TRIGGER IF EXISTS reservation_tc_operation_guard ON app.usage_reservations;
CREATE TRIGGER reservation_tc_operation_guard
  BEFORE INSERT OR UPDATE OF tc_operation_id, ai_operation_id
  ON app.usage_reservations
  FOR EACH ROW EXECUTE FUNCTION app.fn_guard_reservation_tc_operation();

ALTER TABLE app.usage_reservations
  ADD CONSTRAINT reservations_tc_operation_fk
  FOREIGN KEY (tenant_id, workspace_id, tc_operation_id)
  REFERENCES app.operations (tenant_id, workspace_id, operation_id)
  ON DELETE RESTRICT NOT VALID;

ALTER TABLE app.usage_reservations
  ADD CONSTRAINT reservations_identity_ai_tc_uk
  UNIQUE (tenant_id, id, ai_operation_id, tc_operation_id);

CREATE UNIQUE INDEX reservations_tc_operation_id_uk
  ON app.usage_reservations (tc_operation_id)
  WHERE tc_operation_id IS NOT NULL;

ALTER TABLE app.ai_usage_ledger
  ADD CONSTRAINT ledger_charge_reservation_required_ck
  CHECK (
    direction <> 'charge'
    OR (reservation_id IS NOT NULL AND tc_operation_id IS NOT NULL)
  ) NOT VALID;

ALTER TABLE app.ai_usage_ledger
  ADD CONSTRAINT ledger_tc_operation_requires_reservation_ck
  CHECK (tc_operation_id IS NULL OR reservation_id IS NOT NULL) NOT VALID;

ALTER TABLE app.ai_usage_ledger
  ADD CONSTRAINT ledger_reservation_operation_identity_fk
  FOREIGN KEY (tenant_id, reservation_id, ai_operation_id, tc_operation_id)
  REFERENCES app.usage_reservations
    (tenant_id, id, ai_operation_id, tc_operation_id)
  ON DELETE RESTRICT NOT VALID;

CREATE UNIQUE INDEX ai_usage_ledger_tc_charge_uk
  ON app.ai_usage_ledger (tc_operation_id)
  WHERE direction = 'charge' AND tc_operation_id IS NOT NULL;

-- Validate the FK bridges. Historical rows with NULL tc_operation_id are
-- intentionally retained; all populated links must be correct.
ALTER TABLE app.usage_reservations
  VALIDATE CONSTRAINT reservations_tc_operation_fk;

ALTER TABLE app.ai_usage_ledger
  VALIDATE CONSTRAINT ledger_reservation_operation_identity_fk;

-- CHECK constraints marked NOT VALID still apply to every new INSERT/UPDATE.
-- They are intentionally not validated until an approved legacy-data review.
