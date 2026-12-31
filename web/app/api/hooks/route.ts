import { errorResponse, readJsonBody } from "@/lib/server/store";
import { withRequiredTenantWorkspace } from "@/lib/server/auth";
import { createHook, hooksSafeList, MAX_HOOKS } from "@/lib/server/hooks";
import { currentWorkspaceOrDefault, registerPublicRoute } from "@/lib/server/workspaces";
import { logAudit } from "@/lib/server/audit-log";

/**
 * Tenant-scoped incoming webhook management. Every handler executes inside the
 * durably resolved Tenant/Workspace context; open/default compatibility mode is denied.
 */

export async function GET(req: Request): Promise<Response> {
  return withRequiredTenantWorkspace(req, undefined, async () => {
    try {
      return Response.json({ hooks: hooksSafeList() });
    } catch (e) {
      return errorResponse(e);
    }
  });
}

export async function POST(req: Request): Promise<Response> {
  return withRequiredTenantWorkspace(req, "manager", async () => {
    try {
      const body = await (await readJsonBody(req)) as { name?: unknown };
      const name = typeof body.name === "string" ? body.name.trim() : "";
      if (!name || name.length > 120) {
        return Response.json({ code: "bad_request", message: "Укажите название (1–120 знаков)" }, { status: 400 });
      }
      try {
        const hook = createHook(name);
        await registerPublicRoute("hook", hook.id, currentWorkspaceOrDefault());
        logAudit({ action: "webhook.create", targetType: "webhook", targetId: hook.id, summary: `Создан вебхук «${hook.name}»`, req });
        return Response.json(hook, { status: 201 });
      } catch (e) {
        const message = e instanceof Error ? e.message : "неизвестная ошибка";
        if (message.includes("нельзя")) {
          return Response.json({ code: "limit_reached", message: `Больше ${MAX_HOOKS} вебхуков создать нельзя` }, { status: 409 });
        }
        throw e;
      }
    } catch (e) {
      return errorResponse(e);
    }
  });
}
