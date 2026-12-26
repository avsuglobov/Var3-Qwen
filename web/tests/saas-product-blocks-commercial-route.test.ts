import { beforeEach, describe, expect, it, vi } from "vitest";

const { query, transaction, connect, guardTenantApi, workspaceContext, readJsonBody } = vi.hoisted(() => ({
  query: vi.fn(),
  transaction: vi.fn(),
  connect: vi.fn(),
  guardTenantApi: vi.fn(async () => null),
  workspaceContext: vi.fn(),
  readJsonBody: vi.fn()
}));

vi.mock("@/lib/server/auth", () => ({ guardTenantApi }));
vi.mock("@/lib/server/workspaces/context", () => ({
  workspaceContext,
  runWithWorkspace: vi.fn()
}));
vi.mock("@/lib/server/store", () => ({
  getServerStore: () => ({ driver: { name: "postgres", query, transaction, connect } }),
  errorResponse: vi.fn((error: unknown) => {
    const code=(error as {code?:string})?.code;
    const status=code==="forbidden"?403:code==="conflict"?409:500;
    return Response.json({code:code??"internal"}, {status});
  }),
  readJsonBody
}));

import { GET, POST } from "@/app/api/saas/product-blocks/[block]/route";

describe("SaaS Commercial block read authorization", () => {
  beforeEach(() => {
    query.mockReset();
    query.mockResolvedValue({ rows: [], rowCount: 0 });
    guardTenantApi.mockReset();
    guardTenantApi.mockResolvedValue(null);
    workspaceContext.mockReset();
    readJsonBody.mockReset();
  });

  async function getAs(role: "tenant_admin" | "member") {
    workspaceContext.mockReturnValue({
      tenantId: "tenant-1",
      userId: "user-1",
      workspaceId: "workspace-1",
      tenantRole: role
    });
    const response = await GET(
      new Request("https://example.test/api/saas/product-blocks/commercial"),
      { params: Promise.resolve({ block: "commercial" }) }
    );
    return { response, body: await response.json() as Record<string, unknown> };
  }

  it("returns financial lifecycle records only to Tenant Admin", async () => {
    const { response, body } = await getAs("member");
    expect(response.status).toBe(200);
    for (const key of ["paymentAttempts", "paymentRetryStates", "refundRequests", "cancellations", "invoices"]) {
      expect(body[key]).toEqual([]);
    }
    expect(query.mock.calls.map(([sql]) => String(sql)).join("\n")).not.toMatch(
      /FROM saas_(payment_attempts|payment_retry_state|refund_requests|subscription_cancellations|commercial_invoices)/
    );
    expect(query.mock.calls.map(([sql]) => String(sql)).join("\n")).toContain("accepted_by=$2");
    expect(query.mock.calls.find(([sql]) => String(sql).includes("saas_tenant_legal_acceptances"))?.[1])
      .toEqual(["tenant-1", "user-1"]);
  });

  it("preserves the full Tenant-scoped Commercial projection for Tenant Admin", async () => {
    const { response, body } = await getAs("tenant_admin");
    expect(response.status).toBe(200);
    expect(query.mock.calls.map(([sql]) => String(sql)).join("\n")).toMatch(
      /FROM saas_payment_attempts/
    );
    expect(query.mock.calls.map(([sql]) => String(sql)).join("\n")).toMatch(
      /FROM saas_commercial_invoices/
    );
    expect(query.mock.calls.find(([sql]) => String(sql).includes("saas_tenant_legal_acceptances"))?.[1])
      .toEqual(["tenant-1"]);
    expect(body.paymentAttempts).toEqual([]);
    expect(body.invoices).toEqual([]);
  });
});


