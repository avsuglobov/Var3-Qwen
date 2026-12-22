import { ApiError } from "@/lib/api/types";
import { guardTenantApi } from "@/lib/server/auth";
import { emitEvent } from "@/lib/server/events/bus";
import { errorResponse, getServerStore, readJsonBody } from "@/lib/server/store";
import { extractAttachmentText } from "@/lib/server/ai/doc-text";
import { aiReply } from "@/lib/server/ai/reply";

/**
 * AI-саммари загруженного документа (этап 26): POST /api/ai/doc-summary {docId} —
 * извлечение текста вложения (text/plain-подобные файлы читаются как UTF-8, бинарные —
 * честная пометка «текст не извлечён», саммари по реквизитам), вызов LLM через общий
 * aiReply (scope "doc": без провайдера — честная ошибка «в разработке», этап 31),
 * результат пишется в документ (summary + summarySource) и публикуется в шину
 * doc.summary.ready (колокольчик). Итог индексируется поиском (summary в DOCUMENTS-строке).
 */

/** POST /api/ai/doc-summary — саммари документа по вложению/реквизитам. */
export async function POST(req: Request) {
  const denied = await guardTenantApi(req);
  if (denied) return denied;
  try {
    const body = (await readJsonBody(req)) as { docId?: unknown };
    if (typeof body.docId !== "string" || !body.docId) throw new ApiError("validation", "Ожидается { docId }");
    const store = getServerStore();
    const doc = await store.api.documents.get(body.docId);
    if (!doc) throw new ApiError("not_found", `Документ ${body.docId} не найден`);
    const att = doc.attachment;
    const name = att?.name ?? "(файл не загружен)";
    const bytes = att?.data ? Buffer.from(att.data, "base64") : Buffer.alloc(0);
    const content = att?.data && bytes.length > 0 ? extractAttachmentText(name, att.mime ?? undefined, bytes) : "Вложение не загружено — саммари по реквизитам документа.";
    const message = `Документ: ${doc.number}, клиент ${doc.client}, согласующий ${doc.approver}, сумма ${doc.amount ?? "не задана"}.\nНазвание файла: ${name}\nСодержимое:\n${content}`;
    // Промпт 1.1, Шаг 3/3: содержимое внешнего файла — недоверенный ввод; aiReply оборачивает
    // message в <untrusted_user_message> с экранированием разделителей (lib/server/ai/reply.ts).
    const reply = await aiReply({ scope: "doc", message });
    const updated = await store.api.documents.update(doc.id, { summary: reply.text, summarySource: reply.source });
    void emitEvent("doc.summary.ready", { text: `Саммари документа ${doc.number} готово (${reply.source === "llm" ? "LLM" : "демо-ответ"})` });
    return Response.json({ ok: true, summary: updated.summary, source: reply.source, note: reply.note });
  } catch (e) {
    return errorResponse(e);
  }
}
