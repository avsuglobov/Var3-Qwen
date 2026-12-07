/* audit-geometry.mjs — свип геометрии этапа 9 «Тёплой редакции» на уровне dark-темы и роли viewer.
   Запуск: node scripts/audit-geometry.mjs (сборка должна быть свежей: npm run build).
   Что делает: поднимает среда A (демо-данные + manager1/viewer1), входит как viewer1, снимает
   все доступные наблюдателю разделы в ОБОИХ темах (light — контроль, dark — по заданию) и
   прямые заходы на скрытые для viewer /integrations и /settings; для каждого снимка выполняются
   техпроверки из audit-screens (мелкий текст <12px, зоны нажатия <24px, overflow, без имени,
   axe-core WCAG 2.1 A/AA, консоль, сеть). Итог — агрегированный отчёт dark vs light.
   Продукт не меняется; результаты в audit-output/ (в git не попадает). */
import {
  BASE, check, flushRows, gotoSection, newBrowser, newPage, reportResults, results, rows,
  settle, startServer, stopServer, swapData, shot
} from "./audit-screens.mjs";
import { readFileSync } from "node:fs";
import path from "node:path";

const ADMIN = { login: "admin", password: "Password123" };

async function bootstrapAdmin() {
  let r = await fetch(BASE + "/api/auth/bootstrap", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ login: ADMIN.login, password: ADMIN.password, password2: ADMIN.password }) });
  if (!r.ok) throw new Error("bootstrap → " + r.status + " " + (await r.text()).slice(0, 120));
  return r.headers.get("set-cookie")?.split(";")[0] ?? "";
}

async function prepareEnvA() {
  swapData(null);
  await startServer();
  const cookie = await bootstrapAdmin();
  const demo = await fetch(BASE + "/api/data/demo", { method: "POST", headers: { cookie } });
  if (!demo.ok) throw new Error("demo → " + demo.status);
  for (const [login, role] of [["manager1", "manager"], ["viewer1", "viewer"]]) {
    const r = await fetch(BASE + "/api/auth/users", { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify({ login, password: "Password123", password2: "Password123", role }) });
    if (r.status !== 201 && r.status !== 409) throw new Error("users " + login + " → " + r.status);
  }
  check("среда A подготовлена (demo=true, users=true)", true);
}

/* Разделы, доступные viewer (lib/nav.ts этапа 2, sectionAllowedForRole: integrations/settings скрыты) */
const VIEWER_SECTIONS = ["overview", "agents", "dialogs", "crm", "tasks", "storage", "analytics", "supply", "training", "help"];

async function main() {
  await prepareEnvA();
  const browser = await newBrowser();
  const page = await newPage(browser, { role: "viewer" });

  // сессия viewer: каркас виден, «Интеграции»/«Настройки» в меню нет, «Создать» нет
  check("viewer: каркас виден, гейта нет", (await page.locator("[data-testid=auth-gate]").count()) === 0 && (await page.locator("aside").count()) === 1);
  const viewerNav = await page.evaluate(() => [...document.querySelectorAll("aside [data-testid=nav-item]")].map((a) => a.getAttribute("data-nav-id")));
  check("viewer: integrations/settings скрыты из меню", !viewerNav.includes("integrations") && !viewerNav.includes("settings"), JSON.stringify(viewerNav));
  check("viewer: кнопки «Создать» нет", (await page.locator("[data-testid=nav-create]").count()) === 0);

  // --- все разделы viewer × обе темы (light — контроль, dark — задание)
  for (const id of VIEWER_SECTIONS) {
    await gotoSection(page, id);
    await settle(page);
    await shot(page, { section: id, name: "viewer-geom-" + id, env: "A", role: "viewer", state: "geometry" });
  }

  // --- карточка AI-сотрудника (view-only для viewer), обе темы
  await gotoSection(page, "agents");
  const agentId = await page.evaluate(() => fetch("/api/collections/agents").then((r) => r.json()).then((list) => (Array.isArray(list) && list.length ? list[0].id : null)).catch(() => null));
  if (agentId) {
    await page.goto(`${BASE}/agents/${agentId}`, { waitUntil: "networkidle" }).catch(() => {});
    await settle(page);
    await shot(page, { section: "agents", name: "viewer-geom-agent-card", env: "A", role: "viewer", state: "geometry-card" });
  } else check("agents: ни одного сотрудника — карточка не снята", false);

  // --- прямые заходы на скрытые разделы (forbidden-attempt), обе темы
  for (const id of ["integrations", "settings"]) {
    await gotoSection(page, id);
    await settle(page);
    await shot(page, { section: id, name: "viewer-geom-attempt-" + id, env: "A", role: "viewer", state: "forbidden-attempt" });
  }

  await flushRows("geometry-viewer");

  // --- агрегированный отчёт: dark vs light
  // Ожидаемые для роли viewer ответы (guardApi "manager", этап R6 D): 401 до завершения входа
  // и 403 на API интеграций — штатное поведение, не находка (аналог demote_expected в audit-post.py).
  const EXPECTED = /status of (?:401|403)/;
  const demote = (r) => {
    r.failed = (r.failed || []).filter((f) => !EXPECTED.test(f) && !/^(?:401|403)\s/.test(f));
    r.console = (r.console || []).filter((c) => !EXPECTED.test(c));
  };
  rows.forEach(demote);
  const bad = rows.filter((r) => (r.smallText?.length || r.tapSmall?.length || r.overflow?.length || r.noName?.length || r.failed?.length || r.console?.length || (r.axe || []).filter((a) => a.id !== "axe-error").length));
  console.log("\n=== Геометрия dark × viewer: находки ===");
  if (!bad.length) console.log("находок нет: ни одного снимка с мелким текстом <12px, зоной нажатия <24px, overflow, отсутствием имени, неожиданными ошибками сети/консоли или нарушением axe (ожидаемые 401/403 guardApi для viewer не считаются)");
  for (const r of bad) {
    const why = [];
    if (r.smallText?.length) why.push(`мелкий текст ×${r.smallText.length}: ${r.smallText[0]}`);
    if (r.tapSmall?.length) why.push(`малые зоны ×${r.tapSmall.length}: ${r.tapSmall[0]}`);
    if (r.overflow?.length) why.push(`overflow ×${r.overflow.length}: ${r.overflow[0]}`);
    if (r.noName?.length) why.push(`без имени ×${r.noName.length}: ${r.noName[0]}`);
    if (r.failed?.length) why.push(`сеть: ${r.failed[0]}`);
    if (r.console?.length) why.push(`консоль: ${r.console[0]}`);
    for (const a of (r.axe || []).filter((a) => a.id !== "axe-error")) why.push(`axe:${a.id}(${a.impact},узлов:${a.nodes})`);
    console.log(`  [${r.theme}] ${r.name} (${r.state}): ${why.join(" | ")}`);
  }
  const byTheme = (t) => rows.filter((r) => r.theme === t);
  for (const t of ["light", "dark"]) {
    const rs = byTheme(t);
    const issues = rs.filter((r) => r.smallText?.length || r.tapSmall?.length);
    console.log(`${t}: снимков ${rs.length}, с геометрическими находками ${issues.length}`);
  }

  await browser.close();
  stopServer();
  reportResults("Геометрия dark × viewer");
  const fails = results.filter((r) => !r.ok);
  if (fails.length) process.exitCode = 2;
}

main().catch((e) => { console.error("свип упал:", e); stopServer(); process.exit(1); });
