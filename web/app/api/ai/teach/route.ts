import { z } from "zod";
import { guardTenantApi } from "@/lib/server/auth";
import { errorResponse, getServerStore, readJsonBody } from "@/lib/server/store";
import { faqEntryOf, MAX_AGENT_KNOWLEDGE } from "@/lib/server/ai/training";

/**
 * Волна 1, Шаг 3 — обучающий цикл (Correction Loop): менеджер исправляет ответ AI-сотрудника
 * и превращает его в тезис базы знаний (FAQ-карточка). POST /api/ai/teach { agentId, question,
 * answer } — менеджер и выше (запись viewer'ам запрещена guardTenantApi по умолчанию). Запись
 * добавляется в agent.knowledge (формат «Вопрос: … Ответ: …», ≤300 знаков — граница тезиса
 * agentSchema), попадает в подбор знаний collectAgentKnowledge (личные тезисы — всегда в
 * промпте) и в цитирование «(источник: «База знаний сотрудника»)». Перепроверка — в
 * тест-чате сотрудника (вкладка «Тест», scope "test").
 *
 * Честность: не больше MAX_AGENT_KNOWLEDGE тезисов на сотрудника — выше лимита честный отказ
 * (промпт не раздувается бесконечно); дубликат вопрос+ответ не добавляется повторно.
 * faqEntryOf/MAX_AGENT_KNOWLEDGE — в lib/server/ai/training.ts (route-файл экспортирует только POST).
 */

const teachRequestSchema = z.object({
  agentId: z.string().min(1).max(100),
  question: z.string().trim().min(1).max(280),
  answer: z.string().trim().min(1).max(280)
});

export async function POST(req: Request) {
  const denied = await guardTenantApi(req);
  if (denied) return denied;
  try {
    const parsed = teachRequestSchema.safeParse(await readJsonBody(req));
    if (!parsed.success) {
      return Response.json(
        { code: "validation", message: "Ожидается { agentId, question, answer } — вопрос и ответ по 1–280 знаков" },
        { status: 400 }
      );
    }
    const { agentId, question, answer } = parsed.data;
    const store = getServerStore().api;
    const agent = await store.agents.get(agentId);
    if (!agent) {
      return Response.json({ code: "not_found", message: `Сотрудник ${agentId} не найден` }, { status: 404 });
    }
    const entry = faqEntryOf(question, answer);
    if (entry.length > 300) {
      return Response.json(
        { code: "validation", message: `Тезис «Вопрос … Ответ …» длиннее 300 знаков (${entry.length}) — сократите вопрос или ответ` },
        { status: 400 }
      );
    }
    if (agent.knowledge.includes(entry)) {
      return Response.json({ ok: true, entry, count: agent.knowledge.length, duplicate: true });
    }
    if (agent.knowledge.length >= MAX_AGENT_KNOWLEDGE) {
      return Response.json(
        { code: "validation", message: `У сотрудника уже ${MAX_AGENT_KNOWLEDGE} тезисов знаний — лимит достигнут, удалите устаревшие на вкладке «Знания»` },
        { status: 400 }
      );
    }
    const updated = await store.agents.update(agentId, { knowledge: [...agent.knowledge, entry] });
    return Response.json({ ok: true, entry, count: updated.knowledge.length, duplicate: false });
  } catch (e) {
    return errorResponse(e);
  }
}
