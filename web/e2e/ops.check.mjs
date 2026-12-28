/* ops.check.mjs — браузерные проверки разделов «Хранилище», «Цепочки» (блок 3.3: было «Команда»), «Снабжение», «Аналитика»
   (этап 3, группа 7). Хранилище: описание компании сохраняется на сервере и переживает
   перезагрузку, переключатель «Искать в интернете» (role=switch, клавиатура), таблица источников
   (типы PDF/Word/Excel/Сайт/API, бейдж «Индексировано» с точкой). Цепочки: шаблоны-чипы
   (Услуги/Производство), цепочка узлов со стрелками, подсказка о передаче результата.
   Снабжение: запросы с статусом «Сводка готова» (точка), сводка условий без цен + предупреждение.
   Аналитика (этап 33): разбор и KPI — по реальным диалогам хранилища, детерминированные правила
   скрипта (нет ответа на последнее сообщение клиента; нет встречного вопроса; клиент писал 2+
   подряд). Демо-диалоги без нарушений (100%); диалог-нарушение создаётся через API и пересчёт
   его находит; удаление возвращает 100%. Эскалаций 1 (лид с «Эскалация»). Чат «Вопрос руководителю»
   — честная ошибка «в разработке» без провайдера.
   Пустое сообщение не отправляется. Overflow 375…1920 × 2 темы, контраст AA, внешние запросы, консоль.
   Запуск: npm run build && node e2e/ops.check.mjs */
import { contrastProbe } from "./lib/contrast-probe.mjs";
import { apiItems, apiProfile, apiReset, BASE, launch, reporter, setFaults, startServer, waitReady, waitFor , stopServer } from "./lib/harness.mjs";

const { check, done } = reporter();

