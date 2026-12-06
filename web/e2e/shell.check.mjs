/* shell.check.mjs — браузерные проверки каркаса (Playwright): отсутствие overflow на 1280/1440/1920 в обеих темах,
   отсутствие hydration-ошибок и ошибок консоли, отсутствие мигания темы, токены и радиусы, шрифты с кириллицей,
   ⌘K, местные часы по времени ПК, сворачиваемый сайдбар (кука), мобильный drawer, зерно/лампа только в тёмной, reduced-motion, фокус-кольцо, контраст AA.
   Запуск: npm run build && npm run e2e   (сервер `next start` поднимается скриптом; BASE_URL — чтобы использовать свой).
   Переменные: PORT, BASE_URL, CHROMIUM_PATH, CHROMIUM_ARGS, PLAYWRIGHT_MODULE. */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { contrastProbe } from "./lib/contrast-probe.mjs";

const PORT = process.env.PORT || "3101";
const BASE = process.env.BASE_URL || `http://127.0.0.1:${PORT}`;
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
  // запуск напрямую через node (не npx), чтобы server.kill() действительно останавливал сервер, а не его обёртку
  if (!process.env.BASE_URL) server = spawn(process.execPath, [createRequire(import.meta.url).resolve("next/dist/bin/next"), "start", "-p", PORT], { stdio: "ignore", env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" } });
  await waitReady();
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: process.env.CHROMIUM_ARGS ? process.env.CHROMIUM_ARGS.split(" ") : ["--no-sandbox"] });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();

  const problems = [], hosts = new Set();
  page.on("console", (m) => { if (["error", "warning"].includes(m.type())) problems.push(m.type() + ": " + m.text().slice(0, 160)); });
  page.on("pageerror", (e) => problems.push("pageerror: " + String(e).slice(0, 160)));
  page.on("request", (r) => { try { hosts.add(new URL(r.url()).host); } catch { /* data: */ } });
  await page.addInitScript(() => { document.addEventListener("DOMContentLoaded", () => { window.__cls = document.documentElement.className; const a = document.querySelector("aside"); window.__asideW = a ? Math.round(a.getBoundingClientRect().width) : null; }); });

  const go = async (route) => { await page.goto(`${BASE}/${route}`, { waitUntil: "networkidle" }); };
  const setTheme = async (t) => { await page.emulateMedia({ colorScheme: t, reducedMotion: "no-preference" }); if (page.url().startsWith("http")) await page.evaluate(() => localStorage.removeItem("aiws-theme")); };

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
  check("светлая: заголовки — Source Serif 4 (латиница+кириллица), интерфейс — Geist", /sourceSerifLatin/i.test(L.h1) && /sourceSerifCyr/i.test(L.h1) && /geistLatin/i.test(L.body) && /geistCyr/i.test(L.body));
  await setTheme("dark"); await go("overview");
  const D = await tok();
  check("тёмная: canvas #1C1714 (тёплый уголь), accent #DC7F5B, радиус 8px, фон body rgb(28,23,20)", D.bg === "#1C1714" && D.primary === "#DC7F5B" && D.radius === "8px" && D.bodyBg === "rgb(28, 23, 20)");
  check("тёмная: шрифты те же, что в светлой — заголовки Source Serif 4, интерфейс Geist", /sourceSerifCyr/i.test(D.h1) && /sourceSerifLatin/i.test(D.h1) && /geistCyr/i.test(D.body) && /geistLatin/i.test(D.body));

  // ---------- шрифты: реально загружены кириллические подмножества, внешних запросов нет
  await page.evaluate(() => document.fonts.ready);
  const faces = await page.evaluate(() => [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family + " " + f.unicodeRange));   // браузер нормализует unicode-range: U+0-FF, U+400-45F
  check("шрифты: загружено кириллическое подмножество (U+400-45F)", faces.some((r) => /Cyr .*U\+400-45F/i.test(r)), faces.join(" | ").slice(0, 160));
  check("шрифты: загружено латинское подмножество", faces.some((r) => /Latin .*U\+0-FF/i.test(r)));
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
  const lay = await page.evaluate(() => { const s = document.querySelector("header button[aria-label^='Поиск']").getBoundingClientRect(); const t = [...document.querySelectorAll("aside .section-label")][0]; return { searchW: Math.round(s.width), tagFits: t.scrollWidth <= t.clientWidth + 1, tagH: Math.round(t.getBoundingClientRect().height), brandH: Math.round(document.querySelector("aside > div").getBoundingClientRect().height) }; });
  check("верхняя панель: поле поиска не сжато (≥ 400px на 1440)", lay.searchW >= 400, String(lay.searchW));
  // смысл проверки: подпись не обрезается и шапка сайдбара не разрастается (56px); высоту метки ограничивает brandH
  check("логотип: подпись не обрезана и помещается в шапку сайдбара (тёмная)", lay.tagFits && lay.brandH === 56, JSON.stringify(lay));
  await setTheme("light"); await go("overview");

  // ---------- навигация и aria-current
  const cur = await page.evaluate(() => [...document.querySelectorAll("nav a[aria-current='page']")].map((a) => a.getAttribute("href")));
  check("навигация: единственный aria-current=page на текущем разделе", JSON.stringify(cur) === '["/overview"]', JSON.stringify(cur));

  // ---------- ⌘K
  await go("overview");
  await page.keyboard.press("Control+k");
  await page.waitForSelector("[role=dialog]");
  check("⌘K: Ctrl+K открывает палитру, фокус в поле поиска", await page.evaluate(() => document.activeElement && document.activeElement.getAttribute("cmdk-input") !== null));
  await page.keyboard.type("кал"); await page.waitForTimeout(150);
  const found = await page.evaluate(() => [...document.querySelectorAll("[cmdk-item]")].map((e) => e.textContent.trim()));
  check("⌘K: поиск по подстроке — «кал» находит только «Календарь» (без нечётких совпадений)", found.length === 1 && found[0] === "Календарь", JSON.stringify(found));
  // Этап 26: серверный FTS-поиск в палитре — «тариф» находит сущности данных с пометкой типа и сниппетом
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

  // ---------- переключатель темы
  await setTheme("light"); await go("overview");
  await page.getByRole("button", { name: "Переключить тему" }).click();
  await page.getByRole("menuitemradio", { name: "Тёмная" }).click();
  check("переключатель: «Тёмная» ставит класс dark", await page.evaluate(() => document.documentElement.classList.contains("dark")));
  await page.reload({ waitUntil: "networkidle" });
  check("переключатель: выбор сохраняется, после перезагрузки тёмная без мигания", (await page.evaluate(() => window.__cls)).includes("dark"));
  await page.getByRole("button", { name: "Переключить тему" }).click();
  await page.getByRole("menuitemradio", { name: "Системная" }).click();

  // ---------- местные часы (раунд 3): системное время ПК и часовой пояс, «UTC» в шапке больше нет
  await setTheme("light"); await go("overview");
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

  // ---------- бейдж «Бета» в меню (R5, пункт 3): источник lib/wip.ts — «Цепочки» и «Снабжение»
  const betaIds = await page.locator("[data-testid=nav-beta]").evaluateAll((els) => els.map((e) => e.getAttribute("data-nav-id")));
  check("меню: бейдж «Бета» ровно у «Цепочки» и «Снабжение» (lib/wip.ts, R5)", betaIds.length === 2 && betaIds.includes("team") && betaIds.includes("supply"), JSON.stringify(betaIds));

  // ---------- сворачиваемый сайдбар (кука, без «прыжка»)
  await setTheme("light"); await ctx.clearCookies(); await go("overview");
  // ширину читаем, когда анимация закончилась (две одинаковые подряд), а не по фиксированной паузе
  const settledWidth = async () => { let prev = -1; for (let i = 0; i < 40; i++) { const w = await page.evaluate(() => Math.round(document.querySelector("aside").getBoundingClientRect().width)); if (w === prev) return w; prev = w; await page.waitForTimeout(120); } return prev; };
  const wOpen = await settledWidth();
  await page.getByRole("button", { name: "Свернуть меню" }).click();
  const wClosed = await settledWidth();
  check("сайдбар: 272px → 64px при сворачивании (R6, блок B)", wOpen === 272 && wClosed === 64, `${wOpen}→${wClosed}`);
  await page.reload({ waitUntil: "networkidle" });
  check("сайдбар: свёрнутость из куки, на DOMContentLoaded уже 64px (нет прыжка)", (await page.evaluate(() => window.__asideW)) === 64);
  await page.getByRole("button", { name: "Развернуть меню" }).click(); await settledWidth();

  // ---------- R6 блок D: индикаторы из данных, «Создать», свёрнутый режим, N=M, ширина 390
  // Сервер без debug-панели: ожидаемые счётчики считаем из коллекций тем же предикатом, что селекторы.
  const demo = await Promise.all(["conversations", "emails", "tg-messages", "documents", "tasks", "onboarding"].map(
    (slug) => fetch(`${BASE}/api/collections/${slug}`).then((r) => r.json())
  ));
  const [convD, mailD, tgD, docsD, tasksD, onboardD] = demo;
  const dialogsNewD = convD.filter((c) => (c.status ?? "Новое") === "Новое").length
    + mailD.filter((e) => e.status === "Новое").length
    + tgD.filter((m) => m.status === "Новое").length;
  const todayD = (() => { const d = new Date(); const q = (x) => String(x).padStart(2, "0"); return `${d.getFullYear()}-${q(d.getMonth() + 1)}-${q(d.getDate())}`; })();
  const overdueD = tasksD.filter((t) => !t.done && t.due && t.due < todayD).length;
  const pendingD = docsD.filter((d) => d.status === "pending").length;
  const pillsD = await page.locator("[data-testid=nav-pill]").evaluateAll((els) => els.map((e) => ({ item: e.closest("[data-testid=nav-item]")?.getAttribute("data-nav-id"), text: e.textContent })));
  const overdueTextD = await page.locator("[data-testid=nav-overdue]").first().textContent().catch(() => null);
  check("R6 D: пилюля «Диалогов» = сумме «новых» трёх каналов (тот же предикат, что countDialogsNew)", pillsD.some((p) => p.item === "dialogs" && p.text === String(dialogsNewD)), JSON.stringify({ pillsD, dialogsNewD }));
  check("R6 D: «Задачи» показывают «N просроч.» из isOverdue, 0 скрыт", overdueD === 0 ? overdueTextD === null : (overdueTextD ?? "").startsWith(String(overdueD)), JSON.stringify({ overdueTextD, overdueD }));
  const docsPillD = pillsD.find((p) => p.item === "docs");
  check("R6 D: «Документы» — пилюля «На согласовании» (pending), 0 скрыт", pendingD === 0 ? !docsPillD : docsPillD?.text === String(pendingD), JSON.stringify({ docsPillD, pendingD }));
  // «Создать»: 4 пункта существующих форм, «Лид» ведёт в CRM с deep-link
  await page.locator("[data-testid=nav-create]").click();
  await page.waitForSelector("[data-testid=nav-create-lead]");
  check("R6 D: «Создать» — 4 пункта (Лид, Задача, Документ, Счёт клиенту)", (await page.locator("[data-testid=nav-create-lead],[data-testid=nav-create-task],[data-testid=nav-create-document],[data-testid=nav-create-invoice]").count()) === 4);
  await page.locator("[data-testid=nav-create-lead]").click();
  await page.waitForURL("**/crm?create=lead");
  check("R6 D: «Создать → Лид» открывает CRM с формой создания (?create=lead)", page.url().includes("/crm?create=lead"));
  await go("overview");
  // Свёрнутый: подсказки-заголовки на иконках (доступное имя не пропадает), точки-индикаторы, колонка состояний
  await page.getByRole("button", { name: "Свернуть меню" }).click(); await settledWidth();
  const dialogLinkD = page.locator("[data-testid=nav-item][data-nav-id=dialogs]");
  check("R6 D: свёрнутый — у иконки «Диалогов» есть title-подсказка", (await dialogLinkD.getAttribute("title")) === "Диалоги");
  check("R6 D: свёрнутый — точка-индикатор на иконке при наличии событий", (await page.locator("[data-testid=nav-dot]").count()) >= 1);
  check("R6 D: свёрнутый — колонка точек состояния и аватар на месте", (await page.locator("[data-testid=nav-status-dots]").count()) === 1 && (await page.locator("[data-testid=nav-avatar]").count()) === 1);
  await page.getByRole("button", { name: "Развернуть меню" }).click(); await settledWidth();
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
  await go("crm");
  await page.getByRole("button", { name: "Настроить меню" }).click();
  // переименовать группу «Клиенты» → «Заказчики» (Enter сохраняет)
  await page.getByRole("button", { name: "Переименовать: Клиенты" }).click();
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
  // мышью: пункт «CRM» в другую группу (за ручку, с задержкой активации 150 мс)
  const src = await page.getByRole("button", { name: "Перетащить: CRM" }).boundingBox();
  const dst = await page.getByRole("button", { name: "Переименовать: Лиды и автокасания" }).boundingBox();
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
      groups: [...document.querySelectorAll("aside .section-label")].map((e) => e.textContent.trim()),
      items: [...document.querySelectorAll("aside li a span[data-testid=nav-item-label]")].map((e) => e.textContent.trim())
    }));
  const edited = await navState();
  const mainIdx = edited.groups.indexOf("Основное");
  check("меню: группа переименована, пункт перемещён клавиатурой", edited.groups.includes("Заказчики") && edited.items.slice(0, 4).join(",") === "AI-сотрудники,Обзор,Диалоги,CRM", JSON.stringify(edited.items.slice(0, 4)));
  await page.reload({ waitUntil: "networkidle" });
  const afterReload = await navState();
  check("меню: порядок и названия сохранились после перезагрузки", afterReload.groups.includes("Заказчики") && afterReload.items.slice(0, 4).join(",") === edited.items.slice(0, 4).join(",") && afterReload.items.includes("CRM") === true && afterReload.items.indexOf("CRM") > afterReload.items.indexOf("Лиды и автокасания") === false && afterReload.items.indexOf("Лиды и автокасания") === afterReload.items.indexOf("CRM") + 1, JSON.stringify({ groups: afterReload.groups, items: afterReload.items }));
  // «Сбросить» с подтверждением возвращает исходное состояние
  await page.getByRole("button", { name: "Настроить меню" }).click();
  await page.getByRole("button", { name: "Сбросить", exact: true }).click();
  await page.getByRole("button", { name: "Сбросить" }).last().click();
  await page.getByRole("button", { name: "Готово", exact: true }).click();
  const reset = await navState();
  check("меню: «Сбросить» возвращает исходное состояние", reset.groups.includes("Клиенты") && !reset.groups.includes("Заказчики") && reset.items.slice(0, 4).join(",") === "Обзор,AI-сотрудники,Диалоги,CRM", JSON.stringify({ groups: reset.groups, items: reset.items.slice(0, 4) }));

  // ---------- мобильный drawer
  await page.setViewportSize({ width: 375, height: 800 }); await go("overview");
  check("мобильный: сайдбар скрыт, есть кнопка меню", (await page.evaluate(() => getComputedStyle(document.querySelector("aside")).display)) === "none" && (await page.getByRole("button", { name: "Открыть меню" }).isVisible()));
  await page.getByRole("button", { name: "Открыть меню" }).click(); await page.waitForSelector("[role=dialog] nav");
  await page.getByRole("link", { name: "Интеграции" }).click(); await page.waitForURL("**/integrations");
  check("мобильный: пункт меню ведёт в раздел и закрывает drawer", (await page.locator("[role=dialog]").count()) === 0);
  await page.getByRole("button", { name: "Открыть меню" }).click(); await page.waitForSelector("[role=dialog]"); await page.keyboard.press("Escape");
  check("мобильный: Esc закрывает drawer; overflow нет", (await page.locator("[role=dialog]").count()) === 0 && (await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)));
  await page.setViewportSize({ width: 768, height: 900 }); await go("crm");
  check("планшет 768: нет overflow", await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));

  // ---------- контраст AA на всех разделах, в обеих темах, плюс палитра и drawer
  await page.setViewportSize({ width: 1440, height: 900 });
  const bad = {};
  for (const theme of ["light", "dark"]) {
    await setTheme(theme);
    for (const r of ROUTES) { await go(r); Object.assign(bad, Object.fromEntries(Object.entries(await page.evaluate(contrastProbe)).map(([k, v]) => [theme + " /" + r + " " + k, v]))); }
    await go("overview"); await page.keyboard.press("Control+k"); await page.waitForSelector("[role=dialog]");
    Object.assign(bad, Object.fromEntries(Object.entries(await page.evaluate(contrastProbe)).map(([k, v]) => [theme + " palette " + k, v]))); await page.keyboard.press("Escape");
  }
  check("контраст WCAG AA: нарушений нет во всех разделах и оверлеях" + (Object.keys(bad).length ? "\n     " + Object.entries(bad).slice(0, 5).map(([k, v]) => `${v.ratio} ${k}`).join("\n     ") : ""), Object.keys(bad).length === 0);

  check("консоль: нет ошибок и предупреждений (в т.ч. hydration)" + (problems.length ? " [" + problems.slice(0, 3).join(" | ") + "]" : ""), problems.length === 0);
  await browser.close();
}

let code = 1;
try { await main(); code = results.every((r) => r.ok) ? 0 : 1; } catch (e) { console.error("e2e: сбой", e); }
if (server) server.kill();
console.log(code === 0 ? `\nE2E: все проверки пройдены (${results.length})` : "\nE2E: есть провалы");
process.exit(code);
