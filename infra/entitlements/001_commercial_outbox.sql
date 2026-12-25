-- W-4 disposable commercial source outbox. Never apply outside PG16/PG17 acceptance DBs.
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE SCHEMA commercial;

DO $$
BEGIN
  CREATE ROLE saas_commercial_owner NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$
BEGIN
  CREATE ROLE saas_commercial_runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$
BEGIN
  CREATE ROLE saas_outbox_relay LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

REVOKE ALL ON SCHEMA commercial FROM PUBLIC;
GRANT USAGE,CREATE ON SCHEMA commercial TO saas_commercial_owner;
GRANT USAGE ON SCHEMA commercial TO saas_commercial_runtime,saas_outbox_relay;

CREATE TABLE commercial.tenants(
  tenant_id uuid PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE commercial.signing_keys(
  key_id text PRIMARY KEY,
  secret bytea NOT NULL CHECK(octet_length(secret)>=32),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE commercial.subscriptions(
  subscription_id uuid PRIMARY KEY,
  source_tenant_id uuid NOT NULL REFERENCES commercial.tenants(tenant_id) ON DELETE RESTRICT,
  plan_version_id uuid NOT NULL,
  plan_version_number integer NOT NULL CHECK(plan_version_number>0),
  period_start timestamptz NOT NULL,
  period_end timestamptz NOT NULL CHECK(period_end>period_start),
  status text NOT NULL CHECK(status IN('pending','active','cancelled','revoked')),
  aggregate_sequence bigint NOT NULL DEFAULT 0 CHECK(aggregate_sequence>=0),
  approval_evidence_digest text NOT NULL CHECK(approval_evidence_digest ~ '^[0-9a-f]{64}$'),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX subscriptions_tenant_idx ON commercial.subscriptions(source_tenant_id,subscription_id);
CREATE TABLE commercial.subscription_heads(
  source_tenant_id uuid PRIMARY KEY REFERENCES commercial.tenants(tenant_id) ON DELETE RESTRICT,
  active_subscription_id uuid,
  active_generation bigint NOT NULL DEFAULT 0 CHECK(active_generation>=0),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE commercial.audit_events(
  audit_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_tenant_id uuid NOT NULL REFERENCES commercial.tenants(tenant_id) ON DELETE RESTRICT,
  subscription_id uuid NOT NULL,
  event_type text NOT NULL,
  aggregate_sequence bigint NOT NULL,
  active_generation bigint NOT NULL,
  source_transaction_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE commercial.freshness_watermarks(
  source_tenant_id uuid PRIMARY KEY REFERENCES commercial.tenants(tenant_id) ON DELETE RESTRICT,
  watermark_sequence bigint NOT NULL DEFAULT 0 CHECK(watermark_sequence>=0),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE commercial.outbox_events(
  event_id uuid PRIMARY KEY,
  event_type text NOT NULL CHECK(event_type IN(
    'commercial.subscription.activated.v1',
    'commercial.subscription.cancelled.v1',
    'commercial.subscription.revoked.v1'
  )),
  schema_version smallint NOT NULL CHECK(schema_version=1),
  source_tenant_id uuid NOT NULL REFERENCES commercial.tenants(tenant_id) ON DELETE RESTRICT,
  aggregate_type text NOT NULL CHECK(aggregate_type='tenant_subscription'),
  aggregate_id uuid NOT NULL REFERENCES commercial.subscriptions(subscription_id) ON DELETE RESTRICT,
  aggregate_sequence bigint NOT NULL CHECK(aggregate_sequence>0),
  active_generation bigint NOT NULL CHECK(active_generation>0),
  source_transaction_id uuid NOT NULL,
  occurred_at timestamptz NOT NULL,
  payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
  payload_sha256 text NOT NULL CHECK(payload_sha256 ~ '^[0-9a-f]{64}$'),
  signing_key_id text NOT NULL REFERENCES commercial.signing_keys(key_id) ON DELETE RESTRICT,
  signature bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(aggregate_id,aggregate_sequence),
  UNIQUE(event_id,source_tenant_id)
);
CREATE INDEX outbox_tenant_time_idx ON commercial.outbox_events(source_tenant_id,occurred_at DESC);
CREATE INDEX outbox_aggregate_sequence_idx ON commercial.outbox_events(aggregate_id,aggregate_sequence);
CREATE TABLE commercial.outbox_delivery(
  event_id uuid PRIMARY KEY REFERENCES commercial.outbox_events(event_id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'pending' CHECK(status IN('pending','delivering','delivered','failed','quarantined')),
  attempts integer NOT NULL DEFAULT 0 CHECK(attempts>=0),
  next_attempt_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  locked_by text, claim_token uuid, lease_until timestamptz,
  last_error_code text, tc_receipt_id uuid, delivered_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK((status='delivering')=(locked_by IS NOT NULL AND claim_token IS NOT NULL AND lease_until IS NOT NULL)),
  CHECK((status='delivered')=(tc_receipt_id IS NOT NULL AND delivered_at IS NOT NULL))
);
CREATE INDEX outbox_delivery_claim_idx ON commercial.outbox_delivery(next_attempt_at,event_id)
  WHERE status IN('pending','failed');
CREATE INDEX outbox_delivery_lease_idx ON commercial.outbox_delivery(lease_until,event_id)
  WHERE status='delivering';

CREATE FUNCTION commercial.reject_event_mutation()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN RAISE EXCEPTION 'commercial event journal is append-only' USING ERRCODE='55000'; END $$;
CREATE TRIGGER outbox_event_immutable BEFORE UPDATE OR DELETE ON commercial.outbox_events
FOR EACH ROW EXECUTE FUNCTION commercial.reject_event_mutation();

CREATE FUNCTION commercial.sign_outbox_event()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,commercial,public AS $$
DECLARE v_secret bytea; v_material text;
BEGIN
  NEW.payload_sha256:=encode(digest(convert_to(NEW.payload::text,'UTF8'),'sha256'),'hex');
  SELECT secret INTO STRICT v_secret FROM commercial.signing_keys
   WHERE key_id=NEW.signing_key_id AND active;
  v_material:=concat_ws('|',NEW.event_id::text,NEW.event_type,NEW.schema_version::text,
    NEW.source_tenant_id::text,NEW.aggregate_type,NEW.aggregate_id::text,
    NEW.aggregate_sequence::text,NEW.active_generation::text,NEW.source_transaction_id::text,
    NEW.occurred_at::text,NEW.payload_sha256,NEW.payload::text);
  NEW.signature:=hmac(convert_to(v_material,'UTF8'),v_secret,'sha256');
  RETURN NEW;
END $$;
CREATE TRIGGER outbox_event_sign BEFORE INSERT ON commercial.outbox_events
FOR EACH ROW EXECUTE FUNCTION commercial.sign_outbox_event();

-- Tenant head -> subscription -> append event/delivery. All effects are one transaction.
CREATE FUNCTION commercial.transition_subscription(
  p_subscription uuid,p_event_type text,p_payload jsonb,p_signing_key_id text
) RETURNS TABLE(event_id uuid,aggregate_sequence bigint,active_generation bigint)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,commercial,public AS $$
DECLARE
  v_tenant uuid; v_status text; v_seq bigint; v_generation bigint;
  v_active_subscription uuid; v_plan_id uuid; v_plan_version integer;
  v_period_start timestamptz; v_period_end timestamptz; v_approval text;
  v_event uuid:=gen_random_uuid(); v_tx uuid:=gen_random_uuid();
  v_occurred timestamptz:=clock_timestamp();
BEGIN
  IF p_event_type NOT IN('commercial.subscription.activated.v1',
    'commercial.subscription.cancelled.v1','commercial.subscription.revoked.v1') THEN
    RAISE EXCEPTION 'unsupported entitlement event type' USING ERRCODE='22023';
  END IF;
  SELECT source_tenant_id INTO STRICT v_tenant FROM commercial.subscriptions
    WHERE subscription_id=p_subscription;
  INSERT INTO commercial.subscription_heads(source_tenant_id) VALUES(v_tenant) ON CONFLICT DO NOTHING;
  SELECT active_subscription_id,active_generation INTO v_active_subscription,v_generation
    FROM commercial.subscription_heads WHERE source_tenant_id=v_tenant FOR UPDATE;
  SELECT status,aggregate_sequence,plan_version_id,plan_version_number,period_start,period_end,
    approval_evidence_digest
    INTO STRICT v_status,v_seq,v_plan_id,v_plan_version,v_period_start,v_period_end,v_approval
    FROM commercial.subscriptions WHERE subscription_id=p_subscription FOR UPDATE;

  IF p_payload->>'planVersionId' IS DISTINCT FROM v_plan_id::text OR
     p_payload->>'planVersionNumber' IS DISTINCT FROM v_plan_version::text OR
     (p_payload->>'periodStart')::timestamptz IS DISTINCT FROM v_period_start OR
     (p_payload->>'periodEnd')::timestamptz IS DISTINCT FROM v_period_end OR
     p_payload->>'approvalEvidenceDigest' IS DISTINCT FROM v_approval OR
     coalesce(p_payload->>'planSnapshotDigest','') !~ '^[0-9a-f]{64}

  IF p_event_type='commercial.subscription.activated.v1' THEN
    IF v_status NOT IN('pending','cancelled') OR
       (v_active_subscription IS NOT NULL AND v_active_subscription<>p_subscription) THEN
      RAISE EXCEPTION 'subscription cannot activate while another subscription is active';
    END IF;
    v_generation:=v_generation+1;
    UPDATE commercial.subscription_heads SET active_subscription_id=p_subscription,
      active_generation=v_generation,updated_at=v_occurred WHERE source_tenant_id=v_tenant;
    UPDATE commercial.subscriptions SET status='active',aggregate_sequence=aggregate_sequence+1,
      updated_at=v_occurred WHERE subscription_id=p_subscription RETURNING aggregate_sequence INTO v_seq;
  ELSE
    IF v_status<>'active' OR v_active_subscription IS DISTINCT FROM p_subscription THEN
      RAISE EXCEPTION 'only current active subscription can be cancelled/revoked';
    END IF;
    UPDATE commercial.subscriptions SET status=CASE
      WHEN p_event_type='commercial.subscription.cancelled.v1' THEN 'cancelled' ELSE 'revoked' END,
      aggregate_sequence=aggregate_sequence+1,updated_at=v_occurred
      WHERE subscription_id=p_subscription RETURNING aggregate_sequence INTO v_seq;
    UPDATE commercial.subscription_heads SET active_subscription_id=NULL,updated_at=v_occurred
      WHERE source_tenant_id=v_tenant;
  END IF;

  INSERT INTO commercial.audit_events(source_tenant_id,subscription_id,event_type,
    aggregate_sequence,active_generation,source_transaction_id)
  VALUES(v_tenant,p_subscription,p_event_type,v_seq,v_generation,v_tx);
  INSERT INTO commercial.outbox_events(event_id,event_type,schema_version,source_tenant_id,
    aggregate_type,aggregate_id,aggregate_sequence,active_generation,source_transaction_id,
    occurred_at,payload,payload_sha256,signing_key_id,signature)
  VALUES(v_event,p_event_type,1,v_tenant,'tenant_subscription',p_subscription,v_seq,
    v_generation,v_tx,v_occurred,p_payload,'',p_signing_key_id,'');
  INSERT INTO commercial.outbox_delivery(event_id) VALUES(v_event);
  RETURN QUERY SELECT v_event,v_seq,v_generation;
END $$;

-- Source heartbeat is issued by commercial runtime, never by relay-generated time.
CREATE OR REPLACE FUNCTION commercial.issue_freshness_confirmation(p_source_tenant uuid,p_subscription uuid)
RETURNS TABLE(source_tenant_id uuid,subscription_id uuid,aggregate_sequence bigint,
  watermark_sequence bigint,confirmation_id uuid,confirmed_at_text text,signing_key_id text,signature_hex text)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,commercial,public AS $$
DECLARE v_active uuid; v_seq bigint; v_watermark bigint; v_confirmation uuid;
  v_confirmed timestamptz:=clock_timestamp(); v_key_id text; v_secret bytea; v_material text;
BEGIN
  SELECT active_subscription_id INTO v_active FROM commercial.subscription_heads
    WHERE source_tenant_id=p_source_tenant FOR UPDATE;
  IF v_active IS DISTINCT FROM p_subscription THEN RAISE EXCEPTION 'not current active subscription'; END IF;
  SELECT aggregate_sequence INTO STRICT v_seq FROM commercial.subscriptions
    WHERE subscription_id=p_subscription AND source_tenant_id=p_source_tenant AND status='active' FOR SHARE;
  INSERT INTO commercial.freshness_watermarks(source_tenant_id) VALUES(p_source_tenant) ON CONFLICT DO NOTHING;
  UPDATE commercial.freshness_watermarks SET watermark_sequence=watermark_sequence+1,updated_at=v_confirmed
    WHERE source_tenant_id=p_source_tenant RETURNING watermark_sequence INTO v_watermark;
  v_confirmation:=gen_random_uuid();
  SELECT key_id,secret INTO STRICT v_key_id,v_secret FROM commercial.signing_keys
    WHERE active ORDER BY created_at DESC LIMIT 1;
  v_material:=concat_ws('|','freshness',p_source_tenant::text,p_subscription::text,
    v_seq::text,v_watermark::text,v_confirmation::text,v_confirmed::text);
  RETURN QUERY SELECT p_source_tenant,p_subscription,v_seq,v_watermark,v_confirmation,
    v_confirmed::text,v_key_id,encode(hmac(convert_to(v_material,'UTF8'),v_secret,'sha256'),'hex');
END $$;

CREATE OR REPLACE FUNCTION commercial.claim_entitlement_events(p_worker text,p_limit integer DEFAULT 25,
  p_lease_seconds integer DEFAULT 30)
RETURNS TABLE(event_id uuid,event_type text,schema_version smallint,source_tenant_id uuid,
  aggregate_id uuid,aggregate_sequence bigint,active_generation bigint,source_transaction_id uuid,
  occurred_at_text text,payload_text text,payload_sha256 text,signing_key_id text,
  signature_hex text,claim_token uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,commercial AS $$
BEGIN
  IF p_worker IS NULL OR length(p_worker) NOT BETWEEN 1 AND 100 OR
     p_limit NOT BETWEEN 1 AND 100 OR p_lease_seconds NOT BETWEEN 5 AND 300 THEN
    RAISE EXCEPTION 'invalid claim arguments' USING ERRCODE='22023';
  END IF;
  RETURN QUERY
  WITH candidates AS (
    SELECT d.event_id FROM commercial.outbox_delivery d
    WHERE (d.status IN('pending','failed') AND d.next_attempt_at<=clock_timestamp())
       OR (d.status='delivering' AND d.lease_until<clock_timestamp())
    ORDER BY d.next_attempt_at,d.event_id FOR UPDATE SKIP LOCKED LIMIT p_limit
  ), claimed AS (
    UPDATE commercial.outbox_delivery d SET status='delivering',attempts=d.attempts+1,
      locked_by=p_worker,claim_token=gen_random_uuid(),
      lease_until=clock_timestamp()+make_interval(secs=>p_lease_seconds),
      updated_at=clock_timestamp(),last_error_code=NULL
    FROM candidates c WHERE d.event_id=c.event_id RETURNING d.event_id,d.claim_token
  )
  SELECT e.event_id,e.event_type,e.schema_version,e.source_tenant_id,e.aggregate_id,
    e.aggregate_sequence,e.active_generation,e.source_transaction_id,e.occurred_at::text,
    e.payload::text,e.payload_sha256,e.signing_key_id,encode(e.signature,'hex'),c.claim_token
  FROM claimed c JOIN commercial.outbox_events e ON e.event_id=c.event_id
  ORDER BY e.occurred_at,e.event_id;
END $$;

CREATE OR REPLACE FUNCTION commercial.ack_entitlement_event(p_event_id uuid,p_claim_token uuid,p_receipt uuid)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,commercial AS $$
  UPDATE commercial.outbox_delivery SET status='delivered',tc_receipt_id=p_receipt,
    delivered_at=clock_timestamp(),locked_by=NULL,claim_token=NULL,lease_until=NULL,
    updated_at=clock_timestamp(),last_error_code=NULL
  WHERE event_id=p_event_id AND status='delivering' AND claim_token=p_claim_token RETURNING true
$$;
CREATE OR REPLACE FUNCTION commercial.fail_entitlement_event(p_event_id uuid,p_claim_token uuid,p_code text)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,commercial AS $$
  UPDATE commercial.outbox_delivery SET status='failed',
    next_attempt_at=clock_timestamp()+interval '2 seconds',locked_by=NULL,claim_token=NULL,
    lease_until=NULL,updated_at=clock_timestamp(),last_error_code=left(coalesce(p_code,'relay_error'),64)
  WHERE event_id=p_event_id AND status='delivering' AND claim_token=p_claim_token RETURNING true
$$;
CREATE OR REPLACE FUNCTION commercial.quarantine_entitlement_event(p_event_id uuid,p_claim_token uuid,p_code text)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,commercial AS $$
  UPDATE commercial.outbox_delivery SET status='quarantined',locked_by=NULL,claim_token=NULL,
    lease_until=NULL,updated_at=clock_timestamp(),last_error_code=left(coalesce(p_code,'tc_quarantined'),64)
  WHERE event_id=p_event_id AND status='delivering' AND claim_token=p_claim_token RETURNING true
$$;

ALTER TABLE commercial.tenants OWNER TO saas_commercial_owner;
ALTER TABLE commercial.signing_keys OWNER TO saas_commercial_owner;
ALTER TABLE commercial.subscriptions OWNER TO saas_commercial_owner;
ALTER TABLE commercial.subscription_heads OWNER TO saas_commercial_owner;
ALTER TABLE commercial.audit_events OWNER TO saas_commercial_owner;
ALTER TABLE commercial.freshness_watermarks OWNER TO saas_commercial_owner;
ALTER TABLE commercial.outbox_events OWNER TO saas_commercial_owner;
ALTER TABLE commercial.outbox_delivery OWNER TO saas_commercial_owner;
ALTER FUNCTION commercial.reject_event_mutation() OWNER TO saas_commercial_owner;
ALTER FUNCTION commercial.sign_outbox_event() OWNER TO saas_commercial_owner;
ALTER FUNCTION commercial.transition_subscription(uuid,text,jsonb,text) OWNER TO saas_commercial_owner;
ALTER FUNCTION commercial.issue_freshness_confirmation(uuid,uuid) OWNER TO saas_commercial_owner;
ALTER FUNCTION commercial.claim_entitlement_events(text,integer,integer) OWNER TO saas_commercial_owner;
ALTER FUNCTION commercial.ack_entitlement_event(uuid,uuid,uuid) OWNER TO saas_commercial_owner;
ALTER FUNCTION commercial.fail_entitlement_event(uuid,uuid,text) OWNER TO saas_commercial_owner;
ALTER FUNCTION commercial.quarantine_entitlement_event(uuid,uuid,text) OWNER TO saas_commercial_owner;

REVOKE ALL ON ALL TABLES IN SCHEMA commercial FROM PUBLIC,saas_commercial_runtime,saas_outbox_relay;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA commercial FROM PUBLIC,saas_commercial_runtime,saas_outbox_relay;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA commercial FROM PUBLIC;
GRANT EXECUTE ON FUNCTION commercial.transition_subscription(uuid,text,jsonb,text) TO saas_commercial_runtime;
GRANT EXECUTE ON FUNCTION commercial.issue_freshness_confirmation(uuid,uuid) TO saas_commercial_runtime;
GRANT EXECUTE ON FUNCTION commercial.claim_entitlement_events(text,integer,integer) TO saas_outbox_relay;
GRANT EXECUTE ON FUNCTION commercial.ack_entitlement_event(uuid,uuid,uuid) TO saas_outbox_relay;
GRANT EXECUTE ON FUNCTION commercial.fail_entitlement_event(uuid,uuid,text) TO saas_outbox_relay;
GRANT EXECUTE ON FUNCTION commercial.quarantine_entitlement_event(uuid,uuid,text) TO saas_outbox_relay;
 OR
     jsonb_typeof(p_payload->'operationAllowlist') IS DISTINCT FROM 'array' OR
     coalesce(jsonb_array_length(p_payload->'operationAllowlist'),0)<1 OR
     jsonb_typeof(p_payload->'modelAllowlist') IS DISTINCT FROM 'array' OR
     coalesce(jsonb_array_length(p_payload->'modelAllowlist'),0)<1 OR
     jsonb_typeof(p_payload->'limits') IS DISTINCT FROM 'object' OR
     coalesce((p_payload->'limits'->>'ai.period_tokens')::bigint,0)<=0 THEN
    RAISE EXCEPTION 'payload differs from immutable approved subscription snapshot' USING ERRCODE='23514';
  END IF;

  IF p_event_type='commercial.subscription.activated.v1' THEN
    IF v_status NOT IN('pending','cancelled') OR
       (v_active_subscription IS NOT NULL AND v_active_subscription<>p_subscription) THEN
      RAISE EXCEPTION 'subscription cannot activate while another subscription is active';
    END IF;
    v_generation:=v_generation+1;
    UPDATE commercial.subscription_heads SET active_subscription_id=p_subscription,
      active_generation=v_generation,updated_at=v_occurred WHERE source_tenant_id=v_tenant;
    UPDATE commercial.subscriptions SET status='active',aggregate_sequence=aggregate_sequence+1,
      updated_at=v_occurred WHERE subscription_id=p_subscription RETURNING aggregate_sequence INTO v_seq;
  ELSE
    IF v_status<>'active' OR v_active_subscription IS DISTINCT FROM p_subscription THEN
      RAISE EXCEPTION 'only current active subscription can be cancelled/revoked';
    END IF;
    UPDATE commercial.subscriptions SET status=CASE
      WHEN p_event_type='commercial.subscription.cancelled.v1' THEN 'cancelled' ELSE 'revoked' END,
      aggregate_sequence=aggregate_sequence+1,updated_at=v_occurred
      WHERE subscription_id=p_subscription RETURNING aggregate_sequence INTO v_seq;
    UPDATE commercial.subscription_heads SET active_subscription_id=NULL,updated_at=v_occurred
      WHERE source_tenant_id=v_tenant;
  END IF;

  INSERT INTO commercial.audit_events(source_tenant_id,subscription_id,event_type,
    aggregate_sequence,active_generation,source_transaction_id)
  VALUES(v_tenant,p_subscription,p_event_type,v_seq,v_generation,v_tx);
  INSERT INTO commercial.outbox_events(event_id,event_type,schema_version,source_tenant_id,
    aggregate_type,aggregate_id,aggregate_sequence,active_generation,source_transaction_id,
    occurred_at,payload,payload_sha256,signing_key_id,signature)
  VALUES(v_event,p_event_type,1,v_tenant,'tenant_subscription',p_subscription,v_seq,
    v_generation,v_tx,v_occurred,p_payload,'',p_signing_key_id,'');
  INSERT INTO commercial.outbox_delivery(event_id) VALUES(v_event);
  RETURN QUERY SELECT v_event,v_seq,v_generation;
END $$;

-- Source heartbeat is issued by commercial runtime, never by relay-generated time.
CREATE OR REPLACE FUNCTION commercial.issue_freshness_confirmation(p_source_tenant uuid,p_subscription uuid)
RETURNS TABLE(source_tenant_id uuid,subscription_id uuid,aggregate_sequence bigint,
  watermark_sequence bigint,confirmation_id uuid,confirmed_at_text text,signing_key_id text,signature_hex text)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,commercial,public AS $$
DECLARE v_active uuid; v_seq bigint; v_watermark bigint; v_confirmation uuid;
  v_confirmed timestamptz:=clock_timestamp(); v_key_id text; v_secret bytea; v_material text;
BEGIN
  SELECT active_subscription_id INTO v_active FROM commercial.subscription_heads
    WHERE source_tenant_id=p_source_tenant FOR UPDATE;
  IF v_active IS DISTINCT FROM p_subscription THEN RAISE EXCEPTION 'not current active subscription'; END IF;
  SELECT aggregate_sequence INTO STRICT v_seq FROM commercial.subscriptions
    WHERE subscription_id=p_subscription AND source_tenant_id=p_source_tenant AND status='active' FOR SHARE;
  INSERT INTO commercial.freshness_watermarks(source_tenant_id) VALUES(p_source_tenant) ON CONFLICT DO NOTHING;
  UPDATE commercial.freshness_watermarks SET watermark_sequence=watermark_sequence+1,updated_at=v_confirmed
    WHERE source_tenant_id=p_source_tenant RETURNING watermark_sequence INTO v_watermark;
  v_confirmation:=gen_random_uuid();
  SELECT key_id,secret INTO STRICT v_key_id,v_secret FROM commercial.signing_keys
    WHERE active ORDER BY created_at DESC LIMIT 1;
  v_material:=concat_ws('|','freshness',p_source_tenant::text,p_subscription::text,
    v_seq::text,v_watermark::text,v_confirmation::text,v_confirmed::text);
  RETURN QUERY SELECT p_source_tenant,p_subscription,v_seq,v_watermark,v_confirmation,
    v_confirmed::text,v_key_id,encode(hmac(convert_to(v_material,'UTF8'),v_secret,'sha256'),'hex');
END $$;

CREATE OR REPLACE FUNCTION commercial.claim_entitlement_events(p_worker text,p_limit integer DEFAULT 25,
  p_lease_seconds integer DEFAULT 30)
RETURNS TABLE(event_id uuid,event_type text,schema_version smallint,source_tenant_id uuid,
  aggregate_id uuid,aggregate_sequence bigint,active_generation bigint,source_transaction_id uuid,
  occurred_at_text text,payload_text text,payload_sha256 text,signing_key_id text,
  signature_hex text,claim_token uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,commercial AS $$
BEGIN
  IF p_worker IS NULL OR length(p_worker) NOT BETWEEN 1 AND 100 OR
     p_limit NOT BETWEEN 1 AND 100 OR p_lease_seconds NOT BETWEEN 5 AND 300 THEN
    RAISE EXCEPTION 'invalid claim arguments' USING ERRCODE='22023';
  END IF;
  RETURN QUERY
  WITH candidates AS (
    SELECT d.event_id FROM commercial.outbox_delivery d
    WHERE (d.status IN('pending','failed') AND d.next_attempt_at<=clock_timestamp())
       OR (d.status='delivering' AND d.lease_until<clock_timestamp())
    ORDER BY d.next_attempt_at,d.event_id FOR UPDATE SKIP LOCKED LIMIT p_limit
  ), claimed AS (
    UPDATE commercial.outbox_delivery d SET status='delivering',attempts=d.attempts+1,
      locked_by=p_worker,claim_token=gen_random_uuid(),
      lease_until=clock_timestamp()+make_interval(secs=>p_lease_seconds),
      updated_at=clock_timestamp(),last_error_code=NULL
    FROM candidates c WHERE d.event_id=c.event_id RETURNING d.event_id,d.claim_token
  )
  SELECT e.event_id,e.event_type,e.schema_version,e.source_tenant_id,e.aggregate_id,
    e.aggregate_sequence,e.active_generation,e.source_transaction_id,e.occurred_at::text,
    e.payload::text,e.payload_sha256,e.signing_key_id,encode(e.signature,'hex'),c.claim_token
  FROM claimed c JOIN commercial.outbox_events e ON e.event_id=c.event_id
  ORDER BY e.occurred_at,e.event_id;
END $$;

CREATE OR REPLACE FUNCTION commercial.ack_entitlement_event(p_event_id uuid,p_claim_token uuid,p_receipt uuid)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,commercial AS $$
  UPDATE commercial.outbox_delivery SET status='delivered',tc_receipt_id=p_receipt,
    delivered_at=clock_timestamp(),locked_by=NULL,claim_token=NULL,lease_until=NULL,
    updated_at=clock_timestamp(),last_error_code=NULL
  WHERE event_id=p_event_id AND status='delivering' AND claim_token=p_claim_token RETURNING true
$$;
CREATE OR REPLACE FUNCTION commercial.fail_entitlement_event(p_event_id uuid,p_claim_token uuid,p_code text)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,commercial AS $$
  UPDATE commercial.outbox_delivery SET status='failed',
    next_attempt_at=clock_timestamp()+interval '2 seconds',locked_by=NULL,claim_token=NULL,
    lease_until=NULL,updated_at=clock_timestamp(),last_error_code=left(coalesce(p_code,'relay_error'),64)
  WHERE event_id=p_event_id AND status='delivering' AND claim_token=p_claim_token RETURNING true
$$;
CREATE OR REPLACE FUNCTION commercial.quarantine_entitlement_event(p_event_id uuid,p_claim_token uuid,p_code text)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,commercial AS $$
  UPDATE commercial.outbox_delivery SET status='quarantined',locked_by=NULL,claim_token=NULL,
    lease_until=NULL,updated_at=clock_timestamp(),last_error_code=left(coalesce(p_code,'tc_quarantined'),64)
  WHERE event_id=p_event_id AND status='delivering' AND claim_token=p_claim_token RETURNING true
$$;

ALTER TABLE commercial.tenants OWNER TO saas_commercial_owner;
ALTER TABLE commercial.signing_keys OWNER TO saas_commercial_owner;
ALTER TABLE commercial.subscriptions OWNER TO saas_commercial_owner;
ALTER TABLE commercial.subscription_heads OWNER TO saas_commercial_owner;
ALTER TABLE commercial.audit_events OWNER TO saas_commercial_owner;
ALTER TABLE commercial.freshness_watermarks OWNER TO saas_commercial_owner;
ALTER TABLE commercial.outbox_events OWNER TO saas_commercial_owner;
ALTER TABLE commercial.outbox_delivery OWNER TO saas_commercial_owner;
ALTER FUNCTION commercial.reject_event_mutation() OWNER TO saas_commercial_owner;
ALTER FUNCTION commercial.sign_outbox_event() OWNER TO saas_commercial_owner;
ALTER FUNCTION commercial.transition_subscription(uuid,text,jsonb,text) OWNER TO saas_commercial_owner;
ALTER FUNCTION commercial.issue_freshness_confirmation(uuid,uuid) OWNER TO saas_commercial_owner;
ALTER FUNCTION commercial.claim_entitlement_events(text,integer,integer) OWNER TO saas_commercial_owner;
ALTER FUNCTION commercial.ack_entitlement_event(uuid,uuid,uuid) OWNER TO saas_commercial_owner;
ALTER FUNCTION commercial.fail_entitlement_event(uuid,uuid,text) OWNER TO saas_commercial_owner;
ALTER FUNCTION commercial.quarantine_entitlement_event(uuid,uuid,text) OWNER TO saas_commercial_owner;

REVOKE ALL ON ALL TABLES IN SCHEMA commercial FROM PUBLIC,saas_commercial_runtime,saas_outbox_relay;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA commercial FROM PUBLIC,saas_commercial_runtime,saas_outbox_relay;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA commercial FROM PUBLIC;
GRANT EXECUTE ON FUNCTION commercial.transition_subscription(uuid,text,jsonb,text) TO saas_commercial_runtime;
GRANT EXECUTE ON FUNCTION commercial.issue_freshness_confirmation(uuid,uuid) TO saas_commercial_runtime;
GRANT EXECUTE ON FUNCTION commercial.claim_entitlement_events(text,integer,integer) TO saas_outbox_relay;
GRANT EXECUTE ON FUNCTION commercial.ack_entitlement_event(uuid,uuid,uuid) TO saas_outbox_relay;
GRANT EXECUTE ON FUNCTION commercial.fail_entitlement_event(uuid,uuid,text) TO saas_outbox_relay;
GRANT EXECUTE ON FUNCTION commercial.quarantine_entitlement_event(uuid,uuid,text) TO saas_outbox_relay;
 OR
     jsonb_typeof(p_payload->'operationAllowlist') IS DISTINCT FROM 'array' OR
     coalesce(jsonb_array_length(p_payload->'operationAllowlist'),0)<1 OR
     jsonb_typeof(p_payload->'modelAllowlist') IS DISTINCT FROM 'array' OR
     coalesce(jsonb_array_length(p_payload->'modelAllowlist'),0)<1 OR
     jsonb_typeof(p_payload->'limits') IS DISTINCT FROM 'object' OR
     coalesce((p_payload->'limits'->>'ai.period_tokens')::bigint,0)<=0 THEN
    RAISE EXCEPTION 'payload differs from immutable approved subscription snapshot' USING ERRCODE='23514';
  END IF;

  IF p_event_type='commercial.subscription.activated.v1' THEN
    IF v_status NOT IN('pending','cancelled') OR
       (v_active_subscription IS NOT NULL AND v_active_subscription<>p_subscription) THEN
      RAISE EXCEPTION 'subscription cannot activate while another subscription is active';
    END IF;
    v_generation:=v_generation+1;
    UPDATE commercial.subscription_heads SET active_subscription_id=p_subscription,
      active_generation=v_generation,updated_at=v_occurred WHERE source_tenant_id=v_tenant;
    UPDATE commercial.subscriptions SET status='active',aggregate_sequence=aggregate_sequence+1,
      updated_at=v_occurred WHERE subscription_id=p_subscription RETURNING aggregate_sequence INTO v_seq;
  ELSE
    IF v_status<>'active' OR v_active_subscription IS DISTINCT FROM p_subscription THEN
      RAISE EXCEPTION 'only current active subscription can be cancelled/revoked';
    END IF;
    UPDATE commercial.subscriptions SET status=CASE
      WHEN p_event_type='commercial.subscription.cancelled.v1' THEN 'cancelled' ELSE 'revoked' END,
      aggregate_sequence=aggregate_sequence+1,updated_at=v_occurred
      WHERE subscription_id=p_subscription RETURNING aggregate_sequence INTO v_seq;
    UPDATE commercial.subscription_heads SET active_subscription_id=NULL,updated_at=v_occurred
      WHERE source_tenant_id=v_tenant;
  END IF;

  INSERT INTO commercial.audit_events(source_tenant_id,subscription_id,event_type,
    aggregate_sequence,active_generation,source_transaction_id)
  VALUES(v_tenant,p_subscription,p_event_type,v_seq,v_generation,v_tx);
  INSERT INTO commercial.outbox_events(event_id,event_type,schema_version,source_tenant_id,
    aggregate_type,aggregate_id,aggregate_sequence,active_generation,source_transaction_id,
    occurred_at,payload,payload_sha256,signing_key_id,signature)
  VALUES(v_event,p_event_type,1,v_tenant,'tenant_subscription',p_subscription,v_seq,
    v_generation,v_tx,v_occurred,p_payload,'',p_signing_key_id,'');
  INSERT INTO commercial.outbox_delivery(event_id) VALUES(v_event);
  RETURN QUERY SELECT v_event,v_seq,v_generation;
END $$;

-- Source heartbeat is issued by commercial runtime, never by relay-generated time.
CREATE OR REPLACE FUNCTION commercial.issue_freshness_confirmation(p_source_tenant uuid,p_subscription uuid)
RETURNS TABLE(source_tenant_id uuid,subscription_id uuid,aggregate_sequence bigint,
  watermark_sequence bigint,confirmation_id uuid,confirmed_at_text text,signing_key_id text,signature_hex text)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,commercial,public AS $$
DECLARE v_active uuid; v_seq bigint; v_watermark bigint; v_confirmation uuid;
  v_confirmed timestamptz:=clock_timestamp(); v_key_id text; v_secret bytea; v_material text;
BEGIN
  SELECT active_subscription_id INTO v_active FROM commercial.subscription_heads
    WHERE source_tenant_id=p_source_tenant FOR UPDATE;
  IF v_active IS DISTINCT FROM p_subscription THEN RAISE EXCEPTION 'not current active subscription'; END IF;
  SELECT aggregate_sequence INTO STRICT v_seq FROM commercial.subscriptions
    WHERE subscription_id=p_subscription AND source_tenant_id=p_source_tenant AND status='active' FOR SHARE;
  INSERT INTO commercial.freshness_watermarks(source_tenant_id) VALUES(p_source_tenant) ON CONFLICT DO NOTHING;
  UPDATE commercial.freshness_watermarks SET watermark_sequence=watermark_sequence+1,updated_at=v_confirmed
    WHERE source_tenant_id=p_source_tenant RETURNING watermark_sequence INTO v_watermark;
  v_confirmation:=gen_random_uuid();
  SELECT key_id,secret INTO STRICT v_key_id,v_secret FROM commercial.signing_keys
    WHERE active ORDER BY created_at DESC LIMIT 1;
  v_material:=concat_ws('|','freshness',p_source_tenant::text,p_subscription::text,
    v_seq::text,v_watermark::text,v_confirmation::text,v_confirmed::text);
  RETURN QUERY SELECT p_source_tenant,p_subscription,v_seq,v_watermark,v_confirmation,
    v_confirmed::text,v_key_id,encode(hmac(convert_to(v_material,'UTF8'),v_secret,'sha256'),'hex');
END $$;

CREATE OR REPLACE FUNCTION commercial.claim_entitlement_events(p_worker text,p_limit integer DEFAULT 25,
  p_lease_seconds integer DEFAULT 30)
RETURNS TABLE(event_id uuid,event_type text,schema_version smallint,source_tenant_id uuid,
  aggregate_id uuid,aggregate_sequence bigint,active_generation bigint,source_transaction_id uuid,
  occurred_at_text text,payload_text text,payload_sha256 text,signing_key_id text,
  signature_hex text,claim_token uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,commercial AS $$
BEGIN
  IF p_worker IS NULL OR length(p_worker) NOT BETWEEN 1 AND 100 OR
     p_limit NOT BETWEEN 1 AND 100 OR p_lease_seconds NOT BETWEEN 5 AND 300 THEN
    RAISE EXCEPTION 'invalid claim arguments' USING ERRCODE='22023';
  END IF;
  RETURN QUERY
  WITH candidates AS (
    SELECT d.event_id FROM commercial.outbox_delivery d
    WHERE (d.status IN('pending','failed') AND d.next_attempt_at<=clock_timestamp())
       OR (d.status='delivering' AND d.lease_until<clock_timestamp())
    ORDER BY d.next_attempt_at,d.event_id FOR UPDATE SKIP LOCKED LIMIT p_limit
  ), claimed AS (
    UPDATE commercial.outbox_delivery d SET status='delivering',attempts=d.attempts+1,
      locked_by=p_worker,claim_token=gen_random_uuid(),
      lease_until=clock_timestamp()+make_interval(secs=>p_lease_seconds),
      updated_at=clock_timestamp(),last_error_code=NULL
    FROM candidates c WHERE d.event_id=c.event_id RETURNING d.event_id,d.claim_token
  )
  SELECT e.event_id,e.event_type,e.schema_version,e.source_tenant_id,e.aggregate_id,
    e.aggregate_sequence,e.active_generation,e.source_transaction_id,e.occurred_at::text,
    e.payload::text,e.payload_sha256,e.signing_key_id,encode(e.signature,'hex'),c.claim_token
  FROM claimed c JOIN commercial.outbox_events e ON e.event_id=c.event_id
  ORDER BY e.occurred_at,e.event_id;
END $$;

CREATE OR REPLACE FUNCTION commercial.ack_entitlement_event(p_event_id uuid,p_claim_token uuid,p_receipt uuid)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,commercial AS $$
  UPDATE commercial.outbox_delivery SET status='delivered',tc_receipt_id=p_receipt,
    delivered_at=clock_timestamp(),locked_by=NULL,claim_token=NULL,lease_until=NULL,
    updated_at=clock_timestamp(),last_error_code=NULL
  WHERE event_id=p_event_id AND status='delivering' AND claim_token=p_claim_token RETURNING true
$$;
CREATE OR REPLACE FUNCTION commercial.fail_entitlement_event(p_event_id uuid,p_claim_token uuid,p_code text)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,commercial AS $$
  UPDATE commercial.outbox_delivery SET status='failed',
    next_attempt_at=clock_timestamp()+interval '2 seconds',locked_by=NULL,claim_token=NULL,
    lease_until=NULL,updated_at=clock_timestamp(),last_error_code=left(coalesce(p_code,'relay_error'),64)
  WHERE event_id=p_event_id AND status='delivering' AND claim_token=p_claim_token RETURNING true
$$;
CREATE OR REPLACE FUNCTION commercial.quarantine_entitlement_event(p_event_id uuid,p_claim_token uuid,p_code text)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,commercial AS $$
  UPDATE commercial.outbox_delivery SET status='quarantined',locked_by=NULL,claim_token=NULL,
    lease_until=NULL,updated_at=clock_timestamp(),last_error_code=left(coalesce(p_code,'tc_quarantined'),64)
  WHERE event_id=p_event_id AND status='delivering' AND claim_token=p_claim_token RETURNING true
$$;

ALTER TABLE commercial.tenants OWNER TO saas_commercial_owner;
ALTER TABLE commercial.signing_keys OWNER TO saas_commercial_owner;
ALTER TABLE commercial.subscriptions OWNER TO saas_commercial_owner;
ALTER TABLE commercial.subscription_heads OWNER TO saas_commercial_owner;
ALTER TABLE commercial.audit_events OWNER TO saas_commercial_owner;
ALTER TABLE commercial.freshness_watermarks OWNER TO saas_commercial_owner;
ALTER TABLE commercial.outbox_events OWNER TO saas_commercial_owner;
ALTER TABLE commercial.outbox_delivery OWNER TO saas_commercial_owner;
ALTER FUNCTION commercial.reject_event_mutation() OWNER TO saas_commercial_owner;
ALTER FUNCTION commercial.sign_outbox_event() OWNER TO saas_commercial_owner;
ALTER FUNCTION commercial.transition_subscription(uuid,text,jsonb,text) OWNER TO saas_commercial_owner;
ALTER FUNCTION commercial.issue_freshness_confirmation(uuid,uuid) OWNER TO saas_commercial_owner;
ALTER FUNCTION commercial.claim_entitlement_events(text,integer,integer) OWNER TO saas_commercial_owner;
ALTER FUNCTION commercial.ack_entitlement_event(uuid,uuid,uuid) OWNER TO saas_commercial_owner;
ALTER FUNCTION commercial.fail_entitlement_event(uuid,uuid,text) OWNER TO saas_commercial_owner;
ALTER FUNCTION commercial.quarantine_entitlement_event(uuid,uuid,text) OWNER TO saas_commercial_owner;

REVOKE ALL ON ALL TABLES IN SCHEMA commercial FROM PUBLIC,saas_commercial_runtime,saas_outbox_relay;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA commercial FROM PUBLIC,saas_commercial_runtime,saas_outbox_relay;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA commercial FROM PUBLIC;
GRANT EXECUTE ON FUNCTION commercial.transition_subscription(uuid,text,jsonb,text) TO saas_commercial_runtime;
GRANT EXECUTE ON FUNCTION commercial.issue_freshness_confirmation(uuid,uuid) TO saas_commercial_runtime;
GRANT EXECUTE ON FUNCTION commercial.claim_entitlement_events(text,integer,integer) TO saas_outbox_relay;
GRANT EXECUTE ON FUNCTION commercial.ack_entitlement_event(uuid,uuid,uuid) TO saas_outbox_relay;
GRANT EXECUTE ON FUNCTION commercial.fail_entitlement_event(uuid,uuid,text) TO saas_outbox_relay;
GRANT EXECUTE ON FUNCTION commercial.quarantine_entitlement_event(uuid,uuid,text) TO saas_outbox_relay;
 OR
     jsonb_typeof(p_payload->'operationAllowlist') IS DISTINCT FROM 'array' OR
     coalesce(jsonb_array_length(p_payload->'operationAllowlist'),0)<1 OR
     jsonb_typeof(p_payload->'modelAllowlist') IS DISTINCT FROM 'array' OR
     coalesce(jsonb_array_length(p_payload->'modelAllowlist'),0)<1 OR
     jsonb_typeof(p_payload->'limits') IS DISTINCT FROM 'object' OR
     coalesce((p_payload->'limits'->>'ai.period_tokens')::bigint,0)<=0 THEN
    RAISE EXCEPTION 'payload differs from immutable approved subscription snapshot' USING ERRCODE='23514';
  END IF;

  IF p_event_type='commercial.subscription.activated.v1' THEN
    IF v_status NOT IN('pending','cancelled') OR
       (v_active_subscription IS NOT NULL AND v_active_subscription<>p_subscription) THEN
      RAISE EXCEPTION 'subscription cannot activate while another subscription is active';
    END IF;
    v_generation:=v_generation+1;
    UPDATE commercial.subscription_heads SET active_subscription_id=p_subscription,
      active_generation=v_generation,updated_at=v_occurred WHERE source_tenant_id=v_tenant;
    UPDATE commercial.subscriptions SET status='active',aggregate_sequence=aggregate_sequence+1,
      updated_at=v_occurred WHERE subscription_id=p_subscription RETURNING aggregate_sequence INTO v_seq;
  ELSE
    IF v_status<>'active' OR v_active_subscription IS DISTINCT FROM p_subscription THEN
      RAISE EXCEPTION 'only current active subscription can be cancelled/revoked';
    END IF;
    UPDATE commercial.subscriptions SET status=CASE
      WHEN p_event_type='commercial.subscription.cancelled.v1' THEN 'cancelled' ELSE 'revoked' END,
      aggregate_sequence=aggregate_sequence+1,updated_at=v_occurred
      WHERE subscription_id=p_subscription RETURNING aggregate_sequence INTO v_seq;
    UPDATE commercial.subscription_heads SET active_subscription_id=NULL,updated_at=v_occurred
      WHERE source_tenant_id=v_tenant;
  END IF;

  INSERT INTO commercial.audit_events(source_tenant_id,subscription_id,event_type,
    aggregate_sequence,active_generation,source_transaction_id)
  VALUES(v_tenant,p_subscription,p_event_type,v_seq,v_generation,v_tx);
  INSERT INTO commercial.outbox_events(event_id,event_type,schema_version,source_tenant_id,
    aggregate_type,aggregate_id,aggregate_sequence,active_generation,source_transaction_id,
    occurred_at,payload,payload_sha256,signing_key_id,signature)
  VALUES(v_event,p_event_type,1,v_tenant,'tenant_subscription',p_subscription,v_seq,
    v_generation,v_tx,v_occurred,p_payload,'',p_signing_key_id,'');
  INSERT INTO commercial.outbox_delivery(event_id) VALUES(v_event);
  RETURN QUERY SELECT v_event,v_seq,v_generation;
END $$;

-- Source heartbeat is issued by commercial runtime, never by relay-generated time.
CREATE OR REPLACE FUNCTION commercial.issue_freshness_confirmation(p_source_tenant uuid,p_subscription uuid)
RETURNS TABLE(source_tenant_id uuid,subscription_id uuid,aggregate_sequence bigint,
  watermark_sequence bigint,confirmation_id uuid,confirmed_at_text text,signing_key_id text,signature_hex text)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,commercial,public AS $$
DECLARE v_active uuid; v_seq bigint; v_watermark bigint; v_confirmation uuid;
  v_confirmed timestamptz:=clock_timestamp(); v_key_id text; v_secret bytea; v_material text;
BEGIN
  SELECT active_subscription_id INTO v_active FROM commercial.subscription_heads
    WHERE source_tenant_id=p_source_tenant FOR UPDATE;
  IF v_active IS DISTINCT FROM p_subscription THEN RAISE EXCEPTION 'not current active subscription'; END IF;
  SELECT aggregate_sequence INTO STRICT v_seq FROM commercial.subscriptions
    WHERE subscription_id=p_subscription AND source_tenant_id=p_source_tenant AND status='active' FOR SHARE;
  INSERT INTO commercial.freshness_watermarks(source_tenant_id) VALUES(p_source_tenant) ON CONFLICT DO NOTHING;
  UPDATE commercial.freshness_watermarks SET watermark_sequence=watermark_sequence+1,updated_at=v_confirmed
    WHERE source_tenant_id=p_source_tenant RETURNING watermark_sequence INTO v_watermark;
  v_confirmation:=gen_random_uuid();
  SELECT key_id,secret INTO STRICT v_key_id,v_secret FROM commercial.signing_keys
    WHERE active ORDER BY created_at DESC LIMIT 1;
  v_material:=concat_ws('|','freshness',p_source_tenant::text,p_subscription::text,
    v_seq::text,v_watermark::text,v_confirmation::text,v_confirmed::text);
  RETURN QUERY SELECT p_source_tenant,p_subscription,v_seq,v_watermark,v_confirmation,
    v_confirmed::text,v_key_id,encode(hmac(convert_to(v_material,'UTF8'),v_secret,'sha256'),'hex');
END $$;

CREATE OR REPLACE FUNCTION commercial.claim_entitlement_events(p_worker text,p_limit integer DEFAULT 25,
  p_lease_seconds integer DEFAULT 30)
RETURNS TABLE(event_id uuid,event_type text,schema_version smallint,source_tenant_id uuid,
  aggregate_id uuid,aggregate_sequence bigint,active_generation bigint,source_transaction_id uuid,
  occurred_at_text text,payload_text text,payload_sha256 text,signing_key_id text,
  signature_hex text,claim_token uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,commercial AS $$
BEGIN
  IF p_worker IS NULL OR length(p_worker) NOT BETWEEN 1 AND 100 OR
     p_limit NOT BETWEEN 1 AND 100 OR p_lease_seconds NOT BETWEEN 5 AND 300 THEN
    RAISE EXCEPTION 'invalid claim arguments' USING ERRCODE='22023';
  END IF;
  RETURN QUERY
  WITH candidates AS (
    SELECT d.event_id FROM commercial.outbox_delivery d
    WHERE (d.status IN('pending','failed') AND d.next_attempt_at<=clock_timestamp())
       OR (d.status='delivering' AND d.lease_until<clock_timestamp())
    ORDER BY d.next_attempt_at,d.event_id FOR UPDATE SKIP LOCKED LIMIT p_limit
  ), claimed AS (
    UPDATE commercial.outbox_delivery d SET status='delivering',attempts=d.attempts+1,
      locked_by=p_worker,claim_token=gen_random_uuid(),
      lease_until=clock_timestamp()+make_interval(secs=>p_lease_seconds),
      updated_at=clock_timestamp(),last_error_code=NULL
    FROM candidates c WHERE d.event_id=c.event_id RETURNING d.event_id,d.claim_token
  )
  SELECT e.event_id,e.event_type,e.schema_version,e.source_tenant_id,e.aggregate_id,
    e.aggregate_sequence,e.active_generation,e.source_transaction_id,e.occurred_at::text,
    e.payload::text,e.payload_sha256,e.signing_key_id,encode(e.signature,'hex'),c.claim_token
  FROM claimed c JOIN commercial.outbox_events e ON e.event_id=c.event_id
  ORDER BY e.occurred_at,e.event_id;
END $$;

CREATE OR REPLACE FUNCTION commercial.ack_entitlement_event(p_event_id uuid,p_claim_token uuid,p_receipt uuid)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,commercial AS $$
  UPDATE commercial.outbox_delivery SET status='delivered',tc_receipt_id=p_receipt,
    delivered_at=clock_timestamp(),locked_by=NULL,claim_token=NULL,lease_until=NULL,
    updated_at=clock_timestamp(),last_error_code=NULL
  WHERE event_id=p_event_id AND status='delivering' AND claim_token=p_claim_token RETURNING true
$$;
CREATE OR REPLACE FUNCTION commercial.fail_entitlement_event(p_event_id uuid,p_claim_token uuid,p_code text)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,commercial AS $$
  UPDATE commercial.outbox_delivery SET status='failed',
    next_attempt_at=clock_timestamp()+interval '2 seconds',locked_by=NULL,claim_token=NULL,
    lease_until=NULL,updated_at=clock_timestamp(),last_error_code=left(coalesce(p_code,'relay_error'),64)
  WHERE event_id=p_event_id AND status='delivering' AND claim_token=p_claim_token RETURNING true
$$;
CREATE OR REPLACE FUNCTION commercial.quarantine_entitlement_event(p_event_id uuid,p_claim_token uuid,p_code text)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,commercial AS $$
  UPDATE commercial.outbox_delivery SET status='quarantined',locked_by=NULL,claim_token=NULL,
    lease_until=NULL,updated_at=clock_timestamp(),last_error_code=left(coalesce(p_code,'tc_quarantined'),64)
  WHERE event_id=p_event_id AND status='delivering' AND claim_token=p_claim_token RETURNING true
$$;

ALTER TABLE commercial.tenants OWNER TO saas_commercial_owner;
ALTER TABLE commercial.signing_keys OWNER TO saas_commercial_owner;
ALTER TABLE commercial.subscriptions OWNER TO saas_commercial_owner;
ALTER TABLE commercial.subscription_heads OWNER TO saas_commercial_owner;
ALTER TABLE commercial.audit_events OWNER TO saas_commercial_owner;
ALTER TABLE commercial.freshness_watermarks OWNER TO saas_commercial_owner;
ALTER TABLE commercial.outbox_events OWNER TO saas_commercial_owner;
ALTER TABLE commercial.outbox_delivery OWNER TO saas_commercial_owner;
ALTER FUNCTION commercial.reject_event_mutation() OWNER TO saas_commercial_owner;
ALTER FUNCTION commercial.sign_outbox_event() OWNER TO saas_commercial_owner;
ALTER FUNCTION commercial.transition_subscription(uuid,text,jsonb,text) OWNER TO saas_commercial_owner;
ALTER FUNCTION commercial.issue_freshness_confirmation(uuid,uuid) OWNER TO saas_commercial_owner;
ALTER FUNCTION commercial.claim_entitlement_events(text,integer,integer) OWNER TO saas_commercial_owner;
ALTER FUNCTION commercial.ack_entitlement_event(uuid,uuid,uuid) OWNER TO saas_commercial_owner;
ALTER FUNCTION commercial.fail_entitlement_event(uuid,uuid,text) OWNER TO saas_commercial_owner;
ALTER FUNCTION commercial.quarantine_entitlement_event(uuid,uuid,text) OWNER TO saas_commercial_owner;

REVOKE ALL ON ALL TABLES IN SCHEMA commercial FROM PUBLIC,saas_commercial_runtime,saas_outbox_relay;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA commercial FROM PUBLIC,saas_commercial_runtime,saas_outbox_relay;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA commercial FROM PUBLIC;
GRANT EXECUTE ON FUNCTION commercial.transition_subscription(uuid,text,jsonb,text) TO saas_commercial_runtime;
GRANT EXECUTE ON FUNCTION commercial.issue_freshness_confirmation(uuid,uuid) TO saas_commercial_runtime;
GRANT EXECUTE ON FUNCTION commercial.claim_entitlement_events(text,integer,integer) TO saas_outbox_relay;
GRANT EXECUTE ON FUNCTION commercial.ack_entitlement_event(uuid,uuid,uuid) TO saas_outbox_relay;
GRANT EXECUTE ON FUNCTION commercial.fail_entitlement_event(uuid,uuid,text) TO saas_outbox_relay;
GRANT EXECUTE ON FUNCTION commercial.quarantine_entitlement_event(uuid,uuid,text) TO saas_outbox_relay;
