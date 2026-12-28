/* dialogs.check.mjs — браузерные проверки раздела «Диалоги» (этап 3, группа 2): список входящих,
   переписка с чипом режима (ИИ отвечает / Менеджер отвечает / ИИ в режиме чтения), передача диалога
   «Передать менеджеру» / «Вернуть ИИ», отправка сообщения менеджером (переход в режим чтения),
   вложения в диалоге (этап 6): выбор файла, чипы, лимиты 1 МБ и 3 файла, скачивание data-URL,
   вкладки «Почта» (этап 21) и «Telegram» (этап 22): списки, карточки, статусы, лиды, AI.
   сохранение на сервере и после перезагрузки, отправка без текста, превью «📎 имя»,
   панель контекста, мобильный режим список↔переписка, переименование «ИИ-» → «AI-»,
   состояния loading/empty/error/success, overflow, контраст, консоль.
   Этап 16: кнопка «Ответ ИИ» — серверный маршрут /api/ai/reply, честная пометка «демо,
   не LLM» без настроенного провайдера, запись ответа с пометкой на сервере.
   Запуск: npm run build && node e2e/dialogs.check.mjs */
import { contrastProbe } from "./lib/contrast-probe.mjs";
import { apiItems, apiReset, BASE, importSnapshot, launch, reporter, setFaults, startServer, waitReady, waitFor , stopServer } from "./lib/harness.mjs";

const { check, done } = reporter();

