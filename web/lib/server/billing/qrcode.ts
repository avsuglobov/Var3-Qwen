/**
 * Генератор QR-кодов без зависимостей (этап 31, прецедент iCal/CalDAV и XLSX):
 * режим байтов (UTF-8), уровень коррекции M, версии 1–10 (до 216 кодовых слов данных —
 * URL страницы оплаты помещается всегда). Вывод — матрица true/false и SVG-строка с
 * тихой зоной 4 модуля. Энкодер проверен юнит-тестами на голден-векторах эталонной
 * библиотеки (27 матриц: версии 3/4/8, все 8 масок + авто-выбор; web/tests/fixtures/qr-fixtures.json).
 *
 * Алгоритм — ISO/IEC 18004: GF(256) с полиномом 0x11D, Рид—Соломон по блокам (таблицы
 * v1–10/M сверены с эталоном), зигзаг-раскладка с обходом служебных модулей, 8 масок
 * с выбором по штрафам спецификации (N1=3, N2=3, N3=40, N4=10), формат-информация
 * BCH(15,5) с маской 0x5412, версия-информация BCH(18,6) с генератором 0x1F25 (v7+).
 */

/* ------------------------------------------------------------------- GF(256) */

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) EXP[i] = EXP[i - 255];
}
const gmul = (a: number, b: number): number => (a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]]);

/** Генераторный полином Рида—Соломона степени ec, по убыванию степеней (gen[0] = 1, длина ec+1). */
function rsGenerator(ec: number): Uint8Array {
  let poly = [1]; // по возрастанию степеней
  for (let i = 0; i < ec; i += 1) {
    const next = new Array<number>(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= gmul(poly[j], EXP[i]);
      next[j + 1] ^= poly[j];
    }
    poly = next;
  }
  return Uint8Array.from(poly.slice().reverse());
}

/** EC-кодовые слова блока данных (ec штук): деление сообщения на генераторный полином. */
function rsEncode(block: Uint8Array, ec: number): Uint8Array {
  const gen = rsGenerator(ec);
  const rem = new Uint8Array(ec);
  for (const byte of block) {
    const factor = byte ^ rem[0];
    for (let i = 0; i < ec - 1; i += 1) rem[i] = rem[i + 1] ^ gmul(gen[i + 1], factor);
    rem[ec - 1] = gmul(gen[ec], factor);
  }
  return rem;
}

/* -------------------------------------------------------- таблицы версий (M) */

/** Группы блоков [count, dataPerBlock, ecPerBlock] по версиям — сверено с эталоном (v1–10/M). */
const RS_GROUPS_M: Array<Array<[number, number, number]>> = [
  [[1, 16, 10]],
  [[1, 28, 16]],
  [[1, 44, 26]],
  [[2, 32, 18]],
  [[2, 43, 24]],
  [[4, 27, 16]],
  [[4, 31, 18]],
  [[2, 38, 22], [2, 39, 22]],
  [[3, 36, 22], [2, 37, 22]],
  [[4, 43, 26], [1, 44, 26]]
];

const dataCapacityOf = (version: number): number =>
  RS_GROUPS_M[version - 1].reduce((sum, [count, size]) => sum + count * size, 0);

/** Координаты выравнивающих узоров по версиям (кроме углов с поисковыми). */
const ALIGNMENT: Record<number, readonly number[]> = {
  1: [],
  2: [6, 18],
  3: [6, 22],
  4: [6, 26],
  5: [6, 30],
  6: [6, 34],
  7: [6, 22, 38],
  8: [6, 24, 42],
  9: [6, 26, 46],
  10: [6, 28, 50]
};

const sizeOf = (version: number): number => 17 + 4 * version;

/* --------------------------------------------------------------- битовый поток */

class BitWriter {
  bits: number[] = [];
  push(value: number, count: number): void {
    for (let i = count - 1; i >= 0; i -= 1) this.bits.push((value >> i) & 1);
  }
}

