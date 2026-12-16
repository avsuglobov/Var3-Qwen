-- ============================================================================
-- TC-0104 «schema-C-business» — Var3-Qwen Transactional Core, wave W-1
-- (Database Foundation). POSTGRES_MIGRATION_PLAN v1.0.1, phase 01, step 4/8.
--
-- VERBATIM SLICE of Transactional Core Physical Design v1.5.1 `txcore_schema.sql`
-- (GROUP C of the reference.)
-- Contents: 19 business tables: contacts, agents, leads, lead_events, conversations, messages, tasks, calendar_events, documents, workflows, workflow_runs, email_messages, channel_messages, knowledge_sources, supply_requests, supply_offers, notifications, notification_recipients, workspace_settings (+ assignee/notification guard triggers).
-- The DDL between the slice markers below is byte-identical to the reference
-- artifact (verified by infra/txcore/verify_reference_slices.py against audit
-- branch audit/transactional-core-v1.5.1 @ 7c1d93207b11e5e12555ec23d61a007701f9e8df).
-- ============================================================================

-- ==== VERBATIM v1.5.1 SLICE BEGIN (do not edit) ====
-- ============================================================================
-- GROUP C. Business domain (workspace-scoped unless noted)
-- ============================================================================

CREATE TABLE app.contacts (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     uuid NOT NULL REFERENCES app.tenants(id) ON DELETE CASCADE,
    workspace_id  uuid NOT NULL,
    name          text NOT NULL,
    email         text,
    phone         text,
    telegram_username text,
    data          jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT contacts_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE,
    -- FK target for children
    CONSTRAINT contacts_id_scope_uk UNIQUE (tenant_id, workspace_id, id),
    CONSTRAINT contacts_contact_meaning CHECK (
        email IS NOT NULL OR phone IS NOT NULL OR telegram_username IS NOT NULL
    )
);
CREATE UNIQUE INDEX contacts_email_uk ON app.contacts (workspace_id, lower(email))
    WHERE email IS NOT NULL;
CREATE UNIQUE INDEX contacts_phone_uk ON app.contacts (workspace_id, phone)
    WHERE phone IS NOT NULL;
CREATE INDEX contacts_name_idx ON app.contacts (workspace_id, name);

-- Created BEFORE leads/leads FKs reference it.
CREATE TABLE app.agents (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     uuid NOT NULL REFERENCES app.tenants(id) ON DELETE CASCADE,
    workspace_id  uuid NOT NULL,
    name          text NOT NULL,
    role          text NOT NULL CHECK (role IN ('sales', 'support', 'supply', 'hr', 'rop')),
    status        text NOT NULL DEFAULT 'offline'
                  CHECK (status IN ('online', 'idle', 'offline', 'error')),
    instruction   text CHECK (instruction IS NULL OR char_length(instruction) <= 5000),
    config        jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT agents_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT agents_id_scope_uk UNIQUE (tenant_id, workspace_id, id),
    CONSTRAINT agents_name_uk UNIQUE (workspace_id, name)
);

CREATE TABLE app.leads (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     uuid NOT NULL REFERENCES app.tenants(id) ON DELETE CASCADE,
    workspace_id  uuid NOT NULL,
    contact_id    uuid,
    name          text NOT NULL,
    channel       text NOT NULL CHECK (channel IN
                  ('manual', 'telegram', 'avito', 'vk', 'email', 'web_widget', 'api', 'messenger')),
    stage         text NOT NULL DEFAULT 'new',
    funnel_id     text,
    value         numeric(12, 2) CHECK (value IS NULL OR value >= 0),
    agent_id      uuid,
    data          jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT leads_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT leads_contact_fk FOREIGN KEY (tenant_id, workspace_id, contact_id)
        REFERENCES app.contacts (tenant_id, workspace_id, id) ON DELETE SET NULL (contact_id),
    CONSTRAINT leads_agent_fk FOREIGN KEY (tenant_id, workspace_id, agent_id)
        REFERENCES app.agents (tenant_id, workspace_id, id) ON DELETE SET NULL (agent_id),
    CONSTRAINT leads_id_scope_uk UNIQUE (tenant_id, workspace_id, id)
);
CREATE INDEX leads_workspace_updated_idx ON app.leads (workspace_id, updated_at);
CREATE INDEX leads_stage_idx ON app.leads (workspace_id, stage);
CREATE UNIQUE INDEX leads_external_uk ON app.leads (workspace_id, channel, ((data->>'external_id')))
    WHERE data->>'external_id' IS NOT NULL;

