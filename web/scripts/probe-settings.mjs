import { startServer, stopServer, loadDemo, newBrowser, newPage } from "./audit-screens.mjs";
import { ADMIN } from "./probe-helpers.mjs";
const BASE = `http://127.0.0.1:${process.env.AUDIT_PORT || 3124}`;
const run = async () => {
  await startServer();
  await loadDemo();
  const browser = await newBrowser();
  const page = await newPage(browser, { size: [390, 844] });
  await page.goto(BASE + "/overview", { waitUntil: "networkidle" }).catch(() => {});
  const gate = page.locator("[data-testid=auth-gate]");
  if (await gate.count()) {
    await page.locator("[data-testid=auth-login]").fill(ADMIN.login);
    await page.locator("[data-testid=auth-password]").fill(ADMIN.password);
    await page.locator("[data-testid=auth-submit]").click();
    await page.waitForFunction(() => !document.querySelector("[data-testid=auth-gate]"), null, { timeout: 10000 });
  }
  for (const tab of ["profile", "company", "data", "hooks"]) {
    await page.goto(BASE + `/settings?tab=${tab}`, { waitUntil: "networkidle" }).catch(() => {});
    await page.waitForTimeout(600);
    const list = await page.evaluate(() => {
      const out = [];
      for (const el of document.querySelectorAll("div,span,code,table")) {
        if (el.scrollWidth - el.clientWidth > 1) out.push({ w: `${el.scrollWidth}>${el.clientWidth}`, tid: el.getAttribute("data-testid") || "", cls: String(el.className).slice(0, 60), text: (el.textContent || "").trim().slice(0, 30) });
      }
      return out;
    });
    console.log(tab, JSON.stringify(list.filter((o) => !o.tid.includes("palette") && o.text !== "3")));
  }
  await browser.close(); stopServer();
};
run().catch((e) => { console.error(e); stopServer(); process.exit(1); });
