-- Disposable/reference implementation: TC entitlement inbox/projection.
-- Apply ONLY to a disposable database in the W-4 PG16/PG17 acceptance harness.
-- This does not alter TC-0108 or grant generic system-operation access.
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE SCHEMA IF NOT EXISTS app;

DO $roles$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='aiws_entitlement_owner') THEN
    CREATE ROLE aiws_entitlement_owner NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='aiws_entitlement_relay') THEN
    CREATE ROLE aiws_entitlement_relay LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
  END IF;
END
$roles$;

REVOKE ALL ON SCHEMA app FROM PUBLIC;
GRANT USAGE ON SCHEMA app TO aiws_entitlement_owner, aiws_entitlement_relay;
GRANT CREATE ON SCHEMA app TO aiws_entitlement_owner;

CREATE TABLE IF NOT EXISTS app.tenants (
  id uuid PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE IF NOT EXISTS app.entitlement_tenant_mappings (
  source_tenant_id uuid PRIMARY KEY,
  tc_tenant_id uuid NOT NULL UNIQUE REFERENCES app.tenants(id) ON DELETE RESTRICT,
  mapping_version bigint NOT NULL CHECK (mapping_version > 0),
  status text NOT NULL CHECK (status IN ('active','revoked')),
  evidence_digest text NOT NULL CHECK (evidence_digest ~ '^[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE IF NOT EXISTS app.entitlement_source_keys (
  key_id text PRIMARY KEY,
  secret bytea NOT NULL CHECK (octet_length(secret) >= 32),
  active boolean NOT NULL DEFAULT true
);
CREATE TABLE IF NOT EXISTS app.entitlement_emergency_keys (
  key_id text PRIMARY KEY,
  secret bytea NOT NULL CHECK (octet_length(secret) >= 32),
  active boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS app.ai_entitlement_event_receipts (
  event_id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES app.tenants(id) ON DELETE RESTRICT,
  source_tenant_id uuid NOT NULL,
  source_subscription_id uuid NOT NULL,
  aggregate_sequence bigint NOT NULL CHECK (aggregate_sequence > 0),
  event_type text NOT NULL,
  event_digest text NOT NULL CHECK (event_digest ~ '^[0-9a-f]{64}$'),
  receipt_id uuid NOT NULL UNIQUE,
  applied_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (source_subscription_id, aggregate_sequence)
);
CREATE TABLE IF NOT EXISTS app.ai_entitlement_consumer_state (
  source_subscription_id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES app.tenants(id) ON DELETE RESTRICT,
  source_tenant_id uuid NOT NULL,
  last_sequence bigint NOT NULL CHECK (last_sequence > 0),
  last_event_id uuid NOT NULL,
  last_event_digest text NOT NULL CHECK (last_event_digest ~ '^[0-9a-f]{64}$'),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE IF NOT EXISTS app.ai_entitlement_freshness_watermarks (
  tenant_id uuid PRIMARY KEY REFERENCES app.tenants(id) ON DELETE RESTRICT,
  last_watermark_sequence bigint NOT NULL CHECK (last_watermark_sequence > 0),
  last_confirmation_id uuid NOT NULL UNIQUE,
  last_confirmed_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE IF NOT EXISTS app.ai_entitlement_projection (
  tenant_id uuid PRIMARY KEY REFERENCES app.tenants(id) ON DELETE RESTRICT,
  source_tenant_id uuid NOT NULL,
  source_subscription_id uuid NOT NULL,
  active_generation bigint NOT NULL CHECK (active_generation > 0),
  plan_version_id uuid NOT NULL,
  plan_version_number integer NOT NULL CHECK (plan_version_number > 0),
  subscription_status text NOT NULL CHECK (subscription_status IN ('active','cancelled','revoked')),
  period_start timestamptz NOT NULL,
  period_end timestamptz NOT NULL CHECK (period_end > period_start),
  operation_allowlist jsonb NOT NULL CHECK (jsonb_typeof(operation_allowlist)='array'),
  model_allowlist jsonb NOT NULL CHECK (jsonb_typeof(model_allowlist)='array'),
  limits jsonb NOT NULL CHECK (jsonb_typeof(limits)='object'),
  plan_snapshot_digest text NOT NULL CHECK (plan_snapshot_digest ~ '^[0-9a-f]{64}
  source_aggregate_sequence bigint NOT NULL CHECK (source_aggregate_sequence > 0),
  source_event_id uuid NOT NULL,
  source_event_digest text NOT NULL CHECK (source_event_digest ~ '^[0-9a-f]{64}$'),
  source_occurred_at timestamptz NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  freshness_confirmed_at timestamptz,
  freshness_deadline timestamptz,
  revoked_at timestamptz,
  projection_version bigint NOT NULL DEFAULT 1 CHECK (projection_version > 0),
  CHECK ((freshness_confirmed_at IS NULL) = (freshness_deadline IS NULL)),
  CHECK (freshness_deadline IS NULL OR freshness_deadline <= freshness_confirmed_at + interval '60 seconds')
);
CREATE INDEX IF NOT EXISTS ai_entitlement_projection_admission_idx
  ON app.ai_entitlement_projection(subscription_status, freshness_deadline);
CREATE TABLE IF NOT EXISTS app.ai_entitlement_audit_events (
  audit_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES app.tenants(id) ON DELETE RESTRICT,
  source_event_id uuid NOT NULL,
  action text NOT NULL,
  event_digest text NOT NULL CHECK (event_digest ~ '^[0-9a-f]{64}
  quarantine_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES app.tenants(id) ON DELETE RESTRICT,
  event_id uuid,
  source_subscription_id uuid,
  aggregate_sequence bigint,
  reason_code text NOT NULL,
  event_digest text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS ai_entitlement_quarantine_tenant_idx
  ON app.ai_entitlement_quarantine(tenant_id, created_at DESC);
CREATE TABLE IF NOT EXISTS app.ai_entitlement_emergency_denials (
  tenant_id uuid PRIMARY KEY REFERENCES app.tenants(id) ON DELETE RESTRICT,
  source_tenant_id uuid NOT NULL,
  source_subscription_id uuid NOT NULL,
  revocation_generation bigint NOT NULL CHECK (revocation_generation > 0),
  event_id uuid NOT NULL UNIQUE,
  denied_at timestamptz NOT NULL,
  reason_code text NOT NULL,
  event_digest text NOT NULL CHECK (event_digest ~ '^[0-9a-f]{64}$')
);

CREATE OR REPLACE FUNCTION app.fn_reject_entitlement_history_mutation()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  RAISE EXCEPTION 'TC entitlement evidence is append-only' USING ERRCODE='55000';
END $$;
-- All projection-owned rows are FORCE-RLS protected. Only the NOLOGIN function
-- owner receives table DML; the LOGIN relay receives EXECUTE on narrow functions.
DO $rls$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'ai_entitlement_event_receipts','ai_entitlement_consumer_state',
    'ai_entitlement_projection','ai_entitlement_quarantine','ai_entitlement_freshness_watermarks',
    'ai_entitlement_audit_events','ai_entitlement_outbox_events',
    'ai_entitlement_emergency_denials'
  ] LOOP
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('ALTER TABLE app.%I FORCE ROW LEVEL SECURITY',t);
    EXECUTE format('DROP POLICY IF EXISTS entitlement_owner_scope ON app.%I',t);
    EXECUTE format(
      'CREATE POLICY entitlement_owner_scope ON app.%I TO aiws_entitlement_owner USING (tenant_id::text = current_setting(''app.entitlement_tenant'',true)) WITH CHECK (tenant_id::text = current_setting(''app.entitlement_tenant'',true))',
      t);
  END LOOP;
END
$rls$;

DO $history$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'ai_entitlement_event_receipts','ai_entitlement_quarantine',
    'ai_entitlement_audit_events','ai_entitlement_outbox_events'
  ] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS entitlement_evidence_immutable ON app.%I',t);
    EXECUTE format('CREATE TRIGGER entitlement_evidence_immutable BEFORE UPDATE OR DELETE ON app.%I FOR EACH ROW EXECUTE FUNCTION app.fn_reject_entitlement_history_mutation()',t);
  END LOOP;
END
$history$;

ALTER TABLE app.entitlement_source_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.entitlement_source_keys FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS entitlement_source_keys_owner ON app.entitlement_source_keys;
CREATE POLICY entitlement_source_keys_owner ON app.entitlement_source_keys
  TO aiws_entitlement_owner USING (true) WITH CHECK (true);
ALTER TABLE app.entitlement_emergency_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.entitlement_emergency_keys FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS entitlement_emergency_keys_owner ON app.entitlement_emergency_keys;
CREATE POLICY entitlement_emergency_keys_owner ON app.entitlement_emergency_keys
  TO aiws_entitlement_owner USING (true) WITH CHECK (true);

CREATE OR REPLACE FUNCTION app.fn_entitlement_quarantine(
  p_tenant uuid,p_event uuid,p_subscription uuid,p_seq bigint,p_reason text,p_digest text
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
BEGIN
  PERFORM set_config('app.entitlement_tenant',p_tenant::text,true);
  INSERT INTO app.ai_entitlement_quarantine(tenant_id,event_id,source_subscription_id,
    aggregate_sequence,reason_code,event_digest)
  VALUES(p_tenant,p_event,p_subscription,p_seq,p_reason,p_digest);
END $$;

CREATE OR REPLACE FUNCTION app.fn_apply_entitlement_event(
  p_source_tenant uuid,
  p_event_id uuid,
  p_event_type text,
  p_schema_version smallint,
  p_subscription uuid,
  p_sequence bigint,
  p_generation bigint,
  p_source_tx uuid,
  p_occurred_at_text text,
  p_payload_text text,
  p_payload_sha256 text,
  p_key_id text,
  p_signature_hex text
) RETURNS TABLE(result_status text, receipt_id uuid)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE
  v_tc_tenant uuid; v_secret bytea; v_expected bytea; v_material text;
  v_payload jsonb; v_digest text; v_existing app.ai_entitlement_event_receipts%ROWTYPE;
  v_last bigint; v_last_event uuid; v_last_digest text;
  v_receipt uuid := gen_random_uuid(); v_occurred timestamptz;
  v_status text;
BEGIN
  IF p_schema_version <> 1 OR p_sequence <= 0 OR p_generation <= 0 OR
     p_event_type NOT IN ('commercial.subscription.activated.v1',
       'commercial.subscription.cancelled.v1','commercial.subscription.revoked.v1') THEN
    RAISE EXCEPTION 'unsupported entitlement envelope' USING ERRCODE='22023';
  END IF;
  v_payload := p_payload_text::jsonb;
  IF jsonb_typeof(v_payload) <> 'object' THEN RAISE EXCEPTION 'payload must be object'; END IF;
  v_digest := encode(digest(convert_to(p_payload_text,'UTF8'),'sha256'),'hex');
  IF v_digest <> p_payload_sha256 THEN RAISE EXCEPTION 'payload digest mismatch' USING ERRCODE='28000'; END IF;
  SELECT secret INTO STRICT v_secret FROM app.entitlement_source_keys
   WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|',p_event_id::text,p_event_type,p_schema_version::text,
    p_source_tenant::text,'tenant_subscription',p_subscription::text,
    p_sequence::text,p_generation::text,p_source_tx::text,p_occurred_at_text,
    p_payload_sha256,p_payload_text);
  v_expected := hmac(convert_to(v_material,'UTF8'),v_secret,'sha256');
  IF encode(v_expected,'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid commercial event signature' USING ERRCODE='28000';
  END IF;
  SELECT tc_tenant_id INTO STRICT v_tc_tenant FROM app.entitlement_tenant_mappings
   WHERE source_tenant_id=p_source_tenant AND status='active';
  PERFORM set_config('app.entitlement_tenant',v_tc_tenant::text,true);
  v_occurred := p_occurred_at_text::timestamptz;

  SELECT * INTO v_existing FROM app.ai_entitlement_event_receipts WHERE event_id=p_event_id;
  IF FOUND THEN
    IF v_existing.tenant_id=v_tc_tenant AND v_existing.event_digest=v_digest AND
       v_existing.source_subscription_id=p_subscription AND
       v_existing.aggregate_sequence=p_sequence THEN
      RETURN QUERY SELECT 'replay'::text,v_existing.receipt_id; RETURN;
    END IF;
    PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'event_id_digest_conflict',v_digest);
    RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
  END IF;

  SELECT last_sequence,last_event_id,last_event_digest INTO v_last,v_last_event,v_last_digest
    FROM app.ai_entitlement_consumer_state WHERE source_subscription_id=p_subscription FOR UPDATE;
  IF FOUND THEN
    IF p_sequence <= v_last THEN
      PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,
        CASE WHEN p_sequence=v_last THEN 'sequence_conflict' ELSE 'stale_sequence' END,v_digest);
      RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
    ELSIF p_sequence <> v_last+1 THEN
      PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'sequence_gap',v_digest);
      RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
    END IF;
  ELSIF p_sequence <> 1 THEN
    PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'initial_sequence_gap',v_digest);
    RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM app.ai_entitlement_projection
      WHERE tenant_id=v_tc_tenant AND
        (active_generation > p_generation OR
         (active_generation = p_generation AND source_subscription_id <> p_subscription))) THEN
    PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'stale_or_conflicting_subscription_generation',v_digest);
    RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
  END IF;
  IF p_event_type IN ('commercial.subscription.cancelled.v1','commercial.subscription.revoked.v1')
     AND NOT EXISTS (SELECT 1 FROM app.ai_entitlement_projection
       WHERE tenant_id=v_tc_tenant AND source_subscription_id=p_subscription
         AND active_generation=p_generation AND subscription_status='active') THEN
    PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'terminal_event_without_active_projection',v_digest);
    RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
  END IF;
  IF p_event_type='commercial.subscription.activated.v1' THEN
    v_status := 'active';
  ELSIF p_event_type='commercial.subscription.cancelled.v1' THEN
    v_status := 'cancelled';
  ELSE
    v_status := 'revoked';
  END IF;
  IF coalesce(v_payload->>'planVersionId','') !~* '^[0-9a-f-]{36}$' OR
     coalesce(v_payload->>'planVersionNumber','') !~ '^[1-9][0-9]*$' OR
     coalesce(v_payload->>'periodStart','') = '' OR coalesce(v_payload->>'periodEnd','') = '' OR
     jsonb_typeof(v_payload->'operationAllowlist') <> 'array' OR
     jsonb_typeof(v_payload->'modelAllowlist') <> 'array' OR
     jsonb_typeof(v_payload->'limits') <> 'object' OR
     coalesce(v_payload->>'planSnapshotDigest','') !~ '^[0-9a-f]{64}
    RAISE EXCEPTION 'invalid projection payload' USING ERRCODE='22023';
  END IF;

  INSERT INTO app.ai_entitlement_event_receipts(event_id,tenant_id,source_tenant_id,
    source_subscription_id,aggregate_sequence,event_type,event_digest,receipt_id)
  VALUES(p_event_id,v_tc_tenant,p_source_tenant,p_subscription,p_sequence,p_event_type,v_digest,v_receipt);
  INSERT INTO app.ai_entitlement_consumer_state(source_subscription_id,tenant_id,source_tenant_id,
    last_sequence,last_event_id,last_event_digest)
  VALUES(p_subscription,v_tc_tenant,p_source_tenant,p_sequence,p_event_id,v_digest)
  ON CONFLICT(source_subscription_id) DO UPDATE SET last_sequence=EXCLUDED.last_sequence,
    last_event_id=EXCLUDED.last_event_id,last_event_digest=EXCLUDED.last_event_digest,
    updated_at=clock_timestamp();
  INSERT INTO app.ai_entitlement_projection(tenant_id,source_tenant_id,source_subscription_id,
    active_generation,plan_version_id,plan_version_number,subscription_status,period_start,period_end,
    operation_allowlist,model_allowlist,limits,plan_snapshot_digest,approval_evidence_digest,source_aggregate_sequence,
    source_event_id,source_event_digest,source_occurred_at,revoked_at,projection_version)
  VALUES(v_tc_tenant,p_source_tenant,p_subscription,p_generation,
    (v_payload->>'planVersionId')::uuid,(v_payload->>'planVersionNumber')::integer,v_status,
    (v_payload->>'periodStart')::timestamptz,(v_payload->>'periodEnd')::timestamptz,
    v_payload->'operationAllowlist',v_payload->'modelAllowlist',v_payload->'limits',
    v_payload->>'planSnapshotDigest',v_payload->>'approvalEvidenceDigest',p_sequence,p_event_id,v_digest,v_occurred,
    CASE WHEN v_status='revoked' THEN clock_timestamp() ELSE NULL END,1)
  ON CONFLICT(tenant_id) DO UPDATE SET source_tenant_id=EXCLUDED.source_tenant_id,
    source_subscription_id=EXCLUDED.source_subscription_id,active_generation=EXCLUDED.active_generation,
    plan_version_id=EXCLUDED.plan_version_id,plan_version_number=EXCLUDED.plan_version_number,
    subscription_status=EXCLUDED.subscription_status,period_start=EXCLUDED.period_start,
    period_end=EXCLUDED.period_end,operation_allowlist=EXCLUDED.operation_allowlist,
    model_allowlist=EXCLUDED.model_allowlist,limits=EXCLUDED.limits,
    plan_snapshot_digest=EXCLUDED.plan_snapshot_digest,
    approval_evidence_digest=EXCLUDED.approval_evidence_digest,
    source_aggregate_sequence=EXCLUDED.source_aggregate_sequence,source_event_id=EXCLUDED.source_event_id,
    source_event_digest=EXCLUDED.source_event_digest,source_occurred_at=EXCLUDED.source_occurred_at,
    revoked_at=EXCLUDED.revoked_at,freshness_confirmed_at=NULL,freshness_deadline=NULL,
    projection_version=app.ai_entitlement_projection.projection_version+1,applied_at=clock_timestamp();
  INSERT INTO app.ai_entitlement_audit_events(tenant_id,source_event_id,action,event_digest,details)
  VALUES(v_tc_tenant,p_event_id,p_event_type,v_digest,
    jsonb_build_object('sourceTenantId',p_source_tenant,'subscriptionId',p_subscription,
      'sequence',p_sequence,'generation',p_generation));
  INSERT INTO app.ai_entitlement_outbox_events(tenant_id,source_event_id,event_type,payload)
  VALUES(v_tc_tenant,p_event_id,'ai.entitlement.projection.updated.v1',
    jsonb_build_object('subscriptionId',p_subscription,'sequence',p_sequence,
      'generation',p_generation,'status',v_status,'eventDigest',v_digest));
  RETURN QUERY SELECT 'applied'::text,v_receipt;
END $$;

CREATE OR REPLACE FUNCTION app.fn_confirm_entitlement_freshness(
  p_source_tenant uuid,p_subscription uuid,p_sequence bigint,p_watermark_sequence bigint,
  p_confirmation_id uuid,p_confirmed_at_text text,p_key_id text,p_signature_hex text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE v_tenant uuid; v_secret bytea; v_material text; v_confirmed timestamptz; v_last_watermark bigint; v_last_confirmed timestamptz;
BEGIN
  SELECT tc_tenant_id INTO STRICT v_tenant FROM app.entitlement_tenant_mappings
    WHERE source_tenant_id=p_source_tenant AND status='active';
  SELECT secret INTO STRICT v_secret FROM app.entitlement_source_keys WHERE key_id=p_key_id AND active;
  IF p_watermark_sequence <= 0 THEN RAISE EXCEPTION 'invalid freshness watermark'; END IF;
  v_material := concat_ws('|','freshness',p_source_tenant::text,p_subscription::text,
    p_sequence::text,p_watermark_sequence::text,p_confirmation_id::text,p_confirmed_at_text);
  IF encode(hmac(convert_to(v_material,'UTF8'),v_secret,'sha256'),'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid freshness signature' USING ERRCODE='28000';
  END IF;
  v_confirmed := p_confirmed_at_text::timestamptz;
  IF v_confirmed > clock_timestamp()+interval '5 seconds' OR
     v_confirmed < clock_timestamp()-interval '60 seconds' THEN
    RETURN false;
  END IF;
  PERFORM set_config('app.entitlement_tenant',v_tenant::text,true);
  SELECT last_watermark_sequence,last_confirmed_at
    INTO v_last_watermark,v_last_confirmed
    FROM app.ai_entitlement_freshness_watermarks WHERE tenant_id=v_tenant FOR UPDATE;
  IF FOUND AND (p_watermark_sequence <= v_last_watermark OR v_confirmed <= v_last_confirmed) THEN
    RETURN false;
  END IF;
  UPDATE app.ai_entitlement_projection p SET freshness_confirmed_at=v_confirmed,
    freshness_deadline=LEAST(v_confirmed+interval '60 seconds',clock_timestamp()+interval '60 seconds')
   WHERE p.tenant_id=v_tenant AND p.source_tenant_id=p_source_tenant
     AND p.source_subscription_id=p_subscription AND p.source_aggregate_sequence=p_sequence
     AND p.subscription_status='active' AND p.revoked_at IS NULL;
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO app.ai_entitlement_freshness_watermarks(tenant_id,last_watermark_sequence,
    last_confirmation_id,last_confirmed_at)
  VALUES(v_tenant,p_watermark_sequence,p_confirmation_id,v_confirmed)
  ON CONFLICT(tenant_id) DO UPDATE SET last_watermark_sequence=EXCLUDED.last_watermark_sequence,
    last_confirmation_id=EXCLUDED.last_confirmation_id,last_confirmed_at=EXCLUDED.last_confirmed_at,
    updated_at=clock_timestamp();
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION app.fn_apply_emergency_deny(
  p_source_tenant uuid,p_subscription uuid,p_generation bigint,p_event_id uuid,
  p_revocation_generation bigint,p_denied_at_text text,p_reason text,
  p_key_id text,p_signature_hex text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE v_tenant uuid; v_secret bytea; v_material text; v_digest text; v_applied boolean;
BEGIN
  IF p_revocation_generation <= 0 OR length(p_reason) NOT BETWEEN 1 AND 64 THEN
    RAISE EXCEPTION 'invalid emergency denial envelope' USING ERRCODE='22023';
  END IF;
  SELECT tc_tenant_id INTO STRICT v_tenant FROM app.entitlement_tenant_mappings
    WHERE source_tenant_id=p_source_tenant AND status='active';
  SELECT secret INTO STRICT v_secret FROM app.entitlement_emergency_keys
    WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|','emergency-deny',p_source_tenant::text,p_subscription::text,
    p_generation::text,p_event_id::text,p_revocation_generation::text,p_denied_at_text,p_reason);
  v_digest := encode(digest(convert_to(v_material,'UTF8'),'sha256'),'hex');
  IF encode(hmac(convert_to(v_material,'UTF8'),v_secret,'sha256'),'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid emergency deny signature' USING ERRCODE='28000';
  END IF;
  PERFORM set_config('app.entitlement_tenant',v_tenant::text,true);
  INSERT INTO app.ai_entitlement_emergency_denials(tenant_id,source_tenant_id,source_subscription_id,
    revocation_generation,event_id,denied_at,reason_code,event_digest)
  VALUES(v_tenant,p_source_tenant,p_subscription,p_revocation_generation,p_event_id,
    p_denied_at_text::timestamptz,p_reason,v_digest)
  ON CONFLICT(tenant_id) DO UPDATE SET source_tenant_id=EXCLUDED.source_tenant_id,
    source_subscription_id=EXCLUDED.source_subscription_id,
    revocation_generation=EXCLUDED.revocation_generation,event_id=EXCLUDED.event_id,
    denied_at=EXCLUDED.denied_at,reason_code=EXCLUDED.reason_code,event_digest=EXCLUDED.event_digest
  WHERE app.ai_entitlement_emergency_denials.revocation_generation < EXCLUDED.revocation_generation;
  v_applied := FOUND;
  IF v_applied THEN
    INSERT INTO app.ai_entitlement_audit_events(tenant_id,source_event_id,action,event_digest,details)
    VALUES(v_tenant,p_event_id,'emergency_deny',v_digest,
      jsonb_build_object('subscriptionId',p_subscription,'generation',p_generation,
        'revocationGeneration',p_revocation_generation,'reason',p_reason));
    INSERT INTO app.ai_entitlement_outbox_events(tenant_id,source_event_id,event_type,payload)
    VALUES(v_tenant,p_event_id,'ai.entitlement.emergency_denied.v1',
      jsonb_build_object('subscriptionId',p_subscription,'generation',p_generation,
        'revocationGeneration',p_revocation_generation,'reason',p_reason));
  END IF;
  RETURN v_applied;
END $$;

GRANT SELECT ON app.entitlement_tenant_mappings TO aiws_entitlement_owner;

-- Owner role owns the protected data/functions but has NOBYPASSRLS.
ALTER TABLE app.ai_entitlement_event_receipts OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_consumer_state OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_projection OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_freshness_watermarks OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_quarantine OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_audit_events OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_outbox_events OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_emergency_denials OWNER TO aiws_entitlement_owner;
ALTER TABLE app.entitlement_source_keys OWNER TO aiws_entitlement_owner;
ALTER TABLE app.entitlement_emergency_keys OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_entitlement_quarantine(uuid,uuid,uuid,bigint,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_apply_entitlement_event(uuid,uuid,text,smallint,uuid,bigint,bigint,uuid,text,text,text,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_confirm_entitlement_freshness(uuid,uuid,bigint,bigint,uuid,text,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_apply_emergency_deny(uuid,uuid,bigint,uuid,bigint,text,text,text,text) OWNER TO aiws_entitlement_owner;

REVOKE ALL ON ALL TABLES IN SCHEMA app FROM PUBLIC, aiws_entitlement_relay;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA app FROM PUBLIC, aiws_entitlement_relay;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.fn_apply_entitlement_event(uuid,uuid,text,smallint,uuid,bigint,bigint,uuid,text,text,text,text,text) TO aiws_entitlement_relay;
GRANT EXECUTE ON FUNCTION app.fn_confirm_entitlement_freshness(uuid,uuid,bigint,bigint,uuid,text,text,text) TO aiws_entitlement_relay;
GRANT EXECUTE ON FUNCTION app.fn_apply_emergency_deny(uuid,uuid,bigint,uuid,bigint,text,text,text,text) TO aiws_entitlement_relay;
),
  approval_evidence_digest text NOT NULL CHECK (approval_evidence_digest ~ '^[0-9a-f]{64}
  source_aggregate_sequence bigint NOT NULL CHECK (source_aggregate_sequence > 0),
  source_event_id uuid NOT NULL,
  source_event_digest text NOT NULL CHECK (source_event_digest ~ '^[0-9a-f]{64}$'),
  source_occurred_at timestamptz NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  freshness_confirmed_at timestamptz,
  freshness_deadline timestamptz,
  revoked_at timestamptz,
  projection_version bigint NOT NULL DEFAULT 1 CHECK (projection_version > 0),
  CHECK ((freshness_confirmed_at IS NULL) = (freshness_deadline IS NULL)),
  CHECK (freshness_deadline IS NULL OR freshness_deadline <= freshness_confirmed_at + interval '60 seconds')
);
CREATE INDEX IF NOT EXISTS ai_entitlement_projection_admission_idx
  ON app.ai_entitlement_projection(subscription_status, freshness_deadline);
CREATE TABLE IF NOT EXISTS app.ai_entitlement_quarantine (
  quarantine_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES app.tenants(id) ON DELETE RESTRICT,
  event_id uuid,
  source_subscription_id uuid,
  aggregate_sequence bigint,
  reason_code text NOT NULL,
  event_digest text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS ai_entitlement_quarantine_tenant_idx
  ON app.ai_entitlement_quarantine(tenant_id, created_at DESC);
CREATE TABLE IF NOT EXISTS app.ai_entitlement_emergency_denials (
  tenant_id uuid PRIMARY KEY REFERENCES app.tenants(id) ON DELETE RESTRICT,
  source_tenant_id uuid NOT NULL,
  source_subscription_id uuid NOT NULL,
  revocation_generation bigint NOT NULL CHECK (revocation_generation > 0),
  event_id uuid NOT NULL UNIQUE,
  denied_at timestamptz NOT NULL,
  reason_code text NOT NULL,
  event_digest text NOT NULL CHECK (event_digest ~ '^[0-9a-f]{64}$')
);

-- All projection-owned rows are FORCE-RLS protected. Only the NOLOGIN function
-- owner receives table DML; the LOGIN relay receives EXECUTE on narrow functions.
DO $rls$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'ai_entitlement_event_receipts','ai_entitlement_consumer_state',
    'ai_entitlement_projection','ai_entitlement_quarantine',
    'ai_entitlement_emergency_denials'
  ] LOOP
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('ALTER TABLE app.%I FORCE ROW LEVEL SECURITY',t);
    EXECUTE format('DROP POLICY IF EXISTS entitlement_owner_scope ON app.%I',t);
    EXECUTE format(
      'CREATE POLICY entitlement_owner_scope ON app.%I TO aiws_entitlement_owner USING (tenant_id::text = current_setting(''app.entitlement_tenant'',true)) WITH CHECK (tenant_id::text = current_setting(''app.entitlement_tenant'',true))',
      t);
  END LOOP;
END
$rls$;
ALTER TABLE app.entitlement_source_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.entitlement_source_keys FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS entitlement_source_keys_owner ON app.entitlement_source_keys;
CREATE POLICY entitlement_source_keys_owner ON app.entitlement_source_keys
  TO aiws_entitlement_owner USING (true) WITH CHECK (true);
ALTER TABLE app.entitlement_emergency_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.entitlement_emergency_keys FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS entitlement_emergency_keys_owner ON app.entitlement_emergency_keys;
CREATE POLICY entitlement_emergency_keys_owner ON app.entitlement_emergency_keys
  TO aiws_entitlement_owner USING (true) WITH CHECK (true);

CREATE OR REPLACE FUNCTION app.fn_entitlement_quarantine(
  p_tenant uuid,p_event uuid,p_subscription uuid,p_seq bigint,p_reason text,p_digest text
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
BEGIN
  PERFORM set_config('app.entitlement_tenant',p_tenant::text,true);
  INSERT INTO app.ai_entitlement_quarantine(tenant_id,event_id,source_subscription_id,
    aggregate_sequence,reason_code,event_digest)
  VALUES(p_tenant,p_event,p_subscription,p_seq,p_reason,p_digest);
END $$;

CREATE OR REPLACE FUNCTION app.fn_apply_entitlement_event(
  p_source_tenant uuid,
  p_event_id uuid,
  p_event_type text,
  p_schema_version smallint,
  p_subscription uuid,
  p_sequence bigint,
  p_generation bigint,
  p_source_tx uuid,
  p_occurred_at_text text,
  p_payload_text text,
  p_payload_sha256 text,
  p_key_id text,
  p_signature_hex text
) RETURNS TABLE(result_status text, receipt_id uuid)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE
  v_tc_tenant uuid; v_secret bytea; v_expected bytea; v_material text;
  v_payload jsonb; v_digest text; v_existing app.ai_entitlement_event_receipts%ROWTYPE;
  v_last bigint; v_last_event uuid; v_last_digest text;
  v_receipt uuid := gen_random_uuid(); v_occurred timestamptz;
  v_status text;
BEGIN
  IF p_schema_version <> 1 OR p_sequence <= 0 OR p_generation <= 0 OR
     p_event_type NOT IN ('commercial.subscription.activated.v1',
       'commercial.subscription.cancelled.v1','commercial.subscription.revoked.v1') THEN
    RAISE EXCEPTION 'unsupported entitlement envelope' USING ERRCODE='22023';
  END IF;
  v_payload := p_payload_text::jsonb;
  IF jsonb_typeof(v_payload) <> 'object' THEN RAISE EXCEPTION 'payload must be object'; END IF;
  v_digest := encode(digest(convert_to(p_payload_text,'UTF8'),'sha256'),'hex');
  IF v_digest <> p_payload_sha256 THEN RAISE EXCEPTION 'payload digest mismatch' USING ERRCODE='28000'; END IF;
  SELECT secret INTO STRICT v_secret FROM app.entitlement_source_keys
   WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|',p_event_id::text,p_event_type,p_schema_version::text,
    p_source_tenant::text,'tenant_subscription',p_subscription::text,
    p_sequence::text,p_generation::text,p_source_tx::text,p_occurred_at_text,
    p_payload_sha256,p_payload_text);
  v_expected := hmac(convert_to(v_material,'UTF8'),v_secret,'sha256');
  IF encode(v_expected,'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid commercial event signature' USING ERRCODE='28000';
  END IF;
  SELECT tc_tenant_id INTO STRICT v_tc_tenant FROM app.entitlement_tenant_mappings
   WHERE source_tenant_id=p_source_tenant AND status='active';
  PERFORM set_config('app.entitlement_tenant',v_tc_tenant::text,true);
  v_occurred := p_occurred_at_text::timestamptz;

  SELECT * INTO v_existing FROM app.ai_entitlement_event_receipts WHERE event_id=p_event_id;
  IF FOUND THEN
    IF v_existing.tenant_id=v_tc_tenant AND v_existing.event_digest=v_digest AND
       v_existing.source_subscription_id=p_subscription AND
       v_existing.aggregate_sequence=p_sequence THEN
      RETURN QUERY SELECT 'replay'::text,v_existing.receipt_id; RETURN;
    END IF;
    PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'event_id_digest_conflict',v_digest);
    RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
  END IF;

  SELECT last_sequence,last_event_id,last_event_digest INTO v_last,v_last_event,v_last_digest
    FROM app.ai_entitlement_consumer_state WHERE source_subscription_id=p_subscription FOR UPDATE;
  IF FOUND THEN
    IF p_sequence <= v_last THEN
      PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,
        CASE WHEN p_sequence=v_last THEN 'sequence_conflict' ELSE 'stale_sequence' END,v_digest);
      RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
    ELSIF p_sequence <> v_last+1 THEN
      PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'sequence_gap',v_digest);
      RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
    END IF;
  ELSIF p_sequence <> 1 THEN
    PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'initial_sequence_gap',v_digest);
    RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM app.ai_entitlement_projection
      WHERE tenant_id=v_tc_tenant AND active_generation > p_generation) THEN
    PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'stale_subscription_generation',v_digest);
    RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
  END IF;
  IF p_event_type='commercial.subscription.activated.v1' THEN
    v_status := 'active';
  ELSIF p_event_type='commercial.subscription.cancelled.v1' THEN
    v_status := 'cancelled';
  ELSE
    v_status := 'revoked';
  END IF;
  IF coalesce(v_payload->>'planVersionId','') !~* '^[0-9a-f-]{36}$' OR
     coalesce(v_payload->>'planVersionNumber','') !~ '^[1-9][0-9]*$' OR
     coalesce(v_payload->>'periodStart','') = '' OR coalesce(v_payload->>'periodEnd','') = '' OR
     jsonb_typeof(v_payload->'operationAllowlist') <> 'array' OR
     jsonb_typeof(v_payload->'modelAllowlist') <> 'array' OR
     jsonb_typeof(v_payload->'limits') <> 'object' OR
     coalesce(v_payload->>'planSnapshotDigest','') !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'invalid projection payload' USING ERRCODE='22023';
  END IF;

  INSERT INTO app.ai_entitlement_event_receipts(event_id,tenant_id,source_tenant_id,
    source_subscription_id,aggregate_sequence,event_type,event_digest,receipt_id)
  VALUES(p_event_id,v_tc_tenant,p_source_tenant,p_subscription,p_sequence,p_event_type,v_digest,v_receipt);
  INSERT INTO app.ai_entitlement_consumer_state(source_subscription_id,tenant_id,source_tenant_id,
    last_sequence,last_event_id,last_event_digest)
  VALUES(p_subscription,v_tc_tenant,p_source_tenant,p_sequence,p_event_id,v_digest)
  ON CONFLICT(source_subscription_id) DO UPDATE SET last_sequence=EXCLUDED.last_sequence,
    last_event_id=EXCLUDED.last_event_id,last_event_digest=EXCLUDED.last_event_digest,
    updated_at=clock_timestamp();
  INSERT INTO app.ai_entitlement_projection(tenant_id,source_tenant_id,source_subscription_id,
    active_generation,plan_version_id,plan_version_number,subscription_status,period_start,period_end,
    operation_allowlist,model_allowlist,limits,plan_snapshot_digest,source_aggregate_sequence,
    source_event_id,source_event_digest,source_occurred_at,revoked_at,projection_version)
  VALUES(v_tc_tenant,p_source_tenant,p_subscription,p_generation,
    (v_payload->>'planVersionId')::uuid,(v_payload->>'planVersionNumber')::integer,v_status,
    (v_payload->>'periodStart')::timestamptz,(v_payload->>'periodEnd')::timestamptz,
    v_payload->'operationAllowlist',v_payload->'modelAllowlist',v_payload->'limits',
    v_payload->>'planSnapshotDigest',p_sequence,p_event_id,v_digest,v_occurred,
    CASE WHEN v_status='revoked' THEN clock_timestamp() ELSE NULL END,1)
  ON CONFLICT(tenant_id) DO UPDATE SET source_tenant_id=EXCLUDED.source_tenant_id,
    source_subscription_id=EXCLUDED.source_subscription_id,active_generation=EXCLUDED.active_generation,
    plan_version_id=EXCLUDED.plan_version_id,plan_version_number=EXCLUDED.plan_version_number,
    subscription_status=EXCLUDED.subscription_status,period_start=EXCLUDED.period_start,
    period_end=EXCLUDED.period_end,operation_allowlist=EXCLUDED.operation_allowlist,
    model_allowlist=EXCLUDED.model_allowlist,limits=EXCLUDED.limits,
    plan_snapshot_digest=EXCLUDED.plan_snapshot_digest,
    source_aggregate_sequence=EXCLUDED.source_aggregate_sequence,source_event_id=EXCLUDED.source_event_id,
    source_event_digest=EXCLUDED.source_event_digest,source_occurred_at=EXCLUDED.source_occurred_at,
    revoked_at=EXCLUDED.revoked_at,freshness_confirmed_at=NULL,freshness_deadline=NULL,
    projection_version=app.ai_entitlement_projection.projection_version+1,applied_at=clock_timestamp();
  RETURN QUERY SELECT 'applied'::text,v_receipt;
