/* check-fonts.mjs — доказательство пункта 1 приёмки: в реальной production-сборке
 * кириллица берётся из кириллических woff2, а не из системной подстановки.
 * Запуск: node scripts/check-fonts.mjs [BASE]  (BASE — адрес запущенного `next start`, по умолчанию http://127.0.0.1:4173)
 * Печатает: список сетевых запросов woff2, список загруженных FontFace (family, weight, unicode-range),
 * document.fonts.check по кириллическим строкам для всех трёх семейств и ширину глифов
 * «Заголовок» в AppSerif против Arial/Georgia (ширина AppSerif ≠ Arial — рисуется не подстановкой).
 */
import { chromium } from "playwright";

const BASE = process.argv[2] ?? "http://127.0.0.1:4173";

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: process.env.CHROMIUM_ARGS ? process.env.CHROMIUM_ARGS.split(" ") : [] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const fontReqs = [];
page.on("response", (r) => { if (/\.woff2(\?|$)/.test(r.url())) fontReqs.push(`${r.status()} ${new URL(r.url()).pathname}`); });

await page.goto(BASE + "/overview", { waitUntil: "networkidle" });
await page.evaluate(() => document.fonts.ready);

const faces = await page.evaluate(() =>
  [...document.fonts].map((f) => `${f.family} ${f.weight} [${f.status}] ${f.unicodeRange}`)
);
const glyphCheck = await page.evaluate(() => ({
  serifCyr: document.fonts.check("28px AppSerif", "Заголовок страницы"),
  sansCyr: document.fonts.check("14px AppSans", "Требует человека"),
  monoCyr: document.fonts.check("12px AppMono", "Требует"),
  h1Family: getComputedStyle(document.querySelector("h1")).fontFamily
}));
// Рендер-доказательство: ширина кириллической строки в AppSerif против подстановок.
const widths = await page.evaluate(() => {
  const w = (font) => {
    const c = document.createElement("canvas").getContext("2d");
    c.font = font;
    return Math.round(c.measureText("Заголовок: Диалоги").width * 100) / 100;
  };
  return { appSerif: w('600 28px "AppSerif"'), arial: w('600 28px Arial'), georgia: w('600 28px Georgia'), times: w('600 28px "Times New Roman"') };
});
const widthsSans = await page.evaluate(() => {
  const w = (font) => {
    const c = document.createElement("canvas").getContext("2d");
    c.font = font;
    return Math.round(c.measureText("Требует человека").width * 100) / 100;
  };
  return { appSans: w('400 14px "AppSans"'), arial: w('400 14px Arial') };
});

console.log("== woff2 по сети ==");
console.log(fontReqs.join("\n") || "(не запрошено — взяты из preload/кэша)");
console.log("\n== FontFace (все) ==");
console.log(faces.join("\n"));
console.log("\n== document.fonts.check (кириллица) ==");
console.log(JSON.stringify(glyphCheck, null, 2));
console.log("\n== ширина кириллической строки ==");
console.log("AppSerif vs подстановки:", JSON.stringify(widths));
console.log("AppSans vs Arial:", JSON.stringify(widthsSans));

const loadedCyr = faces.filter((f) => /U\+400-45F/i.test(f) && /\[loaded\]/.test(f));
const ok = loadedCyr.length >= 3 && glyphCheck.serifCyr && glyphCheck.sansCyr && glyphCheck.monoCyr && widths.appSerif !== widths.arial && widthsSans.appSans !== widths.arial;
console.log("\nИТОГ:", ok ? "OK — кириллица из локальных woff2, подстановки не участвуют" : "FAIL");
await browser.close();
process.exit(ok ? 0 : 1);
