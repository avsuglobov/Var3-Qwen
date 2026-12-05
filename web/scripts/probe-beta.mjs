/* probe-beta.mjs — вычисленный font-size бейджа «Бета» и kbd в светлой/тёмной темах. */
import { startServer, stopServer, loadDemo, newBrowser, newPage } from "./audit-screens.mjs";
import { ADMIN } from "./probe-helpers.mjs";

const BASE = `http://127.0.0.1:${process.env.AUDIT_PORT || 3123}`;

async function adminSession(page) {
  await page.goto(BASE + "/agents", { waitUntil: "networkidle" }).catch(() => {});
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
    for (const theme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      await page.evaluate((t) => document.documentElement.classList.toggle("dark", t === "dark"), theme);
      await page.goto(BASE + "/agents", { waitUntil: "networkidle" }).catch(() => {});
      const info = await page.evaluate(() => {
        const beta = document.querySelector("[data-testid=page-beta] *") || document.querySelector("[data-testid=page-beta]");
        if (!beta) return { beta: "нет на странице" };
        const cs = getComputedStyle(beta);
        const r = beta.getBoundingClientRect();
        return { beta: `${cs.fontSize} (текст «${beta.textContent}», ${Math.round(r.width)}x${Math.round(r.height)})`, cls: beta.className.slice(0, 60) };
      });
      console.log(theme, JSON.stringify(info));
    }
    await page.close();
  } finally {
    await browser.close();
    stopServer();
  }
};

run().catch((e) => { console.error(e); stopServer(); process.exit(1); });
