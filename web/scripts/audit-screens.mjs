/* audit-screens.mjs — инвентаризация и скриншоты AI Workspace для внешнего UI-аудита.
   Только чтение: код продукта не меняется; результаты в audit-output/ (в git не коммитится).
   Фазы: node scripts/audit-screens.mjs p1|p2|p3|p4|p5|post  (сборка должна быть свежей: npm run build)
   Промпт 3.1: фазу можно задать и флагом --phase=p1 или переменной AUDIT_PHASES=p1
   (приоритет: позиционный аргумент → --phase= → AUDIT_PHASES → p1; поведение полного
   прогона npm run audit:screens не меняется — там фазы передаются позиционно).
   Отчёт по правилам съёмки — см. coverage.md и README в aiws-audit-docs.zip. */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."); // web/
const OUT = path.join(ROOT, "..", "audit-output");
const SCR = path.join(OUT, "screens");
const PAIRS = path.join(OUT, "pairs");
const STATE = path.join(OUT, "state");
const PORT = Number(process.env.AUDIT_PORT || 3123); // уникальный порт на прогон — защита от чужого сервера на 3123
const BASE = `http://127.0.0.1:${PORT}`;
const AXE_PATH = createRequire(path.join(ROOT, "package.json")).resolve("axe-core/axe.min.js");
const SECRETS = path.join(ROOT, ".data", "secrets.json");

/* Промпт 3.1: позиционный аргумент (как раньше), затем --phase=p1, затем AUDIT_PHASES=p1. */
function resolvePhase(argv) {
  const positional = argv[2];
  const flag = argv.find((a) => typeof a === "string" && a.startsWith("--phase="));
  if (flag) return flag.slice("--phase=".length).toLowerCase();
  if (positional) return String(positional).toLowerCase();
  const env = process.env.AUDIT_PHASES?.trim().toLowerCase();
  if (env) return env.split(",")[0].trim();
  return "p1";
}
const PHASE = resolvePhase(process.argv);
mkdirSync(STATE, { recursive: true });

const FIXED_DATE = "2026-12-04T10:30:00";
const DETIRM_CSS = "*{animation:none!important;transition:none!important;caret-color:transparent!important;scroll-behavior:auto!important}";
const SIZES = { d1440: [1440, 900], d1024: [1024, 768], d390: [390, 844] };

const results = [];
const check = (name, ok, extra) => { results.push({ name, ok: !!ok }); console.log((ok ? "  ok   " : "  FAIL ") + name + (extra ? " — " + extra : "")); };

let server = null, serverExit = null, serverLog = [];
/* Тестовый мастер-ключ UI-аудита (hex-64 из «a», НЕ секрет — только тестовому дочернему процессу
   production-сервера аудита; то же значение, что E2E_MASTER_KEY в e2e/lib/harness.mjs). */
