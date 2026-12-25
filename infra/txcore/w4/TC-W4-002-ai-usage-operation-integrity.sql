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
