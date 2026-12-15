import zlib from "node:zlib";

/** Расширения, которые читаем как текст; остальное (images) — по названию, честно. */
const TEXT_EXT = new Set(["txt", "md", "csv", "json", "xml", "html"]);

/** Санитизация извлечённого текста: управляющие символы убираются, длина ограничивается. */
function sanitizeText(text: string, limit: number): string {
  const clean = text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ").replace(/[ \t]+/g, " ");
  return clean.length > limit ? `${clean.slice(0, limit)}… (текст обрезан)` : clean;
}

/**
 * Извлечение текста из PDF (Волна 3, Шаг 12) — без внешних зависимостей: потоки документа
 * распаковываются (FlateDecode, zlib), из декодированного содержимого берутся строки
 * текстовых операторов Tj/TJ (…) и собираются в текст. Работает для большинства PDF с
 * текстовым слоем; сканы без OCR и PDF с экзотическими шрифтовыми кодировками честно
 * возвращают null («текст не извлечён»).
 * @internal экспортируется только для unit-тестов
 */
export function extractPdfText(bytes: Buffer, limit = 3200): string | null {
  try {
    const latin = bytes.toString("latin1");
    const chunks: string[] = [];
    // Все потоки stream…endstream: сжатые (FlateDecode) распаковываются, несжатые читаются как есть.
    const re = /stream\r?\n/g;
    let match: RegExpExecArray | null;
    while ((match = re.exec(latin)) !== null) {
      const start = match.index + match[0].length;
      const end = latin.indexOf("endstream", start);
      if (end < 0) break;
      const raw = Buffer.from(latin.slice(start, end), "latin1");
      re.lastIndex = end + 9;
      let decoded: string | null = null;
      try {
        decoded = zlib.inflateSync(raw).toString("latin1");
      } catch {
        // Не сжатый поток или другая кодировка: текстовые операторы ищем в сыром виде.
        const asIs = raw.toString("latin1");
        decoded = /BT[\s\S]*ET/.test(asIs) ? asIs : null;
      }
      if (decoded && /BT[\s\S]*ET/.test(decoded)) chunks.push(decoded);
      if (chunks.length > 40) break; // достаточно контента для лимита 3200 знаков
    }
    // Строки текстовых операторов: (…)Tj и массивы [(…) -12 (…) 7 (…) ] TJ.
    const out: string[] = [];
    for (const chunk of chunks) {
      const parts = chunk.match(/\((?:\\.|[^\\()])*\)/g) ?? [];
      for (const part of parts) {
        const text = part
          .slice(1, -1)
          .replace(/\\([nrtbf()\\])/g, (_m, c: string) => ({ n: "\n", r: "", t: " ", b: "", f: "", "(": "(", ")": ")", "\\": "\\" }[c] ?? ""))
          .replace(/\\(\d{1,3})/g, (_m, oct: string) => String.fromCharCode(Number.parseInt(oct, 8)));
        if (text.trim()) out.push(text);
        if (out.join(" ").length > limit + 500) break;
      }
      if (out.join(" ").length > limit + 500) break;
    }
    const text = out.join("\n").trim();
    return text.length > 0 ? text : null;
  } catch {
    return null;
  }
}

/**
 * Текст вложения для индекса поиска (этап 26): текстовые файлы — содержимое (лимит `limit`),
 * PDF — текстовый слой (Волна 3, Шаг 12), бинарные без текста — null (в индекс попадёт
 * только имя файла — честная граница, как в саммари).
 */
export function attachmentTextOf(name: string, mime: string | undefined, bytes: Buffer, limit = 10_000): string | null {
  const ext = (name.split(".").pop() ?? "").toLowerCase();
  const isText = (mime?.startsWith("text/") ?? false) || mime === "application/json" || TEXT_EXT.has(ext);
  const isPdf = mime === "application/pdf" || ext === "pdf";
  if (isPdf && bytes.length > 0) {
    const pdf = extractPdfText(bytes, limit);
    return pdf ? sanitizeText(pdf, limit) : null;
  }
  if (!isText || bytes.length === 0) return null;
  const text = bytes.toString("utf8");
  return text.length > limit ? text.slice(0, limit) : text;
}

/** Извлечение текста вложения: ≤3200 знаков на LLM; бинарный файл — «текст не извлечён». */
export function extractAttachmentText(name: string, mime: string | undefined, bytes: Buffer): string {
  const ext = (name.split(".").pop() ?? "").toLowerCase();
  const isText = (mime?.startsWith("text/") ?? false) || mime === "application/json" || TEXT_EXT.has(ext);
  const isPdf = mime === "application/pdf" || ext === "pdf";
  if (isPdf && bytes.length > 0) {
    const pdf = extractPdfText(bytes, 3200);
    if (pdf) return sanitizeText(pdf, 3200);
    return `Текст не извлечён: файл «${name}» — PDF без текстового слоя (скан без OCR) или повреждён. Саммари по названию и реквизитам документа.`;
  }
  if (!isText) {
    return `Текст не извлечён: файл «${name}» бинарный (${mime || "mime не указан"}). Саммари по названию и реквизитам документа.`;
  }
  // Санитизация и для текстовых файлов: управляющие символы не должны попасть в промпт.
  return sanitizeText(bytes.toString("utf8"), 3200);
}
