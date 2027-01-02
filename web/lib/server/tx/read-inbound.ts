import { issueTacAssertion, issueWorkerTacAssertion, type VerifiedTacContext } from "../tac/issuer";
import { releaseTacClient } from "../tac/pool-hygiene";
import { getTransactionPool } from "./pool";
import type { TxClient, TxPool } from "./tm";
import { resolveTransactionContextFromRequest } from "./context";
import { parseTcLegacyConversationProjection, parseTcLegacyLeadProjection } from "./legacy-inbound-projection";
import type { Conversation, Lead } from "@/lib/schemas";

export interface InboundWorkspaceReadModel {
  leads: Record<string, unknown>[];
  conversations: Record<string, unknown>[];
  messages: Record<string, unknown>[];
  emails: Record<string, unknown>[];
  telegram: Record<string, unknown>[];
}

async function withReadContext<T>(
  pool: TxPool,
  context: VerifiedTacContext,
  keyId: string,
  work: (client: TxClient, limit: number) => Promise<T>,
  limit: number
): Promise<T> {
  const client = await pool.connect();
  let transactionOpen = false;
  try {
    // TAC nonce/session establishment is a small write transaction. The actual
    // domain read starts in a separate READ ONLY transaction on the same backend.
    await client.query("BEGIN");
    transactionOpen = true;
    await client.query("SET LOCAL statement_timeout = '2s'");
    const assertion = context.principal === "worker" || context.principal === "webhook"
      ? issueWorkerTacAssertion(context, keyId)
      : issueTacAssertion(context, keyId);
    await client.query(
      "SELECT app.fn_actor_establish($1,$2,$3,$4,$5,$6,$7,$8)",
      [assertion.keyId, assertion.nonce, assertion.until, assertion.actorId,
       assertion.tenantId, assertion.workspaceId, assertion.scope, assertion.signature]
    );
    const actorType = await client.query("SELECT app.fn_session_actor_type() AS actor_type");
    if (actorType.rows[0]?.actor_type !== (context.principal ?? "user")) {
      throw new Error("TC read principal type does not match the provisioned identity");
    }
    if (context.principal === "worker" || context.principal === "webhook") {
      await client.query(
        "SELECT app.fn_worker_assert_active($1,$2,$3)",
        [context.actorId, context.tenantId, context.workspaceId]
      );
    }
    await client.query("COMMIT");
    transactionOpen = false;

    await client.query("BEGIN READ ONLY");
    transactionOpen = true;
    await client.query("SET LOCAL statement_timeout = '2s'");
    const stillActive = await client.query("SELECT app.fn_session_actor_type() AS actor_type");
    if (stillActive.rows[0]?.actor_type !== (context.principal ?? "user")) {
      throw new Error("TC read principal was revoked or expired");
    }
    const result = await work(client, limit);
    await client.query("COMMIT");
    transactionOpen = false;
    return result;
  } catch (error) {
    if (transactionOpen) await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    await releaseTacClient(client);
  }
}

/**
 * Read normalized inbound domain data from TC under a fresh TAC/RLS context.
 * This adapter never reads or writes the legacy snapshot Store.
 */
