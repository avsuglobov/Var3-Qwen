/* a11y.check.mjs — финальный a11y-аудит (этап 5): axe-core (WCAG 2.0/2.1/2.2 A+AA) на всех разделах в обеих темах,
   оверлеи (⌘K-палитра, меню темы, мобильный drawer), поведенческие проверки prefers-reduced-motion
   (переходы и анимации реально погашены, зерно скрыто).
   Запуск: npm run e2e:a11y  (после npm run build; BASE_URL — чтобы использовать свой сервер). */
import { createRequire } from "node:module";
import { BASE, launch, reporter, startServer, stopServer, waitReady } from "./lib/harness.mjs";
import { provisionA11yTenant, resetA11yFixture } from "./lib/audit-fixture.mjs";

const require = createRequire(import.meta.url);
const AXE = require.resolve("axe-core/axe.min.js");

const ROUTES = ["overview", "agents", "agents/ag-rop", "dialogs", "crm?lead=LD-1042", "crm", "leads", "docs", "calendar", "tasks", "storage", "team", "supply", "training", "analytics", "integrations", "settings", "help"];
const AXE_TAGS = { runOnly: { type: "tag", values: ["wcag2a", "wcag21a", "wcag2aa", "wcag21aa", "wcag22aa"] } };

const { check, done } = reporter();
let server = null;

