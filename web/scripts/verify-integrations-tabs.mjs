/** Проверка вкладок-фильтров и якорных карточек страницы «Каналы и интеграции» (/integrations). */
import { chromium } from "playwright";

const BASE = "http://localhost:3000";
const browser = await chromium.launch({ headless: true });
let failures = 0;
const ok = (cond, msg) => { console.log(`${cond ? "✔" : "✖"} ${msg}`); if (!cond) failures += 1; };

const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();

// 1. Дефолтная вкладка «Все»: 4 вкладки, витрина с базовыми плитками и 4 якорями
await page.goto(`${BASE}/integrations`, { waitUntil: "load", timeout: 30000 });
await page.waitForTimeout(1200);
ok(await page.locator('[data-testid="integrations-tabs"]').count() === 1, "панель вкладок отрендерена");
const tabIds = await page.locator('[data-testid^="integrations-tab-"]').evaluateAll((els) => els.map((e) => e.dataset.testid));
ok(tabIds.join(",") === "integrations-tab-all,integrations-tab-channels,integrations-tab-crm-cal,integrations-tab-ai-api", `вкладки: ${tabIds.join(",")}`);
const refCards = await page.locator('[data-testid="integrations-card"]').count();
const anchorCards = await page.locator('[data-testid="integrations-anchor-card"]').count();
ok(refCards === 5, `на «Все» — 5 базовых плиток (${refCards})`);
ok(anchorCards === 4, `на «Все» — 4 якорные карточки Волны 5 (${anchorCards})`);
const anchors = await page.locator('[data-testid="integrations-anchor-card"]').evaluateAll((els) => els.map((e) => e.dataset.int));
ok(["vk", "avito", "stt", "widget"].every((k) => anchors.includes(k)), `якоря: ${anchors.join(",")}`);
const statuses = await page.locator('[data-testid="integrations-anchor-status"]').allTextContents();
console.log("  статусы якорей:", statuses.join(" | "));
const blocksAll = await page.locator('[data-testid="integrations-block"]').count();
ok(blocksAll === 9, `на «Все» — 9 развёрнутых блоков (${blocksAll})`);

// 2. Переключение на «Каналы связи»: Telegram остаётся, amoCRM/Bitrix24/REST API уходят, vk/avito/widget-якоря на месте
await page.locator('[data-testid="integrations-tab-channels"]').click();
await page.waitForTimeout(400);
const gridInts = await page.locator('[data-testid="integrations-card"]').evaluateAll((els) => els.map((e) => e.dataset.int));
ok(gridInts.includes("int-tg") && !gridInts.includes("int-amocrm") && !gridInts.includes("int-api"), `витрина каналов: ${gridInts.join(",")}`);
const anchorsCh = await page.locator('[data-testid="integrations-anchor-card"]').evaluateAll((els) => els.map((e) => e.dataset.int));
ok(anchorsCh.includes("vk") && anchorsCh.includes("avito") && anchorsCh.includes("widget") && !anchorsCh.includes("stt"), `якоря каналов: ${anchorsCh.join(",")}`);
const blocksCh = await page.locator('[data-testid="integrations-block"]').evaluateAll((els) => els.map((e) => e.dataset.block));
ok(!blocksCh.includes("crm") && !blocksCh.includes("stt") && blocksCh.includes("vk"), `блоки каналов: ${blocksCh.join(",")}`);
ok(page.url().includes("tab=channels"), `URL сохраняет вкладку: ${page.url()}`);

// 3. CRM и календари: amoCRM/Bitrix24 + crm-блок, без каналов
await page.locator('[data-testid="integrations-tab-crm-cal"]').click();
await page.waitForTimeout(400);
const gridCrm = await page.locator('[data-testid="integrations-card"]').evaluateAll((els) => els.map((e) => e.dataset.int));
ok(gridCrm.includes("int-amocrm") && gridCrm.includes("int-bitrix") && gridCrm.includes("int-cal") && !gridCrm.includes("int-tg"), `витрина CRM: ${gridCrm.join(",")}`);
ok(await page.locator('#int-block-crm').count() === 1 && await page.locator('#int-block-vk').count() === 0, "crm-блок виден, vk-блок скрыт");

// 4. Deep-link ?tab=ai-api
await page.goto(`${BASE}/integrations?tab=ai-api`, { waitUntil: "load" });
await page.waitForTimeout(1200);
const anchorsAi = await page.locator('[data-testid="integrations-anchor-card"]').evaluateAll((els) => els.map((e) => e.dataset.int));
ok(anchorsAi.length === 1 && anchorsAi[0] === "stt", `deep-link ai-api: якорь STT (${anchorsAi.join(",")})`);
const pressed = await page.locator('[data-testid="integrations-tab-ai-api"]').getAttribute("aria-pressed");
ok(pressed === "true", "вкладка ai-api помечена активной (aria-pressed)");

// 5. Кнопка «Настроить» якоря: плавная прокрутка к блоку + подсветка ~1.5 с
await page.goto(`${BASE}/integrations`, { waitUntil: "load" });
await page.waitForTimeout(1200);
const vkBtn = page.locator('[data-testid="integrations-anchor-open"][data-int="vk"]');
await vkBtn.scrollIntoViewIfNeeded();
await page.evaluate(() => window.scrollTo(0, 0)); // стартуем сверху — прокрутка должна произойти
await vkBtn.click();
await page.waitForTimeout(700);
const blockState = await page.evaluate(() => {
  const el = document.getElementById("int-block-vk");
  const r = el.getBoundingClientRect();
  return { top: r.top, inView: r.top > -50 && r.top < window.innerHeight * 0.6, highlighted: el.className.includes("ring-2") };
});
ok(blockState.inView, `блок vk прокручен в зону видимости (top=${Math.round(blockState.top)})`);
ok(blockState.highlighted, "блок vk подсвечен ring сразу после клика");
await page.waitForTimeout(1800);
const stillHighlighted = await page.evaluate(() => document.getElementById("int-block-vk").className.includes("ring-2"));
ok(!stillHighlighted, "подсветка снята через ~1.5 с");

// Скриншоты
await page.goto(`${BASE}/integrations`, { waitUntil: "load" });
await page.waitForTimeout(1200);
await page.screenshot({ path: "screenshots_review/integrations-tabs-all.png" });
await page.locator('[data-testid="integrations-tab-channels"]').click();
await page.waitForTimeout(400);
await page.screenshot({ path: "screenshots_review/integrations-tabs-channels.png" });

await browser.close();
console.log(failures === 0 ? "\nВСЕ ПРОВЕРКИ ПРОЙДЕНЫ" : `\nПРОВАЛОВ: ${failures}`);
process.exit(failures === 0 ? 0 : 1);