END $$;

CREATE OR REPLACE FUNCTION app.fn_confirm_entitlement_freshness(
  p_source_tenant uuid,p_subscription uuid,p_sequence bigint,p_confirmation_id uuid,
  p_confirmed_at_text text,p_key_id text,p_signature_hex text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE v_tenant uuid; v_secret bytea; v_material text; v_confirmed timestamptz;
BEGIN
  SELECT tc_tenant_id INTO STRICT v_tenant FROM app.entitlement_tenant_mappings
    WHERE source_tenant_id=p_source_tenant AND status='active';
  SELECT secret INTO STRICT v_secret FROM app.entitlement_source_keys WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|','freshness',p_source_tenant::text,p_subscription::text,
    p_sequence::text,p_confirmation_id::text,p_confirmed_at_text);
  IF encode(hmac(convert_to(v_material,'UTF8'),v_secret,'sha256'),'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid freshness signature' USING ERRCODE='28000';
  END IF;
  v_confirmed := p_confirmed_at_text::timestamptz;
  IF v_confirmed > clock_timestamp()+interval '5 seconds' OR
     v_confirmed < clock_timestamp()-interval '60 seconds' THEN
    RETURN false;
  END IF;
  PERFORM set_config('app.entitlement_tenant',v_tenant::text,true);
  UPDATE app.ai_entitlement_projection p SET freshness_confirmed_at=v_confirmed,
    freshness_deadline=LEAST(v_confirmed+interval '60 seconds',clock_timestamp()+interval '60 seconds')
   WHERE p.tenant_id=v_tenant AND p.source_tenant_id=p_source_tenant
     AND p.source_subscription_id=p_subscription AND p.source_aggregate_sequence=p_sequence
     AND p.subscription_status='active' AND p.revoked_at IS NULL;
  RETURN FOUND;
END $$;

CREATE OR REPLACE FUNCTION app.fn_apply_emergency_deny(
  p_source_tenant uuid,p_subscription uuid,p_generation bigint,p_event_id uuid,
  p_revocation_generation bigint,p_denied_at_text text,p_reason text,
  p_key_id text,p_signature_hex text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE v_tenant uuid; v_secret bytea; v_material text; v_digest text;
BEGIN
  IF p_revocation_generation <= 0 OR length(p_reason) NOT BETWEEN 1 AND 64 THEN
    RAISE EXCEPTION 'invalid emergency denial envelope' USING ERRCODE='22023';
  END IF;
  SELECT tc_tenant_id INTO STRICT v_tenant FROM app.entitlement_tenant_mappings
    WHERE source_tenant_id=p_source_tenant AND status='active';
  SELECT secret INTO STRICT v_secret FROM app.entitlement_emergency_keys
    WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|','emergency-deny',p_source_tenant::text,p_subscription::text,
    p_generation::text,p_event_id::text,p_revocation_generation::text,p_denied_at_text,p_reason);
  v_digest := encode(digest(convert_to(v_material,'UTF8'),'sha256'),'hex');
  IF encode(hmac(convert_to(v_material,'UTF8'),v_secret,'sha256'),'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid emergency deny signature' USING ERRCODE='28000';
  END IF;
  PERFORM set_config('app.entitlement_tenant',v_tenant::text,true);
  INSERT INTO app.ai_entitlement_emergency_denials(tenant_id,source_tenant_id,source_subscription_id,
    revocation_generation,event_id,denied_at,reason_code,event_digest)
  VALUES(v_tenant,p_source_tenant,p_subscription,p_revocation_generation,p_event_id,
    p_denied_at_text::timestamptz,p_reason,v_digest)
  ON CONFLICT(tenant_id) DO UPDATE SET source_tenant_id=EXCLUDED.source_tenant_id,
    source_subscription_id=EXCLUDED.source_subscription_id,
    revocation_generation=EXCLUDED.revocation_generation,event_id=EXCLUDED.event_id,
    denied_at=EXCLUDED.denied_at,reason_code=EXCLUDED.reason_code,event_digest=EXCLUDED.event_digest
  WHERE app.ai_entitlement_emergency_denials.revocation_generation < EXCLUDED.revocation_generation;
  RETURN FOUND;
END $$;

GRANT SELECT ON app.entitlement_tenant_mappings TO aiws_entitlement_owner;

-- Owner role owns the protected data/functions but has NOBYPASSRLS.
ALTER TABLE app.ai_entitlement_event_receipts OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_consumer_state OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_projection OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_quarantine OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_emergency_denials OWNER TO aiws_entitlement_owner;
ALTER TABLE app.entitlement_source_keys OWNER TO aiws_entitlement_owner;
ALTER TABLE app.entitlement_emergency_keys OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_entitlement_quarantine(uuid,uuid,uuid,bigint,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_apply_entitlement_event(uuid,uuid,text,smallint,uuid,bigint,bigint,uuid,text,text,text,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_confirm_entitlement_freshness(uuid,uuid,bigint,uuid,text,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_apply_emergency_deny(uuid,uuid,bigint,uuid,bigint,text,text,text,text) OWNER TO aiws_entitlement_owner;

REVOKE ALL ON ALL TABLES IN SCHEMA app FROM PUBLIC, aiws_entitlement_relay;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA app FROM PUBLIC, aiws_entitlement_relay;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.fn_apply_entitlement_event(uuid,uuid,text,smallint,uuid,bigint,bigint,uuid,text,text,text,text,text) TO aiws_entitlement_relay;
GRANT EXECUTE ON FUNCTION app.fn_confirm_entitlement_freshness(uuid,uuid,bigint,uuid,text,text,text) TO aiws_entitlement_relay;
GRANT EXECUTE ON FUNCTION app.fn_apply_emergency_deny(uuid,uuid,bigint,uuid,bigint,text,text,text,text) TO aiws_entitlement_relay;
),
  source_aggregate_sequence bigint NOT NULL CHECK (source_aggregate_sequence > 0),
  source_event_id uuid NOT NULL,
  source_event_digest text NOT NULL CHECK (source_event_digest ~ '^[0-9a-f]{64}$'),
  source_occurred_at timestamptz NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  freshness_confirmed_at timestamptz,
  freshness_deadline timestamptz,
  revoked_at timestamptz,
  projection_version bigint NOT NULL DEFAULT 1 CHECK (projection_version > 0),
  CHECK ((freshness_confirmed_at IS NULL) = (freshness_deadline IS NULL)),
  CHECK (freshness_deadline IS NULL OR freshness_deadline <= freshness_confirmed_at + interval '60 seconds')
);
CREATE INDEX IF NOT EXISTS ai_entitlement_projection_admission_idx
  ON app.ai_entitlement_projection(subscription_status, freshness_deadline);
CREATE TABLE IF NOT EXISTS app.ai_entitlement_quarantine (
  quarantine_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES app.tenants(id) ON DELETE RESTRICT,
  event_id uuid,
  source_subscription_id uuid,
  aggregate_sequence bigint,
  reason_code text NOT NULL,
  event_digest text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS ai_entitlement_quarantine_tenant_idx
  ON app.ai_entitlement_quarantine(tenant_id, created_at DESC);
CREATE TABLE IF NOT EXISTS app.ai_entitlement_emergency_denials (
  tenant_id uuid PRIMARY KEY REFERENCES app.tenants(id) ON DELETE RESTRICT,
  source_tenant_id uuid NOT NULL,
  source_subscription_id uuid NOT NULL,
  revocation_generation bigint NOT NULL CHECK (revocation_generation > 0),
  event_id uuid NOT NULL UNIQUE,
  denied_at timestamptz NOT NULL,
  reason_code text NOT NULL,
  event_digest text NOT NULL CHECK (event_digest ~ '^[0-9a-f]{64}$')
);

-- All projection-owned rows are FORCE-RLS protected. Only the NOLOGIN function
-- owner receives table DML; the LOGIN relay receives EXECUTE on narrow functions.
DO $rls$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'ai_entitlement_event_receipts','ai_entitlement_consumer_state',
    'ai_entitlement_projection','ai_entitlement_quarantine',
    'ai_entitlement_emergency_denials'
  ] LOOP
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('ALTER TABLE app.%I FORCE ROW LEVEL SECURITY',t);
    EXECUTE format('DROP POLICY IF EXISTS entitlement_owner_scope ON app.%I',t);
    EXECUTE format(
      'CREATE POLICY entitlement_owner_scope ON app.%I TO aiws_entitlement_owner USING (tenant_id::text = current_setting(''app.entitlement_tenant'',true)) WITH CHECK (tenant_id::text = current_setting(''app.entitlement_tenant'',true))',
      t);
  END LOOP;
END
$rls$;
ALTER TABLE app.entitlement_source_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.entitlement_source_keys FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS entitlement_source_keys_owner ON app.entitlement_source_keys;
CREATE POLICY entitlement_source_keys_owner ON app.entitlement_source_keys
  TO aiws_entitlement_owner USING (true) WITH CHECK (true);
ALTER TABLE app.entitlement_emergency_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.entitlement_emergency_keys FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS entitlement_emergency_keys_owner ON app.entitlement_emergency_keys;
CREATE POLICY entitlement_emergency_keys_owner ON app.entitlement_emergency_keys
  TO aiws_entitlement_owner USING (true) WITH CHECK (true);

CREATE OR REPLACE FUNCTION app.fn_entitlement_quarantine(
  p_tenant uuid,p_event uuid,p_subscription uuid,p_seq bigint,p_reason text,p_digest text
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
BEGIN
  PERFORM set_config('app.entitlement_tenant',p_tenant::text,true);
  INSERT INTO app.ai_entitlement_quarantine(tenant_id,event_id,source_subscription_id,
    aggregate_sequence,reason_code,event_digest)
  VALUES(p_tenant,p_event,p_subscription,p_seq,p_reason,p_digest);
END $$;

CREATE OR REPLACE FUNCTION app.fn_apply_entitlement_event(
  p_source_tenant uuid,
  p_event_id uuid,
  p_event_type text,
  p_schema_version smallint,
  p_subscription uuid,
  p_sequence bigint,
  p_generation bigint,
  p_source_tx uuid,
  p_occurred_at_text text,
  p_payload_text text,
  p_payload_sha256 text,
  p_key_id text,
  p_signature_hex text
) RETURNS TABLE(result_status text, receipt_id uuid)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE
  v_tc_tenant uuid; v_secret bytea; v_expected bytea; v_material text;
  v_payload jsonb; v_digest text; v_existing app.ai_entitlement_event_receipts%ROWTYPE;
  v_last bigint; v_last_event uuid; v_last_digest text;
  v_receipt uuid := gen_random_uuid(); v_occurred timestamptz;
  v_status text;
BEGIN
  IF p_schema_version <> 1 OR p_sequence <= 0 OR p_generation <= 0 OR
     p_event_type NOT IN ('commercial.subscription.activated.v1',
       'commercial.subscription.cancelled.v1','commercial.subscription.revoked.v1') THEN
    RAISE EXCEPTION 'unsupported entitlement envelope' USING ERRCODE='22023';
  END IF;
  v_payload := p_payload_text::jsonb;
  IF jsonb_typeof(v_payload) <> 'object' THEN RAISE EXCEPTION 'payload must be object'; END IF;
  v_digest := encode(digest(convert_to(p_payload_text,'UTF8'),'sha256'),'hex');
  IF v_digest <> p_payload_sha256 THEN RAISE EXCEPTION 'payload digest mismatch' USING ERRCODE='28000'; END IF;
  SELECT secret INTO STRICT v_secret FROM app.entitlement_source_keys
   WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|',p_event_id::text,p_event_type,p_schema_version::text,
    p_source_tenant::text,'tenant_subscription',p_subscription::text,
    p_sequence::text,p_generation::text,p_source_tx::text,p_occurred_at_text,
    p_payload_sha256,p_payload_text);
  v_expected := hmac(convert_to(v_material,'UTF8'),v_secret,'sha256');
  IF encode(v_expected,'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid commercial event signature' USING ERRCODE='28000';
  END IF;
  SELECT tc_tenant_id INTO STRICT v_tc_tenant FROM app.entitlement_tenant_mappings
   WHERE source_tenant_id=p_source_tenant AND status='active';
  PERFORM set_config('app.entitlement_tenant',v_tc_tenant::text,true);
  v_occurred := p_occurred_at_text::timestamptz;

  SELECT * INTO v_existing FROM app.ai_entitlement_event_receipts WHERE event_id=p_event_id;
  IF FOUND THEN
    IF v_existing.tenant_id=v_tc_tenant AND v_existing.event_digest=v_digest AND
       v_existing.source_subscription_id=p_subscription AND
       v_existing.aggregate_sequence=p_sequence THEN
      RETURN QUERY SELECT 'replay'::text,v_existing.receipt_id; RETURN;
    END IF;
    PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'event_id_digest_conflict',v_digest);
    RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
  END IF;

  SELECT last_sequence,last_event_id,last_event_digest INTO v_last,v_last_event,v_last_digest
    FROM app.ai_entitlement_consumer_state WHERE source_subscription_id=p_subscription FOR UPDATE;
  IF FOUND THEN
    IF p_sequence <= v_last THEN
      PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,
        CASE WHEN p_sequence=v_last THEN 'sequence_conflict' ELSE 'stale_sequence' END,v_digest);
      RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
    ELSIF p_sequence <> v_last+1 THEN
      PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'sequence_gap',v_digest);
      RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
    END IF;
  ELSIF p_sequence <> 1 THEN
    PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'initial_sequence_gap',v_digest);
    RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM app.ai_entitlement_projection
      WHERE tenant_id=v_tc_tenant AND active_generation > p_generation) THEN
    PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'stale_subscription_generation',v_digest);
    RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
  END IF;
  IF p_event_type='commercial.subscription.activated.v1' THEN
    v_status := 'active';
  ELSIF p_event_type='commercial.subscription.cancelled.v1' THEN
    v_status := 'cancelled';
  ELSE
    v_status := 'revoked';
  END IF;
  IF coalesce(v_payload->>'planVersionId','') !~* '^[0-9a-f-]{36}$' OR
     coalesce(v_payload->>'planVersionNumber','') !~ '^[1-9][0-9]*$' OR
     coalesce(v_payload->>'periodStart','') = '' OR coalesce(v_payload->>'periodEnd','') = '' OR
     jsonb_typeof(v_payload->'operationAllowlist') <> 'array' OR
     jsonb_typeof(v_payload->'modelAllowlist') <> 'array' OR
     jsonb_typeof(v_payload->'limits') <> 'object' OR
     coalesce(v_payload->>'planSnapshotDigest','') !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'invalid projection payload' USING ERRCODE='22023';
  END IF;

  INSERT INTO app.ai_entitlement_event_receipts(event_id,tenant_id,source_tenant_id,
    source_subscription_id,aggregate_sequence,event_type,event_digest,receipt_id)
  VALUES(p_event_id,v_tc_tenant,p_source_tenant,p_subscription,p_sequence,p_event_type,v_digest,v_receipt);
  INSERT INTO app.ai_entitlement_consumer_state(source_subscription_id,tenant_id,source_tenant_id,
    last_sequence,last_event_id,last_event_digest)
  VALUES(p_subscription,v_tc_tenant,p_source_tenant,p_sequence,p_event_id,v_digest)
  ON CONFLICT(source_subscription_id) DO UPDATE SET last_sequence=EXCLUDED.last_sequence,
    last_event_id=EXCLUDED.last_event_id,last_event_digest=EXCLUDED.last_event_digest,
    updated_at=clock_timestamp();
  INSERT INTO app.ai_entitlement_projection(tenant_id,source_tenant_id,source_subscription_id,
    active_generation,plan_version_id,plan_version_number,subscription_status,period_start,period_end,
    operation_allowlist,model_allowlist,limits,plan_snapshot_digest,source_aggregate_sequence,
    source_event_id,source_event_digest,source_occurred_at,revoked_at,projection_version)
  VALUES(v_tc_tenant,p_source_tenant,p_subscription,p_generation,
    (v_payload->>'planVersionId')::uuid,(v_payload->>'planVersionNumber')::integer,v_status,
    (v_payload->>'periodStart')::timestamptz,(v_payload->>'periodEnd')::timestamptz,
    v_payload->'operationAllowlist',v_payload->'modelAllowlist',v_payload->'limits',
    v_payload->>'planSnapshotDigest',p_sequence,p_event_id,v_digest,v_occurred,
    CASE WHEN v_status='revoked' THEN clock_timestamp() ELSE NULL END,1)
  ON CONFLICT(tenant_id) DO UPDATE SET source_tenant_id=EXCLUDED.source_tenant_id,
    source_subscription_id=EXCLUDED.source_subscription_id,active_generation=EXCLUDED.active_generation,
    plan_version_id=EXCLUDED.plan_version_id,plan_version_number=EXCLUDED.plan_version_number,
    subscription_status=EXCLUDED.subscription_status,period_start=EXCLUDED.period_start,
    period_end=EXCLUDED.period_end,operation_allowlist=EXCLUDED.operation_allowlist,
    model_allowlist=EXCLUDED.model_allowlist,limits=EXCLUDED.limits,
    plan_snapshot_digest=EXCLUDED.plan_snapshot_digest,
    source_aggregate_sequence=EXCLUDED.source_aggregate_sequence,source_event_id=EXCLUDED.source_event_id,
    source_event_digest=EXCLUDED.source_event_digest,source_occurred_at=EXCLUDED.source_occurred_at,
    revoked_at=EXCLUDED.revoked_at,freshness_confirmed_at=NULL,freshness_deadline=NULL,
    projection_version=app.ai_entitlement_projection.projection_version+1,applied_at=clock_timestamp();
  RETURN QUERY SELECT 'applied'::text,v_receipt;
END $$;

