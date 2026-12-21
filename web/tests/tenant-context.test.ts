import { describe, expect, it } from "vitest";
import {
  TenantContextRequiredError,
  enterTenantWorkspaceContext,
  requireTenantContext,
  runWithTenantWorkspace,
  runWithWorkspace,
  runWithoutWorkspace
} from "@/lib/server/workspaces/context";

const tenantId = "11111111-1111-4111-8111-111111111111";
const workspaceId = "22222222-2222-4222-8222-222222222222";
const userId = "33333333-3333-4333-8333-333333333333";

describe("verified Tenant request context", () => {
  it("fails closed when no request context exists", () => {
    expect(() => requireTenantContext()).toThrow(TenantContextRequiredError);
  });

  it("does not treat a legacy Workspace context as proof of Tenant membership", () => {
    runWithWorkspace("ws-legacy-123", () => {
      expect(() => requireTenantContext()).toThrow(TenantContextRequiredError);
    });
  });

  it("exposes only the server-verified Tenant/Workspace scope inside its async boundary", async () => {
    await runWithTenantWorkspace(
      { tenantId, workspaceId, userId, role: "admin" },
      async () => {
        expect(requireTenantContext()).toMatchObject({ tenantId, workspaceId, userId, role: "admin" });
        await Promise.resolve();
        expect(requireTenantContext().tenantId).toBe(tenantId);
      }
    );
  });

  it("rejects malformed or legacy identifiers before establishing a Tenant scope", () => {
    expect(() => runWithTenantWorkspace(
      { tenantId: "default", workspaceId, userId, role: "admin" },
      () => undefined
    )).toThrow(TenantContextRequiredError);

    expect(() => runWithTenantWorkspace(
      { tenantId, workspaceId: "ws-legacy-123", userId, role: "admin" },
      () => undefined
    )).toThrow(TenantContextRequiredError);
  });

  it("installs a verified Tenant scope only inside the current async request", () => {
    runWithWorkspace("legacy-parent", () => {
      enterTenantWorkspaceContext({ tenantId, workspaceId, userId, role: "manager" });
      expect(requireTenantContext()).toMatchObject({ tenantId, workspaceId, userId, role: "manager" });
    });
    expect(() => requireTenantContext()).toThrow(TenantContextRequiredError);
  });

  it("clears Tenant scope for global registry/audit operations and restores the parent scope", () => {
    runWithTenantWorkspace(
      { tenantId, workspaceId, userId, role: "admin" },
      () => {
        runWithoutWorkspace(() => {
          expect(() => requireTenantContext()).toThrow(TenantContextRequiredError);
        });
        expect(requireTenantContext().tenantId).toBe(tenantId);
      }
    );
  });

  it("does not inherit a parent Tenant scope into an explicitly legacy Workspace scope", () => {
    runWithTenantWorkspace(
      { tenantId, workspaceId, userId, role: "admin" },
      () => {
        expect(requireTenantContext().tenantId).toBe(tenantId);
        runWithWorkspace("default", () => {
          expect(() => requireTenantContext()).toThrow(TenantContextRequiredError);
        });
        expect(requireTenantContext().tenantId).toBe(tenantId);
      }
    );
  });
});
