import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { query, getBlob, agentsGet, runGateway, workspaceContext, runWithWorkspace, guardTenantApi, readJsonBody } = vi.hoisted(() => ({
  query: vi.fn(),
  getBlob: vi.fn(),
  agentsGet: vi.fn(),
  runGateway: vi.fn(),
  workspaceContext: vi.fn(),
  runWithWorkspace: vi.fn(),
  guardTenantApi: vi.fn(),
  readJsonBody: vi.fn()
}));

vi.mock("@/lib/server/store", () => ({
  getServerStore: () => ({
    driver: { name: "postgres", query, transaction: async (work: (client: { query: typeof query }) => Promise<unknown>) => work({ query }), whenReady: vi.fn(async () => undefined), getBlob },
    api: { agents: { get: agentsGet } },
    readJsonBody,
    errorResponse: (error: unknown) => new Response(String(error), { status: 500 })
  })
}));
vi.mock("@/lib/server/auth", () => ({ guardTenantApi }));
vi.mock("@/lib/server/events/bus", () => ({ emitEvent: vi.fn() }));
vi.mock("@/lib/server/workspaces/context", () => ({ workspaceContext, runWithWorkspace }));
vi.mock("@/lib/server/ai/gateway", () => ({ runGateway }));
vi.mock("@/lib/server/ai/doc-text", () => ({ attachmentTextOf: vi.fn(() => "verified indexed text") }));
vi.mock("@/lib/server/ai/knowledge", () => ({
  collectAgentKnowledge: vi.fn(async () => []),
  rankSourceEntries: vi.fn((_current, entries) => entries),
  SOURCE_ENTRIES_LIMIT: 20
}));
vi.mock("@/lib/server/secrets", () => ({ readWebSearchBlock: vi.fn(() => null) }));
vi.mock("@/lib/stt", () => ({ maskPiiForLlm: (value: string) => value }));

import { aiReply } from "@/lib/server/ai/reply";
import { POST as postAiReply } from "@/app/api/ai/reply/route";

const assistantId = "123e4567-e89b-42d3-a456-426614174000";
const sourceId = "223e4567-e89b-42d3-a456-426614174000";
const digestBytes = Buffer.from("indexed knowledge payload");
const digest = createHash("sha256").update(digestBytes).digest("hex");

function assistant(overrides: Record<string, unknown> = {}) {
  return {
    id: assistantId,
    owner_user_id: "assistant-owner",
    display_name: "Tenant assistant",
    status: "active",
    system_instruction: "Answer safely",
    model_mode: "auto",
    manual_provider: null,
    manual_model: null,
    task_rules: [],
    knowledge_source_ids: [],
    crm_permissions: [],
    assistant_limits: {},
    ...overrides
  };
}
function context(overrides: Record<string, unknown> = {}) {
  return {
    tenantId: "tenant-1",
    userId: "user-1",
    workspaceId: "workspace-1",
    tenantRole: "member",
    role: "admin",
    ...overrides
  };
}
function request(overrides: Partial<Parameters<typeof aiReply>[0]> = {}): Parameters<typeof aiReply>[0] {
  return {
    scope: "dialog",
    agentId: assistantId,
    message: "hello",
    ...overrides
  };
}
function source(overrides: Record<string, unknown> = {}) {
  return {
    id: sourceId,
    tenant_id: "tenant-1",
    status: "active",
    display_name: "Approved source",
    allowed_user_ids: null,
    allowed_assistant_ids: null,
    ...overrides
  };
}
function document(overrides: Record<string, unknown> = {}) {
  return {
    source_id: sourceId,
    document_key: "policy.txt",
    content_sha256: digest,
    storage_ref: "blob-1",
    workspace_id: "workspace-1",
    version: 1,
    display_name: "Approved source",
    ...overrides
  };
}
function setup(rows: Record<string, unknown>[] = [assistant()]) {
  query.mockImplementation(async (sql: string) => {
    if (sql.includes("FROM saas_assistants a INNER JOIN saas_assistant_versions")) return { rows };
    if (sql.includes("FROM saas_knowledge_sources")) return { rows: [source()] };
    if (sql.includes("FROM saas_tenant_workspaces tw")) return { rows: [{ workspace_id: "workspace-1" }] };
    if (sql.includes("FROM saas_knowledge_documents")) return { rows: [document()] };
    throw new Error("Unexpected SQL in AI assistant execution test: " + sql);
  });
  getBlob.mockResolvedValue(digestBytes);
  runWithWorkspace.mockImplementation(async (workspaceId: string, callback: () => unknown) => callback());
  runGateway.mockResolvedValue({
    text: "safe answer",
    provider: "tenant-provider",
    model: "model-1",
    note: "model: model-1",
    usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 },
    fallbackUsed: false,
    latencyMs: 1
  });
}

