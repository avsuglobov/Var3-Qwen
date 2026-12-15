/**
 * CSV-генератор (этап 25) — по прецеденту нулевых зависимостей проекта: свой RFC 4180
 * (кавычки при `;`, кавычках, CR/LF — двойной кавычкой; разделитель «;» — Excel русской
 * локали и LibreOffice открывают такой файл без мастера импорта) + BOM, чтобы Excel
 * корректно читал UTF-8. Значения нормализуются к строкам (null → пусто), даты/числа —
 * как есть в коллекции; переводы строк внутри ячейки сохраняются (валидно по RFC 4180).
 */

/** BOM для Excel: без него UTF-8 кириллица в CP1251-интерпретации превращается в кашу. */
export const CSV_BOM = "\uFEFF";

/** Одна ячейка: null/undefined → пусто, объекты/массивы → JSON; кавычки и переводы строк по RFC 4180. */
export function csvCell(value: unknown): string {
  let s: string;
  if (value === null || value === undefined) s = "";
  else if (typeof value === "string") s = value;
  else if (typeof value === "number" || typeof value === "boolean") s = String(value);
  else s = JSON.stringify(value);
  return s.replace(/"/g, '""');
}

/**
 * Строка CSV: ячейки, содержащие ;, " или перевод строки, обёртываются кавычками.
 * Защита от CSV-инъекции (OWASP): значение, начинающееся с =, +, - или @ (и таба),
 * Excel/LibreOffice исполняют как формулу при открытии файла — а имена лидов, задач и
 * темы писем приходят из пользовательского ввода. Такие значения получают префикс «'»
 * (кавычечная пометка текста: Excel/LibreOffice показывают содержимое, формулу не исполняют).
 */
export function csvRow(cells: readonly unknown[]): string {
  return cells
    .map((c) => {
      const v = csvCell(c);
      // v уже экранирован csvCell (кавычки удвоены); префикс ' делает значение текстом для Excel
      if (/^[=+\-@\t]/.test(v)) return `"'${v}"`;
      return /[;"\r\n]/.test(v) ? `"${v}"` : v;
    })
    .join(";");
}

/** Сборка файла: заголовок + строки, CRLF (RFC 4180), BOM в начале, CRLF в конце файла. */
export function buildCsv(header: readonly string[], rows: readonly (readonly unknown[])[]): string {
  const lines = [csvRow(header), ...rows.map((r) => csvRow(r))];
  return CSV_BOM + lines.join("\r\n") + "\r\n";
}
