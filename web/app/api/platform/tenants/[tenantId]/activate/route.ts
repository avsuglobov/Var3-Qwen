import { z } from "zod";
import { guardStrictPlatformOperatorApi, sessionContextOf } from "@/lib/server/auth";
import { activatePendingTenant } from "@/lib/server/tenant-activation";
import { errorResponse, readJsonBody } from "@/lib/server/store";

type Ctx = { params: Promise<{ tenantId: string }> };
const requestSchema = z.object({}).strict();

/** POST /api/platform/tenants/[tenantId]/activate — explicit Platform Operator approval. */
export async function POST(req: Request, ctx: Ctx): Promise<Response> {
  const denied = await guardStrictPlatformOperatorApi(req);
  if (denied) return denied;

  const actor = sessionContextOf(req);
  if (!actor || actor.user.id === "pending-pin") {
    return Response.json({ code: "authentication_required" }, { status: 401 });
  }

  try {
    const body = await readJsonBody(req);
    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) {
      return Response.json({ code: "validation_error", message: "Тело запроса должно быть пустым объектом" }, { status: 400 });
    }
    const { tenantId } = await ctx.params;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(tenantId)) {
      return Response.json({ code: "validation_error" }, { status: 400 });
    }

    const activated = await activatePendingTenant({ actorUserId: actor.user.id, tenantId });
    return Response.json({
      ok: true,
      tenant: {
        id: activated.tenantId,
        status: activated.status,
        generationEpoch: activated.generationEpoch
      }
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "Active platform operator grant required") {
      return Response.json({ code: "platform_operator_required" }, { status: 403 });
    }
    if (message === "Tenant not found") {
      return Response.json({ code: "tenant_not_found" }, { status: 404 });
    }
    if (message === "Tenant is not pending" || message === "Tenant activation state changed; retry after review") {
      return Response.json({ code: "tenant_not_pending" }, { status: 409 });
    }
    if (message === "Tenant must retain at least one active Tenant Admin before activation") {
      return Response.json({ code: "tenant_admin_required" }, { status: 409 });
    }
    if (message === "Тело запроса не является корректным JSON") return errorResponse(error);
    return Response.json({ code: "internal_error" }, { status: 500 });
  }
}
