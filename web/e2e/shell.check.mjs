/* shell.check.mjs — браузерные проверки каркаса (Playwright): отсутствие overflow на 1280/1440/1920 в обеих темах,
   отсутствие hydration-ошибок и ошибок консоли, отсутствие мигания темы, токены и радиусы, шрифты с кириллицей,
   ⌘K, местные часы по времени ПК, сворачиваемый сайдбар (кука), мобильный drawer, зерно/лампа только в тёмной, reduced-motion, фокус-кольцо, контраст AA.
   Запуск: npm run build && npm run e2e   (сервер `next start` поднимается скриптом; BASE_URL — чтобы использовать свой).
   Переменные: PORT, BASE_URL, CHROMIUM_PATH, CHROMIUM_ARGS, PLAYWRIGHT_MODULE. */
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import { contrastProbe } from "./lib/contrast-probe.mjs";
import { stopServer } from "./lib/harness.mjs";

const PORT = process.env.PORT || "3101";
const BASE = process.env.BASE_URL || `http://127.0.0.1:${PORT}`;
const ARTIFACT_DIR = process.env.UI002_ARTIFACT_DIR || "artifacts/ui-002";
const mod = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const chromium = mod.chromium ?? mod.default?.chromium;

const ROUTES = ["overview", "agents", "dialogs", "crm", "leads", "docs", "calendar", "tasks", "storage", "team", "supply", "training", "analytics", "integrations", "settings", "help"];
const results = [];
const check = (name, ok, extra) => { results.push({ name, ok: !!ok }); console.log((ok ? "  ok   " : "  FAIL ") + name + (!ok && extra ? " — " + extra : "")); };

let server = null;
async function waitReady() {
  for (let i = 0; i < 120; i++) { try { const r = await fetch(BASE + "/overview"); if (r.ok) return; } catch { /* ждём */ } await new Promise((r) => setTimeout(r, 500)); }
  throw new Error("сервер не поднялся: " + BASE);
}

