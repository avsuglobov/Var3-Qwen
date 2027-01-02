import { createHash } from "node:crypto";
import { createTcLegacyConversationProjection, createTcLegacyLeadProjection, parseTcLegacyConversationProjection, parseTcLegacyLeadProjection } from "../legacy-inbound-projection";
import { workerTransactionContextFromTrustedGrant, type TrustedWorkerGrant, type WorkerTransactionContext } from "../context";
import { executeCommand, type CommandResult, type TxHandle, type TxPool } from "../tm";
import { imapAccountCursorKind, TELEGRAM_ACCOUNT_CURSOR_EPOCH, TELEGRAM_ACCOUNT_CURSOR_KIND } from "../integration-account-cursor";

export interface InboundLegacyProjectionSeed {
  /** Exact source W-3 agent ID; mapped to a TC UUID through W5-002, never cast. */
  sourceAgentId: string;
  stageId: string;
  funnelId: string;
  contactName: string;
}

export interface InboundAttachmentMetadata {
  name: string;
  size: number;
  mime?: string | null;
  /** Only opaque blob references are persisted in JSONB; bytes are written to app.blobs in TX-2. */
  data?: string;
  /** Raw bytes are captured outside the idempotency payload and stored atomically in app.blobs. */
  bytes?: Buffer;
}

export interface InboundMailEvent {
  accountId: string;
  legacyProjection?: InboundLegacyProjectionSeed;
  attachments?: InboundAttachmentMetadata[];
  folder: string;
  uidValidity: string;
  uid: number;
  /** Set only after the poller explicitly observes a provider UIDVALIDITY change. */
  resetCursorEpoch?: boolean;
  messageId: string;
  fromAddress: string;
  fromName?: string | null;
  toAddress?: string | null;
  subject?: string | null;
  body?: string | null;
  receivedAt: string;
}

export interface InboundTelegramEvent {
  accountId: string;
  legacyProjection?: InboundLegacyProjectionSeed;
  attachments?: InboundAttachmentMetadata[];
  chatId: string;
  messageId: string;
  updateId?: number;
  fromUser?: string | null;
  username?: string | null;
  phone?: string | null;
  /** Telegram Chat.type; optional only for legacy callers, never inferred. */
  chatType?: "private" | "group" | "supergroup" | "channel";
  text?: string | null;
  occurredAt: string;
}

export interface InboundTelegramCallbackEvent {
  accountId: string;
  callbackQueryId: string;
  callbackData: string;
  updateId: number;
  chatId?: string | null;
  messageId?: number | null;
  fromUserId?: string | null;
}

/**
 * Durable handoff for Telegram callback_query deliveries. The webhook principal may
 * persist a callback but cannot advance polling cursors or mark the callback applied.
 * A later TC CSAT consumer owns the received -> applied transition and Bot API reply.
 */
export async function executeInboundTelegramCallbackCommand(
  pool: TxPool,
  grant: TrustedWorkerGrant,
  keyId: string,
  event: InboundTelegramCallbackEvent
): Promise<CommandResult<{ inboxId: string; duplicate: boolean; status: "received" }>> {
  const context = workerTransactionContextFromTrustedGrant(grant);
  serviceContext(context);
  if (context.principal !== "webhook") {
    throw new Error("Telegram callback deliveries require the dedicated webhook principal");
  }
  const accountId = required(event.accountId,"Telegram account",MAX_ACCOUNT_KEY);
  const callbackQueryId = required(event.callbackQueryId,"callback query id",MAX_EXTERNAL_ID);
  const callbackData = required(event.callbackData,"callback data",256);
  if (!Number.isSafeInteger(event.updateId) || event.updateId < 0) {
    throw new Error("Telegram callback requires a valid update_id");
  }
  const normalized = {
    kind:"telegram.callback_query",
    accountId,callbackQueryId,callbackData,updateId:event.updateId,
    chatId:event.chatId ? required(event.chatId,"callback chat id",300) : null,
    messageId:event.messageId ?? null,
    fromUserId:event.fromUserId ? required(event.fromUserId,"callback user id",100) : null
  };
  if (normalized.messageId !== null && (!Number.isSafeInteger(normalized.messageId) || normalized.messageId < 0)) {
    throw new Error("Invalid Telegram callback message_id");
  }
  const externalId = "callback:" + accountId + ":" + callbackQueryId;
  return executeCommand(pool,{
    namespace:"channel.telegram.callback.receive",
    context,keyId,
    idempotencyKey:providerKey("telegram-callback",externalId),
    payload:normalized,
    execute:async(tx)=>{
      await resolveIntegrationAccountBinding(tx,context,"telegram",accountId);
      const inbox = await claimInbox(tx,context.tenantId,context.workspaceId!,"telegram",externalId,normalized);
      // Intentionally leave status='received'. It is a durable work item, not an
      // acknowledged CSAT rating. A separate consumer must commit its result first.
      return {inboxId:inbox.id,duplicate:inbox.duplicate,status:"received" as const};
    }
  });
}

export interface InboundDomainResult {
  duplicate: boolean;
  inboxId: string;
  leadId?: string;
  conversationId?: string;
  providerMessageId?: string;
  leadCreated?: boolean;
}

const MAX_ACCOUNT_KEY = 300;
const MAX_EXTERNAL_ID = 1000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function required(value: string, label: string, max: number): string {
  const clean = value.trim();
  if (!clean || clean.length > max) throw new Error("Invalid inbound " + label);
  return clean;
}

function validDate(value: string, label: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new Error("Invalid inbound " + label);
  return date.toISOString();
}

function serviceContext(context: WorkerTransactionContext): void {
  if ((context.principal !== "worker" && context.principal !== "webhook") ||
      context.scope !== "workspace" || !context.workspaceId ||
      ![context.actorId, context.tenantId, context.workspaceId].every((v) => UUID_RE.test(v))) {
    throw new Error("Inbound domain commands require a trusted Workspace-scoped worker/webhook TAC");
  }
}

