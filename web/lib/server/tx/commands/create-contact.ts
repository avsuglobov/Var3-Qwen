import { randomUUID } from "node:crypto";
import { executeCommand, type CommandResult, type TxPool } from "../tm";
import type { VerifiedTacContext } from "../../tac/issuer";

export interface CreateContactInput {
  name: string;
  email?: string | null;
  phone?: string | null;
  telegramUsername?: string | null;
  data?: Record<string, unknown>;
}

export interface CreateContactResult {
  contactId: string;
}

function validate(input: CreateContactInput): void {
  if (typeof input.name !== "string" || input.name.trim().length < 1 || input.name.length > 200) {
    throw new Error("Contact name must contain 1..200 characters");
  }
  if (![input.email, input.phone, input.telegramUsername].some(
    (value) => typeof value === "string" && value.trim().length > 0
  )) {
    throw new Error("Contact requires email, phone, or Telegram username");
  }
  if (input.data !== undefined && (!input.data || Array.isArray(input.data) || typeof input.data !== "object")) {
    throw new Error("Contact data must be a JSON object");
  }
}

/**
 * First migrated producer vertical slice: contact domain write, audit and
 * contact.created outbox event share one TX-2 and one durable operation
 * receipt. Caller must supply a server-verified Workspace TAC context.
 */
export async function createContactWithOutbox(
  pool: TxPool,
  context: VerifiedTacContext,
  keyId: string,
  idempotencyKey: string,
  input: CreateContactInput
): Promise<CommandResult<CreateContactResult>> {
  validate(input);
  if (context.scope !== "workspace" || !context.workspaceId) {
    throw new Error("Contact creation requires a verified Workspace TAC");
  }
  if (input.data !== undefined) {
    const prototype = Object.getPrototypeOf(input.data);
    if (prototype !== Object.prototype && prototype !== null) {
      throw new Error("Contact data must be a plain JSON object");
    }
    try { JSON.stringify(input.data); } catch {
      throw new Error("Contact data must be JSON serializable");
    }
  }
  const contactId = randomUUID();
  const payload = {
    name: input.name.trim(),
    email: input.email?.trim() || null,
    phone: input.phone?.trim() || null,
    telegramUsername: input.telegramUsername?.trim() || null,
    data: input.data ?? {}
  };

  return executeCommand(pool, {
    namespace: "crm.contacts.create",
    context,
    keyId,
    idempotencyKey,
    payload,
    execute: async (tx) => {
      const inserted = await tx.client.query(
        `INSERT INTO app.contacts
           (id, tenant_id, workspace_id, name, email, phone, telegram_username, data)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb)
         RETURNING id`,
        [contactId, context.tenantId, context.workspaceId, payload.name,
         payload.email, payload.phone, payload.telegramUsername, JSON.stringify(payload.data)]
      );
      if (inserted.rowCount !== 1) throw new Error("Contact insert did not create exactly one row");
      await tx.audit({
        action: "contact.created",
        entityType: "contact",
        entityId: contactId,
        payload: { name: payload.name }
      });
      const eventId = randomUUID();
      await tx.outbox({
        id: eventId,
        eventType: "contact.created",
        payload: {
          eventId,
          contactId,
          tenantId: context.tenantId,
          workspaceId: context.workspaceId,
          name: payload.name
        }
      });
      return { contactId };
    }
  });
}
