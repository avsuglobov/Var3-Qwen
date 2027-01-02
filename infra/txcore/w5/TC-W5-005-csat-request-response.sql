-- TC-W5-005 — TC-native CSAT request and response registry.
-- Additive only: frozen TC-0101..TC-0108 and prior W-5 extensions are untouched.
-- Raw callback tokens are never stored; only SHA-256 digests are persisted.
BEGIN;

CREATE TABLE app.csat_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES app.tenants(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL,
  conversation_id uuid NOT NULL,
  lead_id uuid,
  channel text NOT NULL CHECK (channel IN ('telegram')),
  account_key text NOT NULL CHECK (char_length(account_key) BETWEEN 1 AND 300),
  chat_id text NOT NULL CHECK (char_length(chat_id) BETWEEN 1 AND 300),
  message_id bigint CHECK (message_id IS NULL OR message_id >= 0),
  token_hash bytea NOT NULL CHECK (octet_length(token_hash)=32),
  expected_provider_user_id text CHECK (expected_provider_user_id IS NULL OR char_length(expected_provider_user_id) BETWEEN 1 AND 100),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','submitted','expired','cancelled')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  submitted_at timestamptz,
  CONSTRAINT csat_request_workspace_fk FOREIGN KEY (workspace_id,tenant_id)
    REFERENCES app.workspaces(id,tenant_id) ON DELETE CASCADE,
  CONSTRAINT csat_request_conversation_fk FOREIGN KEY (tenant_id,workspace_id,conversation_id)
    REFERENCES app.conversations(tenant_id,workspace_id,id) ON DELETE CASCADE,
  CONSTRAINT csat_request_lead_fk FOREIGN KEY (tenant_id,workspace_id,lead_id)
    REFERENCES app.leads(tenant_id,workspace_id,id) ON DELETE SET NULL (lead_id),
  CONSTRAINT csat_request_scope_uk UNIQUE (tenant_id,workspace_id,id),
  CONSTRAINT csat_request_status_cols CHECK (
    (status='submitted') = (submitted_at IS NOT NULL)
  ),
  CONSTRAINT csat_request_expiry_ck CHECK (expires_at > created_at)
);
CREATE UNIQUE INDEX csat_request_token_uk ON app.csat_requests(tenant_id,workspace_id,token_hash);
CREATE INDEX csat_request_pending_idx ON app.csat_requests(tenant_id,workspace_id,expires_at)
  WHERE status='pending';

CREATE TABLE app.csat_responses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  workspace_id uuid NOT NULL,
  request_id uuid NOT NULL,
  inbox_event_id uuid NOT NULL,
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  provider_user_id text NOT NULL CHECK (char_length(provider_user_id) BETWEEN 1 AND 100),
  callback_query_id text NOT NULL CHECK (char_length(callback_query_id) BETWEEN 1 AND 300),
  received_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT csat_response_request_fk FOREIGN KEY (tenant_id,workspace_id,request_id)
    REFERENCES app.csat_requests(tenant_id,workspace_id,id) ON DELETE CASCADE,
  CONSTRAINT csat_response_inbox_fk FOREIGN KEY (tenant_id,inbox_event_id)
    REFERENCES app.transactional_inbox(tenant_id,id) ON DELETE RESTRICT,
  CONSTRAINT csat_response_request_uk UNIQUE (tenant_id,workspace_id,request_id),
  CONSTRAINT csat_response_inbox_uk UNIQUE (tenant_id,inbox_event_id),
  CONSTRAINT csat_response_callback_uk UNIQUE (tenant_id,workspace_id,callback_query_id)
);
CREATE INDEX csat_response_workspace_received_idx
  ON app.csat_responses(tenant_id,workspace_id,received_at DESC);

-- The rating row and request transition must be committed in one TX2. This
-- guard rejects expired, already-used, mismatched-user or cross-scope callbacks.
CREATE OR REPLACE FUNCTION app.fn_guard_csat_response()
RETURNS trigger LANGUAGE plpgsql SET search_path=app,pg_temp AS $$
DECLARE v_request app.csat_requests%ROWTYPE;
BEGIN
  SELECT * INTO v_request FROM app.csat_requests
   WHERE id=NEW.request_id AND tenant_id=NEW.tenant_id
     AND workspace_id=NEW.workspace_id FOR UPDATE;
  IF NOT FOUND OR v_request.status<>'pending' OR v_request.expires_at<=NEW.received_at THEN
    RAISE EXCEPTION 'CSAT request is absent, expired, or already consumed' USING ERRCODE='23514';
  END IF;
  IF v_request.expected_provider_user_id IS NOT NULL
     AND v_request.expected_provider_user_id<>NEW.provider_user_id THEN
    RAISE EXCEPTION 'CSAT callback user does not match request recipient' USING ERRCODE='42501';
  END IF;
  UPDATE app.csat_requests SET status='submitted',submitted_at=NEW.received_at
   WHERE id=v_request.id;
  RETURN NEW;