function providerKey(provider: string, externalId: string): string {
  return provider + ":" + createHash("sha256").update(externalId, "utf8").digest("hex");
}

async function claimInbox(
  tx: TxHandle,
  tenantId: string,
  workspaceId: string,
  provider: "imap" | "telegram",
  externalId: string,
  payload: unknown
): Promise<{ id: string; duplicate: boolean }> {
  const json = JSON.stringify(payload);
  if (json === undefined) throw new Error("Inbound payload must be JSON serializable");
  const inserted = await tx.client.query(
    `INSERT INTO app.transactional_inbox
       (tenant_id, workspace_id, source, external_event_id, payload)
     VALUES ($1, $2, $3, $4, $5::jsonb)
     ON CONFLICT (tenant_id, source, external_event_id) DO NOTHING
     RETURNING id`,
    [tenantId, workspaceId, provider, externalId, json]
  );
  if (inserted.rows[0]) return { id: String(inserted.rows[0].id), duplicate: false };

  const existing = await tx.client.query(
    `SELECT id, payload = $4::jsonb AS same_payload, status
       FROM app.transactional_inbox
      WHERE tenant_id = $1 AND source = $2 AND external_event_id = $3
      FOR UPDATE`,
    [tenantId, provider, externalId, json]
  );
  const row = existing.rows[0];
  if (!row || row.same_payload !== true) {
    throw new Error("Inbound provider identity was reused with a different payload");
  }
  if (row.status === "applied") return { id: String(row.id), duplicate: true };
  if (row.status !== "received") {
    throw new Error("Inbound inbox event is not in a safely retryable state");
  }
  return { id: String(row.id), duplicate: false };
}

async function markInboxApplied(tx: TxHandle, inboxId: string): Promise<void> {
  const result = await tx.client.query(
    `UPDATE app.transactional_inbox
        SET status = 'applied', processed_at = now(), applied_by_operation = $2
      WHERE id = $1 AND status = 'received'
      RETURNING id`,
    [inboxId, tx.operationId]
  );
  if (!result.rows.length) throw new Error("Inbound inbox state changed before commit");
}


async function resolveIntegrationAccountBinding(
  tx: TxHandle,
  context: WorkerTransactionContext,
  provider: "imap" | "telegram",
  accountKey: string
): Promise<string> {
  const result = await tx.client.query(
    "SELECT binding_id FROM app.fn_resolve_integration_account($1,$2,$3,$4,$5)",
    [context.sourceTenantId,context.sourceWorkspaceId,context.sourceGenerationEpoch,provider,accountKey]
  );
  const bindingId = result.rows[0]?.binding_id;
  if (typeof bindingId !== "string") {
    throw new Error("Active Workspace integration account binding is required");
  }
  return bindingId;
}

async function advanceAccountCursor(
  tx: TxHandle,
  tenantId: string,
  workspaceId: string,
  bindingId: string,
  cursorKind: string,
  epoch: string,
  order: number,
  value: Record<string, unknown>,
  allowEpochReset = false
): Promise<void> {
  if (!/^(imap:[0-9a-f]{64}|telegram:updates)$/.test(cursorKind) ||
      !epoch || epoch.length > 200 || !Number.isSafeInteger(order) || order < 0) {
    throw new Error("Invalid integration account cursor advance");
  }
  const json = JSON.stringify(value);
  if (json === undefined) throw new Error("Integration account cursor must be JSON serializable");
  const existing = await tx.client.query(
    `SELECT cursor_epoch,cursor_order FROM app.integration_account_cursors
      WHERE binding_id=$1 AND cursor_kind=$2 FOR UPDATE`,
    [bindingId,cursorKind]
  );
  if (!existing.rows[0]) {
    await tx.client.query(
      `INSERT INTO app.integration_account_cursors
         (tenant_id,workspace_id,binding_id,cursor_kind,cursor_epoch,cursor_order,cursor_value)
       VALUES($1,$2,$3,$4,$5,$6,$7::jsonb)`,
      [tenantId,workspaceId,bindingId,cursorKind,epoch,order,json]
    );
    return;
  }
  const currentEpoch = String(existing.rows[0].cursor_epoch);
  const currentOrder = Number(existing.rows[0].cursor_order);
  if (currentEpoch !== epoch && !allowEpochReset) {
    throw new Error("IMAP UIDVALIDITY changed; explicit cursor epoch reset is required");
  }
  if (currentEpoch === epoch && order < currentOrder) return;
  await tx.client.query(
    `UPDATE app.integration_account_cursors
        SET cursor_epoch=$3,cursor_order=$4,cursor_value=$5::jsonb,updated_at=now()
      WHERE binding_id=$1 AND cursor_kind=$2`,
    [bindingId,cursorKind,epoch,order,json]
  );
}
export interface IntegrationAccountCursorAdvanceEvent {
  provider: "imap" | "telegram";
  accountId: string;
  cursorKind: string;
  cursorEpoch: string;
  cursorOrder: number;
  cursorValue: Record<string,unknown>;
  /** Only a provider-observed IMAP UIDVALIDITY change may reset an existing epoch. */
  resetEpoch?: boolean;
}

