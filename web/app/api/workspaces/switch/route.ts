import { ApiError } from "@/lib/api/types";
import { guardSessionApi, sessionContextOf, sessionTokenOf, switchSessionWorkspace } from "@/lib/server/auth";
import { readAuthBlock, writeAuthBlock } from "@/lib/server/secrets";
import { errorResponse, getServerStore, readJsonBody } from "@/lib/server/store";
import { DEFAULT_WORKSPACE_ID, WORKSPACE_ID_RE, runWithoutWorkspace } from "@/lib/server/workspaces/context";

/**
 * POST /api/workspaces/switch { workspaceId } (Промпт 1.1): переключение активного workspace
 * сессии. Проверяется membership: пользователь должен быть участником workspace
 * (workspace_members, роли admin/manager/viewer — членство подтверждает реестр). `{ workspaceId: null }`
 * или "default" — возврат в default-режим совместимости (данные без суффикса workspace).
 * Переключение сразу меняет, какие данные видят все маршруты этой сессии: guardTenantApi
 * устанавливает контекст арендатора из активного workspace сессии.
 */
export async function POST(req: Request) {
  const denied = await guardSessionApi(req);
  if (denied) return denied;
  try {
    const ctx = sessionContextOf(req);
    if (!ctx) return Response.json({ message: "Требуется вход" }, { status: 401 });
    const body = (await readJsonBody(req)) as { workspaceId?: unknown };
    const raw = body.workspaceId;
    const wsId = raw === null || raw === undefined || raw === DEFAULT_WORKSPACE_ID ? DEFAULT_WORKSPACE_ID : String(raw);
    if (wsId !== DEFAULT_WORKSPACE_ID) {
      if (!WORKSPACE_ID_RE.test(wsId)) throw new ApiError("validation", "Некорректный идентификатор workspace");
      // The durable resolver is authoritative. It permits Tenant Admin across every
      // approved Workspace in the Tenant and requires Workspace membership for members.
      // Do not pre-gate with the legacy workspace_members table: that would incorrectly
      // deny Tenant Admins who have no per-Workspace membership row.
      try {
        const { resolveRuntimeTenantRequestContext } = await import("@/lib/server/tenant-context-store");
        const tenantContext = await resolveRuntimeTenantRequestContext(ctx.user.id, wsId);
        if (!tenantContext) return Response.json({ message: "Нет активного членства или подтверждённой привязки Workspace к Tenant" }, { status: 403 });
      } catch {
        return Response.json({ message: "Проверка Tenant-доступа временно недоступна" }, { status: 503 });
      }
    }
    // Session/auth data is global. Never let a stale request ALS context write an empty
    // secrets-ws/<previous-workspace>.json while switching the active Workspace.
    const auth = runWithoutWorkspace(() => readAuthBlock());
    if (!auth) throw new ApiError("validation", "Сессия недоступна");
    const token = sessionTokenOf(req);
    if (!token) return Response.json({ message: "Требуется вход" }, { status: 401 });
    const next = switchSessionWorkspace(auth, token, wsId);
    // В default-режим поле workspaceId снимается — сессия без workspace = прежнее поведение.
    const cleaned: typeof next = {
      ...next,
      sessions: next.sessions.map((s) => {
        if (s.token !== token || wsId !== DEFAULT_WORKSPACE_ID) return s;
        return { token: s.token, userId: s.userId, createdAt: s.createdAt };
      })
    };
    runWithoutWorkspace(() => writeAuthBlock(cleaned));
    // Postgres-драйвер: дождаться очереди персистентности — переключение видно сразу после ответа.
    await (getServerStore().driver as { flush?: () => Promise<void> }).flush?.();
    return Response.json({ ok: true, activeWorkspaceId: wsId === DEFAULT_WORKSPACE_ID ? null : wsId });
  } catch (e) {
    return errorResponse(e);
  }
}
