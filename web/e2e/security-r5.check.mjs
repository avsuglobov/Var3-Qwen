/* security-r5.check.mjs — R5, пункт 1 (блок 1): доработки раунда 5. Поднимает собственный
   сервер на чистом .data в открытом режиме. Проверки: (a) middleware rate limit на GET /pay —
   30-й запрос 200, 31-й 429 с Retry-After (лимит стоит на странице, а не только на claim);
   (b) «Счета клиентам»: предупреждение о старых ссылках /pay/INV-…; (c) экран «ИИ-провайдер»
   в «Интеграциях»: карточка с полями, сохранение конфигурации (маска), подпись про master.key;
   PUT /api/ai/config сохраняет блок ai, GET /api/ai/status отдаёт маску; (d) «Скачать полную
   копию»: 200, content-disposition, JSON с snapshot + зашифрованным secrets.json; (e) вкладка
   «Данные»: подписи про master.key и «Секреты… в экспорт не входят». Браузер (playwright) —
   только для UI-проверок. Запуск: npm run build && npm run e2e:security-r5 */
import { rmSync, mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { reporter, launch } from "./lib/harness.mjs";
import { prepareStandaloneAssets } from "./lib/standalone.mjs";

const { check, done } = reporter();
const PORT = 3123;
const BASE = process.env.BASE_URL || `http://127.0.0.1:${PORT}`;

const post = (p, body, headers = {}) => fetch(BASE + p, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
const put = (p, body, headers = {}) => fetch(BASE + p, { method: "PUT", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
const get = (p, headers = {}) => fetch(BASE + p, { headers });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Свежий сервер на чистом каталоге данных (открытый режим, без блока auth). */
async function startFresh() {
  if (process.env.BASE_URL) throw new Error("BASE_URL is forbidden for isolated Security E2E fixtures.");
  const dataDir = mkdtempSync(path.join(os.tmpdir(), "aiws-r5-e2e-"));
  const serverPath = prepareStandaloneAssets();
  const child = spawn(process.execPath, [serverPath], {
    cwd: process.cwd(),
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, PORT: String(PORT), HOSTNAME: "127.0.0.1", AIWS_DATA_DIR: dataDir, AIWS_DB_DRIVER: "file", AIWS_REQUIRE_SETUP_CODE: "0", AIWS_DEBUG: "1", AIWS_ALLOW_OPEN_MODE: "1", AIWS_MASTER_KEY: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", NEXT_TELEMETRY_DISABLED: "1" }
  });
  child.stdout.on("data", () => {});
  child.stderr.on("data", () => {});
  let ready = false;
  for (let i = 0; i < 120 && !ready; i += 1) {
    try {
      const res = await get("/api/auth/status");
      if (res.status === 200) ready = true;
    } catch { /* сервер ещё поднимается */ }
    if (!ready) await sleep(500);
  }
  if (!ready) throw new Error("сервер не поднялся");
  return { child, dataDir };
}

async function main() {
  const server = await startFresh();
  let code = 1;
  let browser = null;
  try {
    browser = await launch();
    const page = await browser.newPage();

    // ---------- (a) middleware rate limit: GET /pay — 30 ok, 31-й 429 (R5, пункт 1.3)
    const created = await post("/api/billing/invoices", { amountRub: 9000, purpose: "R5 e2e" });
    const inv = await created.json();
    check("счёт создан с payToken", created.status === 201 && /^[A-Za-z0-9_-]{43}$/.test(inv.payToken ?? ""));
    const url = `/pay/${inv.payToken}`;
    let got429 = null;
    let okPage = 0;
    for (let i = 0; i < 35 && !got429; i += 1) {
      const res = await get(url);
      if (res.status === 200) okPage += 1;
      else if (res.status === 429) got429 = res;
    }
    check("GET /pay: окно 30 в минуту — были 200, 31-й запрос 429 с Retry-After", okPage >= 28 && got429 !== null && Number(got429.headers.get("retry-after")) > 0, JSON.stringify({ okPage, got429: got429 !== null }));
    check("429 middleware не кэшируется: Cache-Control: no-store", got429 && (got429.headers.get("cache-control") ?? "").includes("no-store"));
    await sleep(500);

    // демо-данные: вкладки настроек рендерятся по данным (как в остальных наборах)
    const demo = await post("/api/data/demo", {});
    check("демо-данные загружены для UI-проверок", demo.ok);

    // ---------- (b) «Счета клиентам»: предупреждение о старых ссылках
    await page.goto(BASE + "/settings", { waitUntil: "networkidle" });
    await page.locator("[data-testid=settings-tab-data]").click();
    await page.waitForSelector("[data-testid=billing-requisites]", { timeout: 15000 });
    const oldWarn = await page.locator("[data-testid=billing-old-links-warning]").innerText();
    check("«Счета клиентам»: предупреждение о старых ссылках /pay/INV-… с советом отправить новую", oldWarn.includes("/pay/INV-") && oldWarn.includes("токен"), oldWarn.slice(0, 120));

    // ---------- (c) «Интеграции»: экран «ИИ-провайдера»
    await page.goto(BASE + "/integrations", { waitUntil: "networkidle" });
    await page.waitForSelector("[data-testid=ai-provider-card]", { timeout: 15000 });
    check("«Интеграции»: карточка «ИИ-провайдер» с полями провайдера и модели", (await page.locator("[data-testid=ai-provider-select]").count()) === 1 && (await page.locator("[data-testid=ai-model-input]").count()) === 1);
    check("ключ не показан: маска «не задан» и кнопка «Заменить»", (await page.locator("[data-testid=ai-key-mask]").innerText()).includes("не задан") && (await page.locator("[data-testid=ai-key-replace]").count()) === 1);
    check("подпись про master.key на экране провайдера", (await page.locator("[data-testid=ai-master-key-note]").innerText()).includes(".data/master.key") && (await page.locator("[data-testid=ai-master-key-note]").innerText()).includes("AIWS_MASTER_KEY"));

    // конфигурация openai через интерфейс: «Заменить» → ключ → «Сохранить»
    await page.locator("[data-testid=ai-provider-select]").selectOption("openai");
    await page.waitForSelector("[data-testid=ai-base-input]", { timeout: 5000 });
    await page.locator("[data-testid=ai-base-input]").fill("http://127.0.0.1:9/v1");
    await page.locator("[data-testid=ai-model-input]").fill("glm-4.7-air");
    await page.locator("[data-testid=ai-key-replace]").click();
    await page.locator("[data-testid=ai-key-input]").fill("sk-e2e-key-0011223344");
    await page.locator("[data-testid=ai-save]").click();
    await page.waitForFunction(() => (document.querySelector("[data-testid=ai-provider-feedback]")?.textContent ?? "").includes("без перезапуска"), { timeout: 8000 });
    await page.waitForFunction(() => (document.querySelector("[data-testid=ai-key-mask]")?.textContent ?? "").includes("3344"), { timeout: 8000 });
    const savedMask = await page.locator("[data-testid=ai-key-mask]").innerText();
    check("конфигурация сохранена: маска ••••3344, полное значение не вернулось", savedMask.includes("••••") && savedMask.includes("3344") && !savedMask.includes("sk-e2e"), savedMask);
    const statusRes = await get("/api/ai/status");
    const statusBody = await statusRes.json();
    check("GET /api/ai/status: provider/model/baseUrl сохранены, ключ — только маской", statusBody.provider === "openai" && statusBody.model === "glm-4.7-air" && statusBody.baseUrl === "http://127.0.0.1:9/v1" && statusBody.apiKeyMask.includes("3344"), JSON.stringify(statusBody));

    // «Проверить связь»: недоступный приёмник — честная ошибка, без перезапуска приложения
    await page.locator("[data-testid=ai-check]").click();
    await page.waitForFunction(() => (document.querySelector("[data-testid=ai-provider-error]")?.textContent ?? "").length > 0, { timeout: 15000 });
    const checkErr = await page.locator("[data-testid=ai-provider-error]").innerText();
    check("«Проверить связь» по мёртвому адресу: ok:false с понятной причиной (недоступен)", checkErr.includes("недоступен"), checkErr);

    // ---------- (d) «Скачать полную копию»
    const dl = await get("/api/backups/download");
    const dlBody = await dl.text();
    let parsed = null;
    try { parsed = JSON.parse(dlBody); } catch { /* не JSON — проверка ниже упадёт */ }
    check("GET /api/backups/download: 200, вложение с именем aiws-full-copy-…", dl.status === 200 && /attachment/.test(dl.headers.get("content-disposition") ?? "") && /aiws-full-copy-\d+\.json/.test(dl.headers.get("content-disposition") ?? ""));
    const isEnvelope = (t) => { try { const e = JSON.parse(t); return e && e.encrypted === true && e.v === 1 && typeof e.iv === "string" && typeof e.tag === "string" && typeof e.data === "string"; } catch { return false; } };
    check("копия: snapshot (строка JSON с коллекциями) + зашифрованный secrets.json конвертом {encrypted,v:1} (Шаг 2/3)", parsed && typeof parsed.snapshot === "string" && typeof parsed.secrets === "string" && isEnvelope(parsed.secrets));
    check("ключ провайдера в копии не лежит открытым текстом", !dlBody.includes("sk-e2e-key-0011223344"));

    // ---------- (e) вкладка «Данные»: подписи
    await page.goto(BASE + "/settings", { waitUntil: "networkidle" });
    await page.locator("[data-testid=settings-tab-data]").click();
    await page.waitForSelector("[data-testid=data-master-key-note]", { timeout: 15000 });
    const mkNote = await page.locator("[data-testid=data-master-key-note]").innerText();
    const exportNote = await page.locator("[data-testid=settings-export]").evaluate((el) => el.closest("div.flex")?.parentElement?.textContent ?? "");
    check("«Данные»: подпись «Ключ шифрования хранится в .data/master.key; на сервере задайте AIWS_MASTER_KEY»", mkNote.includes(".data/master.key") && mkNote.includes("AIWS_MASTER_KEY"));
    check("«Данные»: подпись «Секреты и ключи интеграций в экспорт не входят»", exportNote.includes("Секреты и ключи интеграций в экспорт не входят"));

    code = done("R5: middleware rate limit /pay, предупреждение о старых ссылках, ИИ-провайдер, полная копия, подписи «Данных»");
  } catch (e) {
    console.error(e);
  } finally {
    if (browser) await browser.close();
    server.child.kill("SIGKILL");
    rmSync(server.dataDir, { recursive: true, force: true });
  }
  process.exit(code);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
