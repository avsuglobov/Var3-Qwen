import { randomUUID } from "node:crypto";
import { leadSchema, type Lead } from "@/lib/schemas";
import type { CommandSpec, TxHandle } from "../tm";
import type { TransactionContext } from "../context";
import { createTcLegacyLeadProjection, parseTcLegacyLeadProjection } from "../legacy-inbound-projection";

const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface CrmLeadPatch {
  name?: string;
  channel?: Lead["channel"];
  stageId?: string;
  funnelId?: string;
  agentId?: string;
  value?: number | null;
  lastActivity?: string | null;
  note?: string | null;
  email?: string | null;
  phone?: string | null;
  telegramChatId?: string | null;
  telegramUsername?: string | null;
  events?: Lead["events"];
  crmSync?: Lead["crmSync"];
}

function requireKey(value: string): string {
  const key = value.trim();
  if (!key || key.length > 160 || !/^[A-Za-z0-9._:-]+$/.test(key)) {
    throw new Error("A valid Idempotency-Key header is required for CRM lead mutations");
  }
  return key;
}

function dbChannel(channel: Lead["channel"]): string {
  switch (channel) {
    case "site": return "web_widget";
    case "phone": return "api";
    case "whatsapp": return "messenger";
    default: return channel;
  }
}

function assertScope(context: TransactionContext): void {
  if (context.scope !== "workspace" || !context.workspaceId ||
      ![context.actorId, context.tenantId, context.workspaceId].every((v) => UUID_RE.test(v))) {
    throw new Error("CRM lead commands require a mapped UUID Tenant/Workspace/user context");
  }
}

/**
 * Resolve legacy agent IDs only through an owner-approved mapping stored on the
 * target agent row. A matching name/UUID or an unapproved config entry is never
 * treated as identity evidence.
 */
async function resolveApprovedAgentId(tx: TxHandle, context: TransactionContext, sourceAgentId: string | undefined): Promise<string | null> {
  if (!sourceAgentId) return null;
  if (!context.sourceTenantId || !context.sourceWorkspaceId || !context.sourceGenerationEpoch) {
    throw new Error("CRM agent resolution requires the re-resolved W-3 source Workspace context");
  }
  const mapped = await tx.client.query(
    "SELECT target_agent_id FROM app.fn_w3_tc_agent_identity_resolve($1,$2,$3,$4)",
    [context.sourceTenantId, context.sourceWorkspaceId, context.sourceGenerationEpoch, sourceAgentId]
  );
  if (mapped.rows.length !== 1) {
    throw new Error("CRM agent source ID has no unique owner-approved Workspace crosswalk");
  }
  return String(mapped.rows[0].target_agent_id);
}

/** Keep normalized contact columns and the complete legacy Lead projection in sync. */
async function syncLeadContact(tx: TxHandle, context: TransactionContext, currentContactId: string | null, lead: Lead): Promise<string | null> {
  const hasIdentity = Boolean(lead.email || lead.phone || lead.telegramUsername || lead.telegramChatId);
  if (!hasIdentity) return null;
  const values = [context.tenantId, context.workspaceId, lead.name, lead.email ?? null, lead.phone ?? null, lead.telegramUsername ?? null];
  if (currentContactId) {
    const updated = await tx.client.query(
      `UPDATE app.contacts
          SET name=$3, email=$4, phone=$5, telegram_username=$6,
              data=CASE WHEN $8::text IS NULL THEN data - 'telegram_chat_id'
                        ELSE data || jsonb_build_object('telegram_chat_id',$8) END,
              updated_at=now()
        WHERE tenant_id=$1 AND workspace_id=$2 AND id=$7
        RETURNING id`,
      [...values, currentContactId, lead.telegramChatId ?? null]
    );
    if (updated.rows.length === 1) return String(updated.rows[0].id);
    throw new Error("CRM lead contact is missing from its Tenant Workspace");
  }
  const inserted = await tx.client.query(
    `INSERT INTO app.contacts
       (tenant_id, workspace_id, name, email, phone, telegram_username, data)
     VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb)
     ON CONFLICT DO NOTHING
     RETURNING id`,
    [...values, JSON.stringify({
      source: "crm.leads", legacy_lead_id: lead.id,
      ...(lead.telegramChatId ? { telegram_chat_id: lead.telegramChatId } : {})
    })]
  );
  if (inserted.rows.length === 1) return String(inserted.rows[0].id);
  const found = await tx.client.query(
    `SELECT id FROM app.contacts
      WHERE tenant_id=$1 AND workspace_id=$2
        AND (($3::text IS NOT NULL AND lower(email)=lower($3))
          OR ($4::text IS NOT NULL AND phone=$4)
          OR ($5::text IS NOT NULL AND lower(telegram_username)=lower($5))
          OR ($6::text IS NOT NULL AND data->>'telegram_chat_id'=$6))
      FOR UPDATE`,
    [context.tenantId, context.workspaceId, lead.email ?? null, lead.phone ?? null,
     lead.telegramUsername ?? null, lead.telegramChatId ?? null]
  );
  if (found.rows.length !== 1) {
    throw new Error("CRM contact identity matches zero or multiple contacts; explicit reconciliation is required");
  }
  return String(found.rows[0].id);
}

