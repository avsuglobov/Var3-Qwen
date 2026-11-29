/**
 * CRC32 (IEEE 802.3, полином 0xEDB88320) — для ZIP-контейнера XLSX (этап 25).
 * Стандартная табличная реализация; таблица строится лениво один раз на процесс.
 */

let table: number[] | null = null;

function tableOf(): number[] {
  if (table) return table;
  const t: number[] = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  table = t;
  return t;
}

/** CRC32 буфера (unsigned, по модулю 2^32). */
export function crc32(buf: Buffer): number {
  const t = tableOf();
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = t[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
