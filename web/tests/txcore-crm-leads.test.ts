import { describe, expect, it, vi } from "vitest";
import { createCrmLeadCommand, updateCrmLeadCommand, archiveCrmLeadCommand } from "@/lib/server/tx/commands/crm-leads";
import type { TransactionContext } from "@/lib/server/tx/context";
import type { TxHandle } from "@/lib/server/tx/tm";
import type { Lead } from "@/lib/schemas";

const context: TransactionContext = {
  actorId: "11111111-1111-4111-8111-111111111111",
  tenantId: "22222222-2222-4222-8222-222222222222",
  workspaceId: "33333333-3333-4333-8333-333333333333",
  scope: "workspace",
  principal: "user",
  sourceTenantId: "22222222-2222-4222-8222-222222222222",
  sourceWorkspaceId: "legacy-workspace-a",
  sourceGenerationEpoch: 1
};

const lead: Lead = {
  id: "LD-9001",
  name: "Иван Петров",
  channel: "site",
  stageId: "new",
  funnelId: "fn-sales",
  agentId: "ag-sales",
  value: 1200,
  lastActivity: "12:30",
  note: "Заявка с сайта",
  email: "ivan@example.test",
  phone: "+79990000000",
  events: [{ t: "12:30", actor: "human", text: "Создан вручную" }]
};

function fakeTx(rowsBySql: (sql: string, values?: unknown[]) => Record<string, unknown>[] = () => []): {
  tx: TxHandle; calls: Array<{sql:string;values?:unknown[]}>; audits: unknown[]; outbox: unknown[];
} {
  const calls: Array<{sql:string;values?:unknown[]}> = [];
  const audits: unknown[] = [];
  const outbox: unknown[] = [];
  const tx = {
    client: { query: vi.fn(async (sql: string, values?: unknown[]) => {
      calls.push({sql,values});
      return { rows: rowsBySql(sql, values), rowCount: 1 };
    }), release: vi.fn() },
    operationId: "44444444-4444-4444-8444-444444444444",
    audit: vi.fn(async (event: unknown) => { audits.push(event); }),
    outbox: vi.fn(async (event: unknown) => { outbox.push(event); })
  } as unknown as TxHandle;
  return { tx, calls, audits, outbox };
}

