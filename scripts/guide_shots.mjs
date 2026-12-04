/* guide_shots.mjs — пересъёмка 22 скриншотов руководства на актуальном UI (R6).
   Запуск: cd web && node ../scripts/guide_shots.mjs   (build должен быть свежий)
   Результат: /tmp/guide/shots/figNN.png (1440×900, светлая тема, демо-данные). */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import path from "node:path";

const PORT = 3123;
const BASE = `http://127.0.0.1:${PORT}`;
const OUT = "/tmp/guide/shots";
mkdirSync(OUT, { recursive: true });

function waitReady() {
  return new Promise(async (resolve, reject) => {
    for (let i = 0; i < 160; i++) {
      try { const r = await fetch(BASE + "/overview"); if (r.ok) return resolve(); } catch {}
      await new Promise((r) => setTimeout(r, 500));
    }
    reject(new Error("сервер не поднялся"));
  });
}

const server = spawn(process.execPath, [createRequire(path.join(process.cwd(), "web/package.json")).resolve("next/dist/bin/next"), "start", "-p", String(PORT)], { stdio: "ignore", env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1", PORT: String(PORT) } });
await waitReady();

const mod = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const chromium = mod.chromium ?? mod.default?.chromium;
const browser = await chromium.launch({ args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();

const pinSalt = "a1b2c3d4e5f60718";
const { scryptSync } = await import("node:crypto");
const pinHash = scryptSync("1555", pinSalt, 32).toString("hex");
const secretsPath = path.join(process.cwd(), ".data", "secrets.json");

const demo = await fetch(BASE + "/api/data/demo", { method: "POST" });
if (!demo.ok) throw new Error("demo → " + demo.status);

const theme = async () => { await page.emulateMedia({ colorScheme: "light" }); await page.evaluate(() => localStorage.removeItem("aiws-theme")); };
const go = async (url, marker) => {
  await page.goto(BASE + url, { waitUntil: "networkidle" });
  if (marker) await page.waitForSelector(marker, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(700);
};
const shot = async (n) => { await page.screenshot({ path: `${OUT}/fig${String(n).padStart(2, "0")}.png` }); console.log("fig", n, "ok"); };

await page.goto(BASE + "/overview", { waitUntil: "domcontentloaded" }).catch(() => {});
await theme();
await go("/overview");
await page.evaluate(() => localStorage.removeItem("aiws-theme"));

// --- fig 01: Настройки → Роли (секция «Пользователи и вход»)
await go("/settings?tab=roles", "[data-testid=settings-tab-roles]");
await page.locator("[data-testid=settings-tab-roles]").click();
await page.waitForTimeout(800);
await shot(1);

// --- счёт для биллинга (fig 6/7)
const inv = await fetch(BASE + "/api/billing/invoices", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ amountRub: 45000, purpose: "Настройка AI Workspace и обучение команды" }) }).then((r) => r.json());
const invId = inv?.id ?? inv?.invoice?.id;
const qr = await fetch(`${BASE}/api/billing/invoices/${invId}/qr`).then((r) => r.text());
console.log("QR sample:", qr.slice(0, 300).replace(/\n/g, " "));
const payToken = /\/pay\/([A-Za-z0-9_-]+)/.exec(qr)?.[1];
console.log("invoice", invId, "payToken", payToken ? "ok" : "нет");

// --- fig 02: экран входа (гейт) — временный PIN-блок
writeFileSync(secretsPath, JSON.stringify({ version: 1, credentials: {}, auth: { pinHash, pinSalt, users: [], sessions: [], fails: [] } }), { mode: 0o600 });
await go("/overview", "[data-testid=auth-gate]");
await shot(2);
rmSync(secretsPath, { force: true });
await page.evaluate(() => localStorage.clear());
await theme();

// --- fig 03: Обзор (демо-данные)
await go("/overview", "[data-testid=journal]");
await page.waitForTimeout(1500);
await shot(3);

// --- fig 04: Интеграции
await go("/integrations", "h1");
await shot(4);

// --- fig 05: Настройки → Telegram
await go("/settings?tab=telegram", "[data-testid=settings-tab-telegram]");
await page.locator("[data-testid=settings-tab-telegram]").click();
await page.waitForTimeout(800);
await shot(5);

// --- fig 06: Настройки → Биллинг
await go("/settings?tab=billing", "[data-testid=settings-tab-billing]");
await page.locator("[data-testid=settings-tab-billing]").click();
await page.waitForTimeout(1200);
await shot(6);

// --- fig 07: публичная страница оплаты
if (payToken) { await go(`/pay/${payToken}`); await shot(7); }

// --- fig 08: AI-сотрудники + мастер создания
await go("/agents", "h1");
await page.getByRole("button", { name: "Создать сотрудника" }).click();
await page.waitForTimeout(800);
await shot(8);
await page.keyboard.press("Escape").catch(() => {});

// --- fig 09: карточка сотрудника
await page.locator("[data-testid=agents-row], table tbody tr, [data-testid=agent-card-link]").first().click().catch(() => {});
await page.waitForTimeout(1000);
await shot(9);

// --- fig 10: вкладка «Тест»
await page.getByRole("button", { name: "Тест" }).click().catch(() => {});
await page.waitForTimeout(900);
await shot(10);

// --- fig 11: Диалоги (список + панель)
await go("/dialogs", "[data-testid=chat-item]");
await page.locator("[data-testid=chat-item]").first().click().catch(() => {});
await page.waitForTimeout(1200);
await shot(11);

// --- fig 12: Диалоги → Telegram
await go("/dialogs?source=telegram", "[data-testid=inbox-list], [data-testid=inbox-empty]");
await page.waitForTimeout(1000);
await shot(12);

// --- fig 13: Лиды и автокасания
await go("/leads", "h1");
await shot(13);

// --- fig 14: CRM, вид «Канбан»
await go("/crm", "h1");
await page.getByRole("button", { name: "Канбан" }).click().catch(() => {});
await page.waitForTimeout(1000);
await shot(14);

// --- fig 15: Документы
await go("/docs", "h1");
await shot(15);

// --- fig 16: Задачи
await go("/tasks", "h1");
await shot(16);

// --- fig 17: Календарь
await go("/calendar", "h1");
await shot(17);

// --- fig 18: База знаний
await go("/storage", "h1");
await shot(18);

// --- fig 19: Команда
await go("/team", "h1");
await shot(19);

// --- fig 20: Обучение
await go("/training", "h1");
await shot(20);

// --- fig 21: Аналитика
await go("/analytics", "h1");
await shot(21);

// --- fig 22: Справка
await go("/help", "h1");
await shot(22);

await browser.close();
server.kill();
console.log("done");
process.exit(0);
