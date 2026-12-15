/**
 * QR-энкодер (этап 31): сверка с голден-векторами эталонной библиотеки qrcode 8.2 (Python).
 * Фикстуры web/tests/fixtures/qr-fixtures.json — 27 матриц: 3 полезные нагрузки (URL,
 * кириллица с суммой и ₽, URL с параметрами), версии 3/4/8, каждая маска 0–7 явно и авто-выбор
 * по штрафам спецификации. Явные маски проверяют Рида—Соломона, раскладку и формат-информацию;
 * авто-кейсы — совпадение выбора маски по правилам N1–N4.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { qrMatrix, qrSvg } from "@/lib/server/billing/qrcode";

interface QrCase {
  data: string;
  mask: number | null;
  version: number;
  size: number;
  rows: string[];
}

const fixtures = JSON.parse(readFileSync(path.join(__dirname, "fixtures", "qr-fixtures.json"), "utf8")) as { cases: QrCase[] };

describe("QR-энкодер: голден-векторы эталонной библиотеки (этап 31)", () => {
  it("27 матриц (v3/v4/v8 × маски 0–7 + авто) совпадают с эталоном построчно", () => {
    expect(fixtures.cases).toHaveLength(27);
    for (const c of fixtures.cases) {
      const matrix = qrMatrix(c.data, c.mask === null ? {} : { mask: c.mask });
      expect(matrix.length).toBe(c.size);
      const rows = matrix.map((row) => row.map((v) => (v ? "1" : "0")).join(""));
      expect(rows, `data="${c.data.slice(0, 40)}…" mask=${c.mask} v${c.version}`).toEqual(c.rows);
    }
  });

  it("авто-версия: минимальная подходящая; счётчик символов 8 бит до v10", () => {
    // v1-M вмещает 14 байт данных (16 кодовых слов), 12 байт — ещё v1; 16 байт — уже v2
    expect(qrMatrix("A").length).toBe(21);
    expect(qrMatrix("ABCDEFGHIJKL").length).toBe(21);
    expect(qrMatrix("ABCDEFGHIJKLMNOP").length).toBe(25);
    expect(qrMatrix("https://aiws.example.com/pay/inv-0001").length).toBe(29);
  });

  it("qrSvg: XML-корректный SVG с тихой зоной и тёмными модулями одним path", () => {
    const svg = qrSvg("https://aiws.example.com/pay/inv-0001");
    expect(svg.startsWith("<svg xmlns=\"http://www.w3.org/2000/svg\"")).toBe(true);
    expect(svg).toContain("viewBox=\"0 0 37 37\""); // 29 + тихая зона 4×2
    expect(svg).toContain("<path d=\"M4");
    expect(svg.endsWith("</svg>")).toBe(true);
  });

  it("переполнение и некорректные параметры — честные ошибки", () => {
    expect(() => qrMatrix("x".repeat(250))).toThrow(/не помещаются/); // v10-M вмещает 213 байт
    expect(() => qrMatrix("x".repeat(213)).length).not.toThrow();
    expect(() => qrMatrix("A", { version: 11 })).toThrow(/версия/);
    expect(() => qrMatrix("A", { mask: 8 })).toThrow(/маска/);
  });
});
