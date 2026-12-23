import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSession, createUser, guardPlatformOperatorApi, guardTenantApi } from "@/lib/server/auth";
import { readAuthBlock, writeAuthBlock } from "@/lib/server/secrets";
import { generateApiKey, guardV1, hashApiKey } from "@/lib/server/api-keys";
import { workspaceContext } from "@/lib/server/workspaces/context";

const tenantStore = vi.hoisted(() => ({
  resolveRuntimeTenantRequestContext: vi.fn(),
  hasRuntimePlatformOperatorGrant: vi.fn()
}));

vi.mock("@/lib/server/tenant-context-store", () => tenantStore);

let dataDir = "";
let cookie = "";

beforeEach(() => {
  dataDir = mkdtempSync(path.join(os.tmpdir(), "aiws-tenant-guard-"));
  process.env.AIWS_DATA_DIR = dataDir;
  const base = { users: [], sessions: [], fails: [], apiKeys: [], audit: [] };
  const created = createUser(base, "tenantadmin", "Password123", "admin");
  const token = createSession(created.auth, created.user.id, "ws-client-1");
  cookie = `aiws_session=${token}`;
  tenantStore.resolveRuntimeTenantRequestContext.mockReset();
  tenantStore.hasRuntimePlatformOperatorGrant.mockReset();
});

afterEach(() => {
  rmSync(dataDir, { recursive: true, force: true });
  delete process.env.AIWS_DATA_DIR;
});

const request = (method = "GET"): Request =>
  new Request("http://localhost/api/tenant-data", { method, headers: { cookie } });

describe("W-3.1 runtime Tenant authorization guards", () => {
  it("uses durable Tenant membership and installs the resolved Tenant/Workspace context", async () => {
    tenantStore.resolveRuntimeTenantRequestContext.mockResolvedValue({
      userId: readAuthBlock()!.users[0].id,
      tenantId: "00000000-0000-4000-8000-000000000001",
      workspaceId: "ws-client-1",
      tenantRole: "tenant_admin",
      workspaceRole: "admin"
    });
    await expect(guardTenantApi(request())).resolves.toBeNull();
    expect(tenantStore.resolveRuntimeTenantRequestContext).toHaveBeenCalledWith(
      readAuthBlock()!.users[0].id,
      "ws-client-1"
    );
    expect(workspaceContext()).toMatchObject({
      workspaceId: "ws-client-1",
      tenantId: "00000000-0000-4000-8000-000000000001",
      tenantRole: "tenant_admin",
      role: "admin"
    });
  });

  it("denies missing Tenant mapping/membership and never falls back to the global account role", async () => {
    tenantStore.resolveRuntimeTenantRequestContext.mockResolvedValue(null);
    const denied = await guardTenantApi(request());
    expect(denied?.status).toBe(403);
  });

  it("fails closed with 503 when durable authorization storage is unavailable", async () => {
    tenantStore.resolveRuntimeTenantRequestContext.mockRejectedValue(new Error("database unavailable"));
    const denied = await guardTenantApi(request());
    expect(denied?.status).toBe(503);
  });

  it("enforces Workspace role after resolving Tenant membership", async () => {
    tenantStore.resolveRuntimeTenantRequestContext.mockResolvedValue({
      userId: readAuthBlock()!.users[0].id,
      tenantId: "00000000-0000-4000-8000-000000000001",
      workspaceId: "ws-client-1",
      tenantRole: "member",
      workspaceRole: "viewer"
    });
    const denied = await guardTenantApi(request("POST"));
    expect(denied?.status).toBe(403);
  });

  it("does not grant platform operator access from Tenant Admin/global admin role", async () => {
    tenantStore.hasRuntimePlatformOperatorGrant.mockResolvedValue(false);
    const denied = await guardPlatformOperatorApi(request());
    expect(denied?.status).toBe(403);
  });

  it("allows platform control-plane access only after a separate active operator grant", async () => {
    tenantStore.hasRuntimePlatformOperatorGrant.mockResolvedValue(true);
    await expect(guardPlatformOperatorApi(request())).resolves.toBeNull();
    expect(tenantStore.hasRuntimePlatformOperatorGrant).toHaveBeenCalledWith(readAuthBlock()!.users[0].id);
  });

  it("requires API keys to name a Workspace and pass the same durable Tenant resolver", async () => {
    const raw = generateApiKey();
    const auth = readAuthBlock()!;
    writeAuthBlock({
      ...auth,
      apiKeys: [{
        id: "key-1",
        name: "integration",
        userId: auth.users[0].id,
        keyHash: hashApiKey(raw),
        prefix: raw.slice(0, 9),
        createdAt: Date.now(),
        enabled: true,
        workspaceId: "ws-client-1"
      }]
    });
    tenantStore.resolveRuntimeTenantRequestContext.mockResolvedValue(null);
    const result = await guardV1(new Request("http://localhost/api/v1/leads", {
      headers: { "x-api-key": raw }
    }), "/api/v1/leads");
    expect(result).toBeInstanceOf(Response);
    expect((result as Response).status).toBe(403);
    expect(tenantStore.resolveRuntimeTenantRequestContext).toHaveBeenCalledWith(auth.users[0].id, "ws-client-1");
  });

  it("installs the durable Tenant context for a valid explicitly bound API key", async () => {
    const raw = generateApiKey();
    const auth = readAuthBlock()!;
    writeAuthBlock({
      ...auth,
      apiKeys: [{
        id: "key-valid",
        name: "integration",
        userId: auth.users[0].id,
        keyHash: hashApiKey(raw),
        prefix: raw.slice(0, 9),
        createdAt: Date.now(),
        enabled: true,
        workspaceId: "ws-client-1"
      }]
    });
    tenantStore.resolveRuntimeTenantRequestContext.mockResolvedValue({
      userId: auth.users[0].id,
      tenantId: "00000000-0000-4000-8000-000000000001",
      workspaceId: "ws-client-1",
      tenantRole: "tenant_admin",
      workspaceRole: "admin"
    });
    const result = await guardV1(new Request("http://localhost/api/v1/leads", {
      headers: { "x-api-key": raw }
    }), "/api/v1/leads");
    expect(result).not.toBeInstanceOf(Response);
    expect(result).toMatchObject({
      userId: auth.users[0].id,
      workspaceId: "ws-client-1",
      tenantId: "00000000-0000-4000-8000-000000000001",
      tenantRole: "tenant_admin",
      role: "admin"
    });
    expect(workspaceContext()).toMatchObject({
      workspaceId: "ws-client-1",
      tenantId: "00000000-0000-4000-8000-000000000001",
      tenantRole: "tenant_admin",
      role: "admin"
    });
    expect(tenantStore.resolveRuntimeTenantRequestContext).toHaveBeenCalledWith(auth.users[0].id, "ws-client-1");
  });

  it("never falls back to the owner's first Workspace or shared default for an unbound API key", async () => {
    const raw = generateApiKey();
    const auth = readAuthBlock()!;
    writeAuthBlock({
      ...auth,
      apiKeys: [{
        id: "key-2",
        name: "unbound",
        userId: auth.users[0].id,
        keyHash: hashApiKey(raw),
        prefix: raw.slice(0, 9),
        createdAt: Date.now(),
        enabled: true
      }]
    });
    const result = await guardV1(new Request("http://localhost/api/v1/leads", {
      headers: { "x-api-key": raw }
    }), "/api/v1/leads");
    expect(result).toBeInstanceOf(Response);
    expect((result as Response).status).toBe(403);
    expect(tenantStore.resolveRuntimeTenantRequestContext).not.toHaveBeenCalled();
  });
});