beforeEach(() => {
  query.mockReset();
  getBlob.mockReset();
  agentsGet.mockReset();
  runGateway.mockReset();
  workspaceContext.mockReset();
  runWithWorkspace.mockReset();
  guardTenantApi.mockReset();
  guardTenantApi.mockResolvedValue(null);
  readJsonBody.mockReset();
  readJsonBody.mockImplementation(async (req: Request) => req.json());
  workspaceContext.mockReturnValue(context());
  agentsGet.mockResolvedValue(null);
  setup();
});

describe("SaaS assistant execution authorization and limits", () => {
  it("authenticates the POST route before parsing the body or resolving an assistant", async () => {
    const denied = Response.json({ code: "unauthorized" }, { status: 401 });
    guardTenantApi.mockResolvedValue(denied);
    const response = await postAiReply(new Request("https://example.test/api/ai/reply", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(request())
    }));
    expect(response.status).toBe(401);
    expect(readJsonBody).not.toHaveBeenCalled();
    expect(query).not.toHaveBeenCalled();
    expect(runGateway).not.toHaveBeenCalled();
  });

  it("fails closed for an assistant UUID absent from the authenticated Tenant and never tries legacy lookup", async () => {
    setup([]);
    await expect(aiReply(request())).rejects.toMatchObject({ code: "forbidden" });
    expect(agentsGet).not.toHaveBeenCalled();
    expect(runGateway).not.toHaveBeenCalled();
    expect(query.mock.calls[0]?.[1]).toEqual(["tenant-1", assistantId]);
  });

  it("requires an authenticated Tenant context before any legacy fallback for a SaaS UUID", async () => {
    workspaceContext.mockReturnValue(null);
    await expect(aiReply(request())).rejects.toMatchObject({ code: "forbidden" });
    expect(agentsGet).not.toHaveBeenCalled();
    expect(runGateway).not.toHaveBeenCalled();
  });

  it("rejects inactive assistants before provider execution", async () => {
    setup([assistant({ status: "draft" })]);
    await expect(aiReply(request())).rejects.toMatchObject({ code: "conflict" });
    expect(runGateway).not.toHaveBeenCalled();
  });

  it("enforces maxInputChars before the provider is called", async () => {
    setup([assistant({ assistant_limits: { maxInputChars: 4 } })]);
    await expect(aiReply(request({ message: "12345" }))).rejects.toMatchObject({ code: "rate_limit" });
    expect(runGateway).not.toHaveBeenCalled();
  });

  it("enforces maxImages and maxAttachments before the provider is called", async () => {
    setup([assistant({ assistant_limits: { maxImages: 0 } })]);
    await expect(aiReply(request({ images: ["data:image/png;base64,AA=="] }))).rejects.toMatchObject({ code: "rate_limit" });
    expect(runGateway).not.toHaveBeenCalled();

    setup([assistant({ assistant_limits: { maxAttachments: 0 } })]);
    await expect(aiReply(request({ attachments: [{ name: "a.txt", text: "text" }] }))).rejects.toMatchObject({ code: "rate_limit" });
    expect(runGateway).not.toHaveBeenCalled();
  });

  it("rejects a knowledge source whose execution-time user allowlist excludes the caller", async () => {
    setup([assistant({ knowledge_source_ids: [sourceId] })]);
    query.mockImplementation(async (sql: string) => {
      if (sql.includes("FROM saas_assistants a INNER JOIN saas_assistant_versions")) return { rows: [assistant({ knowledge_source_ids: [sourceId] })] };
      if (sql.includes("FROM saas_knowledge_sources")) return { rows: [source({ allowed_user_ids: ["another-user"] })] };
      throw new Error("Knowledge documents must not be read after ACL denial");
    });
    await expect(aiReply(request())).rejects.toMatchObject({ code: "forbidden" });
    expect(query.mock.calls.some(([sql]) => String(sql).includes("FROM saas_knowledge_documents"))).toBe(false);
    expect(getBlob).not.toHaveBeenCalled();
    expect(runGateway).not.toHaveBeenCalled();
  });

  it("rejects a knowledge source whose execution-time assistant allowlist excludes this assistant", async () => {
    setup([assistant({ knowledge_source_ids: [sourceId] })]);
    query.mockImplementation(async (sql: string) => {
      if (sql.includes("FROM saas_assistants a INNER JOIN saas_assistant_versions")) return { rows: [assistant({ knowledge_source_ids: [sourceId] })] };
      if (sql.includes("FROM saas_knowledge_sources")) return { rows: [source({ allowed_assistant_ids: ["another-assistant"] })] };
      throw new Error("Knowledge documents must not be read after ACL denial");
    });
    await expect(aiReply(request())).rejects.toMatchObject({ code: "forbidden" });
    expect(getBlob).not.toHaveBeenCalled();
    expect(runGateway).not.toHaveBeenCalled();
  });

  it("requires active source state and approved indexed content before provider execution", async () => {
    setup([assistant({ knowledge_source_ids: [sourceId] })]);
    query.mockImplementation(async (sql: string) => {
      if (sql.includes("FROM saas_assistants a INNER JOIN saas_assistant_versions")) return { rows: [assistant({ knowledge_source_ids: [sourceId] })] };
      if (sql.includes("FROM saas_knowledge_sources")) return { rows: [source({ status: "disabled" })] };
      throw new Error("Knowledge documents must not be read for a disabled source");
    });
    await expect(aiReply(request())).rejects.toMatchObject({ code: "forbidden" });
    expect(runGateway).not.toHaveBeenCalled();

    setup([assistant({ knowledge_source_ids: [sourceId] })]);
    query.mockImplementation(async (sql: string) => {
      if (sql.includes("FROM saas_assistants a INNER JOIN saas_assistant_versions")) return { rows: [assistant({ knowledge_source_ids: [sourceId] })] };
      if (sql.includes("FROM saas_knowledge_sources")) return { rows: [source()] };
      if (sql.includes("FROM saas_tenant_workspaces tw")) return { rows: [{ workspace_id: "workspace-1" }] };
      if (sql.includes("FROM saas_knowledge_documents")) return { rows: [] };
      throw new Error("Unexpected SQL");
    });
    await expect(aiReply(request())).rejects.toMatchObject({ code: "unavailable" });
    expect(runGateway).not.toHaveBeenCalled();
  });

  it("enforces current Workspace scope for members and verifies the indexed blob digest", async () => {
    setup([assistant({ knowledge_source_ids: [sourceId] })]);
    query.mockImplementation(async (sql: string) => {
      if (sql.includes("FROM saas_assistants a INNER JOIN saas_assistant_versions")) return { rows: [assistant({ knowledge_source_ids: [sourceId] })] };
      if (sql.includes("FROM saas_knowledge_sources")) return { rows: [source()] };
      if (sql.includes("FROM saas_tenant_workspaces tw")) return { rows: [{ workspace_id: "workspace-1" }] };
      if (sql.includes("FROM saas_knowledge_documents")) return { rows: [document({ workspace_id: "workspace-2" })] };
      throw new Error("Unexpected SQL");
    });
    await expect(aiReply(request())).rejects.toMatchObject({ code: "forbidden" });
    expect(getBlob).not.toHaveBeenCalled();
    expect(runGateway).not.toHaveBeenCalled();

    setup([assistant({ knowledge_source_ids: [sourceId] })]);
    getBlob.mockResolvedValue(Buffer.from("tampered payload"));
    await expect(aiReply(request())).rejects.toMatchObject({ code: "unavailable" });
    expect(runGateway).not.toHaveBeenCalled();
  });


  it("treats a source omitted by the Tenant-scoped source query as an authorization failure", async () => {
    setup([assistant({ knowledge_source_ids: [sourceId] })]);
    query.mockImplementation(async (sql: string) => {
      if (sql.includes("FROM saas_assistants a INNER JOIN saas_assistant_versions")) return { rows: [assistant({ knowledge_source_ids: [sourceId] })] };
      if (sql.includes("FROM saas_knowledge_sources")) return { rows: [] };
      throw new Error("A source absent from the current Tenant must not reach document lookup");
    });
    await expect(aiReply(request())).rejects.toMatchObject({ code: "forbidden" });
    expect(query.mock.calls[1]?.[1]).toEqual(["tenant-1", [sourceId]]);
    expect(getBlob).not.toHaveBeenCalled();
    expect(runGateway).not.toHaveBeenCalled();
  });

  it("loads verified source text only after all execution-time access checks pass", async () => {
    setup([assistant({ knowledge_source_ids: [sourceId] })]);
    await expect(aiReply(request())).resolves.toMatchObject({ text: "safe answer" });
    expect(getBlob).toHaveBeenCalledWith("blob-1");
    expect(runWithWorkspace).toHaveBeenCalledWith("workspace-1", expect.any(Function), expect.objectContaining({
      userId: "user-1",
      tenantId: "tenant-1",
      tenantRole: "member"
    }));
    const sourceDocumentQuery = query.mock.calls.find(([sql]) => String(sql).includes("FROM saas_knowledge_documents"));
    expect(sourceDocumentQuery?.[0]).toContain("tw.mapping_state='approved'");
    expect(sourceDocumentQuery?.[0]).toContain("d.status='indexed'");
    const messages = runGateway.mock.calls[0]?.[0] as Array<{ role: string; content: string }>;
    expect(messages[0]?.content).toContain("verified indexed text");
    expect(runGateway).toHaveBeenCalledTimes(1);
  });

  it("passes only the selected Tenant task-rule provider/model into the shared gateway", async () => {
    setup([assistant({ task_rules: [{ task: "writing", provider: "tenant-provider-id", model: "tenant-model" }] })]);
    await expect(aiReply(request({ task: "writing" }))).resolves.toMatchObject({ text: "safe answer" });
    expect(runGateway).toHaveBeenCalledTimes(1);
    expect(runGateway.mock.calls[0]?.[1]).toMatchObject({
      preferredProviderId: "tenant-provider-id",
      preferredModel: "tenant-model"
    });
  });

  it("unconditionally blocks every CRM-class task for empty and populated permission references", async () => {
    const crmTasks = ["crm_analysis", "crm_enrichment", "company_analytics", "workflow_automation"] as const;
    for (const task of crmTasks) {
      for (const permissions of [[], ["leads.view"]]) {
        setup([assistant({ crm_permissions: permissions })]);
        await expect(aiReply(request({ task }))).rejects.toMatchObject({ code: "forbidden" });
        expect(runGateway).not.toHaveBeenCalled();
      }
    }

    workspaceContext.mockReturnValue(context({ role: "viewer" }));
    for (const task of crmTasks) {
      setup([assistant({ crm_permissions: [] })]);
      await expect(aiReply(request({ task }))).rejects.toMatchObject({ code: "forbidden" });
      expect(runGateway).not.toHaveBeenCalled();
    }
  });

  it("rejects CRM-class tasks before loading assistant knowledge sources", async () => {
    setup([assistant({ knowledge_source_ids: [sourceId], crm_permissions: [] })]);
    await expect(aiReply(request({ task: "crm_analysis" }))).rejects.toMatchObject({ code: "forbidden" });
    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0]?.[0]).toContain("FROM saas_assistants a INNER JOIN saas_assistant_versions");
    expect(getBlob).not.toHaveBeenCalled();
    expect(runGateway).not.toHaveBeenCalled();
  });

  it("uses a PostgreSQL transaction to hold assistant/source authorization locks through knowledge loading", async () => {
    setup([assistant({ knowledge_source_ids: [sourceId] })]);
    const sqlCalls: string[] = [];
    query.mockImplementation(async (sql: string) => {
      sqlCalls.push(sql);
      if (sql.includes("FROM saas_assistants a INNER JOIN saas_assistant_versions")) return { rows: [assistant({ knowledge_source_ids: [sourceId] })] };
      if (sql.includes("FROM saas_knowledge_sources")) return { rows: [source()] };
      if (sql.includes("FROM saas_tenant_workspaces")) return { rows: [] };
      if (sql.includes("FROM saas_knowledge_documents")) return { rows: [document()] };
      throw new Error("Unexpected SQL: " + sql);
    });
    await aiReply(request());
    expect(sqlCalls[0]).toContain("FOR SHARE OF a");
    expect(sqlCalls.some(sql => sql.includes("FROM saas_knowledge_sources") && sql.endsWith("FOR SHARE"))).toBe(true);
    expect(sqlCalls.some(sql => sql.includes("FROM saas_tenant_workspaces") && sql.includes("FOR SHARE OF tw"))).toBe(true);
    expect(runGateway).toHaveBeenCalledTimes(1);
  });

  it("fails closed on legacy task rules with unenforced cost or quality controls", async () => {
    setup([assistant({ task_rules: [{ task: "writing", provider: "tenant-provider-id", model: "tenant-model", maxCostMinor: 500 }] })]);
    await expect(aiReply(request({ task: "writing" }))).rejects.toMatchObject({ code: "unavailable" });
    expect(runGateway).not.toHaveBeenCalled();

    setup([assistant({ task_rules: [{ task: "writing", quality: "quality" }] })]);
    await expect(aiReply(request({ task: "writing" }))).rejects.toMatchObject({ code: "unavailable" });
    expect(runGateway).not.toHaveBeenCalled();
  });

  it("fails closed on stored assistant limits outside the three enforced keys", async () => {
    setup([assistant({ assistant_limits: { maxRequestsPerDay: 10 } })]);
    await expect(aiReply(request())).rejects.toMatchObject({ code: "unavailable" });
    expect(runGateway).not.toHaveBeenCalled();
  });

  it("allows another Tenant member to execute a published Tenant-shared assistant", async () => {
    await expect(aiReply(request())).resolves.toMatchObject({ text: "safe answer" });
    expect(runGateway).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0]?.[0]).toContain("WHERE a.tenant_id=$1 AND a.id=$2");
    expect(query.mock.calls[0]?.[1]).toEqual(["tenant-1", assistantId]);
  });
});
