import { describe, expect, it, vi } from "vitest";
import { claimCommunicationsOutboxCommand, acknowledgeCommunicationsOutboxCommand, failCommunicationsOutboxCommand } from "@/lib/server/tx/commands/outbox";
import type { WorkerTransactionContext } from "@/lib/server/tx/context";
import type { TxHandle } from "@/lib/server/tx/tm";

const context: WorkerTransactionContext = {
  actorId:"11111111-1111-4111-8111-111111111111",
  tenantId:"22222222-2222-4222-8222-222222222222",
  workspaceId:"33333333-3333-4333-8333-333333333333",
  scope:"workspace", principal:"worker", tacKeyId:"tac-202701-test-2001",
  sourceTenantId:"44444444-4444-4444-8444-444444444444",
  sourceWorkspaceId:"legacy-workspace-a", sourceGenerationEpoch:1
};

describe("Transaction Core communications outbox claims", () => {
  it("reclaims expired leases with a new fencing token using SKIP LOCKED", async () => {
    const calls: Array<{sql:string;values?:unknown[]}> = [];
    const tx = {
      client: { query: vi.fn(async (sql:string, values?:unknown[]) => {
        calls.push({sql,values});
        if (sql.includes("WITH picked")) return { rows:[{
          id:"55555555-5555-4555-8555-555555555555",
          event_type:"communications.message.delivery.requested",
          payload:{messageId:"66666666-6666-4666-8666-666666666666"},
          claim_token:"77777777-7777-4777-8777-777777777777", attempts:2, max_attempts:20
        }], rowCount:1 };
        return {rows:[],rowCount:0};
      }), release:vi.fn() },
      operationId:"88888888-8888-4888-8888-888888888888",
      audit:vi.fn(), outbox:vi.fn()
    } as unknown as TxHandle;
    const spec = claimCommunicationsOutboxCommand(context,"tac-202701-test-2001",
      "outbox-claim-test-1","worker-node-1",5);
    const result = await spec.execute(tx);
    expect(result.claims).toHaveLength(1);
    expect(result.claims[0].claimToken).toBe("77777777-7777-4777-8777-777777777777");
    const claim = calls.find(c => c.sql.includes("WITH picked"))!;
    expect(claim.sql).toContain("FOR UPDATE SKIP LOCKED");
    expect(claim.sql).toContain("lease_until < now()");
    expect(claim.sql).toContain("gen_random_uuid()");
    expect(claim.values).toEqual([context.tenantId,context.workspaceId,"worker-node-1",5]);
  });

  it("fails closed outside a trusted worker Workspace context", () => {
    expect(() => claimCommunicationsOutboxCommand(
      {...context,principal:"webhook"},"tac-202701-test-2001","outbox-claim-test-2","worker-node-1"
    )).toThrow("trusted Workspace worker TAC");
    expect(() => claimCommunicationsOutboxCommand(
      context,"tac-202701-test-2001","outbox-claim-test-3","worker node",10
    )).toThrow("Invalid outbox worker identity");
  });
});


describe("Transaction Core communications outbox lease completion", () => {
  const eventId = "55555555-5555-4555-8555-555555555555";
  const token = "77777777-7777-4777-8777-777777777777";

  function txReturning(rows: Array<Record<string, unknown>>) {
    const query = vi.fn(async (_sql: string, _values?: unknown[]) => ({ rows, rowCount: rows.length }));
    return { tx: {
      client: { query, release: vi.fn() },
      operationId: "88888888-8888-4888-8888-888888888888",
      audit: vi.fn(), outbox: vi.fn()
    } as unknown as TxHandle, query, audit: vi.fn() };
  }

  it("acknowledges only the currently owned claim token", async () => {
    const {tx,query} = txReturning([{id:eventId}]);
    const spec = acknowledgeCommunicationsOutboxCommand(
      context,"tac-202701-test-2001","outbox-ack-1",eventId,token
    );
    await expect(spec.execute(tx)).resolves.toEqual({delivered:true});
    expect(query.mock.calls[0][0]).toContain("status='delivering' AND claim_token=$4");
    expect(query.mock.calls[0][0]).toContain("status='delivered'");
  });

  it("rejects stale acknowledgements when the lease token no longer matches", async () => {
    const {tx} = txReturning([]);
    const spec = acknowledgeCommunicationsOutboxCommand(
      context,"tac-202701-test-2001","outbox-ack-stale",eventId,token
    );
    await expect(spec.execute(tx)).rejects.toThrow("lease was lost or superseded");
  });

  it("schedules bounded exponential retry and rejects stale failure reports", async () => {
    const {tx,query} = txReturning([{status:"failed"}]);
    const spec = failCommunicationsOutboxCommand(
      context,"tac-202701-test-2001","outbox-fail-1",eventId,token,"PROVIDER_TIMEOUT"
    );
    await expect(spec.execute(tx)).resolves.toEqual({status:"failed"});
    expect(query.mock.calls[0][0]).toContain("make_interval");
    expect(query.mock.calls[0][0]).toContain("attempts >= max_attempts");
    expect(query.mock.calls[0][1]).toEqual([eventId,context.tenantId,context.workspaceId,token,"PROVIDER_TIMEOUT"]);
    const {tx:stale} = txReturning([]);
    await expect(failCommunicationsOutboxCommand(
      context,"tac-202701-test-2001","outbox-fail-stale",eventId,token,"PROVIDER_TIMEOUT"
    ).execute(stale)).rejects.toThrow("lease was lost or superseded");
  });

  it("rejects raw or unbounded provider error text", () => {
    expect(() => failCommunicationsOutboxCommand(
      context,"tac-202701-test-2001","outbox-fail-invalid",eventId,token,"timeout: secret=abc"
    )).toThrow("bounded non-secret identifier");
  });
});
