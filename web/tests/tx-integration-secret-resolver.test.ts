import { describe, expect, it, vi } from "vitest";
import {
  resolveIntegrationSecretHandle,
  type IntegrationBindingDescriptor,
  type IntegrationSecretResolverRepository,
  type VerifiedIntegrationScope
} from "@/lib/server/tx/integration-secret-resolver";

const scope: VerifiedIntegrationScope = {
  tenantId: "11111111-1111-4111-8111-111111111111",
  workspaceId: "22222222-2222-4222-8222-222222222222",
  sourceTenantId: "11111111-1111-4111-8111-111111111111",
  sourceWorkspaceId: "w3-workspace-a",
  generationEpoch: 4,
  actorId: "33333333-3333-4333-8333-333333333333",
  principal: "worker",
  tacKeyId: "tac-202701-test-2002"
};
const binding: IntegrationBindingDescriptor = {
  tenantId: scope.tenantId, workspaceId: scope.workspaceId,
  provider: "imap", accountKey: "sales-primary",
  integrationId: "44444444-4444-4444-8444-444444444444",
  bindingId: "55555555-5555-4555-8555-555555555555",
  bindingGeneration: 7, integrationStatus: "enabled", bindingStatus: "enabled",
  catalogActive: true, versionActive: true,
  secretReferenceId: "66666666-6666-4666-8666-666666666666", secretKeyVersion: 3
};

function repository(overrides: Partial<IntegrationSecretResolverRepository> = {}) {
  const repo: IntegrationSecretResolverRepository = {
    resolveBinding: vi.fn(async () => binding),
    issueHandle: vi.fn(async () => ({
      value: "opaque-handle", expiresAt: new Date(Date.now() + 30_000).toISOString(),
      keyVersion: 3, bindingGeneration: 7, audience: "imap-worker"
    })),
    audit: vi.fn(async () => undefined),
    ...overrides
  };
  return repo;
}