async function main() {
  mkdirSync(ARTIFACT_DIR, { recursive: true });
  // запуск напрямую через node (не npx), чтобы server.kill() действительно останавливал сервер, а не его обёртку
  if (!process.env.BASE_URL) server = spawn(process.execPath, [createRequire(import.meta.url).resolve("next/dist/bin/next"), "start", "-p", PORT], { detached: process.platform !== "win32", stdio: "ignore", env: { ...process.env, AIWS_ALLOW_OPEN_MODE: "1", AIWS_MASTER_KEY: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", NEXT_TELEMETRY_DISABLED: "1" } });
  await waitReady();
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: process.env.CHROMIUM_ARGS ? process.env.CHROMIUM_ARGS.split(" ") : ["--no-sandbox"] });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  // Как и в специальных keyboard contexts выше, изолируем каркас от autoOpen мастера
  // первого запуска: этот сценарий проверяет skip-link, а не модальный onboarding.
  await page.addInitScript(() => {
    try { localStorage.setItem("aiws-onboarding-wizard-done", "1"); } catch { /* изоляция теста */ }
  });

  const problems = [], hosts = new Set();
  page.on("console", (m) => { if (["error", "warning"].includes(m.type())) problems.push(m.type() + ": " + m.text().slice(0, 160)); });
  page.on("pageerror", (e) => problems.push("pageerror: " + String(e).slice(0, 160)));
  page.on("request", (r) => { try { hosts.add(new URL(r.url()).host); } catch { /* data: */ } });
  await page.addInitScript(() => { document.addEventListener("DOMContentLoaded", () => { window.__cls = document.documentElement.className; const a = document.querySelector("aside"); window.__asideW = a ? Math.round(a.getBoundingClientRect().width) : null; }); });

  const go = async (route) => { await page.goto(`${BASE}/${route}`, { waitUntil: "networkidle" }); };
  const setTheme = async (t) => { await page.emulateMedia({ colorScheme: t, reducedMotion: "no-preference" }); if (page.url().startsWith("http")) await page.evaluate(() => localStorage.removeItem("aiws-theme")); };

  // ---------- UI-002: реальная видимость skip-link и переход к main в свежих контекстах
  for (const theme of ["light", "dark"]) {
    for (const viewport of [{ width: 375, height: 800 }, { width: 768, height: 900 }, { width: 1440, height: 900 }]) {
      for (const reducedMotion of ["no-preference", "reduce"]) {
        const keyboardContext = await browser.newContext({ viewport, colorScheme: theme, reducedMotion });
        await keyboardContext.tracing.start({ screenshots: true, snapshots: true, sources: true });
        const keyboardPage = await keyboardContext.newPage();
        // UI-002 проверяет доступность каркаса, а не модального мастера первого запуска.
        // В пустом workspace мастер autoOpen корректно делает app root inert; фиксируем
        // завершённый onboarding в изолированном браузерном контексте до первой навигации.
        await keyboardPage.addInitScript(() => {
          try { localStorage.setItem("aiws-onboarding-wizard-done", "1"); } catch { /* недоступное хранилище не должно ломать E2E */ }
        });
        keyboardPage.on("console", (m) => { if (["error", "warning"].includes(m.type())) problems.push(m.type() + ": " + m.text().slice(0, 160)); });
        keyboardPage.on("pageerror", (e) => problems.push("pageerror: " + String(e).slice(0, 160)));
        await keyboardPage.goto(`${BASE}/overview`, { waitUntil: "networkidle" });
        await keyboardPage.waitForFunction(() => document.querySelector("a.skip-link") && document.querySelector("main#main"));
        if (theme === "dark") await keyboardPage.waitForFunction(() => document.documentElement.classList.contains("dark"));
        else await keyboardPage.waitForFunction(() => !document.documentElement.classList.contains("dark"));
        await keyboardPage.keyboard.press("Tab");
        const skipState = await keyboardPage.evaluate(() => {
          const link = document.querySelector("a.skip-link");
          const rect = link.getBoundingClientRect();
          const style = getComputedStyle(link);
          return {
            focused: document.activeElement === link,
            href: link.getAttribute("href"),
            label: link.textContent.trim(),
            visible: style.display !== "none" && style.visibility === "visible" && Number(style.opacity) > 0,
            inViewport: rect.width > 0 && rect.height > 0 && rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight,
            focusVisible: link.matches(":focus-visible"),
            outlineStyle: style.outlineStyle,
            outlineWidth: style.outlineWidth,
            outlineColor: style.outlineColor,
            top: style.top,
            activeElement: (() => {
              const active = document.activeElement;
              return {
                tag: active?.tagName ?? null,
                id: active?.id ?? null,
                role: active?.getAttribute?.("role") ?? null,
                ariaLabel: active?.getAttribute?.("aria-label") ?? null,
                tabIndex: active?.tabIndex ?? null,
                html: active?.outerHTML?.slice(0, 500) ?? null
              };
            })(),
            documentHasFocus: document.hasFocus(),
            focusAncestors: (() => {
              const chain = [];
              let node = link;
              while (node && node instanceof Element) {
                const nodeStyle = getComputedStyle(node);
                chain.push({
                  tag: node.tagName,
                  id: node.id || null,
                  className: typeof node.className === "string" ? node.className : null,
                  inert: node.inert,
                  ariaHidden: node.getAttribute("aria-hidden"),
                  hidden: node.hidden,
                  display: nodeStyle.display,
                  visibility: nodeStyle.visibility,
                  opacity: nodeStyle.opacity,
                  pointerEvents: nodeStyle.pointerEvents,
                  contentVisibility: nodeStyle.contentVisibility
                });
                node = node.parentElement;
              }
              return chain;
            })(),
            sequentialCandidates: [...document.querySelectorAll("a[href], area[href], input:not([type=hidden]), select, textarea, button, iframe, object, embed, [contenteditable=true], [tabindex]:not([tabindex='-1'])")]
              .filter((element) => {
                const candidateStyle = getComputedStyle(element);
                return !element.disabled && !element.closest("[inert]") &&
                  candidateStyle.display !== "none" && candidateStyle.visibility !== "hidden" &&
                  element.getClientRects().length > 0;
              })
              .slice(0, 20)
              .map((element) => ({
                tag: element.tagName,
                id: element.id || null,
                className: typeof element.className === "string" ? element.className : null,
                tabIndex: element.tabIndex,
                href: element.getAttribute("href"),
                ariaLabel: element.getAttribute("aria-label"),
                inertAncestor: !!element.closest("[inert]"),
                ariaHiddenAncestor: !!element.closest('[aria-hidden="true"]'),
                opacity: getComputedStyle(element).opacity,
                pointerEvents: getComputedStyle(element).pointerEvents
              })),
            appRootState: (() => {
              const root = document.querySelector("[data-app-root]");
              return root ? {
                inert: root.inert,
                ariaHidden: root.getAttribute("aria-hidden"),
                html: root.outerHTML.slice(0, 800)
              } : null;
            })(),
            openDialogs: [...document.querySelectorAll('[role="dialog"], [data-state="open"]')]
              .slice(0, 10)
              .map((element) => ({
                tag: element.tagName,
                role: element.getAttribute("role"),
                state: element.getAttribute("data-state"),
                ariaModal: element.getAttribute("aria-modal"),
                ariaHidden: element.getAttribute("aria-hidden")
              }))
          };
        });
        const expectedRing = theme === "dark" ? "rgb(220, 127, 91)" : "rgb(184, 67, 26)";
        check(`UI-002: первый Tab показывает skip-link в ${theme} ${viewport.width}x${viewport.height} (reduced-motion: ${reducedMotion})`,
          skipState.focused && skipState.href === "#main" && skipState.label.length > 0 &&
          skipState.visible && skipState.inViewport && skipState.focusVisible &&
          skipState.outlineStyle === "solid" && skipState.outlineWidth === "2px" &&
          skipState.outlineColor === expectedRing && skipState.top === "8px",
          JSON.stringify(skipState));
        await keyboardPage.keyboard.press("Enter");
        await keyboardPage.waitForFunction(() => location.hash === "#main" && document.activeElement?.id === "main");
        const targetState = await keyboardPage.evaluate(() => ({
          focused: document.activeElement === document.querySelector("main#main"),
          hash: location.hash,
          landmark: document.querySelector("main#main")?.getAttribute("id"),
          tabIndex: document.querySelector("main#main")?.getAttribute("tabindex")
        }));
        check(`UI-002: Enter переводит фокус к main#main в ${theme} ${viewport.width}x${viewport.height} (reduced-motion: ${reducedMotion})`,
          targetState.focused && targetState.hash === "#main" && targetState.landmark === "main" && targetState.tabIndex === "-1",
          JSON.stringify(targetState));
        await keyboardPage.keyboard.press("Tab");
        const forwardFocus = await keyboardPage.evaluate(() => {
          const element = document.activeElement;
          const rect = element.getBoundingClientRect();
          const style = getComputedStyle(element);
          return {
            tag: element.tagName,
            id: element.id,
            role: element.getAttribute("role"),
            visible: style.display !== "none" && style.visibility === "visible" && Number(style.opacity) > 0,
            inViewport: rect.width > 0 && rect.height > 0 && rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight,
            focusVisible: element.matches(":focus-visible"),
            outlineStyle: style.outlineStyle,
            outlineWidth: style.outlineWidth,
            outlineColor: style.outlineColor
          };
        });
        check(`UI-002: следующий Tab сохраняет видимый focus ring в ${theme} ${viewport.width}x${viewport.height}`,
          forwardFocus.visible && forwardFocus.inViewport && forwardFocus.focusVisible &&
          forwardFocus.outlineStyle === "solid" && forwardFocus.outlineWidth === "2px" &&
          forwardFocus.outlineColor === expectedRing,
          JSON.stringify(forwardFocus));
        await keyboardPage.keyboard.press("Shift+Tab");
        const reverseFocus = await keyboardPage.evaluate(() => {
          const element = document.activeElement;
          const rect = element.getBoundingClientRect();
          const style = getComputedStyle(element);
          return {
            tag: element.tagName,
            id: element.id,
            visible: style.display !== "none" && style.visibility === "visible" && Number(style.opacity) > 0,
            inViewport: rect.width > 0 && rect.height > 0 && rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight,
            focusVisible: element.matches(":focus-visible"),
            outlineStyle: style.outlineStyle,
            outlineWidth: style.outlineWidth,
            outlineColor: style.outlineColor
          };
        });
        check(`UI-002: Shift+Tab сохраняет видимый focus ring в ${theme} ${viewport.width}x${viewport.height}`,
          reverseFocus.visible && reverseFocus.inViewport && reverseFocus.focusVisible &&
          reverseFocus.outlineStyle === "solid" && reverseFocus.outlineWidth === "2px" &&
          reverseFocus.outlineColor === expectedRing,
          JSON.stringify(reverseFocus));
        const artifactStem = `ui002-${theme}-${viewport.width}-${reducedMotion === "reduce" ? "reduced-motion" : "motion"}`;
        await keyboardPage.screenshot({ path: join(ARTIFACT_DIR, `${artifactStem}.png`), fullPage: false });
        await keyboardContext.tracing.stop({ path: join(ARTIFACT_DIR, `${artifactStem}-trace.zip`) });
        await keyboardContext.close();
      }
    }
  }



  await go("overview");   // localStorage доступен только после первой навигации
  // ---------- overflow на всех разделах, в обеих темах и трёх ширинах
  const overflow = [];
  for (const theme of ["light", "dark"]) {
    await setTheme(theme);
    for (const w of [1280, 1440, 1920]) {
      await page.setViewportSize({ width: w, height: 900 });
      for (const r of ROUTES) { await go(r); const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })); if (o.sw > o.cw) overflow.push(`${theme} ${w} /${r}: ${o.sw}>${o.cw}`); }
    }
  }
  check("нет горизонтального overflow: 16 разделов × 2 темы × 1280/1440/1920" + (overflow.length ? " [" + overflow.slice(0, 4).join("; ") + "]" : ""), overflow.length === 0);

  // ---------- тема: без мигания, токены, радиусы
  await page.setViewportSize({ width: 1440, height: 900 });
  await setTheme("dark"); await go("overview");
  check("тема: системная тёмная — класс dark выставлен ДО гидратации (нет мигания)", (await page.evaluate(() => window.__cls)).includes("dark"));
  await setTheme("light"); await go("overview");
  check("тема: системная светлая — без класса dark на DOMContentLoaded", !(await page.evaluate(() => window.__cls)).includes("dark"));
  const tok = async () => page.evaluate(() => { const s = getComputedStyle(document.documentElement); const b = document.querySelector("header button[aria-label^='Поиск']"); return { bg: s.getPropertyValue("--background").trim().toUpperCase(), primary: s.getPropertyValue("--primary").trim().toUpperCase(), bodyBg: getComputedStyle(document.body).backgroundColor, radius: getComputedStyle(b).borderRadius, h1: getComputedStyle(document.querySelector("h1")).fontFamily, body: getComputedStyle(document.body).fontFamily }; });
  const L = await tok();
  check("светлая: canvas #FAF7F2, accent #B8431A, радиус 8px, фон body rgb(250,247,242)", L.bg === "#FAF7F2" && L.primary === "#B8431A" && L.radius === "8px" && L.bodyBg === "rgb(250, 247, 242)");
  check("светлая: заголовки — Source Serif 4 (AppSerif), интерфейс — Geist (AppSans)", /AppSerif/i.test(L.h1) && /AppSans/i.test(L.body) && !/sourceSerif/i.test(L.h1));
  await setTheme("dark"); await go("overview");
  const D = await tok();
  check("тёмная: canvas #1C1714 (тёплый уголь), accent #DC7F5B, радиус 8px, фон body rgb(28,23,20)", D.bg === "#1C1714" && D.primary === "#DC7F5B" && D.radius === "8px" && D.bodyBg === "rgb(28, 23, 20)");
  check("тёмная: шрифты те же, что в светлой — заголовки Source Serif 4, интерфейс Geist", /AppSerif/i.test(D.h1) && /AppSans/i.test(D.body));

  // ---------- шрифты: реально загружены кириллические подмножества, внешних запросов нет
  // Правка приёмки (п.1): одна family на семейство, два лица с unicode-range — кириллица
  // берётся из кириллического файла, а не из metric-fallback (раньше он перехватывал её).
  // Явно запрашиваем кириллические глифы каждого семейства: document.fonts.ready
  // загружает только реально использованные лица, а AppMono на этой странице может не встретить кириллицу.
  await page.evaluate(async () => {
    await Promise.all([
      document.fonts.load("28px AppSerif", "Заголовок"),
      document.fonts.load("14px AppSans", "Требует человека"),
      document.fonts.load("12px AppMono", "Привет")
    ]);
    await document.fonts.ready;
  });
  const faces = await page.evaluate(() => [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family + " " + f.unicodeRange));   // браузер нормализует unicode-range: U+0-FF, U+400-45F
  const hasFace = (fam, re) => faces.some((r) => r.startsWith(fam + " ") && re.test(r));
  check("шрифты: у всех трёх семейств загружено кириллическое лицо (U+400-45F)", hasFace("AppSerif", /U\+400-45F/) && hasFace("AppSans", /U\+400-45F/) && hasFace("AppMono", /U\+400-45F/), faces.join(" | ").slice(0, 160));
  check("шрифты: у всех трёх семейств загружено латинское лицо (U+0-FF)", hasFace("AppSerif", /U\+0-FF/) && hasFace("AppSans", /U\+0-FF/) && hasFace("AppMono", /U\+0-FF/));
  check("шрифты: кириллический глиф заголовка реально берётся из AppSerif (document.fonts.check)", await page.evaluate(() => document.fonts.check("28px AppSerif", "Заголовок") && document.fonts.check("14px AppSans", "Требует человека") && document.fonts.check("12px AppMono", "cv-1")));
  check("нет внешних запросов (шрифты и ресурсы только с localhost)", [...hosts].every((h) => /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(h)), [...hosts].join(","));

  // ---------- визуальный шум убран, reduced motion
  await setTheme("dark"); await go("overview");
  check("зерно/лампа удалены: элемента .grain нет в DOM в тёмной теме", (await page.evaluate(() => document.querySelector(".grain"))) === null);
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  // браузер нормализует 0.001ms → 1e-06s
  const rmDur = await page.evaluate(() => { const el = document.querySelector(".skip-link"); return el ? getComputedStyle(el).transitionDuration : ""; });
  check("reduced-motion: анимации отключены (transition 0.001ms)", rmDur.includes("0.001ms") || rmDur.includes("1e-06s"), rmDur);
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
  await setTheme("light"); await go("overview");
  check("зерно: в светлой теме тоже отсутствует", (await page.evaluate(() => document.querySelector(".grain"))) === null);

  // ---------- клавиатура: skip-link, фокус-кольцо
  await setTheme("light"); await go("overview");
  await page.keyboard.press("Tab");
  check("клавиатура: первый Tab — ссылка «Перейти к содержимому»", await page.evaluate(() => document.activeElement.classList.contains("skip-link")));
  await page.keyboard.press("Tab");
  const ring = await page.evaluate(() => { const cs = getComputedStyle(document.activeElement); return { style: cs.outlineStyle, w: cs.outlineWidth, c: cs.outlineColor, fv: document.activeElement.matches(":focus-visible") }; });
  check("фокус-кольцо: solid 2px акцентом (светлая)", ring.fv && ring.style === "solid" && ring.w === "2px" && ring.c === "rgb(184, 67, 26)", JSON.stringify(ring));

  // ---------- раскладка верхней панели и логотипа
  await setTheme("dark"); await go("overview");
  const lay = await page.evaluate(() => { const s = document.querySelector("header button[aria-label^='Поиск']").getBoundingClientRect(); const t = document.querySelector("[data-testid=nav-group-label]"); return { searchW: Math.round(s.width), tagFits: t ? t.scrollWidth <= t.clientWidth + 1 : false, tagH: t ? Math.round(t.getBoundingClientRect().height) : 0, brandH: Math.round(document.querySelector("aside > div").getBoundingClientRect().height) }; });
  check("верхняя панель: поле поиска не сжато (≥ 400px на 1440)", lay.searchW >= 400, String(lay.searchW));
  // смысл проверки: подпись группы «Ещё» не обрезается и шапка сайдбара не разрастается (56px)
  check("логотип: подпись группы не обрезана и помещается в шапку сайдбара (тёмная)", lay.tagFits && lay.brandH === 56, JSON.stringify(lay));
  await setTheme("light"); await go("overview");

  // ---------- навигация и aria-current
  const cur = await page.evaluate(() => [...document.querySelectorAll("nav a[aria-current='page']")].map((a) => a.getAttribute("href")));
  check("навигация: единственный aria-current=page на текущем разделе", JSON.stringify(cur) === '["/overview"]', JSON.stringify(cur));

  // ---------- структура меню «Тёплой редакции»: 7 главных + «Ещё», вкладки разделов
  await go("overview");
  const navIds = await page.locator("[data-testid=nav-item]").evaluateAll((els) => els.map((e) => e.getAttribute("data-nav-id")));
  check("меню: 7 главных пунктов + «Ещё» (Снабжение, Обучение, Каналы и интеграции, Настройки)",
    JSON.stringify(navIds) === JSON.stringify(["overview", "dialogs", "crm", "tasks", "agents", "storage", "analytics", "supply", "training", "integrations", "settings"]), JSON.stringify(navIds));
  const mainHasLabel = await page.locator("[data-testid=nav-group-label]").evaluateAll((els) => els.map((e) => e.textContent.trim()));
  check("меню: у главной группы нет заголовка (капс-метки удалены), видна только «Ещё»", JSON.stringify(mainHasLabel) === JSON.stringify(["Ещё"]), JSON.stringify(mainHasLabel));
  // вкладки: старые адреса открывают вкладки разделов
  await go("leads");
  check("вкладки: /leads редиректит на вкладку «Лиды и автокасания» CRM", page.url().includes("/crm?tab=leads") && (await page.locator("[data-testid=leads-import-card]").count()) === 1);
  await go("docs");
  check("вкладки: /docs редиректит на вкладку «Документы» CRM", page.url().includes("/crm?tab=docs") && (await page.locator("[data-testid=section-tab][data-tab-id=docs][aria-current=page]").count()) === 1);
  await go("team");
  check("вкладки: /team редиректит на вкладку «Цепочки» AI-сотрудников без устаревшего beta-бейджа", page.url().includes("/agents?tab=team") && (await page.locator("h1").innerText()) === "AI-сотрудники" && (await page.locator("[data-testid=page-beta]").count()) === 0);
  await go("calendar");
  check("вкладки: /calendar редиректит на вкладку «Календарь» Задач", page.url().includes("/tasks?tab=calendar") && (await page.locator("[data-testid=calendar-grid], main [role=alert]").count()) >= 1);

  // ---------- ⌘K
  await go("overview");
  await page.keyboard.press("Control+k");
  await page.waitForSelector("[role=dialog]");
  check("⌘K: Ctrl+K открывает палитру, фокус в поле поиска", await page.evaluate(() => document.activeElement && document.activeElement.getAttribute("cmdk-input") !== null));
  await page.keyboard.type("задач"); await page.waitForTimeout(150);
  const found = await page.evaluate(() => {
    const sec = [...document.querySelectorAll("[cmdk-group]")].find((g) => g.querySelector("[cmdk-group-heading]")?.textContent.trim() === "Разделы");
    return sec ? [...sec.querySelectorAll("[cmdk-item]")].map((e) => e.textContent.trim()) : [];
  });
  check("⌘K: поиск по подстроке — «задач» находит в «Разделах» только «Задачи» (без нечётких совпадений)", found.length === 1 && found[0] === "Задачи", JSON.stringify(found));
  // Этап 26: серверный FTS-поиск в палитре — «тариф» находит сущности данных с пометкой типа и сниппетом.
  // Серверный чистый старт намеренно пустой (этап 31): тест не должен полагаться на скрытые
  // demo seed defaults. Поднимаем демо-данные явно в изолированном AIWS_DATA_DIR этого CI job.
  const searchFixture = await fetch(`${BASE}/api/data/demo`, { method: "POST" });
  const searchFixtureBody = await searchFixture.text();
  check("этап 26: подготовка изолированных demo-данных для FTS-поиска", searchFixture.ok, `${searchFixture.status}: ${searchFixtureBody.slice(0, 180)}`);
  if (!searchFixture.ok) throw new Error(`FTS E2E fixture seed failed: ${searchFixture.status} ${searchFixtureBody.slice(0, 300)}`);
  await page.locator("[cmdk-input]").fill("тариф");
  await page.waitForSelector("[data-testid^=search-result]", { timeout: 8000 });
  const hits = await page.evaluate(() => [...document.querySelectorAll("[data-testid^=search-result]")].map((e) => e.getAttribute("data-testid")));
  check("этап 26: FTS-поиск «тариф» — результаты данных с типами (палитра)", hits.length >= 1 && hits.every((h) => /^(dialog|lead|task|mail|document|attachment)$/.test(h.slice("search-result-".length))), JSON.stringify(hits));
  const firstHit = hits[0];
  await page.locator(`[data-testid=${firstHit}]`).click();
  await page.waitForTimeout(200);
  check("этап 26: клик по результату ведёт в раздел, палитра закрыта", (await page.locator("[role=dialog]").count()) === 0);
  await page.keyboard.press("Control+k");
  await page.waitForSelector("[role=dialog]");
  check("⌘K: заголовки групп оформлены как метки секций", await page.evaluate(() => { const h = document.querySelector("[cmdk-group-heading]"); return !h || getComputedStyle(h).fontSize === "12px" || getComputedStyle(h).textTransform === "uppercase"; }));
  // fill() заменяет текст независимо от ОС: на macOS Control+A в поле ввода — «в начало строки», а не «выделить всё»
  await page.locator("[cmdk-input]").fill("Интеграц");
  await page.keyboard.press("Enter");
  await page.waitForURL("**/integrations");
  check("⌘K: поиск + Enter переходит в раздел, палитра закрыта", page.url().endsWith("/integrations") && (await page.locator("[role=dialog]").count()) === 0);
  await page.keyboard.press("Meta+k"); await page.waitForSelector("[role=dialog]");
  check("⌘K: Cmd/Meta+K (macOS) тоже открывает палитру", true);
  await page.keyboard.press("Escape"); await page.waitForSelector("[role=dialog]", { state: "detached" });
  await page.keyboard.press("Control+k"); await page.waitForSelector("[role=dialog]"); await page.keyboard.press("Escape");
  await page.waitForSelector("[role=dialog]", { state: "detached" });
  check("⌘K: Esc закрывает палитру", true);
  await page.keyboard.press("Control+k"); await page.waitForSelector("[role=dialog]"); await page.keyboard.type("Переключить тему"); await page.keyboard.press("Enter");
  await page.waitForTimeout(200);
  check("⌘K: «Переключить тему» меняет тему один раз", await page.evaluate(() => document.documentElement.classList.contains("dark")));

  // ---------- переключатель темы («Тёплая редакция», этап 3: живёт в личном меню аватара, не в шапке)
  await setTheme("light"); await go("overview");
  check("переключатель: в шапке отдельной кнопки темы больше нет", (await page.locator("header button[aria-label='Переключить тему']").count()) === 0);
  await page.locator("[data-testid=topbar-avatar]").click();
  await page.waitForSelector("[role=menu]");
  const profileA11y = await page.evaluate(() => [...document.querySelectorAll("[role=menuitem], [role=menuitemradio]")].map((el) => { const r = el.getBoundingClientRect(); return { role: el.getAttribute("role"), name: el.textContent.trim(), h: Math.round(r.height) }; }));
  check("a11y: пункты профиля и выбора темы имеют доступные имена и target ≥44px", profileA11y.length >= 5 && profileA11y.every((x) => x.name.length > 0 && x.h >= 44), JSON.stringify(profileA11y));
  await page.keyboard.press("Escape");
  await page.locator("[data-testid=topbar-avatar]").focus();
  await page.keyboard.press("Enter");
  await page.getByRole("menu").waitFor({ state: "visible" });
  await page.keyboard.press("ArrowDown");
  const profileKeyboard = await page.evaluate(() => ({ role: document.activeElement?.getAttribute("role"), name: document.activeElement?.textContent?.trim() }));
  check("a11y: меню профиля доступно с клавиатуры и ArrowDown перемещает фокус", ["menuitem","menuitemradio"].includes(profileKeyboard.role) && profileKeyboard.name.length > 0, JSON.stringify(profileKeyboard));
  await page.keyboard.press("Escape");
  check("a11y: Escape закрывает меню профиля и возвращает фокус аватару", (await page.locator("[role=menu]").count()) === 0 && await page.locator("[data-testid=topbar-avatar]").evaluate((el) => el === document.activeElement));
  await page.locator("[data-testid=topbar-avatar]").click();
  await page.waitForSelector("[role=menu]");
  await page.getByRole("menuitemradio", { name: "Тёмная" }).click();
  check("переключатель: «Тёмная» в личном меню ставит класс dark", await page.evaluate(() => document.documentElement.classList.contains("dark")));
  await page.reload({ waitUntil: "networkidle" });
  check("переключатель: выбор сохраняется, после перезагрузки тёмная без мигания", (await page.evaluate(() => window.__cls)).includes("dark"));
  await page.locator("[data-testid=topbar-avatar]").click();
  await page.waitForSelector("[role=menu]");
  await page.getByRole("menuitemradio", { name: "Системная" }).click();

  // ---------- местные часы (раунд 3; этап 10 A3: часы — в личном меню аватара, в шапке их больше нет)
  await setTheme("light"); await go("overview");
  check("этап 10 A3: в шапке часов нет (LocalClock переехал в личное меню аватара)", (await page.locator("header.sticky [aria-label='Местное время']").count()) === 0);
  await page.locator("[data-testid=topbar-avatar]").click();
  await page.waitForSelector("[role=menu]");
  const clock = page.locator('[aria-label="Местное время"]');
  await clock.waitFor({ state: "visible", timeout: 8000 });
  await page.waitForTimeout(1100); // ждём второй тик (1 с): гарантированно после монтирования
  const clockText = (await clock.innerText()).replace(/\s+/g, " ").trim();
  const clockTime = /(\d{2}:\d{2}:\d{2})/.exec(clockText)?.[1];
  const zone = clockText.replace(/\d{2}:\d{2}:\d{2}/, "").trim();
  const pcHM = await page.evaluate(() => { const d = new Date(); const p = (x) => String(x).padStart(2, "0"); return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`; });
  const secs = (s) => Number(s.slice(0, 2)) * 3600 + Number(s.slice(3, 5)) * 60 + Number(s.slice(6));
  const dsec = clockTime ? Math.abs(secs(clockTime) - secs(pcHM)) : 86400;
  check("часы: местное время совпадает с системным временем ПК (±3 с)", !!clockTime && Math.min(dsec, 86400 - dsec) <= 3, `часы «${clockText}», ПК ${pcHM}`);
  // подпись зоны — короткое имя локальной зоны: «GMT+3», для UTC-систем — «UTC»
  check("часы: подписаны часовым поясом (GMT…/UTC), метки «Время UTC» в шапке нет", /^(gmt|utc)/i.test(zone) && (await page.locator('[aria-label="Время UTC"]').count()) === 0, `зона «${zone}»`);

  // ---------- beta registry (lib/wip.ts): Team and Supply are released; no menu/header beta badges remain
  const betaIds = await page.locator("[data-testid=nav-beta]").evaluateAll((els) => els.map((e) => e.getAttribute("data-nav-id")));
  check("меню: beta-бейджей нет после выпуска Team и Supply", betaIds.length === 0, JSON.stringify(betaIds));

  // ---------- сворачиваемый сайдбар (кука, без «прыжка»)
  await setTheme("light"); await ctx.clearCookies(); await go("overview");
  // ширину читаем, когда анимация закончилась (две одинаковые подряд), а не по фиксированной паузе
  const settledWidth = async () => { let prev = -1; for (let i = 0; i < 40; i++) { const w = await page.evaluate(() => Math.round(document.querySelector("aside").getBoundingClientRect().width)); if (w === prev) return w; prev = w; await page.waitForTimeout(120); } return prev; };
  const wOpen = await settledWidth();
  // ---------- FINDING-2: компонент WorkspaceSwitcher смонтирован в expanded sidebar.
  // В file/open-mode серверная проекция сообщает legacy_default; ждём именно готового
  // состояния fetch, чтобы не маскировать гонку загрузки.
  const switcherReady = await page.waitForSelector("aside [data-testid=nav-workspaces] [data-testid=workspace-legacy-default]", { timeout: 10000 }).then(() => true).catch(() => false);
  check("FINDING-2: WorkspaceSwitcher смонтирован в подвале сайдбара (legacy-default)", switcherReady, "aside [data-testid=nav-workspaces] не найден");
  check("FINDING-2: переключатель имеет подпись «Компания»",
    switcherReady && (await page.locator("aside [data-testid=nav-workspaces]").innerText()).includes("Компания"));

  await page.getByRole("button", { name: "Свернуть меню" }).click();
  const wClosed = await settledWidth();
  check("сайдбар: 272px → 64px при сворачивании (R6, блок B)", wOpen === 272 && wClosed === 64, `${wOpen}→${wClosed}`);
  check("FINDING-2: в свёрнутом сайдбаре WorkspaceSwitcher скрыт", (await page.locator("aside [data-testid=nav-workspaces]").count()) === 0, "nav-workspaces виден в свёрнутом сайдбаре");
  await page.reload({ waitUntil: "networkidle" });
  check("сайдбар: свёрнутость из куки, на DOMContentLoaded уже 64px (нет прыжка)", (await page.evaluate(() => window.__asideW)) === 64);
  await page.getByRole("button", { name: "Развернуть меню" }).click(); await settledWidth();

  // ---------- R6 блок D: индикаторы из данных, «Создать», свёрнутый режим, N=M, ширина 390
  // Сервер без debug-панели: ожидаемые счётчики считаем из коллекций тем же предикатом, что селекторы.
  const demo = await Promise.all(["conversations", "emails", "tg-messages", "documents", "tasks", "onboarding"].map(
    (slug) => fetch(`${BASE}/api/collections/${slug}`).then((r) => r.json())
  ));
  const [convD, mailD, tgD, docsD, tasksD, onboardD] = demo;
  // «Тёплая редакция»: бейдж «Диалогов» = «нужен человек» (responder human, не «Обработано»);
  // предикат тот же, что countDialogsNeedHuman (responder чата — mode, письма/Telegram — поле).
  const needHumanD = convD.filter((c) => c.mode === "human" && (c.status ?? "Новое") !== "Обработано").length
    + mailD.filter((m) => (m.responder ?? "ai") === "human" && m.status !== "Обработано").length
    + tgD.filter((m) => (m.responder ?? "ai") === "human" && m.status !== "Обработано").length;
  const todayD = (() => { const d = new Date(); const q = (x) => String(x).padStart(2, "0"); return `${d.getFullYear()}-${q(d.getMonth() + 1)}-${q(d.getDate())}`; })();
  const overdueD = tasksD.filter((t) => !t.done && t.due && t.due < todayD).length;
  const pillsD = await page.locator("[data-testid=nav-pill]").evaluateAll((els) => els.map((e) => ({ item: e.closest("[data-testid=nav-item]")?.getAttribute("data-nav-id"), text: e.textContent })));
  check("R6 D: бейдж «Диалогов» = «нужен человек» (тот же предикат, что countDialogsNeedHuman)", pillsD.some((p) => p.item === "dialogs" && p.text === String(needHumanD)), JSON.stringify({ pillsD, needHumanD }));
  check("R6 D: «Задачи» — числовой бейдж просроченных из isOverdue, 0 скрыт", overdueD === 0 ? !pillsD.some((p) => p.item === "tasks") : pillsD.some((p) => p.item === "tasks" && p.text === String(overdueD)), JSON.stringify({ pillsD, overdueD }));
  check("R6 D: «Документы» больше не пункт меню — бейджа docs нет", !pillsD.some((p) => p.item === "docs"), JSON.stringify(pillsD));
  // «Создать»: 4 пункта существующих форм, «Лид» ведёт в CRM с deep-link
  await page.locator("[data-testid=nav-create]").click();
  await page.waitForSelector("[data-testid=nav-create-lead]");
  check("R6 D: «Создать» — 4 пункта (Лид, Задача, Документ, Счёт клиенту)", (await page.locator("[data-testid=nav-create-lead],[data-testid=nav-create-task],[data-testid=nav-create-document],[data-testid=nav-create-invoice]").count()) === 4);
  const createTargets = await page.locator("[data-testid=nav-create-lead],[data-testid=nav-create-task],[data-testid=nav-create-document],[data-testid=nav-create-invoice]").evaluateAll((els) => els.map((el) => { const r = el.getBoundingClientRect(); return { h: Math.round(r.height), role: el.getAttribute("role"), name: el.textContent.trim() }; }));
  check("a11y: пункты «Создать» имеют target ≥44px и семантику menuitem", createTargets.length === 4 && createTargets.every((x) => x.h >= 44 && x.role === "menuitem" && x.name.length > 0), JSON.stringify(createTargets));
  await page.keyboard.press("Escape");
  await page.locator("[data-testid=nav-create]").focus();
  await page.keyboard.press("Enter");
  await page.getByRole("menu").waitFor({ state: "visible" });
  await page.keyboard.press("ArrowDown");
  const createKeyboard = await page.evaluate(() => ({ role: document.activeElement?.getAttribute("role"), name: document.activeElement?.textContent?.trim() }));
  check("a11y: dropdown «Создать» открывается с клавиатуры и ArrowDown фокусирует menuitem", createKeyboard.role === "menuitem" && createKeyboard.name.length > 0, JSON.stringify(createKeyboard));
  await page.keyboard.press("Escape");
  check("a11y: Escape закрывает dropdown «Создать» и возвращает фокус триггеру", (await page.locator("[role=menu]").count()) === 0 && await page.locator("[data-testid=nav-create]").evaluate((el) => el === document.activeElement));
  await page.locator("[data-testid=nav-create]").click();
  await page.getByRole("menu").waitFor({ state: "visible" });
  await page.locator("[data-testid=nav-create-lead]").click();
  await page.waitForURL("**/crm?create=lead");
  check("R6 D: «Создать → Лид» открывает CRM с формой создания (?create=lead)", page.url().includes("/crm?create=lead"));
  await go("overview");
  // Свёрнутый: подсказки-заголовки на иконках (доступное имя не пропадает), точки-индикаторы, колонка состояний
  await page.getByRole("button", { name: "Свернуть меню" }).click(); await settledWidth();
  const dialogLinkD = page.locator("[data-testid=nav-item][data-nav-id=dialogs]");
  check("R6 D: свёрнутый — у иконки «Диалогов» есть title-подсказка", (await dialogLinkD.getAttribute("title")) === "Диалоги");
  check("R6 D: свёрнутый — точка-индикатор на иконке при наличии событий", (await page.locator("[data-testid=nav-dot]").count()) >= 1);
  // «Тёплой редакции»: «Состояние» из сайдбара перенесено в точку шапки; свёрнутый — только аватар с меню
  // П.1.2 этапа 12: точка состояния каналов — видимая нейтральная точка в шапке (в обеих темах)
  check("R6 D: свёрнутый — колонки точек состояния нет; в шапке видимая точка состояния каналов, личное меню на аватаре", (await page.locator("[data-testid=nav-status-dots]").count()) === 0 && (await page.locator("[data-testid=channels-dot-mark]").count()) === 1 && (await page.locator("[data-testid=topbar-avatar]").count()) === 1);
  check("п.3.2 этапа 12: в свёрнутом сайдбаре у пункта есть title-подсказка (только для пункта под курсором)", (await page.locator("[data-testid=nav-item][data-nav-id=dialogs]").getAttribute("title")) === "Диалоги");
  await page.getByRole("button", { name: "Развернуть меню" }).click(); await settledWidth();
  // Развёрнутый: у пункта «Диалоги» title-подсказки нет (п.3.2 этапа 12: только свёрнутый сайдбар)
  check("п.3.2 этапа 12: в развёрнутом сайдбаре у пунктов нет title-подсказки", (await page.locator("[data-testid=nav-item][data-nav-id=dialogs]").getAttribute("title")) === null);
  // N = M: все шаги онбординга выполнены → карточка «Настройка» в сайдбаре скрыта (восстанавливаем после)
  const origD = onboardD.map((st) => ({ id: st.id, done: st.done }));
  await Promise.all(onboardD.map((st) => fetch(`${BASE}/api/collections/onboarding/${st.id}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...st, done: true }) })));
  await go("overview");
  check("R6 D: N=M — карточка «Настройка: N из M» скрыта из сайдбара", (await page.locator("[data-testid=nav-setup]").count()) === 0);
  await Promise.all(origD.map((st) => fetch(`${BASE}/api/collections/onboarding/${st.id}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...onboardD.find((x) => x.id === st.id), done: st.done }) })));
  await go("overview");
  check("R6 D: восстановленный онбординг возвращает карточку «Настройка»", (await page.locator("[data-testid=nav-setup]").count()) === 1);
  // 390 (телефон в портрете): «Обзор» и «Диалоги» без горизонтальной прокрутки
  await page.setViewportSize({ width: 390, height: 844 });
  const over390 = [];
  for (const r of ["overview", "dialogs"]) { await go(r); const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })); if (o.sw > o.cw) over390.push(`${r}: ${o.sw}>${o.cw}`); }
  check("R6 D: 390 — «Обзор» и «Диалоги» без горизонтального overflow" + (over390.length ? " [" + over390.join("; ") + "]" : ""), over390.length === 0);
  await page.setViewportSize({ width: 1440, height: 900 });

  // ---------- редактор меню (раунд 3): переименование, клавиатурное перемещение, мышь между группами, сброс
  // «Настроить меню» живёт в личном меню аватара («Тёплая редакция»: иконки внизу заменены меню)
  await go("crm");
  await page.locator("[data-testid=topbar-avatar]").click();
  await page.locator("[data-testid=nav-personal-edit-menu]").click();
  // переименовать группу «Ещё» → «Заказчики» (Enter сохраняет)
  await page.getByRole("button", { name: "Переименовать: Ещё" }).click();
  const groupInput = page.getByRole("textbox", { name: "Название группы" });
  await groupInput.fill("Заказчики");
  await groupInput.press("Enter");
  await page.waitForTimeout(300); // перерендер после завершённого переименования (фокус мог сброситься)
  // клавиатурой: пункт «Обзор» на одну позицию вниз (Пробел — взять, стрелка — переместить, Пробел — подтвердить)
  const overviewHandle = page.getByRole("button", { name: "Перетащить: Обзор" });
  await overviewHandle.focus();
  check("меню: ручка в фокусе перед клавиатурным переносом", (await page.evaluate(() => document.activeElement?.getAttribute("aria-label"))) === "Перетащить: Обзор");
  await page.keyboard.press("Space");
  await page.waitForTimeout(300); // dnd-kit активирует перенос асинхронно
  await page.keyboard.press("ArrowDown");
  await page.waitForTimeout(300);
  await page.keyboard.press("Space");
  await page.waitForTimeout(300);
  // мышью: пункт «Снабжение» из «Ещё» в главную группу (за ручку, с задержкой активации 150 мс)
  const src = await page.getByRole("button", { name: "Перетащить: Снабжение" }).boundingBox();
  const dst = await page.getByRole("button", { name: "Перетащить: Обзор" }).boundingBox();
  await page.mouse.move(src.x + 3, src.y + 3);
  await page.mouse.down();
  await page.waitForTimeout(300); // PointerSensor: activationConstraint delay 150 мс
  await page.mouse.move(dst.x, dst.y, { steps: 14 });
  await page.waitForTimeout(300);
  await page.mouse.up();
  await page.waitForTimeout(300);
  // «Готово» — немедленное сохранение
  await page.getByRole("button", { name: "Готово", exact: true }).click();
  const navState = async () =>
    page.evaluate(() => ({
      // в обычном режиме заголовок только у «Ещё» (nav-group-label), в редакторе — section-label у каждой группы
      groups: [...document.querySelectorAll("aside [data-testid=nav-group-label], aside .section-label")].map((e) => e.textContent.trim()),
      items: [...document.querySelectorAll("aside li a span[data-testid=nav-item-label]")].map((e) => e.textContent.trim())
    }));
  const edited = await navState();
  // клавиатура: «Обзор» на позицию вниз; мышь: «Снабжение» вставлен перед «Обзором» (в точку ручки)
  check("меню: группа переименована, пункты перемещены клавиатурой и мышью", edited.groups.includes("Заказчики") && edited.items.slice(0, 4).join(",") === "Диалоги,Снабжение,Обзор,CRM", JSON.stringify({ groups: edited.groups, items: edited.items.slice(0, 5) }));
  check("меню: «Снабжение» перенесён в главную группу (до «Обучения» из «Ещё»)", edited.items.indexOf("Снабжение") < edited.items.indexOf("Обучение"), JSON.stringify({ items: edited.items }));
  await page.reload({ waitUntil: "networkidle" });
  const afterReload = await navState();
  check("меню: порядок и названия сохранились после перезагрузки", afterReload.groups.includes("Заказчики") && afterReload.items.slice(0, 4).join(",") === "Диалоги,Снабжение,Обзор,CRM", JSON.stringify({ groups: afterReload.groups, items: afterReload.items.slice(0, 5) }));
  // «Сбросить» с подтверждением возвращает исходное состояние
  await page.locator("[data-testid=topbar-avatar]").click();
  await page.locator("[data-testid=nav-personal-edit-menu]").click();
  await page.getByRole("button", { name: "Сбросить", exact: true }).click();
  await page.getByRole("button", { name: "Сбросить" }).last().click();
  await page.getByRole("button", { name: "Готово", exact: true }).click();
  const reset = await navState();
  check("меню: «Сбросить» возвращает исходное состояние", reset.groups.includes("Ещё") && !reset.groups.includes("Заказчики") && reset.items.slice(0, 4).join(",") === "Обзор,Диалоги,CRM,Задачи", JSON.stringify({ groups: reset.groups, items: reset.items.slice(0, 4) }));

  // ---------- п.1.5: единый профильный вход в верхней правой части шапки
  await go("overview");
  const sidebarIdentity = await page.locator("[data-testid=nav-profile]").evaluate((el) => ({
    visible: el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().height > 0,
    interactive: !!el.querySelector("button, a, [tabindex]:not([tabindex='-1'])"),
    text: el.textContent.replace(/\s+/g, " ").trim()
  }));
  check("профиль сайдбара: identity-информация остаётся видимой, но не дублирует интерактивное меню",
    sidebarIdentity.visible && !sidebarIdentity.interactive && sidebarIdentity.text.length > 0, JSON.stringify(sidebarIdentity));
  check("профиль: один интерактивный триггер расположен в Topbar",
    (await page.locator("[data-testid=topbar-avatar]").count()) === 1 && (await page.locator("[data-testid=nav-avatar-menu]").count()) === 0);
  const profileTrigger = page.locator("[data-testid=topbar-avatar]");
  await profileTrigger.click();
  await page.locator("[data-testid=nav-personal-help]").waitFor({ state: "visible", timeout: 5000 });
  const profileMenuText = (await page.locator("[role=menu]").innerText()).replace(/\s+/g, " ");
  const profileClock = (await page.locator("[role=menu] [aria-label='Местное время']").count()) === 1;
  const triggerBox = await profileTrigger.boundingBox();
  const menuBox = await page.getByRole("menu").boundingBox();
  check("профиль: меню раскрывается под правым верхним триггером без выхода за viewport",
    !!triggerBox && !!menuBox && menuBox.y >= triggerBox.y + triggerBox.height - 2 && menuBox.x + menuBox.width <= 1440,
    JSON.stringify({ triggerBox, menuBox }));
  check("профиль: меню содержит часы, настройки, справку, тему, настройку меню и выход",
    profileClock && /Настройки/.test(profileMenuText) && /Справка/.test(profileMenuText) && /Тема оформления/.test(profileMenuText) && /Настроить меню/.test(profileMenuText) && /Выйти/.test(profileMenuText),
    profileMenuText.slice(0, 160));
  await page.keyboard.press("Escape");
  check("профиль: Escape закрывает меню и оставляет единственный overlay закрытым", (await page.locator("[role=menu]").count()) === 0);
  // П.2.1 этапа 13: число непрочитанных — бейджем на колокольчике (цифра, нейтральный;
  // есть срочные непрочитанные — цвет «опасность»), до 9 — число, дальше «9+»
  const badge = await page.evaluate(() => {
    const el = document.querySelector("[data-testid=bell-badge]");
    if (!el) return null;
    return { text: el.textContent, urgent: el.getAttribute("data-urgent"), bg: getComputedStyle(el).backgroundColor };
  });
  check("п.2.1 этапа 13: на колокольчике бейдж с числом непрочитанных (1–9 — число, больше — «9+»)", badge !== null && (/^\d$/.test(badge.text) || badge.text === "9+"), JSON.stringify(badge));
  check("п.2.1 этапа 13: без срочных непрочитанных бейдж нейтральный, с срочными — цвет «опасность»", badge !== null && (badge.urgent === "true" ? badge.bg === "rgb(179, 38, 30)" : badge.bg !== "rgb(179, 38, 30)"));
  await page.locator("[data-testid=channels-dot]").click();
  await page.waitForSelector("[data-testid=channels-panel]");
  check("п.1.3: открытие состояния каналов закрыло колокольчик — один оверлей", (await page.locator("[data-testid=bell-panel]").count()) === 0 && (await page.locator("[data-testid=channels-panel]").count()) === 1);
  check("п.1.2: поповер состояния каналов — список каналов + «Агенты» + ссылка на интеграции", (await page.locator("[data-testid=channels-row]").count()) === 4 && (await page.locator("[data-testid=channels-agents]").count()) === 1 && (await page.locator("[data-testid=channels-open-integrations]").count()) === 1);
  // П.2.2 этапа 13: у точки статуса подсказка «Состояние каналов» при наведении и aria-label;
  // короткие статусы строк согласованы со статусами интеграций
  check("п.2.2 этапа 13: у точки статуса каналов title и aria-label «Состояние каналов»", (await page.locator("[data-testid=channels-dot]").getAttribute("title")) === "Состояние каналов" && (await page.locator("[data-testid=channels-dot]").getAttribute("aria-label")) === "Состояние каналов");
  const rowStates = await page.evaluate(() => [...document.querySelectorAll("[data-testid=channels-row]")].map((r) => r.textContent));
  check("п.2.2 этапа 13: статусы каналов в поповере — из словаря «Не настроено»/«Подключено»/«Ошибка»/«Нет данных»", rowStates.length === 4 && rowStates.every((t) => /Не настроено|Подключено|Ошибка|Нет данных/.test(t)), JSON.stringify(rowStates));
  await page.keyboard.press("Escape");
  check("п.1.3: Escape закрывает оверлей шапки", (await page.locator("[data-testid=channels-panel]").count()) === 0);

  // ---------- мобильный drawer
  await page.setViewportSize({ width: 375, height: 800 }); await go("overview");
  check("мобильный: сайдбар скрыт, есть кнопка меню", (await page.evaluate(() => getComputedStyle(document.querySelector("aside")).display)) === "none" && (await page.getByRole("button", { name: "Открыть меню" }).isVisible()));
  await page.getByRole("button", { name: "Открыть меню" }).click(); await page.waitForSelector("[role=dialog] nav");
  await page.getByRole("link", { name: "Каналы и интеграции" }).click(); await page.waitForURL("**/integrations");
  check("мобильный: пункт меню ведёт в раздел и закрывает drawer", (await page.locator("[role=dialog]").count()) === 0);
  await page.getByRole("button", { name: "Открыть меню" }).click(); await page.waitForSelector("[role=dialog]"); await page.keyboard.press("Escape");
  check("мобильный: Esc закрывает drawer; overflow нет", (await page.locator("[role=dialog]").count()) === 0 && (await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)));

  // ---------- этап 8 «Тёплой редакции»: нижняя панель навигации (<lg): 5 пунктов, Меню открывает drawer
  await go("overview");
  const tabLabels = await page.locator("[data-testid=mobile-tabbar]").innerText();
  check("мобильный: нижняя панель — 5 пунктов (Обзор, Диалоги, CRM, Задачи, Меню)", (await page.locator("[data-testid=mobile-tabbar] a, [data-testid=mobile-tabbar] button").count()) === 5 && /Обзор/.test(tabLabels) && /Диалоги/.test(tabLabels) && /CRM/.test(tabLabels) && /Задачи/.test(tabLabels) && /Меню/.test(tabLabels));
  check("мобильный: активный раздел «Обзор» помечен aria-current=true на панели", (await page.locator("[data-testid=tabbar-overview]").getAttribute("aria-current")) === "true");
  const tabbarH = await page.locator("[data-testid=mobile-tabbar]").evaluate((el) => el.getBoundingClientRect().height);
  check("мобильный: высота панели 56px, пункт ≥44px по касанию", tabbarH === 56 && (await page.locator("[data-testid=tabbar-crm]").evaluate((el) => el.getBoundingClientRect().height)) >= 44);
  await page.locator("[data-testid=tabbar-dialogs]").click(); await page.waitForURL("**/dialogs");
  check("мобильный: «Диалоги» на панели ведёт в раздел и становится активной", page.url().endsWith("/dialogs") && (await page.locator("[data-testid=tabbar-dialogs]").getAttribute("aria-current")) === "true" && !(await page.locator("[data-testid=tabbar-overview]").getAttribute("aria-current")));
  await page.locator("[data-testid=tabbar-menu]").click(); await page.waitForSelector("[role=dialog] nav");
  check("мобильный: «Меню» на панели открывает drawer с полным меню", (await page.locator("[role=dialog] nav").count()) === 1);
  await page.keyboard.press("Escape"); await page.waitForFunction(() => !document.querySelector("[role=dialog]"));
  await page.setViewportSize({ width: 1440, height: 900 }); await go("overview");
  check("десктоп: нижняя панель скрыта (lg:)", !(await page.locator("[data-testid=mobile-tabbar]").isVisible()));
  await page.setViewportSize({ width: 768, height: 900 }); await go("crm");
  check("планшет 768: нет overflow", await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));

  // ---------- контраст AA на всех разделах, в обеих темах, плюс палитра и drawer
  await page.setViewportSize({ width: 1440, height: 900 });
  const bad = {};
  const waitForVisualTransitions = async () => page.evaluate(async () => {
    const running = document.getAnimations().filter((animation) =>
      animation.playState === "running" && animation.effect?.getTiming().iterations !== Infinity
    );
    await Promise.all(running.map((animation) => animation.finished.catch(() => undefined)));
  });
  for (const theme of ["light", "dark"]) {
    await setTheme(theme);
    await waitForVisualTransitions();
    for (const r of ROUTES) {
      await go(r);
      await waitForVisualTransitions();
      Object.assign(bad, Object.fromEntries(Object.entries(await page.evaluate(contrastProbe)).map(([k, v]) => [theme + " /" + r + " " + k, v])));
    }
    await go("overview"); await page.keyboard.press("Control+k"); await page.waitForSelector("[role=dialog]");
    await waitForVisualTransitions();
    Object.assign(bad, Object.fromEntries(Object.entries(await page.evaluate(contrastProbe)).map(([k, v]) => [theme + " palette " + k, v]))); await page.keyboard.press("Escape");
  }
  check("контраст WCAG AA: нарушений нет во всех разделах и оверлеях" + (Object.keys(bad).length ? "\n     " + Object.entries(bad).slice(0, 5).map(([k, v]) => `${v.ratio} ${k}`).join("\n     ") : ""), Object.keys(bad).length === 0);

  check("консоль: нет ошибок и предупреждений (в т.ч. hydration)" + (problems.length ? " [" + problems.slice(0, 3).join(" | ") + "]" : ""), problems.length === 0);
  await browser.close();
}

let code = 1;
try { await main(); code = results.every((r) => r.ok) ? 0 : 1; } catch (e) { console.error("e2e: сбой", e); }
if (server) stopServer(server);
console.log(code === 0 ? `\nE2E: все проверки пройдены (${results.length})` : "\nE2E: есть провалы");
process.exit(code);