describe("SaaS Commercial legal acceptance authorization", () => {
  const digest="a".repeat(64);
  const documentId="00000000-0000-4000-8000-000000000001";
  beforeEach(() => {
    query.mockReset();
    query.mockImplementation(async (sql: string) => {
      if(sql.includes("FROM saas_legal_document_versions")) return {rows:[{
        id:documentId,content_sha256:digest,effective_at:"2026-01-01T00:00:00.000Z",published_at:"2026-01-02T00:00:00.000Z"
      }],rowCount:1};
      if(sql.includes("INSERT INTO saas_tenant_legal_acceptances")) return {rows:[{
        id:"acceptance-1",accepted_by:"admin-1",accepted_at:"2026-12-25T00:00:00.000Z",accepted_sha256:digest
      }],rowCount:1};
      if(sql.includes("SELECT id,accepted_by,accepted_at,accepted_sha256 FROM saas_tenant_legal_acceptances")) return {rows:[{
        id:"acceptance-1",accepted_by:"admin-1",accepted_at:"2026-12-25T00:00:00.000Z",accepted_sha256:digest
      }],rowCount:1};
      return {rows:[],rowCount:0};
    });
    guardTenantApi.mockReset();
    guardTenantApi.mockResolvedValue(null);
    workspaceContext.mockReset();
    readJsonBody.mockReset();
    readJsonBody.mockResolvedValue({action:"accept_legal_document",documentVersionId:documentId,acceptedSha256:digest});
  });

  async function acceptAs(role:"tenant_admin"|"member",userId="admin-1") {
    workspaceContext.mockReturnValue({tenantId:"tenant-1",userId,workspaceId:"workspace-1",tenantRole:role});
    return POST(
      new Request("https://example.test/api/saas/product-blocks/commercial",{method:"POST"}),
      {params:Promise.resolve({block:"commercial"})}
    );
  }

  it("rejects a regular member before reading or writing legal acceptance data",async()=>{
    const response=await acceptAs("member","member-1");
    expect(response.status).toBe(403);
    expect(query).not.toHaveBeenCalled();
  });

  it("returns only the newly inserted Tenant Admin acceptance",async()=>{
    const response=await acceptAs("tenant_admin","admin-1");
    expect(response.status).toBe(201);
    expect(query.mock.calls.some(([sql])=>String(sql).includes("RETURNING id,accepted_by,accepted_at,accepted_sha256"))).toBe(true);
    expect(query.mock.calls.some(([sql])=>String(sql).startsWith("SELECT id,accepted_by,accepted_at,accepted_sha256 FROM saas_tenant_legal_acceptances"))).toBe(false);
    const body=await response.json() as Record<string,unknown>;
    expect(body).toEqual({id:"acceptance-1",accepted_at:"2026-12-25T00:00:00.000Z",accepted_sha256:digest});
    expect(body).not.toHaveProperty("accepted_by");
  });

  it("does not disclose an acceptance created by a different Tenant Admin",async()=>{
    query.mockImplementation(async (sql:string)=>{
      if(sql.includes("FROM saas_legal_document_versions")) return {rows:[{
        id:documentId,content_sha256:digest,effective_at:"2026-01-01T00:00:00.000Z",published_at:"2026-01-02T00:00:00.000Z"
      }],rowCount:1};
      if(sql.includes("INSERT INTO saas_tenant_legal_acceptances")) return {rows:[],rowCount:0};
      if(sql.includes("SELECT id,accepted_by,accepted_at,accepted_sha256 FROM saas_tenant_legal_acceptances")) return {rows:[{
        id:"acceptance-from-other-admin",accepted_by:"other-admin",accepted_at:"2026-12-24T00:00:00.000Z",accepted_sha256:digest
      }],rowCount:1};
      return {rows:[],rowCount:0};
    });
    const response=await acceptAs("tenant_admin","admin-1");
    expect(response.status).toBe(409);
    const body=await response.json() as Record<string,unknown>;
    expect(body.code).toBe("conflict");
    expect(body).not.toHaveProperty("accepted_by");
    expect(body).not.toHaveProperty("id");
  });

  it("replays the existing acceptance only for the same Tenant Admin",async()=>{
    query.mockImplementation(async (sql:string)=>{
      if(sql.includes("FROM saas_legal_document_versions")) return {rows:[{
        id:documentId,content_sha256:digest,effective_at:"2026-01-01T00:00:00.000Z",published_at:"2026-01-02T00:00:00.000Z"
      }],rowCount:1};
      if(sql.includes("INSERT INTO saas_tenant_legal_acceptances")) return {rows:[],rowCount:0};
      if(sql.includes("SELECT id,accepted_by,accepted_at,accepted_sha256 FROM saas_tenant_legal_acceptances")) return {rows:[{
        id:"acceptance-1",accepted_by:"admin-1",accepted_at:"2026-12-25T00:00:00.000Z",accepted_sha256:digest
      }],rowCount:1};
      return {rows:[],rowCount:0};
    });
    const response=await acceptAs("tenant_admin","admin-1");
    expect(response.status).toBe(200);
    const body=await response.json() as Record<string,unknown>;
    expect(body.id).toBe("acceptance-1");
    expect(body).not.toHaveProperty("accepted_by");
  });
});