-- Embedded events[] of the legacy snapshot become an append-only child table.
CREATE TABLE app.lead_events (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     uuid NOT NULL,
    workspace_id  uuid NOT NULL,
    lead_id       uuid NOT NULL,
    event_code    text NOT NULL,
    payload       jsonb,
    occurred_at   timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT lead_events_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT lead_events_lead_fk FOREIGN KEY (tenant_id, workspace_id, lead_id)
        REFERENCES app.leads (tenant_id, workspace_id, id) ON DELETE CASCADE
);
CREATE INDEX lead_events_lead_idx ON app.lead_events (workspace_id, lead_id, occurred_at);

CREATE TABLE app.conversations (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     uuid NOT NULL REFERENCES app.tenants(id) ON DELETE CASCADE,
    workspace_id  uuid NOT NULL,
    contact_id    uuid,
    lead_id       uuid,
    agent_id      uuid,
    channel       text NOT NULL CHECK (channel IN
                  ('telegram', 'avito', 'vk', 'email', 'web_widget', 'api', 'messenger')),
    mode          text NOT NULL DEFAULT 'ai' CHECK (mode IN ('ai', 'human', 'reading')),
    status        text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
    external_id   text,
    data          jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT conversations_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT conversations_contact_fk FOREIGN KEY (tenant_id, workspace_id, contact_id)
        REFERENCES app.contacts (tenant_id, workspace_id, id) ON DELETE SET NULL (contact_id),
    CONSTRAINT conversations_lead_fk FOREIGN KEY (tenant_id, workspace_id, lead_id)
        REFERENCES app.leads (tenant_id, workspace_id, id) ON DELETE SET NULL (lead_id),
    CONSTRAINT conversations_agent_fk FOREIGN KEY (tenant_id, workspace_id, agent_id)
        REFERENCES app.agents (tenant_id, workspace_id, id) ON DELETE SET NULL (agent_id),
    -- v1.0 bugfix: UNIQUE required as FK target of messages composite FK
    CONSTRAINT conversations_id_scope_uk UNIQUE (tenant_id, workspace_id, id)
);
-- v1.0 bugfix: dedup of provider conversations is per (workspace, channel, external_id)
CREATE UNIQUE INDEX conversations_external_uk ON app.conversations (workspace_id, channel, external_id)
    WHERE external_id IS NOT NULL;
CREATE INDEX conversations_workspace_updated_idx ON app.conversations (workspace_id, updated_at);
CREATE INDEX conversations_contact_idx ON app.conversations (workspace_id, contact_id);

CREATE TABLE app.messages (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       uuid NOT NULL REFERENCES app.tenants(id) ON DELETE CASCADE,
    workspace_id    uuid NOT NULL,
    conversation_id uuid NOT NULL,
    direction       text NOT NULL CHECK (direction IN ('in', 'out')),
    author_user_id  uuid,
    text            text,
    data            jsonb,
    created_at      timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT messages_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE,
    -- v1.0 bugfix: composite FK includes full ownership triple; target UNIQUE exists.
    CONSTRAINT messages_conversation_fk FOREIGN KEY (tenant_id, workspace_id, conversation_id)
        REFERENCES app.conversations (tenant_id, workspace_id, id) ON DELETE CASCADE,
    CONSTRAINT messages_author_fk FOREIGN KEY (author_user_id)
        REFERENCES app.users (id) ON DELETE SET NULL,
    CONSTRAINT messages_content CHECK (text IS NOT NULL OR data IS NOT NULL),
    -- FK target for message_attachments composite FK
    CONSTRAINT messages_id_scope_uk UNIQUE (tenant_id, workspace_id, id)
);
CREATE INDEX messages_conversation_created_idx ON app.messages (workspace_id, conversation_id, created_at);

