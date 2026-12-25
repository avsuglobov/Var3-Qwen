import { z } from "zod";
import { guardSessionApi, sessionContextOf, sessionTokenOf, switchSessionWorkspace } from "@/lib/server/auth";
import { readAuthBlock, writeAuthBlock } from "@/lib/server/secrets";
import { errorResponse, getServerStore, readJsonBody } from "@/lib/server/store";
import { runWithoutWorkspace } from "@/lib/server/workspaces/context";
import { provisionFirstTenantWorkspace } from "@/lib/server/tenant-first-workspace";

const schema = z.object({ name: z.string().trim().min(1).max(100) }).strict();

/** POST /api/tenants/first-workspace — session-only Greenfield first Workspace provisioning. */
export async function POST(req: Request): Promise<Response> {
  const denied = await guardSessionApi(req);
  if (denied) return denied;
  const actor = sessionContextOf(req);
  if (!actor || actor.user.id === "pending-pin") {
    return Response.json({ code: "authentication_required" }, { status: 401 });
  }

  try {
    const parsed = schema.safeParse(await readJsonBody(req));
    if (!parsed.success) {
      return Response.json({ code: "validation_error", message: "Укажите название Workspace (1–100 символов)" }, { status: 400 });
    }
    const result = await provisionFirstTenantWorkspace({
      actorUserId: actor.user.id,
      name: parsed.data.name
    });

    const token = sessionTokenOf(req);
    if (!token) return Response.json({ code: "authentication_required" }, { status: 401 });
    const auth = runWithoutWorkspace(() => readAuthBlock());
    if (!auth) return Response.json({ code: "session_unavailable" }, { status: 503 });
    const sessionExists = auth.sessions.some((session) => session.token === token && session.userId === actor.user.id);
    if (!sessionExists) return Response.json({ code: "session_expired" }, { status: 401 });
    const next = switchSessionWorkspace(auth, token, result.workspaceId);
    runWithoutWorkspace(() => writeAuthBlock(next));
    await (getServerStore().driver as { flush?: () => Promise<void> }).flush?.();

    const body = {
      ok: true,
      workspace: { id: result.workspaceId, name: result.name, slug: result.slug },
      activeWorkspaceId: result.workspaceId
    };
    return Response.json(body, { status: result.replayed ? 200 : 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("Active Tenant Admin membership required")) {
      return Response.json({ code: "active_tenant_admin_required" }, { status: 403 });
    }
    if (message.includes("Ambiguous") || message.includes("Multiple approved Workspaces")) {
      return Response.json({ code: "first_workspace_conflict" }, { status: 409 });
    }
    console.error("[tenant/first-workspace] provisioning failed", error);
    return Response.json({ code: "unavailable", message: "Первоначальное создание Workspace временно недоступно" }, { status: 503 });
  }
}