describe("SaaS Commercial terms acceptance authorization", () => {
  const digest="b".repeat(64);
  const termsId="00000000-0000-4000-8000-000000000002";
  beforeEach(() => {
    query.mockReset();
    query.mockImplementation(async (sql: string) => {
      if(sql.includes("FROM saas_commercial_terms_versions")) return {rows:[{
        id:termsId,terms_sha256:digest,effective_at:"2026-01-01T00:00:00.000Z",published_at:"2026-01-02T00:00:00.000Z"
      }],rowCount:1};
      if(sql.includes("INSERT INTO saas_tenant_commercial_terms_acceptances")) return {rows:[{
        id:"terms-acceptance-1",accepted_by:"admin-1",accepted_at:"2026-12-25T00:00:00.000Z",accepted_sha256:digest
      }],rowCount:1};
      if(sql.includes("SELECT id,accepted_by,accepted_at,accepted_sha256 FROM saas_tenant_commercial_terms_acceptances")) return {rows:[{
        id:"terms-acceptance-1",accepted_by:"admin-1",accepted_at:"2026-12-25T00:00:00.000Z",accepted_sha256:digest
      }],rowCount:1};
      return {rows:[],rowCount:0};
    });
    guardTenantApi.mockReset();
    guardTenantApi.mockResolvedValue(null);
    workspaceContext.mockReset();
    readJsonBody.mockReset();
    readJsonBody.mockResolvedValue({action:"accept_commercial_terms",termsVersionId:termsId,acceptedSha256:digest});
  });

  async function acceptTermsAs(role:"tenant_admin"|"member",userId="admin-1") {
    workspaceContext.mockReturnValue({tenantId:"tenant-1",userId,workspaceId:"workspace-1",tenantRole:role});
    return POST(
      new Request("https://example.test/api/saas/product-blocks/commercial",{method:"POST"}),
      {params:Promise.resolve({block:"commercial"})}
    );
  }

  it("rejects a regular member before reading or writing commercial acceptance data",async()=>{
    const response=await acceptTermsAs("member","member-1");
    expect(response.status).toBe(403);
    expect(query).not.toHaveBeenCalled();
  });

  it("returns only the newly inserted Tenant Admin commercial terms acceptance",async()=>{
    const response=await acceptTermsAs("tenant_admin","admin-1");
    expect(response.status).toBe(201);
    expect(query.mock.calls.some(([sql])=>String(sql).includes("RETURNING id,accepted_by,accepted_at,accepted_sha256"))).toBe(true);
    expect(query.mock.calls.some(([sql])=>String(sql).startsWith("SELECT id,accepted_by,accepted_at,accepted_sha256 FROM saas_tenant_commercial_terms_acceptances"))).toBe(false);
    const body=await response.json() as Record<string,unknown>;
    expect(body).toEqual({id:"terms-acceptance-1",accepted_at:"2026-12-25T00:00:00.000Z",accepted_sha256:digest});
    expect(body).not.toHaveProperty("accepted_by");
  });

  it("does not disclose an acceptance created by a different Tenant Admin",async()=>{
    query.mockImplementation(async (sql:string)=>{
      if(sql.includes("FROM saas_commercial_terms_versions")) return {rows:[{
        id:termsId,terms_sha256:digest,effective_at:"2026-01-01T00:00:00.000Z",published_at:"2026-01-02T00:00:00.000Z"
      }],rowCount:1};
      if(sql.includes("INSERT INTO saas_tenant_commercial_terms_acceptances")) return {rows:[],rowCount:0};
      if(sql.includes("SELECT id,accepted_by,accepted_at,accepted_sha256 FROM saas_tenant_commercial_terms_acceptances")) return {rows:[{
        id:"terms-acceptance-other",accepted_by:"other-admin",accepted_at:"2026-12-24T00:00:00.000Z",accepted_sha256:digest
      }],rowCount:1};
      return {rows:[],rowCount:0};
    });
    const response=await acceptTermsAs("tenant_admin","admin-1");
    expect(response.status).toBe(409);
    const body=await response.json() as Record<string,unknown>;
    expect(body.code).toBe("conflict");
    expect(body).not.toHaveProperty("accepted_by");
    expect(body).not.toHaveProperty("id");
  });

  it("replays the existing acceptance only for the same Tenant Admin",async()=>{
    query.mockImplementation(async (sql:string)=>{
      if(sql.includes("FROM saas_commercial_terms_versions")) return {rows:[{
        id:termsId,terms_sha256:digest,effective_at:"2026-01-01T00:00:00.000Z",published_at:"2026-01-02T00:00:00.000Z"
      }],rowCount:1};
      if(sql.includes("INSERT INTO saas_tenant_commercial_terms_acceptances")) return {rows:[],rowCount:0};
      if(sql.includes("SELECT id,accepted_by,accepted_at,accepted_sha256 FROM saas_tenant_commercial_terms_acceptances")) return {rows:[{
        id:"terms-acceptance-1",accepted_by:"admin-1",accepted_at:"2026-12-25T00:00:00.000Z",accepted_sha256:digest
      }],rowCount:1};
      return {rows:[],rowCount:0};
    });
    const response=await acceptTermsAs("tenant_admin","admin-1");
    expect(response.status).toBe(200);
    const body=await response.json() as Record<string,unknown>;
    expect(body.id).toBe("terms-acceptance-1");
    expect(body).not.toHaveProperty("accepted_by");
  });
});
