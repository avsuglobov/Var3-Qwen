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

async function writeLeadEvent(tx: TxHandle, tenantId: string, workspaceId: string, leadId: string, event: Lead["events"][number]): Promise<void> {
  await tx.client.query(
    `INSERT INTO app.lead_events (tenant_id, workspace_id, lead_id, event_code, payload, occurred_at)
     VALUES ($1, $2, $3, 'crm.lead.event', $4::jsonb, now())`,
    [tenantId, workspaceId, leadId, JSON.stringify(event)]
  );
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
      const existing = await tx.client.query(
        `SELECT id, data FROM app.leads
          WHERE tenant_id = $1 AND workspace_id = $2 AND data->>'legacy_id' = $3
          FOR UPDATE`,
        [context.tenantId, context.workspaceId, payload.id]
      );
      if (existing.rows.length) {
        throw new Error("CRM lead source ID already exists in this Tenant Workspace");
      }

      let contactId: string | null = null;
      if (payload.email || payload.phone || payload.telegramUsername) {
        const inserted = await tx.client.query(
          `INSERT INTO app.contacts
             (tenant_id, workspace_id, name, email, phone, telegram_username, data)
           VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb)
           ON CONFLICT DO NOTHING
           RETURNING id`,
          [context.tenantId, context.workspaceId, payload.name, payload.email ?? null,
           payload.phone ?? null, payload.telegramUsername ?? null,
           JSON.stringify({ source: "crm.leads.create", legacy_lead_id: payload.id })]
        );
        contactId = inserted.rows[0] ? String(inserted.rows[0].id) : null;
        if (!contactId) {
          const found = await tx.client.query(
            `SELECT id FROM app.contacts
              WHERE tenant_id = $1 AND workspace_id = $2
                AND (($3::text IS NOT NULL AND lower(email) = lower($3))
                  OR ($4::text IS NOT NULL AND phone = $4)
                  OR ($5::text IS NOT NULL AND lower(telegram_username) = lower($5)))
              FOR UPDATE`,
            [context.tenantId, context.workspaceId, payload.email ?? null,
             payload.phone ?? null, payload.telegramUsername ?? null]
          );
          if (found.rows.length !== 1) {
            throw new Error("CRM email/phone identity matches zero or multiple contacts; explicit reconciliation is required");
          }
          contactId = String(found.rows[0].id);
        }
      }

      const tcId = randomUUID();
      const { id: sourceId, name, channel, stageId, funnelId, agentId, value, events, ...rest } = payload;
      const data = { ...rest, legacy_id: sourceId, source_channel: channel, stageId, funnelId, agentId, events, legacyProjection: createTcLegacyLeadProjection(payload) };
      await tx.client.query(
        `INSERT INTO app.leads
           (id, tenant_id, workspace_id, contact_id, name, channel, stage, stage_id, funnel_id, value, data)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb)`,
        [tcId, context.tenantId, context.workspaceId, contactId, name,
         dbChannel(channel), stageId, stageId, funnelId, value ?? null, JSON.stringify(data)]
      );
      for (const event of events) await writeLeadEvent(tx, context.tenantId, context.workspaceId!, tcId, event);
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
        `SELECT id, name, channel, stage, funnel_id, value, data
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
      const data = {
        ...(row.data as Record<string, unknown>),
        ...patch,
        legacyProjection: createTcLegacyLeadProjection(updatedDto)
      };
      const name = typeof patch.name === "string" ? patch.name : String(row.name);
      const channel = patch.channel ? dbChannel(patch.channel) : String(row.channel);
      const stage = typeof patch.stageId === "string" ? patch.stageId : String(row.stage);
      const funnelId = typeof patch.funnelId === "string" ? patch.funnelId : String(row.funnel_id);
      const value = Object.prototype.hasOwnProperty.call(patch, "value") ? patch.value ?? null : row.value;
      await tx.client.query(
        `UPDATE app.leads
            SET name=$4, channel=$5, stage=$6, stage_id=$6, funnel_id=$7, value=$8, data=$9::jsonb, updated_at=now()
          WHERE tenant_id=$1 AND workspace_id=$2 AND id=$3`,
        [context.tenantId, context.workspaceId, String(row.id), name, channel, stage, funnelId, value, JSON.stringify(data)]
      );
      if (patch.events) {
        const previous = Array.isArray((row.data as Record<string, unknown>).events)
          ? (row.data as Record<string, unknown>).events as Lead["events"]
          : [];
        const additions = patch.events.filter((event) =>
          !previous.some((existing) => JSON.stringify(existing) === JSON.stringify(event))
        );
        for (const event of additions) await writeLeadEvent(tx, context.tenantId, context.workspaceId!, String(row.id), event);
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
