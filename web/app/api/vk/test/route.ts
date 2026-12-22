import { guardTenantApi } from "@/lib/server/auth";
import { readVkBlock } from "@/lib/server/secrets";
import { errorResponse } from "@/lib/server/store";
import { vkGroupsGetById, vkErrorText } from "@/lib/server/vk/api";
import { writeVkBlock } from "@/lib/server/secrets";

/**
 * POST /api/vk/test (Волна 5, Шаг 20, только admin) — «Проверить подключение» карточки
 * «ВКонтакте (Сообщество)»: вызов groups.getById (ID сообщества и имя) с токеном сообщества.
 * Таймаут запроса — 10 с; результат — честный ok/detail; успех гасит lastError блока vk,
 * ошибка — видна в карточке (lastError) и не роняет ответ.
 */
export async function POST(req: Request): Promise<Response> {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  try {
    const vk = readVkBlock();
    if (!vk) return Response.json({ ok: false, detail: "ВКонтакте не настроен — сохраните сообщество и токен" }, { status: 400 });
    try {
      const group = await vkGroupsGetById(vk);
      writeVkBlock({ ...vk, lastOkAt: Date.now(), lastError: undefined });
      return Response.json({ ok: true, detail: `Подключение установлено: сообщество ${group.name ?? vk.groupId}${group.screen_name ? ` (vk.com/${group.screen_name})` : ""}`, name: group.name ?? null });
    } catch (e) {
      const detail = vkErrorText(e);
      writeVkBlock({ ...vk, lastError: detail, ...(vk.lastOkAt ? { lastOkAt: vk.lastOkAt } : {}) });
      return Response.json({ ok: false, detail });
    }
  } catch (e) {
    return errorResponse(e);
  }
}
