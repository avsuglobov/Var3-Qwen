import { createHash } from "node:crypto";
import { MAX_BYTES } from "@/lib/importer/base";
import { ApiError } from "@/lib/api/types";
import { normalize } from "@/lib/importer";
import { parseXlsx } from "@/lib/importer/xlsx";

export async function parseServerXlsx(bytes: Uint8Array): Promise<{ records: Record<string, string>[]; digest: string }> {
  if (bytes.length === 0) throw new ApiError("validation","В файле нет данных");
  if (bytes.length > MAX_BYTES) throw new ApiError("validation","Файл больше 5 МБ");
  const exactBytes = Uint8Array.from(bytes);
  const parsed = normalize(await parseXlsx(exactBytes.buffer, { strictLimits: true }));
  if (parsed.truncated || parsed.total > 2000) throw new ApiError("validation","В XLSX допускается не более 2000 строк данных");
  const headers = parsed.headers.map(header => header.trim());
  const normalized = headers.map(header => header.toLocaleLowerCase("ru-RU"));
  if (headers.some(header => !header) || new Set(normalized).size !== headers.length)
    throw new ApiError("validation","Заголовки XLSX должны быть непустыми и уникальными");
  const records = parsed.rows.map(values => {
    const row: Record<string,string> = {};
    headers.forEach((header,index) => { row[header] = values[index] ?? ""; });
    return row;
  });
  return { records, digest: createHash("sha256").update(bytes).digest("hex") };
}
