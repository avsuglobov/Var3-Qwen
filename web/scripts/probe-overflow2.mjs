/* probe-overflow2.mjs — детальный скан переполнений на страницах с находками нового прогона:
   интеграции (span 123>81 / 129>64), CRM-журнал (span 365>259), документы (docs-table-wrap),
   настройки на 390 (div 1430>342), задачи-доска, QR-модалка. Классификатор как в аудите:
   scrollWidth > clientWidth, включая элементы с overflow-x:auto/scroll. */
import { startServer, stopServer, loadDemo, newBrowser, newPage } from "./audit-screens.mjs";
import { ADMIN } from "./probe-helpers.mjs";

const BASE = `http://127.0.0.1:${process.env.AUDIT_PORT || 3123}`;
const SIZES = { d1440: [1440, 900], d390: [390, 844] };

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

async function scan(page, label) {
  const list = await page.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll("*")) {
      if (el.scrollWidth - el.clientWidth > 1) {
        const w = `${el.scrollWidth}>${el.clientWidth}`;
        const tid = el.getAttribute("data-testid") || "";
        const child = el.children.length === 1 && el.firstElementChild.tagName === "SPAN" ? el.firstElementChild : el;
        out.push({ w, tag: el.tagName.toLowerCase(), tid, cls: String(el.className).slice(0, 70), text: (el.textContent || "").trim().slice(0, 30) });
      }
    }
    return out;
  });
  console.log(`\n=== ${label}: ${list.length} ===`);
  for (const o of list) console.log(JSON.stringify(o));
}

const run = async () => {
  await startServer();
  await loadDemo();
  const browser = await newBrowser();
  try {
    for (const [name, size] of Object.entries(SIZES)) {
      const page = await newPage(browser, { size: SIZES[name] });
      await adminSession(page);
      for (const path of ["/integrations", "/crm", "/docs", "/tasks", "/settings?tab=workflows", "/settings?tab=api"]) {
        await page.goto(BASE + path, { waitUntil: "networkidle" }).catch(() => {});
        await page.waitForTimeout(700);
        await scan(page, `${path} ${name}`);
      }
      // QR-модалка
      await page.goto(BASE + "/settings?tab=billing", { waitUntil: "networkidle" }).catch(() => {});
      await page.evaluate(async () => {
        await fetch("/api/billing/settings", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ cardNumber: "4111 1111 1111 1111", cardHolder: "TEST" }) });
        await fetch("/api/billing/invoices", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ amountRub: 4500, purpose: "Тест" }) });
      });
      await page.reload({ waitUntil: "networkidle" }).catch(() => {});
      const qr = page.locator("[data-testid^=billing-qr-]").first();
      if (await qr.count()) {
        await qr.click();
        await page.waitForTimeout(400);
        await scan(page, `qr-modal ${name}`);
      }
      await page.close();
    }
  } finally {
    await browser.close();
    stopServer();
  }
};

run().catch((e) => { console.error(e); stopServer(); process.exit(1); });
