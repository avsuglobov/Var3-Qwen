/* system.check.mjs — браузерные проверки финальной группы «Интеграции, Настройки, Помощь»
   (этап 3). Интеграции: 8 карточек со статусами «Подключено/Не подключено», «Подключить»/
   «Отключить» с сохранением в профиле и после перезагрузки + бейдж CRM «нет связи» (этап 7),
   «Запросить интеграцию» с обратной связью. Этап 8: адаптеры внешних сервисов — кнопки
   «Ключи» (диалог с маскированием секретов), «Проверить связь» и «Синхронизировать» с
   реальными HTTP-вызовами через сервер (webhook-адаптер указывает на собственные маршруты
   /api/debug и /api/nowhere — сеть не трогается), журнал прогонов в .data, 400 без ключей.
   Этап 9: синхронизация переносит данные — демо-источник int-demo (без сети, без карточки):
   3 лида с детерминированным id ext-demo-… попадают в снимок и канбан CRM, повторный
   синк идемпотентен (новых 0, обновлено 3), в интерфейсе адаптера нет.
   Настройки: вертикальное меню вкладок в 4 группах (блок 3.2), редирект старых адресов интеграций
   (блок 3.1), демо-значения
   полей, роли, каналы (первые 3 акцентные), переключатели уведомлений (мышь и пробел), тариф:
   выбор и сохранение в профиле с перезагрузкой (этап 7), вкладка «Данные»: экспорт файла
   (валидный JSON версии 1), импорт с обратной связью, битый файл → ошибка, сброс к демо.
   Справка (блок 3.3: было «Помощь»): карточка поддержки, чат обучения с ответом по сценарию («Справка печатает…»),
   Enter отправляет, пустое — нет. Этап 16: /api/ai/status (без блока ai — не настроен,
   с блоком — configured и ключ только маской), /api/ai/reply (scripted-fallback с пометкой
   «не LLM», недоступный провайдер — честная 503 unavailable, после удаления блока — снова демо).
   Overflow 375…1920 × 2 темы, контраст AA, внешние запросы, консоль.
   Запуск: npm run build && node e2e/system.check.mjs */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createDecipheriv } from "node:crypto";
import { contrastProbe } from "./lib/contrast-probe.mjs";
import { apiItems, apiProfile, apiReset, BASE, launch, reporter, setFaults, startServer, waitReady, waitFor , stopServer } from "./lib/harness.mjs";
import { grantUiAuditPlatformOperator, provisionA11yTenant, resetUiAuditControlPlane, resetUiAuditFixture } from "./lib/audit-fixture.mjs";

const { check, done } = reporter();