/** Initialize or advance a provider cursor even when the first poll returns no messages. */
export async function executeAdvanceIntegrationAccountCursorCommand(
  pool: TxPool,
  grant: TrustedWorkerGrant,
  keyId: string,
  event: IntegrationAccountCursorAdvanceEvent
): Promise<CommandResult<{bindingId:string;cursorEpoch:string;cursorOrder:number}>> {
  const context = workerTransactionContextFromTrustedGrant(grant);
  serviceContext(context);
  if (context.principal !== "worker") throw new Error("Only a worker principal may advance integration polling cursors");
  const accountId = required(event.accountId,"integration account",MAX_ACCOUNT_KEY);
  const cursorKind = required(event.cursorKind,"cursor kind",128);
  const cursorEpoch = required(event.cursorEpoch,"cursor epoch",200);
  if (!Number.isSafeInteger(event.cursorOrder) || event.cursorOrder < 0 ||
      !event.cursorValue || typeof event.cursorValue !== "object" || Array.isArray(event.cursorValue) ||
      (event.provider === "telegram" &&
        (cursorKind !== TELEGRAM_ACCOUNT_CURSOR_KIND || cursorEpoch !== TELEGRAM_ACCOUNT_CURSOR_EPOCH || event.resetEpoch)) ||
      (event.provider === "imap" && !/^imap:[0-9a-f]{64}$/.test(cursorKind))) {
    throw new Error("Invalid integration account cursor advance");
  }
  const normalized = {
    provider:event.provider,accountId,cursorKind,cursorEpoch,
    cursorOrder:event.cursorOrder,cursorValue:event.cursorValue,
    resetEpoch:event.resetEpoch === true
  };
  const idempotencyKey = providerKey("integration-cursor",[
    normalized.provider,normalized.accountId,normalized.cursorKind,
    normalized.cursorEpoch,normalized.cursorOrder
  ].join(":"));
  return executeCommand(pool,{
    namespace:"integration.account.cursor.advance",
    context,keyId,idempotencyKey,payload:normalized,
    execute:async(tx)=>{
      const bindingId = await resolveIntegrationAccountBinding(tx,context,event.provider,accountId);
      await advanceAccountCursor(
        tx,context.tenantId,context.workspaceId!,bindingId,cursorKind,cursorEpoch,
        event.cursorOrder,event.cursorValue,event.resetEpoch === true
      );
      await tx.audit({
        action:"integration_account.cursor.advanced",
        entityType:"tenant_integration_account",
        entityId:bindingId,
        payload:{
          provider:event.provider,cursorKind,cursorEpoch,
          cursorOrder:event.cursorOrder,resetEpoch:event.resetEpoch === true
        }
      });
      return {bindingId,cursorEpoch,cursorOrder:event.cursorOrder};
    }
  });
}

function normalizeLegacyAttachments(input?: InboundAttachmentMetadata[]): InboundAttachmentMetadata[] {
  const attachments = input ?? [];
  if (attachments.length > 3) throw new Error("Legacy projection supports at most three message attachments");
  return attachments.map((attachment) => {
    const name = required(attachment.name,"attachment name",300);
    if (!Number.isSafeInteger(attachment.size) || attachment.size < 1 || attachment.size > 10_485_760) {
      throw new Error("Invalid inbound attachment size");
    }
    let data = attachment.data;
    if (attachment.bytes !== undefined) {
      if (!Buffer.isBuffer(attachment.bytes) || attachment.bytes.length !== attachment.size ||
          attachment.bytes.length < 1 || attachment.bytes.length > 10_485_760) {
        throw new Error("Inbound attachment bytes do not match the declared size");
      }
      const digest = createHash("sha256").update(attachment.bytes).digest("hex");
      if (data && data.toLowerCase() !== "blob:" + digest) {
        throw new Error("Inbound attachment blob reference does not match its content hash");
      }
      data = "blob:" + digest;
    }
    if (data !== undefined && !/^blob:[a-f0-9]{64}$/i.test(data)) {
      throw new Error("Inbound attachment data must be an opaque blob reference, not inline content");
    }
    return {
      name,
      size: attachment.size,
      ...(attachment.mime ? { mime: attachment.mime.slice(0,200) } : {}),
      ...(data ? { data } : {})
    };
  });
}

async function persistInboundAttachmentBlobs(
  tx: TxHandle,
  tenantId: string,
  workspaceId: string,
  messageId: string,
  attachments: InboundAttachmentMetadata[],
  supplied?: InboundAttachmentMetadata[]
): Promise<void> {
  const contentByRef = new Map<string, InboundAttachmentMetadata>();
  for (const item of supplied ?? []) {
    if (item.bytes) {
      const digest = createHash("sha256").update(item.bytes).digest("hex");
      contentByRef.set("blob:" + digest,item);
    }
  }
  for (const attachment of attachments) {
    if (!attachment.data) continue;
    const digest = attachment.data.slice("blob:".length);
    const bytes = contentByRef.get(attachment.data)?.bytes;
    let blobId: string;
    if (bytes) {
      const inserted = await tx.client.query(
        `INSERT INTO app.blobs
           (tenant_id,workspace_id,sha256,size_bytes,mime,storage,content)
         VALUES ($1,$2,$3,$4,$5,'db_bytea',$6)
         ON CONFLICT (workspace_id,sha256) DO NOTHING
         RETURNING id,size_bytes,content,storage`,
        [tenantId,workspaceId,Buffer.from(digest,"hex"),bytes.length,attachment.mime ?? null,bytes]
      );
      const row = inserted.rows[0] ?? (await tx.client.query(
        `SELECT id,size_bytes,content,storage FROM app.blobs
          WHERE tenant_id=$1 AND workspace_id=$2 AND sha256=$3`,
        [tenantId,workspaceId,Buffer.from(digest,"hex")]
      )).rows[0];
      if (!row || Number(row.size_bytes) !== bytes.length ||
          (row.storage === "db_bytea" && (!Buffer.isBuffer(row.content) || !row.content.equals(bytes)))) {
        throw new Error("Existing TC blob content does not match its SHA-256 identity");
      }
      blobId = String(row.id);
    } else {
      const existing = await tx.client.query(
        "SELECT id FROM app.blobs WHERE tenant_id=$1 AND workspace_id=$2 AND sha256=$3",
        [tenantId,workspaceId,Buffer.from(digest,"hex")]
      );
      if (!existing.rows[0]) throw new Error("Opaque TC blob reference does not exist in this Workspace");
      blobId = String(existing.rows[0].id);
    }
    await tx.client.query(
      `INSERT INTO app.message_attachments (message_id,tenant_id,workspace_id,blob_id)
       VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING`,
      [messageId,tenantId,workspaceId,blobId]
    );
  }
}

