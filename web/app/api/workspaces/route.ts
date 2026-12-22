import { guardSessionApi, guardTenantApi, sessionContextOf } from "@/lib/server/auth";
import { errorResponse } from "@/lib/server/store";
import { DEFAULT_WORKSPACE_ID } from "@/lib/server/workspaces/context";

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
        activeWorkspaceId: DEFAULT_WORKSPACE_ID,
        defaultWorkspaceId: DEFAULT_WORKSPACE_ID
      });
    }
    const { listRuntimeTenantWorkspaces } = await import("@/lib/server/tenant-context-store");
    const list = await listRuntimeTenantWorkspaces(ctx.user.id);
    return Response.json({
      workspaces: list,
      activeWorkspaceId: ctx.session.workspaceId ?? DEFAULT_WORKSPACE_ID,
      defaultWorkspaceId: DEFAULT_WORKSPACE_ID
    });
  } catch (e) {
    return errorResponse(e);
  }
}

/**
 * Workspace creation is intentionally withheld until a single transactional service
 * can create the Workspace, pending Tenant mapping, and audit record atomically.
 * The former implementation created a legacy Workspace plus workspace_members only,
 * leaving it unowned by any Tenant and outside the durable control-plane lifecycle.
 */
export async function POST(req: Request) {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  return Response.json({
    code: "tenant_provisioning_unavailable",
    message: "Создание Workspace временно недоступно до внедрения атомарного Tenant provisioning"
  }, { status: 409 });
}
