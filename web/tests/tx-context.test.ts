import { describe, expect, it } from "vitest";
import {
  assertTransactionContext,
  transactionContextFromTenantAuthorization,
  type TransactionContext
} from "@/lib/server/tx/context";
import type { TenantRequestContext } from "@/lib/server/tenant-context";

const valid: TenantRequestContext = {
  userId: "33333333-3333-4333-8333-333333333333",
  tenantId: "11111111-1111-4111-8111-111111111111",
  workspaceId: "22222222-2222-4222-8222-222222222222",
  tenantRole: "tenant_admin",
  workspaceRole: "admin",
  scopeGenerationEpoch: 1
};

describe("W-3 → TC identity bridge", () => {
  it("converts only the server-resolved W-3 authorization tuple", () => {
    expect(transactionContextFromTenantAuthorization(valid)).toEqual({
      actorId: valid.userId,
      tenantId: valid.tenantId,
      workspaceId: valid.workspaceId,
      scope: "workspace",
      principal: "user"
    });
  });

  it.each([
    ["actor", { ...valid, userId: "legacy-user-42" }],
    ["Tenant", { ...valid, tenantId: "tenant-text-id" }],
    ["Workspace", { ...valid, workspaceId: "legacy-workspace" }]
  ])("rejects a non-UUID %s identifier without guessing a mapping", (_label, context) => {
    expect(() => transactionContextFromTenantAuthorization(context)).toThrow(/owner-approved identity mapping is required/);
  });

  it("rejects unknown Tenant roles", () => {
    expect(() => transactionContextFromTenantAuthorization({
      ...valid,
      tenantRole: "platform_admin"
    } as unknown as TenantRequestContext)).toThrow(/successful W-3.1 Tenant and Workspace authorization/);
  });

  it("rejects unknown Workspace roles", () => {
    expect(() => transactionContextFromTenantAuthorization({
      ...valid,
      workspaceRole: "owner"
    } as unknown as TenantRequestContext)).toThrow(/successful W-3.1 Tenant and Workspace authorization/);
  });

  it("requires Workspace scope and canonical UUIDs at the command boundary", () => {
    const context = transactionContextFromTenantAuthorization(valid);
    expect(() => assertTransactionContext(context)).not.toThrow();
    expect(() => assertTransactionContext({
      ...context,
      scope: "tenant"
    } as TransactionContext)).toThrow(/Business commands require Workspace scope/);
    expect(() => assertTransactionContext({
      ...context,
      actorId: "legacy-user"
    } as TransactionContext)).toThrow(/canonical UUID-compatible identifiers/);
  });
});