/** Данные → последовательность кодовых слов версии v (byte mode, ECC M), с добивкой. */
function dataCodewords(bytes: Uint8Array, version: number): Uint8Array {
  const capacity = dataCapacityOf(version);
  const w = new BitWriter();
  w.push(0b0100, 4); // режим байтов
  w.push(bytes.length, version < 10 ? 8 : 16); // счётчик символов: 8 бит до v10, 16 с v10
  for (const b of bytes) w.push(b, 8);
  const totalBits = capacity * 8;
  w.push(0, Math.min(4, totalBits - w.bits.length)); // терминатор (до 4 бит)
  while (w.bits.length % 8 !== 0) w.bits.push(0); // выравнивание на байт
  const out: number[] = [];
  for (let i = 0; i < w.bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j += 1) byte = (byte << 1) | w.bits[i + j];
    out.push(byte);
  }
  for (let pad = 0xec; out.length < capacity; pad ^= 0x11 ^ 0xec) out.push(pad); // 0xEC, 0x11, …
  const data = Uint8Array.from(out);
  // Рид—Соломон: EC каждого блока, затем чересстрочная сшивка данных и EC (спецификация)
  const dataParts: Uint8Array[] = [];
  const ecParts: Uint8Array[] = [];
  let offset = 0;
  for (const [count, perBlock, ecPerBlock] of RS_GROUPS_M[version - 1]) {
    for (let b = 0; b < count; b += 1) {
      const block = data.slice(offset, offset + perBlock);
      offset += perBlock;
      dataParts.push(block);
      ecParts.push(rsEncode(block, ecPerBlock));
    }
  }
  const interleaved: number[] = [];
  const maxData = Math.max(...dataParts.map((p) => p.length));
  for (let i = 0; i < maxData; i += 1) for (const part of dataParts) if (i < part.length) interleaved.push(part[i]);
  const maxEc = Math.max(...ecParts.map((p) => p.length));
  for (let i = 0; i < maxEc; i += 1) for (const part of ecParts) if (i < part.length) interleaved.push(part[i]);
  return Uint8Array.from(interleaved);
}

/* ------------------------------------------------------------------- матрица */

interface Matrix {
  size: number;
  m: boolean[][];
  /** true — модуль занят служебным узором (функциональная зона). */
  reserved: boolean[][];
}

function emptyMatrix(version: number): Matrix {
  const size = sizeOf(version);
  const m: boolean[][] = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const reserved: boolean[][] = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const set = (r: number, c: number, v: boolean): void => {
    m[r][c] = v;
    reserved[r][c] = true;
  };
  // Поисковые узоры 7×7 с разделителями (три угла)
  const finder = (r0: number, c0: number): void => {
    for (let r = -1; r <= 7; r += 1) {
      for (let c = -1; c <= 7; c += 1) {
        const rr = r0 + r;
        const cc = c0 + c;
        if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
        const dark = r >= 0 && r <= 6 && c >= 0 && c <= 6 && (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
        set(rr, cc, dark);
      }
    }
  };
  finder(0, 0);
  finder(0, size - 7);
  finder(size - 7, 0);
  // Выравнивающие узоры 5×5 — до синхрополос (как в эталоне): на пересечении с полосой узор
  // ставится первым, а чётность синхрополосы совпадает с узором, перезапись не меняет значения.
  // Пропускаются только комбинации, попавшие в поисковые узоры.
  const coords = ALIGNMENT[version];
  for (const r of coords) {
    for (const c of coords) {
      if (reserved[r][c]) continue;
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          set(r + dr, c + dc, dark);
        }
      }
    }
  }
  // Синхронизирующие полосы: строка 6 и столбец 6
  for (let i = 8; i < size - 8; i += 1) {
    const dark = i % 2 === 0;
    set(6, i, dark);
    set(i, 6, dark);
  }
  // Тёмный модуль (справа от нижнего левого поискового): резервируется сразу, значение
  // ставится после укладки — при поиске маски он ещё не установлен (как в эталоне),
  // иначе штраф на границе меняет ничью между масками
  set(size - 8, 8, false);
  // Формат-информация: обе копии резервируются до укладки данных (значения ставит placeFormat);
  // ячейки (8,6) и (6,8) — синхрополосы, они уже заняты
  for (let i = 0; i < 9; i += 1) {
    if (i === 6) continue;
    set(i, 8, false);
    set(8, i, false);
  }
  for (let i = size - 8; i < size; i += 1) set(8, i, false);
  for (let r = size - 7; r < size; r += 1) set(r, 8, false);
  // Версия-информация (v7+): 18 модулей резервируются до укладки данных; при поиске маски
  // они светлые (как в эталоне), значения ставит placeVersion в финальной сборке
  if (version >= 7) {
    for (let i = 0; i < 18; i += 1) {
      set(Math.floor(i / 3), size - 11 + (i % 3), false);
      set(size - 11 + (i % 3), Math.floor(i / 3), false);
    }
  }
  return { size, m, reserved };
}

