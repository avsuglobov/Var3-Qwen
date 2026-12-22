import { z } from "zod";
import { guardSessionApi, guardTenantApi, sessionContextOf } from "@/lib/server/auth";
import { errorResponse, readJsonBody } from "@/lib/server/store";
import { workspaceContext, DEFAULT_WORKSPACE_ID } from "@/lib/server/workspaces/context";
import { provisionTenantWorkspace } from "@/lib/server/tenant-control-plane";

/**
 * Workspace discovery is bounded by durable Tenant membership and approved mappings.
 * Legacy workspace_members alone is not an authorization source for Tenant discovery.
 */
export async function GET(req: Request) {
  const denied = await guardSessionApi(req);
  if (denied) return denied;
  try {
    const ctx = sessionContextOf(req);
    if (!ctx) {
      return Response.json({
        workspaces: [],
        activeWorkspaceId: null,
        defaultWorkspaceId: DEFAULT_WORKSPACE_ID
      });
    }
    const { listRuntimeTenantWorkspaces } = await import("@/lib/server/tenant-context-store");
    const list = await listRuntimeTenantWorkspaces(ctx.user.id);
    return Response.json({
      workspaces: list,
      activeWorkspaceId: ctx.session.workspaceId ?? null,
      defaultWorkspaceId: DEFAULT_WORKSPACE_ID
    });
  } catch (e) {
    return errorResponse(e);
  }
}

const createWorkspaceSchema = z.object({
  name: z.string().trim().min(1).max(100)
}).strict();

/**
 * Creates a Workspace only inside the Tenant established by guardTenantApi.
 * Tenant ownership is never accepted from the request body. The service rechecks
 * active Tenant Admin authority and commits Workspace, membership, mapping and
 * audit atomically; the shared "default" compatibility Workspace is never used.
 */
export async function POST(req: Request): Promise<Response> {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  try {
    const actor = sessionContextOf(req);
    const tenantId = workspaceContext()?.tenantId;
    if (!actor || !tenantId) {
      return Response.json({ code: "tenant_context_required" }, { status: 403 });
    }

    const parsed = createWorkspaceSchema.safeParse(await readJsonBody(req));
    if (!parsed.success) {
      return Response.json({ code: "validation_error", message: "Укажите название Workspace (1–100 символов)" }, { status: 400 });
    }

    const created = await provisionTenantWorkspace({
      actorUserId: actor.user.id,
      tenantId,
      name: parsed.data.name
    });
    return Response.json({ ok: true, workspace: { id: created.workspaceId, name: parsed.data.name, slug: created.slug } }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
