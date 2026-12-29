import { ApiError } from "@/lib/api/types";
import { guardTenantApi } from "@/lib/server/auth";
import { generateApiKey, hashApiKey } from "@/lib/server/api-keys";
import { errorResponse, readJsonBody } from "@/lib/server/store";
import { writeAuthBlock, readAuthBlock } from "@/lib/server/secrets";
import { sessionContextOf } from "@/lib/server/auth";
import { randomUUID } from "node:crypto";

/**
 * Управление API-ключами (этап 28): список — префиксы, никогда сами ключи; создание — полный
 * ключ в ответе ровно один раз (хранится только sha256-хэш). Роль — только admin (ключи дают
 * доступ к данным: менеджер и наблюдатель ключи создать не могут). Оба маршрута под guardTenantApi.
 */

/** GET /api/api-keys — список ключей: id, имя, префикс, владелец, сроки, включённость. */
export async function GET(req: Request) {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  try {
    const auth = readAuthBlock();
    const session = sessionContextOf(req);
    const workspaceId = session?.session.workspaceId;
    if (!workspaceId || workspaceId === "default") {
      return Response.json({ message: "Активный Tenant Workspace не выбран" }, { status: 403 });
    }
    // secrets.json is global compatibility storage. A matching workspaceId is not enough:
    // stale/rebound keys must not disclose another user's credentials or metadata.
    const candidates = (auth?.apiKeys ?? []).filter((key) => key.workspaceId === workspaceId);
    const usersById = new Map((auth?.users ?? []).map((owner) => [owner.id, owner] as const));
    const ownerIds = [...new Set(candidates.map((key) => key.userId).filter((userId) => usersById.has(userId)))];
    let authorizedOwners: Set<string>;
    try {
      const { resolveRuntimeTenantRequestContext } = await import("@/lib/server/tenant-context-store");
      const ownerContexts = await Promise.all(ownerIds.map(async (userId) => ({
        userId,
        context: await resolveRuntimeTenantRequestContext(userId, workspaceId)
      })));
      authorizedOwners = new Set(ownerContexts.filter(({ context }) => context !== null).map(({ userId }) => userId));
    } catch {
      return Response.json({ message: "Проверка членства владельцев API-ключей временно недоступна" }, { status: 503 });
    }
    const keys = candidates.filter((key) => authorizedOwners.has(key.userId)).map((key) => {
      const owner = usersById.get(key.userId)!;
      return {
        id: key.id,
        name: key.name,
        prefix: key.prefix,
        ownerLogin: owner.login,
        ownerRole: owner.role,
        createdAt: key.createdAt,
        lastUsedAt: key.lastUsedAt,
        enabled: key.enabled
      };
    });
    return Response.json({ items: keys });
  } catch (e) {
    return errorResponse(e);
  }
}

/** POST /api/api-keys {name, userId?} — создать ключ для пользователя (по умолчанию — сам админ). */
export async function POST(req: Request) {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  try {
    const body = (await readJsonBody(req)) as { name?: unknown; userId?: unknown };
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name) throw new ApiError("validation", "Укажите имя ключа");
    const auth = readAuthBlock();
    if (!auth) throw new ApiError("unavailable", "Открытый режим без учётных записей — API-ключи недоступны");
    const session = sessionContextOf(req);
    if (!session) return Response.json({ message: "Требуется вход" }, { status: 401 });
    // API credentials must not be minted for another identity by submitting an arbitrary userId.
    // Delegated key issuance needs a separate, explicit grant/consent model; until then keys are self-owned.
    if (typeof body.userId === "string" && body.userId && body.userId !== session.user.id) {
      return Response.json({ message: "Можно создавать API-ключ только для собственной учётной записи" }, { status: 403 });
    }
    const userId = session.user.id;
    const owner = auth.users.find((u) => u.id === userId);
    if (!owner) throw new ApiError("not_found", "Пользователь-владелец не найден");
    if (auth.apiKeys.length >= 10) throw new ApiError("validation", "Максимум 10 ключей — удалите ненужный");
    const key = generateApiKey();
    const entry = {
      id: `ak-${randomUUID().slice(0, 8)}`,
      name: name.slice(0, 120),
      userId: owner.id,
      keyHash: hashApiKey(key),
      prefix: key.slice(0, 9),
      createdAt: Date.now(),
      enabled: true,
      // Промпт 1.1: ключ привязывается к активному workspace создателя — вызовы /api/v1
      // с этим ключом читают/пишут данные этого арендатора (guardV1 ставит контекст).
      ...(session?.session.workspaceId ? { workspaceId: session.session.workspaceId } : {})
    };
    writeAuthBlock({ ...auth, apiKeys: [...auth.apiKeys, entry] });
    return Response.json({ ok: true, key: { ...entry, keyHash: undefined, ownerLogin: owner.login }, secret: key }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
