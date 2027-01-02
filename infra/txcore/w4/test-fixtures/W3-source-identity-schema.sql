-- Test-only W-3.1 source identity schema for the disposable TXCORE acceptance database.
-- This is intentionally not a production migration. It mirrors the W-3.1 relations
-- needed by TC-W4-004 and the integration tests; web migratePostgres() completes
-- the idempotent application schema during the test suite.

CREATE TABLE IF NOT EXISTS public.workspaces (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  plan TEXT NOT NULL DEFAULT 'free',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.workspace_members (
  workspace_id TEXT NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'manager', 'viewer')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.saas_tenants (
  id UUID PRIMARY KEY,
  name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'active', 'suspended', 'closed')),
  generation_epoch BIGINT NOT NULL DEFAULT 1 CHECK (generation_epoch > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  closed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.saas_tenant_workspaces (
  workspace_id TEXT PRIMARY KEY REFERENCES public.workspaces(id) ON DELETE RESTRICT,
  tenant_id UUID NOT NULL REFERENCES public.saas_tenants(id) ON DELETE RESTRICT,
  mapping_state TEXT NOT NULL CHECK (mapping_state IN ('pending_review', 'approved')),
  approved_at TIMESTAMPTZ,
  approved_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (
    (mapping_state = 'pending_review' AND approved_at IS NULL AND approved_by IS NULL)
    OR
    (mapping_state = 'approved' AND approved_at IS NOT NULL AND approved_by IS NOT NULL)
  )
);

CREATE TABLE IF NOT EXISTS public.saas_tenant_memberships (
  tenant_id UUID NOT NULL REFERENCES public.saas_tenants(id) ON DELETE RESTRICT,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('tenant_admin', 'member')),
  status TEXT NOT NULL CHECK (status IN ('active', 'suspended', 'revoked')),
  version BIGINT NOT NULL DEFAULT 1 CHECK (version > 0),
  scope_generation_epoch BIGINT NOT NULL DEFAULT 1 CHECK (scope_generation_epoch > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at TIMESTAMPTZ,
  PRIMARY KEY (tenant_id, user_id),
  CHECK ((status = 'revoked' AND revoked_at IS NOT NULL) OR (status <> 'revoked' AND revoked_at IS NULL))
);