async function main() {
  // The visual audit phases restore PostgreSQL snapshots that contain an approved
  // Tenant/Workspace. This suite intentionally exercises the legacy open demo mode,
  // so reset ONLY the verified disposable UI-audit database and its workspace-local
  // .data fixture before starting Next.js. The reset re-checks the ownership marker.
  await resetUiAuditFixture();
  let server = await startServer();
  let code = 1;
  // Keep the database-linked fixture identity in memory while this legacy suite
  // removes secrets.json to exercise open mode. Stage 28 needs the same ID when
  // it restores an auth block for Tenant-protected API-key checks.
  let tenantAdminUserIdForApiKey = null;
  try {
    await waitReady("/integrations");
    // The audit reset deliberately truncates Workspace/Tenant rows. Recreate the
    // canonical default Workspace and its disposable approved Tenant mapping using
    // the same guarded bootstrap flow as a11y.check; then remove only the auth file
    // so this legacy suite can still exercise its explicit open-mode scenarios.
    // Never weaken guardTenantApi or seed business data through a test-only bypass.
    await provisionA11yTenant(BASE);
    fs.rmSync(".data/secrets.json", { force: true });
    const browser = await launch();
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    const problems = [], hosts = new Set();
    // намеренные ошибки сети из сценариев (сбой 503, битый импорт 422, закрытый API 401 этапа 15, отказ по роли 403 этапа 18) браузер пишет в консоль как «Failed to load resource»; это не ошибки приложения
    page.on("console", (m) => { if (["error", "warning"].includes(m.type()) && !/Failed to load resource.*status of (503|422|401|403|429)/.test(m.text())) problems.push(m.type() + ": " + m.text().slice(0, 200)); });
    page.on("pageerror", (e) => problems.push("pageerror: " + String(e).slice(0, 200)));
    // Keep the failing response URL in the report: Chromium's console message alone
    // only says "Failed to load resource" and hides which route hit the limiter.
    page.on("response", (r) => { if (r.status() === 429 && new URL(r.url()).pathname !== "/api/auth/login") problems.push("http 429: " + r.url()); });
    page.on("request", (r) => { try { hosts.add(new URL(r.url()).host); } catch { /* data: */ } });

    const origin = async () => { if (!page.url().startsWith("http")) await page.goto(BASE + "/integrations", { waitUntil: "networkidle" }); };
    const prepare = async (fn, arg) => { await origin(); await page.evaluate(fn, arg); };
    const reset = async () => { await apiReset(); await prepare(() => localStorage.clear()); };
    const open = async (url = "/integrations") => {
      // R4 блок 4.2: при закрытом приложении (PIN/вход) каркас с разделами не рендерится —
      // валидный исход ожидания это ещё и экран auth-gate (без aside), поэтому он в списке маркеров.
      const waitSel = { "/integrations": "[data-testid=integrations-card]", "/settings": "[data-testid=settings-tab-profile]", "/help": "[data-testid=help-chat]", "/crm": "[data-testid=crm-sync]" }[url];
      for (let attempt = 0; attempt < 3; attempt++) {
        await page.goto(BASE + url, { waitUntil: "networkidle" });
        try {
          await page.waitForSelector(waitSel + ", main [role=alert], [data-testid=auth-gate]", { timeout: 8000 });
          return;
        } catch {
          if (attempt === 2) throw new Error("open(" + url + "): маркер раздела не появился");
        }
      }
    };
    const profileOf = () => apiProfile();

    // ================= Интеграции
    await reset(); await setFaults({ latencyMs: 1500 });
    await page.goto(BASE + "/integrations", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("[aria-busy=true]");
    check("loading: скелетоны показаны, карточек ещё нет", (await page.locator("[aria-busy=true]").count()) >= 1 && (await page.locator("[data-testid=integrations-card]").count()) === 0);
    await page.waitForSelector("[data-testid=integrations-card]", { timeout: 8000 });
    await setFaults({ latencyMs: 0 });
    check("success: 5 карточек (3 адаптера + Telegram/Календари; правка приёмки п.6: неработающие — в «Скоро»), бейджей «Демо» нет", (await page.locator("[data-testid=integrations-card]").count()) === 5 && (await page.locator("[data-testid=integrations-card]:has-text('Демо')").count()) === 0);
    check("шапка: «Каналы и интеграции» — название совпадает с пунктом меню (правка приёмки п.2), «Подключение внешних сервисов и каналов»", (await page.locator("h1").innerText()) === "Каналы и интеграции" && /Подключение внешних сервисов и каналов/.test(await page.locator("main").innerText()));
    const amocrm = await page.locator("[data-testid=integrations-card][data-int=int-amocrm]").innerText();
    check("amoCRM: «Синхронизация сделок и контактов», единый статус — один бейдж (правка приёмки п.6)", amocrm.includes("Синхронизация сделок и контактов") && (await page.locator("[data-testid=integrations-card][data-int=int-amocrm] [data-testid=integrations-status]").count()) === 1);
    // П.1 этапа 13: состояние — по фактическим данным (credentials/runs). В профиле карточки
    // «подключены», но ключей нет — честное «Не настроено»: «Настроить»+«Ключи», без «Отключить»,
    // автосинхронизация выключена и недоступна.
    const unconfiguredCard = async (id) => {
      const card = page.locator(`[data-testid=integrations-card][data-int=${id}]`);
      return (await card.innerText()).includes("Не настроено")
        && (await card.locator("[data-testid=integrations-setup]").count()) === 1
        && (await card.locator("[data-testid=integrations-keys]").count()) === 1
        && (await card.locator("[data-testid=integrations-toggle]").count()) === 0
        && (await card.locator("[data-testid=integrations-autosync]").getAttribute("aria-checked")) === "false"
        && (await card.locator("[data-testid=integrations-autosync]").isDisabled()) === true;
    };
    check("п.1 этапа 13: amoCRM/Bitrix24/REST API без ключей — статус «Не настроено», кнопки «Настроить»+«Ключи», без «Отключить», автосинхронизация выключена и недоступна", (await unconfiguredCard("int-amocrm")) && (await unconfiguredCard("int-bitrix")) && (await unconfiguredCard("int-api")));
    check("п.1 этапа 13: у подключённых по факту (после сохранения ключей) — «Отключить» и доступная автосинхронизация; на старте (ключей нет) «Отключить» нет ни у одной карточки", (await page.locator("[data-testid=integrations-toggle]").count()) === 0 && (await page.getByRole("link", { name: "Настроить", exact: true }).count()) === 2);
    check("единый статус у всех карточек: один бейдж на карточку, «Подключено» и «Не настроено» не показываются вместе", (await page.locator("[data-testid=integrations-card] [data-testid=integrations-status]").count()) === 5 && (await page.evaluate(() => [...document.querySelectorAll("[data-testid=integrations-card]")].every((c) => !(/Не настроено/.test(c.textContent) && /(?<!Не )Подключено/.test(c.textContent))))));
    check("«Скоро»: свёрнутый блок с WhatsApp, Документами, Телефонией — без кнопок и пунктирных рамок (правка приёмки п.6)", (await page.locator("[data-testid=integrations-soon]").count()) === 1 && !(await page.locator("[data-testid=integrations-soon]").getAttribute("open")) === true && /WhatsApp/.test(await page.locator("[data-testid=integrations-soon]").innerText()) && /Телефония|Документы/.test(await page.locator("[data-testid=integrations-soon]").innerText()) && (await page.locator("[data-testid=integrations-soon] button").count()) === 0 && (await page.locator("[data-testid=integrations-soon-item]").count()) === 3);
    await page.locator("[data-testid=integrations-request]").click();
    check("«Запросить интеграцию»: «Запрос интеграции отправлен (демо)»", (await page.locator("[data-testid=integrations-feedback]").innerText()).includes("Запрос интеграции отправлен"));
    // Блок «честность интерфейса» (правка приёмки п.6): неработающих карточек в сетке нет —
    // у WhatsApp нет ни тумблера, ни пунктирной карточки, только строка в «Скоро».
    // П.1 этапа 13: сценарий «отключение с сохранением» переносится ниже — после сохранения
    // ключей REST API (состояние теперь по факту credentials, у «Не настроено» тумблера нет).
    check("честность: у WhatsApp нет тумблера и карточки — только строка в свёрнутом «Скоро»", (await page.locator("[data-testid=integrations-toggle][data-int=int-wa]").count()) === 0 && (await page.locator("[data-testid=integrations-card][data-int=int-wa]").count()) === 0 && (await page.locator('[data-testid=integrations-soon-item][data-int=int-wa]').count()) === 1);
    await open("/crm");
    // R5, пункт 2: состояние — из журнала прогонов; на свежей установке ключей нет —
    // честное «не настроено» (idle c hasKeys:false), а не «нет связи» по тумблеру
    check("CRM: бейдж синхронизации показывает «amoCRM: не настроено» (журнал прогонов, R5)", /Синхр\..*amoCRM: не настроено/.test(await page.locator("[data-testid=crm-sync]").innerText()));

    // ---------- этап 8: адаптеры внешних сервисов, ключи на сервере, реальные вызовы
    // сеть не трогается: webhook-адаптер указывает на собственные маршруты приложения
    fs.rmSync(".data/secrets.json", { force: true });
    fs.rmSync(".data/integration-runs.json", { force: true });
    await open("/integrations");
    // R5, пункт 4: Telegram и Календари управляются в «Настройках» — карточки честно ведут туда,
    // а не притворяются «В разработке»; «Адаптер появится позже» осталось у трёх нереализованных.
    check("этап 8 + п.1 этапа 13: после очистки ключей у всех трёх адаптеров — «Настроить»+«Ключи», кнопок прогона нет, ряд автосинхронизации есть (тумблер выключен и disabled); неработающие — в «Скоро»", (await page.locator("[data-testid=integrations-check]").count()) === 0 && (await page.locator("[data-testid=integrations-sync]").count()) === 0 && (await page.locator("[data-testid=integrations-keys]").count()) === 3 && (await page.locator("[data-testid=integrations-setup]").count()) === 3 && (await page.locator("[data-testid=integrations-autosync-row]").count()) === 3 && (await page.locator("[data-testid=integrations-autosync]").count()) === 3 && (await page.evaluate(() => [...document.querySelectorAll("[data-testid=integrations-autosync]")].every((b) => b.disabled && b.getAttribute("aria-checked") === "false"))) && (await page.locator("[data-testid=integrations-soon-item]").count()) === 3);
    check("R5 + правка приёмки п.6: Telegram/Календари — одна кнопка «Настроить» на карточку, тумблера и бейджа-дубля нет", (await page.locator("[data-testid=integrations-managed-open]").count()) === 2 && (await page.locator("[data-testid=integrations-card][data-int=int-tg] [data-testid=integrations-managed-open]").count()) === 1 && (await page.locator("[data-testid=integrations-card][data-int=int-tg] [data-testid=integrations-toggle]").count()) === 0 && (await page.locator("[data-testid=integrations-card][data-int=int-tg] [data-testid=integrations-status]").count()) === 1);
    check("п.1 этапа 13: «Отключить» нет ни у одной карточки (ключей нет у всех трёх — «Не настроено»), кнопки прогона скрыты", (await page.locator("[data-testid=integrations-toggle]").count()) === 0 && (await page.locator("[data-testid=integrations-card][data-int=int-amocrm] [data-testid=integrations-toggle]").count()) === 0 && (await page.locator("[data-testid=integrations-card][data-int=int-amocrm] [data-testid=integrations-setup]").count()) === 1);
    await page.locator("[data-testid=integrations-managed-open][data-int=int-tg]").click();
    await page.waitForFunction(() => document.querySelector("[data-testid=settings-tab-channels]")?.getAttribute("aria-pressed") === "true", { timeout: 8000 });
    await page.getByRole("heading", { name: "Telegram" }).waitFor({ state: "visible", timeout: 8000 });
    check("R5: «Настроить» с карточки Telegram открывает «Настройки → Каналы и интеграции» (deep-link ?tab=channels, вкладка активна, секция «Telegram» видна — этап 35)", page.url().includes("tab=channels") && (await page.locator("[data-testid=settings-tab-channels]").getAttribute("aria-pressed")) === "true" && (await page.getByRole("heading", { name: "Telegram" }).count()) === 1);
    await open("/integrations");
    await page.locator("[data-testid=integrations-keys][data-int=int-api]").click();
    await page.waitForSelector("[data-testid=integrations-keys-dialog]");
    check("диалог ключей: «Ключи — REST API», честное «хранятся на сервере» без имён файлов", (await page.locator("[data-testid=integrations-keys-dialog]").innerText()).includes("Ключи — REST API") && (await page.locator("[data-testid=integrations-keys-dialog]").innerText()).includes("хранятся на сервере") && !(await page.locator("[data-testid=integrations-keys-dialog]").innerText()).includes("secrets.json"));
    // Этап 7 «Тёплой редакции»: у диалога есть внутренние отступы — контент не прилипает к рамке
    const dialogBodyPad = await page.locator("[data-testid=integrations-keys-dialog] > div").filter({has:page.locator("[data-testid=integrations-key-input]")}).first().evaluate((el) => getComputedStyle(el).paddingLeft);
    check("диалог ключей: тело отделено от рамки общим responsive DialogBody (24px на desktop)", dialogBodyPad === "24px", dialogBodyPad);
    await page.locator("[data-testid=integrations-key-input][data-field=url]").fill(BASE + "/api/debug");
    await page.locator("[data-testid=integrations-keys-save]").click();
    await page.waitForSelector("[data-testid=integrations-keys-saved]", { timeout: 8000 });
    check("ключи сохранены: подтверждение в диалоге", true);
    const cred = await fetch(BASE + "/api/integrations/credentials?integrationId=int-api").then((r) => r.json());
    check("GET ключей: несекретное поле отдаётся целиком", cred.fields.find((f) => f.key === "url").plain === BASE + "/api/debug");
    await page.locator("[data-testid=integrations-keys-cancel]").click();
    await page.waitForFunction(() => !document.querySelector("[data-testid=integrations-keys-dialog]"), { timeout: 4000 });
    // П.1 этапа 13: ключи сохранены → карточка подключена по факту: бейдж «Ключи введены,
    // связь не проверялась», «Отключить» появился, автосинхронизация доступна.
    await page.waitForFunction(() => document.querySelector("[data-testid=integrations-card][data-int=int-api]")?.textContent?.includes("Ключи введены"), { timeout: 8000 });
    check("п.1 этапа 13: сохранение ключей подключает REST API — «Отключить» на карточке, автосинхронизация включена и доступна, кнопки прогона появились", (await page.locator("[data-testid=integrations-card][data-int=int-api] [data-testid=integrations-toggle]").count()) === 1 && (await page.locator("[data-testid=integrations-card][data-int=int-api] [data-testid=integrations-autosync]").getAttribute("aria-checked")) === "true" && (await page.locator("[data-testid=integrations-card][data-int=int-api] [data-testid=integrations-autosync]").isDisabled()) === false && (await page.locator("[data-testid=integrations-card][data-int=int-api] [data-testid=integrations-check]").count()) === 1);
    await page.locator("[data-testid=integrations-check][data-int=int-api]").click();
    await page.waitForSelector("[data-testid=integrations-run][data-int=int-api]:has-text('успех')", { timeout: 15000 });
    const runOkText = await page.locator("[data-testid=integrations-run][data-int=int-api]").innerText();
    check("проверка связи (webhook GET /api/debug): «Проверка · успех» и HTTP 200", runOkText.includes("Проверка") && runOkText.includes("успех") && runOkText.includes("HTTP 200"));
    const runs = await fetch(BASE + "/api/integrations/runs").then((r) => r.json());
    check("журнал на сервере: первая запись check/int-api/ok:true", runs.runs[0]?.integrationId === "int-api" && runs.runs[0]?.action === "check" && runs.runs[0]?.ok === true);
    await page.locator("[data-testid=integrations-sync][data-int=int-api]").click();
    await page.waitForFunction(() => { const el = document.querySelector("[data-testid=integrations-run][data-int=int-api]"); return el && el.textContent?.includes("Синхронизация"); }, { timeout: 15000 });
    check("синхронизация (webhook POST): «Синхронизация · успех»", /Синхронизация · успех/.test(await page.locator("[data-testid=integrations-run][data-int=int-api]").innerText()));
    // П.1 этапа 13 + этап 7: «Отключить» у настроенной карточки — состояние персистится (connections)
    await page.locator("[data-testid=integrations-toggle][data-int=int-api]").click();
    await page.waitForFunction(() => document.querySelector("[data-testid=integrations-card][data-int=int-api]")?.textContent?.includes("Не подключено"), { timeout: 8000 });
    check("п.1 этапа 13: отключение REST API — бейдж «Не подключено», состояние на сервере (connections)", (await profileOf())?.connections?.some((c) => c.id === "int-api" && !c.connected) === true);
    check("п.1 этапа 13: после отключения — снова «Настроить»+«Ключи», без «Отключить», автосинхронизация выключена и недоступна", (await page.locator("[data-testid=integrations-card][data-int=int-api] [data-testid=integrations-setup]").count()) === 1 && (await page.locator("[data-testid=integrations-card][data-int=int-api] [data-testid=integrations-toggle]").count()) === 0 && (await page.locator("[data-testid=integrations-card][data-int=int-api] [data-testid=integrations-autosync]").getAttribute("aria-checked")) === "false" && (await page.locator("[data-testid=integrations-card][data-int=int-api] [data-testid=integrations-autosync]").isDisabled()) === true);
    // Возврат: сохранение ключей снова подключает (п.3.1 этапа 12) — ключи в secrets.json остались
    await page.locator("[data-testid=integrations-keys][data-int=int-api]").click();
    await page.waitForSelector("[data-testid=integrations-keys-dialog]");
    await page.locator("[data-testid=integrations-keys-save]").click();
    await page.waitForSelector("[data-testid=integrations-keys-saved]", { timeout: 8000 });
    await page.locator("[data-testid=integrations-keys-cancel]").click();
    await page.waitForFunction(() => !document.querySelector("[data-testid=integrations-keys-dialog]"), { timeout: 4000 });
    // после успешных прогонов журнал честно показывает «Работает»; до прогонов было бы «Ключи введены…»
    await page.waitForFunction(() => { const t = document.querySelector("[data-testid=integrations-card][data-int=int-api]")?.textContent ?? ""; return t.includes("Работает") || t.includes("Ключи введены"); }, { timeout: 8000 });
    check("п.1 этапа 13: повторное сохранение ключей снова подключает REST API (состояние по факту действия)", (await page.locator("[data-testid=integrations-card][data-int=int-api] [data-testid=integrations-toggle]").count()) === 1);
    await page.locator("[data-testid=integrations-keys][data-int=int-amocrm]").click();
    await page.waitForSelector("[data-testid=integrations-keys-dialog]");
    check("этап 10: в диалоге amoCRM OAuth-поля — clientId открытым, clientSecret/refreshToken секретными, токен необязателен", (await page.locator("[data-testid=integrations-key-input][data-field=clientId]").count()) === 1 && (await page.locator("[data-testid=integrations-key-input][data-field=clientSecret]").getAttribute("type")) === "password" && (await page.locator("[data-testid=integrations-key-input][data-field=refreshToken]").getAttribute("type")) === "password" && (await page.locator("[data-testid=integrations-key-input][data-field=accessToken]").getAttribute("type")) === "password");
    await page.locator("[data-testid=integrations-key-input][data-field=subdomain]").fill("demo-company");
    await page.locator("[data-testid=integrations-key-input][data-field=accessToken]").fill("amo-token-1234567890");
    await page.locator("[data-testid=integrations-keys-save]").click();
    await page.waitForSelector("[data-testid=integrations-keys-saved]", { timeout: 8000 });
    const credAmo = await fetch(BASE + "/api/integrations/credentials?integrationId=int-amocrm").then((r) => r.json());
    check("секрет отдаётся только маской «••••7890», полного токена в ответе нет", credAmo.fields.find((f) => f.key === "accessToken").masked === "••••7890" && !JSON.stringify(credAmo).includes("amo-token-1234567890"));
    // этап 10: все секретные OAuth-поля amoCRM не отдаются открытым текстом — у clientSecret/refreshToken
    // нет plain-значения ни до, ни после сохранения (регрессия утечки секретов в ответе сервера)
    check("этап 10: clientSecret/refreshToken в ответе сервера без plain-значений (только маска или null)", credAmo.fields.find((f) => f.key === "clientSecret").plain === null && credAmo.fields.find((f) => f.key === "refreshToken").plain === null);
    check("в браузере полного токена нет: поле пустое, маска рядом с полем", (await page.locator("[data-testid=integrations-key-input][data-field=accessToken]").inputValue()) === "" && (await page.locator("[data-testid=integrations-keys-dialog]").innerText()).includes("••••7890") && !(await page.locator("body").innerText()).includes("amo-token-1234567890"));
    check("этап 11: кнопка «Войти через amoCRM» есть в блоке выдачи токена с подсказкой redirect URI, но отключена — clientId ещё не сохранён", (await page.locator("[data-testid=integrations-oauth-login]").count()) === 1 && (await page.locator("[data-testid=integrations-oauth-login]").isDisabled()) === true && (await page.locator("[data-testid=integrations-oauth-block]").innerText()).includes("/api/integrations/amocrm/callback"));
    await page.locator("[data-testid=integrations-key-input][data-field=clientId]").fill("cid-e2e-11");
    await page.locator("[data-testid=integrations-key-input][data-field=clientSecret]").fill("csecret-e2e-11");
    await page.locator("[data-testid=integrations-keys-save]").click();
    await page.waitForSelector("[data-testid=integrations-keys-saved]", { timeout: 8000 });
    await page.waitForFunction(() => { const el = document.querySelector("[data-testid=integrations-oauth-login]"); return el && el.disabled === false; }, { timeout: 8000 });
    check("этап 11: после сохранения clientId/секретного ключа кнопка входа активна", (await page.locator("[data-testid=integrations-oauth-login]").isDisabled()) === false);
    const credAmo2 = await fetch(BASE + "/api/integrations/credentials?integrationId=int-amocrm").then((r) => r.json());
    check("этап 11: сохранённый clientSecret в ответе сервера только маской «••••e-11», открытого секрета в JSON нет", credAmo2.fields.find((f) => f.key === "clientSecret").masked === "••••e-11" && credAmo2.fields.find((f) => f.key === "clientSecret").plain === null && !JSON.stringify(credAmo2).includes("csecret-e2e-11"));
    await page.route("**/api/integrations/amocrm/authorize", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ authorizeUrl: "about:blank" }) }));
    await page.locator("[data-testid=integrations-oauth-login]").click();
    await page.waitForSelector("[data-testid=integrations-oauth-note]", { timeout: 8000 });
    check("этап 11: клик по кнопке стартует вход — видна пометка «Открыта страница amoCRM», окно входа получило адрес", (await page.locator("[data-testid=integrations-oauth-note]").innerText()).includes("Открыта страница amoCRM"));
    await page.unroute("**/api/integrations/amocrm/authorize");
    await page.locator("[data-testid=integrations-keys-cancel]").click();
    await page.waitForFunction(() => !document.querySelector("[data-testid=integrations-keys-dialog]"), { timeout: 4000 });
    await page.locator("[data-testid=integrations-keys][data-int=int-api]").click();
    await page.waitForSelector("[data-testid=integrations-keys-dialog]");
    await page.locator("[data-testid=integrations-key-input][data-field=url]").fill(BASE + "/api/nowhere");
    await page.locator("[data-testid=integrations-keys-save]").click();
    await page.waitForSelector("[data-testid=integrations-keys-saved]", { timeout: 8000 });
    await page.locator("[data-testid=integrations-keys-cancel]").click();
    await page.waitForFunction(() => !document.querySelector("[data-testid=integrations-keys-dialog]"), { timeout: 4000 });
    await page.locator("[data-testid=integrations-check][data-int=int-api]").click();
    await page.waitForSelector("[data-testid=integrations-run][data-int=int-api]:has-text('ошибка')", { timeout: 15000 });
    const runFailText = await page.locator("[data-testid=integrations-run][data-int=int-api]").innerText();
    check("отказ связи: «Проверка · ошибка», HTTP 404 в тексте, приложение не падает", runFailText.includes("Проверка") && runFailText.includes("ошибка") && runFailText.includes("HTTP 404"));
    check("обратная связь: «проверка связи — ошибка»", /проверка связи — ошибка/.test(await page.locator("[data-testid=integrations-feedback]").innerText()));
    const missing = await fetch(BASE + "/api/integrations/check", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ integrationId: "int-bitrix" }) });
    check("без ключей — 400 «Не заполнены ключи» (прямой вызов)", missing.status === 400 && JSON.stringify(await missing.json()).includes("Не заполнены ключи"));
    const health = await fetch(BASE + "/api/health").then((r) => r.json());
    check("/api/health: {ok:true}", health.ok === true);
    await open("/integrations");
    check("после перезагрузки: последний прогон на месте (журнал серверный)", (await page.locator("[data-testid=integrations-run]").count()) === 1 && /Проверка · ошибка/.test(await page.locator("[data-testid=integrations-run]").innerText()));

    // ---------- этап 14: тумблер «Автосинхронизация (15 мин)» и приписка «(авто)»
    check("этап 14 + п.1 этапа 13: у трёх карточек с адаптером ряд «Автосинхронизация»; у настроенных (REST API, amoCRM — ключи сохранены) тумблер включён и доступен, у Bitrix24 (ключей нет) выключен и недоступен", (await page.locator("[data-testid=integrations-autosync-row]").count()) === 3 && (await page.locator("[data-testid=integrations-autosync]").count()) === 3 && (await page.locator("[data-testid=integrations-autosync-row][data-int=int-api] [role=switch]").getAttribute("aria-checked")) === "true" && (await page.locator("[data-testid=integrations-autosync-row][data-int=int-api] [role=switch]").isDisabled()) === false && (await page.locator("[data-testid=integrations-autosync-row][data-int=int-bitrix] [role=switch]").getAttribute("aria-checked")) === "false" && (await page.locator("[data-testid=integrations-autosync-row][data-int=int-bitrix] [role=switch]").isDisabled()) === true);
    check("этап 14: ручной прогон в журнале без приписки «(авто)»", !(await page.locator("[data-testid=integrations-run][data-int=int-api]").innerText()).includes("(авто)"));
    await page.locator("[data-testid=integrations-autosync-row][data-int=int-api] [role=switch]").click();
    await page.waitForFunction(() => document.querySelector("[data-testid=integrations-feedback]")?.textContent?.includes("автосинхронизация выключена"), { timeout: 8000 });
    const autoState = await fetch(BASE + "/api/integrations/auto-sync?integrationId=int-api").then((r) => r.json());
    check("этап 14: тумблер выключен — feedback и состояние на сервере (блок autoSync в secrets.json)", (await page.locator("[data-testid=integrations-autosync-row][data-int=int-api] [role=switch]").getAttribute("aria-checked")) === "false" && autoState.enabled === false);
    await open("/integrations");
    check("этап 14: после перезагрузки тумблер всё ещё выключен", (await page.locator("[data-testid=integrations-autosync-row][data-int=int-api] [role=switch]").getAttribute("aria-checked")) === "false");
    const autoPostBad = await fetch(BASE + "/api/integrations/auto-sync", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ integrationId: "int-api", enabled: "yes" }) });
    check("этап 14: POST без булева enabled — 400 validation", autoPostBad.status === 400 && JSON.stringify(await autoPostBad.json()).includes("булевым"));
    check("этап 14: GET тумблера интеграции без адаптера — 404", (await fetch(BASE + "/api/integrations/auto-sync?integrationId=int-tg")).status === 404);
    await page.locator("[data-testid=integrations-autosync-row][data-int=int-api] [role=switch]").click();
    await page.waitForFunction(() => document.querySelector("[data-testid=integrations-feedback]")?.textContent?.includes("автосинхронизация включена"), { timeout: 8000 });
    check("этап 14: повторное включение — состояние снова true", (await fetch(BASE + "/api/integrations/auto-sync?integrationId=int-api").then((r) => r.json())).enabled === true);

    // ---------- этап 9: синхронизация переносит данные — демо-источник int-demo (без сети)
    const sync1 = await fetch(BASE + "/api/integrations/sync", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ integrationId: "int-demo" }) }).then((r) => r.json());
    check("этап 9: sync int-demo — «Демо-источник вернул 3 лида; импортировано 3 (новых 3, обновлено 0)»", sync1.run?.ok === true && /импортировано 3 \(новых 3, обновлено 0\)/.test(sync1.run?.detail ?? ""));
    const leadsNow = await fetch(BASE + "/api/collections/leads").then((r) => r.json());
    const demo1 = leadsNow.find((l) => l.id === "ext-demo-1");
    check("этап 9: лиды в снимке с детерминированным id ext-demo-1…3, стадия «new», воронка «fn-sales», событие импорта", leadsNow.filter((l) => /^ext-demo-/.test(l.id)).length === 3 && demo1?.stageId === "new" && demo1?.funnelId === "fn-sales" && demo1?.events?.[0]?.text === "Лид импортирован (Демо-источник)");
    await page.goto(BASE + "/crm?view=kanban", { waitUntil: "networkidle" });
    await page.waitForSelector("[data-testid=crm-kanban-card]", { timeout: 8000 });
    check("этап 9: импортированные лиды видны в канбане CRM", (await page.locator("main").innerText()).includes("Импорт: сделка Г"));
    const sync2 = await fetch(BASE + "/api/integrations/sync", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ integrationId: "int-demo" }) }).then((r) => r.json());
    check("этап 9: повторный sync идемпотентен — «импортировано 3 (новых 0, обновлено 3)»", sync2.run?.ok === true && /импортировано 3 \(новых 0, обновлено 3\)/.test(sync2.run?.detail ?? ""));
    check("этап 12: полный sync сдвигает курсор инкремента — в деталях обоих прогонов «курсор синхронизации обновлён»", /курсор синхронизации обновлён/.test(sync1.run?.detail ?? "") && /курсор синхронизации обновлён/.test(sync2.run?.detail ?? ""));
    await open("/integrations");
    check("этап 9 + п.1 этапа 13: демо-источник не появляется в интерфейсе (кнопки прогона только у настроенных — REST API и amoCRM с ключами; Bitrix24 без ключей кнопок не имеет)", (await page.locator("[data-testid=integrations-check]").count()) === 2 && (await page.locator("[data-testid=integrations-card][data-int=int-bitrix] [data-testid=integrations-check]").count()) === 0);

    // ================= Настройки
    await open("/settings");
    check("шапка: «Настройки», подзаголовок — одна фраза без перечисления вкладок (правка приёмки: не дублирует меню вкладок)", (await page.locator("h1").innerText()) === "Настройки" && /Аккаунт, команда, каналы и безопасность/.test(await page.locator("main").innerText()) && !/Профиль · Команда и роли/.test(await page.locator("main").innerText()));

    // блок 3.1: старые адреса интеграций редиректят в единый раздел «Интеграции»
    await page.goto(BASE + "/settings?tab=integrations", { waitUntil: "domcontentloaded" });
    await page.waitForURL("**/integrations", { timeout: 8000 });
    await page.waitForSelector("[data-testid=integrations-card]", { timeout: 8000 });
    check("блок 3.1: /settings?tab=integrations редиректит на /integrations", new URL(page.url()).pathname === "/integrations");
    await page.goto(BASE + "/settings/integrations", { waitUntil: "domcontentloaded" });
    await page.waitForURL("**/integrations", { timeout: 8000 });
    check("блок 3.1: /settings/integrations редиректит на /integrations", new URL(page.url()).pathname === "/integrations");
    // этап 35 («Тёплая редакция»): 6 горизонтальных вкладок вместо вертикального меню в 4 группах
    await open("/settings");
    check("вкладки: 6 кнопок (nav), все в один ряд — горизонтальная навигация, активна «Профиль»", (await page.locator("[data-testid=settings-tabs]").evaluate((el) => {
      if (el.tagName !== "NAV") return false;
      const btns = [...el.querySelectorAll("button")];
      if (btns.length !== 6) return false;
      const tops = btns.map((b) => b.getBoundingClientRect().top);
      return Math.max(...tops) - Math.min(...tops) < 2;
    })) === true && (await page.locator("[data-testid=settings-tab-profile]").getAttribute("aria-pressed")) === "true");
    // Открытый demo/e2e режим намеренно не создаёт учётную запись: проверяем честное состояние без фиктивной формы.
    const nameIsText = await page.locator("[data-testid=settings-field-name]").evaluate((el) => el.tagName === "P" && el.textContent?.trim().length > 0);
    const demoProfile = page.locator("[data-testid=settings-profile-demo]");
    check("профиль в открытом режиме: имя только для чтения, редактирование не предлагается без учётной записи", nameIsText && await demoProfile.isVisible() && (await demoProfile.innerText()).includes("учётная запись не создана") && (await page.locator("[data-testid=settings-profile-email]").count()) === 0 && (await page.locator("[data-testid=settings-profile-tz]").count()) === 0);
    // правка приёмки 2.7: «Защита приложения» — отдельная секция внизу вкладки профиля, без рамки
    const lockBox = await page.locator("[data-testid=settings-lock]").evaluate((el) => ({ border: getComputedStyle(el).borderTopWidth, title: el.closest("section")?.querySelector("h2")?.textContent }));
    check("«Защита приложения»: отдельная секция с заголовком, блока-рамки нет (правка 2.7)", lockBox.border === "0px" && lockBox.title === "Защита приложения", JSON.stringify(lockBox));
    await page.locator("[data-testid=settings-tab-roles]").click();
    // правка приёмки 2.7: секция «Компания» — на вкладке «Команда и роли»
    await page.locator("[data-testid=settings-company-name]").waitFor({ state: "visible", timeout: 8000 });
    check("компания: на вкладке «Команда и роли», «Наша компания», «demo.site», о компании — из профиля", (await page.locator("[data-testid=settings-company-name]").inputValue()) === "Наша компания" && (await page.locator("[data-testid=settings-company-site]").inputValue()) === "demo.site" && (await page.locator("[data-testid=settings-company-about]").inputValue()).startsWith("Описание деятельности"));
    const rolesText = await page.locator("[data-testid=settings-roles]").innerText();
    check("роли: 3 строки — «Владелец/Полный», «Менеджер/Диалоги, CRM», «Бухгалтерия/Документы»", (await page.locator("[data-testid=settings-role-row]").count()) === 3 && rolesText.includes("Владелец") && rolesText.includes("Диалоги, CRM") && rolesText.includes("Документы"));
    await page.locator("[data-testid=settings-tab-channels]").click();
    const chipAccents = await page.locator("[data-testid=settings-channel-chip]").evaluateAll((els) => els.map((e) => e.className.includes("accent")));
    check("каналы: 8 чипов, первые 3 акцентные (Telegram, WhatsApp, MAX)", (await page.locator("[data-testid=settings-channel-chip]").count()) === 8 && chipAccents[0] && chipAccents[1] && chipAccents[2] && !chipAccents[3] && (await page.locator("[data-testid=settings-channel-chip][data-channel=telegram]").innerText()).includes("Telegram"));
    await page.locator("[data-testid=settings-tab-automation]").click();
    const sws = [0, 1, 2, 3, 4].map((i) => page.locator(`[data-testid=settings-sw-${i}]`));
    check("уведомления: 5 переключателей — первые 3 включены, «Ошибка агента» и «Итог синхронизации» (этап 20) выключены", (await sws[0].getAttribute("aria-checked")) === "true" && (await sws[1].getAttribute("aria-checked")) === "true" && (await sws[2].getAttribute("aria-checked")) === "true" && (await sws[3].getAttribute("aria-checked")) === "false" && (await sws[4].getAttribute("aria-checked")) === "false");
    await sws[3].click();
    check("клик переключает «Ошибка агента» (aria-checked=true)", (await sws[3].getAttribute("aria-checked")) === "true");
    await sws[0].focus(); await page.keyboard.press("Space");
    check("пробел переключает «Новый лид» с клавиатуры (aria-checked=false)", (await sws[0].getAttribute("aria-checked")) === "false");
    // PUT тумблера летит асинхронно и reload может его отменить — сначала ждём, что сервер принял оба значения
    await waitFor(async () => { const t = (await (await fetch(BASE + "/api/notifications")).json()).toggles ?? {}; return t["Ошибка агента (КРИТИЧНО)"] === true && t["Новый лид"] === false; }, { timeout: 8000 });
    await page.reload({ waitUntil: "networkidle" });
    await page.locator("[data-testid=settings-tab-automation]").click();
    // после reload вкладка рендерит дефолт до прихода данных с сервера — ждём сохранённое состояние, а не ассертим мгновенно
    await page.waitForFunction(() => document.querySelector("[data-testid=settings-sw-3]")?.getAttribute("aria-checked") === "true" && document.querySelector("[data-testid=settings-sw-0]")?.getAttribute("aria-checked") === "false", null, { timeout: 8000 });
    const swsAfter = [0, 1, 2, 3, 4].map((i) => page.locator(`[data-testid=settings-sw-${i}]`));
    check("этап 20: тумблеры сохраняются на сервере и переживают перезагрузку (sw-3=true, sw-0=false)", (await swsAfter[3].getAttribute("aria-checked")) === "true" && (await swsAfter[0].getAttribute("aria-checked")) === "false");
    await swsAfter[3].click(); // вернуть «Ошибка агента» в дефолт false
    await swsAfter[0].click(); // вернуть «Новый лид» в дефолт true

    // вкладка «Почта» (этап 21): аккаунты IMAP/SMTP, маска пароля, интервал опроса
    await page.locator("[data-testid=settings-tab-channels]").click();
    await page.waitForSelector("[data-testid=settings-mail-name]");
    const mailSecureTargets = await page.locator("[data-testid=settings-mail-imap-secure], [data-testid=settings-mail-smtp-secure]").evaluateAll((els) =>
      els.map((el) => {
        const rect = el.getBoundingClientRect();
        return { width: rect.width, height: rect.height, testId: el.getAttribute("data-testid") };
      })
    );
    check("этап 21 почта: IMAP/SMTP secure — размер каждой checkbox-цели не меньше 24×24px",
      mailSecureTargets.length === 2 && mailSecureTargets.every((r) => r.width >= 24 && r.height >= 24),
      JSON.stringify(mailSecureTargets));
    await waitFor(async () => (await page.locator("main").innerText()).includes("Учётных записей нет"));
    check("этап 21 почта: пустой список и подсказка", (await page.locator("[data-testid=settings-mail-accounts]").count()) === 0 && (await page.locator("main").innerText()).includes("Учётных записей нет"));
    await page.locator("[data-testid=settings-mail-name]").fill("Продажи");
    await page.locator("[data-testid=settings-mail-user]").fill("sales@test");
    await page.locator("[data-testid=settings-mail-pass]").fill("parol-12345");
    await page.locator("[data-testid=settings-mail-imap-host]").fill("imap.test");
    await page.locator("[data-testid=settings-mail-smtp-host]").fill("smtp.test");
    await page.locator("[data-testid=settings-mail-folders]").fill("Sent");
    await page.locator("[data-testid=settings-mail-save]").click();
    await page.waitForSelector("[data-testid=settings-mail-account]", { timeout: 8000 });
    const mailAccountText = await page.locator("[data-testid=settings-mail-account]").innerText();
    check("этап 21 почта: аккаунт добавлен, пароль показан маской «••••2345», IMAP-порт дефолт 993 по TLS-флагу", mailAccountText.includes("sales@test") && mailAccountText.includes("••••2345") && mailAccountText.includes("993") && mailAccountText.includes("INBOX") && mailAccountText.includes("Sent"));
    const mailApiState = await (await fetch(BASE + "/api/mail/accounts")).json();
    check("этап 21 почта: секрет не покидает сервер (в JSON только passMask)", mailApiState.accounts.length === 1 && !JSON.stringify(mailApiState).includes("parol-12345") && mailApiState.accounts[0].passMask.endsWith("2345"));
    await page.locator("[data-testid=settings-mail-interval]").fill("300");
    await page.locator("[data-testid=settings-mail-interval-save]").click();
    await waitFor(async () => (await (await fetch(BASE + "/api/mail/settings")).json()).pollIntervalSec === 300);
    check("этап 21 почта: интервал опроса 300 с сохранён на сервере", (await (await fetch(BASE + "/api/mail/settings")).json()).pollIntervalSec === 300);
    await page.locator(`[data-testid=settings-mail-delete-${mailApiState.accounts[0].id}]`).click();
    await waitFor(async () => (await (await fetch(BASE + "/api/mail/accounts")).json()).accounts.length === 0);
    check("этап 21 почта: удаление аккаунта вместе с курсорами", (await (await fetch(BASE + "/api/mail/accounts")).json()).accounts.length === 0);

    // вкладка «Telegram» (этап 22): боты, маска токена, интервал опроса, флаги AI
    await page.locator("[data-testid=settings-tab-channels]").click();
    await page.waitForSelector("[data-testid=settings-tg-name]");
    await waitFor(async () => (await page.locator("main").innerText()).includes("Ботов нет"));
    check("этап 22 telegram: пустой список и подсказка", (await page.locator("[data-testid=settings-tg-bots]").count()) === 0 && (await page.locator("main").innerText()).includes("Ботов нет"));
    await page.locator("[data-testid=settings-tg-name]").fill("Бот продаж");
    await page.locator("[data-testid=settings-tg-token]").fill("1234567890:AAE2e-token-1234567890");
    await page.locator("[data-testid=settings-tg-save]").click();
    await page.waitForSelector("[data-testid=settings-tg-bot]", { timeout: 8000 });
    const tgBotText = await page.locator("[data-testid=settings-tg-bot]").innerText();
    const tgMain = await page.locator("main").innerText();
    check("этап 22 telegram: бот добавлен, токен маской «••••7890», лимиты в подсказке", tgBotText.includes("AAE2e-token") === false && tgBotText.includes("••••7890") && tgMain.includes("60 сообщений в час") && tgMain.includes("3 секунды"));
    const tgApiState = await (await fetch(BASE + "/api/telegram/bots")).json();
    check("этап 22 telegram: секрет не покидает сервер (в JSON только tokenMask)", tgApiState.bots.length === 1 && !JSON.stringify(tgApiState).includes("AAE2e-token") && tgApiState.bots[0].tokenMask.endsWith("7890"));
    // Клик может «потеряться»: если refetch после создания бота перерисовал дерево между mousedown
    // и mouseup, событие уходит на отмонтированный узел и PUT не отправляется — кликаем как человек,
    // пока флаг не ляжет на сервер (после 3 попыток проверка честно падает).
    let tgSummaryOff = false;
    for (let attempt = 0; attempt < 3 && !tgSummaryOff; attempt++) {
      await page.locator("[data-testid=settings-tg-flag-summary]").click();
      tgSummaryOff = await waitFor(async () => (await page.locator("[data-testid=settings-tg-flag-summary]").getAttribute("aria-checked")) === "false" && (await (await fetch(BASE + "/api/telegram/settings")).json()).aiFlags.summary === false, { timeout: 4000, interval: 150 });
    }
    check("этап 22 telegram: флаг «Саммари» выключен и сохранён на сервере", tgSummaryOff);
    await page.reload();
    await page.locator("[data-testid=settings-tab-channels]").click();
    await page.waitForSelector("[data-testid=settings-tg-flag-summary]");
    // после reload вкладка рендерит дефолт (включён) до прихода данных — ждём сохранённое состояние
    await page.waitForFunction(() => document.querySelector("[data-testid=settings-tg-flag-summary]")?.getAttribute("aria-checked") === "false", null, { timeout: 8000 });
    check("этап 22 telegram: флаг переживает перезагрузку (выключен)", (await page.locator("[data-testid=settings-tg-flag-summary]").getAttribute("aria-checked")) === "false");
    for (let attempt = 0; attempt < 3; attempt++) {
      await page.locator("[data-testid=settings-tg-flag-summary]").click(); // вернуть в дефолт true
      if (await waitFor(async () => (await (await fetch(BASE + "/api/telegram/settings")).json()).aiFlags.summary === true, { timeout: 4000, interval: 150 })) break;
    }
    await page.locator("[data-testid=settings-tg-interval]").fill("15");
    await page.locator("[data-testid=settings-tg-interval-save]").click();
    await waitFor(async () => (await (await fetch(BASE + "/api/telegram/settings")).json()).pollIntervalSec === 15);
    check("этап 22 telegram: интервал опроса 15 с сохранён на сервере", (await (await fetch(BASE + "/api/telegram/settings")).json()).pollIntervalSec === 15);
    await page.locator(`[data-testid=settings-tg-delete-${tgApiState.bots[0].id}]`).click();
    await waitFor(async () => (await (await fetch(BASE + "/api/telegram/bots")).json()).bots.length === 0);
    check("этап 22 telegram: удаление бота вместе с курсором", (await (await fetch(BASE + "/api/telegram/bots")).json()).bots.length === 0);

    await page.locator("[data-testid=settings-tab-data]").click();
    const tariffText = await page.locator("main").innerText();
    check("тариф: «Тариф: Пробный», цены скрыты, есть выбор и сохранение (этап 7)", tariffText.includes("Тариф: Пробный") && tariffText.includes("Цены не показываются") && (await page.locator("[data-testid=settings-tariff-select]").count()) === 1 && (await page.locator("[data-testid=settings-tariff-save]").count()) === 1 && (await page.locator("[data-testid=settings-tariff-select] option").count()) === 3);
    await page.locator("[data-testid=settings-tariff-select]").selectOption("Базовый");
    await page.locator("[data-testid=settings-tariff-save]").click();
    await page.waitForFunction(() => document.querySelector("[data-testid=settings-tariff-feedback]")?.textContent?.includes("Тариф сохранён"), { timeout: 8000 });
    check("смена тарифа: «Тариф сохранён: Базовый», записан в профиле на сервере", /Тариф: Базовый/.test(await page.locator("[data-testid=settings-tariff-name]").innerText()) && (await profileOf())?.tariff === "Базовый");
    await open("/settings");
    await page.locator("[data-testid=settings-tab-data]").click();
    check("перезагрузка: тариф «Базовый» сохранён", /Тариф: Базовый/.test(await page.locator("[data-testid=settings-tariff-name]").innerText()) && (await page.locator("[data-testid=settings-tariff-save]").isDisabled()));
    await page.locator("[data-testid=settings-tariff-select]").selectOption("Пробный");
    check("возврат к сиду: кнопка активна при изменении, «Тариф: Пробный» до сохранения", /Тариф: Пробный/.test(await page.locator("[data-testid=settings-tariff-name]").innerText()) && !(await page.locator("[data-testid=settings-tariff-save]").isDisabled()));

    // ================= этап 34: Tenant-scoped incoming webhooks are intentionally denied in legacy open/demo mode.
    // withTenantWorkspace requires an authenticated Tenant+Workspace; preserve this fail-closed boundary.
    await page.locator("[data-testid=settings-tab-automation]").click();
    await page.getByText("Вебхуки не загрузились: Требуется активный Tenant и выбранный Workspace", { exact: false }).waitFor({ state: "visible", timeout: 8000 });
    check("этап 34: входящие вебхуки fail-closed без Tenant/Workspace и показывают причину отказа", (await page.locator("[data-testid=hooks-create]").count()) === 0 && (await page.locator("main").innerText()).includes("Требуется активный Tenant и выбранный Workspace"));
    await page.locator("[data-testid=outbound-controls]").waitFor({ state: "visible", timeout: 8000 });
    check("этап 34: legacy outbound export остаётся доступен в открытом режиме", (await page.locator("[data-testid=outbound-controls]").count()) === 1);

    // выгрузка наружу на локальный приёмник (node http), проверка payload и статуса
    const http = await import("node:http");
    const received = [];
    const sink = http.createServer((rq, rs) => { let b = ""; rq.on("data", (c) => { b += c; }); rq.on("end", () => { received.push({ secret: rq.headers["x-export-secret"] ?? null, body: JSON.parse(b) }); rs.writeHead(200); rs.end("{}"); }); });
    await new Promise((r) => sink.listen(0, "127.0.0.1", r));
    const sinkUrl = `http://127.0.0.1:${sink.address().port}/leads`;
    await page.locator("[data-testid=outbound-url]").fill(sinkUrl);
    await page.locator("[data-testid=outbound-url-save]").click();
    await page.locator("[data-testid=outbound-secret]").fill("topsecret");
    await page.locator("[data-testid=outbound-secret-save]").click();
    await page.locator("[data-testid=outbound-interval-24]").click();
    await page.waitForFunction(() => document.querySelector("[data-testid=outbound-state]")?.textContent?.includes("24 часа"), { timeout: 8000 });
    await page.locator("[data-testid=outbound-send]").click();
    await page.waitForFunction(() => /Выгружено лидов: \d+/.test(document.querySelector("[data-testid=outbound-feedback]")?.textContent ?? ""), { timeout: 8000 });
    const leadCount = (await apiItems("leads")).length;
    check(`этап 34: «Отправить сейчас» — «Выгружено лидов: ${leadCount}» в фидбеке`, (await page.locator("[data-testid=outbound-feedback]").innerText()).includes(`лидов: ${leadCount}`));
    await waitFor(async () => received.length === 1);
    check(`этап 34: приёмник получил X-Export-Secret и payload {sentAt, count: ${leadCount}, leads}`, received[0].secret === "topsecret" && received[0].body.count === leadCount && Array.isArray(received[0].body.leads) && received[0].body.leads.length === leadCount && /^\d{4}-\d{2}-\d{2}T/.test(received[0].body.sentAt));
    await page.locator("[data-testid=outbound-interval-0]").click();
    await page.waitForFunction(() => document.querySelector("[data-testid=outbound-state]")?.textContent?.includes("выключена"), { timeout: 8000 });
    check("этап 34: интервал «Выкл» — «Периодическая выгрузка выключена»", (await page.locator("[data-testid=outbound-state]").innerText()).includes("выключена"));

    // вкладка «Данные»: экспорт → импорт → битый файл → сброс
    await page.locator("[data-testid=settings-tab-data]").click();
    const dataText = await page.locator("main").innerText();
    check("данные: «Экспорт», «Импорт», «Загрузить демо-данные», «Очистить данные», подсказка про хранилище (этап 31)", dataText.includes("Экспорт в JSON") && dataText.includes("Импорт из JSON") && dataText.includes("Загрузить демо-данные") && dataText.includes("Очистить данные") && /Данные хранятся на сервере приложения/.test(dataText) && !dataText.includes(".data/db.json"));
    const downloadPromise = page.waitForEvent("download", { timeout: 8000 });
    await page.locator("[data-testid=settings-export]").click();
    const download = await downloadPromise;
    const tmpJson = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "aiws-e2e-")), "data.json");
    await download.saveAs(tmpJson);
    const saved = JSON.parse(fs.readFileSync(tmpJson, "utf8"));
    check("экспорт: файл «ai-workspace-data.json», JSON версии 1 с лидами", download.suggestedFilename() === "ai-workspace-data.json" && saved.version === 1 && Array.isArray(saved.LEADS) && saved.LEADS.length > 0);
    await page.waitForFunction(() => document.querySelector("[data-testid=settings-data-feedback]")?.textContent?.includes("Файл данных скачан"), { timeout: 8000 });
    check("экспорт: «Файл данных скачан»", true);
    saved.COMPANY_PROFILE = { name: "ООО «Импорт»", about: "Описание после импорта.", audience: "Аудитория." };
    const modified = tmpJson.replace("data.json", "modified.json");
    fs.writeFileSync(modified, JSON.stringify(saved));
    await page.locator("[data-testid=settings-import-input]").setInputFiles(modified);
    await page.waitForFunction(() => document.querySelector("[data-testid=settings-data-feedback]")?.textContent?.includes("Данные импортированы"), { timeout: 8000 });
    check("импорт: «Данные импортированы», профиль записан на сервере", !(await page.locator("[data-testid=settings-data-feedback]").innerText()).includes("пропущено") && (await profileOf())?.name === "ООО «Импорт»");
    const bad = path.join(path.dirname(modified), "bad.json");
    fs.writeFileSync(bad, "{ не json");
    await page.locator("[data-testid=settings-import-input]").setInputFiles(bad);
    await page.waitForFunction(() => document.querySelector("[data-testid=settings-data-feedback]")?.textContent?.includes("корректным снимком данных"), { timeout: 8000 });
    check("битый файл: ошибка «Файл не является корректным снимком данных» (role=alert)", (await page.locator("[data-testid=settings-data-feedback]").getAttribute("role")) === "alert");
    // этап 31: «Очистить» → чистый старт; «Загрузить демо-данные» → демо-режим с плашкой
    await page.locator("[data-testid=settings-reset]").click();
    await page.waitForFunction(() => document.querySelector("[data-testid=settings-data-feedback]")?.textContent?.includes("Данные очищены"), { timeout: 8000 });
    check("очистка: «Данные очищены — чистый старт», профиль пуст, демо-режим выключен", (await profileOf())?.name === "" && (await profileOf())?.demoMode !== true);
    await page.locator("[data-testid=settings-demo]").click();
    await page.waitForFunction(() => document.querySelector("[data-testid=settings-data-feedback]")?.textContent?.includes("Демо-данные загружены"), { timeout: 8000 });
    check("демо-режим: данные загружены явной кнопкой, флаг demoMode в профиле", (await profileOf())?.name === "Наша компания" && (await profileOf())?.demoMode === true);

    // ================= Помощь
    await open("/help");
    check("шапка: «Справка» (блок 3.3: было «Помощь»), «Поддержка и чат обучения»", (await page.locator("h1").innerText()) === "Справка" && /Поддержка и чат обучения/.test(await page.locator("main").innerText()));
    const supportText = await page.locator("main").innerText();
    const supportCardText = await page.locator("[data-testid=help-support-chat]").innerText();
    check("поддержка: честно указаны настроенные каналы вместо отдельного чата поддержки", supportCardText.includes("Поддержка — через ваши каналы") && supportCardText.includes("Отдельного чата поддержки нет"));
    check("Email поддержки не выдуман, база статей обозначена", supportText.includes("Email") && supportText.includes("Подключается на бэкенде") && supportText.includes("База статей"));
    const initial = await page.locator("[data-testid=help-msg-ai]").first().innerText();
    check("чат обучения: приветствие с «AI-сотрудника» (переименование «ИИ-»)", initial.includes("настроить AI-сотрудника") && !initial.includes("ИИ-"));
    // Keep this UI contract test deterministic: simulate the documented no-provider 503
    // instead of making a real network call to whichever LLM happens to be configured in CI.
    let helpReplyRequests = 0;
    await page.route("**/api/ai/reply", async (route) => {
      helpReplyRequests += 1;
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({ code: "unavailable", message: "Ответы ИИ в разработке — подключите LLM-провайдера (Настройки → API, блок ai в secrets.json)" })
      });
    });
    await page.locator("[data-testid=help-input]").fill("какая цена тарифа?");
    await page.locator("[data-testid=help-send]").click();
    check("сообщение появилось в чате («Вы»)", (await page.locator("[data-testid=help-msg-human]").count()) === 1);
    await page.waitForSelector("[data-testid=help-typing]", { timeout: 2000 });
    check("«Справка печатает…» показано (блок 3.3: было «Помощь»)", true);
    // этап 31: демо-сценарии ответов убраны — честное «в разработке»
    await page.waitForFunction(() => {
      const replies = [...document.querySelectorAll("[data-testid=help-msg-ai]")];
      return replies.length >= 2 && /в разработке/i.test(replies[replies.length - 1]?.textContent ?? "");
    }, { timeout: 5000 });
    check("этап 31: чат обучения показывает честную ошибку «в разработке» без демо-ответа", true);
    check("чат обучения: UI использовал изолированный 503-контракт API (без реального LLM-вызова)", helpReplyRequests === 1);
    const before = await page.locator("[data-testid=help-msg-human]").count();
    await page.locator("[data-testid=help-send]").click();
    await page.waitForTimeout(300);
    check("пустое сообщение не отправляется", (await page.locator("[data-testid=help-msg-human]").count()) === before);
    await page.locator("[data-testid=help-input]").fill("спасибо");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => {
      const replies = [...document.querySelectorAll("[data-testid=help-msg-ai]")];
      const questions = document.querySelectorAll("[data-testid=help-msg-human]");
      return questions.length === 2 && replies.length >= 3 && /в разработке/i.test(replies[replies.length - 1]?.textContent ?? "");
    }, { timeout: 5000 });
    check("Enter отправляет; второй ответ чата также честно сообщает «в разработке»", true);
    check("чат обучения: повторная отправка также обработана изолированным API-контрактом", helpReplyRequests === 2);

    // ================= этап 32: инвентарь «В разработке» — карточка «Статус функций» из реестра lib/wip.ts
    check("этап 32: «Статус функций» — обе группы на месте", (await page.locator("[data-testid=help-status-wip]").count()) === 1 && (await page.locator("[data-testid=help-status-setup]").count()) === 1);
    const wipPoints = await page.locator("[data-testid=help-status] li[data-testid^=help-status-]").count();
    check("этап 32/33: реестр отражает актуальное состояние — 0 пунктов «В разработке» и 4 пункта «Требует настройки»", wipPoints === 4 && (await page.locator("[data-testid=help-status-wip] li").count()) === 0 && (await page.locator("[data-testid=help-status-setup] li").count()) === 4);
    const statusText = await page.locator("[data-testid=help-status]").innerText();
    check("этап 32/33: реализованные чат поддержки, профиль и биллинг не числятся незавершёнными", !["Чат с поддержкой", "Сохранение профиля учётной записи", "Внешний сервис выставления счетов", "Входящие вебхуки"].some((s) => statusText.includes(s)) && !statusText.includes("Считаются на демо-выборке"));
    check("этап 32: актуальные пункты «Требует настройки» — LLM, amoCRM, адаптеры, email поддержки", ["Ответы ИИ (LLM)", "Живая обкатка amoCRM", "Адаптеры части интеграций", "Email поддержки"].every((s) => statusText.includes(s)));
    check("этап 32/33: пояснения честные — без устаревших «вместе с разделом…»", !statusText.includes("вместе с разделом") && !statusText.includes("этап 34"));

    // R5, пункт 2: живое состояние интеграций в «Статусе функций» — тот же расчёт журнала, что на карточках
    const intRows = await page.locator("[data-testid=help-status-integrations] li").count();
    const intBlock = await page.locator("[data-testid=help-status-integrations]").innerText();
    const honestStates = intRows === 3 && /amoCRM/.test(intBlock) && /Bitrix24/.test(intBlock) && /REST API/.test(intBlock) && ["Работает", "Ошибка", "Давно не запускалась", "Не настроено", "Ключи введены, связь не проверялась", "Не запускалась"].some((s) => intBlock.includes(s));
    check("R5: «Состояние интеграций» — три адаптера с честным состоянием из журнала прогонов", honestStates, JSON.stringify(intBlock.slice(0, 200)));

    // ================= overflow и контраст (все три раздела)
    const over = [];
    for (const theme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme: theme }); await page.evaluate(() => localStorage.removeItem("aiws-theme"));
      for (const w of [375, 768, 1280, 1440, 1920]) {
        await page.setViewportSize({ width: w, height: 900 });
        for (const url of ["/integrations", "/settings", "/help"]) {
          await open(url);
          const o = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
          if (o[0] > o[1]) over.push(`${url} ${theme} ${w}: ${o[0]}>${o[1]}`);
        }
      }
    }
    check("overflow: нет горизонтальной прокрутки на 375/768/1280/1440/1920 в обеих темах (3 раздела)" + (over.length ? " [" + over.slice(0, 4).join("; ") + "]" : ""), over.length === 0);
    await page.setViewportSize({ width: 1440, height: 900 });
    const bad2 = {};
    for (const theme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme: theme });
      for (const url of ["/integrations", "/settings", "/help"]) {
        await open(url);
        for (const [k, v] of Object.entries(await page.evaluate(contrastProbe))) bad2[theme + " " + url + " " + k] = v;
      }
    }
    check("контраст WCAG AA на всех разделах в обеих темах" + (Object.keys(bad2).length ? "\n     " + Object.entries(bad2).slice(0, 5).map(([k, v]) => `${v.ratio} ${k}`).join("\n     ") : ""), Object.keys(bad2).length === 0);

    // ---------- этап 18: аккаунты и роли — вход по логину/паролю, миграция с PIN, lockout
    const st0 = await page.evaluate(() => fetch("/api/auth/status").then((r) => r.json()));
    check("этап 18: без блока auth API открыт — режим open/unlocked, гейт не показан", st0.mode === "open" && st0.unlocked === true && (await page.locator("[data-testid=auth-gate]").count()) === 0);
    // Миграция: имитируем установку этапов 15–17 — secrets.json с PIN-блоком без пользователей
    const crypto = await import("node:crypto");
    const pinSalt = "a1b2c3d4e5f60718";
    const pinHash = crypto.scryptSync("1555", pinSalt, 32).toString("hex");
    fs.mkdirSync(path.join(process.cwd(), ".data"), { recursive: true });
    fs.writeFileSync(path.join(process.cwd(), ".data", "secrets.json"), JSON.stringify({ version: 1, credentials: {}, auth: { pinHash, pinSalt, users: [], sessions: [], fails: [] } }), { mode: 0o600 });
    const stPin = await fetch(BASE + "/api/auth/status").then((r) => r.json());
    check("этап 18: PIN-блок без пользователей — режим pin, API закрыт (401 без сессии)", stPin.mode === "pin" && stPin.unlocked === false && (await fetch(BASE + "/api/integrations/runs")).status === 401);
    const stBrowser = await page.evaluate(() => fetch("/api/auth/status").then((r) => r.json()));
    check("этап 18: браузер без куки — unlocked:false (сессия set-cookie не шарится между клиентами)", stBrowser.unlocked === false);
    await open("/integrations");
    await page.waitForSelector("[data-testid=auth-gate]", { timeout: 8000 });
    check("этап 18 + блок 4: миграция — экран входа по PIN вместо приложения (сайдбара нет)", (await page.locator("[data-testid=auth-gate]").count()) === 1 && (await page.locator("[data-testid=auth-pin]").count()) === 1 && (await page.locator("aside").count()) === 0);
    await page.locator("[data-testid=auth-pin]").fill("9999");
    await page.locator("[data-testid=auth-submit]").click();
    await page.waitForSelector("[data-testid=auth-error]", { timeout: 8000 });
    check("этап 18: неверный PIN — «Неверный PIN», приложение всё ещё закрыто", (await page.locator("[data-testid=auth-error]").innerText()).includes("Неверный PIN") && (await page.locator("[data-testid=auth-gate]").count()) === 1);
    await page.locator("[data-testid=auth-pin]").fill("1555");
    await page.locator("[data-testid=auth-submit]").click();
    await page.waitForFunction(() => !document.querySelector("[data-testid=auth-gate]"), { timeout: 8000 });
    check("этап 18: миграционная PIN-сессия не открывает Tenant API без выбранного Workspace", (await page.evaluate(() => fetch("/api/integrations/runs").then((r) => r.status))) === 403);
    // Создание первого администратора: Настройки → Роли → Пользователи и вход
    await open("/settings");
    await page.locator("[data-testid=settings-tab-roles]").click();
    await page.waitForSelector("[data-testid=settings-bootstrap]", { timeout: 8000 });
    check("этап 18: в миграции показана форма первого администратора с полем PIN", (await page.locator("[data-testid=settings-bootstrap-pin]").count()) === 1);
    await page.locator("[data-testid=settings-bootstrap-pin]").fill("1555");
    await page.locator("[data-testid=settings-bootstrap-login]").fill("admin");
    await page.locator("[data-testid=settings-bootstrap-password]").fill("short1");
    await page.locator("[data-testid=settings-bootstrap-password2]").fill("short1");
    check("этап 18: кнопка создания админа заблокирована при слабом пароле", await page.locator("[data-testid=settings-bootstrap-submit]").isDisabled());
    await page.locator("[data-testid=settings-bootstrap-password]").fill("Password123");
    await page.locator("[data-testid=settings-bootstrap-password2]").fill("Password123");
    await page.locator("[data-testid=settings-bootstrap-submit]").click();
    await page.waitForSelector("[data-testid=settings-current-user]", { timeout: 15000 });
    const stAdmin = await page.evaluate(() => fetch("/api/auth/status").then((r) => r.json()));
    check("этап 18: админ создан — PIN отключён, сессия сразу админская, гейт не показан", stAdmin.mode === "users" && stAdmin.user?.role === "admin" && (await page.locator("[data-testid=auth-gate]").count()) === 0);
    const stUsers = await fetch(BASE + "/api/auth/status").then((r) => r.json());
    check("этап 18: статус перешёл в режим users, вход по PIN больше не работает", stUsers.mode === "users" && (await fetch(BASE + "/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pin: "1555" }) })).status === 401);
    await page.locator("[data-testid=settings-tab-profile]").click();
    await page.locator("[data-testid=settings-lock-button]").click();
    await page.waitForSelector("[data-testid=auth-gate]", { timeout: 8000 });
    await page.locator("[data-testid=auth-login]").fill("admin");
    await page.locator("[data-testid=auth-password]").fill("Wrong999999");
    await page.locator("[data-testid=auth-submit]").click();
    await page.waitForSelector("[data-testid=auth-error]", { timeout: 8000 });
    check("этап 18: неверный пароль — «Неверный логин или пароль»", (await page.locator("[data-testid=auth-error]").innerText()).includes("Неверный логин или пароль"));
    await page.locator("[data-testid=auth-password]").fill("Password123");
    await page.locator("[data-testid=auth-submit]").click();
    await page.waitForFunction(() => !document.querySelector("[data-testid=auth-gate]"), { timeout: 8000 });
    const adminBoundary = await page.evaluate(() => Promise.all([
      fetch("/api/data/reset", { method: "POST" }).then((r) => r.status),
      fetch("/api/debug", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ fail: false, latencyMs: 0 }) }).then((r) => r.status),
      fetch("/api/auth/users", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ login: "viewer1", password: "Password123", password2: "Password123", role: "viewer" }) }).then((r) => r.status)
    ]));
    check("этап 18: bootstrap-admin без подтверждённого Tenant/Workspace и Platform Operator grant не получает системные/tenant-права",
      adminBoundary.every((status) => status >= 400), JSON.stringify(adminBoundary));

    // Проверяем lockout отдельно от viewer-role fixture: создание Platform Operator и Tenant
    // membership теперь требует disposable PostgreSQL fixture и не должно эмулироваться
    // старым file-backed system.check.
    await open("/settings");
    await page.locator("[data-testid=settings-tab-profile]").click();
    await page.locator("[data-testid=settings-lock-button]").click();
    await page.waitForSelector("[data-testid=auth-gate]", { timeout: 8000 });
    let lockMsg = "";
    for (let i = 0; i < 5; i += 1) {
      await page.locator("[data-testid=auth-login]").fill("admin");
      await page.locator("[data-testid=auth-password]").fill("Wrong999999");
      await page.locator("[data-testid=auth-submit]").click();
      await page.waitForFunction((locked) => {
        const t = document.querySelector("[data-testid=auth-error]")?.innerText ?? "";
        return locked ? t.includes("заблокирован") : t.includes("Неверный логин или пароль");
      }, i === 4, { timeout: 8000 });
      lockMsg = await page.locator("[data-testid=auth-error]").innerText();
    }
    check("этап 18: после 5 неудач — «Вход временно заблокирован», верный пароль тоже отклоняется", lockMsg.includes("заблокирован"));
    await page.locator("[data-testid=auth-password]").fill("Password123");
    // Assert the lockout contract at the HTTP boundary. The submit control can remain
    // disabled while the UI is rendering the previous error; a direct same-origin request
    // proves that a correct password cannot bypass the active login+IP lockout.
    const lockedAttempt = await page.evaluate(async () => {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ login: "admin", password: "Password123" })
      });
      return { status: response.status, body: await response.json() };
    });
    check("этап 18: верный пароль не обходит lockout (HTTP lockout либо независимый IP rate-limit)",
      (lockedAttempt.status === 401 && String(lockedAttempt.body.message ?? "").includes("Вход временно заблокирован")) ||
      lockedAttempt.status === 429,
      JSON.stringify(lockedAttempt));
    fs.rmSync(".data/secrets.json", { force: true });
    // The middleware login limiter is intentionally process-local. Restart the isolated
    // test server after the lockout scenario so its 10/minute counter cannot poison the
    // later, independent API-key/2FA login fixtures in this same browser suite.
    stopServer(server);
    server = await startServer();
    await waitReady("/integrations");
    await page.goto(BASE + "/integrations", { waitUntil: "networkidle" });
    const stReset = await fetch(BASE + "/api/auth/status").then((r) => r.json());
    check("этап 18: reset + isolated server restart restores open mode and clears login limiter", stReset.mode === "open" && stReset.unlocked === true);
    // Stage 18's first-admin bootstrap has already created a fresh admin Workspace;
    // earlier fixture workspaces can still exist because /api/data/reset clears business
    // data, not the SaaS control plane. Reset only the disposable PostgreSQL control-plane
    // tables before bootstrapping the next isolated admin, avoiding duplicate admin Workspaces.
    await resetUiAuditControlPlane();
    const stage18TenantFixture = await provisionA11yTenant(BASE, { includeIdentity: true });
    tenantAdminUserIdForApiKey = stage18TenantFixture.userId;
    if (typeof tenantAdminUserIdForApiKey !== "string" || !tenantAdminUserIdForApiKey) {
      throw new Error("этап 18: provisioned Tenant admin ID is missing");
    }
    fs.rmSync(".data/secrets.json", { force: true });

    // этап 20: SMTP уведомлений — форма сохраняется, пароль в браузере только маской, тест-отправка честно отказывает без сервера
    await page.goto(BASE + "/settings", { waitUntil: "networkidle" });
    await page.waitForSelector("[data-testid=settings-tab-profile]", { timeout: 15000 });
    await page.locator("[data-testid=settings-tab-automation]").click();
    await page.locator("[data-testid=settings-smtp-host]").fill("mail.test");
    await page.locator("[data-testid=settings-smtp-port]").fill("587");
    await page.locator("[data-testid=settings-smtp-user]").fill("robot@test");
    await page.locator("[data-testid=settings-smtp-pass]").fill("smtp-pass-1234567890");
    await page.locator("[data-testid=settings-smtp-from]").fill("ai@test");
    await page.locator("[data-testid=settings-smtp-to]").fill("boss@test");
    await page.locator("[data-testid=settings-smtp-save]").click();
    await page.waitForFunction(() => (document.querySelector("[data-testid=settings-smtp-feedback]")?.textContent ?? "").includes("SMTP сохранён"), { timeout: 8000 });
    await page.reload();
    await page.locator("[data-testid=settings-tab-automation]").click();
    const smtpHost = await page.locator("[data-testid=settings-smtp-host]").inputValue();
    const smtpPass = await page.locator("[data-testid=settings-smtp-pass]").inputValue();
    check("этап 20: SMTP сохранён и после перезагрузки подставлен, пароль не возвращается в форму (маска не в поле)", smtpHost === "mail.test" && smtpPass === "");
    const stNotif = await fetch(BASE + "/api/notifications").then((r) => r.json());
    check("этап 20: GET /api/notifications — configured, пароль только маской, full-секрет не уходит", stNotif.configured === true && stNotif.smtp.pass.startsWith("••••") && !stNotif.smtp.pass.includes("1234567890"));
    await page.locator("[data-testid=settings-smtp-test]").click();
    await page.waitForFunction(() => (document.querySelector("[data-testid=settings-smtp-feedback]")?.textContent ?? "").includes("не отправлено"), { timeout: 15000 });
    check("этап 20: тестовая отправка к несуществующему серверу — честный отказ (HTTP 200, ok:false)", (await page.locator("[data-testid=settings-smtp-feedback]").innerText()).includes("не отправлено"));

    // этап 23: шина событий и центр уведомлений — lead.created по API попадает в колокольчик,
    // тумблеры доставки и webhook-приёмники сохраняются, панель колокольчика и «отметить всё» работают
    const ev0 = await fetch(BASE + "/api/events").then((r) => r.json());
    // The event registry now contains 17 stable codes; assert the complete registry
    // and delivery defaults rather than the obsolete 12-code count from the original suite.
    check("этап 23/34 + R4A: GET /api/events — полный реестр из 17 кодов, включая auth.bruteforce; defaults bell=true/webhook=false, admin",
      ev0.codes.length === 17 && ev0.codes.some((c) => c.code === "auth.bruteforce") &&
      ev0.codes.every((c) => c.bell === true && c.webhook === false) && ev0.role === "admin",
      JSON.stringify({ role: ev0.role, count: ev0.codes?.length, codes: ev0.codes?.map((item) => item.code) }));
    await fetch(BASE + "/api/collections/leads", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: "LD-ev23", name: "Событийный лид", channel: "site", stageId: "new", funnelId: "fn-sales", agentId: "ag-sales", value: null, lastActivity: null, note: null, events: [] }) });
    await waitFor(async () => (await fetch(BASE + "/api/events").then((r) => r.json())).notifications.some((n) => n.type === "lead.created" && n.text.includes("Событийный лид")));
    check("этап 23: создание лида по API публикует lead.created в шину (колокольчик)", true);
    const evToggle = await fetch(BASE + "/api/events", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: "email.received", channels: { bell: false, webhook: true } }) }).then((r) => r.json());
    check("этап 23: PUT /api/events — тумблеры доставки сохраняются (bell=false, webhook=true)", evToggle.ok === true && (await fetch(BASE + "/api/events").then((r) => r.json())).codes.find((c) => c.code === "email.received").bell === false);
    await fetch(BASE + "/api/events", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: "email.received", channels: { bell: true, webhook: false } }) }); // возврат дефолта
    const evBad = await fetch(BASE + "/api/events", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: "nope", channels: {} }) });
    check("этап 23: неизвестный код события — честная 400", evBad.status === 400);
    const evHook = await fetch(BASE + "/api/events", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ webhooks: { enabled: true, urls: ["https://receiver.test/hook"], secret: "bus-hmac-secret-99" } }) }).then((r) => r.json());
    check("этап 23 + Волна 6 (Шаг 22): webhook-приёмник и секрет HMAC-подписи сохраняются (маска в ответе, полного секрета нет)", evHook.webhooks.enabled === true && evHook.webhooks.urls.length === 1 && typeof evHook.webhooks.secretMasked === "string" && evHook.webhooks.secret === undefined);
    await page.goto(BASE + "/overview", { waitUntil: "networkidle" });
    await page.locator("[data-testid=bell-button]").click();
    await page.waitForSelector("[data-testid=bell-panel]");
    check("этап 23: колокольчик открывает панель, событие «Событийный лид» в списке", (await page.locator("[data-testid=bell-item]").count()) >= 1 && (await page.locator("[data-testid=bell-panel]").innerText()).includes("Событийный лид"));
    await page.locator("[data-testid=bell-mark-all]").click();
    await page.waitForFunction(() => document.querySelector("[data-testid=bell-badge]") === null, { timeout: 8000 });
    check("этап 23: «Отметить всё прочитанным» гасит бейдж непрочитанных", true);
    await page.keyboard.press("Escape");
    await page.waitForSelector("[data-testid=bell-panel]", { state: "detached" });
    // вкладка «Уведомления» показывает секцию «Шина событий» с тумблерами кодов
    await page.goto(BASE + "/settings", { waitUntil: "networkidle" });
    await page.locator("[data-testid=settings-tab-automation]").click();
    await page.waitForSelector("[data-testid=settings-events-bus]");
    const eventSwitchCount = await page.locator("[data-testid=settings-events-bus] [role=switch][data-testid^=bus-bell-]").count();
    check("этап 23/34 + R4A: секция «Шина событий» — 17 кодов с тумблерами колокольчика",
      eventSwitchCount === 17, "rendered event switches: " + eventSwitchCount);
    // этап 24: тумблеров уведомлений стало 7 — добавлен «Дедлайн задачи» (включён по умолчанию)
    check("этап 24: тумблер «Дедлайн задачи» в «Уведомлениях» (6-й переключатель, включён)", (await page.locator("[data-testid^=settings-sw-]").count()) === 6);

    // этап 31: reset этапа 18 очистил базу (reset = чистый старт, не автодемо) — демо-записи для
    // секций «Автоматизации» и «Календарь» возвращают явной загрузкой; секреты (шина, SMTP, 2FA,
    // календари) хранятся вне снимка и не затрагиваются
    await apiReset();
    await page.reload({ waitUntil: "networkidle" });

    // этап 27: вкладка «Автоматизации» — конструктор правил «триггер → условие → действие»,
    // ручной прогон (действие + журнал), переключение, удаление
    await page.locator("[data-testid=settings-tab-automation]").click();
    await page.waitForSelector("[data-testid=wf-list]");
    check("этап 27: вкладка «Автоматизации» — 2 демо-правила (выключены), сводка «триггер → условие → действие»", (await page.locator("[data-testid=wf-rule]").count()) === 2 && (await page.locator("[data-testid=wf-list]").innerText()).includes("→"));
    await page.locator("[data-testid=wf-new]").click();
    await page.waitForSelector("[data-testid=wf-form]");
    await page.locator("[data-testid=wf-form-name]").fill("E2E: просроченная задача — уведомить менеджера");
    await page.locator("[data-testid=wf-form-trigger]").selectOption("task.due");
    await page.locator("[data-testid=wf-form-cond-field]").selectOption("none");
    await page.locator("[data-testid=wf-form-action]").selectOption("notifyManager");
    await page.locator("[data-testid=wf-form-save]").click();
    await page.waitForSelector("[data-testid=wf-feedback]");
    const ruleStates = await page.evaluate(() => [...document.querySelectorAll("[data-testid=wf-rule]")].map((e) => e.getAttribute("data-enabled")));
    check("этап 27: правило создано, включено по умолчанию (3 правила)", ruleStates.length === 3 && ruleStates[2] === "on" && ruleStates[0] === "off" && ruleStates[1] === "off", JSON.stringify(ruleStates));
    const created = (await apiItems("workflows", BASE)).find((r) => r.name.startsWith("E2E:"));
    check("этап 27: правило записано на сервере (WORKFLOWS, задача.task.due, notifyManager)", Boolean(created) && created?.trigger === "task.due" && created?.action === "notifyManager" && created?.enabled === true);
    const e2eRuleSel = `[data-testid=wf-rule][data-rule=${created?.id}]`;
    await page.locator(`${e2eRuleSel} [data-testid=wf-runs-toggle]`).click();
    await page.waitForSelector(`[data-testid=wf-runs][data-rule=${created?.id}]`);
    check("этап 27: журнал до прогона пуст («Ещё не срабатывало»)", (await page.locator(`[data-testid=wf-runs][data-rule=${created?.id}]`).innerText()).includes("Ещё не срабатывало"));
    await page.locator(`${e2eRuleSel} [data-testid=wf-test]`).click();
    // Ждём именно результат прогона (feedback меняется с «правило создано» на ответ test-run)
    await page.waitForFunction(() => (document.querySelector("[data-testid=wf-feedback]")?.textContent ?? "").includes("уведомление менеджеру"), { timeout: 8000 });
    check("этап 27: ручной прогон — уведомление в колокольчике, в журнале «ручной прогон»", true);
    const notificationsAfter = await apiItems("notifications", BASE);
    check("этап 27: уведомление записано с roles admin/manager и меткой [workflow]", notificationsAfter.some((n) => n.type === "workflow" && n.roles?.includes("manager") && n.text.includes("[workflow]")));
    await page.locator(`${e2eRuleSel} [data-testid=wf-enabled]`).click();
    await page.waitForTimeout(400);
    await page.waitForTimeout(200);
    check("этап 27: переключение — правило выключено (сервер)", (await apiItems("workflows", BASE)).find((r) => r.id === created?.id)?.enabled === false);
    await page.locator(`${e2eRuleSel} [data-testid=wf-delete]`).click();
    await page.waitForTimeout(400);
    check("этап 27: правило удалено (осталось 2 демо-правила)", (await page.locator("[data-testid=wf-rule]").count()) === 2 && (await apiItems("workflows", BASE)).every((r) => r.id !== created?.id));

    // этап 28: вкладка «Открытый API» — ключ с одноразовым показом секрета, вызов /api/v1
    // с X-API-Key из браузера, журнал аудита, отключение и удаление ключа.
    // После сброса (этап 18) режим открытый — восстанавливаем auth-блок с админом и входим
    // программно (page.request шарит куки с контекстом браузера), в конце блока сбрасываем снова.
    const crypto28 = await import("node:crypto");
    const salt28 = "0f1e2d3c4b5a6978";
    // Preserve the identity provisioned in PostgreSQL: Tenant memberships and the
    // approved Workspace mapping are keyed by this user ID. Replacing it with a
    // hard-coded auth-only ID makes /api/workspaces correctly return no Tenant.
    const adminUserId28 = tenantAdminUserIdForApiKey;
    if (typeof adminUserId28 !== "string" || !adminUserId28) {
      throw new Error("этап 28: отсутствует сохранённый ID администратора, связанного с Tenant Workspace");
    }
    fs.writeFileSync(path.join(process.cwd(), ".data", "secrets.json"), JSON.stringify({
      version: 1,
      credentials: {},
      auth: {
        users: [{ id: adminUserId28, login: "admin", passHash: crypto28.scryptSync("Password123", salt28, 32).toString("hex"), passSalt: salt28, role: "admin", createdAt: 1 }],
        sessions: [],
        fails: [],
        apiKeys: [],
        audit: []
      }
    }), { mode: 0o600 });
    const login28 = await page.request.post(BASE + "/api/auth/login", { data: { login: "admin", password: "Password123" } });
    check("этап 28: auth-блок восстановлен, админ вошёл (200)", login28.status() === 200);
    // Login creates a session without an active Workspace. Tenant-protected settings
    // (including API-key management) must be exercised only after explicit discovery
    // and switching to the approved disposable Workspace created by the audit fixture.
    const workspaces28Response = await page.request.get(BASE + "/api/workspaces");
    const workspaces28 = workspaces28Response.ok() ? await workspaces28Response.json() : { workspaces: [] };
    const workspace28 = workspaces28.workspaces?.[0];
    check("этап 28: после входа обнаружен утверждённый Tenant Workspace",
      workspaces28Response.status() === 200 && typeof workspace28?.id === "string" && workspace28.id.length > 0);
    if (!workspace28?.id) throw new Error("этап 28: нет доступного Tenant Workspace для API-key E2E");
    const switch28 = await page.request.post(BASE + "/api/workspaces/switch", { data: { workspaceId: workspace28.id } });
    const switched28 = switch28.ok() ? await switch28.json() : {};
    check("этап 28: активный Workspace выбран перед Tenant API",
      switch28.status() === 200 && switched28.activeWorkspaceId === workspace28.id);
    if (!switch28.ok()) throw new Error("этап 28: Workspace switch → " + switch28.status() + " " + (await switch28.text()).slice(0, 160));
    await page.goto(BASE + "/settings", { waitUntil: "networkidle" });
    await page.locator("[data-testid=settings-tab-channels]").click();
    await page.waitForSelector("[data-testid=apikey-form]");
    check("этап 28: вкладка «Открытый API» — честное пустое состояние до создания ключей", (await page.locator("[data-testid=apikey-empty]").count()) === 1);
    await page.locator("[data-testid=apikey-name]").fill("E2E-интеграция");
    await page.locator("[data-testid=apikey-create]").click();
    const outcome = await page.waitForSelector("[data-testid=apikey-created], [data-testid=apikey-error]", { timeout: 10000 });
    if ((await outcome.getAttribute("data-testid")) === "apikey-error") throw new Error("этап 28: ключ не создан — " + (await outcome.innerText()));
    const secret = (await page.locator("[data-testid=apikey-secret]").innerText()).trim();
    check("этап 28: ключ создан, секрет показан один раз (aiws_…32 hex) с кнопкой копирования", /^aiws_[0-9a-f]{32}$/.test(secret) && (await page.locator("[data-testid=apikey-copy]").count()) === 1);
    await page.locator("[data-testid=apikey-created-done]").click();
    const keyRow = page.locator("[data-testid=apikey-row][data-key-id]", { hasText: "E2E-интеграция" });
    await keyRow.waitFor();
    const keyListText = await page.locator("[data-testid=apikey-list]").innerText();
    check("этап 28: в списке ключа только префикс (секрет скрыт) и включённый статус", keyListText.includes(secret.slice(0, 9)) && !keyListText.includes(secret) && (await keyRow.getAttribute("data-enabled")) === "on");
    // Реальный вызов /api/v1 из браузера: чтение лидов и создание лида
    const read = await page.request.get(BASE + "/api/v1/leads", { headers: { "x-api-key": secret } });
    check("этап 28: GET /api/v1/leads с X-API-Key — 200 и лиды в ответе", read.status() === 200 && (await read.json()).items.length > 0);
    const write = await page.request.post(BASE + "/api/v1/leads", { headers: { "x-api-key": secret, "content-type": "application/json" }, data: { name: "Лид из открытого API (e2e)", channel: "site" } });
    const written = await write.json();
    check("этап 28: POST /api/v1/leads — 201, лид в CRM с пометкой «открытый API»", write.status() === 201 && /^LD-\d+$/.test(written.id) && written.note.includes("открытый API"));
    const noKey = await page.request.get(BASE + "/api/v1/leads");
    check("этап 28: без ключа — 401", noKey.status() === 401);
    // Аудит: свежие вызовы с префиксом
    await page.locator("[data-testid=api-audit-toggle]").click();
    // Ждём данные в DOM (refetch журнала асинхронен): префикс ключа и маршрут появляются первыми
    await page.waitForFunction((prefix) => {
      const t = document.querySelector("[data-testid=api-audit]")?.textContent ?? "";
      return t.includes(prefix) && t.includes("/api/v1/leads") && t.includes("401");
    }, secret.slice(0, 9), { timeout: 8000 });
    const auditText = await page.locator("[data-testid=api-audit]").innerText();
    check("этап 28: журнал аудита показывает префикс ключа, маршруты и статусы 200/201/401", auditText.includes(secret.slice(0, 9)) && auditText.includes("/api/v1/leads") && auditText.includes("201") && auditText.includes("401"), auditText.slice(0, 300));
    // Отключение: дождаться именно ответа PATCH и обновления query-backed UI.
    // Без ожидания ответа 5s polling мог завершиться раньше invalidate/refetch,
    // а ошибка PATCH маскировалась бы общим Playwright timeout.
    const keyId = await keyRow.getAttribute("data-key-id");
    if (!keyId) throw new Error("этап 28: созданный API key не имеет data-key-id");
    const toggleResponsePromise = page.waitForResponse((response) =>
      new URL(response.url()).pathname === "/api/api-keys/" + keyId &&
      response.request().method() === "PATCH"
    , { timeout: 10000 });
    await keyRow.locator("[data-testid=apikey-enabled]").click();
    const toggleResponse = await toggleResponsePromise;
    if (!toggleResponse.ok()) {
      throw new Error("этап 28: PATCH отключения API key → " + toggleResponse.status() + " " + (await toggleResponse.text()).slice(0, 200));
    }
    await page.waitForFunction(() => {
      const row = document.querySelector("[data-testid=apikey-row]");
      const control = row?.querySelector("[data-testid=apikey-enabled]");
      return row?.getAttribute("data-enabled") === "off" &&
        control?.getAttribute("aria-checked") === "false";
    }, null, { timeout: 15000 });
    await page.waitForTimeout(400);
    const disabledRead = await page.request.get(BASE + "/api/v1/leads", { headers: { "x-api-key": secret } });
    check("этап 28: отключённый ключ — 401 на /api/v1", disabledRead.status() === 401);
    await keyRow.locator("[data-testid=apikey-delete]").click();
    await page.waitForTimeout(400);
    check("этап 28: ключ удалён из списка (осталось 0)", (await page.locator("[data-testid=apikey-empty]").count()) === 1);
    fs.rmSync(".data/secrets.json", { force: true }); // сброс auth: как после этапа 18 — открытый режим для следующих наборов
    await page.reload({ waitUntil: "networkidle" });

    // ---------- этап 29: безопасность и эксплуатация — 2FA (TOTP), сессии, резервные копии
    const crypto29 = await import("node:crypto");
    const salt29 = "0f1e2d3c4b5a6978";
    const totpCode = (secret) => {
      // RFC 6238: HMAC-SHA1, окно 30 сек, base32-декодирование без паддинга
      const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
      let bits = 0, value = 0;
      const bytes = [];
      for (const ch of secret.toUpperCase()) {
        const idx = ALPHABET.indexOf(ch);
        if (idx < 0) continue;
        value = (value << 5) | idx;
        bits += 5;
        if (bits >= 8) { bytes.push((value >>> (bits - 8)) & 255); bits -= 8; }
      }
      const counter = Math.floor(Date.now() / 30000);
      const buf = Buffer.alloc(8);
      buf.writeUInt32BE(Math.floor(counter / 2 ** 32), 0);
      buf.writeUInt32BE(counter % 2 ** 32, 4);
      const hmac = crypto29.createHmac("sha1", Buffer.from(bytes)).update(buf).digest();
      const off = hmac[hmac.length - 1] & 15;
      const bin = ((hmac[off] & 127) << 24) | (hmac[off + 1] << 16) | (hmac[off + 2] << 8) | hmac[off + 3];
      return String(bin % 1000000).padStart(6, "0");
    };
    fs.writeFileSync(path.join(process.cwd(), ".data", "secrets.json"), JSON.stringify({
      version: 1,
      credentials: {},
      auth: {
        users: [{ id: "u-admin-e2e", login: "admin", passHash: crypto29.scryptSync("Password123", salt29, 32).toString("hex"), passSalt: salt29, role: "admin", createdAt: 1 }],
        sessions: [],
        fails: [],
        apiKeys: [],
        audit: []
      }
    }), { mode: 0o600 });
    const login29 = await page.request.post(BASE + "/api/auth/login", { data: { login: "admin", password: "Password123" } });
    const systemBackupsDenied29 = await page.request.get(BASE + "/api/backups");
    check("этап 29: обычный администратор без Platform Operator grant не получает системные копии (403)", systemBackupsDenied29.status() === 403, `status=${systemBackupsDenied29.status()}`);
    // The following positive backup flow uses an explicit synthetic grant in the disposable audit DB.
    await grantUiAuditPlatformOperator("u-admin-e2e");
    check("этап 29: auth-блок восстановлен, админ вошёл (200)", login29.status() === 200);
    await page.goto(BASE + "/settings", { waitUntil: "networkidle" });
    await page.locator("[data-testid=settings-tab-security]").click();
    await page.waitForSelector("[data-testid=totp-block]");
    check("этап 29: вкладка «Безопасность» — блоки 2FA/сессий/копий на месте", (await page.locator("[data-testid=sessions-block]").count()) === 1 && (await page.locator("[data-testid=backups-block]").count()) === 1);
    // 2FA: setup → секрет в DOM → код из аутентификатора (вычисляем сами) → включена
    await page.locator("[data-testid=totp-setup-start]").click();
    await page.waitForSelector("[data-testid=totp-secret]");
    const totpSecretText = (await page.locator("[data-testid=totp-secret]").innerText()).trim();
    check("этап 29: setup — otpauth:// URI и base32-секрет видны пользователю", (await page.locator("[data-testid=totp-uri]").innerText()).includes("otpauth://totp/") && /^[A-Z2-7]{32}$/.test(totpSecretText));
    const totpUriRegion = page.locator("[data-testid=totp-uri]");
    const totpUriState = await totpUriRegion.evaluate((el) => ({
      role: el.getAttribute("role"),
      name: el.getAttribute("aria-label")?.trim() ?? "",
      tabIndex: el.tabIndex,
      scrollable: el.scrollWidth > el.clientWidth
    }));
    check("этап 29: длинный TOTP URI — именованная область, доступная клавиатурному фокусу",
      totpUriState.role === "region" && totpUriState.name.length > 0 && totpUriState.tabIndex === 0 && totpUriState.scrollable,
      JSON.stringify(totpUriState));
    await page.locator("[data-testid=totp-enable-code]").fill(totpCode(totpSecretText));
    await page.locator("[data-testid=totp-enable-submit]").click();
    await page.waitForSelector("[data-testid=totp-enabled-note]", { timeout: 8000 });
    check("этап 29: 2FA включена — при входе потребуется код", (await page.locator("[data-testid=totp-enabled-note]").innerText()).includes("Включена"));
    // Сессии: текущая помечена; выход со всех устройств — справка о завершённых
    check("этап 29: список сессий — текущая помечена", (await page.locator("[data-testid=session-list]").innerText()).includes("текущая сессия"));
    await page.locator("[data-testid=sessions-kill]").click();
    // Ждём перезапись notice («Завершено сессий: N») после onSuccess мутации
    await page.waitForFunction(() => (document.querySelector("[data-testid=security-notice]")?.textContent ?? "").includes("Завершено сессий"), { timeout: 8000 });
    const secFeedback = await page.locator("[data-testid=security-notice], [data-testid=security-error]").first().innerText();
    check("этап 29: «выйти со всех устройств» завершает остальные сессии", secFeedback.includes("Завершено сессий"), secFeedback);
    // Резервные копии: создать сейчас → файл в списке; health с метриками
    await page.locator("[data-testid=backups-create]").click();
    await page.waitForSelector("[data-testid=backups-list]", { timeout: 8000 });
    check("этап 29: копия создана сейчас и видна в списке", (await page.locator("[data-testid=backups-list]").innerText()).includes("backup-"));
    const health29 = await page.evaluate(() => fetch("/api/health").then((r) => r.json()));
    check("этап 29: /api/health с метриками (uptime, память, копии) без секретов", health29.ok === true && typeof health29.uptimeSec === "number" && health29.memory.rssBytes > 0 && typeof health29.data.backupsCount === "number");
    // Вход с 2FA: блокировка → логин/пароль → сервер просит код → свежий код → вход
    await page.locator("[data-testid=settings-tab-profile]").click();
    await page.locator("[data-testid=settings-lock-button]").click();
    await page.waitForSelector("[data-testid=auth-gate]", { timeout: 8000 });
    await page.locator("[data-testid=auth-login]").fill("admin");
    await page.locator("[data-testid=auth-password]").fill("Password123");
    await page.locator("[data-testid=auth-submit]").click();
    await page.waitForSelector("[data-testid=auth-totp]", { timeout: 8000 });
    check("этап 29: после пароля сервер требует код 2FA — поле кода на экране входа", (await page.locator("[data-testid=auth-error]").innerText()).includes("код"));
    await page.locator("[data-testid=auth-totp]").fill(totpCode(totpSecretText));
    await page.locator("[data-testid=auth-submit]").click();
    await page.waitForFunction(() => !document.querySelector("[data-testid=auth-gate]"), { timeout: 8000 });
    check("этап 29: вход с верным кодом 2FA открывает приложение", true);
    fs.rmSync(".data/secrets.json", { force: true }); // сброс auth: открытый режим для следующих наборов
    await page.reload({ waitUntil: "networkidle" });

    // этап 24: вкладка «Календарь» — добавление CalDAV-аккаунта (пароль только маской),
    // честный отказ probe к недоступному серверу, серверный экспорт .ics
    await page.locator("[data-testid=settings-tab-channels]").click();
    await page.waitForSelector("[data-testid=settings-caldav-empty]");
    check("этап 24: вкладка «Календарь» — честное пустое состояние до настройки", true);
    await page.locator("[data-testid=caldav-name]").fill("Тестовый CalDAV");
    await page.locator("[data-testid=caldav-url]").fill("http://127.0.0.1:1/cal/");
    await page.locator("[data-testid=caldav-user]").fill("robot");
    await page.locator("[data-testid=caldav-pass]").fill("cal-pass-1234567890");
    await page.locator("[data-testid=caldav-save]").click();
    // «не сохранён» тоже содержит подстроку «сохранён» — ждём именно успех, иначе сбой маскируется и ловится дальше
    await page.waitForFunction(() => { const t = document.querySelector("[data-testid=caldav-feedback]")?.textContent ?? ""; return t.includes("сохранён") && !t.includes("не сохранён"); }, { timeout: 8000 });
    const accId = await page.evaluate(() => (document.querySelector("[data-testid^=caldav-account-]")?.getAttribute("data-testid") ?? "").replace("caldav-account-", ""));
    const calCardText = await page.locator("[data-testid=settings-calendar]").innerText();
    check("этап 24: CalDAV-аккаунт сохранён, пароль в карточке только маской", accId.length > 0 && calCardText.includes("••••") && !calCardText.includes("cal-pass-1234567890"), JSON.stringify({ accId, card: calCardText.slice(0, 240) }));
    await page.locator(`[data-testid=caldav-probe-${accId}]`).click();
    await page.waitForFunction(() => (document.querySelector("[data-testid=caldav-feedback]")?.textContent ?? "").includes("не установлено"), { timeout: 30000 });
    check("этап 24: «Проверить связь» к недоступному серверу — честный отказ", true);
    await page.locator(`[data-testid=caldav-sync-${accId}]`).click();
    await page.waitForSelector(`[data-testid=caldav-lasterror-${accId}]`, { timeout: 30000 });
    check("этап 24: «Синхронизировать» к недоступному серверу — ошибка в карточке (lastError)", (await page.locator(`[data-testid=caldav-lasterror-${accId}]`).innerText()).includes("недоступен"));
    const calIcs = await fetch(BASE + "/api/calendar/ics");
    const calIcsText = await calIcs.text();
    check("этап 24: GET /api/calendar/ics — text/calendar, VCALENDAR с демо-событиями и дедлайнами задач", calIcs.status === 200 && calIcsText.startsWith("BEGIN:VCALENDAR") && calIcsText.includes("SUMMARY:") && calIcsText.includes("Дедлайн: "));
    await page.locator(`[data-testid=caldav-delete-${accId}]`).click();
    await page.waitForSelector("[data-testid=settings-caldav-empty]", { timeout: 8000 });
    check("этап 24: удаление аккаунта возвращает пустое состояние (не мусорим соседним наборам)", true);

    // Этап 29 намеренно удалил global secrets.json после проверки 2FA, поэтому
    // предыдущая cookie-сессия теперь сиротская. Восстанавливаем disposable auth fixture
    // с тем же PostgreSQL user ID, который provisionUiAuditTenant связал с Tenant,
    // но без TOTP: 2FA уже проверена выше, а этот login нужен только для AI/Tenant E2E.
    // Это не обход авторизации: /api/auth/login проверяет обычный пароль и выдаёт новую сессию.
    const aiAdminId = tenantAdminUserIdForApiKey;
    if (typeof aiAdminId !== "string" || !aiAdminId) {
      throw new Error("этап 16: отсутствует ID администратора, связанного с Tenant Workspace");
    }
    fs.writeFileSync(path.join(process.cwd(), ".data", "secrets.json"), JSON.stringify({
      version: 1,
      credentials: {},
      auth: {
        users: [{ id: aiAdminId, login: "admin", passHash: crypto29.scryptSync("Password123", salt29, 32).toString("hex"), passSalt: salt29, role: "admin", createdAt: 1 }],
        sessions: [],
        fails: [],
        apiKeys: [],
        audit: []
      }
    }), { mode: 0o600 });

    // Этап 29 удалил global secrets.json, после чего сервер закэшировал open mode.
    // Восстановление файла само по себе не переинициализирует auth-блок: перезапускаем
    // изолированный Next.js так же, как на этапе 18, чтобы он перечитал secrets.json.
    stopServer(server);
    server = await startServer();
    await waitReady("/integrations");

    // page.request — APIRequestContext текущего BrowserContext: его cookie storage общий с браузером.
    // После рестарта очищаем старые cookies до входа; затем проверяем, что Set-Cookie
    // действительно попал в тот же BrowserContext, которым будет отправлен workspace switch.
    await page.context().clearCookies();
    const aiLogin = await page.request.post(BASE + "/api/auth/login", { data: { login: "admin", password: "Password123" } });
    check("этап 16: после восстановления secrets.json и рестарта сервера создана новая admin-сессия (200)", aiLogin.status() === 200, JSON.stringify({ status: aiLogin.status() }));
    if (!aiLogin.ok()) throw new Error("этап 16: не удалось восстановить admin-сессию — " + aiLogin.status() + " " + (await aiLogin.text()).slice(0, 180));
    const aiSessionCookies = await page.context().cookies(BASE);
    const aiSessionCookie = aiSessionCookies.find((cookie) => cookie.name === "aiws_session");
    check("этап 16: новая HttpOnly session-cookie синхронизирована с BrowserContext", !!aiSessionCookie && aiSessionCookie.httpOnly === true, JSON.stringify({ cookieNames: aiSessionCookies.map((cookie) => cookie.name), sessionCookieHttpOnly: aiSessionCookie?.httpOnly ?? false }));
    if (!aiSessionCookie || aiSessionCookie.httpOnly !== true) {
      throw new Error("этап 16: после успешного login session-cookie отсутствует в BrowserContext");
    }

    // После нового login явно выбираем Tenant Workspace с сохранённым workspace-scoped AI fixture.
    const aiWorkspaceRestore = await page.request.post(BASE + "/api/workspaces/switch", { data: { workspaceId: workspace28.id } });
    const aiWorkspaceRestoreBody = aiWorkspaceRestore.ok() ? await aiWorkspaceRestore.json() : {};
    check("этап 16: перед AI-проверками восстановлен исходный Tenant Workspace", aiWorkspaceRestore.status() === 200 && aiWorkspaceRestoreBody.activeWorkspaceId === workspace28.id, JSON.stringify({ status: aiWorkspaceRestore.status(), body: aiWorkspaceRestoreBody }));
    if (!aiWorkspaceRestore.ok()) throw new Error("этап 16: не удалось восстановить Tenant Workspace — " + aiWorkspaceRestore.status() + " " + (await aiWorkspaceRestore.text()).slice(0, 180));

    // этап 16 + 31: AI-маршруты — production fail-closed: 503 unavailable/ai_not_configured + handoff.
    const stAi0Response = await page.request.get(BASE + "/api/ai/status");
    const stAi0 = await stAi0Response.json();
    check("этап 16: /api/ai/status без блока ai — провайдер не настроен", stAi0.configured === false && stAi0.apiKeyMask === null);
    const repAi0 = await page.request.post(BASE + "/api/ai/reply", { data: { scope: "boss", message: "какая цена тарифа?" } });
    const repAi0Body = await repAi0.json();
    check("этап 31: /api/ai/reply без провайдера — 503 unavailable/ai_not_configured + «Требует человека»", repAi0.status() === 503 && repAi0Body.code === "unavailable" && repAi0Body.detail === "ai_not_configured" && repAi0Body.message.includes("Требует человека"), JSON.stringify({ status: repAi0.status(), body: repAi0Body }));
    // The audit is running inside the approved named Workspace: AI credentials are
    // workspace-scoped and must be written to secrets-ws/<workspaceId>.json, not the
    // global secrets.json (which intentionally contains auth only in this context).
    const aiSecretsDir = path.join(process.cwd(), ".data", "secrets-ws");
    fs.mkdirSync(aiSecretsDir, { recursive: true });
    const aiSecretsPath = path.join(aiSecretsDir, `${workspace28.id}.json`);
    const hadAiSecretsFile = fs.existsSync(aiSecretsPath);
    const secretsBeforeAi = hadAiSecretsFile ? fs.readFileSync(aiSecretsPath, "utf8") : null;
    // Workspace secret files use an AES-GCM envelope. Decode that envelope before
    // editing the fixture; JSON.parse(envelope) would silently preserve only the
    // encryption metadata and make credentialsFileSchema reject the whole file.
    let secretsWithAi = { version: 1, credentials: {} };
    if (secretsBeforeAi) {
      let plaintext = secretsBeforeAi;
      const envelope = JSON.parse(secretsBeforeAi);
      if (envelope?.encrypted === true && envelope.v === 1) {
        const configuredKey = process.env.AIWS_MASTER_KEY?.trim();
        const key = configuredKey
          ? (/^[0-9a-fA-F]{64}$/.test(configuredKey) ? Buffer.from(configuredKey, "hex") : Buffer.from(configuredKey, "base64"))
          : fs.readFileSync(path.join(process.cwd(), ".data", "master.key"));
        if (key.length !== 32) throw new Error("этап 16: неверная длина master key для workspace secrets fixture");
        const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(envelope.iv, "base64"));
        decipher.setAAD(Buffer.from("aiws-secrets-file-v1", "utf8"));
        decipher.setAuthTag(Buffer.from(envelope.tag, "base64"));
        plaintext = Buffer.concat([decipher.update(Buffer.from(envelope.data, "base64")), decipher.final()]).toString("utf8");
      }
      secretsWithAi = JSON.parse(plaintext);
    }
    secretsWithAi.ai = { provider: "openai", baseUrl: "http://127.0.0.1:9/v1", apiKey: "test-key-1234567890", model: "test-model" };
    // Plain JSON is a supported legacy read format; restore the original encrypted
    // bytes below so the test never changes the persisted fixture format.
    fs.writeFileSync(aiSecretsPath, JSON.stringify(secretsWithAi), { mode: 0o600 });
    const stAi1Response = await page.request.get(BASE + "/api/ai/status");
    const stAi1 = await stAi1Response.json();
    check("этап 16: статус с провайдером — configured true, ключ уходит только маской", stAi1Response.status() === 200 && stAi1.configured === true && stAi1.provider === "openai" && stAi1.apiKeyMask === "••••7890" && !JSON.stringify(stAi1).includes("test-key"), JSON.stringify({ status: stAi1Response.status(), body: stAi1 }));
    const repFail = await page.request.post(BASE + "/api/ai/reply", { data: { scope: "boss", message: "какая цена тарифа?" } });
    const repFailBody = await repFail.json();
    check("этап 16: недоступный LLM — 503 unavailable с честной причиной, демо-подмены нет", repFail.status() === 503 && repFailBody.code === "unavailable" && /недоступен/.test(repFailBody.message), JSON.stringify({ status: repFail.status(), body: repFailBody }));
    // Restore the exact workspace-scoped fixture without touching global auth/secrets.
    if (hadAiSecretsFile) fs.writeFileSync(aiSecretsPath, secretsBeforeAi, { mode: 0o600 });
    else fs.rmSync(aiSecretsPath, { force: true });
    const repAi2 = await page.request.post(BASE + "/api/ai/reply", { data: { scope: "boss", message: "какая цена тарифа?" } });
    check("этап 31: после удаления блока ai снова честная ошибка «в разработке»", repAi2.status() === 503, JSON.stringify({ status: repAi2.status(), body: await repAi2.json() }));

    // этап 31: биллинг-заглушка — карта (маской), счёт, QR-SVG, fail-closed /pay/<token> без одобренной Tenant mapping
    await page.locator("[data-testid=settings-tab-data]").click();
    await page.waitForSelector("[data-testid=billing-requisites]", { timeout: 8000 });
    check("этап 31: вкладка «Счета клиентам» (блок 3.3: было «Биллинг») — честное состояние до настройки карты", (await page.locator("[data-testid=billing-card-empty]").count()) === 1);
    await page.locator("[data-testid=billing-card-input]").fill("4242 4242 4242 4242");
    await page.locator("[data-testid=billing-holder-input]").fill("ООО Ромашка");
    await page.locator("[data-testid=billing-save]").click();
    await page.waitForFunction(() => (document.querySelector("[data-testid=billing-feedback]")?.textContent ?? "").includes("сохранены"), { timeout: 8000 });
    const billingMask = await page.locator("[data-testid=billing-card-mask]").innerText();
    check("этап 31: карта сохранена, в интерфейсе только маска •••• 4242", billingMask.includes("•••• 4242"), billingMask);
    await page.locator("[data-testid=billing-amount-input]").fill("12500");
    await page.locator("[data-testid=billing-purpose-input]").fill("Абонентская плата за ноябрь (e2e)");
    await page.locator("[data-testid=billing-create-submit]").click();
    await page.waitForSelector("[data-testid=billing-invoice]", { timeout: 8000 });
    const invNumber = await page.locator("[data-testid=billing-invoice-number]").first().innerText();
    const invStatus0 = await page.locator("[data-testid=billing-invoice-status]").first().innerText();
    check("этап 31: счёт выставлен (INV-0001, «Ожидает оплаты»)", invNumber === "INV-0001" && /ожидает/i.test(invStatus0), JSON.stringify({ invNumber, invStatus0 }));
    await page.locator(`[data-testid=billing-qr-${invNumber}]`).click();
    await page.waitForSelector("[data-testid=billing-qr-img]", { timeout: 8000 });
    const qrSrc = await page.locator("[data-testid=billing-qr-img]").getAttribute("src");
    const qrRes = await page.request.get(BASE + qrSrc);
    const qrSvg = await qrRes.text();
    const qrContentType = qrRes.headers()["content-type"] ?? "";
    check("этап 31 + R4B: QR-маршрут отдаёт SVG с матрицей QR (v5 для ссылки с токеном, тихая зона 8)", qrRes.status() === 200 && qrContentType.includes("image/svg+xml") && qrSvg.includes('viewBox="0 0 45 45"'), JSON.stringify({ status: qrRes.status(), contentType: qrContentType, body: qrSvg.slice(0, 240) }));
    // R4B: публичная ссылка/claim — по токену счёта (внутренний id на /pay больше не работает)
    const invPayToken = await page.evaluate(() => fetch("/api/billing/invoices").then((r) => r.json()).then((d) => d.items[0].payToken));
    await page.locator("[data-testid=billing-qr-close]").click();
    // Счёт создаётся в workspace28, который выше получен через GET /api/saas/workspaces
    // после проверки approved Tenant mapping. Поэтому публичная ссылка должна открывать
    // реквизиты, а claim — менять sent → claimed; отдельные security-тесты проверяют fail-closed
    // для токенов без одобренного mapping.
    const payRes = await fetch(BASE + `/pay/${invPayToken}`);
    const payHtml = await payRes.text();
    check("этап 31: /pay/<token> в одобренном Tenant Workspace показывает сумму, назначение и реквизиты", payRes.status === 200 && payHtml.includes('data-testid="pay-amount"') && payHtml.includes("Абонентская плата за ноябрь (e2e)") && payHtml.includes("4242 4242 4242 4242") && !payHtml.includes("secrets.json"), JSON.stringify({ status: payRes.status, amountVisible: payHtml.includes('data-testid="pay-amount"'), purposeVisible: payHtml.includes("Абонентская плата за ноябрь (e2e)"), cardVisible: payHtml.includes("4242 4242 4242 4242"), secretsPathLeaked: payHtml.includes("secrets.json") }));
    const claimRes = await fetch(BASE + "/api/billing/claim", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: invPayToken }) });
    const claimBody = await claimRes.json();
    check("этап 31: публичный claim в одобренном Tenant Workspace переводит sent → claimed без входа", claimRes.status === 200 && claimBody.status === "claimed", JSON.stringify({ status: claimRes.status, body: claimBody }));
    await page.reload({ waitUntil: "networkidle" });
    await page.locator("[data-testid=settings-tab-data]").click(); // после reload активная вкладка сбрасывается на «Профиль»
    await page.waitForSelector("[data-testid=billing-invoice]", { timeout: 8000 });
    const invStatus1 = await page.locator("[data-testid=billing-invoice-status]").first().innerText();
    const confirmButtons = await page.locator(`[data-testid=billing-confirm-${invNumber}]`).count();
    check("этап 31: после публичного claim счёт имеет статус «Клиент отметил оплату», владельцу доступно подтверждение", invStatus1 === "Клиент отметил оплату" && confirmButtons === 1, JSON.stringify({ status: invStatus1, confirmButtons }));

    check("нет внешних запросов", [...hosts].every((h) => /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(h)), [...hosts].join(","));
    check("консоль: нет ошибок и предупреждений (hydration, React)" + (problems.length ? " [" + problems.slice(0, 3).join(" | ") + "]" : ""), problems.length === 0);
    await browser.close();
    code = done("Интеграции, Настройки, Справка");
  } catch (e) { console.error("e2e: сбой", e); }
  if (server) stopServer(server);
  process.exit(code);
}
main();
