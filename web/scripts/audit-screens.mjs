/* audit-screens.mjs — инвентаризация и скриншоты AI Workspace для внешнего UI-аудита.
   Только чтение: код продукта не меняется; результаты в audit-output/ (в git не коммитится).
   Фазы: node scripts/audit-screens.mjs p1|p2|p3|p4|p5|post  (сборка должна быть свежей: npm run build)
   Промпт 3.1: фазу можно задать и флагом --phase=p1 или переменной AUDIT_PHASES=p1
   (приоритет: позиционный аргумент → --phase= → AUDIT_PHASES → p1; поведение полного
   прогона npm run audit:screens не меняется — там фазы передаются позиционно).
   Отчёт по правилам съёмки — см. coverage.md и README в aiws-audit-docs.zip. */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import os from "node:os";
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

let server = null, serverLog = [], serverExit = null, serverSpawnError = null, serverClosed = Promise.resolve();
let serverShutdown = Promise.resolve();
/* Тестовый мастер-ключ UI-аудита (hex-64 из «a», НЕ секрет — только тестовому дочернему процессу
   production-сервера аудита; то же значение, что E2E_MASTER_KEY в e2e/lib/harness.mjs). */
const AUDIT_MASTER_KEY = "a".repeat(64);
/* TAC requires an owner-only ephemeral keyring for the isolated UI audit server.
   Reuse one test keyring across server restarts in this parent process. */
