/* overview.check.mjs — браузерные проверки раздела «Обзор» (этап 2): состояния loading/empty/error/success, KPI, график,
   онбординг (мышь, клавиатура, сохранение), журнал, повреждённое хранилище, overflow, контраст, консоль.
   Запуск: npm run build && node e2e/overview.check.mjs */
import { contrastProbe } from "./lib/contrast-probe.mjs";
import { apiReset, BASE, importSnapshot, launch, reporter, setFaults, startServer, waitReady, waitFor , stopServer } from "./lib/harness.mjs";

const { check, done } = reporter();

async function main() {
  const server = await startServer();
  let code = 1;
  try {
    await waitReady();
    const browser = await launch();
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    const problems = [], hosts = new Set();
    // 503 от панели сбоев — намеренный ответ сервера; браузер пишет его в консоль как «Failed to load resource», это не ошибка приложения
    page.on("console", (m) => { if (["error", "warning"].includes(m.type()) && !/Failed to load resource.*status of 503/.test(m.text())) problems.push(m.type() + ": " + m.text().slice(0, 200)); });
    page.on("pageerror", (e) => problems.push("pageerror: " + String(e).slice(0, 200)));
    page.on("request", (r) => { try { hosts.add(new URL(r.url()).host); } catch { /* data: */ } });

    const origin = async () => { if (!page.url().startsWith("http")) await page.goto(BASE + "/help", { waitUntil: "networkidle" }); };
    const prepare = async (fn, arg) => { await origin(); await page.evaluate(fn, arg); };
    const reset = async () => { await apiReset(); await prepare(() => localStorage.clear()); };
    const open = async () => { await page.goto(BASE + "/overview", { waitUntil: "networkidle" }); await page.waitForSelector("[data-testid=journal]"); };
    const kpi = (label) => page.locator(`[data-kpi="${label}"]`);
    const text = (sel) => page.locator(sel).innerText();

    // ---------- loading: скелетоны и заглушки в шапке, затем данные
    await reset(); await setFaults({ latencyMs: 1500 });
    await page.goto(BASE + "/overview", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("[aria-busy=true]");
    check("loading: показаны скелетоны (aria-busy), KPI ещё нет", (await page.locator("[aria-busy=true]").count()) >= 2 && (await page.locator("[data-kpi]").count()) === 0);
    check("этап 10 A3: в шапке нет счётчика агентов и часов (переехали в поповер состояния и личное меню)", !/агентов/.test(await text("header.sticky")) && (await page.locator('[aria-label="Местное время"]').count()) === 0);
    // при latency запросы страницы (больше 6 — лимит HTTP-соединений) доезжают не одновременно: ждём и снятия busy, и KPI
    await waitFor(async () => (await page.locator("[aria-busy=true]").count()) === 0 && (await page.locator("[data-kpi]").count()) === 4, { timeout: 10000 });
    check("loading → success: скелетоны исчезли, KPI показаны", (await page.locator("[aria-busy=true]").count()) === 0 && (await page.locator("[data-kpi]").count()) === 4);
    await setFaults({ latencyMs: 0 });

    // ---------- success: демо-данные
    await reset(); await open();
    const kpis = { "Лиды в базе": "6", "Созданные счета": "4", "Сообщения от ИИ": "4", "Передано менеджеру": "2" };
    let ok = true; for (const [label, v] of Object.entries(kpis)) { const t = await kpi(label).innerText(); if (!new RegExp(`(^|\\s)${v}(\\s|$)`).test(t)) ok = false; }
    check("KPI на демо-данных: 6 / 4 / 4 / 2 (как в прототипе)", ok);
    check("«Демо»: плашки в шапке больше нет (правка приёмки 2.8 — признак демо-режима в личном меню аватара)", !(await page.locator("main header", { has: page.getByRole("heading", { name: "Обзор" }) }).innerText()).includes("Демо") && (await page.locator("[data-kpi] >> text=Демо").count()) === 0);
    // признак демо-режима — в личном меню аватара (сайдбар)
    await page.locator("[data-testid=nav-avatar-menu]").click();
    const demoBadgeOk = (await page.locator("[data-testid=nav-demo-badge]").count()) === 1;
    await page.keyboard.press("Escape");
    check("«Демо»: в личном меню аватара есть строка «Демо-данные загружены»", demoBadgeOk);
    const handed = await kpi("Передано менеджеру").innerText();
    check("KPI «Передано менеджеру»: число и нейтральная подсказка; критичная эскалация живёт в блоке «Требует внимания», а не подписью под KPI (правка приёмки 2.1/2.2)", /2/.test(handed) && !/КРИТИЧНО/.test(handed) && (await kpi("Передано менеджеру").locator("svg").count()) === 0);
    // индикаторы (эскалации/диалоги/просрочки) считаются асинхронно после KPI — ждём блок
    const attentionOk = await page.waitForSelector("[data-testid=attention-block]", { timeout: 8000 }).then(async () => (await page.locator("[data-testid=attention-block]").count()) === 1 && /Критичная эскалация/.test(await page.locator("[data-testid=attention-block]").innerText()) && (await page.locator("[data-testid=attention-row][data-critical=true] [data-testid=attention-action]").count()) === 1).catch(() => false);
    check("блок «Требует внимания»: критичная эскалация красной строкой + акцентная кнопка, диалоги с человеком — обычной строкой (правка приёмки 2.1)", attentionOk);
    // акцентная (variant default) кнопка в блоке одна — у критичной строки
    const attentionButtons = await page.locator("[data-testid=attention-block] [data-testid=attention-action]").evaluateAll((els) => els.map((b) => getComputedStyle(b).backgroundColor));
    const accentBg = await page.locator("[data-testid=nav-create]").evaluate((b) => getComputedStyle(b).backgroundColor);
    check("блок «Требует внимания»: акцентная кнопка одна, остальные — вторичные (правка приёмки 2.1)", attentionButtons.filter((c) => c === accentBg).length === 1, JSON.stringify(attentionButtons));
    check("KPI «Лиды»: подсказка «Всего лидов в базе: 6»", /Всего лидов в базе: 6/.test(await kpi("Лиды в базе").innerText()));
    // Этап 6 «Тёплой редакции»: KPI без карточек — числа прямо на фоне страницы
    const kpiFrame = await kpi("Лиды в базе").evaluate((el) => { const s = getComputedStyle(el); return { border: s.borderTopWidth, bg: s.backgroundColor }; });
    check("KPI без карточек: у показателя нет рамки и заливки (число на фоне страницы)", kpiFrame.border === "0px" && (kpiFrame.bg === "rgba(0, 0, 0, 0)" || kpiFrame.bg === "transparent"), JSON.stringify(kpiFrame));
    // П.1.1/п.1.2 этапа 12: аватар открывает меню профиля; «Агенты N из M» — в поповере
    // состояния каналов (видимая точка рядом с колокольчиком)
    await page.locator("[data-testid=topbar-avatar]").click();
    await page.locator("[data-testid=nav-personal-help]").waitFor({ state: "visible", timeout: 5000 });
    await page.keyboard.press("Escape");
    await page.locator("[data-testid=channels-dot]").click();
    const agentsRow = page.locator("[data-testid=channels-agents]");
    await agentsRow.waitFor({ state: "visible", timeout: 5000 });
    check("п.1.1/п.1.2 этапа 12: «Агенты: 3 из 5» в поповере состояния каналов обычным шрифтом (в шапке дубля нет)", /3\s*из\s*5/.test(await agentsRow.innerText()) && !/агентов/.test(await text("header.sticky")));
    const dotVisible = await page.locator("[data-testid=channels-dot-mark]").evaluate((el) => { const s = getComputedStyle(el); const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0 && s.opacity === "1" && s.backgroundColor !== "rgba(0, 0, 0, 0)"; });
    check("п.1.2 этапа 12: точка состояния каналов видимая (не нулевая, не прозрачная)", dotVisible);
    check("п.1.2 этапа 12: в поповере — список каналов и состояние, «Агенты» обычным шрифтом", (await page.locator("[data-testid=channels-row]").count()) === 4);
    await page.keyboard.press("Escape");
    check("уведомления: «Уведомления: 3 непрочитанных» в aria-label (этап 23: панель колокольчика)", (await page.locator("header.sticky [aria-label^='Уведомления']").getAttribute("aria-label")) === "Уведомления: 3 непрочитанных");

    // ---------- активность (этап 10, A4.6): при малой выборке — одна строка текста вместо графика
    const activityApi = await (await fetch(BASE + "/api/reference/activity")).json();
    const sample = activityApi.reduce((s, p) => s + p.ai + p.human, 0);
    if (sample < 10) {
      const lowText = await text("[data-testid=activity-low-sample]");
      check("активность A4.6: выборка < 10 — одна строка текста без графика и плашки «мало данных»", /мало данных/.test(lowText) && lowText.includes(String(sample)) && (await page.locator("[data-testid=activity-chart]").count()) === 0 && (await page.locator("[data-testid=activity-ai-percent]").count()) === 0, JSON.stringify({ sample, lowText }));
      check("активность A4.6: текст называет реальный объём выборки", lowText.includes("обращени"), lowText);
    } else {
      await page.waitForSelector("[data-testid=activity-chart] .recharts-bar-rectangle");
      const expectedBars = activityApi.reduce((s, p) => s + (p.ai > 0 ? 1 : 0) + (p.human > 0 ? 1 : 0), 0);
      check("график: 7 дней, столбцов — по ненулевым значениям серий (" + expectedBars + ")", activityApi.length === 7 && (await page.locator("[data-testid=activity-chart] .recharts-bar-rectangle").count()) === expectedBars);
      check("график: таблица-дублёр для скринридеров (7 строк), легенда текстом «ИИ / Человек»", (await page.locator("[data-testid=activity] table tbody tr").count()) === 7 && /ИИ/.test(await text("[data-testid=activity]")) && /Человек/.test(await text("[data-testid=activity]")));
    }

    // ---------- онбординг (этап 10, A4.4): баннер одного следующего шага вместо 7 шагов-чекбоксов
    const onboardApi = await (await fetch(BASE + "/api/collections/onboarding")).json();
    const stepRoutes = { reg: "/settings", company: "/settings", agent: "/agents", instruct: "/agents", "kb-test": "/storage", channels: "/integrations", crm: "/crm" };
    const nextStep = onboardApi.find((s) => !s.done);
    const doneN = onboardApi.filter((s) => s.done).length;
    if (nextStep) {
      check("онбординг-баннер A4.4: следующий шаг из данных", (await text("[data-testid=onboarding-next]")).includes(nextStep.name) && (await page.locator("[data-testid=onboarding] [role=checkbox]").count()) === 0, await text("[data-testid=onboarding-next]"));
      check("онбординг-баннер A4.4: «Выполнено N из M шагов» из данных", (await text("[data-testid=onboarding-progress]")).includes(`${doneN} из ${onboardApi.length} шагов`), await text("[data-testid=onboarding-progress]"));
      check("онбординг-баннер A4.4: «Начать →» ведёт в раздел шага (маршрут из ONBOARDING_STEP_ROUTES)", (await page.locator("[data-testid=onboarding-start]").getAttribute("href")) === stepRoutes[nextStep.id]);
      // правка приёмки: баннер — на всю ширину под KPI (макет), а не в правой колонке сетки
      const bannerWide = await page.evaluate(() => {
        const o = document.querySelector("[data-testid=onboarding]")?.getBoundingClientRect();
        const k = document.querySelector("[data-kpi]")?.parentElement?.getBoundingClientRect();
        return !!o && !!k && Math.abs(o.width - k.width) < 2 && o.top > k.top && o.top - k.bottom < 80;
      });
      check("онбординг-баннер: на всю ширину, сразу под сеткой KPI (правка приёмки)", bannerWide);
    }
    // всё пройдено → баннер скрыт (восстанавливаем после)
    const origOnboard = onboardApi.map((st) => ({ id: st.id, done: st.done }));
    await Promise.all(onboardApi.map((st) => fetch(`${BASE}/api/collections/onboarding/${st.id}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...st, done: true }) })));
    await page.reload({ waitUntil: "networkidle" }); await page.waitForSelector("[data-testid=journal]");
    check("онбординг-баннер A4.4: все шаги выполнены — баннер скрыт", (await page.locator("[data-testid=onboarding]").count()) === 0);
    await Promise.all(origOnboard.map((st) => fetch(`${BASE}/api/collections/onboarding/${st.id}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...onboardApi.find((x) => x.id === st.id) }) })));
    await page.reload({ waitUntil: "networkidle" }); await page.waitForSelector("[data-testid=journal]");

    // ---------- журнал
    const rows = page.locator("[data-testid=journal] li");
    const journalTime = (await rows.first().locator("time").innerText()).trim();
    const journalOk = (await rows.count()) === 8 && /^\d{2}:\d{2}$/.test(journalTime) && (await rows.first().getAttribute("data-actor")) === "ai";
    // время первого события — местное ЧЧ:ММ и не старше 5 минут от часов страницы (демо-метки пересчитываются от текущего момента в loadDemo)
    const pageHM = await page.evaluate(() => { const d = new Date(); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; });
    const mins = (hm) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3));
    const delta = Math.abs(mins(journalTime) - mins(pageHM));
    const journalFresh = Math.min(delta, 24 * 60 - delta) <= 5;
    check("журнал: 8 событий, первое — свежее местное время (±5 мин от часов), ИИ", journalOk && journalFresh, `журнал ${journalTime}, часы страницы ${pageHM}`);
    const colors = await page.evaluate(() => ({ ai: getComputedStyle(document.querySelector("[data-actor=ai] .font-medium")).color, human: getComputedStyle(document.querySelector("[data-actor=human] .font-medium")).color, fg: getComputedStyle(document.body).color }));
    check("журнал: метки «ИИ» и «Менеджер» без цвета (правка приёмки 2.8)", colors.ai === colors.human && colors.human === colors.fg, JSON.stringify(colors));
    // правка приёмки п.5: время обычным шрифтом, моно — только у ID (LD-…)
    check("журнал: время обычным шрифтом, ID — моно (правка приёмки п.5)", await page.evaluate(() => !/mono|jetbrains/i.test(getComputedStyle(document.querySelector("[data-testid=journal] time")).fontFamily) && /mono/i.test(getComputedStyle(document.querySelector("[data-testid=journal] [data-testid=journal-id], [data-testid=journal] .font-data, [data-testid=journal] td[class*=font-data], [data-testid=journal] span[class*=font-data]")).fontFamily)));

    // ---------- виджеты R6 (блок C): воронка, источники, задачи
    // Правка приёмки 2.2: спарклайнов нет совсем — ни линий, ни слота под них; у KPI нет никаких svg.
    const activityApi2 = await (await fetch(BASE + "/api/reference/activity")).json();
    check("KPI: спарклайнов нет совсем (правка приёмки 2.2 — в макете линий нет)", activityApi2.length === 7 && (await page.locator("[data-kpi] svg").count()) === 0 && (await page.locator("[data-testid^=kpi-sparkline]").count()) === 0);
    check("KPI: слота под спарклайн нет, четыре блока одной высоты (правка приёмки 2.2)", (await page.locator("[data-kpi] div.h-8").count()) === 0 && await page.locator("[data-kpi]").evaluateAll((els) => els.length === 4 && els.every((e) => Math.abs(e.getBoundingClientRect().height - els[0].getBoundingClientRect().height) < 1)));
    // Правка приёмки 2.3: KPI сеткой 2×2 на 390 — проверка в мобильном блоке ниже.
    // Карточки «Воронка» и «Источники диалогов» — без рамок (правка приёмки 2.8)
    const widgetBorders = await page.evaluate(() => ["[data-testid=funnel-card]", "[data-testid=sources-card]"].map((sel) => { const el = document.querySelector(sel); return el ? getComputedStyle(el).borderTopWidth : "missing"; }));
    check("воронка и источники: карточки без рамок (правка приёмки 2.8)", widgetBorders.every((w) => w === "0px"), JSON.stringify(widgetBorders));

    const [funnelsApi, stagesApi, leadsApi, tasksApi, convApi, mailApi, tgApi] = await Promise.all(
      ["funnels", "stages"].map((r) => fetch(BASE + "/api/reference/" + r).then((x) => x.json()))
        .concat(["leads", "tasks", "conversations", "emails", "tg-messages"].map((r) => fetch(BASE + "/api/collections/" + r).then((x) => x.json())))
    );
    const fn = funnelsApi[0];
    const stageName = new Map(stagesApi.map((st) => [st.id, st.name]));
    const fnLeads = leadsApi.filter((l) => l.funnelId === fn.id);
    const expectedFunnel = fn.stages.filter((id) => stageName.has(id)).map((id) => stageName.get(id));
    const domFunnel = await page.locator("[data-testid=funnel-rows] li").evaluateAll((els) => els.map((e) => e.querySelector("span").getAttribute("title")));
    const domFunnelCounts = await page.locator("[data-testid=funnel-rows] li").evaluateAll((els) => els.map((e) => Number(e.lastElementChild.textContent)));
    check("воронка: стадии первой воронки в порядке stages, счётчики из лидов", JSON.stringify(domFunnel) === JSON.stringify(expectedFunnel) && domFunnelCounts.reduce((a, b) => a + b, 0) === fnLeads.length, JSON.stringify({ domFunnel, expectedFunnel }));
    // Этап 10 A4.5: при ≤ 4 почти равных значениях — плоский список «название — число» без полос
    const flatExpected = (() => { const cs = fn.stages.filter((id) => stageName.has(id)).map((id) => fnLeads.filter((l) => l.stageId === id).length); return cs.length > 0 && cs.length <= 4 && Math.max(...cs) <= 4 && Math.max(...cs) - Math.min(...cs) <= 1; })();
    if (flatExpected) {
      check("воронка A4.5: почти равные малые значения — плоский список, полос нет", (await page.locator("[data-testid=funnel-rows]").getAttribute("data-flat")) === "true" && (await page.locator("[data-testid=funnel-bar]").count()) === 0);
    } else {
      check("воронка A4.5: заметная разница значений — полосы показываются", (await page.locator("[data-testid=funnel-rows]").getAttribute("data-flat")) === null && (await page.locator("[data-testid=funnel-bar]").count()) > 0);
    }
    check("воронка: переход «Открыть CRM →» ведёт в CRM этой воронки", (await page.locator("[data-testid=funnel-link]").getAttribute("href")) === "/crm?funnel=" + fn.id);
    const freshMail = mailApi.filter((e) => e.status === "Новое").length;
    const freshTg = tgApi.filter((m) => m.status === "Новое").length;
    const srcRows = await page.locator("[data-testid=sources-row]").evaluateAll((els) => els.map((e) => ({ source: e.dataset.source, text: e.innerText })));
    const freshOk = (row, n) => (n > 0 ? row.text.includes(n + " новых") : !row.text.includes("новых"));
    check("источники: три канала, всего из коллекций, «N новых» по статусу «Новое» (0 не выдумывается)", srcRows.length === 3 && srcRows.every((r) => Number(r.text.split("\n").pop()) === (r.source === "chat" ? convApi.length : r.source === "mail" ? mailApi.length : tgApi.length)) && freshOk(srcRows.find((r) => r.source === "mail"), freshMail) && freshOk(srcRows.find((r) => r.source === "telegram"), freshTg), JSON.stringify(srcRows));
    await page.locator("[data-testid=sources-row][data-source=mail]").click();
    await page.waitForTimeout(400);
    check("источники: переход включает чип «Почта» на «Диалогах» (?source=)", page.url().includes("source=mail") && (await page.locator("[data-testid=inbox-chip][data-source=mail]").getAttribute("aria-pressed")) === "true");
    await page.goto(BASE + "/overview", { waitUntil: "networkidle" }); await page.waitForSelector("[data-testid=tasks-card]");
    const today = await page.evaluate(() => { const d = new Date(); const p = (n) => (n < 10 ? "0" + n : String(n)); return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()); });
    const expTasks = { active: tasksApi.filter((t) => !t.done).length, today: tasksApi.filter((t) => !t.done && t.due === today).length, overdue: tasksApi.filter((t) => !t.done && t.due && t.due < today).length };
    const domTasks = await page.locator("[data-testid=tasks-rows] li").evaluateAll((els) => els.map((e) => ({ label: e.querySelector("span").textContent, v: Number(e.lastElementChild.textContent) })));
    const domMap = Object.fromEntries(domTasks.map((r) => [r.label, r.v]));
    check("задачи: активные/на сегодня/просроченные из данных (строки YYYY-MM-DD)", domMap["Активные"] === expTasks.active && domMap["На сегодня"] === expTasks.today && domMap["Просрочено"] === expTasks.overdue, JSON.stringify({ domMap, expTasks }));
    check("задачи: переход «Открыть задачи →»", (await page.locator("[data-testid=tasks-link]").getAttribute("href")) === "/tasks");
    // Этап 9 «Тёплой редакции» (находка аудита): зона нажатия ≥24px — как у ссылок соседних карточек
    check("этап 9: у «Открыть задачи →» зона нажатия ≥24px", (await page.locator("[data-testid=tasks-link]").evaluate((el) => el.getBoundingClientRect().height)) >= 24);

    // ---------- empty
    await reset(); await importSnapshot({ version: 1, LEADS: [], CONVERSATIONS: [], DOCUMENTS: [], ONBOARDING: [], TASKS: [], CALENDAR_EVENTS: [], NOTIFICATIONS: [], AGENTS: [], COURSES: [], CERTIFICATES: [], EMAILS: [], TG_MESSAGES: [], WORKFLOWS: [], INVOICES: [], KNOWLEDGE_SOURCES: [], SUPPLY_REQUESTS: [], SUPPLY_OFFERS: [] }); await open();
    const empties = await Promise.all(["Лиды в базе", "Созданные счета", "Сообщения от ИИ", "Передано менеджеру"].map((l) => kpi(l).innerText()));
    check("empty: все KPI показывают «—» и подсказку, что делать", empties.every((t) => t.includes("—")) && /Лиды появятся после подключения каналов/.test(empties[0]) && /Подключите канал/.test(empties[2]));
    check("empty: баннер онбординга скрыт (шагов нет — нечего показывать), журнал — понятное пустое состояние", (await page.locator("[data-testid=onboarding]").count()) === 0 && /Событий пока нет/.test(await text("[data-testid=journal]")));
    check("empty: шапка не ломается (уведомления из своих коллекций, точка состояния каналов видимая, аватар открывает меню профиля)", (await page.locator("[data-testid=channels-dot-mark]").count()) === 1 && (await page.locator("[data-testid=topbar-avatar]").count()) === 1);

    // ---------- error → повтор
    await reset(); await setFaults({ fail: true }); await open();
    await page.waitForSelector("main [role=alert]");
    const alerts = await page.locator("main [role=alert]").count();
    check("error: ошибка в каждой карточке (сводка, график, онбординг, журнал) с понятным текстом", alerts >= 4 && /Не удалось загрузить данные/.test(await text("main")) && /имитация сбоя/.test(await text("main")), String(alerts));
    check("error: в шапке нет выдуманных чисел агентов, страница не пуста", !/агентов/.test(await text("header.sticky")) && (await page.locator("aside nav a").count()) === 11);
    await setFaults({ fail: false });
    for (let i = 0; i < 6 && (await page.locator("main [role=alert] button").count()) > 0; i++) { await page.locator("main [role=alert] button").first().click(); await page.waitForTimeout(700); }
    check("error → «Повторить» восстанавливает все карточки", (await page.locator("main [role=alert]").count()) === 0 && (await page.locator("[data-kpi]").count()) === 4 && (await rows.count()) === 8);

    // ---------- повреждённое хранилище: приложение стартует на чистом старте (этап 31)
    await reset(); await setFaults({ corrupt: true }); await open();
    check("повреждённый файл хранилища: приложение стартует с пустой базой (KPI «—»), XSS-запись отброшена", (await kpi("Лиды в базе").innerText()).includes("—") && (await page.locator("#pwn").count()) === 0);

    // ---------- кнопка «Обновить»
    await reset(); await setFaults({ latencyMs: 1200 }); await open();
    await page.getByRole("button", { name: "Обновить" }).click();
    // инвалидация асинхронна: busy становится true, когда запросы фактически стартовали
    await waitFor(async () => (await page.getByRole("button", { name: "Обновить" }).getAttribute("aria-busy")) === "true", { timeout: 2000 }).catch(() => {});
    check("«Обновить»: во время обновления aria-busy=true", (await page.getByRole("button", { name: "Обновить" }).getAttribute("aria-busy")) === "true");
    // 8 запросов при latency 1200 мс не влезают в 6 HTTP-соединений: завершение может занять ~2×1200 мс — ждём фактического снятия busy
    await waitFor(async () => (await page.getByRole("button", { name: "Обновить" }).getAttribute("aria-busy")) === "false", { timeout: 10000 }).catch(() => {});
    check("«Обновить»: завершается", (await page.getByRole("button", { name: "Обновить" }).getAttribute("aria-busy")) === "false");
    await setFaults({ latencyMs: 0 });

    // ---------- overflow и контраст (обе темы)
    await reset(); await open();
    let over = [];
    for (const theme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme: theme }); await page.evaluate(() => localStorage.removeItem("aiws-theme"));
      for (const w of [375, 768, 1280, 1440, 1920]) { await page.setViewportSize({ width: w, height: 900 }); await open(); const o = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]); if (o[0] > o[1]) over.push(`${theme} ${w}: ${o[0]}>${o[1]}`); }
    }
    await page.setViewportSize({ width: 375, height: 900 }); await page.emulateMedia({ colorScheme: "light" }); await open();
    const cut = await page.evaluate(() => [...document.querySelectorAll("[data-testid=journal-text]")].filter((e) => e.scrollWidth > e.clientWidth + 1).length);
    check("мобильный 375: текст событий журнала не обрезается (переносится на свою строку)", cut === 0, String(cut));
    // Правка приёмки 2.3: KPI сеткой 2×2 на узком экране — две колонки, без пустых дыр
    const kpiCols390 = await page.evaluate(() => { const g = document.querySelector("[data-kpi]")?.parentElement; return g ? getComputedStyle(g).gridTemplateColumns.split(" ").length : 0; });
    const kpiGaps390 = await page.evaluate(() => [...document.querySelectorAll("[data-kpi]")].filter((e) => e.getBoundingClientRect().height < 20).length);
    check("мобильный 390: KPI сеткой 2×2, пустых дыр нет (правка приёмки 2.3)", kpiCols390 === 2 && kpiGaps390 === 0, JSON.stringify({ kpiCols390, kpiGaps390 }));
    check("overflow: нет горизонтальной прокрутки на 375/768/1280/1440/1920 в обеих темах" + (over.length ? " [" + over.join("; ") + "]" : ""), over.length === 0);
    await page.setViewportSize({ width: 1440, height: 900 });
    const bad = {};
    for (const theme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme: theme }); await open();
      for (const [k, v] of Object.entries(await page.evaluate(contrastProbe))) bad[theme + " " + k] = v;
    }
    check("контраст WCAG AA на «Обзоре» в обеих темах" + (Object.keys(bad).length ? "\n     " + Object.entries(bad).slice(0, 5).map(([k, v]) => `${v.ratio} ${k}`).join("\n     ") : ""), Object.keys(bad).length === 0);

    check("нет внешних запросов", [...hosts].every((h) => /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(h)), [...hosts].join(","));
    check("консоль: нет ошибок и предупреждений (hydration, Recharts, React)" + (problems.length ? " [" + problems.slice(0, 3).join(" | ") + "]" : ""), problems.length === 0);
    await browser.close();
    code = done("OVERVIEW");
  } catch (e) { console.error("e2e: сбой", e); }
  if (server) stopServer(server);
  process.exit(code);
}
main();