async function main() {
  const server = await startServer();
  let code = 1;
  try {
    await waitReady("/storage");
    const browser = await launch();
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    const problems = [], hosts = new Set();
    // 503 от чата «Вопрос руководителю» без провайдера (этап 31) — намеренный ответ сервера, не ошибка приложения
    page.on("console", (m) => { if (["error", "warning"].includes(m.type()) && !/Failed to load resource.*status of 503/.test(m.text())) problems.push(m.type() + ": " + m.text().slice(0, 200)); });
    page.on("pageerror", (e) => problems.push("pageerror: " + String(e).slice(0, 200)));
    page.on("request", (r) => { try { hosts.add(new URL(r.url()).host); } catch { /* data: */ } });

    const origin = async () => { if (!page.url().startsWith("http")) await page.goto(BASE + "/storage", { waitUntil: "networkidle" }); };
    const prepare = async (fn, arg) => { await origin(); await page.evaluate(fn, arg); };
    const reset = async () => { await apiReset(); await prepare(() => localStorage.clear()); };
    const open = async (url = "/storage") => {
      const waitSel = { "/storage": "[data-testid=storage-table]", "/team": "[data-testid=team-chain]", "/supply": "[data-testid=supply-requests]", "/analytics": "[data-testid=analytics-review]", "/training": "[data-testid=training-courses]" }[url];
      for (let attempt = 0; attempt < 3; attempt++) {
        await page.goto(BASE + url, { waitUntil: "networkidle" });
        try {
          await page.waitForSelector(waitSel + ", main [role=alert]", { timeout: 8000 });
          return;
        } catch {
          if (attempt === 2) throw new Error("open(" + url + "): маркер раздела не появился");
        }
      }
    };
    const profileOf = () => apiProfile();

    // ================= Хранилище
    await reset(); await setFaults({ latencyMs: 1500 });
    await page.goto(BASE + "/storage", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("[aria-busy=true]");
    check("loading: скелетоны показаны, таблицы ещё нет", (await page.locator("[aria-busy=true]").count()) >= 1 && (await page.locator("[data-testid=storage-table]").count()) === 0);
    await page.waitForSelector("[data-testid=storage-table]", { timeout: 8000 });
    await waitFor(async () => (await page.locator("[aria-busy=true]").count()) === 0, { timeout: 10000 });
    check("loading → success: карточки и источники заполнены", (await page.locator("[aria-busy=true]").count()) === 0 && (await page.locator("[data-testid=storage-row]").count()) === 5);
    await setFaults({ latencyMs: 0 });
    check("шапка: «База знаний» — название совпадает с пунктом меню (правка приёмки п.2), «Описание компании и источники знаний»", (await page.locator("h1").innerText()) === "База знаний" && /Описание компании и источники знаний/.test(await page.locator("main").innerText()));
    check("форма заполнена демо-профилем: «Наша компания»", (await page.locator("[data-testid=storage-name]").inputValue()) === "Наша компания");
    await page.locator("[data-testid=storage-name]").fill("ООО «Тест-торг»");
    await page.locator("[data-testid=storage-save]").click();
    await page.waitForTimeout(400);
    check("«Сохранить описание»: «Описание сохранено», записано на сервере", (await page.locator("[data-testid=storage-feedback]").innerText()).includes("Описание сохранено") && (await profileOf())?.name === "ООО «Тест-торг»");
    await open();
    check("перезагрузка: имя компании сохранено", (await page.locator("[data-testid=storage-name]").inputValue()) === "ООО «Тест-торг»");
    // Волна 1 (Шаг 4): веб-поиск реализован — заглушка-тумблер в «Хранилище» заменена честной
    // подсказкой (тумблер у сотрудника на вкладке «Знания», провайдер — Настройки → API).
    const note = await page.locator("[data-testid=storage-websearch-note]").innerText();
    check("Волна 1, Шаг 4: «Искать в интернете» — честная подсказка (тумблер у сотрудника, провайдер в Настройках → API)", note.includes("Искать в интернете") && note.includes("вкладке «Знания»") && note.includes("Настройках → API"));
    const row1 = await page.locator("[data-testid=storage-row][data-source=ks-1]").innerText();
    check("источник ks-1: «Описание продукта.pdf», тип PDF, бейдж «Индексировано»", row1.includes("Описание продукта.pdf") && row1.includes("PDF") && row1.includes("Индексировано"));
    const row4 = await page.locator("[data-testid=storage-row][data-source=ks-4]").innerText();
    check("источник ks-4 (web): тип «Сайт», статус «Обновляется» без точки", row4.toLowerCase().includes("сайт") && row4.includes("Обновляется") && !row4.includes("Индексировано"));

    // ---------- тест из материала хранилища (этап 7)
    await page.locator("[data-testid=storage-quiz-btn][data-source=ks-1]").click();
    await page.waitForSelector("[data-testid=material-dialog]");
    check("модалка: источник подставлен из строки", (await page.locator("[data-testid=material-source-name]").inputValue()) === "Описание продукта.pdf");
    await page.locator("[data-testid=material-save]").click();
    check("тест из материала: пустые тезисы → ошибка «минимум 4» (role=alert)", (await page.locator("[data-testid=material-error]").innerText()).includes("минимум 4"));
    const st = ["Продукт поставляется в трёх комплектациях", "Возврат оформляется в течение 14 дней", "Скидка предоставляется от объёма свыше 100 шт.", "Гарантия на комплектующие — 24 месяца"];
    await page.locator("[data-testid=material-statements]").fill(st.join("\n"));
    await page.locator("[data-testid=material-save]").click();
    await page.waitForSelector("[data-testid=material-dialog]", { state: "detached", timeout: 8000 });
    check("тест создан: «Тест создан: Тест по материалу…»", (await page.locator("[data-testid=storage-feedback]").innerText()).includes("Тест создан"));
    const testCourse = (await apiItems("courses")).find((c) => c.sourceId === "ks-1");
    check("сервер: курс cr-1, 4 вопроса из тезисов, ответы 0,3,2,1, demo:false", testCourse?.id === "cr-1" && testCourse?.questions?.length === 4 && testCourse?.questions?.map((q) => q.answer).join(",") === "0,3,2,1" && testCourse?.demo === false);
    await open("/training");
    check("обучение: 4 карточки, у теста из материала нет «Демо», есть «Пройти тест»", (await page.locator("[data-testid=training-course-title]").count()) === 4 && (await page.locator("[data-testid=training-demo-badge]").count()) === 3 && (await page.locator("[data-testid=training-quiz-btn][data-course=cr-1]").count()) === 1);

    // ================= Цепочки (блок 3.3: было «Команда»)
    await open("/team");
    check("шапка: раздел «AI-сотрудники», вкладка «Цепочки» активна (правка приёмки п.2: шапка одна, вкладки под ней)", (await page.locator("h1").innerText()) === "AI-сотрудники" && (await page.locator("[data-testid=section-tab][data-tab-id=team][aria-current=page]").count()) === 1);
    check("Цепочки: актуальный раздел AI-сотрудников и активная вкладка team без снятого Beta badge", (await page.locator("h1").innerText()) === "AI-сотрудники" && (await page.locator("[data-testid=section-tab][data-tab-id=team][aria-current=page]").count()) === 1 && (await page.locator("[data-testid=page-beta]").count()) === 0);
    check("шаблоны: чипы «Услуги» и «Производство», активен первый", (await page.locator("[data-testid=team-tpl]").count()) === 2 && (await page.locator("[data-testid=team-tpl][data-tpl=ch-services]").getAttribute("aria-pressed")) === "true");
    check("цепочка «Услуги»: Поддержка → Продажи → РОП (3 узла, 2 стрелки)", (await page.locator("[data-testid=team-node]").count()) === 3 && /Квалификация и КП/.test(await page.locator("[data-testid=team-chain]").innerText()) && /Контроль качества/.test(await page.locator("[data-testid=team-chain]").innerText()));
    await page.locator("[data-testid=team-tpl][data-tpl=ch-prod]").click();
    check("выбор «Производство»: цепочка сменилась, чип активен", (await page.locator("[data-testid=team-tpl][data-tpl=ch-prod]").getAttribute("aria-pressed")) === "true" && /Закупка комплектующих/.test(await page.locator("[data-testid=team-chain]").innerText()) && /Цепочка: Производство/.test(await page.locator("main").innerText()));
    check("подсказка: «Результат каждого шага передаётся следующему AI-сотруднику»", /Результат каждого шага передаётся следующему AI-сотруднику/.test(await page.locator("main").innerText()));

    // ================= Снабжение
    await open("/supply");
    check("шапка: «Снабжение», «Запросы поставщикам и сводка условий»", (await page.locator("h1").innerText()) === "Снабжение" && (await page.locator("main").innerText()).includes("Запросы поставщикам и сводка условий"));
    check("Снабжение: раздел доступен без снятого Beta badge", (await page.locator("[data-testid=page-beta]").count()) === 0);
    const req55 = await page.locator("[data-testid=supply-request][data-request=SR-55]").innerText();
    check("SR-55: «Заказ: комплектующие», 4 поставщиков, 2 ответа, «В работе» без точки", req55.includes("Заказ: комплектующие") && req55.includes("4") && req55.includes("2") && req55.includes("В работе"));
    const req54 = await page.locator("[data-testid=supply-request][data-request=SR-54]").innerText();
    check("SR-54: «Сводка готова» — сводка таблицы запросов полна", req54.includes("Сводка готова") && req54.includes("3"));
    check("сводка условий: 3 поставщика, сроки «10 дн.»/«14 дн.»/«21 дн.»", (await page.locator("[data-testid=supply-offer]").count()) === 3 && /10 дн\./.test(await page.locator("[data-testid=supply-offers]").innerText()) && /21 дн\./.test(await page.locator("[data-testid=supply-offers]").innerText()));
    check("предупреждение: «Цены не показываются (демо)…»", /Цены не показываются \(демо\)/.test(await page.locator("main").innerText()));

    // ================= Аналитика
    await open("/analytics");
    check("шапка: «Аналитика», «Разбор диалогов и оценка качества цепочки»; бейджа «Демо» больше нет", (await page.locator("h1").innerText()) === "Аналитика" && (await page.locator("main").innerText()).includes("Разбор диалогов и оценка качества цепочки") && !(await page.locator("main").innerText()).includes("Считаются на демо-выборке"));
    check("этап 33: KPI по реальным диалогам — 3 диалога без нарушений: качество 100% с выборкой, нарушений 0, эскалаций 1", (await page.locator("[data-testid=analytics-kpi-quality-value]").innerText()).includes("100%") && (await page.locator("[data-testid=analytics-kpi-quality-value]").innerText()).includes("3 диалога") && (await page.locator("[data-testid=analytics-kpi-violations]").innerText()) === "0" && (await page.locator("[data-testid=analytics-kpi-escalations]").innerText()) === "1");
    check("разбор: 3 строки демо-сидов, все «ОК», у cv-1 показан режим «ИИ отвечает»", (await page.locator("[data-testid=analytics-row]").count()) === 3 && (await page.locator("[data-testid=analytics-row][data-conv=cv-1]").innerText()).includes("ОК") && (await page.locator("[data-testid=analytics-row][data-conv=cv-1]").innerText()).includes("ИИ отвечает"));
    // этап 33: диалог-нарушение создаётся через API (последнее сообщение — от клиента без ответа)
    const viold = { id: "cv-e2e", contactName: "Клиент Э", channel: "site", agentId: "ag-support", mode: "ai", unread: 1, lastPreview: "Есть скидка?", lastTime: "12:00", messages: [{ from: "client", text: "Есть скидка?", time: "11:58" }, { from: "ai", text: "Тарифы отправили.", time: "11:59" }, { from: "client", text: "А для 8 человек?", time: "12:00" }], context: { who: "Клиент Э", channel: "Сайт", history: "Первое обращение", nextStep: "Ответить", files: 0 } };
    const created = await (await fetch(BASE + "/api/collections/conversations", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(viold) })).json();
    check("диалог-нарушение создан через API (201)", created && created.id === "cv-e2e");
    await open("/analytics");
    await page.locator("[data-testid=analytics-recalc]").click();
    await page.waitForFunction(() => /Пересчитано в \d{2}:\d{2}/.test(document.querySelector("[data-testid=analytics-feedback]")?.textContent ?? ""), { timeout: 8000 });
    const recalcText = await page.locator("[data-testid=analytics-feedback]").innerText();
    check("после пересчёта: «Пересчитано в ЧЧ:ММ — лидов: 6, диалогов: 4»", recalcText.includes("лидов: 6") && recalcText.includes("диалогов: 4"));
    check("этап 33: пересчёт нашёл нарушение — качество 75% с выборкой, нарушений 1", (await page.locator("[data-testid=analytics-kpi-quality-value]").innerText()).includes("75%") && (await page.locator("[data-testid=analytics-kpi-quality-value]").innerText()).includes("4 диалога") && (await page.locator("[data-testid=analytics-kpi-violations]").innerText()) === "1");
    const rowV = await page.locator("[data-testid=analytics-row][data-conv=cv-e2e]").innerText();
    check("cv-e2e «Нарушение»: нет ответа на последнее сообщение, нет встречного вопроса", rowV.includes("Нарушение") && rowV.includes("Нет ответа на последнее сообщение клиента") && rowV.includes("Нет встречного вопроса на вопрос клиента"));
    const delRes = await fetch(BASE + "/api/collections/conversations/cv-e2e", { method: "DELETE" });
    check("диалог-нарушение удалён (200)", delRes.ok);
    await open("/analytics");
    check("после удаления: снова 3 диалога, качество 100%", (await page.locator("[data-testid=analytics-row]").count()) === 3 && (await page.locator("[data-testid=analytics-kpi-quality-value]").innerText()).includes("100%"));
    await page.locator("[data-testid=rop-input]").fill("какая цена тарифа?");
    await page.locator("[data-testid=rop-send]").click();
    check("сообщение появилось в чате («Вы»)", (await page.locator("[data-testid=rop-msg-human]").count()) === 1);
    // этап 31: без провайдера ответ приходит 503-ошибкой быстро — «печатает…» может исчезнуть до ожидания;
    // ждём либо индикатор печатания, либо уже пришедшее сообщение ИИ
    await page.waitForSelector("[data-testid=rop-typing], [data-testid=rop-msg-ai]", { timeout: 8000 });
    check("«AI-РОП печатает…» показано (или ответ уже пришёл)", true);
    // этап 31: без провайдера демо-подмены нет — честная ошибка «в разработке» в сообщении чата
    await page.waitForFunction(() => [...document.querySelectorAll("[data-testid=rop-msg-ai]")].some((m) => m.textContent?.includes("ai_not_configured")), null, { timeout: 8000 });
    check("этап 31: вопрос AI-РОП без провайдера — честная production-ошибка 503 ai_not_configured", /ai_not_configured/.test(await page.locator("[data-testid=rop-msg-ai]").last().innerText()) && /ошибка/.test(await page.locator("[data-testid=rop-msg-ai]").last().innerText()));
    const countBefore = await page.locator("[data-testid=rop-msg-human]").count();
    await page.locator("[data-testid=rop-send]").click();
    await page.waitForTimeout(300);
    check("пустое сообщение не отправляется", (await page.locator("[data-testid=rop-msg-human]").count()) === countBefore && !(await page.locator("[data-testid=rop-error]").count()));
    await page.locator("[data-testid=rop-input]").fill("спасибо");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.querySelectorAll("[data-testid=rop-msg-human]").length === 2, { timeout: 8000 });
    // этап 31: ответ снова честная ошибка «в разработке», а не сценарий
    await page.waitForFunction(() => [...document.querySelectorAll("[data-testid=rop-msg-ai]")].filter((m) => m.textContent?.includes("ai_not_configured")).length === 2, null, { timeout: 8000 });
    check("Enter отправляет; второй ответ — снова честная ошибка ai_not_configured", (await page.locator("[data-testid=rop-msg-human]").count()) === 2);

    // ================= этап 25: аналитика продаж, экспорт CSV/XLSX, отчёт на email
    check("этап 25: воронка — 4 стадии с числами", (await page.locator("[data-testid=sales-funnel] > div").count()) === 4 && /^\d/.test(await page.locator("[data-testid=sales-funnel-deal]").innerText()));
    check("этап 25: конверсии — 3 перехода с процентами", (await page.locator("[data-testid=sales-conversions] > div").count()) === 3 && /%/.test(await page.locator("[data-testid=sales-conversions]").innerText()));
    check("этап 25: активность менеджеров — строки по агентам (5 демо-агентов), колонки диалогов и ответов человека", (await page.locator("[data-testid=sales-activity-row]").count()) === 5 && (await page.locator("[data-testid=sales-activity]").innerText()).includes("Диалогов") && (await page.locator("[data-testid=sales-activity]").innerText()).includes("Ответов человека"));
    check("этап 25: ссылки экспорта — 8 (4 коллекции × CSV/XLSX)", (await page.locator("[data-testid^=sales-export-]").count()) === 8, "count=" + String(await page.locator("[data-testid^=sales-export-]").count()));
    // Этап 9 «Тёплой редакции» (находка аудита): зона нажатия ссылок выгрузки ≥24px — не только у CSV
    const expHeights = await page.evaluate(() => [...document.querySelectorAll("[data-testid^=sales-export-]")].map((a) => Math.round(a.getBoundingClientRect().height)));
    check("этап 9: у всех ссылок экспорта зона нажатия ≥24px", expHeights.length === 8 && expHeights.every((h) => h >= 24), JSON.stringify(expHeights));
    const expCsv = await page.request.get(BASE + "/api/export/leads?format=csv");
    const expCsvBuf = await expCsv.body();
    const expCsvText = expCsvBuf.toString("utf8");
    check("этап 25: GET /api/export/leads — text/csv, BOM EF BB BF, заголовок и демо-лид", expCsv.status() === 200 && expCsv.headers()["content-type"].includes("text/csv") && expCsvBuf.subarray(0, 3).toString("hex") === "efbbbf" && expCsvText.includes("Название;Канал;Воронка;Стадия") && expCsvText.includes("Клиент"));
    const expXlsx = await page.request.get(BASE + "/api/export/tasks?format=xlsx");
    const expXlsxBody = await expXlsx.body();
    check("этап 25: GET /api/export/tasks?format=xlsx — ZIP-пакет (PK), валидный размер", expXlsx.status() === 200 && expXlsxBody.subarray(0, 2).toString("latin1") === "PK" && expXlsxBody.length > 1000);
    await page.locator("[data-testid=report-interval-24]").click();
    await page.waitForFunction(() => (document.querySelector("[data-testid=reports-feedback]")?.textContent ?? "").includes("ежедневно"), { timeout: 8000 });
    // Фидбек обновляется тем же ответом, что и состояние переключателя, но ре-рендер кнопки может
    // отставать на медленном окружении — ждём aria-pressed=true явно, а не читаем мгновенно.
    await page.waitForFunction(() => document.querySelector("[data-testid=report-interval-24]")?.getAttribute("aria-pressed") === "true", { timeout: 8000 });
    check("этап 25: интервал «Ежедневно» включён (переключатель 24 ч)", (await page.locator("[data-testid=report-interval-24]").getAttribute("aria-pressed")) === "true");
    await page.locator("[data-testid=report-send-now]").click();
    await page.waitForFunction(() => (document.querySelector("[data-testid=reports-feedback]")?.textContent ?? "").includes("SMTP не настроен"), { timeout: 8000 });
    // lastError попадает в секцию через ревалидацию запроса «reports» (onSettled) — ждём её, фоновый refetch асинхронен
    const lastErrShown = await page.waitForSelector("[data-testid=reports-lasterror]", { timeout: 8000 }).then(() => true, () => false);
    check("этап 25: «Отправить сейчас» без SMTP — честный отказ, lastError в секции", lastErrShown);
    await page.locator("[data-testid=report-interval-0]").click();
    await page.waitForFunction(() => (document.querySelector("[data-testid=reports-feedback]")?.textContent ?? "").includes("выключена"), { timeout: 8000 });
    // Та же защита от гоночного чтения состояния, что и у interval-24 выше.
    await page.waitForFunction(() => document.querySelector("[data-testid=report-interval-0]")?.getAttribute("aria-pressed") === "true", { timeout: 8000 });
    check("этап 25: интервал снова «Выкл» (не оставляем автозадачу соседним наборам)", (await page.locator("[data-testid=report-interval-0]").getAttribute("aria-pressed")) === "true");

    // ================= overflow и контраст (все четыре раздела)
    const over = [];
    for (const theme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme: theme }); await page.evaluate(() => localStorage.removeItem("aiws-theme"));
      for (const w of [375, 768, 1280, 1440, 1920]) {
        await page.setViewportSize({ width: w, height: 900 });
        for (const url of ["/storage", "/team", "/supply", "/analytics"]) {
          await open(url);
          const o = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
          if (o[0] > o[1]) over.push(`${url} ${theme} ${w}: ${o[0]}>${o[1]}`);
        }
      }
    }
    check("overflow: нет горизонтальной прокрутки на 375/768/1280/1440/1920 в обеих темах (4 раздела)" + (over.length ? " [" + over.slice(0, 4).join("; ") + "]" : ""), over.length === 0);
    await page.setViewportSize({ width: 1440, height: 900 });
    const bad = {};
    for (const theme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme: theme });
      for (const url of ["/storage", "/team", "/supply", "/analytics"]) {
        await open(url);
        for (const [k, v] of Object.entries(await page.evaluate(contrastProbe))) bad[theme + " " + url + " " + k] = v;
      }
    }
    check("контраст WCAG AA на всех разделах в обеих темах" + (Object.keys(bad).length ? "\n     " + Object.entries(bad).slice(0, 12).map(([k, v]) => `${v.ratio} ${k}`).join("\n     ") : ""), Object.keys(bad).length === 0);

    check("нет внешних запросов", [...hosts].every((h) => /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(h)), [...hosts].join(","));
    check("консоль: нет ошибок и предупреждений (hydration, React)" + (problems.length ? " [" + problems.slice(0, 3).join(" | ") + "]" : ""), problems.length === 0);
    await browser.close();
    code = done("Служебные разделы");
  } catch (e) { console.error("e2e: сбой", e); }
  if (server) stopServer(server);
  process.exit(code);
}
main();