/** BCH(15,5) формат-информации: 2 бита ECC (M=00) + 3 бита маски, XOR 0x5412. */
function formatBits(mask: number): number {
  const data = (0b00 << 3) | mask; // ECC M — «00»
  let rem = data;
  for (let i = 0; i < 10; i += 1) rem = (rem << 1) ^ ((rem >> 9) & 1 ? 0x537 : 0);
  return (((data << 10) | rem) ^ 0x5412) & 0x7fff;
}

/** BCH(18,6) версия-информации (v7+): генератор 0x1F25. */
function versionBits(version: number): number {
  let rem = version;
  for (let i = 0; i < 12; i += 1) rem = (rem << 1) ^ ((rem >> 11) & 1 ? 0x1f25 : 0);
  return ((version << 12) | rem) & 0x3ffff;
}

function placeFormat(m: Matrix, mask: number): void {
  const bits = formatBits(mask);
  const { size } = m;
  const bit = (i: number): boolean => ((bits >> i) & 1) === 1;
  // Размещение — по спецификации (старший бит 14 первым), обе копии:
  // копия 1: (8,0..5)=b14..b9, (8,7)=b8, (8,8)=b7, (7,8)=b6, (5,8)..(0,8)=b5..b0
  for (let i = 0; i <= 5; i += 1) {
    m.m[8][i] = bit(14 - i);
    m.m[5 - i][8] = bit(5 - i);
  }
  m.m[8][7] = bit(8);
  m.m[8][8] = bit(7);
  m.m[7][8] = bit(6);
  // копия 2: (size-1..size-6, 8)=b14..b9, (size-7,8)=b8; тёмный модуль (size-8,8) стоит отдельно;
  // (8,size-1)..(8,size-8)=b0..b7
  for (let i = 0; i <= 5; i += 1) m.m[size - 1 - i][8] = bit(14 - i);
  m.m[size - 7][8] = bit(8);
  for (let i = 0; i <= 7; i += 1) m.m[8][size - 1 - i] = bit(i);
}

function placeVersion(m: Matrix, version: number): void {
  if (version < 7) return;
  const bits = versionBits(version);
  const { size } = m;
  for (let i = 0; i < 18; i += 1) {
    const bit = ((bits >> i) & 1) === 1;
    const r = Math.floor(i / 3);
    const c = i % 3;
    m.m[r][size - 11 + c] = bit;
    m.m[size - 11 + c][r] = bit;
  }
}

/** Маски (спецификация): true — модуль инвертируется. */
function maskBit(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    default: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
  }
}

/** Зигзаг-раскладка кодовых слов по свободным модулям (снизу-справа, парами столбцов). */
function placeData(m: Matrix, codewords: Uint8Array, mask: number): void {
  const { size } = m;
  let bitIndex = 0;
  const totalBits = codewords.length * 8;
  const bit = (): boolean => (bitIndex < totalBits ? ((codewords[bitIndex >> 3] >> (7 - (bitIndex & 7))) & 1) === 1 : false);
  let upward = true;
  for (let raw = size - 1; raw > 0; raw -= 2) {
    // У вертикальной синхрополосы пары сдвигаются влево: (5,4),(3,2),(1,0) — итератор не смещается
    const col = raw <= 6 ? raw - 1 : raw;
    const colLeft = col - 1;
    for (let i = 0; i < size; i += 1) {
      const row = upward ? size - 1 - i : i;
      for (const c of [col, colLeft]) {
        if (!m.reserved[row][c]) {
          const v = bit() !== maskBit(mask, row, c);
          m.m[row][c] = v;
          bitIndex += 1;
        }
      }
    }
    upward = !upward;
  }
}

/* ------------------------------------------------------------------- штрафы */