let auditTacKeyring = null;
function ensureAuditTacKeyring() {
  if (auditTacKeyring) return auditTacKeyring;
  const dir = mkdtempSync(path.join(os.tmpdir(), "aiws-ui-audit-tac-"));
  try {
    chmodSync(dir, 0o700);
    const now = new Date();
    const keyId = `tac-${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, "0")}-test-1`;
    const keyringPath = path.join(dir, "tac.keyring.json");
    const payload = [{ key_id: keyId, secret: randomBytes(32).toString("hex"), max_ttl_seconds: 120 }];
    writeFileSync(keyringPath, JSON.stringify(payload), { flag: "wx", mode: 0o600 });
    chmodSync(keyringPath, 0o600);
    auditTacKeyring = { dir, path: keyringPath };
    return auditTacKeyring;
  } catch (error) {
    rmSync(dir, { recursive: true, force: true });
    throw error;
  }
}
function cleanupAuditTacKeyring() {
  if (!auditTacKeyring) return;
  const { dir } = auditTacKeyring;
  auditTacKeyring = null;
  try {
    chmodSync(dir, 0o700);
    rmSync(dir, { recursive: true, force: true });
  } catch {
    // Best-effort cleanup inside the runner's ephemeral temp root.
  }
}
process.once("exit", cleanupAuditTacKeyring);
async function startServer({ setupCode = false } = {}) {
  await serverShutdown;
  if (server) await stopServer();
  const tacKeyring = ensureAuditTacKeyring();
  const env = {
    ...process.env,
    NEXT_TELEMETRY_DISABLED: "1",
    PORT: String(PORT),
    AIWS_DEBUG: "1",
    AIWS_MASTER_KEY: AUDIT_MASTER_KEY,
    AIWS_TAC_KEYRING_PATH: tacKeyring.path,
    AIWS_TAC_ENV: "test"
  };
  if (!setupCode) env.AIWS_REQUIRE_SETUP_CODE = "0";
  serverExit = null;
  serverSpawnError = null;
  serverLog = [];
  server = spawn(process.execPath, [createRequire(path.join(ROOT, "package.json")).resolve("next/dist/bin/next"), "start", "-p", String(PORT)], { stdio: ["ignore", "pipe", "pipe"], env, cwd: ROOT, detached: process.platform !== "win32" });
  serverClosed = new Promise((resolve) => server.once("close", resolve));
  server.stdout.on("data", (d) => { serverLog.push(String(d)); });
  server.stderr.on("data", (d) => { serverLog.push(String(d)); });
  server.once("error", (error) => { serverSpawnError = error?.code || "SPAWN_ERROR"; });
  server.once("exit", (code, signal) => { serverExit = { code, signal }; });
  return waitReady();
}
async function stopServer() {
  const child = server;
  const closed = serverClosed;
  server = null;
  if (!child) return serverShutdown;
  // Next CLI запускает next-server как дочерний процесс. Завершаем всю отдельную группу,
  // иначе orphan next-server продолжает держать PORT и обслуживать следующую среду со старой .data.
  serverShutdown = (async () => {
    try {
      if (process.platform !== "win32" && child.pid) process.kill(-child.pid, "SIGKILL");
      else child.kill("SIGKILL");
    } catch {
      try { child.kill("SIGKILL"); } catch {}
    }
    await closed;
  })();
  return serverShutdown;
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
const UNSAFE_LOG_MARK = /(AIWS_|authorization|set-cookie|cookie|secret|passw|token|api[_-]?key|access[_-]?key|credential|bearer|nonce|env|jwt|session|sk-|ghp_|gho_|github_pat_|\?|&|=|eyJ|https?:\/\/|[A-Za-z0-9+\/=_-]{24,}|[a-f0-9]{16,}|\d{16,})/i;
const SAFE_DUMP_LINE = /^\s*(?:code: '(?:EADDRINUSE|ECONNREFUSED|EACCES|ENOENT)',?|errno: -?\d{1,5},?|syscall: '[a-z]{2,20}',?|address: '(?:::|0\.0\.0\.0|[0-9.]{7,15}|)',?|port: \d{1,5},?)$/;
const KNOWN_ERR_CODE = /^\s*Error: (?:(?:listen|connect|bind|write|read|open) )?(EADDRINUSE|ECONNREFUSED|EACCES|ENOENT)\b/;
function normalizeSafeLogLine(l) {
  if (typeof l !== "string" || !l) return null;
  // Strip terminal control sequences before applying the allowlist. Raw output is never printed.
  l = l.replace(/\u001B\[[0-?]*[ -/]*[@-~]/g, "").replace(/\u001B\][^\u0007]*(?:\u0007|\u001B\\)/g, "").trim();
  if (!l || l.length > 200) return null;
  let m;
  if (/^\s*[✓⨯!-]*\s*Ready in \d{1,6}ms$/.test(l)) return l.trim();
  if (/^\s*[✓⨯!-]*\s*Failed to start server$/.test(l)) return l.trim();
  // Summarize this exact fail-closed TAC message without exposing variable names or values.
  if (/^\[TAC\] startup rejected; terminating server \(fail-closed\): TAC keyring rejected: AIWS_TAC_KEYRING_PATH and AIWS_TAC_ENV must be configured \(fail-closed\)$/i.test(l)) {
    return "TAC startup: keyring rejected (fail-closed)";
  }
  if ((m = l.match(KNOWN_ERR_CODE))) return "Error: " + m[1];
  if (SAFE_DUMP_LINE.test(l)) return l.trim();
  if (/^\s*[{}]\s*$/.test(l)) return l.trim();

  const s = l.toLowerCase();
  if (/could not find (a )?production build|production build (was )?not found/.test(s))
    return "Next.js startup: production build missing";
  if (/cannot find module|module not found|err_module_not_found/.test(s))
    return "Node.js startup: required module missing";
  if (/invalid (next\.config|configuration)|configuration .*invalid/.test(s))
    return "Next.js startup: invalid configuration";
  if (/uncaught exception|uncaught error/.test(s))
    return "Node.js startup: uncaught exception";
  if (/fatal error/.test(s))
    return "Node.js startup: fatal error";
  if (/failed to load.*(module|config)|unable to load.*(module|config)/.test(s))
    return "Node.js startup: module/config load failed";
  // Next.js CLI can prefix exceptions with symbols/labels (e.g. "⨯ Error:").
  if (/\b(?:error|typeerror|referenceerror|syntaxerror|rangeerror)\b(?:\s+\[[^\]]+\])?\s*:/i.test(l)) {
    const kind = /\btypeerror\b/i.test(l) ? "TypeError"
      : /\breferenceerror\b/i.test(l) ? "ReferenceError"
      : /\bsyntaxerror\b/i.test(l) ? "SyntaxError"
      : /\brangeerror\b/i.test(l) ? "RangeError" : "Error";
    return "Node.js startup: " + kind;
  }
  if (/next\.js.*(error|failed)|error.*next\.js/.test(s))
    return "Next.js startup: framework error";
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
function classifyPrivateLogLine(raw) {
  // Emit only fixed labels. Do not return source fragments or variable values.
  if (typeof raw !== "string" || !raw.trim()) return "empty";
  const line = raw
    .replace(/\u001B\[[0-?]*[ -/]*[@-~]/g, "")
    .replace(/\u001B\][^\u0007]*(?:\u0007|\u001B\\)/g, "")
    .trim();
  if (!line) return "empty";

  // Recognize Next.js startup banner/status lines without exposing addresses or env paths.
  if (/^▲\s*Next\.js\b/i.test(line)) return "next-cli-banner";
  if (/^-\s*Local:/i.test(line)) return "next-cli-local-address-hidden";
  if (/^-\s*Network:/i.test(line)) return "next-cli-network-address-hidden";
  if (/^-\s*Environments:/i.test(line)) return "next-cli-env-file-list-hidden";

  // Classify TAC startup rejection without exposing environment variable names or values.
  if (/^\[TAC\] startup rejected; terminating server \(fail-closed\): TAC keyring rejected:/i.test(line)) {
    return "tac-keyring-rejected";
  }

  // Detect common fatal categories before applying the broad secret-pattern denylist.
  const errorMatch = line.match(/\b(TypeError|ReferenceError|SyntaxError|RangeError|URIError|EvalError|Error)\b/i);
  if (errorMatch) return "error-type:" + errorMatch[1];
  const codeMatch = line.match(/\b(EADDRINUSE|ECONNREFUSED|EACCES|ENOENT|ERR_[A-Z0-9_]+)\b/i);
  if (codeMatch) return "system-error-code:" + codeMatch[1].toUpperCase();
  if (/cannot find module|module not found|failed to load module|module resolution/i.test(line)) return "module-resolution-failure";
  if (/failed to load.*config|invalid.*config|configuration.*(invalid|failed)|next\.config/i.test(line)) return "configuration-load-failure";
  if (/permission denied|operation not permitted|access is denied/i.test(line)) return "permission-failure";
  if (/address already in use|listen.*failed|failed.*listen|bind.*failed/i.test(line)) return "port-bind-failure";
  if (/no such file|file not found|cannot find.*(file|path)|missing.*(file|artifact)/i.test(line)) return "missing-file-or-artifact";
  if (/database|postgres|redis|connection refused/i.test(line)) return "dependency-connection-failure";
  if (/out of memory|heap out of memory|allocation failed/i.test(line)) return "memory-failure";
  if (/invalid environment|environment variable|missing environment/i.test(line)) return "environment-validation-failure";

  if (/^at\s/.test(line) || /\bat\s+[^ ]+\s+\(/.test(line)) return "stack-frame";
  if (/^[-✓⨯!▲]/.test(line)) return "next-cli-status-unclassified";
  if (/https?:|localhost|127\.0\.0\.1|\bport\b|\baddress\b/i.test(line)) return "network-or-address-detail-hidden";
  if (UNSAFE_LOG_MARK.test(line)) return "blocked-sensitive-detail";
  if (line.length > 200) return "over-200-chars";
  return "unrecognized-format";
}
function privateLogSummary(rawLines) {
  const counts = new Map();
  for (const raw of rawLines) {
    const category = classifyPrivateLogLine(raw);
    counts.set(category, (counts.get(category) || 0) + 1);
  }
  return [...counts.entries()].map(([category, count]) => category + "=" + count).join(", ");
}
function startupFailure(message) {
  const raw = serverLog.join("");
  const rawLines = raw ? raw.split(/\r?\n/).filter(Boolean) : [];
  const tail = tailServerLogSafe(30);
  if (tail.length) {
    console.error("Классифицированные строки лога сервера (исходный текст скрыт):\\n" + tail.join("\\n"));
  }
  // Separate private classification from the strict display allowlist.
  // Only fixed category labels and counts are emitted; raw output stays private.
  const summary = privateLogSummary(rawLines);
  console.error("Безопасная классификация исходных строк: " + (summary || "no-output"));
  console.error("Диагностика запуска: stdout/stderr bytes=" + Buffer.byteLength(raw) +
    ", lines=" + rawLines.length +
    ", ansi=" + (/\u001B/.test(raw) ? "yes" : "no") +
    ", safe-classified-lines=" + tail.length);
  return new Error(message);
}
async function waitReady() {
  let lastStatus = null;
  for (let i = 0; i < 160; i++) {
    if (serverSpawnError) throw startupFailure("не удалось запустить процесс сервера (" + serverSpawnError + ")");
    if (serverExit) {
      // Node emits "exit" before stdout/stderr are guaranteed to be fully drained.
      // Wait for "close" so the final diagnostic bytes reach serverLog before sanitizing.
      await serverClosed;
      throw startupFailure("процесс сервера завершился до готовности (code=" + serverExit.code + ", signal=" + (serverExit.signal || "none") + ")");
    }
    try {
      const r = await fetch(BASE + "/overview");
      lastStatus = r.status;
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw startupFailure("сервер не поднялся (последний HTTP status=" + (lastStatus ?? "нет ответа") + ")");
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
    // Navigation and auth-gate transitions routinely abort requests from the
    // previous screen. Those cancellations are not failed dependencies.
    const reason = r.failure()?.errorText ?? "";
    if (/net::ERR_ABORTED|net::ERR_CANCELED/i.test(reason)) return;
    failed.push("failed " + new URL(r.url()).pathname);
  });
  page._audit = { consoleProblems, failed };
  await page.addInitScript(() => { try { localStorage.removeItem("aiws-theme"); } catch {} });
  if (role !== "admin") await loginAs(page, role);
  return page;
}

async function loginAs(page, role) {
  // сессия роли: вход через UI (cookie сессии в контексте); users созданы в среде A
  await page.goto(BASE + "/overview", { waitUntil: "networkidle" }).catch(() => {});
  // Новый BrowserContext не имеет сессии: ждём именно gate, а не ранний aside,
  // иначе сценарий manager/viewer может пропустить вход и снять публичный/ошибочный экран.
  await page.locator("[data-testid=auth-gate]").waitFor({ state: "visible", timeout: 30000 });
  await page.locator("[data-testid=auth-login]").fill(role === "manager" ? "manager1" : "viewer1");
  await page.locator("[data-testid=auth-password]").fill("Password123");
  await page.locator("[data-testid=auth-submit]").click();
  await page.locator("[data-testid=auth-gate]").waitFor({ state: "detached", timeout: 20000 });
}

const THEME_LABELS = { light: "Светлая", dark: "Тёмная" };
async function setTheme(page, theme) {
  // штатная кнопка: dropdown «Переключить тему» → пункт «Светлая/Тёмная»
  await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
  const already = await page.evaluate((t) => document.documentElement.classList.contains(t), theme);
  if (already) return;
  const btn = page.getByRole("button", { name: "Переключить тему" });
  if (await btn.count()) {
    await btn.click();
    const item = page.getByRole("menuitemradio", { name: THEME_LABELS[theme] });
    if (await item.count()) { await item.click(); await page.waitForTimeout(250); return; }
    await page.keyboard.press("Escape");
  }
}

async function settle(page) {
  await page.waitForLoadState("networkidle", { timeout: 12000 }).catch(() => {});
  await page.evaluate(() => document.fonts.ready.then(() => {}));
  await page.waitForTimeout(400);
}

/* ---------- технические проверки (раздел 5 ТЗ) ---------- */
async function collectChecks(page, url) {
  const axeSrc = readFileSync(AXE_PATH, "utf-8");
  return page.evaluate(async ({ url, axeSrc }) => {
    const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none"; };
    const txt = (el) => (el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 90);
    const out = { url, title: document.title, h1: document.querySelectorAll("h1").length, console: [], overflow: [], smallText: [], truncated: [], imgNoAlt: [], noName: [], tapSmall: [], focusOrder: [] };
    // переполнение
    const body = document.body;
    if (body.scrollWidth > body.clientWidth + 1) out.overflow.push("body " + body.scrollWidth + ">" + body.clientWidth);
    for (const el of document.querySelectorAll("main *")) {
      if (!vis(el)) continue;
      // Этап 5: штатные механики не дефекты — горизонтальный скролл (overflow-x: auto/scroll)
      // и усечение с многоточием (text-overflow: ellipsis, отдельно учитывается правилом «усечено») не считаем overflow.
      const sOv = getComputedStyle(el);
      if (el.scrollWidth > el.clientWidth + 2 && !["auto", "scroll"].includes(sOv.overflowX) && sOv.textOverflow !== "ellipsis" && el.clientWidth > 40 && out.overflow.length < 12) {
        const testId = el.getAttribute("data-testid");
        const classes = typeof el.className === "string" ? el.className.trim().split(/\\s+/).slice(0, 4).join(".") : "";
        const textSample = (el.innerText || el.textContent || "").replace(/\\s+/g, " ").trim().slice(0, 72);
        const selector = el.tagName.toLowerCase() + (testId ? `[data-testid="${testId}"]` : "") + (classes ? "." + classes : "");
        out.overflow.push(`${selector} ${el.scrollWidth}>${el.clientWidth} text="${textSample}"`);
      }
    }
    // текст мельче 12px
    const seen = new Set();
    for (const el of document.querySelectorAll("main *, header *, aside *")) {
      if (!vis(el) || el.children.length) continue;
      const t = txt(el); if (!t) continue;
      const fs = parseFloat(getComputedStyle(el).fontSize);
      if (fs < 12 && !seen.has(t)) { seen.add(t); out.smallText.push(fs.toFixed(1) + "px " + t); if (out.smallText.length >= 25) break; }
    }
    // усечённые тексты
    for (const el of document.querySelectorAll("main *, aside *, header *")) {
      if (!vis(el) || el.children.length) continue;
      const t = txt(el); if (!t) continue;
      const s = getComputedStyle(el);
      if (s.textOverflow === "ellipsis" || (el.scrollWidth > el.clientWidth + 2 && ["hidden", "clip"].includes(s.overflowX))) { if (!seen.has("t" + t)) { seen.add("t" + t); out.truncated.push(t); if (out.truncated.length >= 25) break; } }
    }
    // изображения без alt
    for (const img of document.querySelectorAll("img")) if (vis(img) && (img.alt === undefined || img.alt === "") && !img.getAttribute("aria-hidden")) out.imgNoAlt.push(img.src.split("/").pop().slice(0, 50));
    // кнопки/ссылки без доступного имени
    for (const el of document.querySelectorAll("button, a, [role=button], [role=tab], [role=menuitem]")) {
      if (!vis(el)) continue;
      const n = (el.getAttribute("aria-label") || txt(el) || (el.getAttribute("aria-labelledby") ? "labelled" : "")).trim();
      const hiddenChild = el.querySelector("[aria-hidden=true]") && !txt(el) && !el.getAttribute("aria-label");
      if (!n || hiddenChild) out.noName.push((el.tagName.toLowerCase()) + " " + (el.getAttribute("data-testid") || el.className.toString().slice(0, 30)));
      if (out.noName.length >= 15) break;
    }
    // элементы нажатия меньше 24×24
    for (const el of document.querySelectorAll("button, a, [role=button], [role=tab], [role=menuitem], [role=checkbox]")) {
      if (!vis(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 24 || r.height < 24) { out.tapSmall.push(`${el.tagName.toLowerCase()} ${Math.round(r.width)}x${Math.round(r.height)} ${txt(el).slice(0, 30)}`); if (out.tapSmall.length >= 15) break; }
    }
    // порядок фокуса — первые 10 Tab
    for (let i = 0; i < 10; i++) {
      const el = document.activeElement;
      out.focusOrder.push((el.tagName.toLowerCase()) + (el.getAttribute("aria-label") ? ":" + el.getAttribute("aria-label").slice(0, 40) : el.textContent ? ":" + el.textContent.trim().slice(0, 40) : ""));
      const next = [...document.querySelectorAll("a[href], button, [tabindex]:not([tabindex='-1'])")].filter((c) => vis(c) && (document.activeElement.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING));
      if (!next.length) break;
      next[0].focus();
    }
    // axe-core
    try {
      // axe-core — UMD-скрипт: он сам устанавливает window.axe и не возвращает API
      // как значение eval. Не присваиваем результат eval, иначе затираем рабочий объект undefined.
      window.eval(axeSrc);
      if (!window.axe || typeof window.axe.run !== "function") throw new Error("axe-core API не загружен");
      // Radix menus are rendered in a body-level portal and temporarily hide the
      // background from assistive technology. Page-level landmark rules are not
      // meaningful for that transient overlay; the underlying page is audited in
      // its own non-overlay snapshots. Keep all other axe rules enabled.
      const hasVisibleMenuPortal = [...document.querySelectorAll('[data-radix-popper-content-wrapper]')].some((el) => {
        const menu = el.querySelector('[role="menu"], [role="menuitem"]');
        if (!menu) return false;
        const rect = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";
      });
      const rules = hasVisibleMenuPortal
        ? {
            "landmark-one-main": { enabled: false },
            "page-has-heading-one": { enabled: false },
            region: { enabled: false },
          }
        : {};
      const r = await window.axe.run(document, {
        tags: ["wcag2a", "wcag21a", "wcag2aa", "wcag21aa"],
        rules,
      });
      out.axe = r.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, sample: (v.nodes[0]?.target || []).join(" ") }));
    } catch (e) { out.axe = [{ id: "axe-error", impact: "unknown", nodes: 0, sample: String(e).slice(0, 80) }]; }
    return out;
  }, { url, axeSrc });
}