CREATE OR REPLACE FUNCTION app.fn_confirm_entitlement_freshness(
  p_source_tenant uuid,p_subscription uuid,p_sequence bigint,p_confirmation_id uuid,
  p_confirmed_at_text text,p_key_id text,p_signature_hex text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE v_tenant uuid; v_secret bytea; v_material text; v_confirmed timestamptz;
BEGIN
  SELECT tc_tenant_id INTO STRICT v_tenant FROM app.entitlement_tenant_mappings
    WHERE source_tenant_id=p_source_tenant AND status='active';
  SELECT secret INTO STRICT v_secret FROM app.entitlement_source_keys WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|','freshness',p_source_tenant::text,p_subscription::text,
    p_sequence::text,p_confirmation_id::text,p_confirmed_at_text);
  IF encode(hmac(convert_to(v_material,'UTF8'),v_secret,'sha256'),'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid freshness signature' USING ERRCODE='28000';
  END IF;
  v_confirmed := p_confirmed_at_text::timestamptz;
  IF v_confirmed > clock_timestamp()+interval '5 seconds' OR
     v_confirmed < clock_timestamp()-interval '60 seconds' THEN
    RETURN false;
  END IF;
  PERFORM set_config('app.entitlement_tenant',v_tenant::text,true);
  UPDATE app.ai_entitlement_projection p SET freshness_confirmed_at=v_confirmed,
    freshness_deadline=LEAST(v_confirmed+interval '60 seconds',clock_timestamp()+interval '60 seconds')
   WHERE p.tenant_id=v_tenant AND p.source_tenant_id=p_source_tenant
     AND p.source_subscription_id=p_subscription AND p.source_aggregate_sequence=p_sequence
     AND p.subscription_status='active' AND p.revoked_at IS NULL;
  RETURN FOUND;
END $$;

CREATE OR REPLACE FUNCTION app.fn_apply_emergency_deny(
  p_source_tenant uuid,p_subscription uuid,p_generation bigint,p_event_id uuid,
  p_revocation_generation bigint,p_denied_at_text text,p_reason text,
  p_key_id text,p_signature_hex text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE v_tenant uuid; v_secret bytea; v_material text; v_digest text;
BEGIN
  IF p_revocation_generation <= 0 OR length(p_reason) NOT BETWEEN 1 AND 64 THEN
    RAISE EXCEPTION 'invalid emergency denial envelope' USING ERRCODE='22023';
  END IF;
  SELECT tc_tenant_id INTO STRICT v_tenant FROM app.entitlement_tenant_mappings
    WHERE source_tenant_id=p_source_tenant AND status='active';
  SELECT secret INTO STRICT v_secret FROM app.entitlement_emergency_keys
    WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|','emergency-deny',p_source_tenant::text,p_subscription::text,
    p_generation::text,p_event_id::text,p_revocation_generation::text,p_denied_at_text,p_reason);
  v_digest := encode(digest(convert_to(v_material,'UTF8'),'sha256'),'hex');
  IF encode(hmac(convert_to(v_material,'UTF8'),v_secret,'sha256'),'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid emergency deny signature' USING ERRCODE='28000';
  END IF;
  PERFORM set_config('app.entitlement_tenant',v_tenant::text,true);
  INSERT INTO app.ai_entitlement_emergency_denials(tenant_id,source_tenant_id,source_subscription_id,
    revocation_generation,event_id,denied_at,reason_code,event_digest)
  VALUES(v_tenant,p_source_tenant,p_subscription,p_revocation_generation,p_event_id,
    p_denied_at_text::timestamptz,p_reason,v_digest)
  ON CONFLICT(tenant_id) DO UPDATE SET source_tenant_id=EXCLUDED.source_tenant_id,
    source_subscription_id=EXCLUDED.source_subscription_id,
    revocation_generation=EXCLUDED.revocation_generation,event_id=EXCLUDED.event_id,
    denied_at=EXCLUDED.denied_at,reason_code=EXCLUDED.reason_code,event_digest=EXCLUDED.event_digest
  WHERE app.ai_entitlement_emergency_denials.revocation_generation < EXCLUDED.revocation_generation;
  RETURN FOUND;
END $$;

GRANT SELECT ON app.entitlement_tenant_mappings TO aiws_entitlement_owner;

-- Owner role owns the protected data/functions but has NOBYPASSRLS.
ALTER TABLE app.ai_entitlement_event_receipts OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_consumer_state OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_projection OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_quarantine OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_emergency_denials OWNER TO aiws_entitlement_owner;
ALTER TABLE app.entitlement_source_keys OWNER TO aiws_entitlement_owner;
ALTER TABLE app.entitlement_emergency_keys OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_entitlement_quarantine(uuid,uuid,uuid,bigint,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_apply_entitlement_event(uuid,uuid,text,smallint,uuid,bigint,bigint,uuid,text,text,text,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_confirm_entitlement_freshness(uuid,uuid,bigint,uuid,text,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_apply_emergency_deny(uuid,uuid,bigint,uuid,bigint,text,text,text,text) OWNER TO aiws_entitlement_owner;

REVOKE ALL ON ALL TABLES IN SCHEMA app FROM PUBLIC, aiws_entitlement_relay;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA app FROM PUBLIC, aiws_entitlement_relay;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.fn_apply_entitlement_event(uuid,uuid,text,smallint,uuid,bigint,bigint,uuid,text,text,text,text,text) TO aiws_entitlement_relay;
GRANT EXECUTE ON FUNCTION app.fn_confirm_entitlement_freshness(uuid,uuid,bigint,uuid,text,text,text) TO aiws_entitlement_relay;
GRANT EXECUTE ON FUNCTION app.fn_apply_emergency_deny(uuid,uuid,bigint,uuid,bigint,text,text,text,text) TO aiws_entitlement_relay;
 OR
     coalesce(v_payload->>'approvalEvidenceDigest','') !~ '^[0-9a-f]{64}
    RAISE EXCEPTION 'invalid projection payload' USING ERRCODE='22023';
  END IF;

  INSERT INTO app.ai_entitlement_event_receipts(event_id,tenant_id,source_tenant_id,
    source_subscription_id,aggregate_sequence,event_type,event_digest,receipt_id)
  VALUES(p_event_id,v_tc_tenant,p_source_tenant,p_subscription,p_sequence,p_event_type,v_digest,v_receipt);
  INSERT INTO app.ai_entitlement_consumer_state(source_subscription_id,tenant_id,source_tenant_id,
    last_sequence,last_event_id,last_event_digest)
  VALUES(p_subscription,v_tc_tenant,p_source_tenant,p_sequence,p_event_id,v_digest)
  ON CONFLICT(source_subscription_id) DO UPDATE SET last_sequence=EXCLUDED.last_sequence,
    last_event_id=EXCLUDED.last_event_id,last_event_digest=EXCLUDED.last_event_digest,
    updated_at=clock_timestamp();
  INSERT INTO app.ai_entitlement_projection(tenant_id,source_tenant_id,source_subscription_id,
    active_generation,plan_version_id,plan_version_number,subscription_status,period_start,period_end,
    operation_allowlist,model_allowlist,limits,plan_snapshot_digest,source_aggregate_sequence,
    source_event_id,source_event_digest,source_occurred_at,revoked_at,projection_version)
  VALUES(v_tc_tenant,p_source_tenant,p_subscription,p_generation,
    (v_payload->>'planVersionId')::uuid,(v_payload->>'planVersionNumber')::integer,v_status,
    (v_payload->>'periodStart')::timestamptz,(v_payload->>'periodEnd')::timestamptz,
    v_payload->'operationAllowlist',v_payload->'modelAllowlist',v_payload->'limits',
    v_payload->>'planSnapshotDigest',p_sequence,p_event_id,v_digest,v_occurred,
    CASE WHEN v_status='revoked' THEN clock_timestamp() ELSE NULL END,1)
  ON CONFLICT(tenant_id) DO UPDATE SET source_tenant_id=EXCLUDED.source_tenant_id,
    source_subscription_id=EXCLUDED.source_subscription_id,active_generation=EXCLUDED.active_generation,
    plan_version_id=EXCLUDED.plan_version_id,plan_version_number=EXCLUDED.plan_version_number,
    subscription_status=EXCLUDED.subscription_status,period_start=EXCLUDED.period_start,
    period_end=EXCLUDED.period_end,operation_allowlist=EXCLUDED.operation_allowlist,
    model_allowlist=EXCLUDED.model_allowlist,limits=EXCLUDED.limits,
    plan_snapshot_digest=EXCLUDED.plan_snapshot_digest,
    source_aggregate_sequence=EXCLUDED.source_aggregate_sequence,source_event_id=EXCLUDED.source_event_id,
    source_event_digest=EXCLUDED.source_event_digest,source_occurred_at=EXCLUDED.source_occurred_at,
    revoked_at=EXCLUDED.revoked_at,freshness_confirmed_at=NULL,freshness_deadline=NULL,
    projection_version=app.ai_entitlement_projection.projection_version+1,applied_at=clock_timestamp();
  RETURN QUERY SELECT 'applied'::text,v_receipt;
END $$;

CREATE OR REPLACE FUNCTION app.fn_confirm_entitlement_freshness(
  p_source_tenant uuid,p_subscription uuid,p_sequence bigint,p_confirmation_id uuid,
  p_confirmed_at_text text,p_key_id text,p_signature_hex text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE v_tenant uuid; v_secret bytea; v_material text; v_confirmed timestamptz;
BEGIN
  SELECT tc_tenant_id INTO STRICT v_tenant FROM app.entitlement_tenant_mappings
    WHERE source_tenant_id=p_source_tenant AND status='active';
  SELECT secret INTO STRICT v_secret FROM app.entitlement_source_keys WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|','freshness',p_source_tenant::text,p_subscription::text,
    p_sequence::text,p_confirmation_id::text,p_confirmed_at_text);
  IF encode(hmac(convert_to(v_material,'UTF8'),v_secret,'sha256'),'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid freshness signature' USING ERRCODE='28000';
  END IF;
  v_confirmed := p_confirmed_at_text::timestamptz;
  IF v_confirmed > clock_timestamp()+interval '5 seconds' OR
     v_confirmed < clock_timestamp()-interval '60 seconds' THEN
    RETURN false;
  END IF;
  PERFORM set_config('app.entitlement_tenant',v_tenant::text,true);
  UPDATE app.ai_entitlement_projection p SET freshness_confirmed_at=v_confirmed,
    freshness_deadline=LEAST(v_confirmed+interval '60 seconds',clock_timestamp()+interval '60 seconds')
   WHERE p.tenant_id=v_tenant AND p.source_tenant_id=p_source_tenant
     AND p.source_subscription_id=p_subscription AND p.source_aggregate_sequence=p_sequence
     AND p.subscription_status='active' AND p.revoked_at IS NULL;
  RETURN FOUND;
END $$;

CREATE OR REPLACE FUNCTION app.fn_apply_emergency_deny(
  p_source_tenant uuid,p_subscription uuid,p_generation bigint,p_event_id uuid,
  p_revocation_generation bigint,p_denied_at_text text,p_reason text,
  p_key_id text,p_signature_hex text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE v_tenant uuid; v_secret bytea; v_material text; v_digest text;
BEGIN
  IF p_revocation_generation <= 0 OR length(p_reason) NOT BETWEEN 1 AND 64 THEN
    RAISE EXCEPTION 'invalid emergency denial envelope' USING ERRCODE='22023';
  END IF;
  SELECT tc_tenant_id INTO STRICT v_tenant FROM app.entitlement_tenant_mappings
    WHERE source_tenant_id=p_source_tenant AND status='active';
  SELECT secret INTO STRICT v_secret FROM app.entitlement_emergency_keys
    WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|','emergency-deny',p_source_tenant::text,p_subscription::text,
    p_generation::text,p_event_id::text,p_revocation_generation::text,p_denied_at_text,p_reason);
  v_digest := encode(digest(convert_to(v_material,'UTF8'),'sha256'),'hex');
  IF encode(hmac(convert_to(v_material,'UTF8'),v_secret,'sha256'),'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid emergency deny signature' USING ERRCODE='28000';
  END IF;
  PERFORM set_config('app.entitlement_tenant',v_tenant::text,true);
  INSERT INTO app.ai_entitlement_emergency_denials(tenant_id,source_tenant_id,source_subscription_id,
    revocation_generation,event_id,denied_at,reason_code,event_digest)
  VALUES(v_tenant,p_source_tenant,p_subscription,p_revocation_generation,p_event_id,
    p_denied_at_text::timestamptz,p_reason,v_digest)
  ON CONFLICT(tenant_id) DO UPDATE SET source_tenant_id=EXCLUDED.source_tenant_id,
    source_subscription_id=EXCLUDED.source_subscription_id,
    revocation_generation=EXCLUDED.revocation_generation,event_id=EXCLUDED.event_id,
    denied_at=EXCLUDED.denied_at,reason_code=EXCLUDED.reason_code,event_digest=EXCLUDED.event_digest
  WHERE app.ai_entitlement_emergency_denials.revocation_generation < EXCLUDED.revocation_generation;
  RETURN FOUND;
END $$;

GRANT SELECT ON app.entitlement_tenant_mappings TO aiws_entitlement_owner;

-- Owner role owns the protected data/functions but has NOBYPASSRLS.
ALTER TABLE app.ai_entitlement_event_receipts OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_consumer_state OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_projection OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_quarantine OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_emergency_denials OWNER TO aiws_entitlement_owner;
ALTER TABLE app.entitlement_source_keys OWNER TO aiws_entitlement_owner;
ALTER TABLE app.entitlement_emergency_keys OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_entitlement_quarantine(uuid,uuid,uuid,bigint,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_apply_entitlement_event(uuid,uuid,text,smallint,uuid,bigint,bigint,uuid,text,text,text,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_confirm_entitlement_freshness(uuid,uuid,bigint,uuid,text,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_apply_emergency_deny(uuid,uuid,bigint,uuid,bigint,text,text,text,text) OWNER TO aiws_entitlement_owner;

REVOKE ALL ON ALL TABLES IN SCHEMA app FROM PUBLIC, aiws_entitlement_relay;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA app FROM PUBLIC, aiws_entitlement_relay;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.fn_apply_entitlement_event(uuid,uuid,text,smallint,uuid,bigint,bigint,uuid,text,text,text,text,text) TO aiws_entitlement_relay;
GRANT EXECUTE ON FUNCTION app.fn_confirm_entitlement_freshness(uuid,uuid,bigint,uuid,text,text,text) TO aiws_entitlement_relay;
GRANT EXECUTE ON FUNCTION app.fn_apply_emergency_deny(uuid,uuid,bigint,uuid,bigint,text,text,text,text) TO aiws_entitlement_relay;
),
  approval_evidence_digest text NOT NULL CHECK (approval_evidence_digest ~ '^[0-9a-f]{64}
  source_aggregate_sequence bigint NOT NULL CHECK (source_aggregate_sequence > 0),
  source_event_id uuid NOT NULL,
  source_event_digest text NOT NULL CHECK (source_event_digest ~ '^[0-9a-f]{64}$'),
  source_occurred_at timestamptz NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  freshness_confirmed_at timestamptz,
  freshness_deadline timestamptz,
  revoked_at timestamptz,
  projection_version bigint NOT NULL DEFAULT 1 CHECK (projection_version > 0),
  CHECK ((freshness_confirmed_at IS NULL) = (freshness_deadline IS NULL)),
  CHECK (freshness_deadline IS NULL OR freshness_deadline <= freshness_confirmed_at + interval '60 seconds')
);
CREATE INDEX IF NOT EXISTS ai_entitlement_projection_admission_idx
  ON app.ai_entitlement_projection(subscription_status, freshness_deadline);
CREATE TABLE IF NOT EXISTS app.ai_entitlement_quarantine (
  quarantine_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES app.tenants(id) ON DELETE RESTRICT,
  event_id uuid,
  source_subscription_id uuid,
  aggregate_sequence bigint,
  reason_code text NOT NULL,
  event_digest text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS ai_entitlement_quarantine_tenant_idx
  ON app.ai_entitlement_quarantine(tenant_id, created_at DESC);
CREATE TABLE IF NOT EXISTS app.ai_entitlement_emergency_denials (
  tenant_id uuid PRIMARY KEY REFERENCES app.tenants(id) ON DELETE RESTRICT,
  source_tenant_id uuid NOT NULL,
  source_subscription_id uuid NOT NULL,
  revocation_generation bigint NOT NULL CHECK (revocation_generation > 0),
  event_id uuid NOT NULL UNIQUE,
  denied_at timestamptz NOT NULL,
  reason_code text NOT NULL,
  event_digest text NOT NULL CHECK (event_digest ~ '^[0-9a-f]{64}$')
);

-- All projection-owned rows are FORCE-RLS protected. Only the NOLOGIN function
-- owner receives table DML; the LOGIN relay receives EXECUTE on narrow functions.
DO $rls$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'ai_entitlement_event_receipts','ai_entitlement_consumer_state',
    'ai_entitlement_projection','ai_entitlement_quarantine',
    'ai_entitlement_emergency_denials'
  ] LOOP
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('ALTER TABLE app.%I FORCE ROW LEVEL SECURITY',t);
    EXECUTE format('DROP POLICY IF EXISTS entitlement_owner_scope ON app.%I',t);
    EXECUTE format(
      'CREATE POLICY entitlement_owner_scope ON app.%I TO aiws_entitlement_owner USING (tenant_id::text = current_setting(''app.entitlement_tenant'',true)) WITH CHECK (tenant_id::text = current_setting(''app.entitlement_tenant'',true))',
      t);
  END LOOP;
END
$rls$;
ALTER TABLE app.entitlement_source_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.entitlement_source_keys FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS entitlement_source_keys_owner ON app.entitlement_source_keys;
CREATE POLICY entitlement_source_keys_owner ON app.entitlement_source_keys
  TO aiws_entitlement_owner USING (true) WITH CHECK (true);
ALTER TABLE app.entitlement_emergency_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.entitlement_emergency_keys FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS entitlement_emergency_keys_owner ON app.entitlement_emergency_keys;
CREATE POLICY entitlement_emergency_keys_owner ON app.entitlement_emergency_keys
  TO aiws_entitlement_owner USING (true) WITH CHECK (true);

CREATE OR REPLACE FUNCTION app.fn_entitlement_quarantine(
  p_tenant uuid,p_event uuid,p_subscription uuid,p_seq bigint,p_reason text,p_digest text
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
BEGIN
  PERFORM set_config('app.entitlement_tenant',p_tenant::text,true);
  INSERT INTO app.ai_entitlement_quarantine(tenant_id,event_id,source_subscription_id,
    aggregate_sequence,reason_code,event_digest)
  VALUES(p_tenant,p_event,p_subscription,p_seq,p_reason,p_digest);
END $$;

CREATE OR REPLACE FUNCTION app.fn_apply_entitlement_event(
  p_source_tenant uuid,
  p_event_id uuid,
  p_event_type text,
  p_schema_version smallint,
  p_subscription uuid,
  p_sequence bigint,
  p_generation bigint,
  p_source_tx uuid,
  p_occurred_at_text text,
  p_payload_text text,
  p_payload_sha256 text,
  p_key_id text,
  p_signature_hex text
) RETURNS TABLE(result_status text, receipt_id uuid)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE
  v_tc_tenant uuid; v_secret bytea; v_expected bytea; v_material text;
  v_payload jsonb; v_digest text; v_existing app.ai_entitlement_event_receipts%ROWTYPE;
  v_last bigint; v_last_event uuid; v_last_digest text;
  v_receipt uuid := gen_random_uuid(); v_occurred timestamptz;
  v_status text;
BEGIN
  IF p_schema_version <> 1 OR p_sequence <= 0 OR p_generation <= 0 OR
     p_event_type NOT IN ('commercial.subscription.activated.v1',
       'commercial.subscription.cancelled.v1','commercial.subscription.revoked.v1') THEN
    RAISE EXCEPTION 'unsupported entitlement envelope' USING ERRCODE='22023';
  END IF;
  v_payload := p_payload_text::jsonb;
  IF jsonb_typeof(v_payload) <> 'object' THEN RAISE EXCEPTION 'payload must be object'; END IF;
  v_digest := encode(digest(convert_to(p_payload_text,'UTF8'),'sha256'),'hex');
  IF v_digest <> p_payload_sha256 THEN RAISE EXCEPTION 'payload digest mismatch' USING ERRCODE='28000'; END IF;
  SELECT secret INTO STRICT v_secret FROM app.entitlement_source_keys
   WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|',p_event_id::text,p_event_type,p_schema_version::text,
    p_source_tenant::text,'tenant_subscription',p_subscription::text,
    p_sequence::text,p_generation::text,p_source_tx::text,p_occurred_at_text,
    p_payload_sha256,p_payload_text);
  v_expected := hmac(convert_to(v_material,'UTF8'),v_secret,'sha256');
  IF encode(v_expected,'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid commercial event signature' USING ERRCODE='28000';
  END IF;
  SELECT tc_tenant_id INTO STRICT v_tc_tenant FROM app.entitlement_tenant_mappings
   WHERE source_tenant_id=p_source_tenant AND status='active';
  PERFORM set_config('app.entitlement_tenant',v_tc_tenant::text,true);
  v_occurred := p_occurred_at_text::timestamptz;

  SELECT * INTO v_existing FROM app.ai_entitlement_event_receipts WHERE event_id=p_event_id;
  IF FOUND THEN
    IF v_existing.tenant_id=v_tc_tenant AND v_existing.event_digest=v_digest AND
       v_existing.source_subscription_id=p_subscription AND
       v_existing.aggregate_sequence=p_sequence THEN
      RETURN QUERY SELECT 'replay'::text,v_existing.receipt_id; RETURN;
    END IF;
    PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'event_id_digest_conflict',v_digest);
    RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
  END IF;

  SELECT last_sequence,last_event_id,last_event_digest INTO v_last,v_last_event,v_last_digest
    FROM app.ai_entitlement_consumer_state WHERE source_subscription_id=p_subscription FOR UPDATE;
  IF FOUND THEN
    IF p_sequence <= v_last THEN
      PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,
        CASE WHEN p_sequence=v_last THEN 'sequence_conflict' ELSE 'stale_sequence' END,v_digest);
      RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
    ELSIF p_sequence <> v_last+1 THEN
      PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'sequence_gap',v_digest);
      RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
    END IF;
  ELSIF p_sequence <> 1 THEN
    PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'initial_sequence_gap',v_digest);
    RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM app.ai_entitlement_projection
      WHERE tenant_id=v_tc_tenant AND active_generation > p_generation) THEN
    PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'stale_subscription_generation',v_digest);
    RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
  END IF;
  IF p_event_type='commercial.subscription.activated.v1' THEN
    v_status := 'active';
  ELSIF p_event_type='commercial.subscription.cancelled.v1' THEN
    v_status := 'cancelled';
  ELSE
    v_status := 'revoked';
  END IF;
  IF coalesce(v_payload->>'planVersionId','') !~* '^[0-9a-f-]{36}$' OR
     coalesce(v_payload->>'planVersionNumber','') !~ '^[1-9][0-9]*$' OR
     coalesce(v_payload->>'periodStart','') = '' OR coalesce(v_payload->>'periodEnd','') = '' OR
     jsonb_typeof(v_payload->'operationAllowlist') <> 'array' OR
     jsonb_typeof(v_payload->'modelAllowlist') <> 'array' OR
     jsonb_typeof(v_payload->'limits') <> 'object' OR
     coalesce(v_payload->>'planSnapshotDigest','') !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'invalid projection payload' USING ERRCODE='22023';
  END IF;

  INSERT INTO app.ai_entitlement_event_receipts(event_id,tenant_id,source_tenant_id,
    source_subscription_id,aggregate_sequence,event_type,event_digest,receipt_id)
  VALUES(p_event_id,v_tc_tenant,p_source_tenant,p_subscription,p_sequence,p_event_type,v_digest,v_receipt);
  INSERT INTO app.ai_entitlement_consumer_state(source_subscription_id,tenant_id,source_tenant_id,
    last_sequence,last_event_id,last_event_digest)
  VALUES(p_subscription,v_tc_tenant,p_source_tenant,p_sequence,p_event_id,v_digest)
  ON CONFLICT(source_subscription_id) DO UPDATE SET last_sequence=EXCLUDED.last_sequence,
    last_event_id=EXCLUDED.last_event_id,last_event_digest=EXCLUDED.last_event_digest,
    updated_at=clock_timestamp();
  INSERT INTO app.ai_entitlement_projection(tenant_id,source_tenant_id,source_subscription_id,
    active_generation,plan_version_id,plan_version_number,subscription_status,period_start,period_end,
    operation_allowlist,model_allowlist,limits,plan_snapshot_digest,source_aggregate_sequence,
    source_event_id,source_event_digest,source_occurred_at,revoked_at,projection_version)
  VALUES(v_tc_tenant,p_source_tenant,p_subscription,p_generation,
    (v_payload->>'planVersionId')::uuid,(v_payload->>'planVersionNumber')::integer,v_status,
    (v_payload->>'periodStart')::timestamptz,(v_payload->>'periodEnd')::timestamptz,
    v_payload->'operationAllowlist',v_payload->'modelAllowlist',v_payload->'limits',
    v_payload->>'planSnapshotDigest',p_sequence,p_event_id,v_digest,v_occurred,
    CASE WHEN v_status='revoked' THEN clock_timestamp() ELSE NULL END,1)
  ON CONFLICT(tenant_id) DO UPDATE SET source_tenant_id=EXCLUDED.source_tenant_id,
    source_subscription_id=EXCLUDED.source_subscription_id,active_generation=EXCLUDED.active_generation,
    plan_version_id=EXCLUDED.plan_version_id,plan_version_number=EXCLUDED.plan_version_number,
    subscription_status=EXCLUDED.subscription_status,period_start=EXCLUDED.period_start,
    period_end=EXCLUDED.period_end,operation_allowlist=EXCLUDED.operation_allowlist,
    model_allowlist=EXCLUDED.model_allowlist,limits=EXCLUDED.limits,
    plan_snapshot_digest=EXCLUDED.plan_snapshot_digest,
    source_aggregate_sequence=EXCLUDED.source_aggregate_sequence,source_event_id=EXCLUDED.source_event_id,
    source_event_digest=EXCLUDED.source_event_digest,source_occurred_at=EXCLUDED.source_occurred_at,
    revoked_at=EXCLUDED.revoked_at,freshness_confirmed_at=NULL,freshness_deadline=NULL,
    projection_version=app.ai_entitlement_projection.projection_version+1,applied_at=clock_timestamp();
  RETURN QUERY SELECT 'applied'::text,v_receipt;
END $$;

CREATE OR REPLACE FUNCTION app.fn_confirm_entitlement_freshness(
  p_source_tenant uuid,p_subscription uuid,p_sequence bigint,p_confirmation_id uuid,
  p_confirmed_at_text text,p_key_id text,p_signature_hex text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE v_tenant uuid; v_secret bytea; v_material text; v_confirmed timestamptz;
BEGIN
  SELECT tc_tenant_id INTO STRICT v_tenant FROM app.entitlement_tenant_mappings
    WHERE source_tenant_id=p_source_tenant AND status='active';
  SELECT secret INTO STRICT v_secret FROM app.entitlement_source_keys WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|','freshness',p_source_tenant::text,p_subscription::text,
    p_sequence::text,p_confirmation_id::text,p_confirmed_at_text);
  IF encode(hmac(convert_to(v_material,'UTF8'),v_secret,'sha256'),'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid freshness signature' USING ERRCODE='28000';
  END IF;
  v_confirmed := p_confirmed_at_text::timestamptz;
  IF v_confirmed > clock_timestamp()+interval '5 seconds' OR
     v_confirmed < clock_timestamp()-interval '60 seconds' THEN
    RETURN false;
  END IF;
  PERFORM set_config('app.entitlement_tenant',v_tenant::text,true);
  UPDATE app.ai_entitlement_projection p SET freshness_confirmed_at=v_confirmed,
    freshness_deadline=LEAST(v_confirmed+interval '60 seconds',clock_timestamp()+interval '60 seconds')
   WHERE p.tenant_id=v_tenant AND p.source_tenant_id=p_source_tenant
     AND p.source_subscription_id=p_subscription AND p.source_aggregate_sequence=p_sequence
     AND p.subscription_status='active' AND p.revoked_at IS NULL;
  RETURN FOUND;
END $$;

CREATE OR REPLACE FUNCTION app.fn_apply_emergency_deny(
  p_source_tenant uuid,p_subscription uuid,p_generation bigint,p_event_id uuid,
  p_revocation_generation bigint,p_denied_at_text text,p_reason text,
  p_key_id text,p_signature_hex text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE v_tenant uuid; v_secret bytea; v_material text; v_digest text;
BEGIN
  IF p_revocation_generation <= 0 OR length(p_reason) NOT BETWEEN 1 AND 64 THEN
    RAISE EXCEPTION 'invalid emergency denial envelope' USING ERRCODE='22023';
  END IF;
  SELECT tc_tenant_id INTO STRICT v_tenant FROM app.entitlement_tenant_mappings
    WHERE source_tenant_id=p_source_tenant AND status='active';
  SELECT secret INTO STRICT v_secret FROM app.entitlement_emergency_keys
    WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|','emergency-deny',p_source_tenant::text,p_subscription::text,
    p_generation::text,p_event_id::text,p_revocation_generation::text,p_denied_at_text,p_reason);
  v_digest := encode(digest(convert_to(v_material,'UTF8'),'sha256'),'hex');
  IF encode(hmac(convert_to(v_material,'UTF8'),v_secret,'sha256'),'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid emergency deny signature' USING ERRCODE='28000';
  END IF;
  PERFORM set_config('app.entitlement_tenant',v_tenant::text,true);
  INSERT INTO app.ai_entitlement_emergency_denials(tenant_id,source_tenant_id,source_subscription_id,
    revocation_generation,event_id,denied_at,reason_code,event_digest)
  VALUES(v_tenant,p_source_tenant,p_subscription,p_revocation_generation,p_event_id,
    p_denied_at_text::timestamptz,p_reason,v_digest)
  ON CONFLICT(tenant_id) DO UPDATE SET source_tenant_id=EXCLUDED.source_tenant_id,
    source_subscription_id=EXCLUDED.source_subscription_id,
    revocation_generation=EXCLUDED.revocation_generation,event_id=EXCLUDED.event_id,
    denied_at=EXCLUDED.denied_at,reason_code=EXCLUDED.reason_code,event_digest=EXCLUDED.event_digest
  WHERE app.ai_entitlement_emergency_denials.revocation_generation < EXCLUDED.revocation_generation;
  RETURN FOUND;
END $$;

GRANT SELECT ON app.entitlement_tenant_mappings TO aiws_entitlement_owner;

-- Owner role owns the protected data/functions but has NOBYPASSRLS.
ALTER TABLE app.ai_entitlement_event_receipts OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_consumer_state OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_projection OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_quarantine OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_emergency_denials OWNER TO aiws_entitlement_owner;
ALTER TABLE app.entitlement_source_keys OWNER TO aiws_entitlement_owner;
ALTER TABLE app.entitlement_emergency_keys OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_entitlement_quarantine(uuid,uuid,uuid,bigint,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_apply_entitlement_event(uuid,uuid,text,smallint,uuid,bigint,bigint,uuid,text,text,text,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_confirm_entitlement_freshness(uuid,uuid,bigint,uuid,text,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_apply_emergency_deny(uuid,uuid,bigint,uuid,bigint,text,text,text,text) OWNER TO aiws_entitlement_owner;

REVOKE ALL ON ALL TABLES IN SCHEMA app FROM PUBLIC, aiws_entitlement_relay;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA app FROM PUBLIC, aiws_entitlement_relay;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.fn_apply_entitlement_event(uuid,uuid,text,smallint,uuid,bigint,bigint,uuid,text,text,text,text,text) TO aiws_entitlement_relay;
GRANT EXECUTE ON FUNCTION app.fn_confirm_entitlement_freshness(uuid,uuid,bigint,uuid,text,text,text) TO aiws_entitlement_relay;
GRANT EXECUTE ON FUNCTION app.fn_apply_emergency_deny(uuid,uuid,bigint,uuid,bigint,text,text,text,text) TO aiws_entitlement_relay;
),
  source_aggregate_sequence bigint NOT NULL CHECK (source_aggregate_sequence > 0),
  source_event_id uuid NOT NULL,
  source_event_digest text NOT NULL CHECK (source_event_digest ~ '^[0-9a-f]{64}$'),
  source_occurred_at timestamptz NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  freshness_confirmed_at timestamptz,
  freshness_deadline timestamptz,
  revoked_at timestamptz,
  projection_version bigint NOT NULL DEFAULT 1 CHECK (projection_version > 0),
  CHECK ((freshness_confirmed_at IS NULL) = (freshness_deadline IS NULL)),
  CHECK (freshness_deadline IS NULL OR freshness_deadline <= freshness_confirmed_at + interval '60 seconds')
);
CREATE INDEX IF NOT EXISTS ai_entitlement_projection_admission_idx
  ON app.ai_entitlement_projection(subscription_status, freshness_deadline);
CREATE TABLE IF NOT EXISTS app.ai_entitlement_quarantine (
  quarantine_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES app.tenants(id) ON DELETE RESTRICT,
  event_id uuid,
  source_subscription_id uuid,
  aggregate_sequence bigint,
  reason_code text NOT NULL,
  event_digest text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS ai_entitlement_quarantine_tenant_idx
  ON app.ai_entitlement_quarantine(tenant_id, created_at DESC);
CREATE TABLE IF NOT EXISTS app.ai_entitlement_emergency_denials (
  tenant_id uuid PRIMARY KEY REFERENCES app.tenants(id) ON DELETE RESTRICT,
  source_tenant_id uuid NOT NULL,
  source_subscription_id uuid NOT NULL,
  revocation_generation bigint NOT NULL CHECK (revocation_generation > 0),
  event_id uuid NOT NULL UNIQUE,
  denied_at timestamptz NOT NULL,
  reason_code text NOT NULL,
  event_digest text NOT NULL CHECK (event_digest ~ '^[0-9a-f]{64}$')
);

-- All projection-owned rows are FORCE-RLS protected. Only the NOLOGIN function
-- owner receives table DML; the LOGIN relay receives EXECUTE on narrow functions.
DO $rls$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'ai_entitlement_event_receipts','ai_entitlement_consumer_state',
    'ai_entitlement_projection','ai_entitlement_quarantine',
    'ai_entitlement_emergency_denials'
  ] LOOP
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('ALTER TABLE app.%I FORCE ROW LEVEL SECURITY',t);
    EXECUTE format('DROP POLICY IF EXISTS entitlement_owner_scope ON app.%I',t);
    EXECUTE format(
      'CREATE POLICY entitlement_owner_scope ON app.%I TO aiws_entitlement_owner USING (tenant_id::text = current_setting(''app.entitlement_tenant'',true)) WITH CHECK (tenant_id::text = current_setting(''app.entitlement_tenant'',true))',
      t);
  END LOOP;
END
$rls$;
ALTER TABLE app.entitlement_source_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.entitlement_source_keys FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS entitlement_source_keys_owner ON app.entitlement_source_keys;
CREATE POLICY entitlement_source_keys_owner ON app.entitlement_source_keys
  TO aiws_entitlement_owner USING (true) WITH CHECK (true);
ALTER TABLE app.entitlement_emergency_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.entitlement_emergency_keys FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS entitlement_emergency_keys_owner ON app.entitlement_emergency_keys;
CREATE POLICY entitlement_emergency_keys_owner ON app.entitlement_emergency_keys
  TO aiws_entitlement_owner USING (true) WITH CHECK (true);

CREATE OR REPLACE FUNCTION app.fn_entitlement_quarantine(
  p_tenant uuid,p_event uuid,p_subscription uuid,p_seq bigint,p_reason text,p_digest text
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
BEGIN
  PERFORM set_config('app.entitlement_tenant',p_tenant::text,true);
  INSERT INTO app.ai_entitlement_quarantine(tenant_id,event_id,source_subscription_id,
    aggregate_sequence,reason_code,event_digest)
  VALUES(p_tenant,p_event,p_subscription,p_seq,p_reason,p_digest);
END $$;

CREATE OR REPLACE FUNCTION app.fn_apply_entitlement_event(
  p_source_tenant uuid,
  p_event_id uuid,
  p_event_type text,
  p_schema_version smallint,
  p_subscription uuid,
  p_sequence bigint,
  p_generation bigint,
  p_source_tx uuid,
  p_occurred_at_text text,
  p_payload_text text,
  p_payload_sha256 text,
  p_key_id text,
  p_signature_hex text
) RETURNS TABLE(result_status text, receipt_id uuid)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE
  v_tc_tenant uuid; v_secret bytea; v_expected bytea; v_material text;
  v_payload jsonb; v_digest text; v_existing app.ai_entitlement_event_receipts%ROWTYPE;
  v_last bigint; v_last_event uuid; v_last_digest text;
  v_receipt uuid := gen_random_uuid(); v_occurred timestamptz;
  v_status text;
BEGIN
  IF p_schema_version <> 1 OR p_sequence <= 0 OR p_generation <= 0 OR
     p_event_type NOT IN ('commercial.subscription.activated.v1',
       'commercial.subscription.cancelled.v1','commercial.subscription.revoked.v1') THEN
    RAISE EXCEPTION 'unsupported entitlement envelope' USING ERRCODE='22023';
  END IF;
  v_payload := p_payload_text::jsonb;
  IF jsonb_typeof(v_payload) <> 'object' THEN RAISE EXCEPTION 'payload must be object'; END IF;
  v_digest := encode(digest(convert_to(p_payload_text,'UTF8'),'sha256'),'hex');
  IF v_digest <> p_payload_sha256 THEN RAISE EXCEPTION 'payload digest mismatch' USING ERRCODE='28000'; END IF;
  SELECT secret INTO STRICT v_secret FROM app.entitlement_source_keys
   WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|',p_event_id::text,p_event_type,p_schema_version::text,
    p_source_tenant::text,'tenant_subscription',p_subscription::text,
    p_sequence::text,p_generation::text,p_source_tx::text,p_occurred_at_text,
    p_payload_sha256,p_payload_text);
  v_expected := hmac(convert_to(v_material,'UTF8'),v_secret,'sha256');
  IF encode(v_expected,'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid commercial event signature' USING ERRCODE='28000';
  END IF;
  SELECT tc_tenant_id INTO STRICT v_tc_tenant FROM app.entitlement_tenant_mappings
   WHERE source_tenant_id=p_source_tenant AND status='active';
  PERFORM set_config('app.entitlement_tenant',v_tc_tenant::text,true);
  v_occurred := p_occurred_at_text::timestamptz;

  SELECT * INTO v_existing FROM app.ai_entitlement_event_receipts WHERE event_id=p_event_id;
  IF FOUND THEN
    IF v_existing.tenant_id=v_tc_tenant AND v_existing.event_digest=v_digest AND
       v_existing.source_subscription_id=p_subscription AND
       v_existing.aggregate_sequence=p_sequence THEN
      RETURN QUERY SELECT 'replay'::text,v_existing.receipt_id; RETURN;
    END IF;
    PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'event_id_digest_conflict',v_digest);
    RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
  END IF;

  SELECT last_sequence,last_event_id,last_event_digest INTO v_last,v_last_event,v_last_digest
    FROM app.ai_entitlement_consumer_state WHERE source_subscription_id=p_subscription FOR UPDATE;
  IF FOUND THEN
    IF p_sequence <= v_last THEN
      PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,
        CASE WHEN p_sequence=v_last THEN 'sequence_conflict' ELSE 'stale_sequence' END,v_digest);
      RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
    ELSIF p_sequence <> v_last+1 THEN
      PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'sequence_gap',v_digest);
      RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
    END IF;
  ELSIF p_sequence <> 1 THEN
    PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'initial_sequence_gap',v_digest);
    RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM app.ai_entitlement_projection
      WHERE tenant_id=v_tc_tenant AND active_generation > p_generation) THEN
    PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'stale_subscription_generation',v_digest);
    RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
  END IF;
  IF p_event_type='commercial.subscription.activated.v1' THEN
    v_status := 'active';
  ELSIF p_event_type='commercial.subscription.cancelled.v1' THEN
    v_status := 'cancelled';
  ELSE
    v_status := 'revoked';
  END IF;
  IF coalesce(v_payload->>'planVersionId','') !~* '^[0-9a-f-]{36}$' OR
     coalesce(v_payload->>'planVersionNumber','') !~ '^[1-9][0-9]*$' OR
     coalesce(v_payload->>'periodStart','') = '' OR coalesce(v_payload->>'periodEnd','') = '' OR
     jsonb_typeof(v_payload->'operationAllowlist') <> 'array' OR
     jsonb_typeof(v_payload->'modelAllowlist') <> 'array' OR
     jsonb_typeof(v_payload->'limits') <> 'object' OR
     coalesce(v_payload->>'planSnapshotDigest','') !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'invalid projection payload' USING ERRCODE='22023';
  END IF;

  INSERT INTO app.ai_entitlement_event_receipts(event_id,tenant_id,source_tenant_id,
    source_subscription_id,aggregate_sequence,event_type,event_digest,receipt_id)
  VALUES(p_event_id,v_tc_tenant,p_source_tenant,p_subscription,p_sequence,p_event_type,v_digest,v_receipt);
  INSERT INTO app.ai_entitlement_consumer_state(source_subscription_id,tenant_id,source_tenant_id,
    last_sequence,last_event_id,last_event_digest)
  VALUES(p_subscription,v_tc_tenant,p_source_tenant,p_sequence,p_event_id,v_digest)
  ON CONFLICT(source_subscription_id) DO UPDATE SET last_sequence=EXCLUDED.last_sequence,
    last_event_id=EXCLUDED.last_event_id,last_event_digest=EXCLUDED.last_event_digest,
    updated_at=clock_timestamp();
  INSERT INTO app.ai_entitlement_projection(tenant_id,source_tenant_id,source_subscription_id,
    active_generation,plan_version_id,plan_version_number,subscription_status,period_start,period_end,
    operation_allowlist,model_allowlist,limits,plan_snapshot_digest,source_aggregate_sequence,
    source_event_id,source_event_digest,source_occurred_at,revoked_at,projection_version)
  VALUES(v_tc_tenant,p_source_tenant,p_subscription,p_generation,
    (v_payload->>'planVersionId')::uuid,(v_payload->>'planVersionNumber')::integer,v_status,
    (v_payload->>'periodStart')::timestamptz,(v_payload->>'periodEnd')::timestamptz,
    v_payload->'operationAllowlist',v_payload->'modelAllowlist',v_payload->'limits',
    v_payload->>'planSnapshotDigest',p_sequence,p_event_id,v_digest,v_occurred,
    CASE WHEN v_status='revoked' THEN clock_timestamp() ELSE NULL END,1)
  ON CONFLICT(tenant_id) DO UPDATE SET source_tenant_id=EXCLUDED.source_tenant_id,
    source_subscription_id=EXCLUDED.source_subscription_id,active_generation=EXCLUDED.active_generation,
    plan_version_id=EXCLUDED.plan_version_id,plan_version_number=EXCLUDED.plan_version_number,
    subscription_status=EXCLUDED.subscription_status,period_start=EXCLUDED.period_start,
    period_end=EXCLUDED.period_end,operation_allowlist=EXCLUDED.operation_allowlist,
    model_allowlist=EXCLUDED.model_allowlist,limits=EXCLUDED.limits,
    plan_snapshot_digest=EXCLUDED.plan_snapshot_digest,
    source_aggregate_sequence=EXCLUDED.source_aggregate_sequence,source_event_id=EXCLUDED.source_event_id,
    source_event_digest=EXCLUDED.source_event_digest,source_occurred_at=EXCLUDED.source_occurred_at,
    revoked_at=EXCLUDED.revoked_at,freshness_confirmed_at=NULL,freshness_deadline=NULL,
    projection_version=app.ai_entitlement_projection.projection_version+1,applied_at=clock_timestamp();
  RETURN QUERY SELECT 'applied'::text,v_receipt;
END $$;

CREATE OR REPLACE FUNCTION app.fn_confirm_entitlement_freshness(
  p_source_tenant uuid,p_subscription uuid,p_sequence bigint,p_confirmation_id uuid,
  p_confirmed_at_text text,p_key_id text,p_signature_hex text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE v_tenant uuid; v_secret bytea; v_material text; v_confirmed timestamptz;
BEGIN
  SELECT tc_tenant_id INTO STRICT v_tenant FROM app.entitlement_tenant_mappings
    WHERE source_tenant_id=p_source_tenant AND status='active';
  SELECT secret INTO STRICT v_secret FROM app.entitlement_source_keys WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|','freshness',p_source_tenant::text,p_subscription::text,
    p_sequence::text,p_confirmation_id::text,p_confirmed_at_text);
  IF encode(hmac(convert_to(v_material,'UTF8'),v_secret,'sha256'),'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid freshness signature' USING ERRCODE='28000';
  END IF;
  v_confirmed := p_confirmed_at_text::timestamptz;
  IF v_confirmed > clock_timestamp()+interval '5 seconds' OR
     v_confirmed < clock_timestamp()-interval '60 seconds' THEN
    RETURN false;
  END IF;
  PERFORM set_config('app.entitlement_tenant',v_tenant::text,true);
  UPDATE app.ai_entitlement_projection p SET freshness_confirmed_at=v_confirmed,
    freshness_deadline=LEAST(v_confirmed+interval '60 seconds',clock_timestamp()+interval '60 seconds')
   WHERE p.tenant_id=v_tenant AND p.source_tenant_id=p_source_tenant
     AND p.source_subscription_id=p_subscription AND p.source_aggregate_sequence=p_sequence
     AND p.subscription_status='active' AND p.revoked_at IS NULL;
  RETURN FOUND;
END $$;

CREATE OR REPLACE FUNCTION app.fn_apply_emergency_deny(
  p_source_tenant uuid,p_subscription uuid,p_generation bigint,p_event_id uuid,
  p_revocation_generation bigint,p_denied_at_text text,p_reason text,
  p_key_id text,p_signature_hex text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE v_tenant uuid; v_secret bytea; v_material text; v_digest text;
BEGIN
  IF p_revocation_generation <= 0 OR length(p_reason) NOT BETWEEN 1 AND 64 THEN
    RAISE EXCEPTION 'invalid emergency denial envelope' USING ERRCODE='22023';
  END IF;
  SELECT tc_tenant_id INTO STRICT v_tenant FROM app.entitlement_tenant_mappings
    WHERE source_tenant_id=p_source_tenant AND status='active';
  SELECT secret INTO STRICT v_secret FROM app.entitlement_emergency_keys
    WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|','emergency-deny',p_source_tenant::text,p_subscription::text,
    p_generation::text,p_event_id::text,p_revocation_generation::text,p_denied_at_text,p_reason);
  v_digest := encode(digest(convert_to(v_material,'UTF8'),'sha256'),'hex');
  IF encode(hmac(convert_to(v_material,'UTF8'),v_secret,'sha256'),'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid emergency deny signature' USING ERRCODE='28000';
  END IF;
  PERFORM set_config('app.entitlement_tenant',v_tenant::text,true);
  INSERT INTO app.ai_entitlement_emergency_denials(tenant_id,source_tenant_id,source_subscription_id,
    revocation_generation,event_id,denied_at,reason_code,event_digest)
  VALUES(v_tenant,p_source_tenant,p_subscription,p_revocation_generation,p_event_id,
    p_denied_at_text::timestamptz,p_reason,v_digest)
  ON CONFLICT(tenant_id) DO UPDATE SET source_tenant_id=EXCLUDED.source_tenant_id,
    source_subscription_id=EXCLUDED.source_subscription_id,
    revocation_generation=EXCLUDED.revocation_generation,event_id=EXCLUDED.event_id,
    denied_at=EXCLUDED.denied_at,reason_code=EXCLUDED.reason_code,event_digest=EXCLUDED.event_digest
  WHERE app.ai_entitlement_emergency_denials.revocation_generation < EXCLUDED.revocation_generation;
  RETURN FOUND;
END $$;

GRANT SELECT ON app.entitlement_tenant_mappings TO aiws_entitlement_owner;

-- Owner role owns the protected data/functions but has NOBYPASSRLS.
ALTER TABLE app.ai_entitlement_event_receipts OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_consumer_state OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_projection OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_quarantine OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_emergency_denials OWNER TO aiws_entitlement_owner;
ALTER TABLE app.entitlement_source_keys OWNER TO aiws_entitlement_owner;
ALTER TABLE app.entitlement_emergency_keys OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_entitlement_quarantine(uuid,uuid,uuid,bigint,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_apply_entitlement_event(uuid,uuid,text,smallint,uuid,bigint,bigint,uuid,text,text,text,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_confirm_entitlement_freshness(uuid,uuid,bigint,uuid,text,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_apply_emergency_deny(uuid,uuid,bigint,uuid,bigint,text,text,text,text) OWNER TO aiws_entitlement_owner;

REVOKE ALL ON ALL TABLES IN SCHEMA app FROM PUBLIC, aiws_entitlement_relay;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA app FROM PUBLIC, aiws_entitlement_relay;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.fn_apply_entitlement_event(uuid,uuid,text,smallint,uuid,bigint,bigint,uuid,text,text,text,text,text) TO aiws_entitlement_relay;
GRANT EXECUTE ON FUNCTION app.fn_confirm_entitlement_freshness(uuid,uuid,bigint,uuid,text,text,text) TO aiws_entitlement_relay;
GRANT EXECUTE ON FUNCTION app.fn_apply_emergency_deny(uuid,uuid,bigint,uuid,bigint,text,text,text,text) TO aiws_entitlement_relay;
 THEN
    RAISE EXCEPTION 'invalid projection payload' USING ERRCODE='22023';
  END IF;

  INSERT INTO app.ai_entitlement_event_receipts(event_id,tenant_id,source_tenant_id,
    source_subscription_id,aggregate_sequence,event_type,event_digest,receipt_id)
  VALUES(p_event_id,v_tc_tenant,p_source_tenant,p_subscription,p_sequence,p_event_type,v_digest,v_receipt);
  INSERT INTO app.ai_entitlement_consumer_state(source_subscription_id,tenant_id,source_tenant_id,
    last_sequence,last_event_id,last_event_digest)
  VALUES(p_subscription,v_tc_tenant,p_source_tenant,p_sequence,p_event_id,v_digest)
  ON CONFLICT(source_subscription_id) DO UPDATE SET last_sequence=EXCLUDED.last_sequence,
    last_event_id=EXCLUDED.last_event_id,last_event_digest=EXCLUDED.last_event_digest,
    updated_at=clock_timestamp();
  INSERT INTO app.ai_entitlement_projection(tenant_id,source_tenant_id,source_subscription_id,
    active_generation,plan_version_id,plan_version_number,subscription_status,period_start,period_end,
    operation_allowlist,model_allowlist,limits,plan_snapshot_digest,source_aggregate_sequence,
    source_event_id,source_event_digest,source_occurred_at,revoked_at,projection_version)
  VALUES(v_tc_tenant,p_source_tenant,p_subscription,p_generation,
    (v_payload->>'planVersionId')::uuid,(v_payload->>'planVersionNumber')::integer,v_status,
    (v_payload->>'periodStart')::timestamptz,(v_payload->>'periodEnd')::timestamptz,
    v_payload->'operationAllowlist',v_payload->'modelAllowlist',v_payload->'limits',
    v_payload->>'planSnapshotDigest',p_sequence,p_event_id,v_digest,v_occurred,
    CASE WHEN v_status='revoked' THEN clock_timestamp() ELSE NULL END,1)
  ON CONFLICT(tenant_id) DO UPDATE SET source_tenant_id=EXCLUDED.source_tenant_id,
    source_subscription_id=EXCLUDED.source_subscription_id,active_generation=EXCLUDED.active_generation,
    plan_version_id=EXCLUDED.plan_version_id,plan_version_number=EXCLUDED.plan_version_number,
    subscription_status=EXCLUDED.subscription_status,period_start=EXCLUDED.period_start,
    period_end=EXCLUDED.period_end,operation_allowlist=EXCLUDED.operation_allowlist,
    model_allowlist=EXCLUDED.model_allowlist,limits=EXCLUDED.limits,
    plan_snapshot_digest=EXCLUDED.plan_snapshot_digest,
    source_aggregate_sequence=EXCLUDED.source_aggregate_sequence,source_event_id=EXCLUDED.source_event_id,
    source_event_digest=EXCLUDED.source_event_digest,source_occurred_at=EXCLUDED.source_occurred_at,
    revoked_at=EXCLUDED.revoked_at,freshness_confirmed_at=NULL,freshness_deadline=NULL,
    projection_version=app.ai_entitlement_projection.projection_version+1,applied_at=clock_timestamp();
  RETURN QUERY SELECT 'applied'::text,v_receipt;
END $$;

CREATE OR REPLACE FUNCTION app.fn_confirm_entitlement_freshness(
  p_source_tenant uuid,p_subscription uuid,p_sequence bigint,p_confirmation_id uuid,
  p_confirmed_at_text text,p_key_id text,p_signature_hex text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE v_tenant uuid; v_secret bytea; v_material text; v_confirmed timestamptz;
BEGIN
  SELECT tc_tenant_id INTO STRICT v_tenant FROM app.entitlement_tenant_mappings
    WHERE source_tenant_id=p_source_tenant AND status='active';
  SELECT secret INTO STRICT v_secret FROM app.entitlement_source_keys WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|','freshness',p_source_tenant::text,p_subscription::text,
    p_sequence::text,p_confirmation_id::text,p_confirmed_at_text);
  IF encode(hmac(convert_to(v_material,'UTF8'),v_secret,'sha256'),'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid freshness signature' USING ERRCODE='28000';
  END IF;
  v_confirmed := p_confirmed_at_text::timestamptz;
  IF v_confirmed > clock_timestamp()+interval '5 seconds' OR
     v_confirmed < clock_timestamp()-interval '60 seconds' THEN
    RETURN false;
  END IF;
  PERFORM set_config('app.entitlement_tenant',v_tenant::text,true);
  UPDATE app.ai_entitlement_projection p SET freshness_confirmed_at=v_confirmed,
    freshness_deadline=LEAST(v_confirmed+interval '60 seconds',clock_timestamp()+interval '60 seconds')
   WHERE p.tenant_id=v_tenant AND p.source_tenant_id=p_source_tenant
     AND p.source_subscription_id=p_subscription AND p.source_aggregate_sequence=p_sequence
     AND p.subscription_status='active' AND p.revoked_at IS NULL;
  RETURN FOUND;
END $$;

CREATE OR REPLACE FUNCTION app.fn_apply_emergency_deny(
  p_source_tenant uuid,p_subscription uuid,p_generation bigint,p_event_id uuid,
  p_revocation_generation bigint,p_denied_at_text text,p_reason text,
  p_key_id text,p_signature_hex text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE v_tenant uuid; v_secret bytea; v_material text; v_digest text;
BEGIN
  IF p_revocation_generation <= 0 OR length(p_reason) NOT BETWEEN 1 AND 64 THEN
    RAISE EXCEPTION 'invalid emergency denial envelope' USING ERRCODE='22023';
  END IF;
  SELECT tc_tenant_id INTO STRICT v_tenant FROM app.entitlement_tenant_mappings
    WHERE source_tenant_id=p_source_tenant AND status='active';
  SELECT secret INTO STRICT v_secret FROM app.entitlement_emergency_keys
    WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|','emergency-deny',p_source_tenant::text,p_subscription::text,
    p_generation::text,p_event_id::text,p_revocation_generation::text,p_denied_at_text,p_reason);
  v_digest := encode(digest(convert_to(v_material,'UTF8'),'sha256'),'hex');
  IF encode(hmac(convert_to(v_material,'UTF8'),v_secret,'sha256'),'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid emergency deny signature' USING ERRCODE='28000';
  END IF;
  PERFORM set_config('app.entitlement_tenant',v_tenant::text,true);
  INSERT INTO app.ai_entitlement_emergency_denials(tenant_id,source_tenant_id,source_subscription_id,
    revocation_generation,event_id,denied_at,reason_code,event_digest)
  VALUES(v_tenant,p_source_tenant,p_subscription,p_revocation_generation,p_event_id,
    p_denied_at_text::timestamptz,p_reason,v_digest)
  ON CONFLICT(tenant_id) DO UPDATE SET source_tenant_id=EXCLUDED.source_tenant_id,
    source_subscription_id=EXCLUDED.source_subscription_id,
    revocation_generation=EXCLUDED.revocation_generation,event_id=EXCLUDED.event_id,
    denied_at=EXCLUDED.denied_at,reason_code=EXCLUDED.reason_code,event_digest=EXCLUDED.event_digest
  WHERE app.ai_entitlement_emergency_denials.revocation_generation < EXCLUDED.revocation_generation;
  RETURN FOUND;
END $$;

GRANT SELECT ON app.entitlement_tenant_mappings TO aiws_entitlement_owner;

-- Owner role owns the protected data/functions but has NOBYPASSRLS.
ALTER TABLE app.ai_entitlement_event_receipts OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_consumer_state OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_projection OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_quarantine OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_emergency_denials OWNER TO aiws_entitlement_owner;
ALTER TABLE app.entitlement_source_keys OWNER TO aiws_entitlement_owner;
ALTER TABLE app.entitlement_emergency_keys OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_entitlement_quarantine(uuid,uuid,uuid,bigint,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_apply_entitlement_event(uuid,uuid,text,smallint,uuid,bigint,bigint,uuid,text,text,text,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_confirm_entitlement_freshness(uuid,uuid,bigint,uuid,text,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_apply_emergency_deny(uuid,uuid,bigint,uuid,bigint,text,text,text,text) OWNER TO aiws_entitlement_owner;

REVOKE ALL ON ALL TABLES IN SCHEMA app FROM PUBLIC, aiws_entitlement_relay;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA app FROM PUBLIC, aiws_entitlement_relay;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.fn_apply_entitlement_event(uuid,uuid,text,smallint,uuid,bigint,bigint,uuid,text,text,text,text,text) TO aiws_entitlement_relay;
GRANT EXECUTE ON FUNCTION app.fn_confirm_entitlement_freshness(uuid,uuid,bigint,uuid,text,text,text) TO aiws_entitlement_relay;
GRANT EXECUTE ON FUNCTION app.fn_apply_emergency_deny(uuid,uuid,bigint,uuid,bigint,text,text,text,text) TO aiws_entitlement_relay;
),
  approval_evidence_digest text NOT NULL CHECK (approval_evidence_digest ~ '^[0-9a-f]{64}
  source_aggregate_sequence bigint NOT NULL CHECK (source_aggregate_sequence > 0),
  source_event_id uuid NOT NULL,
  source_event_digest text NOT NULL CHECK (source_event_digest ~ '^[0-9a-f]{64}$'),
  source_occurred_at timestamptz NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  freshness_confirmed_at timestamptz,
  freshness_deadline timestamptz,
  revoked_at timestamptz,
  projection_version bigint NOT NULL DEFAULT 1 CHECK (projection_version > 0),
  CHECK ((freshness_confirmed_at IS NULL) = (freshness_deadline IS NULL)),
  CHECK (freshness_deadline IS NULL OR freshness_deadline <= freshness_confirmed_at + interval '60 seconds')
);
CREATE INDEX IF NOT EXISTS ai_entitlement_projection_admission_idx
  ON app.ai_entitlement_projection(subscription_status, freshness_deadline);
CREATE TABLE IF NOT EXISTS app.ai_entitlement_quarantine (
  quarantine_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES app.tenants(id) ON DELETE RESTRICT,
  event_id uuid,
  source_subscription_id uuid,
  aggregate_sequence bigint,
  reason_code text NOT NULL,
  event_digest text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS ai_entitlement_quarantine_tenant_idx
  ON app.ai_entitlement_quarantine(tenant_id, created_at DESC);
CREATE TABLE IF NOT EXISTS app.ai_entitlement_emergency_denials (
  tenant_id uuid PRIMARY KEY REFERENCES app.tenants(id) ON DELETE RESTRICT,
  source_tenant_id uuid NOT NULL,
  source_subscription_id uuid NOT NULL,
  revocation_generation bigint NOT NULL CHECK (revocation_generation > 0),
  event_id uuid NOT NULL UNIQUE,
  denied_at timestamptz NOT NULL,
  reason_code text NOT NULL,
  event_digest text NOT NULL CHECK (event_digest ~ '^[0-9a-f]{64}$')
);

-- All projection-owned rows are FORCE-RLS protected. Only the NOLOGIN function
-- owner receives table DML; the LOGIN relay receives EXECUTE on narrow functions.
DO $rls$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'ai_entitlement_event_receipts','ai_entitlement_consumer_state',
    'ai_entitlement_projection','ai_entitlement_quarantine',
    'ai_entitlement_emergency_denials'
  ] LOOP
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('ALTER TABLE app.%I FORCE ROW LEVEL SECURITY',t);
    EXECUTE format('DROP POLICY IF EXISTS entitlement_owner_scope ON app.%I',t);
    EXECUTE format(
      'CREATE POLICY entitlement_owner_scope ON app.%I TO aiws_entitlement_owner USING (tenant_id::text = current_setting(''app.entitlement_tenant'',true)) WITH CHECK (tenant_id::text = current_setting(''app.entitlement_tenant'',true))',
      t);
  END LOOP;
END
$rls$;
ALTER TABLE app.entitlement_source_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.entitlement_source_keys FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS entitlement_source_keys_owner ON app.entitlement_source_keys;
CREATE POLICY entitlement_source_keys_owner ON app.entitlement_source_keys
  TO aiws_entitlement_owner USING (true) WITH CHECK (true);
ALTER TABLE app.entitlement_emergency_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.entitlement_emergency_keys FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS entitlement_emergency_keys_owner ON app.entitlement_emergency_keys;
CREATE POLICY entitlement_emergency_keys_owner ON app.entitlement_emergency_keys
  TO aiws_entitlement_owner USING (true) WITH CHECK (true);

CREATE OR REPLACE FUNCTION app.fn_entitlement_quarantine(
  p_tenant uuid,p_event uuid,p_subscription uuid,p_seq bigint,p_reason text,p_digest text
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
BEGIN
  PERFORM set_config('app.entitlement_tenant',p_tenant::text,true);
  INSERT INTO app.ai_entitlement_quarantine(tenant_id,event_id,source_subscription_id,
    aggregate_sequence,reason_code,event_digest)
  VALUES(p_tenant,p_event,p_subscription,p_seq,p_reason,p_digest);
END $$;

CREATE OR REPLACE FUNCTION app.fn_apply_entitlement_event(
  p_source_tenant uuid,
  p_event_id uuid,
  p_event_type text,
  p_schema_version smallint,
  p_subscription uuid,
  p_sequence bigint,
  p_generation bigint,
  p_source_tx uuid,
  p_occurred_at_text text,
  p_payload_text text,
  p_payload_sha256 text,
  p_key_id text,
  p_signature_hex text
) RETURNS TABLE(result_status text, receipt_id uuid)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE
  v_tc_tenant uuid; v_secret bytea; v_expected bytea; v_material text;
  v_payload jsonb; v_digest text; v_existing app.ai_entitlement_event_receipts%ROWTYPE;
  v_last bigint; v_last_event uuid; v_last_digest text;
  v_receipt uuid := gen_random_uuid(); v_occurred timestamptz;
  v_status text;
BEGIN
  IF p_schema_version <> 1 OR p_sequence <= 0 OR p_generation <= 0 OR
     p_event_type NOT IN ('commercial.subscription.activated.v1',
       'commercial.subscription.cancelled.v1','commercial.subscription.revoked.v1') THEN
    RAISE EXCEPTION 'unsupported entitlement envelope' USING ERRCODE='22023';
  END IF;
  v_payload := p_payload_text::jsonb;
  IF jsonb_typeof(v_payload) <> 'object' THEN RAISE EXCEPTION 'payload must be object'; END IF;
  v_digest := encode(digest(convert_to(p_payload_text,'UTF8'),'sha256'),'hex');
  IF v_digest <> p_payload_sha256 THEN RAISE EXCEPTION 'payload digest mismatch' USING ERRCODE='28000'; END IF;
  SELECT secret INTO STRICT v_secret FROM app.entitlement_source_keys
   WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|',p_event_id::text,p_event_type,p_schema_version::text,
    p_source_tenant::text,'tenant_subscription',p_subscription::text,
    p_sequence::text,p_generation::text,p_source_tx::text,p_occurred_at_text,
    p_payload_sha256,p_payload_text);
  v_expected := hmac(convert_to(v_material,'UTF8'),v_secret,'sha256');
  IF encode(v_expected,'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid commercial event signature' USING ERRCODE='28000';
  END IF;
  SELECT tc_tenant_id INTO STRICT v_tc_tenant FROM app.entitlement_tenant_mappings
   WHERE source_tenant_id=p_source_tenant AND status='active';
  PERFORM set_config('app.entitlement_tenant',v_tc_tenant::text,true);
  v_occurred := p_occurred_at_text::timestamptz;

  SELECT * INTO v_existing FROM app.ai_entitlement_event_receipts WHERE event_id=p_event_id;
  IF FOUND THEN
    IF v_existing.tenant_id=v_tc_tenant AND v_existing.event_digest=v_digest AND
       v_existing.source_subscription_id=p_subscription AND
       v_existing.aggregate_sequence=p_sequence THEN
      RETURN QUERY SELECT 'replay'::text,v_existing.receipt_id; RETURN;
    END IF;
    PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'event_id_digest_conflict',v_digest);
    RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
  END IF;

  SELECT last_sequence,last_event_id,last_event_digest INTO v_last,v_last_event,v_last_digest
    FROM app.ai_entitlement_consumer_state WHERE source_subscription_id=p_subscription FOR UPDATE;
  IF FOUND THEN
    IF p_sequence <= v_last THEN
      PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,
        CASE WHEN p_sequence=v_last THEN 'sequence_conflict' ELSE 'stale_sequence' END,v_digest);
      RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
    ELSIF p_sequence <> v_last+1 THEN
      PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'sequence_gap',v_digest);
      RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
    END IF;
  ELSIF p_sequence <> 1 THEN
    PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'initial_sequence_gap',v_digest);
    RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM app.ai_entitlement_projection
      WHERE tenant_id=v_tc_tenant AND active_generation > p_generation) THEN
    PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'stale_subscription_generation',v_digest);
    RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
  END IF;
  IF p_event_type='commercial.subscription.activated.v1' THEN
    v_status := 'active';
  ELSIF p_event_type='commercial.subscription.cancelled.v1' THEN
    v_status := 'cancelled';
  ELSE
    v_status := 'revoked';
  END IF;
  IF coalesce(v_payload->>'planVersionId','') !~* '^[0-9a-f-]{36}$' OR
     coalesce(v_payload->>'planVersionNumber','') !~ '^[1-9][0-9]*$' OR
     coalesce(v_payload->>'periodStart','') = '' OR coalesce(v_payload->>'periodEnd','') = '' OR
     jsonb_typeof(v_payload->'operationAllowlist') <> 'array' OR
     jsonb_typeof(v_payload->'modelAllowlist') <> 'array' OR
     jsonb_typeof(v_payload->'limits') <> 'object' OR
     coalesce(v_payload->>'planSnapshotDigest','') !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'invalid projection payload' USING ERRCODE='22023';
  END IF;

  INSERT INTO app.ai_entitlement_event_receipts(event_id,tenant_id,source_tenant_id,
    source_subscription_id,aggregate_sequence,event_type,event_digest,receipt_id)
  VALUES(p_event_id,v_tc_tenant,p_source_tenant,p_subscription,p_sequence,p_event_type,v_digest,v_receipt);
  INSERT INTO app.ai_entitlement_consumer_state(source_subscription_id,tenant_id,source_tenant_id,
    last_sequence,last_event_id,last_event_digest)
  VALUES(p_subscription,v_tc_tenant,p_source_tenant,p_sequence,p_event_id,v_digest)
  ON CONFLICT(source_subscription_id) DO UPDATE SET last_sequence=EXCLUDED.last_sequence,
    last_event_id=EXCLUDED.last_event_id,last_event_digest=EXCLUDED.last_event_digest,
    updated_at=clock_timestamp();
  INSERT INTO app.ai_entitlement_projection(tenant_id,source_tenant_id,source_subscription_id,
    active_generation,plan_version_id,plan_version_number,subscription_status,period_start,period_end,
    operation_allowlist,model_allowlist,limits,plan_snapshot_digest,source_aggregate_sequence,
    source_event_id,source_event_digest,source_occurred_at,revoked_at,projection_version)
  VALUES(v_tc_tenant,p_source_tenant,p_subscription,p_generation,
    (v_payload->>'planVersionId')::uuid,(v_payload->>'planVersionNumber')::integer,v_status,
    (v_payload->>'periodStart')::timestamptz,(v_payload->>'periodEnd')::timestamptz,
    v_payload->'operationAllowlist',v_payload->'modelAllowlist',v_payload->'limits',
    v_payload->>'planSnapshotDigest',p_sequence,p_event_id,v_digest,v_occurred,
    CASE WHEN v_status='revoked' THEN clock_timestamp() ELSE NULL END,1)
  ON CONFLICT(tenant_id) DO UPDATE SET source_tenant_id=EXCLUDED.source_tenant_id,
    source_subscription_id=EXCLUDED.source_subscription_id,active_generation=EXCLUDED.active_generation,
    plan_version_id=EXCLUDED.plan_version_id,plan_version_number=EXCLUDED.plan_version_number,
    subscription_status=EXCLUDED.subscription_status,period_start=EXCLUDED.period_start,
    period_end=EXCLUDED.period_end,operation_allowlist=EXCLUDED.operation_allowlist,
    model_allowlist=EXCLUDED.model_allowlist,limits=EXCLUDED.limits,
    plan_snapshot_digest=EXCLUDED.plan_snapshot_digest,
    source_aggregate_sequence=EXCLUDED.source_aggregate_sequence,source_event_id=EXCLUDED.source_event_id,
    source_event_digest=EXCLUDED.source_event_digest,source_occurred_at=EXCLUDED.source_occurred_at,
    revoked_at=EXCLUDED.revoked_at,freshness_confirmed_at=NULL,freshness_deadline=NULL,
    projection_version=app.ai_entitlement_projection.projection_version+1,applied_at=clock_timestamp();
  RETURN QUERY SELECT 'applied'::text,v_receipt;
END $$;

CREATE OR REPLACE FUNCTION app.fn_confirm_entitlement_freshness(
  p_source_tenant uuid,p_subscription uuid,p_sequence bigint,p_confirmation_id uuid,
  p_confirmed_at_text text,p_key_id text,p_signature_hex text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE v_tenant uuid; v_secret bytea; v_material text; v_confirmed timestamptz;
BEGIN
  SELECT tc_tenant_id INTO STRICT v_tenant FROM app.entitlement_tenant_mappings
    WHERE source_tenant_id=p_source_tenant AND status='active';
  SELECT secret INTO STRICT v_secret FROM app.entitlement_source_keys WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|','freshness',p_source_tenant::text,p_subscription::text,
    p_sequence::text,p_confirmation_id::text,p_confirmed_at_text);
  IF encode(hmac(convert_to(v_material,'UTF8'),v_secret,'sha256'),'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid freshness signature' USING ERRCODE='28000';
  END IF;
  v_confirmed := p_confirmed_at_text::timestamptz;
  IF v_confirmed > clock_timestamp()+interval '5 seconds' OR
     v_confirmed < clock_timestamp()-interval '60 seconds' THEN
    RETURN false;
  END IF;
  PERFORM set_config('app.entitlement_tenant',v_tenant::text,true);
  UPDATE app.ai_entitlement_projection p SET freshness_confirmed_at=v_confirmed,
    freshness_deadline=LEAST(v_confirmed+interval '60 seconds',clock_timestamp()+interval '60 seconds')
   WHERE p.tenant_id=v_tenant AND p.source_tenant_id=p_source_tenant
     AND p.source_subscription_id=p_subscription AND p.source_aggregate_sequence=p_sequence
     AND p.subscription_status='active' AND p.revoked_at IS NULL;
  RETURN FOUND;
END $$;

CREATE OR REPLACE FUNCTION app.fn_apply_emergency_deny(
  p_source_tenant uuid,p_subscription uuid,p_generation bigint,p_event_id uuid,
  p_revocation_generation bigint,p_denied_at_text text,p_reason text,
  p_key_id text,p_signature_hex text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE v_tenant uuid; v_secret bytea; v_material text; v_digest text;
BEGIN
  IF p_revocation_generation <= 0 OR length(p_reason) NOT BETWEEN 1 AND 64 THEN
    RAISE EXCEPTION 'invalid emergency denial envelope' USING ERRCODE='22023';
  END IF;
  SELECT tc_tenant_id INTO STRICT v_tenant FROM app.entitlement_tenant_mappings
    WHERE source_tenant_id=p_source_tenant AND status='active';
  SELECT secret INTO STRICT v_secret FROM app.entitlement_emergency_keys
    WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|','emergency-deny',p_source_tenant::text,p_subscription::text,
    p_generation::text,p_event_id::text,p_revocation_generation::text,p_denied_at_text,p_reason);
  v_digest := encode(digest(convert_to(v_material,'UTF8'),'sha256'),'hex');
  IF encode(hmac(convert_to(v_material,'UTF8'),v_secret,'sha256'),'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid emergency deny signature' USING ERRCODE='28000';
  END IF;
  PERFORM set_config('app.entitlement_tenant',v_tenant::text,true);
  INSERT INTO app.ai_entitlement_emergency_denials(tenant_id,source_tenant_id,source_subscription_id,
    revocation_generation,event_id,denied_at,reason_code,event_digest)
  VALUES(v_tenant,p_source_tenant,p_subscription,p_revocation_generation,p_event_id,
    p_denied_at_text::timestamptz,p_reason,v_digest)
  ON CONFLICT(tenant_id) DO UPDATE SET source_tenant_id=EXCLUDED.source_tenant_id,
    source_subscription_id=EXCLUDED.source_subscription_id,
    revocation_generation=EXCLUDED.revocation_generation,event_id=EXCLUDED.event_id,
    denied_at=EXCLUDED.denied_at,reason_code=EXCLUDED.reason_code,event_digest=EXCLUDED.event_digest
  WHERE app.ai_entitlement_emergency_denials.revocation_generation < EXCLUDED.revocation_generation;
  RETURN FOUND;
END $$;

GRANT SELECT ON app.entitlement_tenant_mappings TO aiws_entitlement_owner;

-- Owner role owns the protected data/functions but has NOBYPASSRLS.
ALTER TABLE app.ai_entitlement_event_receipts OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_consumer_state OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_projection OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_quarantine OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_emergency_denials OWNER TO aiws_entitlement_owner;
ALTER TABLE app.entitlement_source_keys OWNER TO aiws_entitlement_owner;
ALTER TABLE app.entitlement_emergency_keys OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_entitlement_quarantine(uuid,uuid,uuid,bigint,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_apply_entitlement_event(uuid,uuid,text,smallint,uuid,bigint,bigint,uuid,text,text,text,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_confirm_entitlement_freshness(uuid,uuid,bigint,uuid,text,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_apply_emergency_deny(uuid,uuid,bigint,uuid,bigint,text,text,text,text) OWNER TO aiws_entitlement_owner;

REVOKE ALL ON ALL TABLES IN SCHEMA app FROM PUBLIC, aiws_entitlement_relay;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA app FROM PUBLIC, aiws_entitlement_relay;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.fn_apply_entitlement_event(uuid,uuid,text,smallint,uuid,bigint,bigint,uuid,text,text,text,text,text) TO aiws_entitlement_relay;
GRANT EXECUTE ON FUNCTION app.fn_confirm_entitlement_freshness(uuid,uuid,bigint,uuid,text,text,text) TO aiws_entitlement_relay;
GRANT EXECUTE ON FUNCTION app.fn_apply_emergency_deny(uuid,uuid,bigint,uuid,bigint,text,text,text,text) TO aiws_entitlement_relay;
),
  source_aggregate_sequence bigint NOT NULL CHECK (source_aggregate_sequence > 0),
  source_event_id uuid NOT NULL,
  source_event_digest text NOT NULL CHECK (source_event_digest ~ '^[0-9a-f]{64}$'),
  source_occurred_at timestamptz NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  freshness_confirmed_at timestamptz,
  freshness_deadline timestamptz,
  revoked_at timestamptz,
  projection_version bigint NOT NULL DEFAULT 1 CHECK (projection_version > 0),
  CHECK ((freshness_confirmed_at IS NULL) = (freshness_deadline IS NULL)),
  CHECK (freshness_deadline IS NULL OR freshness_deadline <= freshness_confirmed_at + interval '60 seconds')
);
CREATE INDEX IF NOT EXISTS ai_entitlement_projection_admission_idx
  ON app.ai_entitlement_projection(subscription_status, freshness_deadline);
CREATE TABLE IF NOT EXISTS app.ai_entitlement_quarantine (
  quarantine_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES app.tenants(id) ON DELETE RESTRICT,
  event_id uuid,
  source_subscription_id uuid,
  aggregate_sequence bigint,
  reason_code text NOT NULL,
  event_digest text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS ai_entitlement_quarantine_tenant_idx
  ON app.ai_entitlement_quarantine(tenant_id, created_at DESC);
CREATE TABLE IF NOT EXISTS app.ai_entitlement_emergency_denials (
  tenant_id uuid PRIMARY KEY REFERENCES app.tenants(id) ON DELETE RESTRICT,
  source_tenant_id uuid NOT NULL,
  source_subscription_id uuid NOT NULL,
  revocation_generation bigint NOT NULL CHECK (revocation_generation > 0),
  event_id uuid NOT NULL UNIQUE,
  denied_at timestamptz NOT NULL,
  reason_code text NOT NULL,
  event_digest text NOT NULL CHECK (event_digest ~ '^[0-9a-f]{64}$')
);

-- All projection-owned rows are FORCE-RLS protected. Only the NOLOGIN function
-- owner receives table DML; the LOGIN relay receives EXECUTE on narrow functions.
DO $rls$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'ai_entitlement_event_receipts','ai_entitlement_consumer_state',
    'ai_entitlement_projection','ai_entitlement_quarantine',
    'ai_entitlement_emergency_denials'
  ] LOOP
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('ALTER TABLE app.%I FORCE ROW LEVEL SECURITY',t);
    EXECUTE format('DROP POLICY IF EXISTS entitlement_owner_scope ON app.%I',t);
    EXECUTE format(
      'CREATE POLICY entitlement_owner_scope ON app.%I TO aiws_entitlement_owner USING (tenant_id::text = current_setting(''app.entitlement_tenant'',true)) WITH CHECK (tenant_id::text = current_setting(''app.entitlement_tenant'',true))',
      t);
  END LOOP;
END
$rls$;
ALTER TABLE app.entitlement_source_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.entitlement_source_keys FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS entitlement_source_keys_owner ON app.entitlement_source_keys;
CREATE POLICY entitlement_source_keys_owner ON app.entitlement_source_keys
  TO aiws_entitlement_owner USING (true) WITH CHECK (true);
ALTER TABLE app.entitlement_emergency_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.entitlement_emergency_keys FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS entitlement_emergency_keys_owner ON app.entitlement_emergency_keys;
CREATE POLICY entitlement_emergency_keys_owner ON app.entitlement_emergency_keys
  TO aiws_entitlement_owner USING (true) WITH CHECK (true);

CREATE OR REPLACE FUNCTION app.fn_entitlement_quarantine(
  p_tenant uuid,p_event uuid,p_subscription uuid,p_seq bigint,p_reason text,p_digest text
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
BEGIN
  PERFORM set_config('app.entitlement_tenant',p_tenant::text,true);
  INSERT INTO app.ai_entitlement_quarantine(tenant_id,event_id,source_subscription_id,
    aggregate_sequence,reason_code,event_digest)
  VALUES(p_tenant,p_event,p_subscription,p_seq,p_reason,p_digest);
END $$;

CREATE OR REPLACE FUNCTION app.fn_apply_entitlement_event(
  p_source_tenant uuid,
  p_event_id uuid,
  p_event_type text,
  p_schema_version smallint,
  p_subscription uuid,
  p_sequence bigint,
  p_generation bigint,
  p_source_tx uuid,
  p_occurred_at_text text,
  p_payload_text text,
  p_payload_sha256 text,
  p_key_id text,
  p_signature_hex text
) RETURNS TABLE(result_status text, receipt_id uuid)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE
  v_tc_tenant uuid; v_secret bytea; v_expected bytea; v_material text;
  v_payload jsonb; v_digest text; v_existing app.ai_entitlement_event_receipts%ROWTYPE;
  v_last bigint; v_last_event uuid; v_last_digest text;
  v_receipt uuid := gen_random_uuid(); v_occurred timestamptz;
  v_status text;
BEGIN
  IF p_schema_version <> 1 OR p_sequence <= 0 OR p_generation <= 0 OR
     p_event_type NOT IN ('commercial.subscription.activated.v1',
       'commercial.subscription.cancelled.v1','commercial.subscription.revoked.v1') THEN
    RAISE EXCEPTION 'unsupported entitlement envelope' USING ERRCODE='22023';
  END IF;
  v_payload := p_payload_text::jsonb;
  IF jsonb_typeof(v_payload) <> 'object' THEN RAISE EXCEPTION 'payload must be object'; END IF;
  v_digest := encode(digest(convert_to(p_payload_text,'UTF8'),'sha256'),'hex');
  IF v_digest <> p_payload_sha256 THEN RAISE EXCEPTION 'payload digest mismatch' USING ERRCODE='28000'; END IF;
  SELECT secret INTO STRICT v_secret FROM app.entitlement_source_keys
   WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|',p_event_id::text,p_event_type,p_schema_version::text,
    p_source_tenant::text,'tenant_subscription',p_subscription::text,
    p_sequence::text,p_generation::text,p_source_tx::text,p_occurred_at_text,
    p_payload_sha256,p_payload_text);
  v_expected := hmac(convert_to(v_material,'UTF8'),v_secret,'sha256');
  IF encode(v_expected,'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid commercial event signature' USING ERRCODE='28000';
  END IF;
  SELECT tc_tenant_id INTO STRICT v_tc_tenant FROM app.entitlement_tenant_mappings
   WHERE source_tenant_id=p_source_tenant AND status='active';
  PERFORM set_config('app.entitlement_tenant',v_tc_tenant::text,true);
  v_occurred := p_occurred_at_text::timestamptz;

  SELECT * INTO v_existing FROM app.ai_entitlement_event_receipts WHERE event_id=p_event_id;
  IF FOUND THEN
    IF v_existing.tenant_id=v_tc_tenant AND v_existing.event_digest=v_digest AND
       v_existing.source_subscription_id=p_subscription AND
       v_existing.aggregate_sequence=p_sequence THEN
      RETURN QUERY SELECT 'replay'::text,v_existing.receipt_id; RETURN;
    END IF;
    PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'event_id_digest_conflict',v_digest);
    RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
  END IF;

  SELECT last_sequence,last_event_id,last_event_digest INTO v_last,v_last_event,v_last_digest
    FROM app.ai_entitlement_consumer_state WHERE source_subscription_id=p_subscription FOR UPDATE;
  IF FOUND THEN
    IF p_sequence <= v_last THEN
      PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,
        CASE WHEN p_sequence=v_last THEN 'sequence_conflict' ELSE 'stale_sequence' END,v_digest);
      RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
    ELSIF p_sequence <> v_last+1 THEN
      PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'sequence_gap',v_digest);
      RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
    END IF;
  ELSIF p_sequence <> 1 THEN
    PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'initial_sequence_gap',v_digest);
    RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM app.ai_entitlement_projection
      WHERE tenant_id=v_tc_tenant AND active_generation > p_generation) THEN
    PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'stale_subscription_generation',v_digest);
    RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
  END IF;
  IF p_event_type='commercial.subscription.activated.v1' THEN
    v_status := 'active';
  ELSIF p_event_type='commercial.subscription.cancelled.v1' THEN
    v_status := 'cancelled';
  ELSE
    v_status := 'revoked';
  END IF;
  IF coalesce(v_payload->>'planVersionId','') !~* '^[0-9a-f-]{36}$' OR
     coalesce(v_payload->>'planVersionNumber','') !~ '^[1-9][0-9]*$' OR
     coalesce(v_payload->>'periodStart','') = '' OR coalesce(v_payload->>'periodEnd','') = '' OR
     jsonb_typeof(v_payload->'operationAllowlist') <> 'array' OR
     jsonb_typeof(v_payload->'modelAllowlist') <> 'array' OR
     jsonb_typeof(v_payload->'limits') <> 'object' OR
     coalesce(v_payload->>'planSnapshotDigest','') !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'invalid projection payload' USING ERRCODE='22023';
  END IF;

  INSERT INTO app.ai_entitlement_event_receipts(event_id,tenant_id,source_tenant_id,
    source_subscription_id,aggregate_sequence,event_type,event_digest,receipt_id)
  VALUES(p_event_id,v_tc_tenant,p_source_tenant,p_subscription,p_sequence,p_event_type,v_digest,v_receipt);
  INSERT INTO app.ai_entitlement_consumer_state(source_subscription_id,tenant_id,source_tenant_id,
    last_sequence,last_event_id,last_event_digest)
  VALUES(p_subscription,v_tc_tenant,p_source_tenant,p_sequence,p_event_id,v_digest)
  ON CONFLICT(source_subscription_id) DO UPDATE SET last_sequence=EXCLUDED.last_sequence,
    last_event_id=EXCLUDED.last_event_id,last_event_digest=EXCLUDED.last_event_digest,
    updated_at=clock_timestamp();
  INSERT INTO app.ai_entitlement_projection(tenant_id,source_tenant_id,source_subscription_id,
    active_generation,plan_version_id,plan_version_number,subscription_status,period_start,period_end,
    operation_allowlist,model_allowlist,limits,plan_snapshot_digest,source_aggregate_sequence,
    source_event_id,source_event_digest,source_occurred_at,revoked_at,projection_version)
  VALUES(v_tc_tenant,p_source_tenant,p_subscription,p_generation,
    (v_payload->>'planVersionId')::uuid,(v_payload->>'planVersionNumber')::integer,v_status,
    (v_payload->>'periodStart')::timestamptz,(v_payload->>'periodEnd')::timestamptz,
    v_payload->'operationAllowlist',v_payload->'modelAllowlist',v_payload->'limits',
    v_payload->>'planSnapshotDigest',p_sequence,p_event_id,v_digest,v_occurred,
    CASE WHEN v_status='revoked' THEN clock_timestamp() ELSE NULL END,1)
  ON CONFLICT(tenant_id) DO UPDATE SET source_tenant_id=EXCLUDED.source_tenant_id,
    source_subscription_id=EXCLUDED.source_subscription_id,active_generation=EXCLUDED.active_generation,
    plan_version_id=EXCLUDED.plan_version_id,plan_version_number=EXCLUDED.plan_version_number,
    subscription_status=EXCLUDED.subscription_status,period_start=EXCLUDED.period_start,
    period_end=EXCLUDED.period_end,operation_allowlist=EXCLUDED.operation_allowlist,
    model_allowlist=EXCLUDED.model_allowlist,limits=EXCLUDED.limits,
    plan_snapshot_digest=EXCLUDED.plan_snapshot_digest,
    source_aggregate_sequence=EXCLUDED.source_aggregate_sequence,source_event_id=EXCLUDED.source_event_id,
    source_event_digest=EXCLUDED.source_event_digest,source_occurred_at=EXCLUDED.source_occurred_at,
    revoked_at=EXCLUDED.revoked_at,freshness_confirmed_at=NULL,freshness_deadline=NULL,
    projection_version=app.ai_entitlement_projection.projection_version+1,applied_at=clock_timestamp();
  RETURN QUERY SELECT 'applied'::text,v_receipt;
END $$;

CREATE OR REPLACE FUNCTION app.fn_confirm_entitlement_freshness(
  p_source_tenant uuid,p_subscription uuid,p_sequence bigint,p_confirmation_id uuid,
  p_confirmed_at_text text,p_key_id text,p_signature_hex text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE v_tenant uuid; v_secret bytea; v_material text; v_confirmed timestamptz;
BEGIN
  SELECT tc_tenant_id INTO STRICT v_tenant FROM app.entitlement_tenant_mappings
    WHERE source_tenant_id=p_source_tenant AND status='active';
  SELECT secret INTO STRICT v_secret FROM app.entitlement_source_keys WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|','freshness',p_source_tenant::text,p_subscription::text,
    p_sequence::text,p_confirmation_id::text,p_confirmed_at_text);
  IF encode(hmac(convert_to(v_material,'UTF8'),v_secret,'sha256'),'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid freshness signature' USING ERRCODE='28000';
  END IF;
  v_confirmed := p_confirmed_at_text::timestamptz;
  IF v_confirmed > clock_timestamp()+interval '5 seconds' OR
     v_confirmed < clock_timestamp()-interval '60 seconds' THEN
    RETURN false;
  END IF;
  PERFORM set_config('app.entitlement_tenant',v_tenant::text,true);
  UPDATE app.ai_entitlement_projection p SET freshness_confirmed_at=v_confirmed,
    freshness_deadline=LEAST(v_confirmed+interval '60 seconds',clock_timestamp()+interval '60 seconds')
   WHERE p.tenant_id=v_tenant AND p.source_tenant_id=p_source_tenant
     AND p.source_subscription_id=p_subscription AND p.source_aggregate_sequence=p_sequence
     AND p.subscription_status='active' AND p.revoked_at IS NULL;
  RETURN FOUND;
END $$;

CREATE OR REPLACE FUNCTION app.fn_apply_emergency_deny(
  p_source_tenant uuid,p_subscription uuid,p_generation bigint,p_event_id uuid,
  p_revocation_generation bigint,p_denied_at_text text,p_reason text,
  p_key_id text,p_signature_hex text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE v_tenant uuid; v_secret bytea; v_material text; v_digest text;
BEGIN
  IF p_revocation_generation <= 0 OR length(p_reason) NOT BETWEEN 1 AND 64 THEN
    RAISE EXCEPTION 'invalid emergency denial envelope' USING ERRCODE='22023';
  END IF;
  SELECT tc_tenant_id INTO STRICT v_tenant FROM app.entitlement_tenant_mappings
    WHERE source_tenant_id=p_source_tenant AND status='active';
  SELECT secret INTO STRICT v_secret FROM app.entitlement_emergency_keys
    WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|','emergency-deny',p_source_tenant::text,p_subscription::text,
    p_generation::text,p_event_id::text,p_revocation_generation::text,p_denied_at_text,p_reason);
  v_digest := encode(digest(convert_to(v_material,'UTF8'),'sha256'),'hex');
  IF encode(hmac(convert_to(v_material,'UTF8'),v_secret,'sha256'),'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid emergency deny signature' USING ERRCODE='28000';
  END IF;
  PERFORM set_config('app.entitlement_tenant',v_tenant::text,true);
  INSERT INTO app.ai_entitlement_emergency_denials(tenant_id,source_tenant_id,source_subscription_id,
    revocation_generation,event_id,denied_at,reason_code,event_digest)
  VALUES(v_tenant,p_source_tenant,p_subscription,p_revocation_generation,p_event_id,
    p_denied_at_text::timestamptz,p_reason,v_digest)
  ON CONFLICT(tenant_id) DO UPDATE SET source_tenant_id=EXCLUDED.source_tenant_id,
    source_subscription_id=EXCLUDED.source_subscription_id,
    revocation_generation=EXCLUDED.revocation_generation,event_id=EXCLUDED.event_id,
    denied_at=EXCLUDED.denied_at,reason_code=EXCLUDED.reason_code,event_digest=EXCLUDED.event_digest
  WHERE app.ai_entitlement_emergency_denials.revocation_generation < EXCLUDED.revocation_generation;
  RETURN FOUND;
END $$;

GRANT SELECT ON app.entitlement_tenant_mappings TO aiws_entitlement_owner;

-- Owner role owns the protected data/functions but has NOBYPASSRLS.
ALTER TABLE app.ai_entitlement_event_receipts OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_consumer_state OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_projection OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_quarantine OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_emergency_denials OWNER TO aiws_entitlement_owner;
ALTER TABLE app.entitlement_source_keys OWNER TO aiws_entitlement_owner;
ALTER TABLE app.entitlement_emergency_keys OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_entitlement_quarantine(uuid,uuid,uuid,bigint,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_apply_entitlement_event(uuid,uuid,text,smallint,uuid,bigint,bigint,uuid,text,text,text,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_confirm_entitlement_freshness(uuid,uuid,bigint,uuid,text,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_apply_emergency_deny(uuid,uuid,bigint,uuid,bigint,text,text,text,text) OWNER TO aiws_entitlement_owner;

REVOKE ALL ON ALL TABLES IN SCHEMA app FROM PUBLIC, aiws_entitlement_relay;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA app FROM PUBLIC, aiws_entitlement_relay;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.fn_apply_entitlement_event(uuid,uuid,text,smallint,uuid,bigint,bigint,uuid,text,text,text,text,text) TO aiws_entitlement_relay;
GRANT EXECUTE ON FUNCTION app.fn_confirm_entitlement_freshness(uuid,uuid,bigint,uuid,text,text,text) TO aiws_entitlement_relay;
GRANT EXECUTE ON FUNCTION app.fn_apply_emergency_deny(uuid,uuid,bigint,uuid,bigint,text,text,text,text) TO aiws_entitlement_relay;
),
  details jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(details)='object'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (source_event_id,action)
);
CREATE TABLE IF NOT EXISTS app.ai_entitlement_outbox_events (
  outbox_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES app.tenants(id) ON DELETE RESTRICT,
  source_event_id uuid NOT NULL,
  event_type text NOT NULL CHECK (event_type IN (
    'ai.entitlement.projection.updated.v1','ai.entitlement.emergency_denied.v1'
  )),
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload)='object'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (source_event_id,event_type)
);
CREATE TABLE IF NOT EXISTS app.ai_entitlement_quarantine (
  quarantine_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES app.tenants(id) ON DELETE RESTRICT,
  event_id uuid,
  source_subscription_id uuid,
  aggregate_sequence bigint,
  reason_code text NOT NULL,
  event_digest text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS ai_entitlement_quarantine_tenant_idx
  ON app.ai_entitlement_quarantine(tenant_id, created_at DESC);
CREATE TABLE IF NOT EXISTS app.ai_entitlement_emergency_denials (
  tenant_id uuid PRIMARY KEY REFERENCES app.tenants(id) ON DELETE RESTRICT,
  source_tenant_id uuid NOT NULL,
  source_subscription_id uuid NOT NULL,
  revocation_generation bigint NOT NULL CHECK (revocation_generation > 0),
  event_id uuid NOT NULL UNIQUE,
  denied_at timestamptz NOT NULL,
  reason_code text NOT NULL,
  event_digest text NOT NULL CHECK (event_digest ~ '^[0-9a-f]{64}$')
);

-- All projection-owned rows are FORCE-RLS protected. Only the NOLOGIN function
-- owner receives table DML; the LOGIN relay receives EXECUTE on narrow functions.
DO $rls$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'ai_entitlement_event_receipts','ai_entitlement_consumer_state',
    'ai_entitlement_projection','ai_entitlement_quarantine','ai_entitlement_freshness_watermarks',
    'ai_entitlement_emergency_denials'
  ] LOOP
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('ALTER TABLE app.%I FORCE ROW LEVEL SECURITY',t);
    EXECUTE format('DROP POLICY IF EXISTS entitlement_owner_scope ON app.%I',t);
    EXECUTE format(
      'CREATE POLICY entitlement_owner_scope ON app.%I TO aiws_entitlement_owner USING (tenant_id::text = current_setting(''app.entitlement_tenant'',true)) WITH CHECK (tenant_id::text = current_setting(''app.entitlement_tenant'',true))',
      t);
  END LOOP;
END
$rls$;
ALTER TABLE app.entitlement_source_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.entitlement_source_keys FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS entitlement_source_keys_owner ON app.entitlement_source_keys;
CREATE POLICY entitlement_source_keys_owner ON app.entitlement_source_keys
  TO aiws_entitlement_owner USING (true) WITH CHECK (true);
ALTER TABLE app.entitlement_emergency_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.entitlement_emergency_keys FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS entitlement_emergency_keys_owner ON app.entitlement_emergency_keys;
CREATE POLICY entitlement_emergency_keys_owner ON app.entitlement_emergency_keys
  TO aiws_entitlement_owner USING (true) WITH CHECK (true);

CREATE OR REPLACE FUNCTION app.fn_entitlement_quarantine(
  p_tenant uuid,p_event uuid,p_subscription uuid,p_seq bigint,p_reason text,p_digest text
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
BEGIN
  PERFORM set_config('app.entitlement_tenant',p_tenant::text,true);
  INSERT INTO app.ai_entitlement_quarantine(tenant_id,event_id,source_subscription_id,
    aggregate_sequence,reason_code,event_digest)
  VALUES(p_tenant,p_event,p_subscription,p_seq,p_reason,p_digest);
END $$;

CREATE OR REPLACE FUNCTION app.fn_apply_entitlement_event(
  p_source_tenant uuid,
  p_event_id uuid,
  p_event_type text,
  p_schema_version smallint,
  p_subscription uuid,
  p_sequence bigint,
  p_generation bigint,
  p_source_tx uuid,
  p_occurred_at_text text,
  p_payload_text text,
  p_payload_sha256 text,
  p_key_id text,
  p_signature_hex text
) RETURNS TABLE(result_status text, receipt_id uuid)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE
  v_tc_tenant uuid; v_secret bytea; v_expected bytea; v_material text;
  v_payload jsonb; v_digest text; v_existing app.ai_entitlement_event_receipts%ROWTYPE;
  v_last bigint; v_last_event uuid; v_last_digest text;
  v_receipt uuid := gen_random_uuid(); v_occurred timestamptz;
  v_status text;
BEGIN
  IF p_schema_version <> 1 OR p_sequence <= 0 OR p_generation <= 0 OR
     p_event_type NOT IN ('commercial.subscription.activated.v1',
       'commercial.subscription.cancelled.v1','commercial.subscription.revoked.v1') THEN
    RAISE EXCEPTION 'unsupported entitlement envelope' USING ERRCODE='22023';
  END IF;
  v_payload := p_payload_text::jsonb;
  IF jsonb_typeof(v_payload) <> 'object' THEN RAISE EXCEPTION 'payload must be object'; END IF;
  v_digest := encode(digest(convert_to(p_payload_text,'UTF8'),'sha256'),'hex');
  IF v_digest <> p_payload_sha256 THEN RAISE EXCEPTION 'payload digest mismatch' USING ERRCODE='28000'; END IF;
  SELECT secret INTO STRICT v_secret FROM app.entitlement_source_keys
   WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|',p_event_id::text,p_event_type,p_schema_version::text,
    p_source_tenant::text,'tenant_subscription',p_subscription::text,
    p_sequence::text,p_generation::text,p_source_tx::text,p_occurred_at_text,
    p_payload_sha256,p_payload_text);
  v_expected := hmac(convert_to(v_material,'UTF8'),v_secret,'sha256');
  IF encode(v_expected,'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid commercial event signature' USING ERRCODE='28000';
  END IF;
  SELECT tc_tenant_id INTO STRICT v_tc_tenant FROM app.entitlement_tenant_mappings
   WHERE source_tenant_id=p_source_tenant AND status='active';
  PERFORM set_config('app.entitlement_tenant',v_tc_tenant::text,true);
  v_occurred := p_occurred_at_text::timestamptz;

  SELECT * INTO v_existing FROM app.ai_entitlement_event_receipts WHERE event_id=p_event_id;
  IF FOUND THEN
    IF v_existing.tenant_id=v_tc_tenant AND v_existing.event_digest=v_digest AND
       v_existing.source_subscription_id=p_subscription AND
       v_existing.aggregate_sequence=p_sequence THEN
      RETURN QUERY SELECT 'replay'::text,v_existing.receipt_id; RETURN;
    END IF;
    PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'event_id_digest_conflict',v_digest);
    RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
  END IF;

  SELECT last_sequence,last_event_id,last_event_digest INTO v_last,v_last_event,v_last_digest
    FROM app.ai_entitlement_consumer_state WHERE source_subscription_id=p_subscription FOR UPDATE;
  IF FOUND THEN
    IF p_sequence <= v_last THEN
      PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,
        CASE WHEN p_sequence=v_last THEN 'sequence_conflict' ELSE 'stale_sequence' END,v_digest);
      RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
    ELSIF p_sequence <> v_last+1 THEN
      PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'sequence_gap',v_digest);
      RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
    END IF;
  ELSIF p_sequence <> 1 THEN
    PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'initial_sequence_gap',v_digest);
    RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM app.ai_entitlement_projection
      WHERE tenant_id=v_tc_tenant AND
        (active_generation > p_generation OR
         (active_generation = p_generation AND source_subscription_id <> p_subscription))) THEN
    PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'stale_or_conflicting_subscription_generation',v_digest);
    RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
  END IF;
  IF p_event_type IN ('commercial.subscription.cancelled.v1','commercial.subscription.revoked.v1')
     AND NOT EXISTS (SELECT 1 FROM app.ai_entitlement_projection
       WHERE tenant_id=v_tc_tenant AND source_subscription_id=p_subscription
         AND active_generation=p_generation AND subscription_status='active') THEN
    PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'terminal_event_without_active_projection',v_digest);
    RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
  END IF;
  IF p_event_type='commercial.subscription.activated.v1' THEN
    v_status := 'active';
  ELSIF p_event_type='commercial.subscription.cancelled.v1' THEN
    v_status := 'cancelled';
  ELSE
    v_status := 'revoked';
  END IF;
  IF coalesce(v_payload->>'planVersionId','') !~* '^[0-9a-f-]{36}$' OR
     coalesce(v_payload->>'planVersionNumber','') !~ '^[1-9][0-9]*$' OR
     coalesce(v_payload->>'periodStart','') = '' OR coalesce(v_payload->>'periodEnd','') = '' OR
     jsonb_typeof(v_payload->'operationAllowlist') <> 'array' OR
     jsonb_typeof(v_payload->'modelAllowlist') <> 'array' OR
     jsonb_typeof(v_payload->'limits') <> 'object' OR
     coalesce(v_payload->>'planSnapshotDigest','') !~ '^[0-9a-f]{64}
    RAISE EXCEPTION 'invalid projection payload' USING ERRCODE='22023';
  END IF;

  INSERT INTO app.ai_entitlement_event_receipts(event_id,tenant_id,source_tenant_id,
    source_subscription_id,aggregate_sequence,event_type,event_digest,receipt_id)
  VALUES(p_event_id,v_tc_tenant,p_source_tenant,p_subscription,p_sequence,p_event_type,v_digest,v_receipt);
  INSERT INTO app.ai_entitlement_consumer_state(source_subscription_id,tenant_id,source_tenant_id,
    last_sequence,last_event_id,last_event_digest)
  VALUES(p_subscription,v_tc_tenant,p_source_tenant,p_sequence,p_event_id,v_digest)
  ON CONFLICT(source_subscription_id) DO UPDATE SET last_sequence=EXCLUDED.last_sequence,
    last_event_id=EXCLUDED.last_event_id,last_event_digest=EXCLUDED.last_event_digest,
    updated_at=clock_timestamp();
  INSERT INTO app.ai_entitlement_projection(tenant_id,source_tenant_id,source_subscription_id,
    active_generation,plan_version_id,plan_version_number,subscription_status,period_start,period_end,
    operation_allowlist,model_allowlist,limits,plan_snapshot_digest,approval_evidence_digest,source_aggregate_sequence,
    source_event_id,source_event_digest,source_occurred_at,revoked_at,projection_version)
  VALUES(v_tc_tenant,p_source_tenant,p_subscription,p_generation,
    (v_payload->>'planVersionId')::uuid,(v_payload->>'planVersionNumber')::integer,v_status,
    (v_payload->>'periodStart')::timestamptz,(v_payload->>'periodEnd')::timestamptz,
    v_payload->'operationAllowlist',v_payload->'modelAllowlist',v_payload->'limits',
    v_payload->>'planSnapshotDigest',v_payload->>'approvalEvidenceDigest',p_sequence,p_event_id,v_digest,v_occurred,
    CASE WHEN v_status='revoked' THEN clock_timestamp() ELSE NULL END,1)
  ON CONFLICT(tenant_id) DO UPDATE SET source_tenant_id=EXCLUDED.source_tenant_id,
    source_subscription_id=EXCLUDED.source_subscription_id,active_generation=EXCLUDED.active_generation,
    plan_version_id=EXCLUDED.plan_version_id,plan_version_number=EXCLUDED.plan_version_number,
    subscription_status=EXCLUDED.subscription_status,period_start=EXCLUDED.period_start,
    period_end=EXCLUDED.period_end,operation_allowlist=EXCLUDED.operation_allowlist,
    model_allowlist=EXCLUDED.model_allowlist,limits=EXCLUDED.limits,
    plan_snapshot_digest=EXCLUDED.plan_snapshot_digest,
    approval_evidence_digest=EXCLUDED.approval_evidence_digest,
    source_aggregate_sequence=EXCLUDED.source_aggregate_sequence,source_event_id=EXCLUDED.source_event_id,
    source_event_digest=EXCLUDED.source_event_digest,source_occurred_at=EXCLUDED.source_occurred_at,
    revoked_at=EXCLUDED.revoked_at,freshness_confirmed_at=NULL,freshness_deadline=NULL,
    projection_version=app.ai_entitlement_projection.projection_version+1,applied_at=clock_timestamp();
  RETURN QUERY SELECT 'applied'::text,v_receipt;
