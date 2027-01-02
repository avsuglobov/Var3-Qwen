import { ApiError } from "@/lib/api/types";
import type { Lead } from "@/lib/schemas";
import { resolveTransactionContextFromRequest, resolveTransactionContextFromTenantAuthorization } from "./context";
import type { TenantRequestContext } from "../tenant-context";
import { issueTacAssertion } from "../tac/issuer";
import { releaseTacClient } from "../tac/pool-hygiene";
import { executeCommand, type CommandResult } from "./tm";
import { getTransactionPool } from "./pool";
import { parseTcLegacyLeadProjection } from "./legacy-inbound-projection";
import { archiveCrmLeadCommand, createCrmLeadBatchCommand, createCrmLeadCommand, updateCrmLeadCommand, type CrmLeadPatch } from "./commands/crm-leads";

function tacKeyId(): string {
  const value = process.env.AIWS_TXCORE_TAC_KEY_ID;
  if (!value) throw new ApiError("unavailable", "Transaction Core TAC key ID is not configured");
  return value;
}
function idempotencyKey(req: Request): string {
  const value = req.headers.get("idempotency-key")?.trim();
  if (!value) throw new ApiError("validation", "Для CRM mutation требуется заголовок Idempotency-Key");
  return value;
}

async function commandContext(req: Request) {
  return resolveTransactionContextFromRequest(req);
}

export async function createLeadViaTransactionCore(req: Request, input: Lead): Promise<CommandResult<Lead>> {
  const context = await commandContext(req);
  return executeCommand(await getTransactionPool(), createCrmLeadCommand(context, tacKeyId(), idempotencyKey(req), input));
}

export async function createLeadViaTransactionCoreForTenant(auth: TenantRequestContext, key: string, input: Lead): Promise<CommandResult<Lead>> {
  const context = await resolveTransactionContextFromTenantAuthorization(auth);
  return executeCommand(await getTransactionPool(), createCrmLeadCommand(context, tacKeyId(), key, input));
}
export async function updateLeadViaTransactionCore(req: Request, sourceId: string, patch: CrmLeadPatch): Promise<CommandResult<Lead>> {
  const context = await commandContext(req);
  return executeCommand(await getTransactionPool(), updateCrmLeadCommand(context, tacKeyId(), idempotencyKey(req), sourceId, patch));
}
export async function archiveLeadViaTransactionCore(req: Request, sourceId: string): Promise<CommandResult<{ id: string; archived: true }>> {
  const context = await commandContext(req);
  return executeCommand(await getTransactionPool(), archiveCrmLeadCommand(context, tacKeyId(), idempotencyKey(req), sourceId));
}
export async function createLeadBatchViaTransactionCore(req: Request, inputs: Lead[]): Promise<CommandResult<Lead[]>> {
  const context = await commandContext(req);
  return executeCommand(await getTransactionPool(), createCrmLeadBatchCommand(context, tacKeyId(), idempotencyKey(req), inputs));
}

/** TC reader establishes a fresh user TAC in a short read-only transaction; RLS is authoritative. */
export async function readLeadsViaTransactionCore(req: Request, sourceId?: string): Promise<Lead[]> {
  return readLeadsWithContext(await commandContext(req), sourceId);
}

export async function readLeadsViaTransactionCoreForTenant(auth: TenantRequestContext, sourceId?: string): Promise<Lead[]> {
  return readLeadsWithContext(await resolveTransactionContextFromTenantAuthorization(auth), sourceId);
}

async function readLeadsWithContext(context: Awaited<ReturnType<typeof commandContext>>, sourceId?: string): Promise<Lead[]> {
  const assertion = issueTacAssertion(context, tacKeyId());
  const pool = await getTransactionPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL statement_timeout = '5s'");
    await client.query(
      "SELECT app.fn_actor_establish($1,$2,$3,$4,$5,$6,$7,$8)",
      [assertion.keyId, assertion.nonce, assertion.until, assertion.actorId, assertion.tenantId,
       assertion.workspaceId, assertion.scope, assertion.signature]
    );
    const actor = await client.query("SELECT app.fn_session_actor_type() AS actor_type");
    if (actor.rows[0]?.actor_type !== "user") throw new ApiError("forbidden", "CRM read requires a user TAC principal");
    const result = await client.query(
      `SELECT data FROM app.leads
        WHERE tenant_id=$1 AND workspace_id=$2 AND data->>'deleted_at' IS NULL
          AND ($3::text IS NULL OR data->>'legacy_id'=$3)
        ORDER BY updated_at DESC, id`,
      [context.tenantId, context.workspaceId, sourceId ?? null]
    );
    await client.query("COMMIT");
    return result.rows.map((row) => parseTcLegacyLeadProjection(row.data));
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch { /* preserve original failure */ }
    throw error;
  } finally {
    await releaseTacClient(client);
  }
}

export function crmCommandResponse<R>(result: CommandResult<R>, successStatus: number): Response {
  if (result.kind === "conflict") return Response.json({ code: "idempotency_conflict" }, { status: 409 });
  if (result.kind === "busy") return Response.json({ code: "operation_busy", operationId: result.operationId }, { status: 409 });
  if (successStatus === 204) return new Response(null, { status: 204 });
  return Response.json(result.result, { status: successStatus });
}

export async function readLeadViaTransactionCore(req: Request, sourceId: string): Promise<Lead | null> {
  const rows = await readLeadsViaTransactionCore(req, sourceId);
  return rows[0] ?? null;
}