export async function readInboundWorkspaceWithPool(
  pool: TxPool,
  context: VerifiedTacContext,
  keyId: string,
  requestedLimit = 100
): Promise<InboundWorkspaceReadModel> {
  if (!context.tenantId || !context.workspaceId || context.scope !== "workspace") {
    throw new Error("TC inbound reads require a Tenant+Workspace TAC");
  }
  const limit = Number.isSafeInteger(requestedLimit)
    ? Math.max(1, Math.min(requestedLimit, 500))
    : 100;

  return withReadContext(pool, context, keyId, async (client, maxRows) => {
    const [leads, conversations, messages, emails, telegram] = await Promise.all([
      client.query(
        `SELECT id, name, channel, stage, contact_id, funnel_id, agent_id, value,
                data, created_at, updated_at
           FROM app.leads
          WHERE tenant_id=$1 AND workspace_id=$2
          ORDER BY updated_at DESC LIMIT $3`,
        [context.tenantId, context.workspaceId, maxRows]
      ),
      client.query(
        `SELECT id, contact_id, lead_id, agent_id, channel, mode, status,
                external_id, data, created_at, updated_at
           FROM app.conversations
          WHERE tenant_id=$1 AND workspace_id=$2
          ORDER BY updated_at DESC LIMIT $3`,
        [context.tenantId, context.workspaceId, maxRows]
      ),
      client.query(
        `SELECT m.id, m.conversation_id, m.direction, m.author_user_id,
                m.text, m.data, m.created_at
           FROM app.messages m
          WHERE m.tenant_id=$1 AND m.workspace_id=$2
          ORDER BY m.created_at DESC LIMIT $3`,
        [context.tenantId, context.workspaceId, maxRows]
      ),
      client.query(
        `SELECT e.id, e.lead_id, e.account_id, e.folder, e.message_id,
                e.uid, e.from_addr, e.to_addr, e.subject, e.body, e.status,
                e.received_at, e.created_at
           FROM app.email_messages e
          WHERE e.tenant_id=$1 AND e.workspace_id=$2
          ORDER BY e.received_at DESC LIMIT $3`,
        [context.tenantId, context.workspaceId, maxRows]
      ),
      client.query(
        `SELECT c.id, c.conversation_id, c.lead_id, c.channel, c.account_id,
                c.external_chat_id, c.external_message_id, c.from_user,
                c.text, c.status, c.occurred_at, c.created_at,
                message_meta.chat_type
           FROM app.channel_messages c
           LEFT JOIN LATERAL (
             SELECT m.data->>'chatType' AS chat_type
               FROM app.messages m
              WHERE m.tenant_id=c.tenant_id AND m.workspace_id=c.workspace_id
                AND m.conversation_id=c.conversation_id
                AND m.data->>'messageId'=c.external_message_id
              ORDER BY m.created_at DESC
              LIMIT 1
           ) message_meta ON true
          WHERE c.tenant_id=$1 AND c.workspace_id=$2 AND c.channel='telegram'
          ORDER BY c.occurred_at DESC LIMIT $3`,
        [context.tenantId, context.workspaceId, maxRows]
      )
    ]);
    return {
      leads: leads.rows,
      conversations: conversations.rows,
      messages: messages.rows,
      emails: emails.rows,
      telegram: telegram.rows
    };
  }, limit);
}

/** Explicit legacy UI status mapping. Unknown TC states fail closed. */
export function mapTcInboundStatusToLegacy(status: string): "Новое" | "В работе" | "Обработано" {
  switch (status) {
    case "new": return "Новое";
    case "in_progress": return "В работе";
    case "processed": return "Обработано";
    default: throw new Error("Unsupported TC inbound status: " + status);
  }
}

/** Telegram chat type is provider-owned metadata; missing historical values stay null. */
export function mapTcTelegramChatType(
  value: unknown
): "private" | "group" | "supergroup" | "channel" | null {
  if (value === null || value === undefined) return null;
  if (value === "private" || value === "group" || value === "supergroup" || value === "channel") return value;
  throw new Error("Unsupported TC Telegram chat type");
}

/** Production adapter: obtains the dedicated fail-closed TXCORE pool. */
export async function readInboundWorkspace(
  context: VerifiedTacContext,
  keyId: string,
  limit = 100
): Promise<InboundWorkspaceReadModel> {
  return readInboundWorkspaceWithPool(await getTransactionPool(), context, keyId, limit);
}

/** User-facing variant: identity comes only from the already-authenticated W-3.1 request context. */
export async function readInboundWorkspaceForRequest(
  req: Request,
  keyId: string,
  limit = 100
): Promise<InboundWorkspaceReadModel> {
  const context = await resolveTransactionContextFromRequest(req);
  return readInboundWorkspace(context, keyId, limit);
}


export interface LegacyInboundWorkspaceReadModel {
  leads: Lead[];
  conversations: Conversation[];
}

/**
 * Strict compatibility read adapter. Every selected TC row must carry a
 * complete, versioned projection that passes the canonical DTO schema.
 * Missing/incomplete projections fail the entire read; rows are never silently
 * filtered and no identifiers, status, message history or context are invented.
 */
export async function readLegacyInboundWorkspaceWithPool(
  pool: TxPool,
  context: VerifiedTacContext,
  keyId: string,
  requestedLimit = 100
): Promise<LegacyInboundWorkspaceReadModel> {
  const normalized = await readInboundWorkspaceWithPool(pool,context,keyId,requestedLimit);
  return {
    leads: normalized.leads.map((row) => parseTcLegacyLeadProjection(row.data)),
    conversations: normalized.conversations.map((row) => parseTcLegacyConversationProjection(row.data))
  };
}

/** User-facing strict legacy projection read, authenticated from W-3.1 only. */
export async function readLegacyInboundWorkspaceForRequest(
  req: Request,
  keyId: string,
  limit = 100
): Promise<LegacyInboundWorkspaceReadModel> {
  const context = await resolveTransactionContextFromRequest(req);
  return readLegacyInboundWorkspaceWithPool(await getTransactionPool(),context,keyId,limit);
}