END $$;

CREATE OR REPLACE FUNCTION app.fn_confirm_entitlement_freshness(
  p_source_tenant uuid,p_subscription uuid,p_sequence bigint,p_watermark_sequence bigint,
  p_confirmation_id uuid,p_confirmed_at_text text,p_key_id text,p_signature_hex text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE v_tenant uuid; v_secret bytea; v_material text; v_confirmed timestamptz; v_last_watermark bigint; v_last_confirmed timestamptz;
BEGIN
  SELECT tc_tenant_id INTO STRICT v_tenant FROM app.entitlement_tenant_mappings
    WHERE source_tenant_id=p_source_tenant AND status='active';
  SELECT secret INTO STRICT v_secret FROM app.entitlement_source_keys WHERE key_id=p_key_id AND active;
  IF p_watermark_sequence <= 0 THEN RAISE EXCEPTION 'invalid freshness watermark'; END IF;
  v_material := concat_ws('|','freshness',p_source_tenant::text,p_subscription::text,
    p_sequence::text,p_watermark_sequence::text,p_confirmation_id::text,p_confirmed_at_text);
  IF encode(hmac(convert_to(v_material,'UTF8'),v_secret,'sha256'),'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid freshness signature' USING ERRCODE='28000';
  END IF;
  v_confirmed := p_confirmed_at_text::timestamptz;
  IF v_confirmed > clock_timestamp()+interval '5 seconds' OR
     v_confirmed < clock_timestamp()-interval '60 seconds' THEN
    RETURN false;
  END IF;
  PERFORM set_config('app.entitlement_tenant',v_tenant::text,true);
  SELECT last_watermark_sequence,last_confirmed_at
    INTO v_last_watermark,v_last_confirmed
    FROM app.ai_entitlement_freshness_watermarks WHERE tenant_id=v_tenant FOR UPDATE;
  IF FOUND AND (p_watermark_sequence <= v_last_watermark OR v_confirmed <= v_last_confirmed) THEN
    RETURN false;
  END IF;
  UPDATE app.ai_entitlement_projection p SET freshness_confirmed_at=v_confirmed,
    freshness_deadline=LEAST(v_confirmed+interval '60 seconds',clock_timestamp()+interval '60 seconds')
   WHERE p.tenant_id=v_tenant AND p.source_tenant_id=p_source_tenant
     AND p.source_subscription_id=p_subscription AND p.source_aggregate_sequence=p_sequence
     AND p.subscription_status='active' AND p.revoked_at IS NULL;
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO app.ai_entitlement_freshness_watermarks(tenant_id,last_watermark_sequence,
    last_confirmation_id,last_confirmed_at)
  VALUES(v_tenant,p_watermark_sequence,p_confirmation_id,v_confirmed)
  ON CONFLICT(tenant_id) DO UPDATE SET last_watermark_sequence=EXCLUDED.last_watermark_sequence,
    last_confirmation_id=EXCLUDED.last_confirmation_id,last_confirmed_at=EXCLUDED.last_confirmed_at,
    updated_at=clock_timestamp();
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION app.fn_apply_emergency_deny(
  p_source_tenant uuid,p_subscription uuid,p_generation bigint,p_event_id uuid,
  p_revocation_generation bigint,p_denied_at_text text,p_reason text,
  p_key_id text,p_signature_hex text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE v_tenant uuid; v_secret bytea; v_material text; v_digest text;
BEGIN
  IF p_revocation_generation <= 0 OR length(p_reason) NOT BETWEEN 1 AND 64 THEN
    RAISE EXCEPTION 'invalid emergency denial envelope' USING ERRCODE='22023';
  END IF;
  SELECT tc_tenant_id INTO STRICT v_tenant FROM app.entitlement_tenant_mappings
    WHERE source_tenant_id=p_source_tenant AND status='active';
  SELECT secret INTO STRICT v_secret FROM app.entitlement_emergency_keys
    WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|','emergency-deny',p_source_tenant::text,p_subscription::text,
    p_generation::text,p_event_id::text,p_revocation_generation::text,p_denied_at_text,p_reason);
  v_digest := encode(digest(convert_to(v_material,'UTF8'),'sha256'),'hex');
  IF encode(hmac(convert_to(v_material,'UTF8'),v_secret,'sha256'),'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid emergency deny signature' USING ERRCODE='28000';
  END IF;
  PERFORM set_config('app.entitlement_tenant',v_tenant::text,true);
  INSERT INTO app.ai_entitlement_emergency_denials(tenant_id,source_tenant_id,source_subscription_id,
    revocation_generation,event_id,denied_at,reason_code,event_digest)
  VALUES(v_tenant,p_source_tenant,p_subscription,p_revocation_generation,p_event_id,
    p_denied_at_text::timestamptz,p_reason,v_digest)
  ON CONFLICT(tenant_id) DO UPDATE SET source_tenant_id=EXCLUDED.source_tenant_id,
    source_subscription_id=EXCLUDED.source_subscription_id,
    revocation_generation=EXCLUDED.revocation_generation,event_id=EXCLUDED.event_id,
    denied_at=EXCLUDED.denied_at,reason_code=EXCLUDED.reason_code,event_digest=EXCLUDED.event_digest
  WHERE app.ai_entitlement_emergency_denials.revocation_generation < EXCLUDED.revocation_generation;
  RETURN FOUND;
END $$;

GRANT SELECT ON app.entitlement_tenant_mappings TO aiws_entitlement_owner;

-- Owner role owns the protected data/functions but has NOBYPASSRLS.
ALTER TABLE app.ai_entitlement_event_receipts OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_consumer_state OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_projection OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_freshness_watermarks OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_quarantine OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_emergency_denials OWNER TO aiws_entitlement_owner;
ALTER TABLE app.entitlement_source_keys OWNER TO aiws_entitlement_owner;
ALTER TABLE app.entitlement_emergency_keys OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_entitlement_quarantine(uuid,uuid,uuid,bigint,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_apply_entitlement_event(uuid,uuid,text,smallint,uuid,bigint,bigint,uuid,text,text,text,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_confirm_entitlement_freshness(uuid,uuid,bigint,bigint,uuid,text,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_apply_emergency_deny(uuid,uuid,bigint,uuid,bigint,text,text,text,text) OWNER TO aiws_entitlement_owner;

REVOKE ALL ON ALL TABLES IN SCHEMA app FROM PUBLIC, aiws_entitlement_relay;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA app FROM PUBLIC, aiws_entitlement_relay;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.fn_apply_entitlement_event(uuid,uuid,text,smallint,uuid,bigint,bigint,uuid,text,text,text,text,text) TO aiws_entitlement_relay;
GRANT EXECUTE ON FUNCTION app.fn_confirm_entitlement_freshness(uuid,uuid,bigint,bigint,uuid,text,text,text) TO aiws_entitlement_relay;
GRANT EXECUTE ON FUNCTION app.fn_apply_emergency_deny(uuid,uuid,bigint,uuid,bigint,text,text,text,text) TO aiws_entitlement_relay;
),
  approval_evidence_digest text NOT NULL CHECK (approval_evidence_digest ~ '^[0-9a-f]{64}
  source_aggregate_sequence bigint NOT NULL CHECK (source_aggregate_sequence > 0),
  source_event_id uuid NOT NULL,
  source_event_digest text NOT NULL CHECK (source_event_digest ~ '^[0-9a-f]{64}$'),
  source_occurred_at timestamptz NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  freshness_confirmed_at timestamptz,
  freshness_deadline timestamptz,
  revoked_at timestamptz,
  projection_version bigint NOT NULL DEFAULT 1 CHECK (projection_version > 0),
  CHECK ((freshness_confirmed_at IS NULL) = (freshness_deadline IS NULL)),
  CHECK (freshness_deadline IS NULL OR freshness_deadline <= freshness_confirmed_at + interval '60 seconds')
);
CREATE INDEX IF NOT EXISTS ai_entitlement_projection_admission_idx
  ON app.ai_entitlement_projection(subscription_status, freshness_deadline);
CREATE TABLE IF NOT EXISTS app.ai_entitlement_quarantine (
  quarantine_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES app.tenants(id) ON DELETE RESTRICT,
  event_id uuid,
  source_subscription_id uuid,
  aggregate_sequence bigint,
  reason_code text NOT NULL,
  event_digest text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS ai_entitlement_quarantine_tenant_idx
  ON app.ai_entitlement_quarantine(tenant_id, created_at DESC);
CREATE TABLE IF NOT EXISTS app.ai_entitlement_emergency_denials (
  tenant_id uuid PRIMARY KEY REFERENCES app.tenants(id) ON DELETE RESTRICT,
  source_tenant_id uuid NOT NULL,
  source_subscription_id uuid NOT NULL,
  revocation_generation bigint NOT NULL CHECK (revocation_generation > 0),
  event_id uuid NOT NULL UNIQUE,
  denied_at timestamptz NOT NULL,
  reason_code text NOT NULL,
  event_digest text NOT NULL CHECK (event_digest ~ '^[0-9a-f]{64}$')
);

-- All projection-owned rows are FORCE-RLS protected. Only the NOLOGIN function
-- owner receives table DML; the LOGIN relay receives EXECUTE on narrow functions.
DO $rls$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'ai_entitlement_event_receipts','ai_entitlement_consumer_state',
    'ai_entitlement_projection','ai_entitlement_quarantine',
    'ai_entitlement_emergency_denials'
  ] LOOP
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('ALTER TABLE app.%I FORCE ROW LEVEL SECURITY',t);
    EXECUTE format('DROP POLICY IF EXISTS entitlement_owner_scope ON app.%I',t);
    EXECUTE format(
      'CREATE POLICY entitlement_owner_scope ON app.%I TO aiws_entitlement_owner USING (tenant_id::text = current_setting(''app.entitlement_tenant'',true)) WITH CHECK (tenant_id::text = current_setting(''app.entitlement_tenant'',true))',
      t);
  END LOOP;
END
$rls$;
ALTER TABLE app.entitlement_source_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.entitlement_source_keys FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS entitlement_source_keys_owner ON app.entitlement_source_keys;
CREATE POLICY entitlement_source_keys_owner ON app.entitlement_source_keys
  TO aiws_entitlement_owner USING (true) WITH CHECK (true);
ALTER TABLE app.entitlement_emergency_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.entitlement_emergency_keys FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS entitlement_emergency_keys_owner ON app.entitlement_emergency_keys;
CREATE POLICY entitlement_emergency_keys_owner ON app.entitlement_emergency_keys
  TO aiws_entitlement_owner USING (true) WITH CHECK (true);

CREATE OR REPLACE FUNCTION app.fn_entitlement_quarantine(
  p_tenant uuid,p_event uuid,p_subscription uuid,p_seq bigint,p_reason text,p_digest text
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
BEGIN
  PERFORM set_config('app.entitlement_tenant',p_tenant::text,true);
  INSERT INTO app.ai_entitlement_quarantine(tenant_id,event_id,source_subscription_id,
    aggregate_sequence,reason_code,event_digest)
  VALUES(p_tenant,p_event,p_subscription,p_seq,p_reason,p_digest);
END $$;

CREATE OR REPLACE FUNCTION app.fn_apply_entitlement_event(
  p_source_tenant uuid,
  p_event_id uuid,
  p_event_type text,
  p_schema_version smallint,
  p_subscription uuid,
  p_sequence bigint,
  p_generation bigint,
  p_source_tx uuid,
  p_occurred_at_text text,
  p_payload_text text,
  p_payload_sha256 text,
  p_key_id text,
  p_signature_hex text
) RETURNS TABLE(result_status text, receipt_id uuid)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE
  v_tc_tenant uuid; v_secret bytea; v_expected bytea; v_material text;
  v_payload jsonb; v_digest text; v_existing app.ai_entitlement_event_receipts%ROWTYPE;
  v_last bigint; v_last_event uuid; v_last_digest text;
  v_receipt uuid := gen_random_uuid(); v_occurred timestamptz;
  v_status text;
BEGIN
  IF p_schema_version <> 1 OR p_sequence <= 0 OR p_generation <= 0 OR
     p_event_type NOT IN ('commercial.subscription.activated.v1',
       'commercial.subscription.cancelled.v1','commercial.subscription.revoked.v1') THEN
    RAISE EXCEPTION 'unsupported entitlement envelope' USING ERRCODE='22023';
  END IF;
  v_payload := p_payload_text::jsonb;
  IF jsonb_typeof(v_payload) <> 'object' THEN RAISE EXCEPTION 'payload must be object'; END IF;
  v_digest := encode(digest(convert_to(p_payload_text,'UTF8'),'sha256'),'hex');
  IF v_digest <> p_payload_sha256 THEN RAISE EXCEPTION 'payload digest mismatch' USING ERRCODE='28000'; END IF;
  SELECT secret INTO STRICT v_secret FROM app.entitlement_source_keys
   WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|',p_event_id::text,p_event_type,p_schema_version::text,
    p_source_tenant::text,'tenant_subscription',p_subscription::text,
    p_sequence::text,p_generation::text,p_source_tx::text,p_occurred_at_text,
    p_payload_sha256,p_payload_text);
  v_expected := hmac(convert_to(v_material,'UTF8'),v_secret,'sha256');
  IF encode(v_expected,'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid commercial event signature' USING ERRCODE='28000';
  END IF;
  SELECT tc_tenant_id INTO STRICT v_tc_tenant FROM app.entitlement_tenant_mappings
   WHERE source_tenant_id=p_source_tenant AND status='active';
  PERFORM set_config('app.entitlement_tenant',v_tc_tenant::text,true);
  v_occurred := p_occurred_at_text::timestamptz;

  SELECT * INTO v_existing FROM app.ai_entitlement_event_receipts WHERE event_id=p_event_id;
  IF FOUND THEN
    IF v_existing.tenant_id=v_tc_tenant AND v_existing.event_digest=v_digest AND
       v_existing.source_subscription_id=p_subscription AND
       v_existing.aggregate_sequence=p_sequence THEN
      RETURN QUERY SELECT 'replay'::text,v_existing.receipt_id; RETURN;
    END IF;
    PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'event_id_digest_conflict',v_digest);
    RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
  END IF;

  SELECT last_sequence,last_event_id,last_event_digest INTO v_last,v_last_event,v_last_digest
    FROM app.ai_entitlement_consumer_state WHERE source_subscription_id=p_subscription FOR UPDATE;
  IF FOUND THEN
    IF p_sequence <= v_last THEN
      PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,
        CASE WHEN p_sequence=v_last THEN 'sequence_conflict' ELSE 'stale_sequence' END,v_digest);
      RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
    ELSIF p_sequence <> v_last+1 THEN
      PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'sequence_gap',v_digest);
      RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
    END IF;
  ELSIF p_sequence <> 1 THEN
    PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'initial_sequence_gap',v_digest);
    RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM app.ai_entitlement_projection
      WHERE tenant_id=v_tc_tenant AND active_generation > p_generation) THEN
    PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'stale_subscription_generation',v_digest);
    RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
  END IF;
  IF p_event_type='commercial.subscription.activated.v1' THEN
    v_status := 'active';
  ELSIF p_event_type='commercial.subscription.cancelled.v1' THEN
    v_status := 'cancelled';
  ELSE
    v_status := 'revoked';
  END IF;
  IF coalesce(v_payload->>'planVersionId','') !~* '^[0-9a-f-]{36}$' OR
     coalesce(v_payload->>'planVersionNumber','') !~ '^[1-9][0-9]*$' OR
     coalesce(v_payload->>'periodStart','') = '' OR coalesce(v_payload->>'periodEnd','') = '' OR
     jsonb_typeof(v_payload->'operationAllowlist') <> 'array' OR
     jsonb_typeof(v_payload->'modelAllowlist') <> 'array' OR
     jsonb_typeof(v_payload->'limits') <> 'object' OR
     coalesce(v_payload->>'planSnapshotDigest','') !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'invalid projection payload' USING ERRCODE='22023';
  END IF;

  INSERT INTO app.ai_entitlement_event_receipts(event_id,tenant_id,source_tenant_id,
    source_subscription_id,aggregate_sequence,event_type,event_digest,receipt_id)
  VALUES(p_event_id,v_tc_tenant,p_source_tenant,p_subscription,p_sequence,p_event_type,v_digest,v_receipt);
  INSERT INTO app.ai_entitlement_consumer_state(source_subscription_id,tenant_id,source_tenant_id,
    last_sequence,last_event_id,last_event_digest)
  VALUES(p_subscription,v_tc_tenant,p_source_tenant,p_sequence,p_event_id,v_digest)
  ON CONFLICT(source_subscription_id) DO UPDATE SET last_sequence=EXCLUDED.last_sequence,
    last_event_id=EXCLUDED.last_event_id,last_event_digest=EXCLUDED.last_event_digest,
    updated_at=clock_timestamp();
  INSERT INTO app.ai_entitlement_projection(tenant_id,source_tenant_id,source_subscription_id,
    active_generation,plan_version_id,plan_version_number,subscription_status,period_start,period_end,
    operation_allowlist,model_allowlist,limits,plan_snapshot_digest,source_aggregate_sequence,
    source_event_id,source_event_digest,source_occurred_at,revoked_at,projection_version)
  VALUES(v_tc_tenant,p_source_tenant,p_subscription,p_generation,
    (v_payload->>'planVersionId')::uuid,(v_payload->>'planVersionNumber')::integer,v_status,
    (v_payload->>'periodStart')::timestamptz,(v_payload->>'periodEnd')::timestamptz,
    v_payload->'operationAllowlist',v_payload->'modelAllowlist',v_payload->'limits',
    v_payload->>'planSnapshotDigest',p_sequence,p_event_id,v_digest,v_occurred,
    CASE WHEN v_status='revoked' THEN clock_timestamp() ELSE NULL END,1)
  ON CONFLICT(tenant_id) DO UPDATE SET source_tenant_id=EXCLUDED.source_tenant_id,
    source_subscription_id=EXCLUDED.source_subscription_id,active_generation=EXCLUDED.active_generation,
    plan_version_id=EXCLUDED.plan_version_id,plan_version_number=EXCLUDED.plan_version_number,
    subscription_status=EXCLUDED.subscription_status,period_start=EXCLUDED.period_start,
    period_end=EXCLUDED.period_end,operation_allowlist=EXCLUDED.operation_allowlist,
    model_allowlist=EXCLUDED.model_allowlist,limits=EXCLUDED.limits,
    plan_snapshot_digest=EXCLUDED.plan_snapshot_digest,
    source_aggregate_sequence=EXCLUDED.source_aggregate_sequence,source_event_id=EXCLUDED.source_event_id,
    source_event_digest=EXCLUDED.source_event_digest,source_occurred_at=EXCLUDED.source_occurred_at,
    revoked_at=EXCLUDED.revoked_at,freshness_confirmed_at=NULL,freshness_deadline=NULL,
    projection_version=app.ai_entitlement_projection.projection_version+1,applied_at=clock_timestamp();
  RETURN QUERY SELECT 'applied'::text,v_receipt;
