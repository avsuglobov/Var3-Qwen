/* audit-screens.mjs — инвентаризация и скриншоты AI Workspace для внешнего UI-аудита.
   Только чтение: код продукта не меняется; результаты в audit-output/ (в git не коммитится).
   Фазы: node scripts/audit-screens.mjs p1|p2|p3|p4|p5|post  (сборка должна быть свежей: npm run build)
   Промпт 3.1: фазу можно задать и флагом --phase=p1 или переменной AUDIT_PHASES=p1
   (приоритет: позиционный аргумент → --phase= → AUDIT_PHASES → p1; поведение полного
   прогона npm run audit:screens не меняется — там фазы передаются позиционно).
   Отчёт по правилам съёмки — см. coverage.md и README в aiws-audit-docs.zip. */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { chmodSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { assertUiAuditFileFixture } from "../e2e/lib/ui-audit-db-safety.mjs";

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
const SIZES = { d1440: [1440, 900], d1024: [1024, 768], d360: [360, 800], d390: [390, 844], d430: [430, 932] };

const results = [];
const check = (name, ok, extra) => { results.push({ name, ok: !!ok }); console.log((ok ? "  ok   " : "  FAIL ") + name + (extra ? " — " + extra : "")); };

let server = null, serverLog = [], serverExit = null, lastReadyStatus = null;
/* Тестовый мастер-ключ UI-аудита (hex-64 из «a», НЕ секрет — только тестовому дочернему процессу
   production-сервера аудита; то же значение, что E2E_MASTER_KEY в e2e/lib/harness.mjs). */
const AUDIT_MASTER_KEY = "a".repeat(64);
const AUDIT_TAC_KEYRING = path.join(STATE, "tac-audit-keyring.json");
function prepareAuditTacKeyring() {
  // Isolated, short-lived test keyring required by the same fail-closed startup gate as production.
  // It is never committed, never reused outside this audit process, and contains no deployment key.
  rmSync(AUDIT_TAC_KEYRING, { force: true });
  writeFileSync(AUDIT_TAC_KEYRING, JSON.stringify([{
    key_id: "tac-202612-test-1",
    max_ttl_seconds: 300,
    secret: randomBytes(32).toString("hex")
  }]), { mode: 0o600 });
  chmodSync(AUDIT_TAC_KEYRING, 0o600);
}
async function waitPortFree() {
  const url = `http://127.0.0.1:${PORT}`;
  for (let i = 0; i < 30; i++) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 300);
      try { await fetch(url, { signal: controller.signal }); }
      finally { clearTimeout(timer); }
      await new Promise((resolve) => setTimeout(resolve, 500));
    } catch (error) {
      if (error?.name === "AbortError") {
        await new Promise((resolve) => setTimeout(resolve, 500));
        continue;
      }
      if (error?.cause?.code === "ECONNREFUSED") return;
      if (error?.cause?.code === "ECONNRESET") {
        // Старый listener может принимать TCP и сбрасывать HTTP-запрос во время остановки.
        await new Promise((resolve) => setTimeout(resolve, 500));
        continue;
      }
      throw new Error("Не удалось проверить освобождение audit-порта: " + (error?.cause?.code || error?.name || "UNKNOWN"));
    }
  }
  throw new Error("Audit-порт " + PORT + " остаётся занятым после 24 секунд; предыдущая группа Next.js не завершена.");
}
async function startServer({ setupCode = false } = {}) {
  await waitPortFree();
  serverLog = [];
  serverExit = null;
  lastReadyStatus = null;
  prepareAuditTacKeyring();
  const env = { ...process.env, NEXT_TELEMETRY_DISABLED: "1", PORT: String(PORT), AIWS_DEBUG: "1", AIWS_MASTER_KEY: AUDIT_MASTER_KEY, AIWS_TAC_KEYRING_PATH: AUDIT_TAC_KEYRING, AIWS_TAC_ENV: "test" };
  if (!setupCode) env.AIWS_REQUIRE_SETUP_CODE = "0";
  const child = spawn(process.execPath, [createRequire(path.join(ROOT, "package.json")).resolve("next/dist/bin/next"), "start", "-p", String(PORT)], { detached: process.platform !== "win32", stdio: ["ignore", "pipe", "pipe"], env, cwd: ROOT });
  server = child;
  child.stdout.on("data", (d) => { if (server === child) serverLog.push(String(d)); });
  child.stderr.on("data", (d) => { if (server === child) serverLog.push(String(d)); });
  // An older server may emit its exit event after the next phase has already started.
  // Only the currently active child may update shared readiness state or diagnostics.
  // Keep child-process diagnostics safe and deterministic; never print raw spawn errors.
  child.on("error", (error) => {
    if (server !== child) return;
    const code = error && typeof error.code === "string" && /^(EACCES|ENOENT|EMFILE|ENOMEM)$/.test(error.code)
      ? error.code
      : "UNKNOWN";
    serverExit = `spawn-error:${code}`;
  });
  child.on("exit", (code, signal) => {
    if (server !== child) return;
    serverExit = `exit:code=${Number.isInteger(code) ? code : "null"}:signal=${typeof signal === "string" && /^SIG[A-Z0-9]+$/.test(signal) ? signal : "none"}`;
  });
  return waitReady();
}
function stopServer() {
  const child = server;
  server = null; // detach before SIGKILL so its late exit event cannot poison the next phase
  if (child) {
    // detached process group позволяет завершить и CLI, и порождённый next-server.
    try {
      if (process.platform !== "win32" && child.pid) process.kill(-child.pid, "SIGKILL");
      else child.kill("SIGKILL");
    } catch (error) {
      if (error?.code !== "ESRCH") {
        try { child.kill("SIGKILL"); } catch { /* процесс уже завершён */ }
      }
    }
    child.stdout?.destroy();
    child.stderr?.destroy();
    child.unref();
  }
  rmSync(AUDIT_TAC_KEYRING, { force: true });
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
async function waitReady() {
  for (let i = 0; i < 160; i++) {
    if (serverExit) break;
    try {
      const r = await fetch(BASE + "/api/auth/status");
      lastReadyStatus = r.status;
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  const tail = tailServerLogSafe(30);
  if (tail.length) console.error("Последние строки лога сервера (чувствительные строки скрыты):\n" + tail.join("\n"));
  if (serverExit) console.error("Состояние процесса сервера:", serverExit);
  if (lastReadyStatus !== null) console.error("Последний HTTP-статус readiness probe:", lastReadyStatus);
  throw new Error("сервер не поднялся");
}

/* ---------- окружения .data ---------- */
// envStore("A") — каталог снимка состояния; активное .data подменяется до старта сервера.
function swapData(src) {
  const dataDir = assertUiAuditFileFixture({ root: ROOT, dataDir: path.join(ROOT, ".data") });
  rmSync(dataDir, { force: true, recursive: true });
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
  const consoleProblems = [], failed = [], requestFailures = [], integrationRunsRequests = [];
  page.on("request", (request) => {
    if (page._audit?.authBootstrap) return;
    try {
      if (new URL(request.url()).pathname === "/api/integrations/runs") integrationRunsRequests.push(request.method());
    } catch { /* ignore non-URL request targets */ }
  });
  page.on("console", (m) => {
    if (!["error", "warning"].includes(m.type())) return;
    const message = m.text();
    // Auth-gate requests before a role session is established are expected bootstrap noise.
    // Keep every other console error, and keep 401/403 probes when no login bootstrap is active.
    if (page._audit?.authBootstrap && /Failed to load resource:.*(?:401|403)/.test(message)) return;
    consoleProblems.push(m.type() + ": " + message.slice(0, 200));
  });
  page.on("response", (r) => { if (r.status() >= 400) failed.push(r.status() + " " + new URL(r.url()).pathname); });
  page.on("requestfailed", (request) => {
    let pathname = "(invalid-url)";
    try { pathname = new URL(request.url()).pathname; } catch { /* do not expose raw request URL */ }
    const rawError = request.failure()?.errorText ?? "";
    const error = /^net::ERR_[A-Z0-9_]+$/.test(rawError) ? rawError : "unknown";
    requestFailures.push({
      method: request.method(),
      resourceType: request.resourceType(),
      path: pathname,
      error
    });
    failed.push("failed " + pathname);
  });
  page._audit = { consoleProblems, failed, requestFailures, integrationRunsRequests, authBootstrap: false };
  await page.addInitScript(() => { try { localStorage.removeItem("aiws-theme"); } catch {} });
  if (role !== "admin") await loginAs(page, role);
  return page;
}

async function loginAs(page, role) {
  if (page._audit) page._audit.authBootstrap = true;
  // сессия роли: вход через UI (cookie сессии в контексте); users созданы в среде A
  await page.goto(BASE + "/overview", { waitUntil: "networkidle" }).catch(() => {});
  await page.waitForSelector("[data-testid=auth-gate], aside", { timeout: 15000 }).catch(() => {});
  const gate = page.locator("[data-testid=auth-gate]");
  if (await gate.count()) {
    await page.locator("[data-testid=auth-login]").fill(role === "manager" ? "manager1" : "viewer1");
    await page.locator("[data-testid=auth-password]").fill("Password123");
    await page.locator("[data-testid=auth-submit]").click();
    await page.waitForFunction(() => !document.querySelector("[data-testid=auth-gate]"), null, { timeout: 10000 }).catch(() => {});
  }

  // Every role must select the approved Tenant Workspace before any scoped page is audited.
  const workspaceState = await page.evaluate(async () => {
    const response = await fetch("/api/workspaces", { cache: "no-store" });
    if (!response.ok) throw new Error("workspace discovery → " + response.status);
    return response.json();
  });
  if (!workspaceState.activeWorkspaceId || workspaceState.activeWorkspaceId === "default") {
    const candidateWorkspace = workspaceState.workspaces?.[0];
    if (!candidateWorkspace?.id) {
      throw new Error("role fixture has no approved Tenant Workspace for " + role);
    }
    const switched = await page.evaluate(async (workspaceId) => {
      const response = await fetch("/api/workspaces/switch", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ workspaceId })
      });
      return { ok: response.ok, status: response.status };
    }, candidateWorkspace.id);
    if (!switched.ok) throw new Error("role Workspace switch → " + switched.status);
    await page.reload({ waitUntil: "networkidle" });
  }
  await page.locator("aside").first().waitFor({ timeout: 20000 }).catch(() => {});
  // The initial auth gate intentionally makes unauthenticated API requests. They are
  // outside the authenticated screenshot baseline; post-login failures remain visible.
  if (page._audit?.failed) page._audit.failed.length = 0;
  if (page._audit) page._audit.authBootstrap = false;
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
    const dialog = [...document.querySelectorAll('[role="dialog"][aria-modal="true"]')].find(vis);
    const menu = [...document.querySelectorAll('[role="menu"]')].find(vis);
    const overlayContext = dialog ? "modal-dialog" : menu ? "dropdown-menu" : "page";
    const out = { url, title: document.title, h1: document.querySelectorAll("h1").length, overlayContext, console: [], overflow: [], smallText: [], truncated: [], imgNoAlt: [], noName: [], tapSmall: [], tapUnder44: [], tapUnder44Count: 0, tapTargetCount: 0, focusOrder: [] };
    // переполнение
    const body = document.body;
    if (body.scrollWidth > body.clientWidth + 1) out.overflow.push("body " + body.scrollWidth + ">" + body.clientWidth);
    for (const el of document.querySelectorAll("main *")) {
      if (!vis(el)) continue;
      // Этап 5: штатные механики не дефекты — горизонтальный скролл (overflow-x: auto/scroll)
      // и усечение с многоточием (text-overflow: ellipsis, отдельно учитывается правилом «усечено») не считаем overflow.
      const sOv = getComputedStyle(el);
      if (el.scrollWidth > el.clientWidth + 2 && !["auto", "scroll"].includes(sOv.overflowX) && sOv.textOverflow !== "ellipsis" && el.clientWidth > 40 && out.overflow.length < 12) out.overflow.push(el.tagName.toLowerCase() + (el.getAttribute("data-testid") ? `[data-testid=${el.getAttribute("data-testid")}]` : "") + " " + el.scrollWidth + ">" + el.clientWidth);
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
    // Размеры всех видимых интерактивных целей. 24×24 — минимальный порог сканера;
    // 44×44 — отдельный ориентир для комфортного касания, не универсальный WCAG AA-критерий.
    for (const el of document.querySelectorAll("button, a[href], [role=button], [role=tab], [role=menuitem], [role=checkbox], [role=switch], [role=combobox], input, select, textarea")) {
      if (!vis(el) || el.disabled || el.closest('[aria-hidden="true"], [inert]')) continue;
      // The invisible file input is not the hit target; its visible trigger button is.
      if (el.matches('input[type="file"]')) continue;
      // Native checkbox/radio glyphs may be 24px; the associated label is the actual hit area.
      const target = el.matches('input[type="checkbox"], input[type="radio"]')
        ? (el.closest("label") || el)
        : el;
      const r = target.getBoundingClientRect();
      const w = Math.round(r.width), h = Math.round(r.height);
      out.tapTargetCount += 1;
      if (w < 24 || h < 24) out.tapSmall.push(target.tagName.toLowerCase() + " " + w + "x" + h + " " + txt(target).slice(0, 30));
      if (w < 44 || h < 44) {
        out.tapUnder44Count += 1;
        if (out.tapUnder44.length < 25) out.tapUnder44.push(target.tagName.toLowerCase() + " " + w + "x" + h + " " + (el.getAttribute("data-testid") || txt(target).slice(0, 30)));
      }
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
      window.eval(axeSrc);
      if (!window.axe || typeof window.axe.run !== "function") {
        throw new Error("axe-core UMD API did not initialize window.axe.run");
      }
      const r = await window.axe.run(document, { tags: ["wcag2a", "wcag21a", "wcag2aa", "wcag21aa", "wcag22aa"] });
      out.axe = r.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, sample: (v.nodes[0]?.target || []).join(" ") }));
      // Не маскируем нарушения: сохраняем весь список. Дополнительно помечаем два page-level
      // правила, которые в overlay-only accessibility tree не описывают качество самого диалога.
      out.axeOverlayStructuralOnly = overlayContext !== "page" && r.violations.length > 0 &&
        r.violations.every((v) => ["landmark-one-main", "page-has-heading-one"].includes(v.id));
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
      console.log(`  start shot ${tag}`);
      const dir = path.join(SCR, theme, section);
      mkdirSync(dir, { recursive: true });
      const file = path.join(dir, `${tag}.png`);
      try {
        await setTheme(page, theme);
        if (action) await action(page, theme);
        await settle(page);
        const checks = await collectChecks(page, page.url());
        if (checks.tapUnder44Count > 0) {
          results.push({ name: `touch targets ≥44px ${tag}`, ok: false });
        }
        checks.console = page._audit.consoleProblems.splice(0);
        checks.failed = page._audit.failed.splice(0);
        checks.requestFailures = page._audit.requestFailures.splice(0);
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
      writeManifest(PHASE);
    }
  }
}

async function gotoSection(page, id) {
  const response = await page.goto(`${BASE}/${id}`, { waitUntil: "networkidle", timeout: 20000 });
  if (!response || !response.ok()) {
    throw new Error(`audit navigation failed for /${id}: HTTP ${response?.status() ?? "no response"}`);
  }
}

/* ---------- POST-обработка вынесена в audit-post.mjs ---------- */
function writeManifest(suffix) {
  writeFileSync(path.join(STATE, `manifest-${suffix}.json`), JSON.stringify(rows, null, 1));
}
export async function flushRows(suffix) {
  writeManifest(suffix);
  results.push({ name: `manifest-${suffix}: строк ${rows.length}`, ok: rows.length > 0 });
}
export function reportResults(title) {
  const fails = results.filter((r) => !r.ok);
  console.log(`\n${title}: ok=${results.length - fails.length} fail=${fails.length}`);
  for (const f of fails) console.log("  FAIL " + f.name);
}

export { BASE, OUT, SCR, PAIRS, STATE, SECRETS, PHASE, check, startServer, stopServer, swapData, saveData, api, loadDemo, newBrowser, newPage, setTheme, settle, collectChecks, shot, gotoSection, loginAs, results, rows, SIZES };