/** Штраф маскированной матрицы (правила N1–N4 спецификации). */
function penalty(m: Matrix): number {
  const { size, m: g } = m;
  let score = 0;
  const run = (cells: boolean[]): number => {
    let s = 0;
    let i = 0;
    while (i < cells.length) {
      let j = i;
      while (j < cells.length && cells[j] === cells[i]) j += 1;
      const len = j - i;
      if (len >= 5) s += 3 + (len - 5);
      i = j;
    }
    return s;
  };
  for (let r = 0; r < size; r += 1) score += run(g[r]);
  for (let c = 0; c < size; c += 1) score += run(g.map((row) => row[c]));
  // N2: блоки 2×2 одного цвета — по 3 за каждый
  for (let r = 0; r < size - 1; r += 1) {
    for (let c = 0; c < size - 1; c += 1) {
      if (g[r][c] === g[r][c + 1] && g[r][c] === g[r + 1][c] && g[r][c] === g[r + 1][c + 1]) score += 3;
    }
  }
  // N3: узор 1011101 с 4 светлыми с той или другой стороны (обе ориентации)
  const pattern = [true, false, true, true, true, false, true];
  const matches = (cells: boolean[], from: number): boolean => {
    for (let k = 0; k < 7; k += 1) if (cells[from + k] !== pattern[k]) return false;
    const before = cells.slice(Math.max(0, from - 4), from);
    const after = cells.slice(from + 7, from + 11);
    const light = (arr: boolean[]): boolean => arr.length === 4 && arr.every((x) => !x);
    return light(before) || light(after);
  };
  const scan = (cells: boolean[]): number => {
    let s = 0;
    for (let i = 0; i + 7 <= cells.length; i += 1) if (matches(cells, i)) s += 40;
    return s;
  };
  for (let r = 0; r < size; r += 1) score += scan(g[r]);
  for (let c = 0; c < size; c += 1) score += scan(g.map((row) => row[c]));
  // N4: отклонение доли тёмных модулей от 50% (кратно 5% — по 10)
  let dark = 0;
  for (const row of g) for (const v of row) if (v) dark += 1;
  const percent = (dark * 100) / (size * size);
  score += Math.floor(Math.abs(percent - 50) / 5) * 10;
  return score;
}

/* ------------------------------------------------------------------- публичное API */

export interface QrOptions {
  /** Явная версия 1–10; не задана — минимальная подходящая. */
  version?: number;
  /** Явная маска 0–7; не задана — выбор по штрафам спецификации. */
  mask?: number;
}

/** Матрица QR-кода (true — тёмный модуль); бросает ошибку, если данные не помещаются. */
export function qrMatrix(data: string, options: QrOptions = {}): boolean[][] {
  const bytes = new TextEncoder().encode(data);
  let version = options.version ?? 0;
  if (version === 0) {
    version = 1;
    for (let v = 1; v <= RS_GROUPS_M.length; v += 1) {
      if (4 + (v < 10 ? 8 : 16) + bytes.length * 8 <= dataCapacityOf(v) * 8) {
        version = v;
        break;
      }
    }
  }
  if (version < 1 || version > RS_GROUPS_M.length) throw new Error(`QR: версия должна быть 1–${RS_GROUPS_M.length}`);
  const capacity = dataCapacityOf(version);
  const countBits = version < 10 ? 8 : 16;
  if (4 + countBits + bytes.length * 8 > capacity * 8) {
    throw new Error(`QR: данные (${bytes.length} Б) не помещаются в версию ${version} (лимит ${(capacity * 8 - 4 - countBits) / 8} Б)`);
  }
  let mask = options.mask ?? -1;
  if (mask !== -1 && (mask < 0 || mask > 7)) throw new Error("QR: маска должна быть 0–7");
  const m = emptyMatrix(version);
  const codewords = dataCodewords(bytes, version);
  if (mask === -1) {
    let best = -1;
    let bestScore = Number.POSITIVE_INFINITY;
    for (let candidate = 0; candidate < 8; candidate += 1) {
      const trial = { ...m, m: m.m.map((row) => row.slice()), reserved: m.reserved };
      placeData(trial, codewords, candidate);
      // Формат-информация в пробных матрицах не ставится (ячейки светлые, как в эталоне) —
      // её значения зависят от маски и на выбор не влияют
      const p = penalty(trial);
      if (p < bestScore) {
        bestScore = p;
        best = candidate;
      }
    }
    mask = best;
  }
  placeVersion(m, version);
  placeData(m, codewords, mask);
  placeFormat(m, mask);
  m.m[sizeOf(version) - 8][8] = true; // тёмный модуль — всегда тёмный, не маскируется
  return m.m;
}

/** QR-код как SVG (тихая зона 4 модуля, чёрные модули одним path — читается сканерами и печатается). */
export function qrSvg(data: string, options: QrOptions = {}): string {
  const matrix = qrMatrix(data, options);
  const size = matrix.length;
  const quiet = 4;
  const total = size + quiet * 2;
  let path = "";
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (matrix[r][c]) path += `M${c + quiet} ${r + quiet}h1v1h-1z`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${total}" height="${total}" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges" role="img" aria-label="QR-код оплаты">` +
    `<rect width="${total}" height="${total}" fill="white"/>` +
    `<path d="${path}" fill="black"/>` +
    `</svg>`;
}
