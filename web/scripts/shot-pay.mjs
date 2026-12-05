/* shot-pay.mjs — скриншоты редизайна /pay/<токен> для визуальной проверки (1440 и 390, светлая/тёмная). */
import { startServer, stopServer, loadDemo, newBrowser, newPage } from "./audit-screens.mjs";
import { mkdirSync } from "node:fs";
import { ADMIN } from "./probe-helpers.mjs";

const OUT = "/tmp/render";
mkdirSync(OUT, { recursive: true });
const BASE = `http://127.0.0.1:${process.env.AUDIT_PORT || 3123}`;

async function adminSession(page) {
  await page.goto(BASE + "/overview", { waitUntil: "networkidle" }).catch(() => {});
  await page.waitForSelector("[data-testid=auth-gate], aside", { timeout: 15000 }).catch(() => {});
  const gate = page.locator("[data-testid=auth-gate]");
  if (await gate.count()) {
    await page.locator("[data-testid=auth-login]").fill(ADMIN.login);
    await page.locator("[data-testid=auth-password]").fill(ADMIN.password);
    await page.locator("[data-testid=auth-submit]").click();
    await page.waitForFunction(() => !document.querySelector("[data-testid=auth-gate]"), null, { timeout: 10000 });
  }
}

const run = async () => {
  await startServer();
  await loadDemo();
  const browser = await newBrowser();
  try {
    const page = await newPage(browser);
    await adminSession(page);
    await page.evaluate(async () => {
      await fetch("/api/billing/settings", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ cardNumber: "4111 1111 1111 1111", cardHolder: "TEST HOLDER" }) });
      await fetch("/api/billing/invoices", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ amountRub: 45000, purpose: "Настройка AI Workspace: диагностика процессов продаж и внедрение ассистента" }) });
    });
    const token = await page.evaluate(async () => (await (await fetch("/api/billing/invoices")).json()).items?.[0]?.payToken ?? "");
    await page.close();
    for (const [name, size] of [["pay-390", [390, 844]], ["pay-1440", [1440, 900]]]) {
      const p = await newPage(browser, { size });
      await p.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
      await p.goto(`${BASE}/pay/${token}`, { waitUntil: "networkidle" }).catch(() => {});
      await p.waitForTimeout(600);
      await p.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
      await p.close();
    }
  } finally {
    await browser.close();
    stopServer();
  }
};

run().catch((e) => { console.error(e); stopServer(); process.exit(1); });