describe("Transaction Core CRM lead command specs", () => {
  it("creates a scoped lead, contact, event, audit and outbox atomically inside TX-2", async () => {
    const fake = fakeTx((sql) => {
      if (sql.includes("fn_w3_tc_agent_identity_resolve")) return [{target_agent_id:"77777777-7777-4777-8777-777777777777"}];
      if (sql.includes("INSERT INTO app.contacts")) return [{id:"55555555-5555-4555-8555-555555555555"}];
      return [];
    });
    const spec = createCrmLeadCommand(context, "tac-202701-test-1", "request-create-1", lead);
    const result = await spec.execute(fake.tx);
    expect(result.id).toBe("LD-9001");
    expect(fake.calls.some(c => c.sql.includes("pg_advisory_xact_lock"))).toBe(true);
    expect(fake.calls.some(c => c.sql.includes("INSERT INTO app.contacts"))).toBe(true);
    expect(fake.calls.some(c => c.sql.includes("fn_w3_tc_agent_identity_resolve"))).toBe(true);
    expect(fake.calls.some(c => c.sql.includes("INSERT INTO app.leads"))).toBe(true);
    expect(fake.calls.some(c => c.sql.includes("fn_append_user_lead_events"))).toBe(true);
    expect(fake.audits).toHaveLength(1);
    expect(fake.outbox).toHaveLength(1);
    expect(fake.outbox[0]).toMatchObject({eventType:"crm.lead.created"});
    expect(spec.namespace).toBe("crm.leads.create");
  });

  it("rejects duplicate source IDs instead of overwriting an existing lead", async () => {
    const fake = fakeTx((sql) => sql.includes("SELECT id, data") ? [{id:"55555555-5555-4555-8555-555555555555",data:{}}] : []);
    const spec = createCrmLeadCommand(context, "tac-202701-test-1", "request-create-2", lead);
    await expect(spec.execute(fake.tx)).rejects.toThrow("already exists");
    expect(fake.calls.some(c => c.sql.includes("INSERT INTO app.leads"))).toBe(false);
  });

  it("updates only the requested scoped source lead and emits audit/outbox", async () => {
    const fake = fakeTx((sql) => {
      if (sql.includes("fn_w3_tc_agent_identity_resolve")) return [{target_agent_id:"77777777-7777-4777-8777-777777777777"}];
      if (sql.includes("UPDATE app.contacts")) return [{id:"55555555-5555-4555-8555-555555555555"}];
      if (sql.includes("SELECT id, contact_id, name")) return [{
        id:"55555555-5555-4555-8555-555555555555", contact_id:"55555555-5555-4555-8555-555555555555",
        name:"Иван", channel:"web_widget", stage:"new", funnel_id:"fn-sales", value:1200,
        data:{legacy_id:"LD-9001",stageId:"new",funnelId:"fn-sales",agentId:"ag-sales",events:[],legacyProjection:{version:1,dto:lead}}
      }];
      return [];
    });
    const spec = updateCrmLeadCommand(context, "tac-202701-test-1", "request-update-1", "LD-9001", {name:"Иван Петрович",stageId:"qualified",events:[...lead.events,{t:"13:00",actor:"human",text:"Повторный контакт"}]});
    const result = await spec.execute(fake.tx);
    expect(result.name).toBe("Иван Петрович");
    expect(fake.calls.some(c => c.sql.includes("UPDATE app.contacts"))).toBe(true);
    expect(fake.calls.some(c => c.sql.includes("fn_append_user_lead_events"))).toBe(true);
    expect(fake.calls.some(c => c.sql.includes("UPDATE app.leads") && c.sql.includes("agent_id=$5"))).toBe(true);
    expect(fake.audits).toHaveLength(1);
    expect(fake.outbox).toHaveLength(1);
  });

  it("archives without destructive deletion", async () => {
    const fake = fakeTx((sql) => sql.includes("SELECT id FROM app.leads") ? [{id:"55555555-5555-4555-8555-555555555555"}] : []);
    const spec = archiveCrmLeadCommand(context, "tac-202701-test-1", "request-archive-1", "LD-9001");
    const result = await spec.execute(fake.tx);
    expect(result).toEqual({id:"LD-9001",archived:true});
    expect(fake.calls.some(c => c.sql.includes("jsonb_build_object('deleted_at'"))).toBe(true);
    expect(fake.calls.some(c => /DELETE FROM app\.leads/i.test(c.sql))).toBe(false);
    expect(fake.audits).toHaveLength(1);
    expect(fake.outbox).toHaveLength(1);
  });

  it("creates an import batch under one idempotent command boundary", async () => {
    const { createCrmLeadBatchCommand } = await import("@/lib/server/tx/commands/crm-leads");
    const second = { ...lead, id: "LD-9002", name: "Анна Смирнова", email: "anna@example.test", phone: null };
    const fake = fakeTx((sql, values) => {
      if (sql.includes("fn_w3_tc_agent_identity_resolve")) return [{target_agent_id:"77777777-7777-4777-8777-777777777777"}];
      if (sql.includes("INSERT INTO app.contacts")) return [{id: values?.[4] === "+79990000000" ? "55555555-5555-4555-8555-555555555555" : "66666666-6666-4666-8666-666666666666"}];
      return [];
    });
    const spec = createCrmLeadBatchCommand(context, "tac-202701-test-1", "request-batch-1", [lead, second]);
    const result = await spec.execute(fake.tx);
    expect(result.map((row) => row.id)).toEqual(["LD-9001", "LD-9002"]);
    expect(fake.calls.filter((call) => call.sql.includes("INSERT INTO app.leads"))).toHaveLength(2);
    expect(fake.audits).toHaveLength(2);
    expect(fake.outbox).toHaveLength(2);
    expect(spec.namespace).toBe("crm.leads.batch_create");
  });

});
