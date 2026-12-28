/* security-r4b.check.mjs — R4B, блок 1 (часть B): токены страниц оплаты, заголовки /pay
   и rate limit публичной отметки оплаты. Поднимает собственный сервер на чистом .data
   в открытом режиме (блока auth нет — guardApi пропускает запросы, как в e2e-наборах).
   Проверки: счёт в default выдаётся с payToken (43 символа base64url), но /pay/<токен>
   не раскрывает его без approved Tenant mapping; старый id и неверный токен не находятся; заголовки
   X-Robots-Tag: noindex и Cache-Control: no-store на /pay; 31-й claim за минуту — 429
   с Retry-After. Запуск: npm run build && npm run e2e:security-r4b */
import { rmSync, mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { reporter } from "./lib/harness.mjs";
import { prepareStandaloneAssets } from "./lib/standalone.mjs";

const { check, done } = reporter();
const PORT = 3122;
const BASE = process.env.BASE_URL || `http://127.0.0.1:${PORT}`;

const post = (p, body, headers = {}) => fetch(BASE + p, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
const get = (p, headers = {}) => fetch(BASE + p, { headers });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Свежий сервер на чистом каталоге данных (открытый режим, без блока auth). */
async function startFresh() {
  if (process.env.BASE_URL) throw new Error("BASE_URL is forbidden for isolated Security E2E fixtures.");
  const dataDir = mkdtempSync(path.join(os.tmpdir(), "aiws-r4b-e2e-"));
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
  try {
    // ---------- счёт с токеном оплаты
    const created = await post("/api/billing/invoices", { amountRub: 12500, purpose: "Абонентская плата (R4B e2e)" });
    const inv = await created.json();
    check("выставление счёта: 201, в ответе payToken — 43 символа base64url", created.status === 201 && /^[A-Za-z0-9_-]{43}$/.test(inv.payToken ?? ""), JSON.stringify({ status: created.status, payToken: inv.payToken }));
    const token = inv.payToken;

    // ---------- (a) страница оплаты по токену
    const pay = await get(`/pay/${token}`);
    const payHtml = await pay.text();
    check("GET /pay/<токен> из default: fail-closed, счёт не раскрывается", pay.status === 200 && payHtml.includes("Счёт не найден") && !payHtml.includes("INV-0001"));

    // ---------- (b) старый идентификатор и мусор — «Счёт не найден»
    const byOldId = await get(`/pay/${inv.id}`);
    const oldHtml = await byOldId.text();
    check("GET /pay/<старый-id инвойса>: «Счёт не найден»", byOldId.status === 200 && oldHtml.includes("Счёт не найден") && !oldHtml.includes("4242"));
    const byGarbage = await get("/pay/not-a-token");
    check("GET /pay/<неверный-формат>: «Счёт не найден»", (await byGarbage.text()).includes("Счёт не найден"));

    // ---------- (c) заголовки noindex/no-store
    const headers = (await get(`/pay/${token}`)).headers;
    check("X-Robots-Tag: noindex на /pay", (headers.get("x-robots-tag") ?? "").includes("noindex"));
    check("Cache-Control: no-store на /pay", (headers.get("cache-control") ?? "").includes("no-store"));

    // ---------- (d) rate limit оплаты через middleware (R5, пункт 1.3): окно 30/мин общее
    // для /pay/* и /api/billing/claim — GET страницы выше уже потратил несколько слотов,
    // поэтому крутит claim до первого 429 и проверяет честный 429 + Retry-After
    let over = null;
    let failClosedClaims = 0;
    for (let i = 0; i < 45 && !over; i += 1) {
      const res = await post("/api/billing/claim", { id: token });
      if (res.status === 404) failClosedClaims += 1;
      else if (res.status === 429) over = res;
      else check(`claim: неожиданный статус ${res.status}`, false);
    }
    check("claim без approved Tenant mapping: fail-closed 404 до исчерпания лимита, затем 429", failClosedClaims >= 20 && over !== null, JSON.stringify({ failClosedClaims, got429: over !== null }));
    const overBody = over ? await over.json() : {};
    check("429 «Слишком много запросов» с Retry-After", over && String(overBody.message ?? overBody.error ?? "").includes("Слишком много запросов") && Number(over.headers.get("retry-after")) > 0);
    check("ответ claim не кэшируется: Cache-Control: no-store", over && (over.headers.get("cache-control") ?? "").includes("no-store"));

    code = done("R4B: токены оплаты, заголовки /pay, rate limit");
  } catch (e) {
    console.error(e);
  } finally {
    server.child.kill("SIGKILL");
    rmSync(server.dataDir, { recursive: true, force: true });
  }
  process.exit(code);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
