import { crc32 } from "@/lib/server/export/crc32";

/**
 * Минимальный XLSX-писатель (этап 25) — без зависимостей (прецедент iCal/CalDAV этапа 24):
 * .xlsx — это ZIP [Content_Types].xml + workbook + один worksheet. ZIP-контейнер пишем сами
 * методом STORE (без сжатия — валидный OPC-пакет, Excel/LibreOffice/Google Sheets открывают),
 * CRC32 — табличная реализация `lib/server/export/crc32.ts`. Строки — inline strings
 * (sharedStrings не нужен): ячейки типа inlineStr, числа — n. Ограничения честно
 * задокументированы: один лист, без стилей/формул/ширин колонок — назначение этапа 25 —
 * переносимая выгрузка данных, а не оформление.
 */

/** Дозаполнение поля до 4 байт (ISO 8601 в DOS-слоте ZIP: y-1980, месяц, день, часы, минуты, секунды/2). */
function dosDateTime(d: Date): number {
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2);
  const date = ((d.getFullYear() - 1980) << 9) | (d.getMonth() + 1 << 5) | d.getDate();
  return (date << 16) | time;
}

interface ZipEntry {
  name: string;
  data: Buffer;
}

/**
 * ZIP-архив методом STORE: local file header + data, затем central directory + EOCD.
 * UTF-8 имена (бит 11), CRC32 по содержимому. Размеры < 4 ГБ (наши файлы — килобайты).
 */
export function zipStore(entries: readonly ZipEntry[], now: Date = new Date()): Buffer {
  const local: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  const dosTime = dosDateTime(now);
  for (const e of entries) {
    const nameBuf = Buffer.from(e.name, "utf8");
    const crc = crc32(e.data);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0); // signature
    header.writeUInt16LE(20, 4); // version needed
    header.writeUInt16LE(0x0800, 6); // flags: UTF-8 names
    header.writeUInt16LE(0, 8); // method: store
    header.writeUInt16LE(dosTime & 0xffff, 10);
    header.writeUInt16LE(dosTime >>> 16, 12);
    header.writeUInt32LE(crc, 14);
    header.writeUInt32LE(e.data.length, 18);
    header.writeUInt32LE(e.data.length, 22);
    header.writeUInt16LE(nameBuf.length, 26);
    header.writeUInt16LE(0, 28);
    local.push(header, nameBuf, e.data);

    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(20, 4);
    c.writeUInt16LE(20, 6);
    c.writeUInt16LE(0x0800, 8);
    c.writeUInt16LE(0, 10);
    c.writeUInt16LE(dosTime & 0xffff, 12);
    c.writeUInt16LE(dosTime >>> 16, 14);
    c.writeUInt32LE(crc, 16);
    c.writeUInt32LE(e.data.length, 20);
    c.writeUInt32LE(e.data.length, 24);
    c.writeUInt16LE(nameBuf.length, 28);
    // extra/comment/disk/attrs — нули по умолчанию
    c.writeUInt32LE(offset, 42);
    central.push(c, nameBuf);
    offset += 30 + nameBuf.length + e.data.length;
  }
  const centralBuf = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, centralBuf, eocd]);
}

function xmlEscape(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Колонка по номеру: 0→A, 25→Z, 26→AA (лимит — 702 колонки, у нас максимум ~20). */
function colName(index: number): string {
  let s = "";
  let n = index;
  while (n >= 0) {
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26) - 1;
  }
  return s;
}

function cellXml(rowIndex: number, colIndex: number, value: unknown): string {
  const ref = `${colName(colIndex)}${rowIndex + 1}`;
  if (value === null || value === undefined || value === "") return `<c r="${ref}"/>`;
  if (typeof value === "number" && Number.isFinite(value)) return `<c r="${ref}" t="n"><v>${value}</v></c>`;
  return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(String(value))}</t></is></c>`;
}

/**
 * Сборка .xlsx: одна книга, один лист `sheetName` (≤31 знак, без запрещённых символов),
 * строки `rows` — заголовок первой строкой. Пустая книга (0 строк) — валидна.
 */
export function buildXlsx(sheetName: string, rows: readonly (readonly unknown[])[]): Buffer {
  const safeSheet = sheetName.replace(/[\\/*?:[\]]/g, " ").slice(0, 31) || "Лист1";
  const sheetXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>` +
    rows.map((r, i) => `<row r="${i + 1}">${r.map((v, j) => cellXml(i, j, v)).join("")}</row>`).join("") +
    `</sheetData></worksheet>`;
  const entries: ZipEntry[] = [
    {
      name: "[Content_Types].xml",
      data: Buffer.from(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
          `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
          `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
          `<Default Extension="xml" ContentType="application/xml"/>` +
          `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
          `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>` +
          `</Types>`
      )
    },
    {
      name: "_rels/.rels",
      data: Buffer.from(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
          `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
          `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
          `</Relationships>`
      )
    },
    {
      name: "xl/workbook.xml",
      data: Buffer.from(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
          `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
          `<sheets><sheet name="${xmlEscape(safeSheet)}" sheetId="1" r:id="rId1"/></sheets></workbook>`
      )
    },
    {
      name: "xl/_rels/workbook.xml.rels",
      data: Buffer.from(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
          `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
          `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>` +
          `</Relationships>`
      )
    },
    { name: "xl/worksheets/sheet1.xml", data: Buffer.from(sheetXml) }
  ];
  return zipStore(entries);
}