const AUDIT_MASTER_KEY = "a".repeat(64);
async function startServer({ setupCode = false } = {}) {
  if (server) throw new Error("нельзя запустить сервер аудита до остановки предыдущего");
  // Не переносим вывод прошлого процесса: setup-token читается только из текущего запуска.
  serverLog = [];
  // Аудит всегда использует собственный каталог web/.data: окружение CI не должно
  // подменять его внешним/сохранённым AIWS_DATA_DIR, иначе «чистая установка» не чистая.
  // Open-mode выключен во всех средах: аудит должен проверять реальные cookie-сессии,
  // а не обходить AuthGate. После bootstrap adminSession входит через UI.
  const env = { ...process.env, NEXT_TELEMETRY_DISABLED: "1", PORT: String(PORT), AIWS_DEBUG: "1", AIWS_ALLOW_OPEN_MODE: "0", AIWS_MASTER_KEY: AUDIT_MASTER_KEY, AIWS_DATA_DIR: path.join(ROOT, ".data") };
  env.AIWS_REQUIRE_SETUP_CODE = setupCode ? "1" : "0";
  const child = spawn(process.execPath, [createRequire(path.join(ROOT, "package.json")).resolve("next/dist/bin/next"), "start", "-p", String(PORT)], { stdio: ["ignore", "pipe", "pipe"], env, cwd: ROOT });
  server = child;
  serverExit = new Promise((resolve) => {
    child.once("exit", (code, signal) => resolve({ code, signal }));
    child.once("error", (error) => resolve({ error }));
  });
  child.stdout.on("data", (d) => { serverLog.push(String(d)); });
  child.stderr.on("data", (d) => { serverLog.push(String(d)); });
  return waitReady(child, serverExit);
}
async function stopServer() {
  const child = server;
  const exited = serverExit;
  if (!child) return;
  server = null;
  serverExit = null;
  // SIGKILL завершает next-server надёжно; обязательно ждём событие exit до очистки .data.
  if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
  if (exited) {
    let timeout;
    try {
      const result = await Promise.race([
        exited,
        new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error("сервер аудита не завершился за 5 секунд")), 5000); })
      ]);
      if (result?.error) throw result.error;
    } finally {
      if (timeout) clearTimeout(timeout);
    }
  }
}
/* Диагностика неудачи waitReady: перед ошибкой печатаем не более 30 строк лога сервера —
   и только прошедших строгий allowlist. Главный принцип: при сомнении строка не выводится,
   безопасность важнее полноты диагностики.
   1) Allowlist — основной механизм допуска. Разрешены только фактически наблюдаемые
      безопасные формы вывода `next start` Next.js 15.5.29 и узнаваемые системные ошибки:
      «Ready in N ms» (строгий формат: число + «ms», без суффиксов/хвостов),
      «Failed to start server», НОРМАЛИЗОВАННОЕ имя известной системной ошибки
      (EADDRINUSE/ECONNREFUSED/EACCES/ENOENT без адресов, портов и произвольных значений),
      строгие поля дампа кода ошибки (code/errno/syscall/address/port) и скобки дампа.
      Сообщений «Compiled …» в production-старте Next.js 15.5.29 нет (формат dev-режима) —
      соответствующая ветка удалена, любые «Compiled»-строки отбрасываются.
      Произвольные «Error: …», кадры стека «at …», URL, query-параметры и любые неопознанные
      сообщения не выводятся вовсе (безопасной нормализации stack-кадров нет — отбрасываем).
   2) Deny-фильтр поверх allowlist — дополнительная страховка: маркеры учётных данных
      (authorization/cookie/token/api key/secret/password/session/bearer/env), префиксы ключей
      (sk-/ghp_/gho_/github_pat_), JWT (eyJ), URL и query (?&=, http(s)://), длинные
      буквенно-цифровые/Base64-последовательности (≥24), hex (≥16), числовые серии (≥16),
      длина строки >200 символов.
   Успешный запуск ничего не печатает; если безопасных строк нет — только исходная ошибка.
   Исходный serverLog наружу не экспортируется: единственный публичный интерфейс — чистая
   функция safeLogLines(lines, max), принимающая строки вызывающего и возвращающая только
   отфильтрованные; доступ к необработанному массиву есть только внутри этого модуля. */
const UNSAFE_LOG_MARK = /(AIWS_|authorization|set-cookie|cookie|secret|passw|token|api[_-]?key|access[_-]?key|credential|bearer|nonce|env|jwt|session|sk-|ghp_|gho_|github_pat_|\?|&|=|eyJ|https?:\/\/|[A-Za-z0-9+\/_=-]{24,}|[a-f0-9]{16,}|\d{16,})/i;
const SAFE_DUMP_LINE = /^\s*(?:code: '(?:EADDRINUSE|ECONNREFUSED|EACCES|ENOENT)',?|errno: -?\d{1,5},?|syscall: '[a-z]{2,20}',?|address: '(?:::|0\.0\.0\.0|[0-9.]{7,15}|)',?|port: \d{1,5},?)$/;
const KNOWN_ERR_CODE = /^\s*Error: (?:(?:listen|connect|bind|write|read|open) )?(EADDRINUSE|ECONNREFUSED|EACCES|ENOENT)\b/;
function normalizeSafeLogLine(l) {
  if (!l || l.length > 200) return null;
  let m;
  if (/^\s*[✓⨯!-]*\s*Ready in \d{1,6}ms$/.test(l)) return l.trim();
  if (/^\s*[✓⨯!-]*\s*Failed to start server$/.test(l)) return l.trim();
  // известный код системной ошибки → ФИКСИРОВАННАЯ нормализованная строка «Error: <КОД>»;
  // исходное описание, адреса, порты, пути и произвольный хвост никогда не попадают в вывод
  if ((m = l.match(KNOWN_ERR_CODE))) return "Error: " + m[1];
  if (SAFE_DUMP_LINE.test(l)) return l.trim();
  if (/^\s*[{}]\s*$/.test(l)) return l.trim();
  return null;
}
/* Чистая функция-фильтр: принимает строки вызывающего, возвращает только безопасные (≤ max).
   Единственный экспортируемый интерфейс диагностики логов — исходный serverLog наружу
   не раскрывается. max: принимается только конечное неотрицательное целое число, не более 30;
   любое некорректное значение (отрицательное, дробное, NaN, Infinity, null, undefined и т.п.)
   молча заменяется безопасным значением по умолчанию 30 — функция не выбрасывает ошибок. */
