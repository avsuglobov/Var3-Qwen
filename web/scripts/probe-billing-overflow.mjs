/* probe-billing-overflow.mjs — воспроизведение находки аудита «overflow: span 125>66»
   на вкладке «Счета клиентам» (скриншоты pay-billing-tab / pay-qr-modal) + скан /pay/[id].
   Запуск: npm run build && node scripts/probe-billing-overflow.mjs  (только чтение DOM). */
import { startServer, stopServer, loadDemo, newBrowser, newPage } from "./audit-screens.mjs";

const ADMIN = { login: "admin", password: "Password123" };

async function setTheme(page, theme) {
  await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
  const already = await page.evaluate((t) => document.documentElement.classList.contains(t), theme);
  if (already) return;
  const btn = page.getByRole("button", { name: "Переключить тему" });
  await btn.click();
  await page.getByRole("menuitem", { name: theme === "dark" ? "Тёмная" : "Светлая" }).click().catch(() => {});
}

const PORT_OK = [];

async function adminSession(page) {
  await page.goto(`http://127.0.0.1:${process.env.AUDIT_PORT || 3123}/overview`, { waitUntil: "networkidle" }).catch(() => {});
  await page.waitForSelector("[data-testid=auth-gate], aside", { timeout: 15000 }).catch(() => {});
  const gate = page.locator("[data-testid=auth-gate]");
  if (await gate.count()) {
    await page.locator("[data-testid=auth-login]").fill(ADMIN.login);
    await page.locator("[data-testid=auth-password]").fill(ADMIN.password);
    await page.locator("[data-testid=auth-submit]").click();
    await page.waitForFunction(() => !document.querySelector("[data-testid=auth-gate]"), null, { timeout: 10000 });
  }
}

async function scanOverflow(page, label) {
  const offenders = await page.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll("*")) {
      const cs = getComputedStyle(el);
      // как в аудите: фактический выход контента за пределы коробки
      if (el.scrollWidth - el.clientWidth > 1 && cs.overflowX !== "auto" && cs.overflowX !== "scroll" && cs.overflowX !== "hidden") {
        out.push({
          tag: el.tagName.toLowerCase(),
          w: el.clientWidth, sw: el.scrollWidth,
          cls: String(el.className).slice(0, 80),
          tid: el.getAttribute("data-testid") || "",
          text: (el.textContent || "").trim().slice(0, 40)
        });
      }
    }
    return out;
  });
  console.log(`\n=== ${label}: ${offenders.length} элементов с overflow ===`);
  for (const o of offenders) console.log(JSON.stringify(o));
  return offenders;
}

const run = async () => {
  await startServer();
  await loadDemo();
  const browser = await newBrowser();
  try {
    for (const size of ["d1440", "d390"]) {
      for (const theme of ["light", "dark"]) {
        const page = await newPage(browser, { size: { d1440: [1440, 900], d390: [390, 844] }[size] });
        await adminSession(page);
        await setTheme(page, theme);
        // реквизиты + счёт (как в P5 аудита)
        await page.evaluate(async () => {
          await fetch("/api/billing/settings", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ cardNumber: "4111 1111 1111 1111", cardHolder: "TEST HOLDER" }) });
          await fetch("/api/billing/invoices", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ amountRub: 45000, purpose: "Настройка AI Workspace: диагностика процессов продаж и внедрение ассистента" }) });
        });
        await page.goto(`http://127.0.0.1:${process.env.AUDIT_PORT || 3123}/settings?tab=billing`, { waitUntil: "networkidle" }).catch(() => {});
        await page.waitForTimeout(800);
        await scanOverflow(page, `billing-tab ${size} ${theme}`);
        // QR-модалка
        const qr = page.locator("[data-testid^=billing-qr-]").first();
        if (await qr.count()) {
          await qr.click();
          await page.waitForTimeout(500);
          await scanOverflow(page, `qr-modal ${size} ${theme}`);
          await page.keyboard.press("Escape");
        }
        // публичная страница оплаты по токену первого счёта
        const token = await page.evaluate(async () => (await (await fetch("/api/billing/invoices")).json()).items?.[0]?.payToken ?? "");
        if (token) {
          await page.goto(`http://127.0.0.1:${process.env.AUDIT_PORT || 3123}/pay/${token}`, { waitUntil: "networkidle" }).catch(() => {});
          await page.waitForTimeout(500);
          await scanOverflow(page, `pay-page ${size} ${theme}`);
        }
        await page.close();
      }
    }
  } finally {
    await browser.close();
    stopServer();
  }
};

run().catch((e) => { console.error(e); stopServer(); process.exit(1); });
