import { randomUUID } from "node:crypto";
import { z } from "zod";
import { guardStrictPlatformOperatorApi, sessionContextOf } from "@/lib/server/auth";
import { errorResponse, getServerStore, readJsonBody } from "@/lib/server/store";

type QueryResult = { rows: Record<string, unknown>[] };
type Client = { query(sql: string, values?: unknown[]): Promise<QueryResult> };
type Db = Client & { transaction<T>(fn: (client: Client) => Promise<T>): Promise<T>; whenReady?: () => Promise<void> };

const createSchema = z.object({
  incidentKey: z.string().trim().min(3).max(80).regex(/^[a-z0-9][a-z0-9._-]*$/),
  title: z.string().trim().min(1).max(200),
  severity: z.enum(["minor", "major", "critical"]),
  summary: z.string().max(4000).default(""),
  publicVisible: z.boolean().default(false)
}).strict();

function database(): Db {
  const driver = getServerStore().driver as unknown as Partial<Db> & { name?: string };
  if (driver.name !== "postgres" || typeof driver.query !== "function" || typeof driver.transaction !== "function") {
    throw new Error("PostgreSQL support control plane is unavailable");
  }
  return driver as Db;
}

/** POST /api/platform/support/incidents — platform-operator-only incident authoring. */
export async function POST(req: Request): Promise<Response> {
  const denied = await guardStrictPlatformOperatorApi(req);
  if (denied) return denied;
  const actor = sessionContextOf(req);
  if (!actor || actor.user.id === "pending-pin") return Response.json({ code: "authentication_required" }, { status: 401 });
  try {
    const parsed = createSchema.safeParse(await readJsonBody(req));
    if (!parsed.success) return Response.json({ code: "validation_error", message: "Invalid incident definition" }, { status: 400 });
    const input = parsed.data;
    const db = database();
    await db.whenReady?.();
    const result = await db.transaction(async tx => {
      const inserted = await tx.query(
        "INSERT INTO saas_support_incidents(id,incident_key,title,severity,status,summary,started_at,public_visible) VALUES($1,$2,$3,$4,'investigating',$5,now(),$6) ON CONFLICT(incident_key) DO NOTHING RETURNING id,incident_key,title,severity,status,summary,started_at,public_visible",
        [randomUUID(), input.incidentKey, input.title, input.severity, input.summary, input.publicVisible]
      );
      if (inserted.rows[0]) {
        await tx.query(
          "INSERT INTO saas_support_incident_updates(id,incident_id,status,message,created_by) VALUES($1,$2,'investigating',$3,$4)",
          [randomUUID(), inserted.rows[0].id, input.summary || "Incident created", actor.user.id]
        );
        if (input.publicVisible) {
          await tx.query(
            "INSERT INTO saas_support_notifications(id,tenant_id,incident_id,channel,recipient_ref,event_type,status,attempts) SELECT gen_random_uuid(),s.tenant_id,$1,'in_app',s.recipient_ref,'incident.updated','sent',1 FROM saas_support_notification_subscriptions s WHERE s.enabled=TRUE AND s.channel='in_app' AND s.event_types @> '[\"incident.updated\"]'::jsonb",
            [inserted.rows[0].id]
          );
        }
        return { incident: inserted.rows[0], idempotent: false };
      }
      const existing = await tx.query(
        "SELECT id,incident_key,title,severity,status,summary,started_at,public_visible FROM saas_support_incidents WHERE incident_key=$1 FOR UPDATE",
        [input.incidentKey]
      );
      const row = existing.rows[0];
      if (!row) throw new Error("Incident insert conflict could not be resolved");
      const same = String(row.title) === input.title && String(row.severity) === input.severity &&
        String(row.summary) === input.summary && Boolean(row.public_visible) === input.publicVisible;
      if (!same) throw new Error("Incident key already exists with different content");
      return { incident: row, idempotent: true };
    });
    return Response.json(result, { status: result.idempotent ? 200 : 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "Incident key already exists with different content") {
      return Response.json({ code: "incident_key_conflict" }, { status: 409 });
    }
    return errorResponse(error);
  }
}