async function resolveLegacyProjectionAgent(
  tx: TxHandle,
  grant: TrustedWorkerGrant,
  seed: InboundLegacyProjectionSeed
): Promise<{ targetAgentId: string; instruction: string }> {
  if (!grant.sourceTenantId || !grant.sourceWorkspaceId ||
      !Number.isSafeInteger(grant.sourceGenerationEpoch) || (grant.sourceGenerationEpoch ?? 0) < 1) {
    throw new Error("A W-3-derived service grant is required to materialize Lead/Conversation projections");
  }
  const sourceAgentId = required(seed.sourceAgentId,"source agent ID",128);
  const result = await tx.client.query(
    "SELECT target_agent_id,agent_instruction FROM app.fn_w3_tc_agent_resolve($1,$2,$3,$4)",
    [grant.sourceTenantId,grant.sourceWorkspaceId,grant.sourceGenerationEpoch,sourceAgentId]
  );
  if (!result.rows[0]) throw new Error("Source agent has no active approved TC identity mapping");
  return {
    targetAgentId: String(result.rows[0].target_agent_id),
    instruction: String(result.rows[0].agent_instruction)
  };
}

async function persistInboundLegacyProjections(input: {
  tx: TxHandle;
  tenantId: string;
  workspaceId: string;
  channel: "email" | "telegram";
  leadId: string;
  leadCreated: boolean;
  conversationId: string;
  conversationCreated: boolean;
  externalId: string;
  seed: InboundLegacyProjectionSeed;
  targetAgentId: string;
  agentInstruction: string;
  occurredAt: string;
  messageText: string;
  attachments: InboundAttachmentMetadata[];
  email?: string;
  telegramChatId?: string;
  telegramUsername?: string;
}): Promise<void> {
  const {tx,tenantId,workspaceId,channel,leadId,conversationId,seed,targetAgentId,agentInstruction} = input;
  const stageId = required(seed.stageId,"stage ID",128);
  const funnelId = required(seed.funnelId,"funnel ID",128);
  const contactName = required(seed.contactName,"contact name",300);
  const occurredAt = validDate(input.occurredAt,"projection timestamp");
  const messageText = required(input.messageText,"projection message text",10000);
  const attachments = normalizeLegacyAttachments(input.attachments);
  const timestamp = Date.parse(occurredAt);
  const messageDto = {
    from:"client",
    text:messageText,
    time:occurredAt,
    date:occurredAt.slice(0,10),
    ...(attachments.length ? { attachments } : {})
  };
  const leadEvent = {
    t:"Новое сообщение",
    ts:timestamp,
    actor:"ai",
    text:messageText
  };

  const leadRowResult = await tx.client.query(
    "SELECT name,channel,value,data FROM app.leads WHERE id=$1 AND tenant_id=$2 AND workspace_id=$3 FOR UPDATE",
    [leadId,tenantId,workspaceId]
  );
  const leadRow = leadRowResult.rows[0];
  if (!leadRow) throw new Error("TC Lead disappeared before compatibility projection commit");
  const leadData = leadRow.data && typeof leadRow.data === "object" ? leadRow.data as Record<string,unknown> : {};
  let leadDto: Record<string,unknown>;
  if (leadData.legacyProjection) {
    const current = parseTcLegacyLeadProjection(leadData);
    leadDto = {
      ...current,
      stageId,
      funnelId,
      agentId:seed.sourceAgentId,
      lastActivity:occurredAt,
      events:[...current.events,leadEvent],
      ...(input.email ? {email:input.email} : {}),
      ...(input.telegramChatId ? {telegramChatId:input.telegramChatId} : {}),
      ...(input.telegramUsername ? {telegramUsername:input.telegramUsername} : {})
    };
  } else {
    if (!input.leadCreated) {
      throw new Error("Existing TC Lead has no complete versioned projection; backfill is required before compatibility reads");
    }
    leadDto = {
      id:leadId,
      name:contactName,
      channel,
      stageId,
      funnelId,
      agentId:seed.sourceAgentId,
      value:leadRow.value == null ? null : Number(leadRow.value),
      lastActivity:occurredAt,
      events:[leadEvent],
      ...(input.email ? {email:input.email} : {}),
      ...(input.telegramChatId ? {telegramChatId:input.telegramChatId} : {}),
      ...(input.telegramUsername ? {telegramUsername:input.telegramUsername} : {})
    };
  }
  const leadProjection = createTcLegacyLeadProjection(leadDto);

  const conversationRowResult = await tx.client.query(
    "SELECT mode,data FROM app.conversations WHERE id=$1 AND tenant_id=$2 AND workspace_id=$3 FOR UPDATE",
    [conversationId,tenantId,workspaceId]
  );
  const conversationRow = conversationRowResult.rows[0];
  if (!conversationRow) throw new Error("TC Conversation disappeared before compatibility projection commit");
  const conversationData = conversationRow.data && typeof conversationRow.data === "object"
    ? conversationRow.data as Record<string,unknown> : {};
  let conversationDto: Record<string,unknown>;
  if (conversationData.legacyProjection) {
    const current = parseTcLegacyConversationProjection(conversationData);
    conversationDto = {
      ...current,
      agentId:seed.sourceAgentId,
      lastPreview:messageText,
      lastTime:occurredAt,
      unread:(current.unread ?? 0)+1,
      messages:[...current.messages,messageDto],
      context:{
        ...current.context,
        history:current.context.history,
        files:current.context.files+attachments.length
      }
    };
  } else {
    if (!input.conversationCreated) {
      throw new Error("Existing TC Conversation has no complete versioned projection; backfill is required before compatibility reads");
    }
    conversationDto = {
      id:conversationId,
      contactName,
      channel,
      agentId:seed.sourceAgentId,
      mode:String(conversationRow.mode),
      status:"Новое",
      unread:1,
      lastPreview:messageText,
      lastTime:occurredAt,
      messages:[messageDto],
      context:{
        who:contactName,
        channel:channel==="email" ? "Email" : "Telegram",
        history:messageText,
        nextStep:agentInstruction,
        files:attachments.length
      },
      externalId:input.externalId,
      leadId
    };
  }
  const conversationProjection = createTcLegacyConversationProjection(conversationDto);

  await tx.client.query(
    `UPDATE app.leads
        SET stage_id=$4,funnel_id=$5,agent_id=$6,
            data=jsonb_set(data,'{legacyProjection}',$7::jsonb,true),updated_at=now()
      WHERE id=$1 AND tenant_id=$2 AND workspace_id=$3`,
    [leadId,tenantId,workspaceId,stageId,funnelId,targetAgentId,JSON.stringify(leadProjection)]
  );
  await tx.client.query(
    `UPDATE app.conversations
        SET agent_id=$4,data=jsonb_set(data,'{legacyProjection}',$5::jsonb,true),updated_at=now()
      WHERE id=$1 AND tenant_id=$2 AND workspace_id=$3`,
    [conversationId,tenantId,workspaceId,targetAgentId,JSON.stringify(conversationProjection)]
  );
  await tx.client.query(
    "SELECT app.fn_append_inbound_lead_event($1,'inbound_message',$2::jsonb,$3)",
    [leadId,JSON.stringify({legacyEvent:leadEvent,conversationId}),occurredAt]
  );
}