async function main() {
  if (process.env.BASE_URL) {
    throw new Error("a11y E2E fixture requires the isolated local audit server; unset BASE_URL");
  }
  await resetA11yFixture();
  server = await startServer();
  try {
    await waitReady();
    // Recreate the same approved Tenant/Workspace fixture used by the full audit phases.
    // The protected demo endpoint must never be called without an admin session cookie.
    const browserCookies = await provisionA11yTenant(BASE);
    const browser = await launch();
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.addCookies(browserCookies.map((cookie) => {
      const separator = cookie.indexOf("=");
      if (separator <= 0) throw new Error("a11y fixture returned an invalid browser cookie");
      return { name: cookie.slice(0, separator), value: cookie.slice(separator + 1), url: BASE };
    }));
    const page = await ctx.newPage();

  // Stable, privacy-safe API fixtures exercise the keyboard regions even when the demo
  // workspace has no real CSAT ratings or LLM calls. No provider/network call is made.
  await page.route("**/api/analytics/csat", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({
      requests: 1, rated: 1, avgScore: 5, positivePercent: 100,
      groups: [{ label: "A11y fixture agent", requests: 1, rated: 1, avgScore: 5, positivePercent: 100 }]
    })
  }));
  await page.route("**/api/ai/traces", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({
      traces: [{
        id: "ui-a11y-trace-fixture", ts: Date.now(), agentId: null, conversationId: null,
        provider: "fixture", model: "fixture", fallback: false, sourceIds: [], webSearch: false,
        promptTokens: 1, completionTokens: 1, totalTokens: 2, latencyMs: 1, status: "success"
      }],
      usageToday: { date: new Date().toISOString().slice(0, 10), requests: 1, promptTokens: 1, completionTokens: 1, totalTokens: 2 },
      limits: { maxRequestsPerDay: 500, maxTokensPerDay: 500000 }
    })
  }));

  const go = async (route) => { await page.goto(`${BASE}/${route}`, { waitUntil: "networkidle" }); await page.waitForTimeout(250); };

  // Regression: audited horizontal data surfaces must expose named keyboard-focusable regions.
  const checkHorizontalRegion = async (selector, label, parent = false) => {
    const target = page.locator(selector).first();
    const region = parent ? target.locator("xpath=..") : target;
    if (!(await region.count())) {
      check(label + ": область присутствует", false, selector);
      return;
    }
    const state = await region.evaluate((el) => ({
      role: el.getAttribute("role"),
      name: el.getAttribute("aria-label")?.trim() ?? "",
      tabIndex: el.tabIndex,
      scrollable: el.scrollWidth > el.clientWidth
    }));
    check(label + ": именованная область доступна клавиатурному фокусу",
      state.role === "region" && state.name.length > 0 && state.tabIndex === 0 && state.scrollable,
      JSON.stringify(state));
  };

  const setTheme = async (t) => { await page.emulateMedia({ colorScheme: t }); };
  // у приложения тема хранится в куке-предпочтении (next-themes) — задаём класс напрямую для скана
  const forceTheme = (t) => page.evaluate((tt) => { localStorage.setItem("aiws-theme", tt); document.documentElement.classList.toggle("dark", tt === "dark"); }, t);
  const axeScan = async () => {
    await page.addScriptTag({ path: AXE });
    return page.evaluate(async (tags) => {
      const r = await window.axe.run(document, tags);
      return r.violations.map((v) => ({ id: v.id, impact: v.impact, n: v.nodes.length, sample: v.nodes.slice(0, 2).map((x) => x.target.join(" ") + " — " + x.failureSummary.split("\n")[0]) }));
    }, AXE_TAGS);
  };

  // Fail before collecting any axe coverage if the browser did not receive the fixture session.
  await go("overview");
  if (await page.locator('[data-testid="auth-gate"]').count()) {
    throw new Error("a11y fixture session was not applied: AuthGate is still visible; refusing to scan the login screen as the application");
  }
  await page.getByTestId("command-palette-trigger").waitFor({ state: "visible", timeout: 10000 });

  // Guest auth gate uses the same touch-target contract for login and first-run bootstrap forms.
  const guestCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const guestPage = await guestCtx.newPage();
  await guestPage.goto(`${BASE}/overview`, { waitUntil: "networkidle" });
  await guestPage.locator('[data-testid="auth-gate"]').waitFor({ state: "visible", timeout: 10000 });
  const guestAuthTargets = await guestPage.locator('[data-testid="auth-login"], [data-testid="auth-password"], [data-testid="auth-submit"]').evaluateAll((els) => els.map((el) => {
    const rect = el.getBoundingClientRect();
    return { id: el.getAttribute("data-testid"), height: Math.round(rect.height), name: el.getAttribute("aria-label") || el.innerText?.trim() || el.getAttribute("placeholder") || "" };
  }));
  check("auth gate: поля входа и submit ≥44px, имеют доступные имена", guestAuthTargets.length === 3 &&
    guestAuthTargets.every((item) => item.height >= 44 && item.name.length > 0), JSON.stringify(guestAuthTargets));
  await guestCtx.close();

  // ---------- axe: все разделы × обе темы
  const bad = {};
  for (const theme of ["light", "dark"]) {
    await setTheme(theme); await go("overview"); await forceTheme(theme); await go("overview");
    for (const r of ROUTES) {
      await go(r);
      const v = await axeScan();
      for (const x of v) bad[`${theme} /${r} ${x.id}×${x.n}`] = `${x.impact || "-"}: ${x.sample.join(" | ")}`;
    }
  }
  check("axe WCAG 2.1 A/AA: нарушений нет — 18 маршрутов × 2 темы" + (Object.keys(bad).length ? "\n     " + Object.entries(bad).slice(0, 6).map(([k, v]) => `${k} → ${v}`).join("\n     ") : ""), Object.keys(bad).length === 0);

  // Tenant-mode CRM webhook UI CRUD: exercise the actual Workspace-scoped card and API,
  // not only the HTTP acceptance script. The isolated fixture has an approved Tenant/Workspace.
  await go("integrations?tab=crm-cal");
  const crmCard = page.getByTestId("crm-card");
  await crmCard.waitFor({ state: "visible", timeout: 10000 });
  await page.getByTestId("crm-webhook-url").fill("https://org.bitrix24.ru/rest/1/ui-audit-token");
  await page.getByTestId("crm-trigger-mode").selectOption("manual");
  await page.getByTestId("crm-save").click();
  await page.getByTestId("crm-feedback").filter({ hasText: "Конфигурация CRM сохранена" }).waitFor({ state: "visible", timeout: 10000 });
  const crmRead = await page.evaluate(async () => {
    const response = await fetch("/api/crm/config");
    const body = await response.json();
    return { status: response.status, provider: body.crm?.provider, triggerMode: body.crm?.triggerMode,
      maskOnly: typeof body.crm?.webhookUrlMask === "string" && !JSON.stringify(body).includes("ui-audit-token") };
  });
  check("Tenant UI CRUD: созданный webhook читается в активном Workspace только в виде маски",
    crmRead.status === 200 && crmRead.provider === "bitrix24" && crmRead.triggerMode === "manual" && crmRead.maskOnly,
    JSON.stringify(crmRead));
  await page.getByTestId("crm-delete").click();
  await page.getByTestId("crm-feedback").filter({ hasText: "Конфигурация CRM удалена" }).waitFor({ state: "visible", timeout: 10000 });
  const crmDeleted = await page.evaluate(async () => {
    const response = await fetch("/api/crm/config");
    const body = await response.json();
    return { status: response.status, crm: body.crm };
  });
  check("Tenant UI CRUD: удаление убирает webhook из активного Workspace без затрагивания API-сессии",
    crmDeleted.status === 200 && crmDeleted.crm === null, JSON.stringify(crmDeleted));

  // ---------- axe: оверлеи (палитра ⌘K в тёмной, меню темы и мобильный drawer в светлой)
  const ovBad = {};
  await setTheme("dark"); await go("overview");
  // Сначала проверяем само содержимое палитры через видимый триггер:
  // это отделяет доступность overlay от работы глобального keyboard listener.
  // Topbar's command-search button is the only header button containing
  // the visible keyboard hint; avoid coupling this test to localized aria-label text.
  const paletteTrigger = page.getByTestId("command-palette-trigger");
  await paletteTrigger.waitFor({ state: "visible", timeout: 10000 });
  const paletteTriggerName = await paletteTrigger.getAttribute("aria-label");
  check("командная палитра: триггер имеет доступное имя", Boolean(paletteTriggerName && /палитру команд/i.test(paletteTriggerName)), paletteTriggerName || "aria-label отсутствует");
  await paletteTrigger.click();
  const paletteDialog = page.getByRole("dialog");
  await paletteDialog.waitFor({ state: "visible" });
  for (const x of await axeScan()) ovBad[`палитра ${x.id}×${x.n}`] = `${x.impact || "-"}: ${x.sample.join(" | ")}`;
  await page.keyboard.press("Escape");
  await paletteDialog.waitFor({ state: "hidden" });
  // Отдельно проверяем горячую клавишу с фокусом страницы, чтобы сбой
  // shortcut не маскировался проверкой самого Dialog/axe.
  await page.locator("body").click({ position: { x: 8, y: 8 } });
  await page.keyboard.press("Control+k");
  let shortcutOpened = false;
  try {
    await paletteDialog.waitFor({ state: "visible", timeout: 5000 });
    shortcutOpened = true;
  } catch {
    shortcutOpened = false;
  }
  check("командная палитра: Ctrl+K открывает диалог", shortcutOpened);
  if (shortcutOpened) {
    await page.keyboard.press("Escape");
    await paletteDialog.waitFor({ state: "hidden" });
  }
  await setTheme("light"); await go("overview");
  // тема — в личном меню аватара (этап 3); сканируем само меню темы
  await page.locator("[data-testid=topbar-avatar]").click();
  await page.waitForSelector("[role=menu]");
  check("inert-фон: при открытом меню корень приложения inert (дублируем aria-hidden Radix)", await page.evaluate(() => document.querySelector("[data-app-root]").inert === true));
  for (const x of await axeScan()) ovBad[`меню темы ${x.id}×${x.n}`] = `${x.impact || "-"}: ${x.sample.join(" | ")}`;
  await page.keyboard.press("Escape");
  check("inert-фон: после закрытия меню корень снова интерактивен", await page.evaluate(() => document.querySelector("[data-app-root]").inert === false));
  await page.setViewportSize({ width: 375, height: 800 });
  await page.getByRole("button", { name: "Открыть меню" }).click();
  await page.waitForSelector("[role=dialog] nav");
  for (const x of await axeScan()) ovBad[`drawer ${x.id}×${x.n}`] = `${x.impact || "-"}: ${x.sample.join(" | ")}`;
  await page.setViewportSize({ width: 1440, height: 900 });
  check("axe WCAG 2.1 A/AA: оверлеи без нарушений (⌘K, меню темы, мобильный drawer)" + (Object.keys(ovBad).length ? "\n     " + Object.entries(ovBad).slice(0, 6).map(([k, v]) => `${k} → ${v}`).join("\n     ") : ""), Object.keys(ovBad).length === 0);

  // ---------- keyboard and accessible-name regression checks for create dialogs
  const verifyCreateDialog = async (route, triggerId, title) => {
    await go(route);
    const trigger = page.locator(`[data-testid="${triggerId}"]`);
    await trigger.waitFor({ state: "visible" });
    await trigger.click();
    const dialog = page.getByRole("dialog", { name: title });
    await dialog.waitFor({ state: "visible" });
    const semantics = await dialog.evaluate((el) => {
      const labelledBy = el.getAttribute("aria-labelledby");
      const describedBy = el.getAttribute("aria-describedby");
      return {
        modal: el.getAttribute("aria-modal") === "true",
        named: !!labelledBy && !!document.getElementById(labelledBy)?.textContent?.trim(),
        described: !!describedBy && !!document.getElementById(describedBy)?.textContent?.trim(),
        focusInside: el.contains(document.activeElement),
        scrimVisible: (() => {
          const scrim = [...document.querySelectorAll('[data-state="open"][class*="bg-scrim"]')].find((node) => {
            const r = node.getBoundingClientRect();
            return r.width >= window.innerWidth && r.height >= window.innerHeight;
          });
          return !!scrim && getComputedStyle(scrim).backgroundColor !== "rgba(0, 0, 0, 0)";
        })()
      };
    });
    check(`dialog «${title}»: modal semantics, accessible title/description and initial focus`,
      semantics.modal && semantics.named && semantics.described && semantics.focusInside && semantics.scrimVisible, JSON.stringify(semantics));
    let tabContained = true;
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press("Tab");
      tabContained = tabContained && await dialog.evaluate((el) => el.contains(document.activeElement));
    }
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press("Shift+Tab");
      tabContained = tabContained && await dialog.evaluate((el) => el.contains(document.activeElement));
    }
    check(`dialog «${title}»: Tab и Shift+Tab удерживают фокус внутри`, tabContained);
    const overlayViolations = await axeScan();
    const unexpected = overlayViolations.filter((v) => !["landmark-one-main", "page-has-heading-one"].includes(v.id));
    check(`dialog «${title}»: нет дополнительных axe-нарушений в overlay-контексте`, unexpected.length === 0,
      unexpected.map((v) => v.id + "×" + v.n).join(", "));
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    // Возврат фокуса на триггер — штатное поведение Radix, но асинхронное: FocusScope
    // восстанавливает фокус в setTimeout после размонтирования содержимого. Мгновенный
    // замер здесь гонится с этим таймером (run 51738078242 — «Создать документ»).
    // Опрашиваем до попадания фокуса на триггер с ограниченным бюджетом; не вернулся — FAIL.
    let restored = false;
    try {
      await page.waitForFunction((selector) => {
        const target = document.querySelector(selector);
        return !!target && document.activeElement === target;
      }, `[data-testid="${triggerId}"]`, { timeout: 2500 });
      restored = true;
    } catch { restored = false; }
    check(`dialog «${title}»: Escape закрывает окно и возвращает фокус на триггер`, restored);
  };

  await verifyCreateDialog("crm", "crm-new-lead-btn", "Создать лид");
  await verifyCreateDialog("docs", "docs-create-btn", "Создать документ");
  await verifyCreateDialog("training", "training-new-btn", "Создать курс");
  await verifyCreateDialog("tasks", "tasks-create-btn", "Новая задача");

  // ---------- dropdown keyboard behavior: Escape, roving focus and trigger restoration
  await go("overview");
  const createTrigger = page.locator('[data-testid="nav-create"]');
  await createTrigger.click();
  const createMenu = page.getByRole("menu").first();
  await createMenu.waitFor({ state: "visible" });
  const createMenuFocus = await createMenu.evaluate((el) => el.contains(document.activeElement));
  check("меню «Создать»: фокус переходит внутрь меню", createMenuFocus);
  const createMenuTargets = await createMenu.locator('[role="menuitem"], [role="menuitemradio"]').evaluateAll((els) => els.map((el) => {
    const rect = el.getBoundingClientRect();
    return { role: el.getAttribute("role"), name: (el.innerText || el.getAttribute("aria-label") || "").trim(), height: Math.round(rect.height) };
  }));
  check("меню «Создать»: пункты ≥44px и имеют доступные имена/роли", createMenuTargets.length === 4 &&
    createMenuTargets.every((item) => item.role === "menuitem" && item.name.length > 0 && item.height >= 44), JSON.stringify(createMenuTargets));
  await page.keyboard.press("ArrowDown");
  const createArrowFocus = await page.evaluate(() => ({ role: document.activeElement?.getAttribute("role"), name: (document.activeElement?.textContent || "").trim() }));
  check("меню «Создать»: ArrowDown перемещает клавиатурный фокус по menuitem", createArrowFocus.role === "menuitem" && createArrowFocus.name.length > 0, JSON.stringify(createArrowFocus));
  const createMenuAxe = await axeScan();
  const createMenuUnexpected = createMenuAxe.filter((v) => !["landmark-one-main", "page-has-heading-one"].includes(v.id));
  check("меню «Создать»: нет дополнительных axe-нарушений в overlay-контексте", createMenuUnexpected.length === 0,
    createMenuUnexpected.map((v) => v.id + "×" + v.n).join(", "));
  await page.keyboard.press("Escape");
  // Фокус возвращается на триггер асинхронно (Radix FocusScope, setTimeout после
  // размонтирования) — ждём закрытия меню и опрашиваем фокус с ограниченным бюджетом,
  // а не снимаем мгновенное состояние (мгновенный замер проигрывал гонку, run 51738078242).
  let createMenuRestored = false;
  try {
    await page.waitForFunction(() => document.activeElement === document.querySelector('[data-testid="nav-create"]'), null, { timeout: 2500 });
    createMenuRestored = true;
  } catch { createMenuRestored = false; }
  check("меню «Создать»: Escape возвращает фокус на триггер", createMenuRestored);

  const profileTrigger = page.locator('[data-testid="topbar-avatar"]');
  await profileTrigger.click();
  const profileMenu = page.getByRole("menu").first();
  await profileMenu.waitFor({ state: "visible" });
  const profileMenuFocus = await profileMenu.evaluate((el) => el.contains(document.activeElement));
  check("личное меню: фокус переходит внутрь меню", profileMenuFocus);
  const profileMenuTargets = await profileMenu.locator('[role="menuitem"], [role="menuitemradio"]').evaluateAll((els) => els.map((el) => {
    const rect = el.getBoundingClientRect();
    return { role: el.getAttribute("role"), name: (el.innerText || el.getAttribute("aria-label") || "").trim(), height: Math.round(rect.height) };
  }));
  check("личное меню: пункты и radio-опции ≥44px, имеют доступные имена/роли", profileMenuTargets.length >= 5 &&
    profileMenuTargets.every((item) => item.name.length > 0 && item.height >= 44), JSON.stringify(profileMenuTargets));
  await page.keyboard.press("ArrowDown");
  const profileArrowFocus = await page.evaluate(() => ({ role: document.activeElement?.getAttribute("role"), name: (document.activeElement?.textContent || "").trim() }));
  check("личное меню: ArrowDown перемещает клавиатурный фокус по пунктам меню", ["menuitem","menuitemradio"].includes(profileArrowFocus.role) && profileArrowFocus.name.length > 0, JSON.stringify(profileArrowFocus));
  const profileTriggerBox = await profileTrigger.boundingBox();
  const profileMenuBox = await profileMenu.boundingBox();
  check("личное меню: позиционирование под верхним правым триггером",
    !!profileTriggerBox && !!profileMenuBox && profileMenuBox.y >= profileTriggerBox.y + profileTriggerBox.height - 2 && profileMenuBox.x + profileMenuBox.width <= 1440,
    JSON.stringify({ profileTriggerBox, profileMenuBox }));
  const profileMenuAxe = await axeScan();
  const profileMenuUnexpected = profileMenuAxe.filter((v) => !["landmark-one-main", "page-has-heading-one"].includes(v.id));
  check("личное меню: нет дополнительных axe-нарушений в overlay-контексте", profileMenuUnexpected.length === 0,
    profileMenuUnexpected.map((v) => v.id + "×" + v.n).join(", "));
  await page.keyboard.press("Escape");
  // Аналогично меню «Создать»: асинхронный возврат фокуса — ждём детерминированно.
  let profileMenuRestored = false;
  try {
    await page.waitForFunction(() => document.activeElement === document.querySelector('[data-testid="topbar-avatar"]'), null, { timeout: 2500 });
    profileMenuRestored = true;
  } catch { profileMenuRestored = false; }
  check("личное меню: Escape возвращает фокус на триггер", profileMenuRestored);

  // ---------- skip-link and keyboard access to horizontal regions
  await page.setViewportSize({ width: 1440, height: 900 });
  await go("overview");
  await page.keyboard.press("Tab");
  const skipLink = page.locator("a.skip-link");
  const skipState = await skipLink.evaluate((el) => ({
    focused: document.activeElement === el,
    visible: el.getBoundingClientRect().top >= 0
  }));
  check("skip-link: первый Tab фокусирует видимую ссылку перехода к содержимому",
    skipState.focused && skipState.visible, JSON.stringify(skipState));
  await page.keyboard.press("Enter");
  const mainFocused = await page.locator("main#main").evaluate((el) => document.activeElement === el);
  check("skip-link: Enter переводит фокус на main", mainFocused);

  await go("analytics");
  await page.setViewportSize({ width: 390, height: 844 });
  const reviewRegion = page.getByRole("region", { name: "Разбор диалогов: горизонтальная таблица" });
  const reviewRegionCount = await reviewRegion.count();
  if (reviewRegionCount) {
    await reviewRegion.focus();
    const before = await reviewRegion.evaluate((el) => el.scrollLeft);
    await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(100);
    const regionState = await reviewRegion.evaluate((el, start) => ({
      focused: document.activeElement === el,
      named: !!el.getAttribute("aria-label"),
      scrollable: el.scrollWidth > el.clientWidth,
      moved: el.scrollLeft > start
    }), before);
    check("Analytics: горизонтальная область именована и доступна клавиатурному фокусу",
      regionState.focused && regionState.named, JSON.stringify(regionState));
    if (regionState.scrollable) check("Analytics: ArrowRight прокручивает горизонтальную область", regionState.moved, JSON.stringify(regionState));
  } else {
    check("Analytics: область горизонтальной таблицы присутствует", false);
  }
  if (await page.locator('[data-testid="analytics-csat-groups-wrap"]').count()) {
    await checkHorizontalRegion('[data-testid="analytics-csat-groups-wrap"]', "Analytics CSAT table");
  } else {
    check("Analytics CSAT table: fixture must contain grouped ratings for keyboard-scroll regression", false,
      "missing analytics-csat-groups-wrap fixture");
  }

  // Regression: the AI-effectiveness agent table is a separate horizontal region.
  // Exercise its named keyboard-focusable wrapper at the audited 390px mobile width in both themes.
  for (const theme of ["light", "dark"]) {
    await setTheme(theme);
    await go("overview");
    await forceTheme(theme);
    await go("analytics");
    await page.setViewportSize({ width: 390, height: 844 });
    await checkHorizontalRegion('[data-testid="ai-eff-agents"]', `Analytics AI agents table (${theme})`, true);
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  await go("agents");
  const tracesRegion = page.locator('[data-testid="ai-traces-list"]');
  if (await tracesRegion.count()) {
    await tracesRegion.focus();
    const tracesState = await tracesRegion.evaluate((el) => ({
      focused: document.activeElement === el,
      named: !!el.getAttribute("aria-label"),
      tabIndex: el.tabIndex
    }));
    check("Agents: журнал трассировки доступен фокусу и имеет имя", tracesState.focused && tracesState.named && tracesState.tabIndex === 0, JSON.stringify(tracesState));
  } else {
    check("Agents traces: fixture must contain trace rows for keyboard-scroll regression", false,
      "missing ai-traces-list fixture rows");
  }

  // ---------- mobile safe-area and core interaction sizing
  await page.setViewportSize({ width: 390, height: 844 });
  await go("overview");
  const mobileChrome = await page.evaluate(() => {
    const nav = document.querySelector('[data-testid="mobile-tabbar"]');
    const main = document.querySelector("main");
    const content = main?.firstElementChild;
    const items = [...(nav?.querySelectorAll("a, button") ?? [])];
    const rects = items.map((el) => el.getBoundingClientRect());
    const navRect = nav?.getBoundingClientRect();
    const viewport = document.querySelector('meta[name="viewport"]')?.getAttribute("content") || "";
    return {
      visible: !!nav && getComputedStyle(nav).display !== "none",
      navHeight: navRect?.height ?? 0,
      minItemHeight: rects.length ? Math.min(...rects.map((r) => r.height)) : 0,
      contentBottomPadding: parseFloat(content ? getComputedStyle(content).paddingBottom : "0") || 0,
      viewportFit: /viewport-fit=cover/.test(viewport),
      channelsDotHeight: nav ? (document.querySelector('[data-testid="channels-dot"]')?.getBoundingClientRect().height ?? 0) : 0
    };
  });
  check("mobile tabbar: видима, высота не меньше 56px, все 5 целей не меньше 44px",
    mobileChrome.visible && mobileChrome.navHeight >= 56 && mobileChrome.minItemHeight >= 44 && mobileChrome.channelsDotHeight >= 44, JSON.stringify(mobileChrome));
  check("mobile safe-area: viewport-fit=cover и нижний отступ контента сохранены",
    mobileChrome.viewportFit && mobileChrome.contentBottomPadding >= 72, JSON.stringify(mobileChrome));

  // ---------- compact mobile search: visible icon trigger, full-width top-third palette and focus return
  const mobileSearchTrigger = page.getByTestId("command-palette-trigger-mobile");
  const mobileHeaderState = await page.locator("header.sticky").evaluate((el) => {
    const trigger = document.querySelector('[data-testid="command-palette-trigger-mobile"]');
    const desktop = document.querySelector('[data-testid="command-palette-trigger"]');
    const rect = trigger.getBoundingClientRect();
    return { width: el.clientWidth, scrollWidth: el.scrollWidth, mobileVisible: getComputedStyle(trigger).display !== "none", desktopVisible: getComputedStyle(desktop).display !== "none", searchWidth: rect.width, searchHeight: rect.height };
  });
  check("mobile header <480px: компактный поиск видим, desktop trigger скрыт, нет horizontal overflow",
    mobileHeaderState.mobileVisible && !mobileHeaderState.desktopVisible && mobileHeaderState.searchWidth >= 44 && mobileHeaderState.searchHeight >= 44 && mobileHeaderState.scrollWidth <= mobileHeaderState.width,
    JSON.stringify(mobileHeaderState));
  const skipLinkHeight = await page.locator(".skip-link").evaluate((el) => el.getBoundingClientRect().height);
  check("mobile skip link: keyboard target is at least 44px high", skipLinkHeight >= 44, String(skipLinkHeight));
  await mobileSearchTrigger.click();
  const mobilePalette = page.getByRole("dialog");
  await mobilePalette.waitFor({ state: "visible" });
  const mobilePaletteGeometry = await mobilePalette.evaluate((el) => {
    const rect = el.getBoundingClientRect();
    const input = el.querySelector("input");
    const list = el.querySelector("[cmdk-list]");
    const inputRect = input && input.getBoundingClientRect();
    const listRect = list && list.getBoundingClientRect();
    return { top: rect.top, left: rect.left, right: rect.right, width: rect.width, viewportWidth: window.innerWidth, viewportHeight: window.innerHeight, inputBeforeList: !!inputRect && !!listRect && inputRect.bottom <= listRect.top + 1 };
  });
  check("mobile search: palette spans viewport, centered horizontally in upper third, input precedes results",
    mobilePaletteGeometry.width >= mobilePaletteGeometry.viewportWidth - 40 &&
    mobilePaletteGeometry.left >= 0 && mobilePaletteGeometry.right <= mobilePaletteGeometry.viewportWidth &&
    Math.abs((mobilePaletteGeometry.left + mobilePaletteGeometry.right) / 2 - mobilePaletteGeometry.viewportWidth / 2) <= 2 &&
    mobilePaletteGeometry.top <= mobilePaletteGeometry.viewportHeight / 3 && mobilePaletteGeometry.inputBeforeList,
    JSON.stringify(mobilePaletteGeometry));
  await page.keyboard.press("Escape");
  await mobilePalette.waitFor({ state: "hidden" });
  // Radix FocusScope restores focus asynchronously after the portal unmounts.
  // Match the bounded polling used by the dialog/menu regressions above rather than
  // sampling document.activeElement in the same tick as the hidden-state transition.
  let mobileSearchFocusRestored = false;
  for (let i = 0; i < 20 && !mobileSearchFocusRestored; i++) {
    mobileSearchFocusRestored = await mobileSearchTrigger.evaluate((el) => document.activeElement === el);
    if (!mobileSearchFocusRestored) await page.waitForTimeout(50);
  }
  check("mobile search: Escape closes palette and restores focus to compact trigger", mobileSearchFocusRestored);

  // ---------- mobile form controls: action, text input and select/combobox targets >=44px
  await go("tasks");
  const taskCreateTrigger = page.getByTestId("tasks-create-btn");
  await taskCreateTrigger.waitFor({ state: "visible" });
  const taskCreateHeight = await taskCreateTrigger.evaluate((el) => el.getBoundingClientRect().height);
  await taskCreateTrigger.click();
  const taskControlHeights = await page.evaluate(() => ({
    input: document.querySelector('[data-testid="tasks-new-title"]')?.getBoundingClientRect().height ?? 0,
    select: document.querySelector('[data-testid="tasks-new-priority"]')?.getBoundingClientRect().height ?? 0
  }));
  check("mobile task form: create button, text input and priority select are all at least 44px high",
    taskCreateHeight >= 44 && taskControlHeights.input >= 44 && taskControlHeights.select >= 44,
    JSON.stringify({ taskCreateHeight, ...taskControlHeights }));
  await page.keyboard.press("Escape");

  // ---------- mobile burger routes activate only the «Меню» tab
  await go("integrations");
  await page.locator('[data-testid="tabbar-menu"]').click();
  const drawerNavItem = page.locator('[role="dialog"] nav [data-testid="nav-item"]').first();
  await drawerNavItem.waitFor({ state: "visible" });
  const drawerTouchState = await page.evaluate(() => {
    const navItem = document.querySelector('[role="dialog"] nav [data-testid="nav-item"]');
    const company = document.querySelector('[data-testid="nav-workspaces"] .text-xs');
    return {
      navHeight: navItem?.getBoundingClientRect().height ?? 0,
      companyFontSize: company ? Number.parseFloat(getComputedStyle(company).fontSize) : 0
    };
  });
  check("mobile drawer: navigation target >=44px and Workspace metadata >=12px",
    drawerTouchState.navHeight >= 44 && drawerTouchState.companyFontSize >= 12,
    JSON.stringify(drawerTouchState));
  await page.keyboard.press("Escape");
  const menuRouteState = await page.locator('[data-testid="mobile-tabbar"]').evaluate((nav) => {
    const active = [...nav.querySelectorAll('[aria-current="true"]')];
    return { count: active.length, activeId: active[0]?.getAttribute("data-testid") ?? null };
  });
  check("mobile navigation: /integrations activates only «Меню»", menuRouteState.count === 1 && menuRouteState.activeId === "tabbar-menu", JSON.stringify(menuRouteState));
  await go("agents/ag-rop");
  const agentRouteState = await page.locator('[data-testid="mobile-tabbar"]').evaluate((nav) => {
    const active = [...nav.querySelectorAll('[aria-current="true"]')];
    return { count: active.length, activeId: active[0]?.getAttribute("data-testid") ?? null };
  });
  check("mobile navigation: /agents/* activates only «Меню»", agentRouteState.count === 1 && agentRouteState.activeId === "tabbar-menu", JSON.stringify(agentRouteState));
  await go("overview");
  check("mobile navigation: /overview restores the Overview active tab",
    (await page.locator('[data-testid="tabbar-overview"]').getAttribute("aria-current")) === "true" &&
    !(await page.locator('[data-testid="tabbar-menu"]').getAttribute("aria-current")));
  await page.getByTestId("topbar-avatar").click();
  const mobileProfileItemHeight = await page.getByTestId("nav-personal-help").evaluate((el) => el.getBoundingClientRect().height);
  check("mobile profile menu: actionable menu rows are at least 44px high", mobileProfileItemHeight >= 44, String(mobileProfileItemHeight));
  await page.keyboard.press("Escape");

  // ---------- section tabs: active deep-link stays visible inside its own horizontal scroller
  await go("crm?tab=docs");
  const sectionTabState = await page.evaluate(() => {
    const list = document.querySelector('[data-testid="section-tabs-list"]');
    const active = list?.querySelector('[aria-current="page"]');
    if (!list || !active) return { present: false };
    const listRect = list.getBoundingClientRect();
    const activeRect = active.getBoundingClientRect();
    return {
      present: true,
      activeId: active.getAttribute("data-tab-id"),
      activeVisible: activeRect.left >= listRect.left - 1 && activeRect.right <= listRect.right + 1,
      activeHeight: activeRect.height,
      containerScrollLeft: list.scrollLeft,
      pageScrollLeft: document.documentElement.scrollLeft,
      pageOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth
    };
  });
  check("section tabs: deep-linked active tab remains visible in the tab scroller without page-level horizontal scroll",
    sectionTabState.present && sectionTabState.activeId === "docs" && sectionTabState.activeVisible && sectionTabState.activeHeight >= 44 && sectionTabState.pageScrollLeft === 0 && !sectionTabState.pageOverflow,
    JSON.stringify(sectionTabState));

  // ---------- CRM Kanban horizontal scrolling remains keyboard reachable
  await go("crm");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Канбан", exact: true }).first().click().catch(() => {});
  const kanban = page.locator('[data-testid="crm-kanban"]');
  const kanbanSemantics = await kanban.evaluate((el) => ({
    named: el.getAttribute("role") === "region" && !!el.getAttribute("aria-label"),
    focusable: el.tabIndex === 0,
    scrollable: el.scrollWidth > el.clientWidth,
    viewTargets44: [...document.querySelectorAll('[data-testid="crm-view-switch"]')].every((button) => button.getBoundingClientRect().height >= 44)
  }));
  check("CRM Kanban: именованный region, доступен фокусу и имеет горизонтальную прокрутку",
    kanbanSemantics.named && kanbanSemantics.focusable && kanbanSemantics.scrollable && kanbanSemantics.viewTargets44, JSON.stringify(kanbanSemantics));

  await page.locator('[data-testid="crm-view-switch"][data-view="table"]').click();
  await checkHorizontalRegion('[data-testid="crm-table-wrap"]', "CRM table");
  await go("storage");
  await checkHorizontalRegion('[data-testid="storage-table"]', "Storage table", true);
  await go("supply");
  await checkHorizontalRegion('[data-testid="supply-requests"]', "Supply requests", true);
  await checkHorizontalRegion('[data-testid="supply-offers"]', "Supply offers", true);
  await go("tasks");
  await page.getByRole("button", { name: "Доска", exact: true }).click();
  await checkHorizontalRegion('[data-testid="tasks-board"]', "Tasks board");

  // Docs filter chips used to widen the 360px viewport by 14px; keep the group wrapping.
  await page.setViewportSize({ width: 360, height: 800 });
  await go("crm?tab=docs");
  const docsMobileLayout = await page.evaluate(() => {
    const filter = document.querySelector('[aria-label="Фильтр очереди"]');
    const style = filter ? getComputedStyle(filter) : null;
    return {
      documentWidth: document.documentElement.scrollWidth,
      viewportWidth: document.documentElement.clientWidth,
      filterPresent: !!filter,
      filterWrap: style?.flexWrap ?? null,
      filterWidth: filter?.scrollWidth ?? 0,
      filterClientWidth: filter?.clientWidth ?? 0
    };
  });
  check("Docs: фильтры очереди переносятся и не создают горизонтальный overflow на 360px",
    docsMobileLayout.filterPresent && docsMobileLayout.filterWrap === "wrap" &&
    docsMobileLayout.documentWidth <= docsMobileLayout.viewportWidth &&
    docsMobileLayout.filterWidth <= docsMobileLayout.filterClientWidth,
    JSON.stringify(docsMobileLayout));

  await go("settings?tab=channels");
  await page.locator('[data-testid="settings-mail-name"]').waitFor({ state: "visible" });
  const mailNameHeight = await page.locator('[data-testid="settings-mail-name"]').evaluate((el) => el.getBoundingClientRect().height);
  check("Settings: mobile text inputs meet the 44px touch target", mailNameHeight >= 44, String(mailNameHeight));
  const mailSecureTargets = await page.locator('[data-testid="settings-mail-imap-secure"], [data-testid="settings-mail-smtp-secure"]').evaluateAll((els) =>
    els.map((el) => {
      const rect = el.getBoundingClientRect();
      const labelRect = el.closest("label")?.getBoundingClientRect();
      return { width: rect.width, height: rect.height, labelHeight: labelRect?.height ?? 0, testId: el.getAttribute("data-testid") };
    })
  );
  check("Settings: IMAP/SMTP checkbox glyphs remain 24px and mobile label targets reach 44px",
    mailSecureTargets.length === 2 && mailSecureTargets.every((r) => r.width >= 24 && r.height >= 24 && r.labelHeight >= 44),
    JSON.stringify(mailSecureTargets));

  await go("settings?tab=security");
  const securityTargets = await page.locator(
    '[data-testid="totp-setup-start"], [data-testid="sessions-kill"], [data-testid="backups-create"], [data-testid="backups-download"], [data-testid="audit-export-csv"], [data-testid="audit-filter-action"], [data-testid="audit-filter-actor"], [data-testid="audit-filter-from"], [data-testid="audit-filter-to"]'
  ).evaluateAll((els) => els.map((el) => {
    const rect = el.getBoundingClientRect();
    return { id: el.getAttribute("data-testid"), width: Math.round(rect.width), height: Math.round(rect.height) };
  }));
  check("Security settings: visible TOTP/session/backup/audit controls meet 44px target",
    securityTargets.length >= 8 && securityTargets.every((item) => item.height >= 44),
    JSON.stringify(securityTargets));
  const securityRetryButtons = await page.getByRole("button", { name: "Повторить", exact: true }).evaluateAll((els) =>
    els.map((el) => Math.round(el.getBoundingClientRect().height))
  );
  if (securityRetryButtons.length) {
    check("Security settings: retry actions meet 44px target",
      securityRetryButtons.every((height) => height >= 44), JSON.stringify(securityRetryButtons));
  }
  const totpEnableField = page.locator('[data-testid="totp-enable-code"]');
  if (await totpEnableField.isVisible().catch(() => false)) {
    const totpEnableHeight = await totpEnableField.evaluate((el) => el.getBoundingClientRect().height);
    check("Security settings: TOTP confirmation input meets 44px target", totpEnableHeight >= 44, String(totpEnableHeight));
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  await go("settings?tab=billing");
  const billingTouchTargets = await page.locator(
    '[data-testid^="settings-tab-"], [data-testid="settings-tariff-select"], [data-testid="usage-warn"], [data-testid^="usage-policy-"], [data-testid="billing-payments-shopid"], [data-testid="billing-payments-secret"], [data-testid="billing-card-input"], [data-testid="billing-holder-input"], [data-testid="billing-base-input"], [data-testid="billing-amount-input"], [data-testid="billing-lead-select"], [data-testid="billing-purpose-input"], [data-testid="billing-save"], [data-testid="billing-create-submit"], [data-testid="billing-payments-save"], [data-testid="command-palette-trigger"], [data-testid="bell-button"], [data-testid="channels-dot"], [data-testid^="billing-qr-"], [data-testid^="billing-cancel-"]'
  ).evaluateAll((els) => els.filter((el) => {
    const rect = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";
  }).map((el) => {
    const rect = el.getBoundingClientRect();
    return { id: el.getAttribute("data-testid"), height: Math.round(rect.height) };
  }));
  check("Billing/settings shell: visible navigation, usage and billing controls meet 44px target",
    billingTouchTargets.length >= 20 && billingTouchTargets.every((item) => item.height >= 44),
    JSON.stringify(billingTouchTargets));
  const addWorkspaceButton = page.getByRole("button", { name: "Добавить Workspace", exact: true });
  if (await addWorkspaceButton.count()) {
    const addWorkspaceHeight = await addWorkspaceButton.first().evaluate((el) => el.getBoundingClientRect().height);
    check("Workspace switcher: «Добавить Workspace» has a 44px touch target", addWorkspaceHeight >= 44, String(addWorkspaceHeight));
  }
  const sidebarToggle = page.locator('button[aria-label="Свернуть меню"], button[aria-label="Развернуть меню"]');
  if (await sidebarToggle.count()) {
    const sidebarToggleHeight = await sidebarToggle.first().evaluate((el) => el.getBoundingClientRect().height);
    check("Desktop sidebar toggle has a 44px touch target", sidebarToggleHeight >= 44, String(sidebarToggleHeight));
  }

  // ---------- message author distinction in the conversation stream
  // Раздел «Диалоги» — десктопный лэйаут: на мобильном 390px тред скрыт за списком
  // (pane=list — детали открываются тапом по строке), а панель контекста видна только с xl.
  // Предыдущие шаги оставили viewport 390×844 — возвращаем десктопный, как везде
  // в этом сценарии: авто-выбор первого диалога (как в dialogs.check: по умолчанию открыт
  // первый чат cv-1) показывает тред с реальными сообщениями без изменения селекторов.
  await page.setViewportSize({ width: 1440, height: 900 });
  await go("dialogs");
  const visibleChatMessages = page.locator('[data-testid="chat-thread"]:visible [data-testid="chat-msg"]:visible');
  await visibleChatMessages.first().waitFor({ state: "visible", timeout: 10000 });
  const authorLabels = await visibleChatMessages.evaluateAll((els) => els.map((el) => {
    const kind = el.getAttribute("data-from");
    const expected = ({ client: "Клиент", ai: "ИИ", human: "Менеджер" })[kind] || "";
    const label = el.querySelector("span")?.textContent?.trim() || "";
    return { kind, label, ok: label === expected };
  }));
  check("сообщения диалога: автор явно подписан («Клиент», «ИИ», «Менеджер»)",
    authorLabels.length > 0 && authorLabels.every((x) => x.ok), JSON.stringify(authorLabels.slice(0, 6)));

  const contextPanel = page.locator('[data-testid="chat-context"]');
  if (await contextPanel.count()) {
    const contextState = await contextPanel.evaluate((el) => ({
      headings: [...el.querySelectorAll("h2")].map((h) => h.textContent?.trim()).filter(Boolean),
      statusLabelled: !!el.querySelector('[data-testid="chat-status"][aria-label="Статус обработки диалога"]')
    }));
    check("правая панель диалога: разделы имеют заголовки, статус обработки подписан",
      contextState.headings.includes("Кто обратился") && contextState.headings.includes("Канал") &&
      contextState.headings.includes("Данные клиента") && contextState.statusLabelled, JSON.stringify(contextState));
  } else {
    check("правая панель диалога: fixture must expose selected conversation context", false,
      "missing chat-context panel after opening the seeded default conversation");
  }

  const channelsTrigger = page.locator('[data-testid="channels-dot"]');
  await channelsTrigger.click();
  const channelsPanel = page.locator('[data-testid="channels-panel"]');
  await channelsPanel.waitFor({ state: "visible" });
  const channelState = await channelsPanel.evaluate((el) => ({
    namedDialog: el.getAttribute("role") === "dialog" && !!el.getAttribute("aria-label"),
    rows: [...el.querySelectorAll('[data-testid="channels-row"]')].map((row) => row.textContent?.trim()).filter(Boolean)
  }));
  check("статусы каналов: панель имеет имя, каждый статус сопровождается текстом",
    channelState.namedDialog && channelState.rows.length === 4 && channelState.rows.every(Boolean), JSON.stringify(channelState));
  await page.keyboard.press("Escape");
  await page.waitForTimeout(50);
  const channelsRestored = await channelsTrigger.evaluate((el) => document.activeElement === el);
  check("статусы каналов: Escape закрывает панель и возвращает фокус", channelsRestored);

  // ---------- prefers-reduced-motion: поведение, а не только CSS
  await setTheme("dark"); await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" }); await go("overview");
  const motion = await page.evaluate(() => {
    const toMs = (v) => String(v).trim().endsWith("ms") ? parseFloat(v) || 0 : (parseFloat(v) || 0) * 1000; // 0.15s → 150
    const loud = [];
    for (const el of document.querySelectorAll("body *")) {
      const cs = getComputedStyle(el);
      if (cs.animationName !== "none" && toMs(cs.animationDuration) > 1) loud.push("anim " + (el.className && String(el.className).split(" ")[0] || el.tagName));
      if (cs.transitionProperty !== "none" && cs.transitionDuration.split(",").some((d) => toMs(d) > 1)) loud.push("trans " + (el.className && String(el.className).split(" ")[0] || el.tagName));
    }
    return {
      grain: document.querySelector(".grain") === null,
      aside: getComputedStyle(document.querySelector("aside")).transitionDuration,
      loud: [...new Set(loud)].slice(0, 6),
    };
  });
  check("reduced-motion: зерно удалено (элемента нет в DOM)", motion.grain === true);
  check("reduced-motion: переходы сайдбара погашены", motion.aside.split(",").every((d) => (String(d).trim().endsWith("ms") ? parseFloat(d) || 0 : (parseFloat(d) || 0) * 1000) <= 1), motion.aside);
  check("reduced-motion: ни одного живого animation/transition > 1ms на /overview" + (motion.loud.length ? " [" + motion.loud.join("; ") + "]" : ""), motion.loud.length === 0);

  // контроль осмысленности: в обычном режиме у сайдбара переход жив (его и глушим)
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "no-preference" }); await go("overview");
  const normalAside = await page.evaluate(() => getComputedStyle(document.querySelector("aside")).transitionDuration);
  const toMs = (v) => String(v).trim().endsWith("ms") ? parseFloat(v) || 0 : (parseFloat(v) || 0) * 1000;
  check("контроль: без reduce у сайдбара есть живой переход (есть что глушить)", normalAside.split(",").some((d) => toMs(d) > 1), normalAside);

    // Responsive matrix for intermediate/wide breakpoints; the screenshot audit supplies
    // Light/Dark visual pairs at 390px and 1440px. Exercise key layouts at 768/1024/1920
    // in both system color schemes so overflow regressions are caught before screenshots.
    for (const theme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "no-preference" });
      for (const width of [390, 768, 1024, 1920]) {
        await page.setViewportSize({ width, height: 900 });
        for (const route of ["overview", "crm?tab=docs", "tasks", "settings?tab=channels"]) {
          await go(route);
          const responsiveState = await page.evaluate(() => {
            const viewportWidth = document.documentElement.clientWidth;
            const pageWidth = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth);
            return {
              viewportWidth,
              pageWidth,
              hasMain: !!document.querySelector("main"),
              hasHeading: !!document.querySelector("main h1"),
              hasVisibleAction: [...document.querySelectorAll("main button:not([disabled]), main a[href]")].some((el) => {
                const r = el.getBoundingClientRect();
                const s = getComputedStyle(el);
                return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
              }),
              horizontalOverflow: pageWidth > viewportWidth + 1,
              clippedActionDetails: (() => {
                const candidates = [...document.querySelectorAll("main button:not([disabled]), main a[href]")];
                const findings = [];
                for (const el of candidates) {
                  const r = el.getBoundingClientRect();
                  const ownStyle = getComputedStyle(el);
                  if (!r.width || !r.height || ownStyle.visibility === "hidden" || ownStyle.display === "none") continue;
                  let hidden = false;
                  for (let node = el; node && node !== document.body; node = node.parentElement) {
                    const ns = getComputedStyle(node);
                    if (node.hasAttribute("inert") || node.getAttribute("aria-hidden") === "true" ||
                        ns.display === "none" || ns.visibility === "hidden" || Number(ns.opacity) === 0 ||
                        ns.pointerEvents === "none") { hidden = true; break; }
                  }
                  if (hidden) continue;

                  // Controls entirely below the viewport are in normal document flow:
                  // users can reach them by scrolling, so viewport position alone is not clipping.
                  // Keep partially visible controls in the audit; ancestor clipping is still measured.
                  if (r.top >= window.innerHeight) continue;

                  // Measure the visible intersection of the interactive control's box with
                  // every clipping ancestor. Text ellipsis inside a fully visible button is
                  // not a clipped action: only loss of the control's own hit area counts.
                  let left = r.left, right = r.right, top = r.top, bottom = r.bottom;
                  let scrollsX = false, scrollsY = false;
                  const clippers = [];
                  for (let parent = el.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
                    const ps = getComputedStyle(parent);
                    const pr = parent.getBoundingClientRect();
                    // A nested scrollport makes its off-screen content reachable; do not
                    // misclassify the outer app shell's viewport clipping as a lost hit area.
                    if (["auto", "scroll"].includes(ps.overflowX) && parent.scrollWidth > parent.clientWidth + 1) scrollsX = true;
                    if (["auto", "scroll"].includes(ps.overflowY) && parent.scrollHeight > parent.clientHeight + 1) scrollsY = true;
                    const clipsX = !scrollsX && ["hidden", "clip"].includes(ps.overflowX);
                    const clipsY = !scrollsY && ["hidden", "clip"].includes(ps.overflowY);
                    if (clipsX || clipsY) {
                      const before = { left, right, top, bottom };
                      if (clipsX) { left = Math.max(left, pr.left); right = Math.min(right, pr.right); }
                      if (clipsY) { top = Math.max(top, pr.top); bottom = Math.min(bottom, pr.bottom); }
                      if (before.left !== left || before.right !== right || before.top !== top || before.bottom !== bottom) {
                        clippers.push({ tag: parent.tagName.toLowerCase(), testId: parent.getAttribute("data-testid"),
                          className: typeof parent.className === "string" ? parent.className.split(" ")[0] : "",
                          clippingAxis: clipsX && clipsY ? "both" : clipsX ? "horizontal" : "vertical",
                          elementRect: { left: r.left, right: r.right, top: r.top, bottom: r.bottom },
                          parentRect: { left: pr.left, right: pr.right, top: pr.top, bottom: pr.bottom },
                          overflowX: ps.overflowX, overflowY: ps.overflowY });
                      }
                    }
                  }
                  const visibleWidth = Math.max(0, right - left);
                  const visibleHeight = Math.max(0, bottom - top);
                  const totalArea = r.width * r.height;
                  const visibleArea = visibleWidth * visibleHeight;
                  const lostRatio = totalArea ? 1 - visibleArea / totalArea : 0;
                  // Ignore sub-pixel rounding and tiny edge intersections; report controls
                  // only when at least 2px and 12% of the interactive area are actually lost.
                  if ((r.width - visibleWidth > 2 || r.height - visibleHeight > 2) && lostRatio > 0.12) {
                    findings.push({ tag: el.tagName.toLowerCase(), testId: el.getAttribute("data-testid"),
                      role: el.getAttribute("role"), text: (el.innerText || el.getAttribute("aria-label") || "").trim().slice(0, 70),
                      box: { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) },
                      visible: { width: Math.round(visibleWidth), height: Math.round(visibleHeight) },
                      lostPercent: Math.round(lostRatio * 100), clippers });
                  }
                }
                return findings.slice(0, 10);
              })(),
              clippedActions: null
            };
          });
          const clippedActions = responsiveState.clippedActionDetails.length;
          if (clippedActions > 0) {
            console.error(`FAIL responsive ${theme} ${width}px ${route}: ${clippedActions} clipped hit areas`);
            console.error(JSON.stringify(responsiveState.clippedActionDetails));
          }
          check(`responsive ${theme} ${width}px ${route}: main, heading/actions visible; no document overflow or clipped hit areas`,
            responsiveState.hasMain && responsiveState.hasHeading && responsiveState.hasVisibleAction &&
              !responsiveState.horizontalOverflow && clippedActions === 0,
            JSON.stringify({ ...responsiveState, clippedActions }));
        }
      }
    }

    await page.goto(`${BASE}/no-such-page-000`, { waitUntil: "networkidle" });
    const notFoundLink = page.getByRole("link", { name: "К обзору" });
    const notFoundBox = await notFoundLink.boundingBox();
    check("404: ссылка возврата к обзору имеет target ≥44px", !!notFoundBox && notFoundBox.height >= 44, JSON.stringify(notFoundBox));
    await browser.close();
    stopServer(server); // process.exit ниже не даст выполниться finally — гасим сервер явно
    process.exit(done("a11y.check"));
  } finally {
    // сервер гасим всегда: осиротевший next start с пережитой пересборкой отдаёт битые чанки
    stopServer(server);
  }
}

main().catch((e) => { console.error("a11y.check: ошибка запуска —", e.message); try { stopServer(server); } catch { /* выход */ } process.exit(1); });
