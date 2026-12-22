import { ApiError } from "@/lib/api/types";
import { guardTenantApi, sessionContextOf } from "@/lib/server/auth";
import { errorResponse, readJsonBody } from "@/lib/server/store";
import { readAuthBlock, writeAuthBlock } from "@/lib/server/secrets";

/**
 * Включение/выключение и удаление API-ключа (этап 28): отключённый ключ отвечает 401, удалённый
 * — тоже; хэш удаляется вместе с записью. Только admin, как и создание.
 */

/** PATCH /api/api-keys/{id} {enabled} — включение/выключение ключа. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  try {
    const { id } = await params;
    const body = (await readJsonBody(req)) as { enabled?: unknown };
    if (typeof body.enabled !== "boolean") throw new ApiError("validation", "Ожидается { enabled: boolean }");
    const auth = readAuthBlock();
    if (!auth) throw new ApiError("unavailable", "Открытый режим — API-ключи недоступны");
    const workspaceId = sessionContextOf(req)?.session.workspaceId;
    const ownedKey = auth.apiKeys.some((k) => k.id === id && !!workspaceId && k.workspaceId === workspaceId);
    if (!ownedKey) throw new ApiError("not_found", "API-ключ не найден");
    writeAuthBlock({ ...auth, apiKeys: auth.apiKeys.map((k) => (k.id === id && k.workspaceId === workspaceId ? { ...k, enabled: body.enabled as boolean } : k)) });
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}

/** DELETE /api/api-keys/{id} — удалить ключ (хэш стирается; прежний ключ перестаёт работать сразу). */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  try {
    const { id } = await params;
    const auth = readAuthBlock();
    if (!auth) throw new ApiError("unavailable", "Открытый режим — API-ключи недоступны");
    const workspaceId = sessionContextOf(req)?.session.workspaceId;
    const ownedKey = auth.apiKeys.some((k) => k.id === id && !!workspaceId && k.workspaceId === workspaceId);
    if (!ownedKey) throw new ApiError("not_found", "API-ключ не найден");
    writeAuthBlock({ ...auth, apiKeys: auth.apiKeys.filter((k) => !(k.id === id && k.workspaceId === workspaceId)) });
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
