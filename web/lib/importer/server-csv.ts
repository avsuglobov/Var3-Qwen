import { createHash } from "node:crypto";
import { MAX_BYTES, MAX_COLS, MAX_ROWS } from "@/lib/importer/base";
import { ApiError } from "@/lib/api/types";
import { decodeCsv, parseCsv } from "@/lib/importer/csv";
import { normalize } from "@/lib/importer";

export function parseServerCsv(bytes: Uint8Array): { records: Record<string, string>[]; digest: string } {
  if (bytes.length === 0) throw new ApiError("validation","В файле нет данных");
  if (bytes.length > MAX_BYTES) throw new ApiError("validation","Файл больше 5 МБ");
  const matrix = parseCsv(decodeCsv(bytes));
  if (matrix.some((row) => row.length > MAX_COLS)) throw new ApiError("validation",`В CSV допускается не более ${MAX_COLS} колонок`);
  const parsed = normalize(matrix);
  if (parsed.truncated || parsed.total > MAX_ROWS) throw new ApiError("validation",`В CSV допускается не более ${MAX_ROWS} строк данных`);
  const headers = parsed.headers.map((header) => header.trim());
  const normalized = headers.map((header) => header.toLocaleLowerCase("ru-RU"));
  if (headers.some((header) => !header) || new Set(normalized).size !== headers.length) throw new ApiError("validation","Заголовки CSV должны быть непустыми и уникальными");
  const records = parsed.rows.map((values) => {
    const row: Record<string, string> = {};
    headers.forEach((header, index) => { row[header] = values[index] ?? ""; });
    return row;
  });
  return { records, digest: createHash("sha256").update(bytes).digest("hex") };
}