END $$;

CREATE OR REPLACE FUNCTION app.fn_confirm_entitlement_freshness(
  p_source_tenant uuid,p_subscription uuid,p_sequence bigint,p_confirmation_id uuid,
  p_confirmed_at_text text,p_key_id text,p_signature_hex text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE v_tenant uuid; v_secret bytea; v_material text; v_confirmed timestamptz;
BEGIN
  SELECT tc_tenant_id INTO STRICT v_tenant FROM app.entitlement_tenant_mappings
    WHERE source_tenant_id=p_source_tenant AND status='active';
  SELECT secret INTO STRICT v_secret FROM app.entitlement_source_keys WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|','freshness',p_source_tenant::text,p_subscription::text,
    p_sequence::text,p_confirmation_id::text,p_confirmed_at_text);
  IF encode(hmac(convert_to(v_material,'UTF8'),v_secret,'sha256'),'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid freshness signature' USING ERRCODE='28000';
  END IF;
  v_confirmed := p_confirmed_at_text::timestamptz;
  IF v_confirmed > clock_timestamp()+interval '5 seconds' OR
     v_confirmed < clock_timestamp()-interval '60 seconds' THEN
    RETURN false;
  END IF;
  PERFORM set_config('app.entitlement_tenant',v_tenant::text,true);
  UPDATE app.ai_entitlement_projection p SET freshness_confirmed_at=v_confirmed,
    freshness_deadline=LEAST(v_confirmed+interval '60 seconds',clock_timestamp()+interval '60 seconds')
   WHERE p.tenant_id=v_tenant AND p.source_tenant_id=p_source_tenant
     AND p.source_subscription_id=p_subscription AND p.source_aggregate_sequence=p_sequence
     AND p.subscription_status='active' AND p.revoked_at IS NULL;
  RETURN FOUND;
END $$;

CREATE OR REPLACE FUNCTION app.fn_apply_emergency_deny(
  p_source_tenant uuid,p_subscription uuid,p_generation bigint,p_event_id uuid,
  p_revocation_generation bigint,p_denied_at_text text,p_reason text,
  p_key_id text,p_signature_hex text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE v_tenant uuid; v_secret bytea; v_material text; v_digest text;
BEGIN
  IF p_revocation_generation <= 0 OR length(p_reason) NOT BETWEEN 1 AND 64 THEN
    RAISE EXCEPTION 'invalid emergency denial envelope' USING ERRCODE='22023';
  END IF;
  SELECT tc_tenant_id INTO STRICT v_tenant FROM app.entitlement_tenant_mappings
    WHERE source_tenant_id=p_source_tenant AND status='active';
  SELECT secret INTO STRICT v_secret FROM app.entitlement_emergency_keys
    WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|','emergency-deny',p_source_tenant::text,p_subscription::text,
    p_generation::text,p_event_id::text,p_revocation_generation::text,p_denied_at_text,p_reason);
  v_digest := encode(digest(convert_to(v_material,'UTF8'),'sha256'),'hex');
  IF encode(hmac(convert_to(v_material,'UTF8'),v_secret,'sha256'),'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid emergency deny signature' USING ERRCODE='28000';
  END IF;
  PERFORM set_config('app.entitlement_tenant',v_tenant::text,true);
  INSERT INTO app.ai_entitlement_emergency_denials(tenant_id,source_tenant_id,source_subscription_id,
    revocation_generation,event_id,denied_at,reason_code,event_digest)
  VALUES(v_tenant,p_source_tenant,p_subscription,p_revocation_generation,p_event_id,
    p_denied_at_text::timestamptz,p_reason,v_digest)
  ON CONFLICT(tenant_id) DO UPDATE SET source_tenant_id=EXCLUDED.source_tenant_id,
    source_subscription_id=EXCLUDED.source_subscription_id,
    revocation_generation=EXCLUDED.revocation_generation,event_id=EXCLUDED.event_id,
    denied_at=EXCLUDED.denied_at,reason_code=EXCLUDED.reason_code,event_digest=EXCLUDED.event_digest
  WHERE app.ai_entitlement_emergency_denials.revocation_generation < EXCLUDED.revocation_generation;
  RETURN FOUND;
END $$;

GRANT SELECT ON app.entitlement_tenant_mappings TO aiws_entitlement_owner;

-- Owner role owns the protected data/functions but has NOBYPASSRLS.
ALTER TABLE app.ai_entitlement_event_receipts OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_consumer_state OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_projection OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_quarantine OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_emergency_denials OWNER TO aiws_entitlement_owner;
ALTER TABLE app.entitlement_source_keys OWNER TO aiws_entitlement_owner;
ALTER TABLE app.entitlement_emergency_keys OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_entitlement_quarantine(uuid,uuid,uuid,bigint,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_apply_entitlement_event(uuid,uuid,text,smallint,uuid,bigint,bigint,uuid,text,text,text,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_confirm_entitlement_freshness(uuid,uuid,bigint,uuid,text,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_apply_emergency_deny(uuid,uuid,bigint,uuid,bigint,text,text,text,text) OWNER TO aiws_entitlement_owner;

REVOKE ALL ON ALL TABLES IN SCHEMA app FROM PUBLIC, aiws_entitlement_relay;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA app FROM PUBLIC, aiws_entitlement_relay;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.fn_apply_entitlement_event(uuid,uuid,text,smallint,uuid,bigint,bigint,uuid,text,text,text,text,text) TO aiws_entitlement_relay;
GRANT EXECUTE ON FUNCTION app.fn_confirm_entitlement_freshness(uuid,uuid,bigint,uuid,text,text,text) TO aiws_entitlement_relay;
GRANT EXECUTE ON FUNCTION app.fn_apply_emergency_deny(uuid,uuid,bigint,uuid,bigint,text,text,text,text) TO aiws_entitlement_relay;
),
  source_aggregate_sequence bigint NOT NULL CHECK (source_aggregate_sequence > 0),
  source_event_id uuid NOT NULL,
  source_event_digest text NOT NULL CHECK (source_event_digest ~ '^[0-9a-f]{64}$'),
  source_occurred_at timestamptz NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  freshness_confirmed_at timestamptz,
  freshness_deadline timestamptz,
  revoked_at timestamptz,
  projection_version bigint NOT NULL DEFAULT 1 CHECK (projection_version > 0),
  CHECK ((freshness_confirmed_at IS NULL) = (freshness_deadline IS NULL)),
  CHECK (freshness_deadline IS NULL OR freshness_deadline <= freshness_confirmed_at + interval '60 seconds')
);
CREATE INDEX IF NOT EXISTS ai_entitlement_projection_admission_idx
  ON app.ai_entitlement_projection(subscription_status, freshness_deadline);
CREATE TABLE IF NOT EXISTS app.ai_entitlement_quarantine (
  quarantine_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES app.tenants(id) ON DELETE RESTRICT,
  event_id uuid,
  source_subscription_id uuid,
  aggregate_sequence bigint,
  reason_code text NOT NULL,
  event_digest text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS ai_entitlement_quarantine_tenant_idx
  ON app.ai_entitlement_quarantine(tenant_id, created_at DESC);
CREATE TABLE IF NOT EXISTS app.ai_entitlement_emergency_denials (
  tenant_id uuid PRIMARY KEY REFERENCES app.tenants(id) ON DELETE RESTRICT,
  source_tenant_id uuid NOT NULL,
  source_subscription_id uuid NOT NULL,
  revocation_generation bigint NOT NULL CHECK (revocation_generation > 0),
  event_id uuid NOT NULL UNIQUE,
  denied_at timestamptz NOT NULL,
  reason_code text NOT NULL,
  event_digest text NOT NULL CHECK (event_digest ~ '^[0-9a-f]{64}$')
);

-- All projection-owned rows are FORCE-RLS protected. Only the NOLOGIN function
-- owner receives table DML; the LOGIN relay receives EXECUTE on narrow functions.
DO $rls$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'ai_entitlement_event_receipts','ai_entitlement_consumer_state',
    'ai_entitlement_projection','ai_entitlement_quarantine',
    'ai_entitlement_emergency_denials'
  ] LOOP
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('ALTER TABLE app.%I FORCE ROW LEVEL SECURITY',t);
    EXECUTE format('DROP POLICY IF EXISTS entitlement_owner_scope ON app.%I',t);
    EXECUTE format(
      'CREATE POLICY entitlement_owner_scope ON app.%I TO aiws_entitlement_owner USING (tenant_id::text = current_setting(''app.entitlement_tenant'',true)) WITH CHECK (tenant_id::text = current_setting(''app.entitlement_tenant'',true))',
      t);
  END LOOP;
END
$rls$;
ALTER TABLE app.entitlement_source_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.entitlement_source_keys FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS entitlement_source_keys_owner ON app.entitlement_source_keys;
CREATE POLICY entitlement_source_keys_owner ON app.entitlement_source_keys
  TO aiws_entitlement_owner USING (true) WITH CHECK (true);
ALTER TABLE app.entitlement_emergency_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.entitlement_emergency_keys FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS entitlement_emergency_keys_owner ON app.entitlement_emergency_keys;
CREATE POLICY entitlement_emergency_keys_owner ON app.entitlement_emergency_keys
  TO aiws_entitlement_owner USING (true) WITH CHECK (true);

CREATE OR REPLACE FUNCTION app.fn_entitlement_quarantine(
  p_tenant uuid,p_event uuid,p_subscription uuid,p_seq bigint,p_reason text,p_digest text
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
BEGIN
  PERFORM set_config('app.entitlement_tenant',p_tenant::text,true);
  INSERT INTO app.ai_entitlement_quarantine(tenant_id,event_id,source_subscription_id,
    aggregate_sequence,reason_code,event_digest)
  VALUES(p_tenant,p_event,p_subscription,p_seq,p_reason,p_digest);
END $$;

CREATE OR REPLACE FUNCTION app.fn_apply_entitlement_event(
  p_source_tenant uuid,
  p_event_id uuid,
  p_event_type text,
  p_schema_version smallint,
  p_subscription uuid,
  p_sequence bigint,
  p_generation bigint,
  p_source_tx uuid,
  p_occurred_at_text text,
  p_payload_text text,
  p_payload_sha256 text,
  p_key_id text,
  p_signature_hex text
) RETURNS TABLE(result_status text, receipt_id uuid)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE
  v_tc_tenant uuid; v_secret bytea; v_expected bytea; v_material text;
  v_payload jsonb; v_digest text; v_existing app.ai_entitlement_event_receipts%ROWTYPE;
  v_last bigint; v_last_event uuid; v_last_digest text;
  v_receipt uuid := gen_random_uuid(); v_occurred timestamptz;
  v_status text;
BEGIN
  IF p_schema_version <> 1 OR p_sequence <= 0 OR p_generation <= 0 OR
     p_event_type NOT IN ('commercial.subscription.activated.v1',
       'commercial.subscription.cancelled.v1','commercial.subscription.revoked.v1') THEN
    RAISE EXCEPTION 'unsupported entitlement envelope' USING ERRCODE='22023';
  END IF;
  v_payload := p_payload_text::jsonb;
  IF jsonb_typeof(v_payload) <> 'object' THEN RAISE EXCEPTION 'payload must be object'; END IF;
  v_digest := encode(digest(convert_to(p_payload_text,'UTF8'),'sha256'),'hex');
  IF v_digest <> p_payload_sha256 THEN RAISE EXCEPTION 'payload digest mismatch' USING ERRCODE='28000'; END IF;
  SELECT secret INTO STRICT v_secret FROM app.entitlement_source_keys
   WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|',p_event_id::text,p_event_type,p_schema_version::text,
    p_source_tenant::text,'tenant_subscription',p_subscription::text,
    p_sequence::text,p_generation::text,p_source_tx::text,p_occurred_at_text,
    p_payload_sha256,p_payload_text);
  v_expected := hmac(convert_to(v_material,'UTF8'),v_secret,'sha256');
  IF encode(v_expected,'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid commercial event signature' USING ERRCODE='28000';
  END IF;
  SELECT tc_tenant_id INTO STRICT v_tc_tenant FROM app.entitlement_tenant_mappings
   WHERE source_tenant_id=p_source_tenant AND status='active';
  PERFORM set_config('app.entitlement_tenant',v_tc_tenant::text,true);
  v_occurred := p_occurred_at_text::timestamptz;

  SELECT * INTO v_existing FROM app.ai_entitlement_event_receipts WHERE event_id=p_event_id;
  IF FOUND THEN
    IF v_existing.tenant_id=v_tc_tenant AND v_existing.event_digest=v_digest AND
       v_existing.source_subscription_id=p_subscription AND
       v_existing.aggregate_sequence=p_sequence THEN
      RETURN QUERY SELECT 'replay'::text,v_existing.receipt_id; RETURN;
    END IF;
    PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'event_id_digest_conflict',v_digest);
    RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
  END IF;

  SELECT last_sequence,last_event_id,last_event_digest INTO v_last,v_last_event,v_last_digest
    FROM app.ai_entitlement_consumer_state WHERE source_subscription_id=p_subscription FOR UPDATE;
  IF FOUND THEN
    IF p_sequence <= v_last THEN
      PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,
        CASE WHEN p_sequence=v_last THEN 'sequence_conflict' ELSE 'stale_sequence' END,v_digest);
      RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
    ELSIF p_sequence <> v_last+1 THEN
      PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'sequence_gap',v_digest);
      RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
    END IF;
  ELSIF p_sequence <> 1 THEN
    PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'initial_sequence_gap',v_digest);
    RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM app.ai_entitlement_projection
      WHERE tenant_id=v_tc_tenant AND active_generation > p_generation) THEN
    PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'stale_subscription_generation',v_digest);
    RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
  END IF;
  IF p_event_type='commercial.subscription.activated.v1' THEN
    v_status := 'active';
  ELSIF p_event_type='commercial.subscription.cancelled.v1' THEN
    v_status := 'cancelled';
  ELSE
    v_status := 'revoked';
  END IF;
  IF coalesce(v_payload->>'planVersionId','') !~* '^[0-9a-f-]{36}$' OR
     coalesce(v_payload->>'planVersionNumber','') !~ '^[1-9][0-9]*$' OR
     coalesce(v_payload->>'periodStart','') = '' OR coalesce(v_payload->>'periodEnd','') = '' OR
     jsonb_typeof(v_payload->'operationAllowlist') <> 'array' OR
     jsonb_typeof(v_payload->'modelAllowlist') <> 'array' OR
     jsonb_typeof(v_payload->'limits') <> 'object' OR
     coalesce(v_payload->>'planSnapshotDigest','') !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'invalid projection payload' USING ERRCODE='22023';
  END IF;

  INSERT INTO app.ai_entitlement_event_receipts(event_id,tenant_id,source_tenant_id,
    source_subscription_id,aggregate_sequence,event_type,event_digest,receipt_id)
  VALUES(p_event_id,v_tc_tenant,p_source_tenant,p_subscription,p_sequence,p_event_type,v_digest,v_receipt);
  INSERT INTO app.ai_entitlement_consumer_state(source_subscription_id,tenant_id,source_tenant_id,
    last_sequence,last_event_id,last_event_digest)
  VALUES(p_subscription,v_tc_tenant,p_source_tenant,p_sequence,p_event_id,v_digest)
  ON CONFLICT(source_subscription_id) DO UPDATE SET last_sequence=EXCLUDED.last_sequence,
    last_event_id=EXCLUDED.last_event_id,last_event_digest=EXCLUDED.last_event_digest,
    updated_at=clock_timestamp();
  INSERT INTO app.ai_entitlement_projection(tenant_id,source_tenant_id,source_subscription_id,
    active_generation,plan_version_id,plan_version_number,subscription_status,period_start,period_end,
    operation_allowlist,model_allowlist,limits,plan_snapshot_digest,source_aggregate_sequence,
    source_event_id,source_event_digest,source_occurred_at,revoked_at,projection_version)
  VALUES(v_tc_tenant,p_source_tenant,p_subscription,p_generation,
    (v_payload->>'planVersionId')::uuid,(v_payload->>'planVersionNumber')::integer,v_status,
    (v_payload->>'periodStart')::timestamptz,(v_payload->>'periodEnd')::timestamptz,
    v_payload->'operationAllowlist',v_payload->'modelAllowlist',v_payload->'limits',
    v_payload->>'planSnapshotDigest',p_sequence,p_event_id,v_digest,v_occurred,
    CASE WHEN v_status='revoked' THEN clock_timestamp() ELSE NULL END,1)
  ON CONFLICT(tenant_id) DO UPDATE SET source_tenant_id=EXCLUDED.source_tenant_id,
    source_subscription_id=EXCLUDED.source_subscription_id,active_generation=EXCLUDED.active_generation,
    plan_version_id=EXCLUDED.plan_version_id,plan_version_number=EXCLUDED.plan_version_number,
    subscription_status=EXCLUDED.subscription_status,period_start=EXCLUDED.period_start,
    period_end=EXCLUDED.period_end,operation_allowlist=EXCLUDED.operation_allowlist,
    model_allowlist=EXCLUDED.model_allowlist,limits=EXCLUDED.limits,
    plan_snapshot_digest=EXCLUDED.plan_snapshot_digest,
    source_aggregate_sequence=EXCLUDED.source_aggregate_sequence,source_event_id=EXCLUDED.source_event_id,
    source_event_digest=EXCLUDED.source_event_digest,source_occurred_at=EXCLUDED.source_occurred_at,
    revoked_at=EXCLUDED.revoked_at,freshness_confirmed_at=NULL,freshness_deadline=NULL,
    projection_version=app.ai_entitlement_projection.projection_version+1,applied_at=clock_timestamp();
  RETURN QUERY SELECT 'applied'::text,v_receipt;
