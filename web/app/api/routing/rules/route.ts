import { ApiError } from "@/lib/api/types";
import { routingBlockSchema } from "@/lib/integrations/types";
import { guardTenantApi } from "@/lib/server/auth";
import { readRoutingBlock, writeRoutingBlock } from "@/lib/server/secrets";
import { errorResponse, getServerStore, readJsonBody } from "@/lib/server/store";

/**
 * Правила маршрутизации входящих обращений на AI-сотрудников (Волна 1, Шаг 2):
 * GET /api/routing/rules — чтение блока (все роли: правила показываются на вкладке
 * «Каналы» карточки сотрудника); PUT — замена блока целиком (только админ): список правил,
 * агент по умолчанию. Валидация: уникальные id правил, целевые agentId и defaultAgentId
 * существуют в коллекции AGENTS воркспейса. Хранение — блок routing в секретах воркспейса
 * (lib/server/secrets.ts), применение — lib/server/routing.ts (resolveRouting).
 */
export async function GET(req: Request) {
  const denied = await guardTenantApi(req);
  if (denied) return denied;
  const block = readRoutingBlock();
  return Response.json(block ?? { rules: [] });
}

export async function PUT(req: Request) {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  try {
    const body = await readJsonBody(req);
    const parsed = routingBlockSchema.safeParse(body);
    if (!parsed.success) {
      throw new ApiError("validation", `Некорректный блок маршрутизации: ${parsed.error.issues[0]?.message ?? "проверьте поля правил"}`);
    }
    const agents = await getServerStore().api.agents.list();
    const ids = new Set<string>();
    for (const rule of parsed.data.rules) {
      if (ids.has(rule.id)) throw new ApiError("validation", `Дубликат id правила: ${rule.id}`);
      ids.add(rule.id);
      if (!agents.some((a) => a.id === rule.agentId)) {
        throw new ApiError("validation", `Правило «${rule.id}»: сотрудник ${rule.agentId} не найден`);
      }
    }
    const def = parsed.data.defaultAgentId;
    if (def && !agents.some((a) => a.id === def)) {
      throw new ApiError("validation", `Сотрудник по умолчанию ${def} не найден`);
    }
    writeRoutingBlock(parsed.data);
    return Response.json({ ok: true, rules: parsed.data.rules, ...(parsed.data.defaultAgentId ? { defaultAgentId: parsed.data.defaultAgentId } : {}) });
  } catch (e) {
    return errorResponse(e);
  }
}
