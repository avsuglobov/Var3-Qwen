/* Запрет хардкод-цветов в компонентах и страницах: hex, rgb()/hsl(), палитра Tailwind (bg-white, text-gray-500 …),
   а также классов text-/bg-/border-/ring-/fill-/stroke-<имя>, для которых нет токена в @theme inline
   (палитра обнулена через --color-*: initial — такие классы просто не генерируют цвет).
   Цвета живут только в токенах (styles/globals.css, блоки :root и .dark). Код выхода 1, если нашлись нарушения. */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const DIRS = ["app", "components", "lib"];
const PALETTE = "white|black|gray|grey|slate|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose";
const RULES = [
  [/#[0-9a-fA-F]{3,8}\b/, "hex-цвет"],
  [/\b(?:rgb|rgba|hsl|hsla|oklch)\(/, "функция цвета"],
  [new RegExp(`\\b(?:bg|text|border|ring|fill|stroke|from|to|via|outline|divide|shadow|accent|caret|decoration)-(?:${PALETTE})(?:-\\d{2,3})?\\b`), "цвет палитры Tailwind"]
];

/* --- токены цветов из @theme inline (styles/globals.css) --- */
const css = fs.readFileSync(path.join(ROOT, "styles/globals.css"), "utf8");
const themeBlock = css.match(/@theme inline \{([\s\S]*?)\n\}/)?.[1] ?? "";
const COLOR_TOKENS = new Set([...themeBlock.matchAll(/--color-([\w-]+)\s*:/g)].map((m) => m[1]));

/* Нецветовые утилиты с теми же префиксами (не ошибка): размеры шрифта, выравнивание, текстопреобразование,
   геометрия границ (t/b/l/r/x/y, -0/-2, стиль), числовые ring-/border- и произвольные значения text-[…] */
const TEXT_NONCOLOR = new Set(["xs", "sm", "base", "lg", "xl", "2xl", "3xl", "4xl", "5xl", "6xl", "7xl", "8xl", "9xl", "left", "center", "right", "justify", "uppercase", "lowercase", "capitalize", "balance", "pretty", "nowrap", "wrap", "ellipsis", "clip"]);
const BORDER_GEOM = new Set(["t", "b", "l", "r", "x", "y", "collapse", "dashed", "solid", "dotted", "double", "hidden", "none", "spacing", "offset"]);

/* Класс-токен с префиксом цвета: модификаторы до ':' берём по последнему сегменту, прозрачность /NN отбрасываем. */
const CLASS_RE = /\b(?:text|bg|border|ring|fill|stroke)-([A-Za-z0-9][\w.\[\]%\/-]*)/g;
const INNER_RE = /^(text|bg|border|ring|fill|stroke)-([A-Za-z0-9][\w.\[\]%\/-]*)$/;

function unknownColorClass(token) {
  const last = token.split(":").pop() ?? token;
  const m = last.match(INNER_RE);
  if (!m) return null;
  const prefix = m[1];
  const name = m[2].replace(/\/\d+(?:\.\d+)?%?$|\/\[\S+\]/, "");
  if (COLOR_TOKENS.has(name)) return null;
  if (name.startsWith("[")) return null; // произвольное значение (ловится правилом hex-цвета при необходимости)
  if (/^\d/.test(name)) return null; // border-0, border-b-2, ring-2
  const head = name.split("-")[0];
  if (prefix === "text" && TEXT_NONCOLOR.has(head)) return null;
  if (prefix === "border" && BORDER_GEOM.has(head)) return null;
  if (prefix === "ring" && (BORDER_GEOM.has(head) || head === "offset")) return null;
  return m[0];
}

function walk(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== "fonts") out.push(...walk(p)); }
    else if (/\.(tsx?|css)$/.test(e.name)) out.push(p);
  }
  return out;
}

const bad = [];
for (const d of DIRS) {
  for (const file of walk(path.join(ROOT, d))) {
    const lines = fs.readFileSync(file, "utf8").split("\n");
    lines.forEach((line, i) => {
      const code = line.replace(/\/\/.*$/, "").replace(/\/\*.*?\*\//g, "");
      for (const [re, what] of RULES) if (re.test(code)) bad.push(`${path.relative(ROOT, file)}:${i + 1}  ${what}: ${line.trim().slice(0, 100)}`);
      // Ссылки на CSS custom properties внутри arbitrary values не являются Tailwind-классами.
      // Иначе имя переменной, например --text-card-title, ошибочно распознаётся как text-card-title.
      const classScan = code.replace(/var\(\s*--[^)]*\)/g, "");
      // классы без токена в @theme inline (палитра обнулена — цвет не сгенерируется)
      for (const m of classScan.matchAll(CLASS_RE)) {
        if (unknownColorClass(m[0])) bad.push(`${path.relative(ROOT, file)}:${i + 1}  нет токена --color-*: ${line.trim().slice(0, 100)}`);
      }
    });
  }
}

// globals.css: hex только внутри блоков токенов :root и .dark
let rest = css;
for (const sel of [":root", ".dark"]) {
  const s = rest.indexOf(`${sel} {`);
  let depth = 0, end = s;
  for (let i = rest.indexOf("{", s); i < rest.length; i++) { if (rest[i] === "{") depth++; else if (rest[i] === "}" && --depth === 0) { end = i; break; } }
  rest = rest.slice(0, s) + rest.slice(end + 1);
}
rest.split("\n").forEach((line, i) => { if (/#[0-9a-fA-F]{3,8}\b/.test(line)) bad.push(`styles/globals.css (вне токенов): ${line.trim().slice(0, 100)}`); });

if (bad.length) { console.error("Хардкод-цвета найдены:\n" + bad.map((b) => "  " + b).join("\n")); process.exit(1); }
console.log("check:colors — хардкод-цветов нет");