END $$;

CREATE OR REPLACE FUNCTION app.fn_confirm_entitlement_freshness(
  p_source_tenant uuid,p_subscription uuid,p_sequence bigint,p_confirmation_id uuid,
  p_confirmed_at_text text,p_key_id text,p_signature_hex text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE v_tenant uuid; v_secret bytea; v_material text; v_confirmed timestamptz;
BEGIN
  SELECT tc_tenant_id INTO STRICT v_tenant FROM app.entitlement_tenant_mappings
    WHERE source_tenant_id=p_source_tenant AND status='active';
  SELECT secret INTO STRICT v_secret FROM app.entitlement_source_keys WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|','freshness',p_source_tenant::text,p_subscription::text,
    p_sequence::text,p_confirmation_id::text,p_confirmed_at_text);
  IF encode(hmac(convert_to(v_material,'UTF8'),v_secret,'sha256'),'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid freshness signature' USING ERRCODE='28000';
  END IF;
  v_confirmed := p_confirmed_at_text::timestamptz;
  IF v_confirmed > clock_timestamp()+interval '5 seconds' OR
     v_confirmed < clock_timestamp()-interval '60 seconds' THEN
    RETURN false;
  END IF;
  PERFORM set_config('app.entitlement_tenant',v_tenant::text,true);
  UPDATE app.ai_entitlement_projection p SET freshness_confirmed_at=v_confirmed,
    freshness_deadline=LEAST(v_confirmed+interval '60 seconds',clock_timestamp()+interval '60 seconds')
   WHERE p.tenant_id=v_tenant AND p.source_tenant_id=p_source_tenant
     AND p.source_subscription_id=p_subscription AND p.source_aggregate_sequence=p_sequence
     AND p.subscription_status='active' AND p.revoked_at IS NULL;
  RETURN FOUND;
END $$;

CREATE OR REPLACE FUNCTION app.fn_apply_emergency_deny(
  p_source_tenant uuid,p_subscription uuid,p_generation bigint,p_event_id uuid,
  p_revocation_generation bigint,p_denied_at_text text,p_reason text,
  p_key_id text,p_signature_hex text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE v_tenant uuid; v_secret bytea; v_material text; v_digest text;
BEGIN
  IF p_revocation_generation <= 0 OR length(p_reason) NOT BETWEEN 1 AND 64 THEN
    RAISE EXCEPTION 'invalid emergency denial envelope' USING ERRCODE='22023';
  END IF;
  SELECT tc_tenant_id INTO STRICT v_tenant FROM app.entitlement_tenant_mappings
    WHERE source_tenant_id=p_source_tenant AND status='active';
  SELECT secret INTO STRICT v_secret FROM app.entitlement_emergency_keys
    WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|','emergency-deny',p_source_tenant::text,p_subscription::text,
    p_generation::text,p_event_id::text,p_revocation_generation::text,p_denied_at_text,p_reason);
  v_digest := encode(digest(convert_to(v_material,'UTF8'),'sha256'),'hex');
  IF encode(hmac(convert_to(v_material,'UTF8'),v_secret,'sha256'),'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid emergency deny signature' USING ERRCODE='28000';
  END IF;
  PERFORM set_config('app.entitlement_tenant',v_tenant::text,true);
  INSERT INTO app.ai_entitlement_emergency_denials(tenant_id,source_tenant_id,source_subscription_id,
    revocation_generation,event_id,denied_at,reason_code,event_digest)
  VALUES(v_tenant,p_source_tenant,p_subscription,p_revocation_generation,p_event_id,
    p_denied_at_text::timestamptz,p_reason,v_digest)
  ON CONFLICT(tenant_id) DO UPDATE SET source_tenant_id=EXCLUDED.source_tenant_id,
    source_subscription_id=EXCLUDED.source_subscription_id,
    revocation_generation=EXCLUDED.revocation_generation,event_id=EXCLUDED.event_id,
    denied_at=EXCLUDED.denied_at,reason_code=EXCLUDED.reason_code,event_digest=EXCLUDED.event_digest
  WHERE app.ai_entitlement_emergency_denials.revocation_generation < EXCLUDED.revocation_generation;
  RETURN FOUND;
END $$;

GRANT SELECT ON app.entitlement_tenant_mappings TO aiws_entitlement_owner;

-- Owner role owns the protected data/functions but has NOBYPASSRLS.
ALTER TABLE app.ai_entitlement_event_receipts OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_consumer_state OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_projection OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_quarantine OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_emergency_denials OWNER TO aiws_entitlement_owner;
ALTER TABLE app.entitlement_source_keys OWNER TO aiws_entitlement_owner;
ALTER TABLE app.entitlement_emergency_keys OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_entitlement_quarantine(uuid,uuid,uuid,bigint,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_apply_entitlement_event(uuid,uuid,text,smallint,uuid,bigint,bigint,uuid,text,text,text,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_confirm_entitlement_freshness(uuid,uuid,bigint,uuid,text,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_apply_emergency_deny(uuid,uuid,bigint,uuid,bigint,text,text,text,text) OWNER TO aiws_entitlement_owner;

REVOKE ALL ON ALL TABLES IN SCHEMA app FROM PUBLIC, aiws_entitlement_relay;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA app FROM PUBLIC, aiws_entitlement_relay;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.fn_apply_entitlement_event(uuid,uuid,text,smallint,uuid,bigint,bigint,uuid,text,text,text,text,text) TO aiws_entitlement_relay;
GRANT EXECUTE ON FUNCTION app.fn_confirm_entitlement_freshness(uuid,uuid,bigint,uuid,text,text,text) TO aiws_entitlement_relay;
GRANT EXECUTE ON FUNCTION app.fn_apply_emergency_deny(uuid,uuid,bigint,uuid,bigint,text,text,text,text) TO aiws_entitlement_relay;
 OR
     coalesce(v_payload->>'approvalEvidenceDigest','') !~ '^[0-9a-f]{64}
    RAISE EXCEPTION 'invalid projection payload' USING ERRCODE='22023';
  END IF;

  INSERT INTO app.ai_entitlement_event_receipts(event_id,tenant_id,source_tenant_id,
    source_subscription_id,aggregate_sequence,event_type,event_digest,receipt_id)
  VALUES(p_event_id,v_tc_tenant,p_source_tenant,p_subscription,p_sequence,p_event_type,v_digest,v_receipt);
  INSERT INTO app.ai_entitlement_consumer_state(source_subscription_id,tenant_id,source_tenant_id,
    last_sequence,last_event_id,last_event_digest)
  VALUES(p_subscription,v_tc_tenant,p_source_tenant,p_sequence,p_event_id,v_digest)
  ON CONFLICT(source_subscription_id) DO UPDATE SET last_sequence=EXCLUDED.last_sequence,
    last_event_id=EXCLUDED.last_event_id,last_event_digest=EXCLUDED.last_event_digest,
    updated_at=clock_timestamp();
  INSERT INTO app.ai_entitlement_projection(tenant_id,source_tenant_id,source_subscription_id,
    active_generation,plan_version_id,plan_version_number,subscription_status,period_start,period_end,
    operation_allowlist,model_allowlist,limits,plan_snapshot_digest,source_aggregate_sequence,
    source_event_id,source_event_digest,source_occurred_at,revoked_at,projection_version)
  VALUES(v_tc_tenant,p_source_tenant,p_subscription,p_generation,
    (v_payload->>'planVersionId')::uuid,(v_payload->>'planVersionNumber')::integer,v_status,
    (v_payload->>'periodStart')::timestamptz,(v_payload->>'periodEnd')::timestamptz,
    v_payload->'operationAllowlist',v_payload->'modelAllowlist',v_payload->'limits',
    v_payload->>'planSnapshotDigest',p_sequence,p_event_id,v_digest,v_occurred,
    CASE WHEN v_status='revoked' THEN clock_timestamp() ELSE NULL END,1)
  ON CONFLICT(tenant_id) DO UPDATE SET source_tenant_id=EXCLUDED.source_tenant_id,
    source_subscription_id=EXCLUDED.source_subscription_id,active_generation=EXCLUDED.active_generation,
    plan_version_id=EXCLUDED.plan_version_id,plan_version_number=EXCLUDED.plan_version_number,
    subscription_status=EXCLUDED.subscription_status,period_start=EXCLUDED.period_start,
    period_end=EXCLUDED.period_end,operation_allowlist=EXCLUDED.operation_allowlist,
    model_allowlist=EXCLUDED.model_allowlist,limits=EXCLUDED.limits,
    plan_snapshot_digest=EXCLUDED.plan_snapshot_digest,
    source_aggregate_sequence=EXCLUDED.source_aggregate_sequence,source_event_id=EXCLUDED.source_event_id,
    source_event_digest=EXCLUDED.source_event_digest,source_occurred_at=EXCLUDED.source_occurred_at,
    revoked_at=EXCLUDED.revoked_at,freshness_confirmed_at=NULL,freshness_deadline=NULL,
    projection_version=app.ai_entitlement_projection.projection_version+1,applied_at=clock_timestamp();
  RETURN QUERY SELECT 'applied'::text,v_receipt;
END $$;

CREATE OR REPLACE FUNCTION app.fn_confirm_entitlement_freshness(
  p_source_tenant uuid,p_subscription uuid,p_sequence bigint,p_confirmation_id uuid,
  p_confirmed_at_text text,p_key_id text,p_signature_hex text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE v_tenant uuid; v_secret bytea; v_material text; v_confirmed timestamptz;
BEGIN
  SELECT tc_tenant_id INTO STRICT v_tenant FROM app.entitlement_tenant_mappings
    WHERE source_tenant_id=p_source_tenant AND status='active';
  SELECT secret INTO STRICT v_secret FROM app.entitlement_source_keys WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|','freshness',p_source_tenant::text,p_subscription::text,
    p_sequence::text,p_confirmation_id::text,p_confirmed_at_text);
  IF encode(hmac(convert_to(v_material,'UTF8'),v_secret,'sha256'),'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid freshness signature' USING ERRCODE='28000';
  END IF;
  v_confirmed := p_confirmed_at_text::timestamptz;
  IF v_confirmed > clock_timestamp()+interval '5 seconds' OR
     v_confirmed < clock_timestamp()-interval '60 seconds' THEN
    RETURN false;
  END IF;
  PERFORM set_config('app.entitlement_tenant',v_tenant::text,true);
  UPDATE app.ai_entitlement_projection p SET freshness_confirmed_at=v_confirmed,
    freshness_deadline=LEAST(v_confirmed+interval '60 seconds',clock_timestamp()+interval '60 seconds')
   WHERE p.tenant_id=v_tenant AND p.source_tenant_id=p_source_tenant
     AND p.source_subscription_id=p_subscription AND p.source_aggregate_sequence=p_sequence
     AND p.subscription_status='active' AND p.revoked_at IS NULL;
  RETURN FOUND;
END $$;

CREATE OR REPLACE FUNCTION app.fn_apply_emergency_deny(
  p_source_tenant uuid,p_subscription uuid,p_generation bigint,p_event_id uuid,
  p_revocation_generation bigint,p_denied_at_text text,p_reason text,
  p_key_id text,p_signature_hex text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE v_tenant uuid; v_secret bytea; v_material text; v_digest text;
BEGIN
  IF p_revocation_generation <= 0 OR length(p_reason) NOT BETWEEN 1 AND 64 THEN
    RAISE EXCEPTION 'invalid emergency denial envelope' USING ERRCODE='22023';
  END IF;
  SELECT tc_tenant_id INTO STRICT v_tenant FROM app.entitlement_tenant_mappings
    WHERE source_tenant_id=p_source_tenant AND status='active';
  SELECT secret INTO STRICT v_secret FROM app.entitlement_emergency_keys
    WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|','emergency-deny',p_source_tenant::text,p_subscription::text,
    p_generation::text,p_event_id::text,p_revocation_generation::text,p_denied_at_text,p_reason);
  v_digest := encode(digest(convert_to(v_material,'UTF8'),'sha256'),'hex');
  IF encode(hmac(convert_to(v_material,'UTF8'),v_secret,'sha256'),'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid emergency deny signature' USING ERRCODE='28000';
  END IF;
  PERFORM set_config('app.entitlement_tenant',v_tenant::text,true);
  INSERT INTO app.ai_entitlement_emergency_denials(tenant_id,source_tenant_id,source_subscription_id,
    revocation_generation,event_id,denied_at,reason_code,event_digest)
  VALUES(v_tenant,p_source_tenant,p_subscription,p_revocation_generation,p_event_id,
    p_denied_at_text::timestamptz,p_reason,v_digest)
  ON CONFLICT(tenant_id) DO UPDATE SET source_tenant_id=EXCLUDED.source_tenant_id,
    source_subscription_id=EXCLUDED.source_subscription_id,
    revocation_generation=EXCLUDED.revocation_generation,event_id=EXCLUDED.event_id,
    denied_at=EXCLUDED.denied_at,reason_code=EXCLUDED.reason_code,event_digest=EXCLUDED.event_digest
  WHERE app.ai_entitlement_emergency_denials.revocation_generation < EXCLUDED.revocation_generation;
  RETURN FOUND;
END $$;

GRANT SELECT ON app.entitlement_tenant_mappings TO aiws_entitlement_owner;

-- Owner role owns the protected data/functions but has NOBYPASSRLS.
ALTER TABLE app.ai_entitlement_event_receipts OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_consumer_state OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_projection OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_quarantine OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_emergency_denials OWNER TO aiws_entitlement_owner;
ALTER TABLE app.entitlement_source_keys OWNER TO aiws_entitlement_owner;
ALTER TABLE app.entitlement_emergency_keys OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_entitlement_quarantine(uuid,uuid,uuid,bigint,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_apply_entitlement_event(uuid,uuid,text,smallint,uuid,bigint,bigint,uuid,text,text,text,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_confirm_entitlement_freshness(uuid,uuid,bigint,uuid,text,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_apply_emergency_deny(uuid,uuid,bigint,uuid,bigint,text,text,text,text) OWNER TO aiws_entitlement_owner;

REVOKE ALL ON ALL TABLES IN SCHEMA app FROM PUBLIC, aiws_entitlement_relay;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA app FROM PUBLIC, aiws_entitlement_relay;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.fn_apply_entitlement_event(uuid,uuid,text,smallint,uuid,bigint,bigint,uuid,text,text,text,text,text) TO aiws_entitlement_relay;
GRANT EXECUTE ON FUNCTION app.fn_confirm_entitlement_freshness(uuid,uuid,bigint,uuid,text,text,text) TO aiws_entitlement_relay;
GRANT EXECUTE ON FUNCTION app.fn_apply_emergency_deny(uuid,uuid,bigint,uuid,bigint,text,text,text,text) TO aiws_entitlement_relay;
),
  approval_evidence_digest text NOT NULL CHECK (approval_evidence_digest ~ '^[0-9a-f]{64}
  source_aggregate_sequence bigint NOT NULL CHECK (source_aggregate_sequence > 0),
  source_event_id uuid NOT NULL,
  source_event_digest text NOT NULL CHECK (source_event_digest ~ '^[0-9a-f]{64}$'),
  source_occurred_at timestamptz NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  freshness_confirmed_at timestamptz,
  freshness_deadline timestamptz,
  revoked_at timestamptz,
  projection_version bigint NOT NULL DEFAULT 1 CHECK (projection_version > 0),
  CHECK ((freshness_confirmed_at IS NULL) = (freshness_deadline IS NULL)),
  CHECK (freshness_deadline IS NULL OR freshness_deadline <= freshness_confirmed_at + interval '60 seconds')
);
CREATE INDEX IF NOT EXISTS ai_entitlement_projection_admission_idx
  ON app.ai_entitlement_projection(subscription_status, freshness_deadline);
CREATE TABLE IF NOT EXISTS app.ai_entitlement_quarantine (
  quarantine_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES app.tenants(id) ON DELETE RESTRICT,
  event_id uuid,
  source_subscription_id uuid,
  aggregate_sequence bigint,
  reason_code text NOT NULL,
  event_digest text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS ai_entitlement_quarantine_tenant_idx
  ON app.ai_entitlement_quarantine(tenant_id, created_at DESC);
CREATE TABLE IF NOT EXISTS app.ai_entitlement_emergency_denials (
  tenant_id uuid PRIMARY KEY REFERENCES app.tenants(id) ON DELETE RESTRICT,
  source_tenant_id uuid NOT NULL,
  source_subscription_id uuid NOT NULL,
  revocation_generation bigint NOT NULL CHECK (revocation_generation > 0),
  event_id uuid NOT NULL UNIQUE,
  denied_at timestamptz NOT NULL,
  reason_code text NOT NULL,
  event_digest text NOT NULL CHECK (event_digest ~ '^[0-9a-f]{64}$')
);

-- All projection-owned rows are FORCE-RLS protected. Only the NOLOGIN function
-- owner receives table DML; the LOGIN relay receives EXECUTE on narrow functions.
DO $rls$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'ai_entitlement_event_receipts','ai_entitlement_consumer_state',
    'ai_entitlement_projection','ai_entitlement_quarantine',
    'ai_entitlement_emergency_denials'
  ] LOOP
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('ALTER TABLE app.%I FORCE ROW LEVEL SECURITY',t);
    EXECUTE format('DROP POLICY IF EXISTS entitlement_owner_scope ON app.%I',t);
    EXECUTE format(
      'CREATE POLICY entitlement_owner_scope ON app.%I TO aiws_entitlement_owner USING (tenant_id::text = current_setting(''app.entitlement_tenant'',true)) WITH CHECK (tenant_id::text = current_setting(''app.entitlement_tenant'',true))',
      t);
  END LOOP;
END
$rls$;
ALTER TABLE app.entitlement_source_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.entitlement_source_keys FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS entitlement_source_keys_owner ON app.entitlement_source_keys;
CREATE POLICY entitlement_source_keys_owner ON app.entitlement_source_keys
  TO aiws_entitlement_owner USING (true) WITH CHECK (true);
ALTER TABLE app.entitlement_emergency_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.entitlement_emergency_keys FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS entitlement_emergency_keys_owner ON app.entitlement_emergency_keys;
CREATE POLICY entitlement_emergency_keys_owner ON app.entitlement_emergency_keys
  TO aiws_entitlement_owner USING (true) WITH CHECK (true);

CREATE OR REPLACE FUNCTION app.fn_entitlement_quarantine(
  p_tenant uuid,p_event uuid,p_subscription uuid,p_seq bigint,p_reason text,p_digest text
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
BEGIN
  PERFORM set_config('app.entitlement_tenant',p_tenant::text,true);
  INSERT INTO app.ai_entitlement_quarantine(tenant_id,event_id,source_subscription_id,
    aggregate_sequence,reason_code,event_digest)
  VALUES(p_tenant,p_event,p_subscription,p_seq,p_reason,p_digest);
END $$;

CREATE OR REPLACE FUNCTION app.fn_apply_entitlement_event(
  p_source_tenant uuid,
  p_event_id uuid,
  p_event_type text,
  p_schema_version smallint,
  p_subscription uuid,
  p_sequence bigint,
  p_generation bigint,
  p_source_tx uuid,
  p_occurred_at_text text,
  p_payload_text text,
  p_payload_sha256 text,
  p_key_id text,
  p_signature_hex text
) RETURNS TABLE(result_status text, receipt_id uuid)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE
  v_tc_tenant uuid; v_secret bytea; v_expected bytea; v_material text;
  v_payload jsonb; v_digest text; v_existing app.ai_entitlement_event_receipts%ROWTYPE;
  v_last bigint; v_last_event uuid; v_last_digest text;
  v_receipt uuid := gen_random_uuid(); v_occurred timestamptz;
  v_status text;
BEGIN
  IF p_schema_version <> 1 OR p_sequence <= 0 OR p_generation <= 0 OR
     p_event_type NOT IN ('commercial.subscription.activated.v1',
       'commercial.subscription.cancelled.v1','commercial.subscription.revoked.v1') THEN
    RAISE EXCEPTION 'unsupported entitlement envelope' USING ERRCODE='22023';
  END IF;
  v_payload := p_payload_text::jsonb;
  IF jsonb_typeof(v_payload) <> 'object' THEN RAISE EXCEPTION 'payload must be object'; END IF;
  v_digest := encode(digest(convert_to(p_payload_text,'UTF8'),'sha256'),'hex');
  IF v_digest <> p_payload_sha256 THEN RAISE EXCEPTION 'payload digest mismatch' USING ERRCODE='28000'; END IF;
  SELECT secret INTO STRICT v_secret FROM app.entitlement_source_keys
   WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|',p_event_id::text,p_event_type,p_schema_version::text,
    p_source_tenant::text,'tenant_subscription',p_subscription::text,
    p_sequence::text,p_generation::text,p_source_tx::text,p_occurred_at_text,
    p_payload_sha256,p_payload_text);
  v_expected := hmac(convert_to(v_material,'UTF8'),v_secret,'sha256');
  IF encode(v_expected,'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid commercial event signature' USING ERRCODE='28000';
  END IF;
  SELECT tc_tenant_id INTO STRICT v_tc_tenant FROM app.entitlement_tenant_mappings
   WHERE source_tenant_id=p_source_tenant AND status='active';
  PERFORM set_config('app.entitlement_tenant',v_tc_tenant::text,true);
  v_occurred := p_occurred_at_text::timestamptz;

  SELECT * INTO v_existing FROM app.ai_entitlement_event_receipts WHERE event_id=p_event_id;
  IF FOUND THEN
    IF v_existing.tenant_id=v_tc_tenant AND v_existing.event_digest=v_digest AND
       v_existing.source_subscription_id=p_subscription AND
       v_existing.aggregate_sequence=p_sequence THEN
      RETURN QUERY SELECT 'replay'::text,v_existing.receipt_id; RETURN;
    END IF;
    PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'event_id_digest_conflict',v_digest);
    RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
  END IF;

  SELECT last_sequence,last_event_id,last_event_digest INTO v_last,v_last_event,v_last_digest
    FROM app.ai_entitlement_consumer_state WHERE source_subscription_id=p_subscription FOR UPDATE;
  IF FOUND THEN
    IF p_sequence <= v_last THEN
      PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,
        CASE WHEN p_sequence=v_last THEN 'sequence_conflict' ELSE 'stale_sequence' END,v_digest);
      RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
    ELSIF p_sequence <> v_last+1 THEN
      PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'sequence_gap',v_digest);
      RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
    END IF;
  ELSIF p_sequence <> 1 THEN
    PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'initial_sequence_gap',v_digest);
    RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM app.ai_entitlement_projection
      WHERE tenant_id=v_tc_tenant AND active_generation > p_generation) THEN
    PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'stale_subscription_generation',v_digest);
    RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
  END IF;
  IF p_event_type='commercial.subscription.activated.v1' THEN
    v_status := 'active';
  ELSIF p_event_type='commercial.subscription.cancelled.v1' THEN
    v_status := 'cancelled';
  ELSE
    v_status := 'revoked';
  END IF;
  IF coalesce(v_payload->>'planVersionId','') !~* '^[0-9a-f-]{36}$' OR
     coalesce(v_payload->>'planVersionNumber','') !~ '^[1-9][0-9]*$' OR
     coalesce(v_payload->>'periodStart','') = '' OR coalesce(v_payload->>'periodEnd','') = '' OR
     jsonb_typeof(v_payload->'operationAllowlist') <> 'array' OR
     jsonb_typeof(v_payload->'modelAllowlist') <> 'array' OR
     jsonb_typeof(v_payload->'limits') <> 'object' OR
     coalesce(v_payload->>'planSnapshotDigest','') !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'invalid projection payload' USING ERRCODE='22023';
  END IF;

  INSERT INTO app.ai_entitlement_event_receipts(event_id,tenant_id,source_tenant_id,
    source_subscription_id,aggregate_sequence,event_type,event_digest,receipt_id)
  VALUES(p_event_id,v_tc_tenant,p_source_tenant,p_subscription,p_sequence,p_event_type,v_digest,v_receipt);
  INSERT INTO app.ai_entitlement_consumer_state(source_subscription_id,tenant_id,source_tenant_id,
    last_sequence,last_event_id,last_event_digest)
  VALUES(p_subscription,v_tc_tenant,p_source_tenant,p_sequence,p_event_id,v_digest)
  ON CONFLICT(source_subscription_id) DO UPDATE SET last_sequence=EXCLUDED.last_sequence,
    last_event_id=EXCLUDED.last_event_id,last_event_digest=EXCLUDED.last_event_digest,
    updated_at=clock_timestamp();
  INSERT INTO app.ai_entitlement_projection(tenant_id,source_tenant_id,source_subscription_id,
    active_generation,plan_version_id,plan_version_number,subscription_status,period_start,period_end,
    operation_allowlist,model_allowlist,limits,plan_snapshot_digest,source_aggregate_sequence,
    source_event_id,source_event_digest,source_occurred_at,revoked_at,projection_version)
  VALUES(v_tc_tenant,p_source_tenant,p_subscription,p_generation,
    (v_payload->>'planVersionId')::uuid,(v_payload->>'planVersionNumber')::integer,v_status,
    (v_payload->>'periodStart')::timestamptz,(v_payload->>'periodEnd')::timestamptz,
    v_payload->'operationAllowlist',v_payload->'modelAllowlist',v_payload->'limits',
    v_payload->>'planSnapshotDigest',p_sequence,p_event_id,v_digest,v_occurred,
    CASE WHEN v_status='revoked' THEN clock_timestamp() ELSE NULL END,1)
  ON CONFLICT(tenant_id) DO UPDATE SET source_tenant_id=EXCLUDED.source_tenant_id,
    source_subscription_id=EXCLUDED.source_subscription_id,active_generation=EXCLUDED.active_generation,
    plan_version_id=EXCLUDED.plan_version_id,plan_version_number=EXCLUDED.plan_version_number,
    subscription_status=EXCLUDED.subscription_status,period_start=EXCLUDED.period_start,
    period_end=EXCLUDED.period_end,operation_allowlist=EXCLUDED.operation_allowlist,
    model_allowlist=EXCLUDED.model_allowlist,limits=EXCLUDED.limits,
    plan_snapshot_digest=EXCLUDED.plan_snapshot_digest,
    source_aggregate_sequence=EXCLUDED.source_aggregate_sequence,source_event_id=EXCLUDED.source_event_id,
    source_event_digest=EXCLUDED.source_event_digest,source_occurred_at=EXCLUDED.source_occurred_at,
    revoked_at=EXCLUDED.revoked_at,freshness_confirmed_at=NULL,freshness_deadline=NULL,
    projection_version=app.ai_entitlement_projection.projection_version+1,applied_at=clock_timestamp();
  RETURN QUERY SELECT 'applied'::text,v_receipt;
END $$;

CREATE OR REPLACE FUNCTION app.fn_confirm_entitlement_freshness(
  p_source_tenant uuid,p_subscription uuid,p_sequence bigint,p_confirmation_id uuid,
  p_confirmed_at_text text,p_key_id text,p_signature_hex text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE v_tenant uuid; v_secret bytea; v_material text; v_confirmed timestamptz;
BEGIN
  SELECT tc_tenant_id INTO STRICT v_tenant FROM app.entitlement_tenant_mappings
    WHERE source_tenant_id=p_source_tenant AND status='active';
  SELECT secret INTO STRICT v_secret FROM app.entitlement_source_keys WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|','freshness',p_source_tenant::text,p_subscription::text,
    p_sequence::text,p_confirmation_id::text,p_confirmed_at_text);
  IF encode(hmac(convert_to(v_material,'UTF8'),v_secret,'sha256'),'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid freshness signature' USING ERRCODE='28000';
  END IF;
  v_confirmed := p_confirmed_at_text::timestamptz;
  IF v_confirmed > clock_timestamp()+interval '5 seconds' OR
     v_confirmed < clock_timestamp()-interval '60 seconds' THEN
    RETURN false;
  END IF;
  PERFORM set_config('app.entitlement_tenant',v_tenant::text,true);
  UPDATE app.ai_entitlement_projection p SET freshness_confirmed_at=v_confirmed,
    freshness_deadline=LEAST(v_confirmed+interval '60 seconds',clock_timestamp()+interval '60 seconds')
   WHERE p.tenant_id=v_tenant AND p.source_tenant_id=p_source_tenant
     AND p.source_subscription_id=p_subscription AND p.source_aggregate_sequence=p_sequence
     AND p.subscription_status='active' AND p.revoked_at IS NULL;
  RETURN FOUND;
END $$;

CREATE OR REPLACE FUNCTION app.fn_apply_emergency_deny(
  p_source_tenant uuid,p_subscription uuid,p_generation bigint,p_event_id uuid,
  p_revocation_generation bigint,p_denied_at_text text,p_reason text,
  p_key_id text,p_signature_hex text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE v_tenant uuid; v_secret bytea; v_material text; v_digest text;
BEGIN
  IF p_revocation_generation <= 0 OR length(p_reason) NOT BETWEEN 1 AND 64 THEN
    RAISE EXCEPTION 'invalid emergency denial envelope' USING ERRCODE='22023';
  END IF;
  SELECT tc_tenant_id INTO STRICT v_tenant FROM app.entitlement_tenant_mappings
    WHERE source_tenant_id=p_source_tenant AND status='active';
  SELECT secret INTO STRICT v_secret FROM app.entitlement_emergency_keys
    WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|','emergency-deny',p_source_tenant::text,p_subscription::text,
    p_generation::text,p_event_id::text,p_revocation_generation::text,p_denied_at_text,p_reason);
  v_digest := encode(digest(convert_to(v_material,'UTF8'),'sha256'),'hex');
  IF encode(hmac(convert_to(v_material,'UTF8'),v_secret,'sha256'),'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid emergency deny signature' USING ERRCODE='28000';
  END IF;
  PERFORM set_config('app.entitlement_tenant',v_tenant::text,true);
  INSERT INTO app.ai_entitlement_emergency_denials(tenant_id,source_tenant_id,source_subscription_id,
    revocation_generation,event_id,denied_at,reason_code,event_digest)
  VALUES(v_tenant,p_source_tenant,p_subscription,p_revocation_generation,p_event_id,
    p_denied_at_text::timestamptz,p_reason,v_digest)
  ON CONFLICT(tenant_id) DO UPDATE SET source_tenant_id=EXCLUDED.source_tenant_id,
    source_subscription_id=EXCLUDED.source_subscription_id,
    revocation_generation=EXCLUDED.revocation_generation,event_id=EXCLUDED.event_id,
    denied_at=EXCLUDED.denied_at,reason_code=EXCLUDED.reason_code,event_digest=EXCLUDED.event_digest
  WHERE app.ai_entitlement_emergency_denials.revocation_generation < EXCLUDED.revocation_generation;
  RETURN FOUND;
END $$;

GRANT SELECT ON app.entitlement_tenant_mappings TO aiws_entitlement_owner;

-- Owner role owns the protected data/functions but has NOBYPASSRLS.
ALTER TABLE app.ai_entitlement_event_receipts OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_consumer_state OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_projection OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_quarantine OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_emergency_denials OWNER TO aiws_entitlement_owner;
ALTER TABLE app.entitlement_source_keys OWNER TO aiws_entitlement_owner;
ALTER TABLE app.entitlement_emergency_keys OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_entitlement_quarantine(uuid,uuid,uuid,bigint,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_apply_entitlement_event(uuid,uuid,text,smallint,uuid,bigint,bigint,uuid,text,text,text,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_confirm_entitlement_freshness(uuid,uuid,bigint,uuid,text,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_apply_emergency_deny(uuid,uuid,bigint,uuid,bigint,text,text,text,text) OWNER TO aiws_entitlement_owner;

REVOKE ALL ON ALL TABLES IN SCHEMA app FROM PUBLIC, aiws_entitlement_relay;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA app FROM PUBLIC, aiws_entitlement_relay;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.fn_apply_entitlement_event(uuid,uuid,text,smallint,uuid,bigint,bigint,uuid,text,text,text,text,text) TO aiws_entitlement_relay;
GRANT EXECUTE ON FUNCTION app.fn_confirm_entitlement_freshness(uuid,uuid,bigint,uuid,text,text,text) TO aiws_entitlement_relay;
GRANT EXECUTE ON FUNCTION app.fn_apply_emergency_deny(uuid,uuid,bigint,uuid,bigint,text,text,text,text) TO aiws_entitlement_relay;
),
  source_aggregate_sequence bigint NOT NULL CHECK (source_aggregate_sequence > 0),
  source_event_id uuid NOT NULL,
  source_event_digest text NOT NULL CHECK (source_event_digest ~ '^[0-9a-f]{64}$'),
  source_occurred_at timestamptz NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  freshness_confirmed_at timestamptz,
  freshness_deadline timestamptz,
  revoked_at timestamptz,
  projection_version bigint NOT NULL DEFAULT 1 CHECK (projection_version > 0),
  CHECK ((freshness_confirmed_at IS NULL) = (freshness_deadline IS NULL)),
  CHECK (freshness_deadline IS NULL OR freshness_deadline <= freshness_confirmed_at + interval '60 seconds')
);
CREATE INDEX IF NOT EXISTS ai_entitlement_projection_admission_idx
  ON app.ai_entitlement_projection(subscription_status, freshness_deadline);
CREATE TABLE IF NOT EXISTS app.ai_entitlement_quarantine (
  quarantine_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES app.tenants(id) ON DELETE RESTRICT,
  event_id uuid,
  source_subscription_id uuid,
  aggregate_sequence bigint,
  reason_code text NOT NULL,
  event_digest text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS ai_entitlement_quarantine_tenant_idx
  ON app.ai_entitlement_quarantine(tenant_id, created_at DESC);
CREATE TABLE IF NOT EXISTS app.ai_entitlement_emergency_denials (
  tenant_id uuid PRIMARY KEY REFERENCES app.tenants(id) ON DELETE RESTRICT,
  source_tenant_id uuid NOT NULL,
  source_subscription_id uuid NOT NULL,
  revocation_generation bigint NOT NULL CHECK (revocation_generation > 0),
  event_id uuid NOT NULL UNIQUE,
  denied_at timestamptz NOT NULL,
  reason_code text NOT NULL,
  event_digest text NOT NULL CHECK (event_digest ~ '^[0-9a-f]{64}$')
);

-- All projection-owned rows are FORCE-RLS protected. Only the NOLOGIN function
-- owner receives table DML; the LOGIN relay receives EXECUTE on narrow functions.
DO $rls$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'ai_entitlement_event_receipts','ai_entitlement_consumer_state',
    'ai_entitlement_projection','ai_entitlement_quarantine',
    'ai_entitlement_emergency_denials'
  ] LOOP
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('ALTER TABLE app.%I FORCE ROW LEVEL SECURITY',t);
    EXECUTE format('DROP POLICY IF EXISTS entitlement_owner_scope ON app.%I',t);
    EXECUTE format(
      'CREATE POLICY entitlement_owner_scope ON app.%I TO aiws_entitlement_owner USING (tenant_id::text = current_setting(''app.entitlement_tenant'',true)) WITH CHECK (tenant_id::text = current_setting(''app.entitlement_tenant'',true))',
      t);
  END LOOP;
END
$rls$;
ALTER TABLE app.entitlement_source_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.entitlement_source_keys FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS entitlement_source_keys_owner ON app.entitlement_source_keys;
CREATE POLICY entitlement_source_keys_owner ON app.entitlement_source_keys
  TO aiws_entitlement_owner USING (true) WITH CHECK (true);
ALTER TABLE app.entitlement_emergency_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.entitlement_emergency_keys FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS entitlement_emergency_keys_owner ON app.entitlement_emergency_keys;
CREATE POLICY entitlement_emergency_keys_owner ON app.entitlement_emergency_keys
  TO aiws_entitlement_owner USING (true) WITH CHECK (true);

CREATE OR REPLACE FUNCTION app.fn_entitlement_quarantine(
  p_tenant uuid,p_event uuid,p_subscription uuid,p_seq bigint,p_reason text,p_digest text
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
BEGIN
  PERFORM set_config('app.entitlement_tenant',p_tenant::text,true);
  INSERT INTO app.ai_entitlement_quarantine(tenant_id,event_id,source_subscription_id,
    aggregate_sequence,reason_code,event_digest)
  VALUES(p_tenant,p_event,p_subscription,p_seq,p_reason,p_digest);
END $$;

CREATE OR REPLACE FUNCTION app.fn_apply_entitlement_event(
  p_source_tenant uuid,
  p_event_id uuid,
  p_event_type text,
  p_schema_version smallint,
  p_subscription uuid,
  p_sequence bigint,
  p_generation bigint,
  p_source_tx uuid,
  p_occurred_at_text text,
  p_payload_text text,
  p_payload_sha256 text,
  p_key_id text,
  p_signature_hex text
) RETURNS TABLE(result_status text, receipt_id uuid)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE
  v_tc_tenant uuid; v_secret bytea; v_expected bytea; v_material text;
  v_payload jsonb; v_digest text; v_existing app.ai_entitlement_event_receipts%ROWTYPE;
  v_last bigint; v_last_event uuid; v_last_digest text;
  v_receipt uuid := gen_random_uuid(); v_occurred timestamptz;
  v_status text;
BEGIN
  IF p_schema_version <> 1 OR p_sequence <= 0 OR p_generation <= 0 OR
     p_event_type NOT IN ('commercial.subscription.activated.v1',
       'commercial.subscription.cancelled.v1','commercial.subscription.revoked.v1') THEN
    RAISE EXCEPTION 'unsupported entitlement envelope' USING ERRCODE='22023';
  END IF;
  v_payload := p_payload_text::jsonb;
  IF jsonb_typeof(v_payload) <> 'object' THEN RAISE EXCEPTION 'payload must be object'; END IF;
  v_digest := encode(digest(convert_to(p_payload_text,'UTF8'),'sha256'),'hex');
  IF v_digest <> p_payload_sha256 THEN RAISE EXCEPTION 'payload digest mismatch' USING ERRCODE='28000'; END IF;
  SELECT secret INTO STRICT v_secret FROM app.entitlement_source_keys
   WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|',p_event_id::text,p_event_type,p_schema_version::text,
    p_source_tenant::text,'tenant_subscription',p_subscription::text,
    p_sequence::text,p_generation::text,p_source_tx::text,p_occurred_at_text,
    p_payload_sha256,p_payload_text);
  v_expected := hmac(convert_to(v_material,'UTF8'),v_secret,'sha256');
  IF encode(v_expected,'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid commercial event signature' USING ERRCODE='28000';
  END IF;
  SELECT tc_tenant_id INTO STRICT v_tc_tenant FROM app.entitlement_tenant_mappings
   WHERE source_tenant_id=p_source_tenant AND status='active';
  PERFORM set_config('app.entitlement_tenant',v_tc_tenant::text,true);
  v_occurred := p_occurred_at_text::timestamptz;

  SELECT * INTO v_existing FROM app.ai_entitlement_event_receipts WHERE event_id=p_event_id;
  IF FOUND THEN
    IF v_existing.tenant_id=v_tc_tenant AND v_existing.event_digest=v_digest AND
       v_existing.source_subscription_id=p_subscription AND
       v_existing.aggregate_sequence=p_sequence THEN
      RETURN QUERY SELECT 'replay'::text,v_existing.receipt_id; RETURN;
    END IF;
    PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'event_id_digest_conflict',v_digest);
    RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
  END IF;

  SELECT last_sequence,last_event_id,last_event_digest INTO v_last,v_last_event,v_last_digest
    FROM app.ai_entitlement_consumer_state WHERE source_subscription_id=p_subscription FOR UPDATE;
  IF FOUND THEN
    IF p_sequence <= v_last THEN
      PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,
        CASE WHEN p_sequence=v_last THEN 'sequence_conflict' ELSE 'stale_sequence' END,v_digest);
      RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
    ELSIF p_sequence <> v_last+1 THEN
      PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'sequence_gap',v_digest);
      RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
    END IF;
  ELSIF p_sequence <> 1 THEN
    PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'initial_sequence_gap',v_digest);
    RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM app.ai_entitlement_projection
      WHERE tenant_id=v_tc_tenant AND active_generation > p_generation) THEN
    PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'stale_subscription_generation',v_digest);
    RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
  END IF;
  IF p_event_type='commercial.subscription.activated.v1' THEN
    v_status := 'active';
  ELSIF p_event_type='commercial.subscription.cancelled.v1' THEN
    v_status := 'cancelled';
  ELSE
    v_status := 'revoked';
  END IF;
  IF coalesce(v_payload->>'planVersionId','') !~* '^[0-9a-f-]{36}$' OR
     coalesce(v_payload->>'planVersionNumber','') !~ '^[1-9][0-9]*$' OR
     coalesce(v_payload->>'periodStart','') = '' OR coalesce(v_payload->>'periodEnd','') = '' OR
     jsonb_typeof(v_payload->'operationAllowlist') <> 'array' OR
     jsonb_typeof(v_payload->'modelAllowlist') <> 'array' OR
     jsonb_typeof(v_payload->'limits') <> 'object' OR
     coalesce(v_payload->>'planSnapshotDigest','') !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'invalid projection payload' USING ERRCODE='22023';
  END IF;

  INSERT INTO app.ai_entitlement_event_receipts(event_id,tenant_id,source_tenant_id,
    source_subscription_id,aggregate_sequence,event_type,event_digest,receipt_id)
  VALUES(p_event_id,v_tc_tenant,p_source_tenant,p_subscription,p_sequence,p_event_type,v_digest,v_receipt);
  INSERT INTO app.ai_entitlement_consumer_state(source_subscription_id,tenant_id,source_tenant_id,
    last_sequence,last_event_id,last_event_digest)
  VALUES(p_subscription,v_tc_tenant,p_source_tenant,p_sequence,p_event_id,v_digest)
  ON CONFLICT(source_subscription_id) DO UPDATE SET last_sequence=EXCLUDED.last_sequence,
    last_event_id=EXCLUDED.last_event_id,last_event_digest=EXCLUDED.last_event_digest,
    updated_at=clock_timestamp();
  INSERT INTO app.ai_entitlement_projection(tenant_id,source_tenant_id,source_subscription_id,
    active_generation,plan_version_id,plan_version_number,subscription_status,period_start,period_end,
    operation_allowlist,model_allowlist,limits,plan_snapshot_digest,source_aggregate_sequence,
    source_event_id,source_event_digest,source_occurred_at,revoked_at,projection_version)
  VALUES(v_tc_tenant,p_source_tenant,p_subscription,p_generation,
    (v_payload->>'planVersionId')::uuid,(v_payload->>'planVersionNumber')::integer,v_status,
    (v_payload->>'periodStart')::timestamptz,(v_payload->>'periodEnd')::timestamptz,
    v_payload->'operationAllowlist',v_payload->'modelAllowlist',v_payload->'limits',
    v_payload->>'planSnapshotDigest',p_sequence,p_event_id,v_digest,v_occurred,
    CASE WHEN v_status='revoked' THEN clock_timestamp() ELSE NULL END,1)
  ON CONFLICT(tenant_id) DO UPDATE SET source_tenant_id=EXCLUDED.source_tenant_id,
    source_subscription_id=EXCLUDED.source_subscription_id,active_generation=EXCLUDED.active_generation,
    plan_version_id=EXCLUDED.plan_version_id,plan_version_number=EXCLUDED.plan_version_number,
    subscription_status=EXCLUDED.subscription_status,period_start=EXCLUDED.period_start,
    period_end=EXCLUDED.period_end,operation_allowlist=EXCLUDED.operation_allowlist,
    model_allowlist=EXCLUDED.model_allowlist,limits=EXCLUDED.limits,
    plan_snapshot_digest=EXCLUDED.plan_snapshot_digest,
    source_aggregate_sequence=EXCLUDED.source_aggregate_sequence,source_event_id=EXCLUDED.source_event_id,
    source_event_digest=EXCLUDED.source_event_digest,source_occurred_at=EXCLUDED.source_occurred_at,
    revoked_at=EXCLUDED.revoked_at,freshness_confirmed_at=NULL,freshness_deadline=NULL,
    projection_version=app.ai_entitlement_projection.projection_version+1,applied_at=clock_timestamp();
  RETURN QUERY SELECT 'applied'::text,v_receipt;
END $$;

CREATE OR REPLACE FUNCTION app.fn_confirm_entitlement_freshness(
  p_source_tenant uuid,p_subscription uuid,p_sequence bigint,p_confirmation_id uuid,
  p_confirmed_at_text text,p_key_id text,p_signature_hex text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE v_tenant uuid; v_secret bytea; v_material text; v_confirmed timestamptz;
BEGIN
  SELECT tc_tenant_id INTO STRICT v_tenant FROM app.entitlement_tenant_mappings
    WHERE source_tenant_id=p_source_tenant AND status='active';
  SELECT secret INTO STRICT v_secret FROM app.entitlement_source_keys WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|','freshness',p_source_tenant::text,p_subscription::text,
    p_sequence::text,p_confirmation_id::text,p_confirmed_at_text);
  IF encode(hmac(convert_to(v_material,'UTF8'),v_secret,'sha256'),'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid freshness signature' USING ERRCODE='28000';
  END IF;
  v_confirmed := p_confirmed_at_text::timestamptz;
  IF v_confirmed > clock_timestamp()+interval '5 seconds' OR
     v_confirmed < clock_timestamp()-interval '60 seconds' THEN
    RETURN false;
  END IF;
  PERFORM set_config('app.entitlement_tenant',v_tenant::text,true);
  UPDATE app.ai_entitlement_projection p SET freshness_confirmed_at=v_confirmed,
    freshness_deadline=LEAST(v_confirmed+interval '60 seconds',clock_timestamp()+interval '60 seconds')
   WHERE p.tenant_id=v_tenant AND p.source_tenant_id=p_source_tenant
     AND p.source_subscription_id=p_subscription AND p.source_aggregate_sequence=p_sequence
     AND p.subscription_status='active' AND p.revoked_at IS NULL;
  RETURN FOUND;
END $$;

CREATE OR REPLACE FUNCTION app.fn_apply_emergency_deny(
  p_source_tenant uuid,p_subscription uuid,p_generation bigint,p_event_id uuid,
  p_revocation_generation bigint,p_denied_at_text text,p_reason text,
  p_key_id text,p_signature_hex text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE v_tenant uuid; v_secret bytea; v_material text; v_digest text;
BEGIN
  IF p_revocation_generation <= 0 OR length(p_reason) NOT BETWEEN 1 AND 64 THEN
    RAISE EXCEPTION 'invalid emergency denial envelope' USING ERRCODE='22023';
  END IF;
  SELECT tc_tenant_id INTO STRICT v_tenant FROM app.entitlement_tenant_mappings
    WHERE source_tenant_id=p_source_tenant AND status='active';
  SELECT secret INTO STRICT v_secret FROM app.entitlement_emergency_keys
    WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|','emergency-deny',p_source_tenant::text,p_subscription::text,
    p_generation::text,p_event_id::text,p_revocation_generation::text,p_denied_at_text,p_reason);
  v_digest := encode(digest(convert_to(v_material,'UTF8'),'sha256'),'hex');
  IF encode(hmac(convert_to(v_material,'UTF8'),v_secret,'sha256'),'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid emergency deny signature' USING ERRCODE='28000';
  END IF;
  PERFORM set_config('app.entitlement_tenant',v_tenant::text,true);
  INSERT INTO app.ai_entitlement_emergency_denials(tenant_id,source_tenant_id,source_subscription_id,
    revocation_generation,event_id,denied_at,reason_code,event_digest)
  VALUES(v_tenant,p_source_tenant,p_subscription,p_revocation_generation,p_event_id,
    p_denied_at_text::timestamptz,p_reason,v_digest)
  ON CONFLICT(tenant_id) DO UPDATE SET source_tenant_id=EXCLUDED.source_tenant_id,
    source_subscription_id=EXCLUDED.source_subscription_id,
    revocation_generation=EXCLUDED.revocation_generation,event_id=EXCLUDED.event_id,
    denied_at=EXCLUDED.denied_at,reason_code=EXCLUDED.reason_code,event_digest=EXCLUDED.event_digest
  WHERE app.ai_entitlement_emergency_denials.revocation_generation < EXCLUDED.revocation_generation;
  RETURN FOUND;
END $$;

GRANT SELECT ON app.entitlement_tenant_mappings TO aiws_entitlement_owner;

-- Owner role owns the protected data/functions but has NOBYPASSRLS.
ALTER TABLE app.ai_entitlement_event_receipts OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_consumer_state OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_projection OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_quarantine OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_emergency_denials OWNER TO aiws_entitlement_owner;
ALTER TABLE app.entitlement_source_keys OWNER TO aiws_entitlement_owner;
ALTER TABLE app.entitlement_emergency_keys OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_entitlement_quarantine(uuid,uuid,uuid,bigint,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_apply_entitlement_event(uuid,uuid,text,smallint,uuid,bigint,bigint,uuid,text,text,text,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_confirm_entitlement_freshness(uuid,uuid,bigint,uuid,text,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_apply_emergency_deny(uuid,uuid,bigint,uuid,bigint,text,text,text,text) OWNER TO aiws_entitlement_owner;

REVOKE ALL ON ALL TABLES IN SCHEMA app FROM PUBLIC, aiws_entitlement_relay;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA app FROM PUBLIC, aiws_entitlement_relay;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.fn_apply_entitlement_event(uuid,uuid,text,smallint,uuid,bigint,bigint,uuid,text,text,text,text,text) TO aiws_entitlement_relay;
GRANT EXECUTE ON FUNCTION app.fn_confirm_entitlement_freshness(uuid,uuid,bigint,uuid,text,text,text) TO aiws_entitlement_relay;
GRANT EXECUTE ON FUNCTION app.fn_apply_emergency_deny(uuid,uuid,bigint,uuid,bigint,text,text,text,text) TO aiws_entitlement_relay;
 THEN
    RAISE EXCEPTION 'invalid projection payload' USING ERRCODE='22023';
  END IF;

  INSERT INTO app.ai_entitlement_event_receipts(event_id,tenant_id,source_tenant_id,
    source_subscription_id,aggregate_sequence,event_type,event_digest,receipt_id)
  VALUES(p_event_id,v_tc_tenant,p_source_tenant,p_subscription,p_sequence,p_event_type,v_digest,v_receipt);
  INSERT INTO app.ai_entitlement_consumer_state(source_subscription_id,tenant_id,source_tenant_id,
    last_sequence,last_event_id,last_event_digest)
  VALUES(p_subscription,v_tc_tenant,p_source_tenant,p_sequence,p_event_id,v_digest)
  ON CONFLICT(source_subscription_id) DO UPDATE SET last_sequence=EXCLUDED.last_sequence,
    last_event_id=EXCLUDED.last_event_id,last_event_digest=EXCLUDED.last_event_digest,
    updated_at=clock_timestamp();
  INSERT INTO app.ai_entitlement_projection(tenant_id,source_tenant_id,source_subscription_id,
    active_generation,plan_version_id,plan_version_number,subscription_status,period_start,period_end,
    operation_allowlist,model_allowlist,limits,plan_snapshot_digest,source_aggregate_sequence,
    source_event_id,source_event_digest,source_occurred_at,revoked_at,projection_version)
  VALUES(v_tc_tenant,p_source_tenant,p_subscription,p_generation,
    (v_payload->>'planVersionId')::uuid,(v_payload->>'planVersionNumber')::integer,v_status,
    (v_payload->>'periodStart')::timestamptz,(v_payload->>'periodEnd')::timestamptz,
    v_payload->'operationAllowlist',v_payload->'modelAllowlist',v_payload->'limits',
    v_payload->>'planSnapshotDigest',p_sequence,p_event_id,v_digest,v_occurred,
    CASE WHEN v_status='revoked' THEN clock_timestamp() ELSE NULL END,1)
  ON CONFLICT(tenant_id) DO UPDATE SET source_tenant_id=EXCLUDED.source_tenant_id,
    source_subscription_id=EXCLUDED.source_subscription_id,active_generation=EXCLUDED.active_generation,
    plan_version_id=EXCLUDED.plan_version_id,plan_version_number=EXCLUDED.plan_version_number,
    subscription_status=EXCLUDED.subscription_status,period_start=EXCLUDED.period_start,
    period_end=EXCLUDED.period_end,operation_allowlist=EXCLUDED.operation_allowlist,
    model_allowlist=EXCLUDED.model_allowlist,limits=EXCLUDED.limits,
    plan_snapshot_digest=EXCLUDED.plan_snapshot_digest,
    source_aggregate_sequence=EXCLUDED.source_aggregate_sequence,source_event_id=EXCLUDED.source_event_id,
    source_event_digest=EXCLUDED.source_event_digest,source_occurred_at=EXCLUDED.source_occurred_at,
    revoked_at=EXCLUDED.revoked_at,freshness_confirmed_at=NULL,freshness_deadline=NULL,
    projection_version=app.ai_entitlement_projection.projection_version+1,applied_at=clock_timestamp();
  RETURN QUERY SELECT 'applied'::text,v_receipt;
END $$;

CREATE OR REPLACE FUNCTION app.fn_confirm_entitlement_freshness(
  p_source_tenant uuid,p_subscription uuid,p_sequence bigint,p_confirmation_id uuid,
  p_confirmed_at_text text,p_key_id text,p_signature_hex text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE v_tenant uuid; v_secret bytea; v_material text; v_confirmed timestamptz;
BEGIN
  SELECT tc_tenant_id INTO STRICT v_tenant FROM app.entitlement_tenant_mappings
    WHERE source_tenant_id=p_source_tenant AND status='active';
  SELECT secret INTO STRICT v_secret FROM app.entitlement_source_keys WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|','freshness',p_source_tenant::text,p_subscription::text,
    p_sequence::text,p_confirmation_id::text,p_confirmed_at_text);
  IF encode(hmac(convert_to(v_material,'UTF8'),v_secret,'sha256'),'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid freshness signature' USING ERRCODE='28000';
  END IF;
  v_confirmed := p_confirmed_at_text::timestamptz;
  IF v_confirmed > clock_timestamp()+interval '5 seconds' OR
     v_confirmed < clock_timestamp()-interval '60 seconds' THEN
    RETURN false;
  END IF;
  PERFORM set_config('app.entitlement_tenant',v_tenant::text,true);
  UPDATE app.ai_entitlement_projection p SET freshness_confirmed_at=v_confirmed,
    freshness_deadline=LEAST(v_confirmed+interval '60 seconds',clock_timestamp()+interval '60 seconds')
   WHERE p.tenant_id=v_tenant AND p.source_tenant_id=p_source_tenant
     AND p.source_subscription_id=p_subscription AND p.source_aggregate_sequence=p_sequence
     AND p.subscription_status='active' AND p.revoked_at IS NULL;
  RETURN FOUND;
END $$;

CREATE OR REPLACE FUNCTION app.fn_apply_emergency_deny(
  p_source_tenant uuid,p_subscription uuid,p_generation bigint,p_event_id uuid,
  p_revocation_generation bigint,p_denied_at_text text,p_reason text,
  p_key_id text,p_signature_hex text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE v_tenant uuid; v_secret bytea; v_material text; v_digest text;
BEGIN
  IF p_revocation_generation <= 0 OR length(p_reason) NOT BETWEEN 1 AND 64 THEN
    RAISE EXCEPTION 'invalid emergency denial envelope' USING ERRCODE='22023';
  END IF;
  SELECT tc_tenant_id INTO STRICT v_tenant FROM app.entitlement_tenant_mappings
    WHERE source_tenant_id=p_source_tenant AND status='active';
  SELECT secret INTO STRICT v_secret FROM app.entitlement_emergency_keys
    WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|','emergency-deny',p_source_tenant::text,p_subscription::text,
    p_generation::text,p_event_id::text,p_revocation_generation::text,p_denied_at_text,p_reason);
  v_digest := encode(digest(convert_to(v_material,'UTF8'),'sha256'),'hex');
  IF encode(hmac(convert_to(v_material,'UTF8'),v_secret,'sha256'),'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid emergency deny signature' USING ERRCODE='28000';
  END IF;
  PERFORM set_config('app.entitlement_tenant',v_tenant::text,true);
  INSERT INTO app.ai_entitlement_emergency_denials(tenant_id,source_tenant_id,source_subscription_id,
    revocation_generation,event_id,denied_at,reason_code,event_digest)
  VALUES(v_tenant,p_source_tenant,p_subscription,p_revocation_generation,p_event_id,
    p_denied_at_text::timestamptz,p_reason,v_digest)
  ON CONFLICT(tenant_id) DO UPDATE SET source_tenant_id=EXCLUDED.source_tenant_id,
    source_subscription_id=EXCLUDED.source_subscription_id,
    revocation_generation=EXCLUDED.revocation_generation,event_id=EXCLUDED.event_id,
    denied_at=EXCLUDED.denied_at,reason_code=EXCLUDED.reason_code,event_digest=EXCLUDED.event_digest
  WHERE app.ai_entitlement_emergency_denials.revocation_generation < EXCLUDED.revocation_generation;
  RETURN FOUND;
END $$;

GRANT SELECT ON app.entitlement_tenant_mappings TO aiws_entitlement_owner;

-- Owner role owns the protected data/functions but has NOBYPASSRLS.
ALTER TABLE app.ai_entitlement_event_receipts OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_consumer_state OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_projection OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_quarantine OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_emergency_denials OWNER TO aiws_entitlement_owner;
ALTER TABLE app.entitlement_source_keys OWNER TO aiws_entitlement_owner;
ALTER TABLE app.entitlement_emergency_keys OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_entitlement_quarantine(uuid,uuid,uuid,bigint,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_apply_entitlement_event(uuid,uuid,text,smallint,uuid,bigint,bigint,uuid,text,text,text,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_confirm_entitlement_freshness(uuid,uuid,bigint,uuid,text,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_apply_emergency_deny(uuid,uuid,bigint,uuid,bigint,text,text,text,text) OWNER TO aiws_entitlement_owner;

REVOKE ALL ON ALL TABLES IN SCHEMA app FROM PUBLIC, aiws_entitlement_relay;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA app FROM PUBLIC, aiws_entitlement_relay;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.fn_apply_entitlement_event(uuid,uuid,text,smallint,uuid,bigint,bigint,uuid,text,text,text,text,text) TO aiws_entitlement_relay;
GRANT EXECUTE ON FUNCTION app.fn_confirm_entitlement_freshness(uuid,uuid,bigint,uuid,text,text,text) TO aiws_entitlement_relay;
GRANT EXECUTE ON FUNCTION app.fn_apply_emergency_deny(uuid,uuid,bigint,uuid,bigint,text,text,text,text) TO aiws_entitlement_relay;
),
  approval_evidence_digest text NOT NULL CHECK (approval_evidence_digest ~ '^[0-9a-f]{64}
  source_aggregate_sequence bigint NOT NULL CHECK (source_aggregate_sequence > 0),
  source_event_id uuid NOT NULL,
  source_event_digest text NOT NULL CHECK (source_event_digest ~ '^[0-9a-f]{64}$'),
  source_occurred_at timestamptz NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  freshness_confirmed_at timestamptz,
  freshness_deadline timestamptz,
  revoked_at timestamptz,
  projection_version bigint NOT NULL DEFAULT 1 CHECK (projection_version > 0),
  CHECK ((freshness_confirmed_at IS NULL) = (freshness_deadline IS NULL)),
  CHECK (freshness_deadline IS NULL OR freshness_deadline <= freshness_confirmed_at + interval '60 seconds')
);
CREATE INDEX IF NOT EXISTS ai_entitlement_projection_admission_idx
  ON app.ai_entitlement_projection(subscription_status, freshness_deadline);
CREATE TABLE IF NOT EXISTS app.ai_entitlement_quarantine (
  quarantine_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES app.tenants(id) ON DELETE RESTRICT,
  event_id uuid,
  source_subscription_id uuid,
  aggregate_sequence bigint,
  reason_code text NOT NULL,
  event_digest text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS ai_entitlement_quarantine_tenant_idx
  ON app.ai_entitlement_quarantine(tenant_id, created_at DESC);
CREATE TABLE IF NOT EXISTS app.ai_entitlement_emergency_denials (
  tenant_id uuid PRIMARY KEY REFERENCES app.tenants(id) ON DELETE RESTRICT,
  source_tenant_id uuid NOT NULL,
  source_subscription_id uuid NOT NULL,
  revocation_generation bigint NOT NULL CHECK (revocation_generation > 0),
  event_id uuid NOT NULL UNIQUE,
  denied_at timestamptz NOT NULL,
  reason_code text NOT NULL,
  event_digest text NOT NULL CHECK (event_digest ~ '^[0-9a-f]{64}$')
);

-- All projection-owned rows are FORCE-RLS protected. Only the NOLOGIN function
-- owner receives table DML; the LOGIN relay receives EXECUTE on narrow functions.
DO $rls$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'ai_entitlement_event_receipts','ai_entitlement_consumer_state',
    'ai_entitlement_projection','ai_entitlement_quarantine',
    'ai_entitlement_emergency_denials'
  ] LOOP
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('ALTER TABLE app.%I FORCE ROW LEVEL SECURITY',t);
    EXECUTE format('DROP POLICY IF EXISTS entitlement_owner_scope ON app.%I',t);
    EXECUTE format(
      'CREATE POLICY entitlement_owner_scope ON app.%I TO aiws_entitlement_owner USING (tenant_id::text = current_setting(''app.entitlement_tenant'',true)) WITH CHECK (tenant_id::text = current_setting(''app.entitlement_tenant'',true))',
      t);
  END LOOP;
END
$rls$;
ALTER TABLE app.entitlement_source_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.entitlement_source_keys FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS entitlement_source_keys_owner ON app.entitlement_source_keys;
CREATE POLICY entitlement_source_keys_owner ON app.entitlement_source_keys
  TO aiws_entitlement_owner USING (true) WITH CHECK (true);
ALTER TABLE app.entitlement_emergency_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.entitlement_emergency_keys FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS entitlement_emergency_keys_owner ON app.entitlement_emergency_keys;
CREATE POLICY entitlement_emergency_keys_owner ON app.entitlement_emergency_keys
  TO aiws_entitlement_owner USING (true) WITH CHECK (true);

CREATE OR REPLACE FUNCTION app.fn_entitlement_quarantine(
  p_tenant uuid,p_event uuid,p_subscription uuid,p_seq bigint,p_reason text,p_digest text
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
BEGIN
  PERFORM set_config('app.entitlement_tenant',p_tenant::text,true);
  INSERT INTO app.ai_entitlement_quarantine(tenant_id,event_id,source_subscription_id,
    aggregate_sequence,reason_code,event_digest)
  VALUES(p_tenant,p_event,p_subscription,p_seq,p_reason,p_digest);
END $$;

CREATE OR REPLACE FUNCTION app.fn_apply_entitlement_event(
  p_source_tenant uuid,
  p_event_id uuid,
  p_event_type text,
  p_schema_version smallint,
  p_subscription uuid,
  p_sequence bigint,
  p_generation bigint,
  p_source_tx uuid,
  p_occurred_at_text text,
  p_payload_text text,
  p_payload_sha256 text,
  p_key_id text,
  p_signature_hex text
) RETURNS TABLE(result_status text, receipt_id uuid)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE
  v_tc_tenant uuid; v_secret bytea; v_expected bytea; v_material text;
  v_payload jsonb; v_digest text; v_existing app.ai_entitlement_event_receipts%ROWTYPE;
  v_last bigint; v_last_event uuid; v_last_digest text;
  v_receipt uuid := gen_random_uuid(); v_occurred timestamptz;
  v_status text;
BEGIN
  IF p_schema_version <> 1 OR p_sequence <= 0 OR p_generation <= 0 OR
     p_event_type NOT IN ('commercial.subscription.activated.v1',
       'commercial.subscription.cancelled.v1','commercial.subscription.revoked.v1') THEN
    RAISE EXCEPTION 'unsupported entitlement envelope' USING ERRCODE='22023';
  END IF;
  v_payload := p_payload_text::jsonb;
  IF jsonb_typeof(v_payload) <> 'object' THEN RAISE EXCEPTION 'payload must be object'; END IF;
  v_digest := encode(digest(convert_to(p_payload_text,'UTF8'),'sha256'),'hex');
  IF v_digest <> p_payload_sha256 THEN RAISE EXCEPTION 'payload digest mismatch' USING ERRCODE='28000'; END IF;
  SELECT secret INTO STRICT v_secret FROM app.entitlement_source_keys
   WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|',p_event_id::text,p_event_type,p_schema_version::text,
    p_source_tenant::text,'tenant_subscription',p_subscription::text,
    p_sequence::text,p_generation::text,p_source_tx::text,p_occurred_at_text,
    p_payload_sha256,p_payload_text);
  v_expected := hmac(convert_to(v_material,'UTF8'),v_secret,'sha256');
  IF encode(v_expected,'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid commercial event signature' USING ERRCODE='28000';
  END IF;
  SELECT tc_tenant_id INTO STRICT v_tc_tenant FROM app.entitlement_tenant_mappings
   WHERE source_tenant_id=p_source_tenant AND status='active';
  PERFORM set_config('app.entitlement_tenant',v_tc_tenant::text,true);
  v_occurred := p_occurred_at_text::timestamptz;

  SELECT * INTO v_existing FROM app.ai_entitlement_event_receipts WHERE event_id=p_event_id;
  IF FOUND THEN
    IF v_existing.tenant_id=v_tc_tenant AND v_existing.event_digest=v_digest AND
       v_existing.source_subscription_id=p_subscription AND
       v_existing.aggregate_sequence=p_sequence THEN
      RETURN QUERY SELECT 'replay'::text,v_existing.receipt_id; RETURN;
    END IF;
    PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'event_id_digest_conflict',v_digest);
    RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
  END IF;

  SELECT last_sequence,last_event_id,last_event_digest INTO v_last,v_last_event,v_last_digest
    FROM app.ai_entitlement_consumer_state WHERE source_subscription_id=p_subscription FOR UPDATE;
  IF FOUND THEN
    IF p_sequence <= v_last THEN
      PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,
        CASE WHEN p_sequence=v_last THEN 'sequence_conflict' ELSE 'stale_sequence' END,v_digest);
      RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
    ELSIF p_sequence <> v_last+1 THEN
      PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'sequence_gap',v_digest);
      RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
    END IF;
  ELSIF p_sequence <> 1 THEN
    PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'initial_sequence_gap',v_digest);
    RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM app.ai_entitlement_projection
      WHERE tenant_id=v_tc_tenant AND active_generation > p_generation) THEN
    PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'stale_subscription_generation',v_digest);
    RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
  END IF;
  IF p_event_type='commercial.subscription.activated.v1' THEN
    v_status := 'active';
  ELSIF p_event_type='commercial.subscription.cancelled.v1' THEN
    v_status := 'cancelled';
  ELSE
    v_status := 'revoked';
  END IF;
  IF coalesce(v_payload->>'planVersionId','') !~* '^[0-9a-f-]{36}$' OR
     coalesce(v_payload->>'planVersionNumber','') !~ '^[1-9][0-9]*$' OR
     coalesce(v_payload->>'periodStart','') = '' OR coalesce(v_payload->>'periodEnd','') = '' OR
     jsonb_typeof(v_payload->'operationAllowlist') <> 'array' OR
     jsonb_typeof(v_payload->'modelAllowlist') <> 'array' OR
     jsonb_typeof(v_payload->'limits') <> 'object' OR
     coalesce(v_payload->>'planSnapshotDigest','') !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'invalid projection payload' USING ERRCODE='22023';
  END IF;

  INSERT INTO app.ai_entitlement_event_receipts(event_id,tenant_id,source_tenant_id,
    source_subscription_id,aggregate_sequence,event_type,event_digest,receipt_id)
  VALUES(p_event_id,v_tc_tenant,p_source_tenant,p_subscription,p_sequence,p_event_type,v_digest,v_receipt);
  INSERT INTO app.ai_entitlement_consumer_state(source_subscription_id,tenant_id,source_tenant_id,
    last_sequence,last_event_id,last_event_digest)
  VALUES(p_subscription,v_tc_tenant,p_source_tenant,p_sequence,p_event_id,v_digest)
  ON CONFLICT(source_subscription_id) DO UPDATE SET last_sequence=EXCLUDED.last_sequence,
    last_event_id=EXCLUDED.last_event_id,last_event_digest=EXCLUDED.last_event_digest,
    updated_at=clock_timestamp();
  INSERT INTO app.ai_entitlement_projection(tenant_id,source_tenant_id,source_subscription_id,
    active_generation,plan_version_id,plan_version_number,subscription_status,period_start,period_end,
    operation_allowlist,model_allowlist,limits,plan_snapshot_digest,source_aggregate_sequence,
    source_event_id,source_event_digest,source_occurred_at,revoked_at,projection_version)
  VALUES(v_tc_tenant,p_source_tenant,p_subscription,p_generation,
    (v_payload->>'planVersionId')::uuid,(v_payload->>'planVersionNumber')::integer,v_status,
    (v_payload->>'periodStart')::timestamptz,(v_payload->>'periodEnd')::timestamptz,
    v_payload->'operationAllowlist',v_payload->'modelAllowlist',v_payload->'limits',
    v_payload->>'planSnapshotDigest',p_sequence,p_event_id,v_digest,v_occurred,
    CASE WHEN v_status='revoked' THEN clock_timestamp() ELSE NULL END,1)
  ON CONFLICT(tenant_id) DO UPDATE SET source_tenant_id=EXCLUDED.source_tenant_id,
    source_subscription_id=EXCLUDED.source_subscription_id,active_generation=EXCLUDED.active_generation,
    plan_version_id=EXCLUDED.plan_version_id,plan_version_number=EXCLUDED.plan_version_number,
    subscription_status=EXCLUDED.subscription_status,period_start=EXCLUDED.period_start,
    period_end=EXCLUDED.period_end,operation_allowlist=EXCLUDED.operation_allowlist,
    model_allowlist=EXCLUDED.model_allowlist,limits=EXCLUDED.limits,
    plan_snapshot_digest=EXCLUDED.plan_snapshot_digest,
    source_aggregate_sequence=EXCLUDED.source_aggregate_sequence,source_event_id=EXCLUDED.source_event_id,
    source_event_digest=EXCLUDED.source_event_digest,source_occurred_at=EXCLUDED.source_occurred_at,
    revoked_at=EXCLUDED.revoked_at,freshness_confirmed_at=NULL,freshness_deadline=NULL,
    projection_version=app.ai_entitlement_projection.projection_version+1,applied_at=clock_timestamp();
  RETURN QUERY SELECT 'applied'::text,v_receipt;
END $$;

CREATE OR REPLACE FUNCTION app.fn_confirm_entitlement_freshness(
  p_source_tenant uuid,p_subscription uuid,p_sequence bigint,p_confirmation_id uuid,
  p_confirmed_at_text text,p_key_id text,p_signature_hex text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE v_tenant uuid; v_secret bytea; v_material text; v_confirmed timestamptz;
BEGIN
  SELECT tc_tenant_id INTO STRICT v_tenant FROM app.entitlement_tenant_mappings
    WHERE source_tenant_id=p_source_tenant AND status='active';
  SELECT secret INTO STRICT v_secret FROM app.entitlement_source_keys WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|','freshness',p_source_tenant::text,p_subscription::text,
    p_sequence::text,p_confirmation_id::text,p_confirmed_at_text);
  IF encode(hmac(convert_to(v_material,'UTF8'),v_secret,'sha256'),'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid freshness signature' USING ERRCODE='28000';
  END IF;
  v_confirmed := p_confirmed_at_text::timestamptz;
  IF v_confirmed > clock_timestamp()+interval '5 seconds' OR
     v_confirmed < clock_timestamp()-interval '60 seconds' THEN
    RETURN false;
  END IF;
  PERFORM set_config('app.entitlement_tenant',v_tenant::text,true);
  UPDATE app.ai_entitlement_projection p SET freshness_confirmed_at=v_confirmed,
    freshness_deadline=LEAST(v_confirmed+interval '60 seconds',clock_timestamp()+interval '60 seconds')
   WHERE p.tenant_id=v_tenant AND p.source_tenant_id=p_source_tenant
     AND p.source_subscription_id=p_subscription AND p.source_aggregate_sequence=p_sequence
     AND p.subscription_status='active' AND p.revoked_at IS NULL;
  RETURN FOUND;
END $$;

CREATE OR REPLACE FUNCTION app.fn_apply_emergency_deny(
  p_source_tenant uuid,p_subscription uuid,p_generation bigint,p_event_id uuid,
  p_revocation_generation bigint,p_denied_at_text text,p_reason text,
  p_key_id text,p_signature_hex text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE v_tenant uuid; v_secret bytea; v_material text; v_digest text;
BEGIN
  IF p_revocation_generation <= 0 OR length(p_reason) NOT BETWEEN 1 AND 64 THEN
    RAISE EXCEPTION 'invalid emergency denial envelope' USING ERRCODE='22023';
  END IF;
  SELECT tc_tenant_id INTO STRICT v_tenant FROM app.entitlement_tenant_mappings
    WHERE source_tenant_id=p_source_tenant AND status='active';
  SELECT secret INTO STRICT v_secret FROM app.entitlement_emergency_keys
    WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|','emergency-deny',p_source_tenant::text,p_subscription::text,
    p_generation::text,p_event_id::text,p_revocation_generation::text,p_denied_at_text,p_reason);
  v_digest := encode(digest(convert_to(v_material,'UTF8'),'sha256'),'hex');
  IF encode(hmac(convert_to(v_material,'UTF8'),v_secret,'sha256'),'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid emergency deny signature' USING ERRCODE='28000';
  END IF;
  PERFORM set_config('app.entitlement_tenant',v_tenant::text,true);
  INSERT INTO app.ai_entitlement_emergency_denials(tenant_id,source_tenant_id,source_subscription_id,
    revocation_generation,event_id,denied_at,reason_code,event_digest)
  VALUES(v_tenant,p_source_tenant,p_subscription,p_revocation_generation,p_event_id,
    p_denied_at_text::timestamptz,p_reason,v_digest)
  ON CONFLICT(tenant_id) DO UPDATE SET source_tenant_id=EXCLUDED.source_tenant_id,
    source_subscription_id=EXCLUDED.source_subscription_id,
    revocation_generation=EXCLUDED.revocation_generation,event_id=EXCLUDED.event_id,
    denied_at=EXCLUDED.denied_at,reason_code=EXCLUDED.reason_code,event_digest=EXCLUDED.event_digest
  WHERE app.ai_entitlement_emergency_denials.revocation_generation < EXCLUDED.revocation_generation;
  RETURN FOUND;
END $$;

GRANT SELECT ON app.entitlement_tenant_mappings TO aiws_entitlement_owner;

-- Owner role owns the protected data/functions but has NOBYPASSRLS.
ALTER TABLE app.ai_entitlement_event_receipts OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_consumer_state OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_projection OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_quarantine OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_emergency_denials OWNER TO aiws_entitlement_owner;
ALTER TABLE app.entitlement_source_keys OWNER TO aiws_entitlement_owner;
ALTER TABLE app.entitlement_emergency_keys OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_entitlement_quarantine(uuid,uuid,uuid,bigint,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_apply_entitlement_event(uuid,uuid,text,smallint,uuid,bigint,bigint,uuid,text,text,text,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_confirm_entitlement_freshness(uuid,uuid,bigint,uuid,text,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_apply_emergency_deny(uuid,uuid,bigint,uuid,bigint,text,text,text,text) OWNER TO aiws_entitlement_owner;

REVOKE ALL ON ALL TABLES IN SCHEMA app FROM PUBLIC, aiws_entitlement_relay;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA app FROM PUBLIC, aiws_entitlement_relay;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.fn_apply_entitlement_event(uuid,uuid,text,smallint,uuid,bigint,bigint,uuid,text,text,text,text,text) TO aiws_entitlement_relay;
GRANT EXECUTE ON FUNCTION app.fn_confirm_entitlement_freshness(uuid,uuid,bigint,uuid,text,text,text) TO aiws_entitlement_relay;
GRANT EXECUTE ON FUNCTION app.fn_apply_emergency_deny(uuid,uuid,bigint,uuid,bigint,text,text,text,text) TO aiws_entitlement_relay;
),
  source_aggregate_sequence bigint NOT NULL CHECK (source_aggregate_sequence > 0),
  source_event_id uuid NOT NULL,
  source_event_digest text NOT NULL CHECK (source_event_digest ~ '^[0-9a-f]{64}$'),
  source_occurred_at timestamptz NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  freshness_confirmed_at timestamptz,
  freshness_deadline timestamptz,
  revoked_at timestamptz,
  projection_version bigint NOT NULL DEFAULT 1 CHECK (projection_version > 0),
  CHECK ((freshness_confirmed_at IS NULL) = (freshness_deadline IS NULL)),
  CHECK (freshness_deadline IS NULL OR freshness_deadline <= freshness_confirmed_at + interval '60 seconds')
);
CREATE INDEX IF NOT EXISTS ai_entitlement_projection_admission_idx
  ON app.ai_entitlement_projection(subscription_status, freshness_deadline);
CREATE TABLE IF NOT EXISTS app.ai_entitlement_quarantine (
  quarantine_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES app.tenants(id) ON DELETE RESTRICT,
  event_id uuid,
  source_subscription_id uuid,
  aggregate_sequence bigint,
  reason_code text NOT NULL,
  event_digest text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS ai_entitlement_quarantine_tenant_idx
  ON app.ai_entitlement_quarantine(tenant_id, created_at DESC);
CREATE TABLE IF NOT EXISTS app.ai_entitlement_emergency_denials (
  tenant_id uuid PRIMARY KEY REFERENCES app.tenants(id) ON DELETE RESTRICT,
  source_tenant_id uuid NOT NULL,
  source_subscription_id uuid NOT NULL,
  revocation_generation bigint NOT NULL CHECK (revocation_generation > 0),
  event_id uuid NOT NULL UNIQUE,
  denied_at timestamptz NOT NULL,
  reason_code text NOT NULL,
  event_digest text NOT NULL CHECK (event_digest ~ '^[0-9a-f]{64}$')
);

-- All projection-owned rows are FORCE-RLS protected. Only the NOLOGIN function
-- owner receives table DML; the LOGIN relay receives EXECUTE on narrow functions.
DO $rls$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'ai_entitlement_event_receipts','ai_entitlement_consumer_state',
    'ai_entitlement_projection','ai_entitlement_quarantine',
    'ai_entitlement_emergency_denials'
  ] LOOP
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('ALTER TABLE app.%I FORCE ROW LEVEL SECURITY',t);
    EXECUTE format('DROP POLICY IF EXISTS entitlement_owner_scope ON app.%I',t);
    EXECUTE format(
      'CREATE POLICY entitlement_owner_scope ON app.%I TO aiws_entitlement_owner USING (tenant_id::text = current_setting(''app.entitlement_tenant'',true)) WITH CHECK (tenant_id::text = current_setting(''app.entitlement_tenant'',true))',
      t);
  END LOOP;
END
$rls$;
ALTER TABLE app.entitlement_source_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.entitlement_source_keys FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS entitlement_source_keys_owner ON app.entitlement_source_keys;
CREATE POLICY entitlement_source_keys_owner ON app.entitlement_source_keys
  TO aiws_entitlement_owner USING (true) WITH CHECK (true);
ALTER TABLE app.entitlement_emergency_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.entitlement_emergency_keys FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS entitlement_emergency_keys_owner ON app.entitlement_emergency_keys;
CREATE POLICY entitlement_emergency_keys_owner ON app.entitlement_emergency_keys
  TO aiws_entitlement_owner USING (true) WITH CHECK (true);

CREATE OR REPLACE FUNCTION app.fn_entitlement_quarantine(
  p_tenant uuid,p_event uuid,p_subscription uuid,p_seq bigint,p_reason text,p_digest text
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
BEGIN
  PERFORM set_config('app.entitlement_tenant',p_tenant::text,true);
  INSERT INTO app.ai_entitlement_quarantine(tenant_id,event_id,source_subscription_id,
    aggregate_sequence,reason_code,event_digest)
  VALUES(p_tenant,p_event,p_subscription,p_seq,p_reason,p_digest);
END $$;

CREATE OR REPLACE FUNCTION app.fn_apply_entitlement_event(
  p_source_tenant uuid,
  p_event_id uuid,
  p_event_type text,
  p_schema_version smallint,
  p_subscription uuid,
  p_sequence bigint,
  p_generation bigint,
  p_source_tx uuid,
  p_occurred_at_text text,
  p_payload_text text,
  p_payload_sha256 text,
  p_key_id text,
  p_signature_hex text
) RETURNS TABLE(result_status text, receipt_id uuid)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE
  v_tc_tenant uuid; v_secret bytea; v_expected bytea; v_material text;
  v_payload jsonb; v_digest text; v_existing app.ai_entitlement_event_receipts%ROWTYPE;
  v_last bigint; v_last_event uuid; v_last_digest text;
  v_receipt uuid := gen_random_uuid(); v_occurred timestamptz;
  v_status text;
BEGIN
  IF p_schema_version <> 1 OR p_sequence <= 0 OR p_generation <= 0 OR
     p_event_type NOT IN ('commercial.subscription.activated.v1',
       'commercial.subscription.cancelled.v1','commercial.subscription.revoked.v1') THEN
    RAISE EXCEPTION 'unsupported entitlement envelope' USING ERRCODE='22023';
  END IF;
  v_payload := p_payload_text::jsonb;
  IF jsonb_typeof(v_payload) <> 'object' THEN RAISE EXCEPTION 'payload must be object'; END IF;
  v_digest := encode(digest(convert_to(p_payload_text,'UTF8'),'sha256'),'hex');
  IF v_digest <> p_payload_sha256 THEN RAISE EXCEPTION 'payload digest mismatch' USING ERRCODE='28000'; END IF;
  SELECT secret INTO STRICT v_secret FROM app.entitlement_source_keys
   WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|',p_event_id::text,p_event_type,p_schema_version::text,
    p_source_tenant::text,'tenant_subscription',p_subscription::text,
    p_sequence::text,p_generation::text,p_source_tx::text,p_occurred_at_text,
    p_payload_sha256,p_payload_text);
  v_expected := hmac(convert_to(v_material,'UTF8'),v_secret,'sha256');
  IF encode(v_expected,'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid commercial event signature' USING ERRCODE='28000';
  END IF;
  SELECT tc_tenant_id INTO STRICT v_tc_tenant FROM app.entitlement_tenant_mappings
   WHERE source_tenant_id=p_source_tenant AND status='active';
  PERFORM set_config('app.entitlement_tenant',v_tc_tenant::text,true);
  v_occurred := p_occurred_at_text::timestamptz;

  SELECT * INTO v_existing FROM app.ai_entitlement_event_receipts WHERE event_id=p_event_id;
  IF FOUND THEN
    IF v_existing.tenant_id=v_tc_tenant AND v_existing.event_digest=v_digest AND
       v_existing.source_subscription_id=p_subscription AND
       v_existing.aggregate_sequence=p_sequence THEN
      RETURN QUERY SELECT 'replay'::text,v_existing.receipt_id; RETURN;
    END IF;
    PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'event_id_digest_conflict',v_digest);
    RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
  END IF;

  SELECT last_sequence,last_event_id,last_event_digest INTO v_last,v_last_event,v_last_digest
    FROM app.ai_entitlement_consumer_state WHERE source_subscription_id=p_subscription FOR UPDATE;
  IF FOUND THEN
    IF p_sequence <= v_last THEN
      PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,
        CASE WHEN p_sequence=v_last THEN 'sequence_conflict' ELSE 'stale_sequence' END,v_digest);
      RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
    ELSIF p_sequence <> v_last+1 THEN
      PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'sequence_gap',v_digest);
      RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
    END IF;
  ELSIF p_sequence <> 1 THEN
    PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'initial_sequence_gap',v_digest);
    RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM app.ai_entitlement_projection
      WHERE tenant_id=v_tc_tenant AND active_generation > p_generation) THEN
    PERFORM app.fn_entitlement_quarantine(v_tc_tenant,p_event_id,p_subscription,p_sequence,'stale_subscription_generation',v_digest);
    RETURN QUERY SELECT 'quarantined'::text,NULL::uuid; RETURN;
  END IF;
  IF p_event_type='commercial.subscription.activated.v1' THEN
    v_status := 'active';
  ELSIF p_event_type='commercial.subscription.cancelled.v1' THEN
    v_status := 'cancelled';
  ELSE
    v_status := 'revoked';
  END IF;
  IF coalesce(v_payload->>'planVersionId','') !~* '^[0-9a-f-]{36}$' OR
     coalesce(v_payload->>'planVersionNumber','') !~ '^[1-9][0-9]*$' OR
     coalesce(v_payload->>'periodStart','') = '' OR coalesce(v_payload->>'periodEnd','') = '' OR
     jsonb_typeof(v_payload->'operationAllowlist') <> 'array' OR
     jsonb_typeof(v_payload->'modelAllowlist') <> 'array' OR
     jsonb_typeof(v_payload->'limits') <> 'object' OR
     coalesce(v_payload->>'planSnapshotDigest','') !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'invalid projection payload' USING ERRCODE='22023';
  END IF;

  INSERT INTO app.ai_entitlement_event_receipts(event_id,tenant_id,source_tenant_id,
    source_subscription_id,aggregate_sequence,event_type,event_digest,receipt_id)
  VALUES(p_event_id,v_tc_tenant,p_source_tenant,p_subscription,p_sequence,p_event_type,v_digest,v_receipt);
  INSERT INTO app.ai_entitlement_consumer_state(source_subscription_id,tenant_id,source_tenant_id,
    last_sequence,last_event_id,last_event_digest)
  VALUES(p_subscription,v_tc_tenant,p_source_tenant,p_sequence,p_event_id,v_digest)
  ON CONFLICT(source_subscription_id) DO UPDATE SET last_sequence=EXCLUDED.last_sequence,
    last_event_id=EXCLUDED.last_event_id,last_event_digest=EXCLUDED.last_event_digest,
    updated_at=clock_timestamp();
  INSERT INTO app.ai_entitlement_projection(tenant_id,source_tenant_id,source_subscription_id,
    active_generation,plan_version_id,plan_version_number,subscription_status,period_start,period_end,
    operation_allowlist,model_allowlist,limits,plan_snapshot_digest,source_aggregate_sequence,
    source_event_id,source_event_digest,source_occurred_at,revoked_at,projection_version)
  VALUES(v_tc_tenant,p_source_tenant,p_subscription,p_generation,
    (v_payload->>'planVersionId')::uuid,(v_payload->>'planVersionNumber')::integer,v_status,
    (v_payload->>'periodStart')::timestamptz,(v_payload->>'periodEnd')::timestamptz,
    v_payload->'operationAllowlist',v_payload->'modelAllowlist',v_payload->'limits',
    v_payload->>'planSnapshotDigest',p_sequence,p_event_id,v_digest,v_occurred,
    CASE WHEN v_status='revoked' THEN clock_timestamp() ELSE NULL END,1)
  ON CONFLICT(tenant_id) DO UPDATE SET source_tenant_id=EXCLUDED.source_tenant_id,
    source_subscription_id=EXCLUDED.source_subscription_id,active_generation=EXCLUDED.active_generation,
    plan_version_id=EXCLUDED.plan_version_id,plan_version_number=EXCLUDED.plan_version_number,
    subscription_status=EXCLUDED.subscription_status,period_start=EXCLUDED.period_start,
    period_end=EXCLUDED.period_end,operation_allowlist=EXCLUDED.operation_allowlist,
    model_allowlist=EXCLUDED.model_allowlist,limits=EXCLUDED.limits,
    plan_snapshot_digest=EXCLUDED.plan_snapshot_digest,
    source_aggregate_sequence=EXCLUDED.source_aggregate_sequence,source_event_id=EXCLUDED.source_event_id,
    source_event_digest=EXCLUDED.source_event_digest,source_occurred_at=EXCLUDED.source_occurred_at,
    revoked_at=EXCLUDED.revoked_at,freshness_confirmed_at=NULL,freshness_deadline=NULL,
    projection_version=app.ai_entitlement_projection.projection_version+1,applied_at=clock_timestamp();
  RETURN QUERY SELECT 'applied'::text,v_receipt;
END $$;

CREATE OR REPLACE FUNCTION app.fn_confirm_entitlement_freshness(
  p_source_tenant uuid,p_subscription uuid,p_sequence bigint,p_confirmation_id uuid,
  p_confirmed_at_text text,p_key_id text,p_signature_hex text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE v_tenant uuid; v_secret bytea; v_material text; v_confirmed timestamptz;
BEGIN
  SELECT tc_tenant_id INTO STRICT v_tenant FROM app.entitlement_tenant_mappings
    WHERE source_tenant_id=p_source_tenant AND status='active';
  SELECT secret INTO STRICT v_secret FROM app.entitlement_source_keys WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|','freshness',p_source_tenant::text,p_subscription::text,
    p_sequence::text,p_confirmation_id::text,p_confirmed_at_text);
  IF encode(hmac(convert_to(v_material,'UTF8'),v_secret,'sha256'),'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid freshness signature' USING ERRCODE='28000';
  END IF;
  v_confirmed := p_confirmed_at_text::timestamptz;
  IF v_confirmed > clock_timestamp()+interval '5 seconds' OR
     v_confirmed < clock_timestamp()-interval '60 seconds' THEN
    RETURN false;
  END IF;
  PERFORM set_config('app.entitlement_tenant',v_tenant::text,true);
  UPDATE app.ai_entitlement_projection p SET freshness_confirmed_at=v_confirmed,
    freshness_deadline=LEAST(v_confirmed+interval '60 seconds',clock_timestamp()+interval '60 seconds')
   WHERE p.tenant_id=v_tenant AND p.source_tenant_id=p_source_tenant
     AND p.source_subscription_id=p_subscription AND p.source_aggregate_sequence=p_sequence
     AND p.subscription_status='active' AND p.revoked_at IS NULL;
  RETURN FOUND;
END $$;

CREATE OR REPLACE FUNCTION app.fn_apply_emergency_deny(
  p_source_tenant uuid,p_subscription uuid,p_generation bigint,p_event_id uuid,
  p_revocation_generation bigint,p_denied_at_text text,p_reason text,
  p_key_id text,p_signature_hex text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,app,public AS $$
DECLARE v_tenant uuid; v_secret bytea; v_material text; v_digest text;
BEGIN
  IF p_revocation_generation <= 0 OR length(p_reason) NOT BETWEEN 1 AND 64 THEN
    RAISE EXCEPTION 'invalid emergency denial envelope' USING ERRCODE='22023';
  END IF;
  SELECT tc_tenant_id INTO STRICT v_tenant FROM app.entitlement_tenant_mappings
    WHERE source_tenant_id=p_source_tenant AND status='active';
  SELECT secret INTO STRICT v_secret FROM app.entitlement_emergency_keys
    WHERE key_id=p_key_id AND active;
  v_material := concat_ws('|','emergency-deny',p_source_tenant::text,p_subscription::text,
    p_generation::text,p_event_id::text,p_revocation_generation::text,p_denied_at_text,p_reason);
  v_digest := encode(digest(convert_to(v_material,'UTF8'),'sha256'),'hex');
  IF encode(hmac(convert_to(v_material,'UTF8'),v_secret,'sha256'),'hex') <> lower(p_signature_hex) THEN
    RAISE EXCEPTION 'invalid emergency deny signature' USING ERRCODE='28000';
  END IF;
  PERFORM set_config('app.entitlement_tenant',v_tenant::text,true);
  INSERT INTO app.ai_entitlement_emergency_denials(tenant_id,source_tenant_id,source_subscription_id,
    revocation_generation,event_id,denied_at,reason_code,event_digest)
  VALUES(v_tenant,p_source_tenant,p_subscription,p_revocation_generation,p_event_id,
    p_denied_at_text::timestamptz,p_reason,v_digest)
  ON CONFLICT(tenant_id) DO UPDATE SET source_tenant_id=EXCLUDED.source_tenant_id,
    source_subscription_id=EXCLUDED.source_subscription_id,
    revocation_generation=EXCLUDED.revocation_generation,event_id=EXCLUDED.event_id,
    denied_at=EXCLUDED.denied_at,reason_code=EXCLUDED.reason_code,event_digest=EXCLUDED.event_digest
  WHERE app.ai_entitlement_emergency_denials.revocation_generation < EXCLUDED.revocation_generation;
  RETURN FOUND;
END $$;

GRANT SELECT ON app.entitlement_tenant_mappings TO aiws_entitlement_owner;

-- Owner role owns the protected data/functions but has NOBYPASSRLS.
ALTER TABLE app.ai_entitlement_event_receipts OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_consumer_state OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_projection OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_quarantine OWNER TO aiws_entitlement_owner;
ALTER TABLE app.ai_entitlement_emergency_denials OWNER TO aiws_entitlement_owner;
ALTER TABLE app.entitlement_source_keys OWNER TO aiws_entitlement_owner;
ALTER TABLE app.entitlement_emergency_keys OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_entitlement_quarantine(uuid,uuid,uuid,bigint,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_apply_entitlement_event(uuid,uuid,text,smallint,uuid,bigint,bigint,uuid,text,text,text,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_confirm_entitlement_freshness(uuid,uuid,bigint,uuid,text,text,text) OWNER TO aiws_entitlement_owner;
ALTER FUNCTION app.fn_apply_emergency_deny(uuid,uuid,bigint,uuid,bigint,text,text,text,text) OWNER TO aiws_entitlement_owner;

REVOKE ALL ON ALL TABLES IN SCHEMA app FROM PUBLIC, aiws_entitlement_relay;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA app FROM PUBLIC, aiws_entitlement_relay;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.fn_apply_entitlement_event(uuid,uuid,text,smallint,uuid,bigint,bigint,uuid,text,text,text,text,text) TO aiws_entitlement_relay;
GRANT EXECUTE ON FUNCTION app.fn_confirm_entitlement_freshness(uuid,uuid,bigint,uuid,text,text,text) TO aiws_entitlement_relay;
GRANT EXECUTE ON FUNCTION app.fn_apply_emergency_deny(uuid,uuid,bigint,uuid,bigint,text,text,text,text) TO aiws_entitlement_relay;
