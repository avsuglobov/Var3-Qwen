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

async function loginAs(page, role) {
  const credentials = {
    admin: { login: "admin", password: "Password123", expectedRole: "admin" },
    manager: { login: "manager1", password: "Password123", expectedRole: "manager" },
    viewer: { login: "viewer1", password: "Password123", expectedRole: "viewer" }
  }[role];

  if (!credentials) {
    throw new Error(`audit auth: неизвестная роль "${role}"`);
  }

  await page.goto(BASE + "/overview", {
    waitUntil: "domcontentloaded",
    timeout: 20000
  });

  const loginResult = await page.evaluate(async ({ login, password }) => {
    const response = await fetch("/api/auth/login", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ login, password })
    });

    let body = {};
    try {
      body = await response.json();
    } catch {}

    return {
      status: response.status,
      ok: response.ok && body.ok === true,
      totpRequired: body.totpRequired === true
    };
  }, credentials);

  if (!loginResult.ok) {
    throw new Error(
      `audit auth: вход "${role}" не выполнен ` +
      `(HTTP ${loginResult.status}, TOTP required=${loginResult.totpRequired})`
    );
  }

  const authStatus = await page.evaluate(async () => {
    const response = await fetch("/api/auth/status", {
      credentials: "same-origin",
      cache: "no-store"
    });

    if (!response.ok) {
      return { httpStatus: response.status };
    }

    const body = await response.json();

    return {
      httpStatus: response.status,
      unlocked: body.unlocked === true,
      login: body.user?.login ?? null,
      role: body.user?.role ?? null
    };
  });

  if (
    authStatus.httpStatus !== 200 ||
    !authStatus.unlocked ||
    authStatus.login !== credentials.login ||
    authStatus.role !== credentials.expectedRole
  ) {
    throw new Error(
      `audit auth: сессия "${role}" не подтверждена ` +
      `(HTTP ${authStatus.httpStatus}, unlocked=${authStatus.unlocked}, ` +
      `login=${authStatus.login}, role=${authStatus.role})`
    );
  }

  await page.goto(BASE + "/overview", {
    waitUntil: "domcontentloaded",
    timeout: 20000
  });

  await page.locator("aside").first().waitFor({
    state: "visible",
    timeout: 20000
  });

  console.log(
    `  audit auth: ${credentials.login} / ${credentials.expectedRole} — подтверждено`
  );

  // Исключаем ошибки навигации до входа; дальше собираем события
  // только подтверждённой авторизованной сессии.
  page._audit?.consoleProblems.splice(0);
  page._audit?.failed.splice(0);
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
  // axe-core — UMD script: eval() возвращает undefined и перезаписывает window.axe.
  // Загружаем файл как обычный script в контекст страницы, затем проверяем публичный API.
  if (!(await page.evaluate(() => typeof window.axe?.run === "function"))) {
    await page.addScriptTag({ path: AXE_PATH });
  }
  return page.evaluate(async ({ url }) => {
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
      // Ложные срабатывания (UI Audit #70: «AI Workspace» в логотипе сайдбара — brand.tsx
      // держит защитный класс truncate, но название помещается целиком): стиль ellipsis
      // сам по себе — не признак обрезки. Усечение фиксируем только при фактическом
      // переполнении DOM-элемента (scrollWidth > clientWidth); реальная обрезка текста
      // в остальных элементах интерфейса проверяется как раньше.
      const clipped = el.scrollWidth > el.clientWidth + 2;
      if (clipped && (s.textOverflow === "ellipsis" || ["hidden", "clip"].includes(s.overflowX))) { if (!seen.has("t" + t)) { seen.add("t" + t); out.truncated.push(t); if (out.truncated.length >= 25) break; } }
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
      if (typeof window.axe?.run !== "function") throw new Error("axe-core API window.axe.run unavailable");
      const r = await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag21a", "wcag2aa", "wcag21aa"] } });
      out.axe = r.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, sample: (v.nodes[0]?.target || []).join(" ") }));
    } catch (e) { out.axe = [{ id: "axe-error", impact: "unknown", nodes: 0, sample: String(e).slice(0, 120) }]; }
    return out;
  }, { url });
}