END $$;
ALTER FUNCTION app.fn_guard_csat_response() OWNER TO aiws_migrator;
REVOKE ALL ON FUNCTION app.fn_guard_csat_response() FROM PUBLIC;
CREATE TRIGGER csat_response_request_guard
  BEFORE INSERT ON app.csat_responses
  FOR EACH ROW EXECUTE FUNCTION app.fn_guard_csat_response();

-- Keep request identity and token immutable. State transitions are one-way.
CREATE OR REPLACE FUNCTION app.fn_guard_csat_request_update()
RETURNS trigger LANGUAGE plpgsql SET search_path=app,pg_temp AS $$
BEGIN
  IF NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
     OR NEW.workspace_id IS DISTINCT FROM OLD.workspace_id
     OR NEW.conversation_id IS DISTINCT FROM OLD.conversation_id
     OR NEW.channel IS DISTINCT FROM OLD.channel
     OR NEW.account_key IS DISTINCT FROM OLD.account_key
     OR NEW.chat_id IS DISTINCT FROM OLD.chat_id
     OR NEW.token_hash IS DISTINCT FROM OLD.token_hash
     OR NEW.expected_provider_user_id IS DISTINCT FROM OLD.expected_provider_user_id
     OR NEW.expires_at IS DISTINCT FROM OLD.expires_at
     OR (NEW.status IS DISTINCT FROM OLD.status AND NOT (
       OLD.status='pending' AND NEW.status IN ('submitted','expired','cancelled')
     )) THEN
    RAISE EXCEPTION 'CSAT request identity is immutable and state transitions are terminal'
      USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
ALTER FUNCTION app.fn_guard_csat_request_update() OWNER TO aiws_migrator;
REVOKE ALL ON FUNCTION app.fn_guard_csat_request_update() FROM PUBLIC;
CREATE TRIGGER csat_request_update_guard
  BEFORE UPDATE ON app.csat_requests
  FOR EACH ROW EXECUTE FUNCTION app.fn_guard_csat_request_update();

ALTER TABLE app.csat_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.csat_requests FORCE ROW LEVEL SECURITY;
ALTER TABLE app.csat_requests OWNER TO aiws_migrator;
ALTER TABLE app.csat_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.csat_responses FORCE ROW LEVEL SECURITY;
ALTER TABLE app.csat_responses OWNER TO aiws_migrator;

REVOKE ALL ON app.csat_requests,app.csat_responses FROM PUBLIC,aiws_readonly,aiws_operator;
GRANT SELECT,INSERT,UPDATE ON app.csat_requests TO aiws_app;
GRANT SELECT,INSERT ON app.csat_responses TO aiws_app;

CREATE POLICY csat_requests_migrator ON app.csat_requests
  FOR ALL TO aiws_migrator USING(true) WITH CHECK(true);
CREATE POLICY csat_responses_migrator ON app.csat_responses
  FOR ALL TO aiws_migrator USING(true) WITH CHECK(true);
CREATE POLICY csat_requests_service_select ON app.csat_requests
  FOR SELECT TO aiws_app USING(app.fn_worker_scope_allows(tenant_id,workspace_id));
CREATE POLICY csat_requests_service_insert ON app.csat_requests
  FOR INSERT TO aiws_app WITH CHECK(app.fn_worker_scope_allows(tenant_id,workspace_id));
CREATE POLICY csat_requests_service_update ON app.csat_requests
  FOR UPDATE TO aiws_app USING(app.fn_worker_scope_allows(tenant_id,workspace_id))
  WITH CHECK(app.fn_worker_scope_allows(tenant_id,workspace_id));
CREATE POLICY csat_responses_service_select ON app.csat_responses
  FOR SELECT TO aiws_app USING(app.fn_worker_scope_allows(tenant_id,workspace_id));
CREATE POLICY csat_responses_service_insert ON app.csat_responses
  FOR INSERT TO aiws_app WITH CHECK(app.fn_worker_scope_allows(tenant_id,workspace_id));

COMMIT;