CREATE TABLE app.tasks (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id        uuid NOT NULL REFERENCES app.tenants(id) ON DELETE CASCADE,
    workspace_id     uuid NOT NULL,
    lead_id          uuid,
    title            text NOT NULL,
    status           text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done', 'cancelled')),
    priority         text NOT NULL DEFAULT 'med' CHECK (priority IN ('high', 'med', 'low')),
    due_at           timestamptz,
    assignee_user_id uuid,
    tag              text,
    created_at       timestamptz NOT NULL DEFAULT now(),
    updated_at       timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT tasks_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT tasks_lead_fk FOREIGN KEY (tenant_id, workspace_id, lead_id)
        REFERENCES app.leads (tenant_id, workspace_id, id) ON DELETE CASCADE,
    CONSTRAINT tasks_assignee_fk FOREIGN KEY (assignee_user_id)
        REFERENCES app.users (id) ON DELETE SET NULL
);
-- v1.4 (OWN-3): the assignee must be an ACTIVE workspace member of the task
-- workspace. Trigger-guarded (membership is a status-qualified relation, so a
-- plain FK cannot express it).
CREATE OR REPLACE FUNCTION app.fn_guard_assignee_workspace()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = app, pg_temp
AS $$
BEGIN
  IF NEW.assignee_user_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM app.workspace_memberships wm
     WHERE wm.workspace_id = NEW.workspace_id
       AND wm.tenant_id = NEW.tenant_id
       AND wm.user_id = NEW.assignee_user_id
       AND wm.status = 'active'
  ) THEN
    RAISE EXCEPTION 'assignee is not an active member of workspace %', NEW.workspace_id
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tasks_assignee_member_guard ON app.tasks;
CREATE TRIGGER tasks_assignee_member_guard
  BEFORE INSERT OR UPDATE OF assignee_user_id ON app.tasks
  FOR EACH ROW EXECUTE FUNCTION app.fn_guard_assignee_workspace();

CREATE INDEX tasks_workspace_status_idx ON app.tasks (workspace_id, status, due_at);
CREATE INDEX tasks_due_idx ON app.tasks (status, due_at)
    WHERE status = 'open' AND due_at IS NOT NULL;

CREATE TABLE app.calendar_events (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     uuid NOT NULL REFERENCES app.tenants(id) ON DELETE CASCADE,
    workspace_id  uuid NOT NULL,
    title         text NOT NULL,
    event_type    text,
    starts_at     timestamptz NOT NULL,
    duration_min  integer CHECK (duration_min IS NULL OR duration_min > 0),
    assignee_user_id uuid,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT calendar_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT calendar_assignee_fk FOREIGN KEY (assignee_user_id)
        REFERENCES app.users (id) ON DELETE SET NULL
);
CREATE INDEX calendar_workspace_day_idx ON app.calendar_events (workspace_id, starts_at);
-- v1.4 (OWN-3): calendar assignee membership guard (same rule as tasks).
DROP TRIGGER IF EXISTS calendar_assignee_member_guard ON app.calendar_events;
CREATE TRIGGER calendar_assignee_member_guard
  BEFORE INSERT OR UPDATE OF assignee_user_id ON app.calendar_events
  FOR EACH ROW EXECUTE FUNCTION app.fn_guard_assignee_workspace();

CREATE TABLE app.documents (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     uuid NOT NULL REFERENCES app.tenants(id) ON DELETE CASCADE,
    workspace_id  uuid NOT NULL,
    lead_id       uuid,
    doc_type      text NOT NULL CHECK (doc_type IN ('invoice', 'offer', 'act')),
    number        text NOT NULL,
    status        text NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'approved', 'rejected')),
    client_name   text,
    amount        numeric(12, 2) CHECK (amount IS NULL OR amount >= 0),
    items         jsonb NOT NULL DEFAULT '[]'::jsonb,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT documents_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT documents_lead_fk FOREIGN KEY (tenant_id, workspace_id, lead_id)
        REFERENCES app.leads (tenant_id, workspace_id, id) ON DELETE SET NULL (lead_id),
    CONSTRAINT documents_id_scope_uk UNIQUE (tenant_id, workspace_id, id)
);
CREATE UNIQUE INDEX documents_number_uk ON app.documents (workspace_id, doc_type, number);

CREATE TABLE app.workflows (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     uuid NOT NULL REFERENCES app.tenants(id) ON DELETE CASCADE,
    workspace_id  uuid NOT NULL,
    name          text NOT NULL,
    trigger_type  text NOT NULL,
    config        jsonb NOT NULL DEFAULT '{}'::jsonb,
    enabled       boolean NOT NULL DEFAULT true,
    last_run_at   timestamptz,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT workflows_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT workflows_id_scope_uk UNIQUE (tenant_id, workspace_id, id),
    CONSTRAINT workflows_name_uk UNIQUE (workspace_id, name)
);

