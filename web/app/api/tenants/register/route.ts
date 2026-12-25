import { z } from "zod";
import { guardSessionApi, sessionContextOf } from "@/lib/server/auth";
import { errorResponse, readJsonBody } from "@/lib/server/store";
import { registerGreenfieldTenant } from "@/lib/server/tenant-registration";

const registrationSchema = z.object({
  name: z.string().trim().min(1).max(100)
}).strict();

/**
 * POST /api/tenants/register
 * Requires a verified account session. Creates a pending Tenant and its first
 * Tenant Admin membership atomically. Platform approval is required before the
 * Tenant can become active or create a Workspace.
 */
export async function POST(req: Request): Promise<Response> {
  const denied = await guardSessionApi(req);
  if (denied) return denied;

  const actor = sessionContextOf(req);
  if (!actor || actor.user.id === "pending-pin") {
    return Response.json({ code: "authentication_required" }, { status: 401 });
  }

  try {
    const parsed = registrationSchema.safeParse(await readJsonBody(req));
    if (!parsed.success) {
      return Response.json({ code: "validation_error", message: "Укажите название Tenant (1–100 символов)" }, { status: 400 });
    }
    const created = await registerGreenfieldTenant({
      actorUserId: actor.user.id,
      name: parsed.data.name
    });
    return Response.json({
      ok: true,
      tenant: {
        id: created.tenantId,
        name: parsed.data.name,
        status: created.status,
        generationEpoch: created.generationEpoch
      },
      replayed: created.replayed,
      membership: { role: "tenant_admin", status: "active", scopeGenerationEpoch: created.generationEpoch },
      nextAction: "platform_approval_required"
    }, { status: created.replayed ? 200 : 202 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("Multiple Tenant registrations exist")) {
      return Response.json({ code: "tenant_registration_conflict" }, { status: 409 });
    }
    return errorResponse(error);
  }
}
