/* onboarding-wizard.check.mjs — браузерная проверка Мастера первого запуска (Волна 6, Шаг 22):
   автопоказ в пустом воркспейсе, 4 шага с прогресс-баром, «Пропустить/Назад», создание
   сотрудника из шаблона с текстом знаний (цитирование — шаг 4), веб-виджет с кодом вставки
   и автоправилом маршрутизации, живой тест (честная ошибка без LLM), «Завершить настройку»
   гасит шаги онбординга, автопоказ не повторяется, кнопки на «Обзоре» и в «Справке».
   Запуск: npm run build && node e2e/onboarding-wizard.check.mjs */
import { apiReset, BASE, launch, reporter, startServer, waitReady, waitFor , stopServer } from "./lib/harness.mjs";

const { check, done } = reporter();

async function main() {
  const server = await startServer();
  let code = 1;
  try {
    await waitReady();
    const browser = await launch();
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    const problems = [];
    // 503 от честной ошибки ИИ (production-guard: провайдера нет) — ожидаемый ответ шага 4, не ошибка приложения
    page.on("console", (m) => { if (["error", "warning"].includes(m.type()) && !/Failed to load resource.*status of 503/.test(m.text())) problems.push(m.type() + ": " + m.text().slice(0, 200)); });
    page.on("pageerror", (e) => problems.push("pageerror: " + String(e).slice(0, 200)));

    // ---------- подготовка: демо-данные → удаляем всех сотрудников (пустой воркспейс)
    await apiReset();
    const agents0 = await (await fetch(BASE + "/api/collections/agents")).json();
    for (const a of agents0) {
      const res = await fetch(`${BASE}/api/collections/agents/${a.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("не удалось удалить агента " + a.id + " → " + res.status);
    }

    // ---------- автопоказ: админ вошёл в пустой воркспейс → визард открыт сразу
    await page.goto(BASE + "/overview", { waitUntil: "networkidle" });
    await page.waitForSelector("[data-testid=onboarding-wizard]", { timeout: 10000 });
    check("автопоказ: пустой воркспейс (0 сотрудников) — визард открыт сам, шаг 1 «Мозг»", /Шаг 1 из 4/.test(await page.locator("[data-testid=onboarding-wizard]").innerText()) && (await page.locator("[data-testid=wizard-step-1]").count()) === 1);
    const presets = ["openai", "openrouter", "yandexgpt", "gigachat", "ollama"];
    let presetOk = true;
    for (const id of presets) if ((await page.locator(`[data-testid=wizard-llm-${id}]`).count()) !== 1) presetOk = false;
    check("шаг 1: пресеты LLM — OpenAI, OpenRouter, YandexGPT, GigaChat, локальный Ollama", presetOk);
    check("шаг 1: прогресс-бар с 4 сегментами", (await page.locator("[data-testid=wizard-progress] button").count()) === 4);
    check("шаг 1: «Назад» неактивна на первом шаге, «Пропустить шаг» активна", await page.locator("[data-testid=wizard-back]").isDisabled() && !(await page.locator("[data-testid=wizard-skip]").isDisabled()));

    // ---------- возврат: сегмент 1 → шаг 3 и обратно по прогресс-бару
    await page.locator("[data-testid=wizard-skip]").click();
    await page.waitForSelector("[data-testid=wizard-step-2]");
    check("«Пропустить шаг»: шаг 1 → шаг 2 (шаблоны и загрузка знаний)", (await page.locator("[data-testid=wizard-template-sales-manager]").count()) === 1 && (await page.locator("[data-testid=wizard-knowledge-file]").count()) === 1);
    await page.locator("[data-testid=wizard-step-dot-1]").click();
    await page.waitForSelector("[data-testid=wizard-step-1]");
    check("вернуться: клик по сегменту прогресс-бара возвращает на шаг 1", (await page.locator("[data-testid=wizard-step-1]").count()) === 1);
    await page.locator("[data-testid=wizard-skip]").click();
    await page.waitForSelector("[data-testid=wizard-step-2]");

    // ---------- шаг 2: шаблон «Продажи» + вставленный текст прайса
    await page.locator("[data-testid=wizard-template-sales-manager]").click();
    await page.locator("[data-testid=wizard-knowledge-text]").fill("Консультация — 2 000 ₽\nЛаминирование — 3 500 ₽\nЧистка — 1 500 ₽");
    await page.locator("[data-testid=wizard-agent-create]").click();
    const step2ok = await waitFor(async () => /Сотрудник .* создан; тезисов знаний добавлено: 3/.test(await page.locator("[data-testid=wizard-agent-result]").innerText().catch(() => "")));
    check("шаг 2: сотрудник создан из шаблона, 3 тезиса знаний добавлены", step2ok);
    await page.locator("[data-testid=wizard-next]").click();
    await page.waitForSelector("[data-testid=wizard-step-3]");

    // ---------- шаг 3: веб-виджет → токен, код вставки, автоправило маршрутизации
    await page.locator("[data-testid=wizard-channel-widget]").click();
    await page.locator("[data-testid=wizard-channel-connect]").click();
    const step3ok = await waitFor(async () => /правило маршрутизации/.test(await page.locator("[data-testid=wizard-channel-result]").innerText().catch(() => "")) && (await page.locator("[data-testid=wizard-widget-snippet]").count()) === 1);
    check("шаг 3: виджет подключён, код вставки показан, правило маршрутизации создано", step3ok);
    const snippet = await page.locator("[data-testid=wizard-widget-snippet]").innerText();
    check("шаг 3: код вставки — <script src=/widget.js data-token=…>", snippet.includes("/widget.js") && snippet.includes("data-token="));
    const routingAfter = await (await fetch(BASE + "/api/routing/rules")).json();
    const wizardRule = routingAfter.rules.find((r) => r.id === "wizard-widget");
    const createdAgent = (await (await fetch(BASE + "/api/collections/agents")).json())[0];
    check("шаг 3 (сервер): правило wizard-widget {channel: widget, keywords: [], на созданного сотрудника}", !!wizardRule && wizardRule.channel === "widget" && wizardRule.agentId === createdAgent.id && wizardRule.keywords.length === 0);
    const widgetConfig = await (await fetch(BASE + "/api/widget/config")).json();
    check("шаг 3 (сервер): токен виджета создан и включён", !!widgetConfig.token && widgetConfig.enabled !== false);
    await page.locator("[data-testid=wizard-next]").click();
    await page.waitForSelector("[data-testid=wizard-step-4]");

    // ---------- шаг 4: живой тест — без LLM ответ честный (503 ai_not_configured, не выдуманный текст)
    await page.locator("[data-testid=wizard-test-input]").fill("Сколько стоит консультация?");
    await page.locator("[data-testid=wizard-test-send]").click();
    // ждём, пока «…» заменится ответом/честной ошибкой (503 из production-guard)
    const replySettled = await waitFor(async () => {
      const last = (await page.locator("[data-testid=wizard-test-chat] li").last().innerText().catch(() => "")) || "";
      return last.trim() !== "…" && !last.startsWith("Сотрудник\n…");
    }, { timeout: 45000 });
    const lastReply = await page.locator("[data-testid=wizard-test-chat] li").last().innerText();
    check("шаг 4: мини-чат получил ответ сотрудника (без LLM — честная ошибка контура, не «…»)", replySettled && lastReply.trim().length > 0 && !lastReply.trim().endsWith("…"), lastReply.slice(-160));

    // ---------- завершение: шаги онбординга погашены, локальный флаг поставлен
    await page.locator("[data-testid=wizard-finish]").click();
    await waitFor(async () => (await page.locator("[data-testid=onboarding-wizard]").count()) === 0);
    check("«Завершить настройку»: визард закрылся", (await page.locator("[data-testid=onboarding-wizard]").count()) === 0);
    const onboard = await (await fetch(BASE + "/api/collections/onboarding")).json();
    const agentStepDone = ["agent", "instruct", "kb-test", "channels"].map((id) => onboard.find((s) => s.id === id)?.done);
    check("«Завершить настройку»: шаги онбординга agent/instruct/kb-test/channels погашены", agentStepDone.every((d) => d === true));
    const agentAfter = await (await fetch(`${BASE}/api/collections/agents/${createdAgent.id}`)).json();
    check("шаг 2 (сервер): сотрудник — шаблон продаж, 3 тезиса знаний, инструкция из шаблона", agentAfter.role === "sales" && agentAfter.knowledge.length === 3 && agentAfter.instruction.length > 50);
    const flagSet = await page.evaluate(() => localStorage.getItem("aiws-onboarding-wizard-done"));
    check("автопоказ: флаг «мастер пройден» в localStorage", flagSet === "1");

    // ---------- автопоказ не повторяется; кнопка «Мастер настройки» переоткрывает
    await page.goto(BASE + "/overview", { waitUntil: "networkidle" });
    await page.waitForSelector("[data-testid=journal]");
    await page.waitForTimeout(800);
    check("автопоказ: после завершения визард больше не открывается сам", (await page.locator("[data-testid=onboarding-wizard]").count()) === 0);
    const wizardBtn = page.locator("[data-testid=wizard-open]");
    check("«Обзор»: кнопка «Мастер настройки» в шапке", (await wizardBtn.count()) === 1);
    await wizardBtn.click();
    await page.waitForSelector("[data-testid=onboarding-wizard]");
    // повторное открытие всегда начинается с шага 1 — до шага 2 идём «Пропустить шаг»
    await page.locator("[data-testid=wizard-skip]").click();
    await page.waitForSelector("[data-testid=wizard-step-2]");
    const createLabel = await page.locator("[data-testid=wizard-agent-create]").innerText();
    check("кнопка «Мастер настройки» открывает визард повторно (шаг 2: сотрудник уже создан — кнопка загрузки знаний)", createLabel.includes("Загрузить знания в созданного сотрудника"), createLabel);
    await page.keyboard.press("Escape");

    // ---------- «Справка»: кнопка входа в мастер
    await page.goto(BASE + "/help", { waitUntil: "networkidle" });
    await page.waitForSelector("[data-testid=help-wizard-open]");
    await page.locator("[data-testid=help-wizard-open]").click();
    await page.waitForSelector("[data-testid=onboarding-wizard]");
    check("«Справка»: кнопка «Мастер настройки» открывает визард", (await page.locator("[data-testid=onboarding-wizard]").count()) === 1);
    await page.keyboard.press("Escape");

    check("консоль браузера чистая (без ошибок и предупреждений)", problems.length === 0, problems.join(" | "));

    code = done("onboarding-wizard.check");
    await browser.close();
  } catch (e) {
    console.error("FAIL", e);
    code = 1;
  } finally {
    stopServer(server);
  }
  process.exit(code);
}

main();