describe("TC integration secret resolver fail-closed policy", () => {
  it("issues only an audience-bound short-lived handle for an exact Workspace binding", async () => {
    const repo = repository();
    const result = await resolveIntegrationSecretHandle(repo, {
      scope, provider: "imap", accountKey: "sales-primary", audience: "imap-worker"
    });
    expect(result).toMatchObject({
      bindingId: binding.bindingId, bindingGeneration: 7,
      handle: "opaque-handle", keyVersion: 3, audience: "imap-worker"
    });
    expect(repo.audit).toHaveBeenCalledWith(expect.objectContaining({ decision: "issued" }));
  });

  it.each([
    ["cross-Workspace", { workspaceId: "77777777-7777-4777-8777-777777777777" }],
    ["cross-Tenant", { tenantId: "88888888-8888-4888-8888-888888888888" }]
  ])("denies %s binding", async (_label, mismatch) => {
    const repo = repository({ resolveBinding: vi.fn(async () => ({ ...binding, ...mismatch } as IntegrationBindingDescriptor)) });
    await expect(resolveIntegrationSecretHandle(repo, {
      scope, provider: "imap", accountKey: "sales-primary", audience: "imap-worker"
    })).rejects.toThrow("Integration secret resolution denied");
    expect(repo.issueHandle).not.toHaveBeenCalled();
    expect(repo.audit).toHaveBeenCalledWith(expect.objectContaining({ decision: "denied" }));
  });

  it.each([
    ["disabled parent", { integrationStatus: "disabled" }],
    ["revoked parent", { integrationStatus: "revoked" }],
    ["disabled account", { bindingStatus: "disabled" }],
    ["revoked account", { bindingStatus: "revoked" }],
    ["inactive catalog", { catalogActive: false }],
    ["inactive version", { versionActive: false }],
    ["missing secret ref", { secretReferenceId: null }],
    ["invalid key version", { secretKeyVersion: null }]
  ])("denies %s", async (_label, change) => {
    const repo = repository({ resolveBinding: vi.fn(async () => ({ ...binding, ...change } as IntegrationBindingDescriptor)) });
    await expect(resolveIntegrationSecretHandle(repo, {
      scope, provider: "imap", accountKey: "sales-primary", audience: "imap-worker"
    })).rejects.toThrow("Integration secret resolution denied");
    expect(repo.issueHandle).not.toHaveBeenCalled();
  });


  it("denies malformed opaque binding and secret-reference identifiers before vault access", async () => {
    for (const malformed of [
      { bindingId: "not-a-uuid" },
      { integrationId: "not-a-uuid" },
      { secretReferenceId: "not-a-uuid" }
    ]) {
      const repo = repository({
        resolveBinding: vi.fn(async () => ({ ...binding, ...malformed } as IntegrationBindingDescriptor))
      });
      await expect(resolveIntegrationSecretHandle(repo, {
        scope, provider: "imap", accountKey: "sales-primary", audience: "imap-worker"
      })).rejects.toThrow("Integration secret resolution denied");
      expect(repo.issueHandle).not.toHaveBeenCalled();
      expect(repo.audit).toHaveBeenCalledWith(expect.objectContaining({ decision: "denied" }));
    }
  });

  it("denies stale handle after secret rotation", async () => {
    const repo = repository({
      issueHandle: vi.fn(async () => ({
        value: "old-handle", expiresAt: new Date(Date.now() + 30_000).toISOString(),
        keyVersion: 2, bindingGeneration: 7, audience: "imap-worker"
      }))
    });
    await expect(resolveIntegrationSecretHandle(repo, {
      scope, provider: "imap", accountKey: "sales-primary", audience: "imap-worker"
    })).rejects.toThrow("Integration secret resolution denied");
  });

  it("denies a handle issued against a stale binding generation", async () => {
    const repo = repository({
      issueHandle: vi.fn(async () => ({
        value: "stale-handle", expiresAt: new Date(Date.now() + 30_000).toISOString(),
        keyVersion: 3, bindingGeneration: 6, audience: "imap-worker"
      }))
    });
    await expect(resolveIntegrationSecretHandle(repo, {
      scope, provider: "imap", accountKey: "sales-primary", audience: "imap-worker"
    })).rejects.toThrow("Integration secret resolution denied");
  });

  it("denies an expired handle and an audience mismatch", async () => {
    for (const handle of [
      { value: "expired", expiresAt: new Date(Date.now() - 1_000).toISOString(), keyVersion: 3, bindingGeneration: 7, audience: "imap-worker" },
      { value: "wrong-audience", expiresAt: new Date(Date.now() + 30_000).toISOString(), keyVersion: 3, bindingGeneration: 7, audience: "other-worker" }
    ]) {
      const repo = repository({ issueHandle: vi.fn(async () => handle) });
      await expect(resolveIntegrationSecretHandle(repo, {
        scope, provider: "imap", accountKey: "sales-primary", audience: "imap-worker"
      })).rejects.toThrow("Integration secret resolution denied");
    }
  });

  it("does not issue IMAP credentials to a webhook principal", async () => {
    const repo = repository();
    await expect(resolveIntegrationSecretHandle(repo, {
      scope: { ...scope, principal: "webhook" }, provider: "imap",
      accountKey: "sales-primary", audience: "imap-worker"
    })).rejects.toThrow(/worker principal/);
    expect(repo.resolveBinding).not.toHaveBeenCalled();
  });

  it("audits vault resolution failure and denies the request", async () => {
    const repo = repository({ issueHandle: vi.fn(async () => { throw new Error("vault unavailable"); }) });
    await expect(resolveIntegrationSecretHandle(repo, {
      scope, provider: "imap", accountKey: "sales-primary", audience: "imap-worker"
    })).rejects.toThrow("vault unavailable");
    expect(repo.audit).toHaveBeenCalledWith(expect.objectContaining({ decision: "denied", reason: "vault_resolution_failed" }));
  });

  it("fails closed if the audit write fails", async () => {
    const repo = repository({ audit: vi.fn(async () => { throw new Error("audit unavailable"); }) });
    await expect(resolveIntegrationSecretHandle(repo, {
      scope, provider: "imap", accountKey: "sales-primary", audience: "imap-worker"
    })).rejects.toThrow("audit unavailable");
  });
});