CREATE TABLE app.workflow_runs (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     uuid NOT NULL REFERENCES app.tenants(id) ON DELETE CASCADE,
    workspace_id  uuid NOT NULL,
    workflow_id   uuid NOT NULL,
    status        text NOT NULL DEFAULT 'running'
                  CHECK (status IN ('running', 'succeeded', 'failed', 'skipped')),
    error         text,
    output        jsonb,
    started_at    timestamptz NOT NULL DEFAULT now(),
    finished_at   timestamptz,
    CONSTRAINT workflow_runs_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE,
    -- P1-3: run belongs to the same tenant/workspace as its workflow
    CONSTRAINT workflow_runs_workflow_fk FOREIGN KEY (tenant_id, workspace_id, workflow_id)
        REFERENCES app.workflows (tenant_id, workspace_id, id) ON DELETE CASCADE,
    CONSTRAINT workflow_runs_finished CHECK (
        (status IN ('running')) = (finished_at IS NULL)
    )
);
CREATE INDEX workflow_runs_workflow_idx ON app.workflow_runs (workspace_id, workflow_id, started_at);

CREATE TABLE app.email_messages (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     uuid NOT NULL REFERENCES app.tenants(id) ON DELETE CASCADE,
    workspace_id  uuid NOT NULL,
    lead_id       uuid,
    account_id    text NOT NULL,
    folder        text NOT NULL,
    message_id    text NOT NULL,
    uid           bigint NOT NULL,
    from_addr     text,
    to_addr       text,
    subject       text,
    body          text CHECK (body IS NULL OR octet_length(body) <= 100000),
    status        text NOT NULL DEFAULT 'new',
    received_at   timestamptz NOT NULL,
    created_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT emails_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT emails_lead_fk FOREIGN KEY (tenant_id, workspace_id, lead_id)
        REFERENCES app.leads (tenant_id, workspace_id, id) ON DELETE SET NULL (lead_id),
    -- provider dedup (v1.0: ring buffer in secrets block; target: durable UK)
    CONSTRAINT emails_dedup_uk UNIQUE (workspace_id, account_id, message_id)
);
CREATE UNIQUE INDEX emails_account_uid_uk ON app.email_messages (workspace_id, account_id, folder, uid);
CREATE INDEX emails_workspace_received_idx ON app.email_messages (workspace_id, received_at);

CREATE TABLE app.channel_messages (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     uuid NOT NULL REFERENCES app.tenants(id) ON DELETE CASCADE,
    workspace_id  uuid NOT NULL,
    conversation_id uuid,
    lead_id       uuid,
    channel       text NOT NULL CHECK (channel IN
                  ('telegram', 'avito', 'vk', 'messenger', 'web_widget')),
    account_id    text NOT NULL,          -- bot id / group id / etc.
    external_chat_id text NOT NULL,
    external_message_id text NOT NULL,
    from_user     text,
    text          text CHECK (text IS NULL OR octet_length(text) <= 4096),
    status        text NOT NULL DEFAULT 'new',
    occurred_at   timestamptz NOT NULL,
    created_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT chmsg_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT chmsg_conversation_fk FOREIGN KEY (tenant_id, workspace_id, conversation_id)
        REFERENCES app.conversations (tenant_id, workspace_id, id) ON DELETE SET NULL (conversation_id),
    CONSTRAINT chmsg_lead_fk FOREIGN KEY (tenant_id, workspace_id, lead_id)
        REFERENCES app.leads (tenant_id, workspace_id, id) ON DELETE SET NULL (lead_id),
    -- v1.0 bugfix: provider dedup uses real columns, not a secrets ring buffer
    CONSTRAINT chmsg_dedup_uk UNIQUE (workspace_id, channel, account_id,
                                      external_chat_id, external_message_id)
);
CREATE INDEX chmsg_workspace_occurred_idx ON app.channel_messages (workspace_id, occurred_at);

CREATE TABLE app.knowledge_sources (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     uuid NOT NULL REFERENCES app.tenants(id) ON DELETE CASCADE,
    workspace_id  uuid NOT NULL,
    source_type   text NOT NULL,
    name          text NOT NULL,
    status        text NOT NULL DEFAULT 'ready',
    content       jsonb NOT NULL DEFAULT '[]'::jsonb,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT knowledge_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT knowledge_name_uk UNIQUE (workspace_id, name)
);