async function upsertLead(
  tx: TxHandle,
  tenantId: string,
  workspaceId: string,
  channel: "email" | "telegram",
  contactId: string,
  name: string,
  externalId: string
): Promise<{id:string;created:boolean}> {
  const linked = await tx.client.query(
    `SELECT id FROM app.leads
      WHERE tenant_id=$1 AND workspace_id=$2 AND contact_id=$3
      ORDER BY updated_at DESC LIMIT 1
      FOR UPDATE`,
    [tenantId, workspaceId, contactId]
  );
  if (linked.rows[0]) return {id:String(linked.rows[0].id),created:false};
  const result = await tx.client.query(
    `INSERT INTO app.leads (tenant_id, workspace_id, contact_id, name, channel, data)
     VALUES ($1, $2, $3, $4, $5, jsonb_build_object('external_id', $6::text))
     ON CONFLICT (workspace_id, channel, (data->>'external_id'))
       WHERE data->>'external_id' IS NOT NULL
     DO UPDATE SET updated_at = now()
     RETURNING id,(xmax=0) AS created`,
    [tenantId, workspaceId, contactId, name.slice(0, 300), channel, externalId]
  );
  if (!result.rows[0]) throw new Error("Could not resolve inbound Lead");
  return {id:String(result.rows[0].id),created:result.rows[0].created===true};
}

async function upsertConversation(
  tx: TxHandle,
  tenantId: string,
  workspaceId: string,
  channel: "email" | "telegram",
  contactId: string,
  leadId: string,
  externalId: string
): Promise<{id:string;created:boolean}> {
  const result = await tx.client.query(
    `INSERT INTO app.conversations
       (tenant_id, workspace_id, contact_id, lead_id, channel, external_id)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (workspace_id, channel, external_id) WHERE external_id IS NOT NULL
     DO UPDATE SET updated_at = now(),
                   contact_id = COALESCE(app.conversations.contact_id, EXCLUDED.contact_id),
                   lead_id = COALESCE(app.conversations.lead_id, EXCLUDED.lead_id)
     RETURNING id,(xmax=0) AS created`,
    [tenantId, workspaceId, contactId, leadId, channel, externalId]
  );
  if (!result.rows[0]) throw new Error("Could not resolve inbound Conversation");
  return {id:String(result.rows[0].id),created:result.rows[0].created===true};
}