async function main() {
  const server = await startServer();
  let code = 1;
  try {
    await waitReady("/dialogs");
    const browser = await launch();
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    const problems = [], hosts = new Set();
    // 503 — намеренный честный ответ сервера (распознавание речи без провайдера, этап 30):
    // в консоль браузера пишется как «Failed to load resource», ошибкой приложения не является
    page.on("console", (m) => { if (["error", "warning"].includes(m.type()) && !/Failed to load resource.*status of 503/.test(m.text())) problems.push(m.type() + ": " + m.text().slice(0, 200)); });
    page.on("pageerror", (e) => problems.push("pageerror: " + String(e).slice(0, 200)));
    page.on("request", (r) => { try { hosts.add(new URL(r.url()).host); } catch { /* data: */ } });

    const origin = async () => { if (!page.url().startsWith("http")) await page.goto(BASE + "/dialogs", { waitUntil: "networkidle" }); };
    const prepare = async (fn, arg) => { await origin(); await page.evaluate(fn, arg); };
    const reset = async () => { await apiReset(); await prepare(() => localStorage.clear()); };
    const open = async (url = "/dialogs") => { await page.goto(BASE + url, { waitUntil: "networkidle" }); await page.waitForSelector("[data-testid=chat-item], main [role=alert], [data-testid=inbox-empty]"); };
    const storageConvos = () => apiItems("conversations");
    const items = page.locator("[data-testid=chat-item]");
    const msgs = page.locator("[data-testid=chat-msg]");
    const chip = page.locator("[data-testid=chat-mode]");
    const input = page.locator("[data-testid=chat-input]");
    const chipText = async () => (await chip.innerText()).trim();

    // ---------- loading: скелетоны, затем данные
    await reset(); await setFaults({ latencyMs: 1500 });
    await page.goto(BASE + "/dialogs", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("[aria-busy=true]");
    check("loading: показаны скелетоны, переписки ещё нет", (await page.locator("[aria-busy=true]").count()) >= 1 && (await items.count()) === 0);
    await page.waitForSelector("[data-testid=chat-item]", { timeout: 8000 });
    await waitFor(async () => (await page.locator("[aria-busy=true]").count()) === 0, { timeout: 10000 });
    check("loading → success: скелетоны исчезли, 3 диалога", (await page.locator("[aria-busy=true]").count()) === 0 && (await items.count()) === 3);
    await setFaults({ latencyMs: 0 });

    // ---------- success: список и выбор по умолчанию
    await reset(); await open();
    const names = await page.locator("[data-testid=chat-item-name]").allInnerTexts();
    check("список: демо-диалоги А/Е/В", JSON.stringify(names) === JSON.stringify(["Клиент А", "Клиент Е", "Клиент В"]), JSON.stringify(names));
    check("по умолчанию открыт первый диалог", (await page.locator("[data-testid=chat-thread]").getAttribute("data-conv-id")) === "cv-1");
    check("режим ai: чип «ИИ отвечает»", (await chipText()) === "ИИ отвечает");
    check("режим ai: поле отключено, плейсхолдер «ИИ ведёт диалог…», отправка отключена", (await input.isDisabled()) && (await input.getAttribute("placeholder")) === "ИИ ведёт диалог…" && (await page.locator("[data-testid=chat-send]").isDisabled()));
    check("режим ai: доступна «Передать менеджеру», «Вернуть ИИ» нет", (await page.locator("[data-testid=chat-takeover]").count()) === 1 && (await page.locator("[data-testid=chat-giveback]").count()) === 0);
    check("в шапке: контакт и «канал · сотрудник»", /Клиент А/.test(await page.locator("[data-testid=chat-thread]").innerText()) && /Telegram · Продажи/.test(await page.locator("[data-testid=chat-thread]").innerText()));

    // ---------- передача менеджеру и отправка сообщения
    await page.locator("[data-testid=chat-takeover]").click();
    await page.waitForFunction(() => document.querySelector("[data-testid=chat-mode]")?.textContent?.trim() === "Менеджер отвечает");
    // запись идёт на сервер через REST: ждём факта записи, а не только оптимистичный UI
    await waitFor(async () => (await storageConvos()).find((c) => c.id === "cv-1")?.mode === "human");
    check("передача: чип «Менеджер отвечает», поле активно с плейсхолдером «Ответ менеджера…»", (await chipText()) === "Менеджер отвечает" && !(await input.isDisabled()) && (await input.getAttribute("placeholder")) === "Ответ менеджера…");
    const before = await msgs.count();
    await input.fill("Проверка отправки сообщения");
    await page.locator("[data-testid=chat-send]").click();
    await page.waitForFunction((n) => document.querySelectorAll("[data-testid=chat-msg]").length === n + 1, before);
    await waitFor(async () => { const cv = (await storageConvos()).find((c) => c.id === "cv-1"); return cv?.mode === "reading" && (cv?.messages?.length ?? 0) === before + 1; });
    const last = msgs.last();
    check("сообщение отправлено: автор «Менеджер», время ЧЧ:ММ", (await last.getAttribute("data-from")) === "human" && /Менеджер · \d{2}:\d{2}/.test(await last.innerText()));
    check("после ответа менеджера диалог в «ИИ в режиме чтения»", (await chipText()) === "ИИ в режиме чтения");
    check("контекст: статус «С менеджером»", (await page.locator("[data-testid=chat-context-status]").innerText()) === "С менеджером");
    check("превью в списке обновилось текстом сообщения", (await items.first().innerText()).includes("Проверка отправки сообщения"));
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForSelector("[data-testid=chat-msg]");
    check("перезагрузка: сообщение и режим сохранены (на сервере)", (await msgs.count()) === before + 1 && (await chipText()) === "ИИ в режиме чтения");

    // ---------- пустая отправка и возврат ИИ
    const saved = await msgs.count();
    await page.locator("[data-testid=chat-send]").click();
    check("пустое поле: сообщение не отправляется", (await msgs.count()) === saved);
    await page.locator("[data-testid=chat-giveback]").click();
    await page.waitForFunction(() => document.querySelector("[data-testid=chat-mode]")?.textContent?.trim() === "ИИ отвечает");
    await waitFor(async () => (await storageConvos()).find((c) => c.id === "cv-1")?.mode === "ai");
    check("возврат ИИ: чип «ИИ отвечает», поле снова отключено", (await chipText()) === "ИИ отвечает" && (await input.isDisabled()));

    // ---------- R5, пункт 5: два независимых поля списка — «Статус» чата и фильтр статуса
    await page.locator("[data-testid=chat-status]").selectOption("В работе");
    await waitFor(async () => (await storageConvos()).find((c) => c.id === "cv-1")?.status === "В работе");
    check("R5, пункт 5: «Статус» чата — независимое поле (Новое/В работе/Обработано), сохраняется в прежнем хранилище", (await storageConvos()).find((c) => c.id === "cv-1")?.status === "В работе" && (await chipText()) === "ИИ отвечает");
    await page.locator("[data-testid=inbox-status-filter]").selectOption("Новое");
    await waitFor(async () => (await page.locator("[data-testid=chat-item]").count()) === 2);
    check("R5, пункт 5: фильтр статуса «Новое» — диалог в «В работе» скрыт, остальные на месте", (await page.locator("[data-testid=chat-item]").count()) === 2);
    await page.locator("[data-testid=inbox-status-filter]").selectOption("all");
    await waitFor(async () => (await page.locator("[data-testid=chat-item]").count()) === 3);

    // ---------- отправка по Enter и второй диалог
    await page.locator("[data-testid=chat-takeover]").click();
    await input.fill("Сообщение через Enter");
    await input.press("Enter");
    await page.waitForFunction((n) => document.querySelectorAll("[data-testid=chat-msg]").length === n + 1, saved);
    await waitFor(async () => (await storageConvos()).find((c) => c.id === "cv-1")?.messages?.length === saved + 1);
    check("Enter отправляет сообщение", (await msgs.last().innerText()).includes("Сообщение через Enter"));

    // ---------- вложения в диалоге (этап 6)
    await reset(); await open();
    await page.locator("[data-testid=chat-takeover]").click();
    await page.waitForFunction(() => document.querySelector("[data-testid=chat-mode]")?.textContent?.trim() === "Менеджер отвечает");
    const fileInput = page.locator("[data-testid=chat-file-input]");
    check("скрепка: доступна в режиме менеджера, скрытое поле файла в DOM", !(await page.locator("[data-testid=chat-attach]").isDisabled()) && (await fileInput.count()) === 1);
    const tiny = { name: "бриф.txt", mimeType: "text/plain", buffer: Buffer.from("Краткое ТЗ по проекту, 2 страницы") };
    await fileInput.setInputFiles([tiny]);
    await page.waitForSelector("[data-testid=chat-file-chip]");
    check("выбранный файл: чип с именем и размером, есть «Убрать»", /бриф\.txt/.test(await page.locator("[data-testid=chat-file-chip]").innerText()) && /\d+ Б/.test(await page.locator("[data-testid=chat-file-chip]").innerText()) && (await page.locator("[data-testid=chat-file-remove]").count()) === 1);
    await page.locator("[data-testid=chat-file-remove]").click();
    check("файл убран: чип исчез", (await page.locator("[data-testid=chat-file-chip]").count()) === 0);
    await fileInput.setInputFiles([tiny]);
    await page.waitForSelector("[data-testid=chat-file-chip]");
    const attachBefore = await msgs.count();
    await input.fill("Отправляю бриф вложением");
    await page.locator("[data-testid=chat-send]").click();
    await page.waitForFunction((n) => document.querySelectorAll("[data-testid=chat-msg]").length === n + 1, attachBefore);
    const savedConv = async () => (await storageConvos()).find((c) => c.id === "cv-1");
    await waitFor(async () => (await savedConv())?.messages?.length === attachBefore + 1);
    const attachMsg = msgs.last();
    check("сообщение с вложением: чип в пузыре с именем и размером", /бриф\.txt/.test(await attachMsg.innerText()) && /\d+ Б/.test(await attachMsg.innerText()));
    check("сервер: сообщение сохранено с вложением (name/size/data)", (await savedConv())?.messages?.at(-1)?.attachments?.[0]?.name === "бриф.txt");
    const attachLink = attachMsg.locator("[data-testid=chat-attachment]");
    check("вложение скачивается: data-URL + download с именем файла", (await attachLink.getAttribute("href"))?.startsWith("data:text/plain;base64,") === true && (await attachLink.getAttribute("download")) === "бриф.txt");
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForSelector("[data-testid=chat-msg]");
    check("перезагрузка: вложение сохранено и снова скачивается", (await page.locator('[data-testid=chat-attachment][data-name="бриф.txt"]').count()) === 1);
    // ограничения лимитов: в «ИИ в режиме чтения» композер активен — менеджер может вкладывать файлы
    await fileInput.setInputFiles([{ name: "big.bin", mimeType: "application/octet-stream", buffer: Buffer.alloc(1048577, 1) }]);
    check("файл больше 1 МБ: ошибка role=alert, вложение не добавлено", (await page.locator("[data-testid=chat-file-error]").innerText()).includes("больше 1 МБ") && (await page.locator("[data-testid=chat-file-chip]").count()) === 0);
    await fileInput.setInputFiles([1, 2, 3, 4].map((i) => ({ name: `f${i}.txt`, mimeType: "text/plain", buffer: Buffer.from("x") })));
    check("больше 3 файлов: ошибка, ничего не добавлено", (await page.locator("[data-testid=chat-file-error]").innerText()).includes("Не больше 3") && (await page.locator("[data-testid=chat-file-chip]").count()) === 0);
    await fileInput.setInputFiles([{ name: "только-файл.txt", mimeType: "text/plain", buffer: Buffer.from("без текста") }]);
    await page.waitForSelector("[data-testid=chat-file-chip]");
    await page.locator("[data-testid=chat-send]").click();
    await page.waitForFunction((n) => document.querySelectorAll("[data-testid=chat-msg]").length === n + 2, attachBefore);
    await waitFor(async () => /📎 только-файл\.txt/.test(await items.first().innerText()));
    check("сообщение без текста, но с вложением: отправляется, превью в списке — «📎 имя»", /📎 только-файл\.txt/.test(await items.first().innerText()));

    await items.nth(1).click();
    await page.waitForFunction(() => document.querySelector("[data-testid=chat-thread]")?.getAttribute("data-conv-id") === "cv-2");
    check("второй диалог: «Клиент Е», сразу «Менеджер отвечает», 3 сообщения", /Клиент Е/.test(await page.locator("[data-testid=chat-thread]").innerText()) && (await chipText()) === "Менеджер отвечает" && (await msgs.count()) === 3);
    check("контекст второго диалога: «Кто обратился» и «Следующий шаг» заполнены", (await page.locator("[data-testid=chat-context]").innerText()).includes("Клиент Е") && (await page.locator("[data-testid=chat-context]").innerText()).includes("Оформить возврат менеджером"));
    // правка приёмки: плашка «Нужен человек» в списке у диалогов, ждущих человека (макет)
    check("правка приёмки: у диалога, ждущего человека, в списке плашка «Нужен человек»", /Нужен человек/.test(await page.locator('[data-testid=chat-item][data-key="chat:cv-2"]').innerText()));
    // П.4.2 этапа 13: плашка цветом «опасность» — точка bg-critical и текст критического токена
    const needHumanColor = await page.evaluate(() => {
      const el = document.querySelector('[data-testid=chat-item][data-key="chat:cv-2"] [data-testid=inbox-need-human]');
      if (!el) return null;
      return { color: getComputedStyle(el).color, dot: getComputedStyle(el.querySelector("span[aria-hidden]")).backgroundColor };
    });
    check("п.4.2 этапа 13: плашка «Нужен человек» цветом «опасность» (текст critical, точка bg-critical)", needHumanColor !== null && needHumanColor.color === "rgb(179, 38, 30)" && needHumanColor.dot === "rgb(179, 38, 30)", JSON.stringify(needHumanColor));
    check("правка приёмки: у диалога, отвечающего ИИ, плашки «Нужен человек» нет — чип «Кто отвечает»", (await page.locator('[data-testid=chat-item][data-key="chat:cv-1"] [data-testid=inbox-need-human]').count()) === 0 && /ИИ/.test(await page.locator('[data-testid=chat-item][data-key="chat:cv-1"] [data-testid=inbox-responder]').innerText()));
    // правка приёмки: в шапке имя клиента и подпись «Канал · Сотрудник» — одной строкой
    const headerOneLine = await page.evaluate(() => {
      const a = document.querySelector("[data-testid=chat-contact-name]")?.getBoundingClientRect();
      const b = document.querySelector("[data-testid=chat-contact-sub]")?.getBoundingClientRect();
      return !!a && !!b && Math.abs((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2) < 4 && a.left < b.left;
    });
    check("правка приёмки: в шапке имя клиента и подпись «Канал · Сотрудник» одной строкой", headerOneLine);
    // правка приёмки п.7: имя и подпись — целиком, без усечения (места не хватает —
    // переносятся статус и кнопки, не имя)
    const headerNotClipped = await page.evaluate(() => {
      const name = document.querySelector("[data-testid=chat-contact-name]");
      const sub = document.querySelector("[data-testid=chat-contact-sub]");
      if (!name || !sub) return false;
      const fits = (el) => el.scrollWidth <= el.clientWidth + 1;
      return fits(name) && fits(sub) && !name.classList.contains("truncate") && !sub.className.includes("truncate");
    });
    check("правка приёмки п.7: имя клиента и подпись не обрезаются (нет ellipsis, ширина по содержимому)", headerNotClipped);
    // Правка приёмки п.7 + п.4.1 этапа 13: колонки (список, тред, «Кто обратился»)
    // тянутся до низа окна — все три колонки одной высоты, отступ от низа < 40px
    const columnsToBottom = await page.evaluate(() => {
      const t = document.querySelector("[data-testid=chat-thread]")?.getBoundingClientRect();
      const c = document.querySelector("[data-testid=chat-context]")?.getBoundingClientRect();
      const l = document.querySelector("[data-testid=inbox-pane-list]")?.getBoundingClientRect();
      if (!t || !c || !l) return false;
      const gap = (b) => window.innerHeight - b;
      return gap(t.bottom) < 40 && gap(c.bottom) < 40 && gap(l.bottom) < 40 && Math.abs(t.height - c.height) < 2;
    });
    check("п.4.1 этапа 13: список, переписка и «Кто обратился» тянутся до низа окна (отступ < 40px, тред и «Кто обратился» одной высоты)", columnsToBottom);
    // правка приёмки: тред и панель «Кто обратился» без общей скруглённой рамки — колонки
    // на всю высоту, разделены тонкой вертикальной линией
    const flatColumns = await page.evaluate(() => {
      const t = document.querySelector("[data-testid=chat-thread]")?.getBoundingClientRect();
      const c = document.querySelector("[data-testid=chat-context]")?.getBoundingClientRect();
      const th = document.querySelector("[data-testid=chat-thread]");
      const ch = document.querySelector("[data-testid=chat-context]");
      if (!t || !c || !th || !ch) return false;
      const rounded = getComputedStyle(th).borderTopLeftRadius === "0px" && getComputedStyle(ch).borderTopLeftRadius === "0px";
      return rounded && Math.abs(t.height - c.height) < 2 && c.left - t.right >= 0 && c.left - t.right < 2;
    });
    check("правка приёмки: тред и «Кто обратился» без скругления, одной высоты, вплотную (линию даёт divide-x)", flatColumns);
    const crmHref = await page.locator("[data-testid=chat-open-crm]").getAttribute("href");
    check("«Открыть в CRM» ведёт на /crm с лидом этого контакта (Клиент Е → LD-1035)", /^\/crm(\?lead=LD-\d+)?$/.test(crmHref ?? "") && (crmHref ?? "").includes("LD-1035"), crmHref);

    // ---------- переименование
    check("переименование: «ИИ-» на странице нет, в сайдбаре «AI-сотрудники»", !(await page.locator("body").innerText()).includes("ИИ-") && /AI-сотрудники/.test(await page.locator("aside nav").innerText()));

    // ---------- мобильный режим: список ↔ переписка
    await reset(); await open();
    await page.setViewportSize({ width: 375, height: 800 });
    check("мобильный: показан список, переписка скрыта", (await page.locator("[data-testid=inbox-pane-list]").isVisible()) && !(await page.locator("[data-testid=chat-thread]").isVisible()));
    await items.first().click();
    await page.waitForSelector("[data-testid=chat-thread]", { state: "visible" });
    check("мобильный: после выбора показана переписка, список скрыт, есть «назад»", (await page.locator("[data-testid=chat-thread]").isVisible()) && !(await page.locator("[data-testid=inbox-pane-list]").isVisible()) && (await page.locator("[data-testid=chat-back]").isVisible()));
    await page.locator("[data-testid=chat-back]").click();
    check("мобильный: «назад» возвращает к списку", (await page.locator("[data-testid=inbox-pane-list]").isVisible()) && !(await page.locator("[data-testid=chat-thread]").isVisible()));
    await page.setViewportSize({ width: 1440, height: 900 });

    // ---------- overflow и контраст
    const over = [];
    for (const theme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme: theme }); await page.evaluate(() => localStorage.removeItem("aiws-theme"));
      for (const w of [375, 768, 1280, 1440, 1920]) {
        await page.setViewportSize({ width: w, height: 900 });
        await open(); const o = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
        if (o[0] > o[1]) over.push(`dialogs ${theme} ${w}: ${o[0]}>${o[1]}`);
      }
    }
    check("overflow: нет горизонтальной прокрутки на 375/768/1280/1440/1920 в обеих темах" + (over.length ? " [" + over.join("; ") + "]" : ""), over.length === 0);
    await page.setViewportSize({ width: 1440, height: 900 });
    const bad = {};
    for (const theme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme: theme }); await open();
      for (const [k, v] of Object.entries(await page.evaluate(contrastProbe))) bad[theme + " " + k] = v;
    }
    check("контраст WCAG AA на разделе в обеих темах" + (Object.keys(bad).length ? "\n     " + Object.entries(bad).slice(0, 5).map(([k, v]) => `${v.ratio} ${k}`).join("\n     ") : ""), Object.keys(bad).length === 0);

    // этап 16 + 31: «Ответ ИИ» — серверный маршрут /api/ai/reply; без провайдера демо-подмены нет — честная ошибка «в разработке»
    await reset(); await open();
    await page.locator("[data-testid=chat-ai-reply]").click();
    await page.waitForSelector("[data-testid=chat-ai-error]", { timeout: 8000 });
    check("этап 31: «Ответ ИИ» без провайдера — честная production-ошибка 503 ai_not_configured", (await page.locator("[data-testid=chat-ai-error]").innerText()).includes("ai_not_configured"));

    // ---------- этап 30: голос и мультимодальность — изображение от клиента, vision-пометка, STT
    await reset(); await open();
    const pngB64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
    // Клиент прислал фото (как это делают каналы этапов 21–22): вложение в client-сообщение
    await importSnapshot({
      version: 1,
      CONVERSATIONS: [{
        id: "cv-e2e30", contactName: "Клиент с фото", channel: "site", agentId: "ag-sales", mode: "ai",
        unread: 1, lastPreview: "Что на фото?", messages: [
          { from: "client", text: "Что на фото?", time: "12:00", attachments: [{ name: "photo.png", size: pngB64.length, mime: "image/png", data: pngB64 }] },
          { from: "ai", text: "Здравствуйте!", time: "12:01" }
        ],
        context: { who: "Клиент с фото", channel: "Сайт", history: "Обратился через сайт", nextStep: "Ответить по фото", files: 1 }
      }]
    });
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForSelector("[data-testid=chat-image]", { timeout: 8000 });
    check("этап 30: изображение клиента отображается в ленте (chat-image)", (await page.locator("[data-testid=chat-image]").count()) === 1);
    // «Ответ ИИ» по сообщению с изображением: без провайдера — та же честная ошибка «в разработке» (этап 31)
    await page.locator("[data-testid=chat-ai-reply]").click();
    await page.waitForSelector("[data-testid=chat-ai-error]", { timeout: 8000 });
    check("этап 30/31: vision-запрос без провайдера — честная production-ошибка 503 ai_not_configured, текст не выдумывается", (await page.locator("[data-testid=chat-ai-error]").innerText()).includes("ai_not_configured"));
    // STT: аудиофайл без настроенного провайдера — честная ошибка 503, текст не выдумывается
    await page.locator("[data-testid=chat-file-input]").setInputFiles({ name: "voice.webm", mimeType: "audio/webm", buffer: Buffer.from("RIFF0000WEBMVP8K", "utf8") });
    await page.waitForSelector("[data-testid=chat-stt-error]", { timeout: 8000 });
    const sttError = await page.locator("[data-testid=chat-stt-error]").innerText();
    check("этап 30: распознавание голоса без провайдера — честная ошибка (текст не выдумывается)", sttError.includes("Распознавание речи"));
    // Микрофон в headless-браузере недоступен — честное сообщение, запись не начинается
    // (композер активен только в режиме менеджера)
    await page.locator("[data-testid=chat-takeover]").click();
    await page.waitForSelector("[data-testid=chat-mic]:not([disabled])", { timeout: 8000 });
    await page.locator("[data-testid=chat-mic]").click();
    await page.waitForFunction(() => (document.querySelector("[data-testid=chat-stt-error]")?.textContent ?? "").includes("Микрофон недоступен"), { timeout: 8000 });
    check("этап 30: кнопка микрофона без доступа к устройству — честное сообщение", true);

    // ---------- этап 21: почта в едином списке (R5, пункт 5) — статусы, привязка к лиду, AI с честными пометками
    await reset(); await open();
    await page.locator('[data-testid=inbox-chip][data-source=mail]').click();
    await page.waitForSelector("[data-testid=inbox-empty]");
    check("R5, пункт 5: чип «Почта» на пустой почте — честное пустое состояние единого списка", await page.locator("[data-testid=inbox-empty]").isVisible());
    const email = {
      id: "em-e2e1", accountId: "acc-e2e", folder: "INBOX", uid: 10, messageId: "<e2e1@test>",
      from: "Иван Тестов <ivan@test>", to: "sales@test", subject: "Вопрос о тарифах",
      date: Date.parse("2026-11-23T10:00:00Z"), body: "Здравствуйте, нужны цены и сроки.",
      status: "Новое", leadId: null, category: null, categorySource: null, attachments: []
    };
    await importSnapshot({ version: 1, EMAILS: [email] });
    await open();
    check("R5, пункт 5: письмо из хранилища в едином списке (чип «Все», один заголовок страницы)", (await page.locator("[data-testid=mail-item]").count()) === 1 && (await page.locator("h1").count()) === 1);
    await page.locator('[data-testid=inbox-chip][data-source=mail]').click();
    await page.waitForSelector("[data-testid=mail-item]");
    check("R5, пункт 5: чип «Почта» оставляет только письма, в строке есть чипы статуса и «Кто отвечает»", (await page.locator("[data-testid=chat-item]").count()) === 0 && (await page.locator("[data-testid=mail-item] [data-testid=inbox-status]").innerText()).includes("Новое") && (await page.locator("[data-testid=mail-item] [data-testid=inbox-responder]").innerText()).includes("ИИ"));
    await page.locator("[data-testid=mail-item]").click();
    await page.waitForSelector("[data-testid=mail-card]");
    check("этап 21: карточка письма показывает тему и тело", (await page.locator("[data-testid=mail-body]").innerText()).includes("цен"));
    // статус → «В работе» сохраняется на сервере (коллекция EMAILS)
    await page.locator("[data-testid=mail-status]").selectOption("В работе");
    await waitFor(async () => (await apiItems("emails"))[0]?.status === "В работе");
    check("этап 21: смена статуса сохраняется на сервере", (await apiItems("emails"))[0]?.status === "В работе");
    // R5, пункт 5: «Кто отвечает» — независимое поле письма (не статус)
    await page.locator("[data-testid=mail-responder]").selectOption("human");
    await waitFor(async () => (await apiItems("emails"))[0]?.responder === "human");
    check("R5, пункт 5: «Кто отвечает» письма — независимое поле (ИИ/Менеджер/ИИ в режиме чтения), сохраняется в прежнем хранилище", (await apiItems("emails"))[0]?.responder === "human" && (await apiItems("emails"))[0]?.status === "В работе");
    await page.locator('[data-testid=inbox-status-filter]').selectOption("В работе");
    await waitFor(async () => (await page.locator("[data-testid=mail-item]").count()) === 1);
    check("R5, пункт 5: фильтр статуса находит письмо в «В работе» из единого списка", (await page.locator("[data-testid=mail-item]").count()) === 1);
    await page.locator('[data-testid=inbox-status-filter]').selectOption("all");
    // Production guard forbids scripted classification when no provider is configured.
    await page.locator("[data-testid=mail-ai-classify]").click();
    await page.waitForSelector("[data-testid=mail-ai-note]", { timeout: 8000 });
    const mailNote = await page.locator("[data-testid=mail-ai-note]").innerText();
    check("этап 21: классификация без провайдера — 503 ai_not_configured, scripted category не записана", mailNote.includes("ai_not_configured") && (await page.locator("[data-testid=mail-category]").count()) === 0 && (await apiItems("emails"))[0]?.categorySource == null);
    // привязка к лиду
    await page.locator("[data-testid=mail-lead]").selectOption({ index: 1 });
    await waitFor(async () => Boolean((await apiItems("emails"))[0]?.leadId));
    check("этап 21: привязка к лиду сохраняется", Boolean((await apiItems("emails"))[0]?.leadId));

    // ---------- этап 22: Telegram в едином списке (R5, пункт 5) — статусы, привязка к лиду, AI с честными пометками
    await reset(); await open();
    await page.locator('[data-testid=inbox-chip][data-source=telegram]').click();
    await page.waitForSelector("[data-testid=inbox-empty]");
    check("R5, пункт 5: чип «Telegram» на пустом канале — честное пустое состояние", await page.locator("[data-testid=inbox-empty]").isVisible());
    const tgMsg = {
      id: "tg-e2e1", botId: "bot-e2e", chatId: "555111", chatType: "private", messageId: "555111:42",
      from: "Иван Тестов (@ivan_test)", username: "ivan_test",
      date: Date.parse("2026-11-25T10:00:00Z"), text: "Здравствуйте, нужны цены и сроки.",
      status: "Новое", leadId: null, category: null, categorySource: null, attachments: []
    };
    await importSnapshot({ version: 1, TG_MESSAGES: [tgMsg] });
    await open();
    await page.locator('[data-testid=inbox-chip][data-source=telegram]').click();
    await page.waitForSelector("[data-testid=tg-item]");
    check("R5, пункт 5: сообщение из хранилища в едином списке, чип «Telegram»", (await page.locator("[data-testid=tg-item]").count()) === 1);
    await page.locator("[data-testid=tg-item]").click();
    await page.waitForSelector("[data-testid=tg-card]");
    check("этап 22: карточка показывает текст и chat id", (await page.locator("[data-testid=tg-body]").innerText()).includes("цен") && (await page.locator("[data-testid=tg-card]").innerText()).includes("555111"));
    await page.locator("[data-testid=tg-status]").selectOption("В работе");
    await waitFor(async () => (await apiItems("tg-messages"))[0]?.status === "В работе");
    check("этап 22: смена статуса сохраняется на сервере (коллекция tg-messages)", (await apiItems("tg-messages"))[0]?.status === "В работе");
    // R5, пункт 5: «Кто отвечает» — независимое поле Telegram-сообщения
    await page.locator("[data-testid=tg-responder]").selectOption("reading");
    await waitFor(async () => (await apiItems("tg-messages"))[0]?.responder === "reading");
    check("R5, пункт 5: «Кто отвечает» Telegram — независимое поле, сохраняется в прежнем хранилище", (await apiItems("tg-messages"))[0]?.responder === "reading");
    await page.locator("[data-testid=tg-ai-classify]").click();
    await page.waitForSelector("[data-testid=tg-ai-note]", { timeout: 8000 });
    check("этап 22: классификация без провайдера — 503 ai_not_configured, scripted category не записана", (await page.locator("[data-testid=tg-ai-note]").innerText()).includes("ai_not_configured") && (await page.locator("[data-testid=tg-category]").count()) === 0 && (await apiItems("tg-messages"))[0]?.categorySource == null);
    await page.locator("[data-testid=tg-lead]").selectOption({ index: 1 });
    await waitFor(async () => Boolean((await apiItems("tg-messages"))[0]?.leadId));
    check("этап 22: привязка к лиду сохраняется (перепривязка/отвязка тем же селектом)", Boolean((await apiItems("tg-messages"))[0]?.leadId));

    // ---------- R6 блок D: семантические фильтры из подпунктов сайдбара (?filter=)
    await apiReset();
    const chatsD = await apiItems("conversations");
    const needHumanD = chatsD.filter((c) => c.mode === "human" && (c.status ?? "Новое") !== "Обработано");
    await page.goto(BASE + "/dialogs?filter=need-human", { waitUntil: "networkidle" });
    await page.waitForSelector("[data-testid=inbox-list], [data-testid=inbox-empty]");
    const listD = await page.locator("[data-testid=inbox-list] li").count();
    check("R6 D: ?filter=need-human — список показывает только эскалации (режим «Менеджер отвечает», не «Обработано»)", listD === needHumanD.length, `список ${listD}, ожидалось ${needHumanD.length}`);
    check("R6 D: ?filter=need-human — плашка семантического фильтра с названием", /Требуют человека/.test(await page.locator("[data-testid=inbox-semantic-filter]").innerText()));
    check("R6 D: сброс семантического фильтра возвращает полный список", await (async () => { await page.locator("[data-testid=inbox-semantic-filter] button").click(); await page.waitForTimeout(400); return (await page.locator("[data-testid=inbox-list] li").count()) > listD && !page.url().includes("filter="); })());
    const unansweredD = chatsD.filter((c) => {
      const last = c.messages[c.messages.length - 1];
      return last && last.from === "client" && (c.status ?? "Новое") !== "Обработано";
    }).length;
    await page.goto(BASE + "/dialogs?filter=unanswered", { waitUntil: "networkidle" });
    await page.waitForSelector("[data-testid=inbox-list], [data-testid=inbox-empty]");
    const listU = await page.locator("[data-testid=inbox-list] li").count();
    check("R6 D: ?filter=unanswered — последнее сообщение от клиента, не «Обработано» (тот же предикат, что счётчик сайдбара)", listU === unansweredD, `список ${listU}, ожидалось ${unansweredD}`);
    check("R6 D: неизвестный ?filter= не выдумывает фильтр (полный список, без плашки)", await (async () => { await page.goto(BASE + "/dialogs?filter=mine", { waitUntil: "networkidle" }); await page.waitForSelector("[data-testid=inbox-list], [data-testid=inbox-empty]"); return (await page.locator("[data-testid=inbox-semantic-filter]").count()) === 0; })());

    check("нет внешних запросов", [...hosts].every((h) => /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(h)), [...hosts].join(","));
    check("консоль: нет ошибок и предупреждений (hydration, React)" + (problems.length ? " [" + problems.slice(0, 3).join(" | ") + "]" : ""), problems.length === 0);
    await browser.close();
    code = done("DIALOGS");
  } catch (e) { console.error("e2e: сбой", e); }
  if (server) stopServer(server);
  process.exit(code);
}
main();
