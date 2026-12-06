import localFont from "next/font/local";

/**
 * Шрифты через next/font/local, файлы лежат в репозитории (лицензия OFL, пакеты @fontsource-variable),
 * поэтому сборка и работа не зависят от сети. Кириллица и латиница — отдельные подмножества с
 * unicode-range: браузер берёт глиф из нужного файла по символу.
 *
 * «Тёплая редакция»: один набор шрифтов в обеих темах. Заголовки — Source Serif 4 (тёплая
 * «редакционная» антиква с полной кириллицей). Интерфейс — Geist. Данные (код, номера
 * документов, идентификаторы, API-ключи) — Geist Mono. Шрифты без кириллицы (Fraunces) и
 *theme-специфичные наборы (Inter, JetBrains Mono) больше не используются.
 *
 * next/font требует явных литералов в аргументах, поэтому вызовы выписаны без констант и обёрток.
 */
export const sourceSerifLatin = localFont({
  src: "../app/fonts/source-serif-4-latin.woff2",
  weight: "200 900",
  display: "swap",
  variable: "--font-serif-latin",
  declarations: [{ prop: "unicode-range", value: "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD" }]
});
export const sourceSerifCyr = localFont({
  src: "../app/fonts/source-serif-4-cyrillic.woff2",
  weight: "200 900",
  display: "swap",
  variable: "--font-serif-cyr",
  declarations: [{ prop: "unicode-range", value: "U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116" }]
});
export const geistLatin = localFont({
  src: "../app/fonts/geist-latin.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--font-geist-latin",
  declarations: [{ prop: "unicode-range", value: "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD" }]
});
export const geistCyr = localFont({
  src: "../app/fonts/geist-cyrillic.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--font-geist-cyr",
  declarations: [{ prop: "unicode-range", value: "U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116" }]
});
export const geistMonoLatin = localFont({
  src: "../app/fonts/geist-mono-latin.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--font-geist-mono-latin",
  declarations: [{ prop: "unicode-range", value: "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD" }]
});
export const geistMonoCyr = localFont({
  src: "../app/fonts/geist-mono-cyrillic.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--font-geist-mono-cyr",
  declarations: [{ prop: "unicode-range", value: "U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116" }]
});

/** Классы с CSS-переменными всех шрифтов — вешаются на <html>. */
export const fontVariables: string = [sourceSerifLatin, sourceSerifCyr, geistLatin, geistCyr, geistMonoLatin, geistMonoCyr]
  .map((f) => f.variable)
  .join(" ");