/* ---------- съёмка ---------- */
let NN = 0;
let axeHealthRecorded = false;
const rows = [];
const TRANSLIT = { а:"a",б:"b",в:"v",г:"g",д:"d",е:"e",ё:"e",ж:"zh",з:"z",и:"i",й:"y",к:"k",л:"l",м:"m",н:"n",о:"o",п:"p",р:"r",с:"s",т:"t",у:"u",ф:"f",х:"h",ц:"c",ч:"ch",ш:"sh",щ:"sch",ъ:"",ы:"y",ь:"",э:"e",ю:"yu",я:"ya" };
function slugify(name) {
  return name.toLowerCase().split("").map((ch) => TRANSLIT[ch] ?? ch).join("").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "screen";
}
async function takeRedactedScreenshot(page, options) {
  // Не включаем в артефакты аудита TOTP seed/URI, платёжные QR и токенизированные ссылки.
  const style = await page.addStyleTag({ content: `
    [data-testid="totp-uri"],
    [data-testid="totp-secret"],
    [data-testid="billing-qr-link"],
    [data-testid="billing-payments-secret"],
    [data-testid="billing-payments-webhook"] {
      visibility: hidden !important;
      user-select: none !important;
    }
    [data-testid="billing-qr-img"] { visibility: hidden !important; }
  ` });
  try {
    await page.screenshot(options);
  } finally {
    await style.evaluate((el) => el.remove()).catch(() => {});
  }
}

async function shot(page, opts) {
  const { section, name, env, role = "admin", sizes = ["d1440"], themes = ["light", "dark"], modal = false, action, expectVisible = [], expectHidden = [] } = opts;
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
        for (const selector of expectVisible) await page.locator(selector).first().waitFor({ state: "visible", timeout: 5000 });
        for (const selector of expectHidden) await page.locator(selector).first().waitFor({ state: "hidden", timeout: 5000 });
        const checks = await collectChecks(page, page.url());
        const axeFailed = checks.axe?.some((v) => v.id === "axe-error");
        if (axeFailed) check("axe-core доступен и выполнил WCAG-проверку", false, checks.axe[0].sample);
        else if (!axeHealthRecorded) { check("axe-core доступен и выполнил WCAG-проверку", true); axeHealthRecorded = true; }
        checks.console = page._audit.consoleProblems.splice(0);
        if (axeFailed) checks.console.push("audit tool error: axe-core WCAG scan did not execute");
        checks.failed = page._audit.failed.splice(0);
        // полные страницы: >6000px — частями
        const scrollH = await page.evaluate(() => document.documentElement.scrollHeight);
        const files = [];
        if (!modal && scrollH > 6000) {
          const vw = page.viewportSize().width, vh = page.viewportSize().height;
          const parts = Math.ceil(scrollH / 6000);
          for (let p = 0; p < parts; p++) {
            const f = file.replace(".png", `-part${p + 1}.png`);
            await takeRedactedScreenshot(page, { path: f, clip: { x: 0, y: p * 6000, width: vw, height: Math.min(6000, scrollH - p * 6000) }, fullPage: false });
            files.push(f);
          }
        } else {
          await takeRedactedScreenshot(page, { path: file, fullPage: !modal });
          files.push(file);
        }
        rows.push({ nn: NN, section, name, tag, files: files.map((f) => path.relative(OUT, f)), theme, size: sizeKey, role, env, state: opts.state || "default", modal, ...checks });
        // Checkpoint после каждого кадра: при таймауте фазы уже снятые изображения остаются описанными в manifest-live.json.
        writeFileSync(path.join(STATE, "manifest-live.json"), JSON.stringify(rows, null, 1));
        console.log(`  shot ${tag}`);
      } catch (e) {
        results.push({ name: "shot " + tag, ok: false });
        rows.push({ nn: NN, section, name, tag, files: [], theme, size: sizeKey, role, env, state: opts.state || "default", modal, error: String(e).slice(0, 200) });
        writeFileSync(path.join(STATE, "manifest-live.json"), JSON.stringify(rows, null, 1));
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
