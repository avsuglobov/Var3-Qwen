/* demo-naming.mjs — правило этапа 31 «Чистый старт»: префикс «Демо-» снимается.
   В начале значения — заглавная буква («Демо-клиент А» → «Клиент А»), внутри — строчная
   («Демо-звонок Демо-клиенту Б» → «Звонок клиенту Б»). Общий для gen-seed.mjs и теста
   соответствия сида прототипу (tests/schemas.test.ts). */

export function deDemo(s) {
  let out = "";
  let i = 0;
  for (;;) {
    const idx = s.indexOf("Демо-", i);
    if (idx === -1) return out + s.slice(i);
    out += s.slice(i, idx);
    const next = s[idx + 5];
    if (next) {
      out += idx === 0 ? next.toUpperCase() : next.toLowerCase();
      i = idx + 6; // префикс и первая буква уже обработаны — не дублируем символ
    } else {
      i = idx + 5;
    }
  }
}

export function deDemoDeep(v) {
  if (Array.isArray(v)) return v.map(deDemoDeep);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deDemoDeep(x)]));
  if (typeof v === "string") return deDemo(v);
  return v;
}