export async function executeInboundMailCommand(
  pool: TxPool,
  grant: TrustedWorkerGrant,
  keyId: string,
  event: InboundMailEvent
): Promise<CommandResult<InboundDomainResult>> {
  const context = workerTransactionContextFromTrustedGrant(grant);
  serviceContext(context);
  if (context.principal !== "worker") throw new Error("IMAP polling requires a worker principal, not a webhook principal");
  const accountId = required(event.accountId, "IMAP account", MAX_ACCOUNT_KEY);
  const folder = required(event.folder, "IMAP folder", 500);
  const uidValidity = required(event.uidValidity, "IMAP UIDVALIDITY", 64);
  if (!Number.isSafeInteger(event.uid) || event.uid <= 0) throw new Error("Invalid IMAP UID");
  const messageId = required(event.messageId, "Message-ID", MAX_EXTERNAL_ID);
  const fromAddress = required(event.fromAddress, "sender address", 320).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fromAddress)) throw new Error("Invalid sender email address");
  const body = event.body ?? null;
  if (body !== null && Buffer.byteLength(body, "utf8") > 100000) throw new Error("IMAP body exceeds TC email_messages limit");
  const attachments = normalizeLegacyAttachments(event.attachments);
  const suppliedAttachments = event.attachments;
  const legacyProjection = event.legacyProjection ? {
    sourceAgentId:required(event.legacyProjection.sourceAgentId,"source agent ID",128),
    stageId:required(event.legacyProjection.stageId,"stage ID",128),
    funnelId:required(event.legacyProjection.funnelId,"funnel ID",128),
    contactName:required(event.legacyProjection.contactName,"contact name",300)
  } : undefined;
  const normalized = {
    ...event, accountId, folder, uidValidity, messageId, fromAddress,
    receivedAt: validDate(event.receivedAt, "receivedAt"),
    fromName: event.fromName?.slice(0, 300) ?? null,
    toAddress: event.toAddress?.slice(0, 2000) ?? null,
    subject: event.subject?.slice(0, 2000) ?? null,
    body, attachments, legacyProjection
  };
  const externalId = [accountId, folder, uidValidity, event.uid].join(":");
  const idempotencyKey = providerKey("imap", externalId);

  return executeCommand(pool, {
    namespace: "channel.imap.ingest",
    context, keyId, idempotencyKey, payload: normalized,
    execute: async (tx) => {
      const bindingId = await resolveIntegrationAccountBinding(tx,context,"imap",accountId);
      const cursorKind = imapAccountCursorKind(folder);
      const inbox = await claimInbox(tx, context.tenantId, context.workspaceId!, "imap", externalId, normalized);
      if (inbox.duplicate) {
        await advanceAccountCursor(tx,context.tenantId,context.workspaceId!,bindingId,cursorKind,uidValidity,event.uid,{folder,uidValidity,uid:event.uid,messageId},event.resetCursorEpoch === true);
        return { duplicate: true, inboxId: inbox.id };
      }
      const projectionAgent = normalized.legacyProjection
        ? await resolveLegacyProjectionAgent(tx,grant,normalized.legacyProjection)
        : null;
      const stored = await tx.client.query(
        `INSERT INTO app.email_messages
           (tenant_id, workspace_id, account_id, folder, message_id, uid,
            from_addr, to_addr, subject, body, received_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         ON CONFLICT DO NOTHING RETURNING id`,
        [context.tenantId, context.workspaceId, accountId, folder, messageId, event.uid,
         fromAddress, normalized.toAddress, normalized.subject, body, normalized.receivedAt]
      );
      if (!stored.rows[0]) {
        const previous = await tx.client.query(
          `SELECT id, message_id, folder, uid, from_addr, to_addr, subject, body, received_at
             FROM app.email_messages
            WHERE workspace_id = $1 AND account_id = $2
              AND (message_id = $3 OR (folder = $4 AND uid = $5))
            FOR UPDATE`,
          [context.workspaceId, accountId, messageId, folder, event.uid]
        );
        const old = previous.rows[0];
        if (previous.rows.length !== 1) throw new Error("IMAP provider key collision resolves to multiple stored messages");
        const sameContent = old && old.from_addr === fromAddress && old.to_addr === normalized.toAddress &&
          old.subject === normalized.subject && old.body === body &&
          new Date(String(old.received_at)).toISOString() === normalized.receivedAt;
        const sameProviderIdentity = old && (old.message_id === messageId ||
          (old.folder === folder && Number(old.uid) === event.uid));
        if (!old || !sameContent || !sameProviderIdentity) {
          throw new Error("IMAP provider key collision with different stored message content");
        }
        await markInboxApplied(tx, inbox.id);
        await advanceAccountCursor(tx,context.tenantId,context.workspaceId!,bindingId,cursorKind,uidValidity,event.uid,
          {folder,uidValidity,uid:event.uid,messageId},event.resetCursorEpoch === true);
        return { duplicate: true, inboxId: inbox.id, providerMessageId: String(old.id) };
      }

      const contact = await tx.client.query(
        `INSERT INTO app.contacts (tenant_id, workspace_id, name, email)
         VALUES ($1,$2,$3,$4)
         ON CONFLICT (workspace_id, (lower(email))) WHERE email IS NOT NULL
         DO UPDATE SET updated_at = now()
         RETURNING id`,
        [context.tenantId, context.workspaceId, normalized.fromName || fromAddress, fromAddress]
      );
      const contactId = String(contact.rows[0].id);
      const contactName = normalized.legacyProjection?.contactName || normalized.fromName || fromAddress;
      const lead = await upsertLead(tx, context.tenantId, context.workspaceId!, "email",
        contactId, contactName, "email:" + fromAddress);
      const conversation = await upsertConversation(tx, context.tenantId, context.workspaceId!, "email",
        contactId, lead.id, accountId + ":" + fromAddress);
      const projectionText = body?.trim() ? body : normalized.subject?.trim()
        ? normalized.subject : attachments.length ? "Вложение без текста" : null;
      if (projectionAgent && !projectionText) throw new Error("Inbound email has no text or attachment for a complete Conversation projection");
      const messageData: Record<string,unknown> = {
        provider: "imap", accountId, folder, uid: event.uid, messageId, subject: normalized.subject
      };
      if (projectionAgent && projectionText) {
        messageData.legacyMessage = {
          from:"client",text:projectionText,time:normalized.receivedAt,
          date:normalized.receivedAt.slice(0,10),...(attachments.length ? {attachments} : {})
        };
      }
      const message = await tx.client.query(
        `INSERT INTO app.messages (tenant_id, workspace_id, conversation_id, direction, text, data)
         VALUES ($1,$2,$3,'in',$4,$5::jsonb) RETURNING id`,
        [context.tenantId, context.workspaceId, conversation.id, body,JSON.stringify(messageData)]
      );
      await persistInboundAttachmentBlobs(tx,context.tenantId,context.workspaceId!,String(message.rows[0].id),attachments,suppliedAttachments);
      if (projectionAgent && normalized.legacyProjection && projectionText) {
        await persistInboundLegacyProjections({
          tx,tenantId:context.tenantId,workspaceId:context.workspaceId!,channel:"email",
          leadId:lead.id,leadCreated:lead.created,conversationId:conversation.id,
          conversationCreated:conversation.created,externalId:accountId+":"+fromAddress,
          seed:normalized.legacyProjection,targetAgentId:projectionAgent.targetAgentId,
          agentInstruction:projectionAgent.instruction,occurredAt:normalized.receivedAt,
          messageText:projectionText,attachments,email:fromAddress
        });
      }
      await tx.client.query(
        "UPDATE app.email_messages SET lead_id = $1 WHERE id = $2",
        [lead.id, stored.rows[0].id]
      );
      await tx.audit({
        action: "channel.email.ingested", entityType: "email_message",
        entityId: String(stored.rows[0].id),
        payload: { leadId:lead.id, conversationId:conversation.id, messageId: String(message.rows[0].id), accountId }
      });
      await tx.outbox({
        eventType: "channel.email.received",
        payload: { emailMessageId: String(stored.rows[0].id), messageId: String(message.rows[0].id), leadId:lead.id, conversationId:conversation.id }
      });
      await advanceAccountCursor(tx,context.tenantId,context.workspaceId!,bindingId,cursorKind,uidValidity,event.uid,
        {folder,uidValidity,uid:event.uid,messageId},event.resetCursorEpoch === true);
      await markInboxApplied(tx, inbox.id);
      return {
        duplicate: false, inboxId: inbox.id, leadId:lead.id, leadCreated:lead.created, conversationId:conversation.id,
        providerMessageId: String(stored.rows[0].id)
      };
    }
  });
}