CREATE TABLE app.supply_requests (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     uuid NOT NULL REFERENCES app.tenants(id) ON DELETE CASCADE,
    workspace_id  uuid NOT NULL,
    item          text NOT NULL,
    status        text NOT NULL DEFAULT 'open',
    data          jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT supply_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE,
    -- FK target for supply_offers composite FK
    CONSTRAINT supply_requests_id_scope_uk UNIQUE (tenant_id, workspace_id, id)
);

CREATE TABLE app.supply_offers (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     uuid NOT NULL,
    workspace_id  uuid NOT NULL,
    request_id    uuid NOT NULL,
    supplier      text NOT NULL,
    price         numeric(12, 2) CHECK (price IS NULL OR price >= 0),
    term          text,
    note          text,
    created_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT offers_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT offers_request_fk FOREIGN KEY (tenant_id, workspace_id, request_id)
        REFERENCES app.supply_requests (tenant_id, workspace_id, id) ON DELETE CASCADE
);

CREATE TABLE app.notifications (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     uuid NOT NULL REFERENCES app.tenants(id) ON DELETE CASCADE,
    workspace_id  uuid NOT NULL,
    event_type    text NOT NULL,
    payload       jsonb,
    min_role      text NOT NULL DEFAULT 'viewer'
                  CHECK (min_role IN ('viewer', 'manager', 'admin')),
    read_at       timestamptz,
    created_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT notifications_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE
);
-- UNIQUE below is required as the FK target of notification_recipients.
ALTER TABLE app.notifications
    ADD CONSTRAINT notifications_id_scope_uk UNIQUE (tenant_id, workspace_id, id);
CREATE INDEX notifications_workspace_idx ON app.notifications (workspace_id, created_at);

CREATE TABLE app.notification_recipients (
    notification_id uuid NOT NULL,
    tenant_id       uuid NOT NULL,
    workspace_id    uuid NOT NULL,
    user_id         uuid NOT NULL REFERENCES app.users (id) ON DELETE CASCADE,
    PRIMARY KEY (notification_id, user_id),
    CONSTRAINT notif_rcpt_fk FOREIGN KEY (notification_id, tenant_id, workspace_id)
        REFERENCES app.notifications (id, tenant_id, workspace_id) ON DELETE CASCADE,
    -- v1.4 (OWN-2): the recipient must be a durable member of the tenant the
    -- notification belongs to (composite membership FK; workspace membership
    -- and its ACTIVE status are enforced by the trigger below).
    CONSTRAINT notif_rcpt_tenant_member_fk FOREIGN KEY (tenant_id, user_id)
        REFERENCES app.tenant_memberships (tenant_id, user_id) ON DELETE CASCADE,
    -- v1.4 (OWN-2): workspace membership must exist (any status; the ACTIVE
    -- status requirement is enforced by the trigger below).
    CONSTRAINT notif_rcpt_ws_member_fk FOREIGN KEY (workspace_id, tenant_id, user_id)
        REFERENCES app.workspace_memberships (workspace_id, tenant_id, user_id) ON DELETE CASCADE
);

-- v1.4 (OWN-2): recipient must have an ACTIVE tenant membership AND an ACTIVE
-- workspace membership at write time. Invited/suspended users must NOT
-- receive notifications.
CREATE OR REPLACE FUNCTION app.fn_guard_notification_recipient()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = app, pg_temp
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM app.tenant_memberships tm
     WHERE tm.tenant_id = NEW.tenant_id AND tm.user_id = NEW.user_id
       AND tm.status = 'active'
  ) THEN
    RAISE EXCEPTION 'notification recipient has no active tenant membership'
      USING ERRCODE = '23514';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM app.workspace_memberships wm
     WHERE wm.workspace_id = NEW.workspace_id AND wm.tenant_id = NEW.tenant_id
       AND wm.user_id = NEW.user_id AND wm.status = 'active'
  ) THEN
    RAISE EXCEPTION 'notification recipient has no active workspace membership'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS notification_recipients_member_guard ON app.notification_recipients;
CREATE TRIGGER notification_recipients_member_guard
  BEFORE INSERT OR UPDATE ON app.notification_recipients
  FOR EACH ROW EXECUTE FUNCTION app.fn_guard_notification_recipient();

CREATE TABLE app.workspace_settings (
    workspace_id  uuid PRIMARY KEY,
    tenant_id     uuid NOT NULL,
    profile       jsonb NOT NULL DEFAULT '{}'::jsonb,
    updated_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT wsettings_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE
);

-- ==== VERBATIM v1.5.1 SLICE END ====