/**
 * CRM Lead create is a Transaction Core command. The source-facing legacy ID is
 * retained only as data. The authoritative row key is a TC UUID and all writes,
 * contact linkage, audit, outbox and receipt commit in one TX-2 transaction.
 */
export function createCrmLeadCommand(
  context: TransactionContext,
  keyId: string,
  idempotencyKey: string,
  input: Lead
): CommandSpec<Lead, Lead> {
  assertScope(context);
  const payload = leadSchema.parse(input);
  if (!ID_RE.test(payload.id)) throw new Error("Invalid source CRM lead id");
  return {
    namespace: "crm.leads.create",
    context,
    keyId,
    idempotencyKey: requireKey(idempotencyKey),
    payload,
    execute: async (tx) => {
      // Serialize the source-ID check so distinct idempotency keys cannot race-create duplicates.
      await tx.client.query(
        "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",
        [context.tenantId + ":" + context.workspaceId + ":" + payload.id]
      );
      const existing = await tx.client.query(
        `SELECT id, data FROM app.leads
          WHERE tenant_id = $1 AND workspace_id = $2 AND data->>'legacy_id' = $3
          FOR UPDATE`,
        [context.tenantId, context.workspaceId, payload.id]
      );
      if (existing.rows.length) {
        throw new Error("CRM lead source ID already exists in this Tenant Workspace");
      }

      const contactId = await syncLeadContact(tx, context, null, payload);
      const agentId = await resolveApprovedAgentId(tx, context, payload.agentId);

      const tcId = randomUUID();
      const { id: sourceId, name, channel, stageId, funnelId, agentId: sourceAgentId, value, events, ...rest } = payload;
      const data = { ...rest, legacy_id: sourceId, source_channel: channel, stageId, funnelId, agentId: sourceAgentId, events, legacyProjection: createTcLegacyLeadProjection(payload) };
      await tx.client.query(
`INSERT INTO app.leads
           (id, tenant_id, workspace_id, contact_id, agent_id, name, channel, stage, stage_id, funnel_id, value, data)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb)`,
        [tcId, context.tenantId, context.workspaceId, contactId, agentId, name,
         dbChannel(channel), stageId, stageId, funnelId, value ?? null, JSON.stringify(data)]
      );
      if (payload.events.length) {
        await tx.client.query("SELECT app.fn_append_user_lead_events($1,$2::jsonb)", [tcId, JSON.stringify(payload.events)]);
      }
      await tx.audit({
        action: "crm.lead.create",
        entityType: "lead",
        entityId: tcId,
        payload: { sourceId, channel: dbChannel(channel) }
      });
      await tx.outbox({
        eventType: "crm.lead.created",
        payload: { leadId: tcId, sourceId, name, channel: dbChannel(channel) }
      });
      return payload;
    }
  };
}

