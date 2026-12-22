import { guardTenantApi } from "@/lib/server/auth";
import { errorResponse, getServerStore } from "@/lib/server/store";
import { attachmentTextOf } from "@/lib/server/ai/doc-text";
import { MAX_AGENT_KNOWLEDGE } from "@/lib/server/ai/training";
import { splitKnowledgeTheses } from "@/lib/onboarding-wizard";
import { logAudit } from "@/lib/server/audit-log";

/**
 * Быстрая загрузка знаний в Мастере первого запуска (Волна 6, Шаг 22): POST
 * /api/onboarding/knowledge — multipart/form-data { agentId, file? | text? } (только admin,
 * как и сам мастер). Один файл прайса/регламента (PDF/TXT/MD/CSV, ≤1 МБ) или вставленный
 * текст превращаются в тезисы ≤300 знаков (splitKnowledgeTheses) и добавляются в
 * agent.knowledge сотрудника с шага 2 — цитирование «(источник: «База знаний сотрудника»)»
 * подхватывает их автоматически (lib/server/ai/knowledge.ts, collectAgentKnowledge).
 * Лимит MAX_AGENT_KNOWLEDGE (100 тезисов) — честный: лишние тезисы не добавляются, в ответе
 * added/truncated. Живой тест шага 4 сразу спрашивает по загруженному прайсу.
 */

/** Максимальный размер файла знаний (как вложения диалогов и документов — 1 МБ). */
const MAX_FILE_BYTES = 1_000_000;

/** Разрешённые типы файла знаний: текстовые + PDF (прайс/регламент). */
function isAllowedFile(name: string, mime: string | undefined): boolean {
  const ext = (name.split(".").pop() ?? "").toLowerCase();
  const textOk = ["txt", "md", "csv", "json", "xml", "html"].includes(ext) || (mime?.startsWith("text/") ?? false) || mime === "application/json";
  const pdfOk = ext === "pdf" || mime === "application/pdf";
  return textOk || pdfOk;
}

export async function POST(req: Request): Promise<Response> {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  try {
    const form = await req.formData().catch(() => null);
    if (!form) {
      return Response.json({ code: "validation", message: "Ожидается multipart/form-data: agentId + file или text" }, { status: 400 });
    }
    const agentId = String(form.get("agentId") ?? "").trim();
    if (!agentId || agentId.length > 100) {
      return Response.json({ code: "validation", message: "Не указан сотрудник (agentId)" }, { status: 400 });
    }
    const agent = await getServerStore().api.agents.get(agentId);
    if (!agent) {
      return Response.json({ code: "not_found", message: `Сотрудник ${agentId} не найден` }, { status: 404 });
    }

    const pasted = String(form.get("text") ?? "").trim();
    const file = form.get("file");
    let rawText = pasted;
    let sourceName = "вставленный текст";
    if (file && typeof file === "object" && "arrayBuffer" in file) {
      const blob = file as File;
      if (blob.size > MAX_FILE_BYTES) {
        return Response.json({ code: "validation", message: `Файл больше 1 МБ (${Math.ceil(blob.size / 1024)} КБ) — шаг 2 принимает один файл до 1 МБ` }, { status: 400 });
      }
      if (!isAllowedFile(blob.name, blob.type)) {
        return Response.json({ code: "validation", message: "Файл знаний — PDF или текст (TXT/MD/CSV); сканы без OCR не читаются" }, { status: 400 });
      }
      const bytes = Buffer.from(await blob.arrayBuffer());
      const extracted = attachmentTextOf(blob.name, blob.type, bytes, 20_000);
      if (!extracted || extracted.trim().length === 0) {
        return Response.json({ code: "validation", message: `Текст не извлечён: файл «${blob.name}» без текстового слоя (скан без OCR?)` }, { status: 400 });
      }
      rawText = extracted;
      sourceName = blob.name;
    } else if (!pasted) {
      return Response.json({ code: "validation", message: "Нужен файл (PDF/TXT) или вставленный текст знаний" }, { status: 400 });
    }

    const theses = splitKnowledgeTheses(rawText);
    if (theses.length === 0) {
      return Response.json({ code: "validation", message: "Текст знаний пуст — нечего добавлять" }, { status: 400 });
    }
    const free = Math.max(0, MAX_AGENT_KNOWLEDGE - agent.knowledge.length);
    const toAdd = theses.slice(0, free);
    const truncated = theses.length - toAdd.length;
    if (toAdd.length > 0) {
      await getServerStore().api.agents.update(agentId, { knowledge: [...agent.knowledge, ...toAdd] });
    }
    logAudit({
      action: "agent.update",
      targetType: "agent",
      targetId: agentId,
      summary: `Мастер первого запуска: в базу знаний сотрудника «${agent.name}» добавлено тезисов: ${toAdd.length} (источник: ${sourceName}${truncated > 0 ? `, не влезло ${truncated}` : ""})`,
      req
    });
    return Response.json({ ok: true, agentId, added: toAdd.length, count: agent.knowledge.length + toAdd.length, truncated, source: sourceName });
  } catch (e) {
    return errorResponse(e);
  }
}