export function safeLogLines(rawLines, max = 30) {
  const limit = Number.isInteger(max) && max >= 0 && max <= 30 ? max : 30;
  const safe = [];
  for (const raw of rawLines) {
    if (safe.length >= limit) break;
    const norm = normalizeSafeLogLine(typeof raw === "string" ? raw.trimEnd() : "");
    if (norm !== null && !UNSAFE_LOG_MARK.test(norm)) safe.push(norm);
  }
  return safe;
}
function tailServerLogSafe(max = 30) {
  return safeLogLines(serverLog.join("").split(/\r?\n/).filter(Boolean), max);
}
// Код установки читается только внутри audit-процесса и никогда не выводится в логах.
export function setupCodeFromServerLog() {
  const match = serverLog.join("").match(/\[setup\] Код установки для создания первого администратора: ([ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4})/);
  return match?.[1] ?? null;
}
async function waitReady(child, exited) {
  const deadline = Date.now() + 90_000;
  let attempt = 0;
  while (Date.now() < deadline) {
    // Не принимаем ответ постороннего/старого процесса за готовность только что созданного child.
    if (child.exitCode !== null || child.signalCode !== null) {
      const result = await exited;
      throw new Error(`сервер аудита завершился до готовности (code=${result?.code ?? "—"}, signal=${result?.signal ?? "—"})`);
    }
    attempt += 1;
    try {
      const r = await fetch(BASE + "/overview", { signal: AbortSignal.timeout(5_000) });
      if (r.ok) {
        if (child.exitCode !== null || child.signalCode !== null) continue;
        console.log(`  сервер готов после ${attempt} проверок (pid=${child.pid})`);
        return;
      }
    } catch (error) {
      if (attempt % 10 === 0) console.log(`  ожидание сервера: попытка ${attempt} (${error?.name || "ошибка"})`);
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  const tail = tailServerLogSafe(30);
  if (tail.length) console.error("Последние строки лога сервера (чувствительные строки скрыты):\n" + tail.join("\n"));
  throw new Error("сервер не поднялся за 90 секунд");
}

/* ---------- окружения .data ---------- */
// envStore("A") — каталог снимка состояния; активное .data подменяется до старта сервера.
function swapData(src) {
  rmSync(path.join(ROOT, ".data"), { force: true, recursive: true });
  if (src) cpSync(src, path.join(ROOT, ".data"), { recursive: true });
}
function saveData(dst) {
  rmSync(dst, { force: true, recursive: true });
  cpSync(path.join(ROOT, ".data"), dst, { recursive: true });
}

async function api(pathname, opts) { return fetch(BASE + pathname, opts); }

async function loadDemo() {
  const r = await api("/api/data/demo", { method: "POST" });
  if (!r.ok) throw new Error("demo → " + r.status);
}

/* ---------- playwright ---------- */
async function newBrowser() {
  const mod = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
  // CHROMIUM_PATH — как в e2e/lib/harness.mjs: окружение с системным Chromium без кеша playwright
  return (mod.chromium ?? mod.default?.chromium).launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: process.env.CHROMIUM_ARGS ? process.env.CHROMIUM_ARGS.split(" ") : ["--no-sandbox"] });
}

async function newPage(browser, { size = SIZES.d1440, role = "admin", clock = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] }, locale: "ru-RU", timezoneId: "Asia/Tomsk", reducedMotion: "reduce", deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  if (clock) await page.clock.install({ time: FIXED_DATE }); // фиксированные часы (зона — из контекста, Asia/Tomsk)
  const consoleProblems = [], failed = [];
  page.on("console", (m) => { if (["error", "warning"].includes(m.type())) consoleProblems.push(m.type() + ": " + m.text().slice(0, 200)); });
  page.on("response", (r) => { if (r.status() >= 400) failed.push(r.status() + " " + new URL(r.url()).pathname); });
  page.on("requestfailed", (r) => {
    // Диагностика причин сетевых сбоев: метод, путь и errorText (например net::ERR_ABORTED —
    // штатная отмена браузером при навигации, или настоящая сетевая ошибка).
    // Тело запроса, заголовки (включая авторизацию), cookies, токены и персональные
    // данные не записываются — только метод, путь и код ошибки сети.
    failed.push(`failed ${r.method()} ${new URL(r.url()).pathname} ${r.failure()?.errorText ?? "unknown"}`);
  });
  page._audit = { consoleProblems, failed };
  await page.addInitScript(() => { try { localStorage.removeItem("aiws-theme"); } catch {} });
  if (role !== "admin") await loginAs(page, role);
  return page;
}