/* ---------- съёмка ---------- */
let NN = 0;
const rows = [];
const TRANSLIT = { а:"a",б:"b",в:"v",г:"g",д:"d",е:"e",ё:"e",ж:"zh",з:"z",и:"i",й:"y",к:"k",л:"l",м:"m",н:"n",о:"o",п:"p",р:"r",с:"s",т:"t",у:"u",ф:"f",х:"h",ц:"c",ч:"ch",ш:"sh",щ:"sch",ъ:"",ы:"y",ь:"",э:"e",ю:"yu",я:"ya" };
function slugify(name) {
  return name.toLowerCase().split("").map((ch) => TRANSLIT[ch] ?? ch).join("").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "screen";
}
async function shot(page, opts) {
  const { section, name, env, role = "admin", sizes = ["d1440"], themes = ["light", "dark"], modal = false, action } = opts;
  for (const sizeKey of sizes) {
    const [w, h] = SIZES[sizeKey];
    if (page.viewportSize().width !== w) await page.setViewportSize({ width: w, height: h });
    for (const theme of themes) {
      NN += 1;
      const tag = `${String(NN).padStart(3, "0")}-${slugify(name)}--${sizeKey}--${role}--${env}`;
      const dir = path.join(SCR, theme, section);
      mkdirSync(dir, { recursive: true });
      const file = path.join(dir, `${tag}.png`);
      try {
        await setTheme(page, theme);
        if (action) await action(page, theme);
        await settle(page);
        const checks = await collectChecks(page, page.url());
        checks.console = page._audit.consoleProblems.splice(0);
        checks.failed = page._audit.failed.splice(0);
        // полные страницы: >6000px — частями
        const scrollH = await page.evaluate(() => document.documentElement.scrollHeight);
        const files = [];
        if (!modal && scrollH > 6000) {
          const vw = page.viewportSize().width, vh = page.viewportSize().height;
          const parts = Math.ceil(scrollH / 6000);
          for (let p = 0; p < parts; p++) {
            const f = file.replace(".png", `-part${p + 1}.png`);
            await page.screenshot({ path: f, clip: { x: 0, y: p * 6000, width: vw, height: Math.min(6000, scrollH - p * 6000) }, fullPage: false });
            files.push(f);
          }
        } else {
          await page.screenshot({ path: file, fullPage: !modal });
          files.push(file);
        }
        rows.push({ nn: NN, section, name, tag, files: files.map((f) => path.relative(OUT, f)), theme, size: sizeKey, role, env, state: opts.state || "default", modal, ...checks });
        console.log(`  shot ${tag}`);
      } catch (e) {
        results.push({ name: "shot " + tag, ok: false });
        rows.push({ nn: NN, section, name, tag, files: [], theme, size: sizeKey, role, env, state: opts.state || "default", modal, error: String(e).slice(0, 200) });
        console.log(`  SKIP ${tag}: ${String(e).slice(0, 120)}`);
      }
    }
  }
}

async function gotoSection(page, id) {
  await page.goto(`${BASE}/${id}`, { waitUntil: "networkidle", timeout: 20000 }).catch(() => {});
}

/* ---------- POST-обработка вынесена в audit-post.mjs ---------- */
export async function flushRows(suffix) {
  writeFileSync(path.join(STATE, `manifest-${suffix}.json`), JSON.stringify(rows, null, 1));
  results.push({ name: `manifest-${suffix}: строк ${rows.length}`, ok: rows.length > 0 });
}
export function reportResults(title) {
  const fails = results.filter((r) => !r.ok);
  console.log(`\n${title}: ok=${results.length - fails.length} fail=${fails.length}`);
  for (const f of fails) console.log("  FAIL " + f.name);
}

export { BASE, OUT, SCR, PAIRS, STATE, SECRETS, PHASE, check, startServer, stopServer, swapData, saveData, api, loadDemo, newBrowser, newPage, setTheme, settle, collectChecks, shot, gotoSection, loginAs, results, rows, SIZES };