export async function executeInboundTelegramCommand(
  pool: TxPool,
  grant: TrustedWorkerGrant,
  keyId: string,
  event: InboundTelegramEvent
): Promise<CommandResult<InboundDomainResult>> {
  const context = workerTransactionContextFromTrustedGrant(grant);
  serviceContext(context);
  if (context.principal === "webhook" && event.updateId !== undefined) {
    throw new Error("Webhook deliveries cannot advance the Telegram polling cursor");
  }
  const accountId = required(event.accountId, "Telegram account", MAX_ACCOUNT_KEY);
  const chatId = required(event.chatId, "Telegram chat id", 300);
  const messageId = required(event.messageId, "Telegram message id", MAX_EXTERNAL_ID);
  const text = event.text ?? null;
  if (event.chatType !== undefined && !["private", "group", "supergroup", "channel"].includes(event.chatType)) {
    throw new Error("Invalid Telegram chat type");
  }
  if (text !== null && Buffer.byteLength(text, "utf8") > 4096) throw new Error("Telegram text exceeds TC channel_messages limit");
  if (event.updateId !== undefined && (!Number.isSafeInteger(event.updateId) || event.updateId < 0)) {
    throw new Error("Invalid Telegram update_id");
  }
  const attachments = normalizeLegacyAttachments(event.attachments);
  const suppliedAttachments = event.attachments;
  const legacyProjection = event.legacyProjection ? {
    sourceAgentId:required(event.legacyProjection.sourceAgentId,"source agent ID",128),
    stageId:required(event.legacyProjection.stageId,"stage ID",128),
    funnelId:required(event.legacyProjection.funnelId,"funnel ID",128),
    contactName:required(event.legacyProjection.contactName,"contact name",300)
  } : undefined;
  const normalized = {
    ...event, accountId, chatId, messageId, updateId: event.updateId ?? null, text,
    occurredAt: validDate(event.occurredAt, "occurredAt"),
    fromUser: event.fromUser?.slice(0, 300) ?? null,
    username: event.username?.replace(/^@/, "").slice(0, 100) ?? null,
    phone: event.phone?.replace(/[^0-9+]/g,"").slice(0,40) || null,
    attachments,legacyProjection
  };
  const externalId = [accountId, chatId, messageId].join(":");
  const idempotencyKey = providerKey("telegram", externalId);

  return executeCommand(pool, {
    namespace: "channel.telegram.ingest",
    context, keyId, idempotencyKey, payload: normalized,
    execute: async (tx) => {
      const bindingId = await resolveIntegrationAccountBinding(tx,context,"telegram",accountId);
      const inbox = await claimInbox(tx, context.tenantId, context.workspaceId!, "telegram", externalId, normalized);
      if (inbox.duplicate) {
        if (context.principal === "worker" && event.updateId !== undefined) {
          await advanceAccountCursor(tx,context.tenantId,context.workspaceId!,bindingId,TELEGRAM_ACCOUNT_CURSOR_KIND,TELEGRAM_ACCOUNT_CURSOR_EPOCH,event.updateId,{updateId:event.updateId});
        }
        return { duplicate: true, inboxId: inbox.id };
      }
      const projectionAgent = normalized.legacyProjection
        ? await resolveLegacyProjectionAgent(tx,grant,normalized.legacyProjection)
        : null;
      const stored = await tx.client.query(
        `INSERT INTO app.channel_messages
           (tenant_id, workspace_id, channel, account_id, external_chat_id,
            external_message_id, from_user, text, occurred_at)
         VALUES ($1,$2,'telegram',$3,$4,$5,$6,$7,$8)
         ON CONFLICT DO NOTHING RETURNING id`,
        [context.tenantId, context.workspaceId, accountId, chatId, messageId,
         normalized.fromUser || normalized.username, text, normalized.occurredAt]
      );
      if (!stored.rows[0]) {
        const previous = await tx.client.query(
          `SELECT id, from_user, text, occurred_at
             FROM app.channel_messages
            WHERE workspace_id = $1 AND channel = 'telegram' AND account_id = $2
              AND external_chat_id = $3 AND external_message_id = $4
            FOR UPDATE`,
          [context.workspaceId, accountId, chatId, messageId]
        );
        const old = previous.rows[0];
        if (!old || old.from_user !== (normalized.fromUser || normalized.username) ||
            old.text !== text || new Date(String(old.occurred_at)).toISOString() !== normalized.occurredAt) {
          throw new Error("Telegram provider key collision with different stored message content");
        }
        await markInboxApplied(tx, inbox.id);
        if (context.principal === "worker" && event.updateId !== undefined) {
          await advanceAccountCursor(tx,context.tenantId,context.workspaceId!,bindingId,TELEGRAM_ACCOUNT_CURSOR_KIND,TELEGRAM_ACCOUNT_CURSOR_EPOCH,event.updateId,{updateId:event.updateId});
        }
        return { duplicate: true, inboxId: inbox.id, providerMessageId: String(old.id) };
      }

      const matchedContact = await tx.client.query(
        `SELECT id FROM app.contacts
          WHERE tenant_id=$1 AND workspace_id=$2
            AND (data->>'telegram_chat_id'=$3
              OR ($4::text IS NOT NULL AND lower(telegram_username)=lower($4))
              OR ($5::text IS NOT NULL AND phone=$5))
          ORDER BY CASE WHEN data->>'telegram_chat_id'=$3 THEN 0
                        WHEN $4::text IS NOT NULL AND lower(telegram_username)=lower($4) THEN 1
                        ELSE 2 END
          LIMIT 1 FOR UPDATE`,
        [context.tenantId,context.workspaceId,chatId,normalized.username,normalized.phone]
      );
      const contact = matchedContact.rows[0]
        ? await tx.client.query(
            `UPDATE app.contacts
                SET name=COALESCE($4,name),
                    telegram_username=COALESCE($5,telegram_username),
                    phone=COALESCE($6,phone),
                    data=jsonb_set(COALESCE(data,'{}'::jsonb),'{telegram_chat_id}',to_jsonb($7::text),true),
                    updated_at=now()
              WHERE id=$1 AND tenant_id=$2 AND workspace_id=$3
              RETURNING id`,
            [matchedContact.rows[0].id,context.tenantId,context.workspaceId,
             normalized.fromUser || null,normalized.username,normalized.phone,chatId]
          )
        : await tx.client.query(
            `INSERT INTO app.contacts
               (tenant_id,workspace_id,name,phone,telegram_username,data)
             VALUES ($1,$2,$3,$4,$5,jsonb_build_object('telegram_chat_id',$6::text))
             ON CONFLICT (workspace_id,phone) WHERE phone IS NOT NULL
             DO UPDATE SET telegram_username=COALESCE(EXCLUDED.telegram_username,app.contacts.telegram_username),
                           data=jsonb_set(COALESCE(app.contacts.data,'{}'::jsonb),'{telegram_chat_id}',to_jsonb($6::text),true),
                           updated_at=now()
             RETURNING id`,
            [context.tenantId,context.workspaceId,normalized.fromUser || normalized.username || chatId,
             normalized.phone,normalized.username,chatId]
          );
      if (!contact.rows[0]) throw new Error("Could not resolve inbound Telegram Contact");
      const contactId = String(contact.rows[0].id);
      const contactName = normalized.legacyProjection?.contactName || normalized.fromUser || normalized.username || chatId;
      const lead = await upsertLead(tx, context.tenantId, context.workspaceId!, "telegram",
        contactId, contactName, "telegram:" + chatId);
      const conversation = await upsertConversation(tx, context.tenantId, context.workspaceId!, "telegram",
        contactId, lead.id, accountId + ":" + chatId);
      const projectionText = text?.trim() ? text : attachments.length ? "Вложение без текста" : null;
      if (projectionAgent && !projectionText) throw new Error("Inbound Telegram event has no text or attachment for a complete Conversation projection");
      const messageData: Record<string,unknown> = {
        provider: "telegram", accountId, chatId, messageId, username: normalized.username,
        chatType: event.chatType ?? null
      };
      if (projectionAgent && projectionText) {
        messageData.legacyMessage = {
          from:"client",text:projectionText,time:normalized.occurredAt,
          date:normalized.occurredAt.slice(0,10),...(attachments.length ? {attachments} : {})
        };
      }
      const message = await tx.client.query(
        `INSERT INTO app.messages (tenant_id, workspace_id, conversation_id, direction, text, data)
         VALUES ($1,$2,$3,'in',$4,$5::jsonb) RETURNING id`,
        [context.tenantId, context.workspaceId, conversation.id, text,JSON.stringify(messageData)]
      );
      await persistInboundAttachmentBlobs(tx,context.tenantId,context.workspaceId!,String(message.rows[0].id),attachments,suppliedAttachments);
      if (projectionAgent && normalized.legacyProjection && projectionText) {
        await persistInboundLegacyProjections({
          tx,tenantId:context.tenantId,workspaceId:context.workspaceId!,channel:"telegram",
          leadId:lead.id,leadCreated:lead.created,conversationId:conversation.id,
          conversationCreated:conversation.created,externalId:accountId+":"+chatId,
          seed:normalized.legacyProjection,targetAgentId:projectionAgent.targetAgentId,
          agentInstruction:projectionAgent.instruction,occurredAt:normalized.occurredAt,
          messageText:projectionText,attachments,telegramChatId:chatId,telegramUsername:normalized.username ?? undefined
        });
      }
      await tx.client.query(
        "UPDATE app.channel_messages SET lead_id = $1, conversation_id = $2 WHERE id = $3",
        [lead.id, conversation.id, stored.rows[0].id]
      );
      await tx.audit({
        action: "channel.telegram.ingested", entityType: "channel_message",
        entityId: String(stored.rows[0].id),
        payload: { leadId:lead.id, conversationId:conversation.id, messageId: String(message.rows[0].id), accountId, chatId }
      });
      await tx.outbox({
        eventType: "channel.telegram.received",
        payload: { channelMessageId: String(stored.rows[0].id), messageId: String(message.rows[0].id), leadId:lead.id, conversationId:conversation.id }
      });
      if (context.principal === "worker" && event.updateId !== undefined) {
        await advanceAccountCursor(tx,context.tenantId,context.workspaceId!,bindingId,TELEGRAM_ACCOUNT_CURSOR_KIND,TELEGRAM_ACCOUNT_CURSOR_EPOCH,event.updateId,{updateId:event.updateId});
      }
      await markInboxApplied(tx, inbox.id);
      return {
        duplicate: false, inboxId: inbox.id, leadId:lead.id, leadCreated:lead.created, conversationId:conversation.id,
        providerMessageId: String(stored.rows[0].id)
      };
    }
  });
}
