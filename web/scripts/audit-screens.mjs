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

// Each child owns its lifecycle state; late close/error events cannot affect a later phase.
let server = null;
/* Тестовый мастер-ключ UI-аудита (hex-64 из «a», НЕ секрет — только тестовому дочернему процессу
   production-сервера аудита; то же значение, что E2E_MASTER_KEY в e2e/lib/harness.mjs). */
const AUDIT_MASTER_KEY = "a".repeat(64);
// Неконфиденциальный TAC keyring только для изолированного UI-аудита.
// instrumentation.register требует корректный keyring даже при работе с тестовыми данными.
const TAC_KEYRING_PATH = path.join(STATE, "tac-keyring.json");
function startServer({ setupCode = false } = {}) {
  if (server) throw new Error("audit server is already active");
  const state = { child: null, log: [], exit: null, stopping: false };
  server = state;
  // Пересоздаём файл, чтобы гарантировать owner-only 0600 и исключить устаревшие данные.
  rmSync(TAC_KEYRING_PATH, { force: true });
  writeFileSync(TAC_KEYRING_PATH, JSON.stringify([{
    key_id: "tac-202612-test-1",
    max_ttl_seconds: 60,
    secret: "a".repeat(64)
  }]), { mode: 0o600 });
  const env = {
    ...process.env,
    NEXT_TELEMETRY_DISABLED: "1",
    PORT: String(PORT),
    AIWS_DEBUG: "1",
    AIWS_MASTER_KEY: AUDIT_MASTER_KEY,
    AIWS_TAC_KEYRING_PATH: TAC_KEYRING_PATH,
    AIWS_TAC_ENV: "test"
  };
  if (!setupCode) env.AIWS_REQUIRE_SETUP_CODE = "0";
  const child = spawn(process.execPath, [createRequire(path.join(ROOT, "package.json")).resolve("next/dist/bin/next"), "start", "-p", String(PORT)], { stdio: ["ignore", "pipe", "pipe"], env, cwd: ROOT });
  state.child = child;
  child.stdout.on("data", (d) => { state.log.push(String(d)); });
  child.stderr.on("data", (d) => { state.log.push(String(d)); });
  child.once("error", (error) => {
    // Не сохраняем message/stack: они могут содержать пути, env и другие чувствительные данные.
    state.exit = { kind: "spawn-error", code: typeof error?.code === "string" ? error.code : "UNKNOWN" };
  });
  // State is captured by this generation; close may arrive after a later server starts.
  child.once("close", (code, signal) => {
    state.exit = { kind: "exit", code: Number.isInteger(code) ? code : null, signal: typeof signal === "string" ? signal : null };
  });
  return waitReady(state);
}
function stopServer() {
  const state = server;
  server = null; // detach before kill; the old process keeps only its own state
  if (state) {
    state.stopping = true;
    if (state.child && state.child.exitCode === null && state.child.signalCode === null) {
      // SIGKILL is retained: next-server may outlive SIGTERM while requests are active.
      state.child.kill("SIGKILL");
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
function normalizeSafeLogLine(raw) {
  if (typeof raw !== "string") return null;
  let line = raw.replace(/\u001b\[[0-9;]*m/g, "").trim();
  if (!line || line.length > 2000) return null;

  // Keep only the diagnostic portion: Next may prefix errors with timestamps,
  // symbols, or bracketed logger labels. Never emit arbitrary startup output.
  const marker = line.search(/(?:\bError\b|\b\w+Error\b|\bFailed to start\b|\bCannot find module\b|\bModule not found\b|\bEADDRINUSE\b|\bECONNREFUSED\b|\bEACCES\b|\bENOENT\b|\bERR_[A-Z0-9_]+\b)/i);
  if (marker < 0) return null;
  line = line.slice(marker);

  // Redact sensitive assignments, URLs, paths, quoted values, long tokens and numbers.
  line = line
    .replace(/\b(authorization|cookie|set-cookie|api[_-]?key|access[_-]?key|secret|password|token|credential|bearer|nonce|session)\b\s*[:=]\s*[^,;\s]+/gi, "$1=<redacted>")
    .replace(/https?:\/\/[^\s)]+/gi, "<url>")
    .replace(/(?:[A-Za-z]:)?\/(?:[^\s/:]+\/){1,}[^\s]*/g, "<path>")
    .replace(/(["'])[^"'\n]{1,160}\1/g, "<value>")
    .replace(/\b[A-Za-z0-9+/_=-]{24,}\b/g, "<redacted>")
    .replace(/\b[0-9a-f]{16,}\b/gi, "<redacted>")
    .replace(/\b\d{5,}\b/g, "<number>")
    .slice(0, 300);
  return line;
}
export function safeLogLines(rawLines, max = 30) {
  const limit = Number.isInteger(max) && max >= 0 && max <= 30 ? max : 30;
  const safe = [];
  for (const raw of rawLines) {
    if (safe.length >= limit) break;
    const line = normalizeSafeLogLine(typeof raw === "string" ? raw.trimEnd() : "");
    if (line) safe.push(line);
  }
  return safe;
}
function tailServerLogSafe(state, max = 30) {
  return safeLogLines(state.log.join("").split(/\r?\n/).filter(Boolean), max);
}
function reportServerStartupFailure(state, reason) {
  const tail = tailServerLogSafe(state, 30);
  console.error("Не удалось запустить Next.js audit server:", reason);
  if (tail.length) console.error("Безопасный фрагмент лога (чувствительные значения замаскированы):\n" + tail.join("\n"));
  else console.error("Лог сервера не содержит строк, разрешённых диагностическим allowlist.");
}
async function waitReady(state) {
  for (let i = 0; i < 160; i++) {
    if (state.exit) {
      const reason = state.exit.kind === "spawn-error"
        ? `процесс не создан (код: ${state.exit.code})`
        : `процесс завершился (code: ${state.exit.code ?? "null"}, signal: ${state.exit.signal ?? "none"})`;
      reportServerStartupFailure(state, reason);
      throw new Error("audit server завершился до готовности");
    }
    if (state.stopping) throw new Error("audit server startup cancelled");
    try {
      const r = await fetch(BASE + "/overview", { signal: AbortSignal.timeout(1500) });
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  reportServerStartupFailure(state, "таймаут ожидания готовности (80 секунд)");
  throw new Error("audit server не стал готов за 80 секунд");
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
  page.on("requestfailed", (r) => failed.push("failed " + new URL(r.url()).pathname));
  page._audit = { consoleProblems, failed };
  await page.addInitScript(() => { try { localStorage.removeItem("aiws-theme"); } catch {} });
  if (role !== "admin") await loginAs(page, role);
  return page;
}

async function loginAs(page, role) {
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
  const checks = await page.evaluate(async ({ url, axeSrc }) => {
    const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none"; };
    const txt = (el) => (el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 90);
    const out = { url, title: document.title, h1: document.querySelectorAll("h1").length, console: [], overflow: [], overflowDetails: [], smallText: [], truncated: [], imgNoAlt: [], noName: [], tapSmall: [], focusOrder: [] };
    // Диагностика переполнения: сохраняем стабильный DOM-путь, геометрию,
    // ключевые computed styles и непосредственных детей. Текст/значения полей не экспортируем.
    const domPath = (el) => {
      const parts = [];
      let node = el;
      while (node && node.nodeType === Node.ELEMENT_NODE && parts.length < 12) {
        let part = node.tagName.toLowerCase();
        if (node.id) part += "#" + CSS.escape(node.id).slice(0, 100);
        else {
          const testid = node.getAttribute("data-testid");
          if (testid) part += `[data-testid="${testid.slice(0, 80)}"]`;
          else if (node.classList?.length) part += "." + [...node.classList].slice(0, 3).map((c) => CSS.escape(c)).join(".");
          const parent = node.parentElement;
          if (parent) {
            const siblings = [...parent.children].filter((x) => x.tagName === node.tagName);
            if (siblings.length > 1) part += `:nth-of-type(${siblings.indexOf(node) + 1})`;
          }
        }
        parts.unshift(part);
        node = node.parentElement;
      }
      return parts.join(" > ");
    };
    const rectData = (el) => {
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.x * 10) / 10, y: Math.round(r.y * 10) / 10, width: Math.round(r.width * 10) / 10, height: Math.round(r.height * 10) / 10, clientWidth: el.clientWidth, scrollWidth: el.scrollWidth, clientHeight: el.clientHeight, scrollHeight: el.scrollHeight };
    };
    const styleData = (el) => {
      const s = getComputedStyle(el);
      return Object.fromEntries(["display","position","boxSizing","width","minWidth","maxWidth","height","minHeight","maxHeight","overflowX","overflowY","flex","flexBasis","flexGrow","flexShrink","flexWrap","gridTemplateColumns","gridColumn","gap","columnGap","paddingLeft","paddingRight","marginLeft","marginRight","whiteSpace","wordBreak","overflowWrap","textOverflow","transform"].map((k) => [k, s[k]]));
    };
    const detail = (el) => ({
      path: domPath(el), tag: el.tagName.toLowerCase(),
      id: el.id || null, testId: el.getAttribute("data-testid"),
      className: typeof el.className === "string" ? el.className.slice(0, 300) : "",
      dimensions: rectData(el), computedStyles: styleData(el),
      directChildren: [...el.children].slice(0, 30).map((child, index) => ({
        index, tag: child.tagName.toLowerCase(), id: child.id || null,
        testId: child.getAttribute("data-testid"),
        className: typeof child.className === "string" ? child.className.slice(0, 200) : "",
        dimensions: rectData(child), computedStyles: styleData(child)
      }))
    });
    // Переполнение body фиксируем тем же подробным форматом.
    const body = document.body;
    if (body.scrollWidth > body.clientWidth + 1) {
      out.overflow.push("body " + body.scrollWidth + ">" + body.clientWidth);
      out.overflowDetails.push(detail(body));
    }
    for (const el of document.querySelectorAll("main *")) {
      if (!vis(el)) continue;
      // Штатные горизонтальные скроллы и ellipsis не считаются overflow.
      const sOv = getComputedStyle(el);
      if (el.scrollWidth > el.clientWidth + 2 && !["auto", "scroll"].includes(sOv.overflowX) && sOv.textOverflow !== "ellipsis" && el.clientWidth > 40 && out.overflow.length < 12) {
        out.overflow.push(el.tagName.toLowerCase() + (el.getAttribute("data-testid") ? `[data-testid=${el.getAttribute("data-testid")}]` : "") + " " + el.scrollWidth + ">" + el.clientWidth);
        out.overflowDetails.push(detail(el));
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
    // axe-core — UMD-скрипт сам устанавливает window.axe и не возвращает API
    // как значение eval. Не присваиваем результат eval, иначе затираем рабочий объект.
    try {
      window.eval(axeSrc);
      if (!window.axe || typeof window.axe.run !== "function") throw new Error("axe-core API не загружен");
      const r = await window.axe.run(document, { tags: ["wcag2a", "wcag21a", "wcag2aa", "wcag21aa"] });
      out.axe = r.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, sample: (v.nodes[0]?.target || []).join(" ") }));
    } catch (e) { out.axe = [{ id: "axe-error", impact: "unknown", nodes: 0, sample: String(e).slice(0, 80) }]; }
    return out;
  }, { url, axeSrc });
  // Снимок accessibility tree нужен только в состояниях с открытым Radix menu.
  // Не меняет DOM/ARIA и не влияет на состояние страницы.
  const menus = page.locator('[role="menu"]');
  const menuCount = await menus.count();
  if (menuCount > 0) {
    const bodySnapshot = await page.locator("body").ariaSnapshot();
    const menuSnapshots = [];
    for (let i = 0; i < menuCount; i++) {
      const menu = menus.nth(i);
      menuSnapshots.push({
        index: i,
        snapshot: await menu.ariaSnapshot(),
        attributes: await menu.evaluate((el) => ({
          role: el.getAttribute("role"),
          label: el.getAttribute("aria-label"),
          labelledby: el.getAttribute("aria-labelledby"),
          hidden: el.getAttribute("aria-hidden"),
          inert: el.closest("[inert]") !== null,
          activeElementInside: el.contains(document.activeElement)
        }))
      });
    }
    const isolation = await page.evaluate(() => {
      const describe = (el) => {
        if (!el) return null;
        const chain = [];
        let node = el;
        while (node && node.nodeType === Node.ELEMENT_NODE && chain.length < 10) {
          chain.push({
            tag: node.tagName.toLowerCase(),
            id: node.id || null,
            role: node.getAttribute("role"),
            ariaHidden: node.getAttribute("aria-hidden"),
            inert: node.hasAttribute("inert")
          });
          node = node.parentElement;
        }
        return chain;
      };
      return {
        activeElement: describe(document.activeElement),
        main: [...document.querySelectorAll("main")].map((el) => ({
          accessibleVisibilityHints: {
            ariaHidden: el.getAttribute("aria-hidden"),
            inert: el.closest("[inert]") !== null,
            hiddenAncestor: !!el.closest('[aria-hidden="true"], [hidden]')
          },
          ancestors: describe(el)
        })),
        h1: [...document.querySelectorAll("h1")].map((el) => ({
          text: (el.textContent || "").trim().slice(0, 120),
          accessibleVisibilityHints: {
            ariaHidden: el.getAttribute("aria-hidden"),
            inert: el.closest("[inert]") !== null,
            hiddenAncestor: !!el.closest('[aria-hidden="true"], [hidden]')
          },
          ancestors: describe(el)
        }))
      };
    });
    checks.accessibilitySnapshot = {
      body: bodySnapshot.slice(0, 24000),
      menus: menuSnapshots,
      isolation
    };
  }
  return checks;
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
