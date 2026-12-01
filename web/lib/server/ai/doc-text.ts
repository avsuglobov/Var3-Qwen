/** Расширения, которые читаем как текст; остальное (pdf, images) — по названию, честно. */
const TEXT_EXT = new Set(["txt", "md", "csv", "json", "xml", "html"]);

/**
 * Текст вложения для индекса поиска (этап 26): текстовые файлы — содержимое (лимит `limit`),
 * бинарные — null (в индекс попадёт только имя файла — честная граница, как в саммари).
 */
export function attachmentTextOf(name: string, mime: string | undefined, bytes: Buffer, limit = 10_000): string | null {
  const ext = (name.split(".").pop() ?? "").toLowerCase();
  const isText = (mime?.startsWith("text/") ?? false) || mime === "application/json" || TEXT_EXT.has(ext);
  if (!isText || bytes.length === 0) return null;
  const text = bytes.toString("utf8");
  return text.length > limit ? text.slice(0, limit) : text;
}

/** Извлечение текста вложения: ≤3200 знаков на LLM; бинарный файл — «текст не извлечён». */
export function extractAttachmentText(name: string, mime: string | undefined, bytes: Buffer): string {
  const ext = (name.split(".").pop() ?? "").toLowerCase();
  const isText = (mime?.startsWith("text/") ?? false) || mime === "application/json" || TEXT_EXT.has(ext);
  if (!isText) {
    return `Текст не извлечён: файл «${name}» бинарный (${mime || "mime не указан"}). Саммари по названию и реквизитам документа.`;
  }
  const text = bytes.toString("utf8");
  return text.length > 3200 ? `${text.slice(0, 3200)}… (текст обрезан)` : text;
}