export function updateCrmLeadCommand(
  context: TransactionContext,
  keyId: string,
  idempotencyKey: string,
  sourceId: string,
  patchInput: CrmLeadPatch
): CommandSpec<{ sourceId: string; patch: CrmLeadPatch }, Lead> {
  assertScope(context);
  if (!ID_RE.test(sourceId)) throw new Error("Invalid source CRM lead id");
  const patch = leadSchema.omit({ id: true }).partial().strict().parse(patchInput);
  const allowed = new Set(["name","channel","stageId","funnelId","agentId","value","lastActivity","note","email","phone","telegramChatId","telegramUsername","events","crmSync"]);
  if (!patch || Object.keys(patch).length === 0 || Object.keys(patch).some((key) => !allowed.has(key))) {
    throw new Error("CRM lead patch is empty or contains unsupported fields");
  }
  const payload = { sourceId, patch };
  return {
    namespace: "crm.leads.update",
    context,
    keyId,
    idempotencyKey: requireKey(idempotencyKey),
    payload,
    execute: async (tx) => {
      const selected = await tx.client.query(
`SELECT id, contact_id, name, channel, stage, funnel_id, value, data
           FROM app.leads
          WHERE tenant_id = $1 AND workspace_id = $2 AND data->>'legacy_id' = $3
            AND data->>'deleted_at' IS NULL
          FOR UPDATE`,
        [context.tenantId, context.workspaceId, sourceId]
      );
      if (!selected.rows.length) throw new Error("CRM lead not found");
      const row = selected.rows[0];
      const currentDto = parseTcLegacyLeadProjection(row.data);
      const updatedDto = leadSchema.parse({ ...currentDto, ...patch });
      const previousEvents = currentDto.events ?? [];
      const nextEvents = updatedDto.events ?? [];
      const appendedEvents = nextEvents.length >= previousEvents.length &&
        previousEvents.every((event, index) => JSON.stringify(event) === JSON.stringify(nextEvents[index]))
        ? nextEvents.slice(previousEvents.length)
        : [];
      const data = {
        ...(row.data as Record<string, unknown>),
        ...patch,
        events: updatedDto.events,
        legacyProjection: createTcLegacyLeadProjection(updatedDto)
      };
      const contactId = await syncLeadContact(tx, context, row.contact_id ? String(row.contact_id) : null, updatedDto);
      const agentId = await resolveApprovedAgentId(tx, context, updatedDto.agentId);
      const name = typeof patch.name === "string" ? patch.name : String(row.name);
      const channel = patch.channel ? dbChannel(patch.channel) : String(row.channel);
      const stage = typeof patch.stageId === "string" ? patch.stageId : String(row.stage);
      const funnelId = typeof patch.funnelId === "string" ? patch.funnelId : String(row.funnel_id);
      const value = Object.prototype.hasOwnProperty.call(patch, "value") ? patch.value ?? null : row.value;
      await tx.client.query(
`UPDATE app.leads
            SET contact_id=$4, agent_id=$5, name=$6, channel=$7, stage=$8, stage_id=$8,
                funnel_id=$9, value=$10, data=$11::jsonb, updated_at=now()
          WHERE tenant_id=$1 AND workspace_id=$2 AND id=$3`,
        [context.tenantId, context.workspaceId, String(row.id), contactId, agentId, name,
         channel, stage, funnelId, value, JSON.stringify(data)]
      );
      if (appendedEvents.length) {
        await tx.client.query("SELECT app.fn_append_user_lead_events($1,$2::jsonb)", [String(row.id), JSON.stringify(appendedEvents)]);
      }
      await tx.audit({ action: "crm.lead.update", entityType: "lead", entityId: String(row.id), payload: { sourceId, fields: Object.keys(patch) } });
      await tx.outbox({ eventType: "crm.lead.updated", payload: { leadId: String(row.id), sourceId, fields: Object.keys(patch) } });
      return updatedDto;
    }
  };
}

export function archiveCrmLeadCommand(
  context: TransactionContext,
  keyId: string,
  idempotencyKey: string,
  sourceId: string
): CommandSpec<{ sourceId: string }, { id: string; archived: true }> {
  assertScope(context);
  if (!ID_RE.test(sourceId)) throw new Error("Invalid source CRM lead id");
  return {
    namespace: "crm.leads.archive",
    context,
    keyId,
    idempotencyKey: requireKey(idempotencyKey),
    payload: { sourceId },
    execute: async (tx) => {
      const selected = await tx.client.query(
        `SELECT id FROM app.leads
          WHERE tenant_id=$1 AND workspace_id=$2 AND data->>'legacy_id'=$3
            AND data->>'deleted_at' IS NULL
          FOR UPDATE`,
        [context.tenantId, context.workspaceId, sourceId]
      );
      if (!selected.rows.length) throw new Error("CRM lead not found");
      const tcId = String(selected.rows[0].id);
      await tx.client.query(
        `UPDATE app.leads
            SET data = data || jsonb_build_object('deleted_at', now()::text), updated_at=now()
          WHERE tenant_id=$1 AND workspace_id=$2 AND id=$3`,
        [context.tenantId, context.workspaceId, tcId]
      );
      await tx.audit({ action: "crm.lead.archive", entityType: "lead", entityId: tcId, payload: { sourceId } });
      await tx.outbox({ eventType: "crm.lead.archived", payload: { leadId: tcId, sourceId } });
      return { id: sourceId, archived: true };
    }
  };
}


/** One idempotent TX-2 unit for CSV/import batches; every row is still tenant-scoped and audited. */
export function createCrmLeadBatchCommand(
  context: TransactionContext,
  keyId: string,
  idempotencyKey: string,
  inputs: Lead[]
): CommandSpec<Lead[], Lead[]> {
  assertScope(context);
  if (!Array.isArray(inputs) || inputs.length < 1 || inputs.length > 250) {
    throw new Error("CRM lead batch must contain between 1 and 250 rows");
  }
  const payload = inputs.map((input) => leadSchema.parse(input));
  const ids = payload.map((lead) => lead.id);
  if (new Set(ids).size !== ids.length) throw new Error("CRM lead batch contains duplicate source IDs");
  return {
    namespace: "crm.leads.batch_create",
    context,
    keyId,
    idempotencyKey: requireKey(idempotencyKey),
    payload,
    execute: async (tx) => {
      const created: Lead[] = [];
      for (let index = 0; index < payload.length; index += 1) {
        const spec = createCrmLeadCommand(context, keyId, "batch-row-" + index, payload[index]);
        created.push(await spec.execute(tx));
      }
      return created;
    }
  };
}
