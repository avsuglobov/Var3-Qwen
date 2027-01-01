import { createHash } from "node:crypto";
import { DEFAULT_WORKSPACE_ID, workspaceContext } from "@/lib/server/workspaces/context";
import { withTenantSideEffectFence } from "@/lib/server/tenant-side-effect-fence";

export type InboundProvider = "imap" | "telegram" | "webhook";
export type InboundDeliveryKind = "uid" | "message_id" | "update_id" | "message_id_telegram" | "delivery_id";

export interface InboundTransactionClient {
  query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[]; rowCount?: number | null }>;
}

export interface InboundDeliveryInput {
  provider: InboundProvider;
  sourceId: string;
  deliveryKind: InboundDeliveryKind;
  accountKey: string;
  payload: unknown;
  /** Provider cursor after this delivery; persisted only after apply() succeeds. */
  cursor?: unknown;
  /** Monotonic numeric ordering (IMAP UID / Telegram update offset); prevents stale workers regressing it. */
  cursorOrder?: number;
}

export type InboundDeliveryResult<T> =
  | { duplicate: true; value: null }
  | { duplicate: false; value: T };

/**
 * Atomically claim an inbound delivery, apply its domain writes and advance its source
 * cursor. apply() MUST use the supplied transaction client for message/lead/event writes;
 * it must not call the snapshot Store API or perform network I/O.
 *
 * The lifecycle fence and inbox receipt share the same PostgreSQL transaction, so a
 * revoked Tenant cannot commit new inbound effects and a crash rolls back receipt,
 * domain writes and cursor together.
 */
export async function withInboundDeliveryTransaction<T>(
  input: InboundDeliveryInput,
  apply: (client: InboundTransactionClient) => Promise<T>
): Promise<InboundDeliveryResult<T>> {
  if (!input.sourceId.trim() || input.sourceId.length > 500) throw new Error("Invalid inbound source id");
  if (!input.accountKey.trim() || input.accountKey.length > 300) throw new Error("Invalid inbound account key");
  const serialized = JSON.stringify(input.payload);
  if (typeof serialized !== "string") throw new Error("Inbound payload must be JSON serializable");
  const payloadHash = createHash("sha256").update(serialized).digest("hex");
  const context = workspaceContext();
  const workspaceId = context?.workspaceId ?? DEFAULT_WORKSPACE_ID;

  return withTenantSideEffectFence({
    tenantId: context?.tenantId ?? null,
    workspaceId,
    sideEffect: async (client) => {
      const receipt = await client.query(
        `INSERT INTO inbound_delivery_inbox
           (workspace_id, provider, source_id, delivery_kind, payload_sha256)
         VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (workspace_id, provider, source_id) DO NOTHING
         RETURNING source_id`,
        [workspaceId, input.provider, input.sourceId, input.deliveryKind, payloadHash]
      );
      if (!receipt.rows[0]) {
        const existing = await client.query(
          `SELECT payload_sha256 FROM inbound_delivery_inbox
            WHERE workspace_id=$1 AND provider=$2 AND source_id=$3`,
          [workspaceId, input.provider, input.sourceId]
        );
        if (!existing.rows[0] || String(existing.rows[0].payload_sha256) !== payloadHash) {
          throw new Error("Inbound idempotency key was reused with a different payload");
        }
        return { duplicate: true, value: null } as const;
      }

      const value = await apply(client);
      if (input.cursor !== undefined) {
        if (!Number.isSafeInteger(input.cursorOrder) || input.cursorOrder! < 0) throw new Error("A monotonic cursorOrder is required when advancing an inbound cursor");
        const cursor = JSON.stringify(input.cursor);
        if (typeof cursor !== "string") throw new Error("Inbound cursor must be JSON serializable");
        await client.query(
          `INSERT INTO inbound_source_cursors
             (workspace_id, provider, account_key, cursor_value, cursor_order, updated_at)
           VALUES ($1,$2,$3,$4::jsonb,$5,now())
           ON CONFLICT (workspace_id, provider, account_key)
           DO UPDATE SET cursor_value=excluded.cursor_value, cursor_order=excluded.cursor_order, updated_at=now()
           WHERE inbound_source_cursors.cursor_order IS NULL
              OR excluded.cursor_order >= inbound_source_cursors.cursor_order`,
          [workspaceId, input.provider, input.accountKey, cursor, input.cursorOrder]
        );
      }
      await client.query(
        `UPDATE inbound_delivery_inbox SET processed_at=now()
          WHERE workspace_id=$1 AND provider=$2 AND source_id=$3`,
        [workspaceId, input.provider, input.sourceId]
      );
      return { duplicate: false, value } as const;
    }
  });
}
