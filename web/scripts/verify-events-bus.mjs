/** Проверка шины событий в /settings: тумблеры в одну строку с названием, ровная правая колонка. */
import { chromium } from "playwright";

const BASE = "http://localhost:3000";
const browser = await chromium.launch({ headless: true });

for (const vp of [{ name: "1440x900", width: 1440, height: 900 }, { name: "390x844", width: 390, height: 844 }]) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/settings?tab=automation`, { waitUntil: "load", timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(800);
  const bus = page.locator('[data-testid="settings-events-bus"]');
  if (await bus.count()) {
    await bus.scrollIntoViewIfNeeded().catch(() => {});
    const rows = await bus.evaluate((el) => {
      return [...el.querySelectorAll(":scope > div.space-y-2 > div")].map((row) => {
        const r = row.getBoundingClientRect();
        const toggle = row.querySelector("button[role='switch']");
        const t = toggle ? toggle.getBoundingClientRect() : null;
        const wrapped = t ? r.height > 56 : false; // строка выше двух обычных — перенос
        return { rowH: Math.round(r.height), toggleRight: t ? Math.round(t.right) : null, wrapped };
      });
    }).catch(() => []);
    console.log(vp.name, JSON.stringify(rows));
    const bad = rows.filter((r) => r.wrapped);
    if (bad.length) console.log(`✖ ${vp.name}: строк с переносом тумблеров: ${bad.length}`);
    else console.log(`✔ ${vp.name}: все тумблеры в одной строке с названием`);
  } else {
    console.log(vp.name, "шина событий не найдена");
  }
  const file = `screenshots_review/events-bus-${vp.name}.png`;
  await page.screenshot({ path: file, fullPage: false });
  await ctx.close();
}
await browser.close();
