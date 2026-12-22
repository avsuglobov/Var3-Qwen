import { guardTenantApi } from "@/lib/server/auth";
import { createWorkspaceBackup, listWorkspaceBackups } from "@/lib/server/backups";
import { errorResponse } from "@/lib/server/store";
import { DEFAULT_WORKSPACE_ID, currentWorkspaceId } from "@/lib/server/workspaces/context";

/**
 * Копии ТЕКУЩЕГО workspace (Промпт 1.1, Шаг 2/3): GET — список копий арендатора; POST —
 * копия сейчас. Доступ — admin этого workspace (guardTenantApi, контекст арендатора). Копия
 * содержит ТОЛЬКО снимок данных текущего workspaceId: файлы секретов (secrets.json,
 * secrets-ws/*) и данные других компаний не включаются никогда — по построению
 * createWorkspaceBackup (снимок живёт вне секретов, контекст ограничивает арендатором).
 * Полная системная копия (секреты + дамп БД) — POST /api/backups, только суперадмин.
 */

/** GET /api/backups/workspace — список копий текущего workspace (admin арендатора). */
export async function GET(req: Request) {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  try {
    const workspaceId = currentWorkspaceIdOrThrow();
    return Response.json({ items: listWorkspaceBackups(workspaceId), workspaceId });
  } catch (e) {
    return errorResponse(e);
  }
}

/** POST /api/backups/workspace — создать копию данных текущего workspace (admin арендатора). */
export async function POST(req: Request) {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  try {
    const workspaceId = currentWorkspaceIdOrThrow();
    const file = await createWorkspaceBackup(workspaceId, "manual");
    return Response.json({ ok: true, file, workspaceId }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}

/** Активный workspace запроса; контекста нет — default (режим совместимости, этап 17). */
function currentWorkspaceIdOrThrow(): string {
  const ws = currentWorkspaceId();
  return ws ?? DEFAULT_WORKSPACE_ID;
}
