import { guardSessionApi, guardTenantApi, sessionContextOf } from "@/lib/server/auth";
import { errorResponse, getServerStore, readJsonBody } from "@/lib/server/store";
import { createWorkspace, listWorkspacesOfUser } from "@/lib/server/workspaces";
import { DEFAULT_WORKSPACE_ID } from "@/lib/server/workspaces/context";

/**
 * Маршруты workspace (Промпт 1.1 — Этап 1, Шаг 1/3).
 *
 * GET /api/workspaces — список workspace пользователя (membership) + активный workspace
 * сессии. Открытый режим (демо/e2e, блока auth нет) — default-режим без workspace.
 *
 * POST /api/workspaces { name } — создание workspace (только admin); создатель становится
 * его админом (workspace_members, роль admin). Данные нового workspace пусты (демо-фикстуры
 * движка) и изолированы от других арендаторов.
 */
export async function GET(req: Request) {
  // Workspace discovery is identity-scoped, not Tenant business-data access.
  // A freshly authenticated session has no active Workspace yet and must be able
  // to list its own memberships before POST /api/workspaces/switch establishes context.
  const denied = await guardSessionApi(req);
  if (denied) return denied;
  try {
    const ctx = sessionContextOf(req);
    const list = ctx ? await listWorkspacesOfUser(ctx.user.id) : [];
    return Response.json({
      workspaces: list,
      activeWorkspaceId: ctx?.session.workspaceId ?? DEFAULT_WORKSPACE_ID,
      defaultWorkspaceId: DEFAULT_WORKSPACE_ID
    });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: Request) {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  try {
    const ctx = sessionContextOf(req);
    if (!ctx) return Response.json({ message: "Требуется вход" }, { status: 401 });
    const body = (await readJsonBody(req)) as { name?: unknown };
    if (typeof body.name !== "string") return Response.json({ code: "validation", message: "Укажите название workspace" }, { status: 400 });
    const created = await createWorkspace(body.name, { userId: ctx.user.id, role: "admin" });
    // Postgres-драйвер: дождаться очереди персистентности (клиент увидит workspace сразу после ответа).
    await (getServerStore().driver as { flush?: () => Promise<void> }).flush?.();
    return Response.json({ workspace: created }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
