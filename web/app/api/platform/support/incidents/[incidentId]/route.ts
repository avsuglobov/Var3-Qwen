import { z } from "zod";
import { guardStrictPlatformOperatorApi, sessionContextOf } from "@/lib/server/auth";
import { errorResponse, getServerStore, readJsonBody } from "@/lib/server/store";

type QueryResult = { rows: Record<string, unknown>[] };
type Client = { query(sql: string, values?: unknown[]): Promise<QueryResult> };
type Db = Client & { transaction<T>(fn: (client: Client) => Promise<T>): Promise<T>; whenReady?: () => Promise<void> };

const updateSchema = z.object({
  eventId: z.string().uuid(),
  status: z.enum(["investigating", "identified", "monitoring", "resolved"]),
  message: z.string().trim().min(1).max(4000),
  publicVisible: z.boolean().optional()
}).strict();

function database(): Db {
  const driver = getServerStore().driver as unknown as Partial<Db> & { name?: string };
  if (driver.name !== "postgres" || typeof driver.query !== "function" || typeof driver.transaction !== "function") {
    throw new Error("PostgreSQL support control plane is unavailable");
  }
  return driver as Db;
}

type Context = { params: Promise<{ incidentId: string }> };

/** PATCH /api/platform/support/incidents/:incidentId — append an idempotent operator update. */
export async function PATCH(req: Request, context: Context): Promise<Response> {
  const denied = await guardStrictPlatformOperatorApi(req);
  if (denied) return denied;
  const actor = sessionContextOf(req);
  if (!actor || actor.user.id === "pending-pin") return Response.json({ code: "authentication_required" }, { status: 401 });
  try {
    const { incidentId } = await context.params;
    if (!z.string().uuid().safeParse(incidentId).success) return Response.json({ code: "validation_error" }, { status: 400 });
    const parsed = updateSchema.safeParse(await readJsonBody(req));
    if (!parsed.success) return Response.json({ code: "validation_error", message: "Invalid incident update" }, { status: 400 });
    const input = parsed.data;
    const db = database();
    await db.whenReady?.();
    const result = await db.transaction(async tx => {
      const current = await tx.query(
        "SELECT id,status,public_visible FROM saas_support_incidents WHERE id=$1 FOR UPDATE",
        [incidentId]
      );
      if (!current.rows[0]) return null;
      const inserted = await tx.query(
        "INSERT INTO saas_support_incident_updates(id,incident_id,status,message,created_by) VALUES($1,$2,$3,$4,$5) ON CONFLICT(id) DO NOTHING RETURNING id",
        [input.eventId, incidentId, input.status, input.message, actor.user.id]
      );
      if (!inserted.rows[0]) {
        const previous = await tx.query(
          "SELECT incident_id,status,message,created_by FROM saas_support_incident_updates WHERE id=$1",
          [input.eventId]
        );
        const event = previous.rows[0];
        if (!event || String(event.incident_id) !== incidentId || String(event.status) !== input.status ||
            String(event.message) !== input.message || String(event.created_by) !== actor.user.id ||
            (input.publicVisible !== undefined && Boolean(current.rows[0].public_visible) !== input.publicVisible)) {
          throw new Error("Incident event idempotency conflict");
        }
        return { incidentId, status: input.status, idempotent: true };
      }
      const updated = await tx.query(
        "UPDATE saas_support_incidents SET status=$2, resolved_at=CASE WHEN $2='resolved' THEN COALESCE(resolved_at,now()) ELSE NULL END, public_visible=COALESCE($3,public_visible) WHERE id=$1 RETURNING public_visible",
        [incidentId, input.status, input.publicVisible ?? null]
      );
      if (updated.rows[0]?.public_visible === true) {
        await tx.query(
          "INSERT INTO saas_support_notifications(id,tenant_id,incident_id,channel,recipient_ref,event_type,status,attempts) SELECT gen_random_uuid(),s.tenant_id,$1,'in_app',s.recipient_ref,'incident.updated','sent',1 FROM saas_support_notification_subscriptions s WHERE s.enabled=TRUE AND s.channel='in_app' AND s.event_types @> '[\"incident.updated\"]'::jsonb",
          [incidentId]
        );
      }
      return { incidentId, status: input.status, idempotent: false };
    });
    if (!result) return Response.json({ code: "incident_not_found" }, { status: 404 });
    return Response.json(result);
  } catch (error) {
    if (error instanceof Error && error.message === "Incident event idempotency conflict") {
      return Response.json({ code: "incident_event_conflict" }, { status: 409 });
    }
    return errorResponse(error);
  }
}
