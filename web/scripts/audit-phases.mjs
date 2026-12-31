/* audit-phases.mjs — фазы съёмки аудита. Запуск: node scripts/audit-phases.mjs p1|p2|p3|p4|p5|post
   Среды: A «Демо» (админ + manager1/viewer1 + демо-данные), B «Пусто» (только админ),
   C «Ошибки» (моки API поверх A), D «Первый запуск/Вход» (код установки, гейт, 2FA, блокировка). */
import {
  BASE, SECRETS, SIZES, check, flushRows, gotoSection, loadDemo, loginAs, newBrowser, newPage,
  reportResults, results, rows, saveData, settle, shot, startServer, stopServer, swapData, setTheme
} from "./audit-screens.mjs";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { assertUiAuditDatabase, assertUiAuditFileFixture } from "../e2e/lib/ui-audit-db-safety.mjs";

const ENV = { A: path.join(BASE_DIR(), "env", "A"), B: path.join(BASE_DIR(), "env", "B") };
function BASE_DIR() { return path.resolve(path.dirname(new URL(import.meta.url).pathname), "..", "..", "audit-output"); }
const ADMIN = { login: "admin", password: "Password123" };

// PostgreSQL-снимок среды A нужен отдельно от файлового .data: P1b очищает БД.
const PG_SNAPSHOT = path.join(BASE_DIR(), "env", "A-postgres.dump");

function dumpAuditPostgres() {
  if (process.env.AIWS_DB_DRIVER !== "postgres" || !process.env.DATABASE_URL) {
    throw new Error("для UI-аудита требуется PostgreSQL (AIWS_DB_DRIVER=postgres и DATABASE_URL)");
  }
  mkdirSync(path.dirname(PG_SNAPSHOT), { recursive: true });
  execFileSync("pg_dump", [
    "--format=custom", "--no-owner", "--no-privileges",
    "--file", PG_SNAPSHOT, process.env.DATABASE_URL
  ], { stdio: "inherit" });
  if (!existsSync(PG_SNAPSHOT) || !readFileSync(PG_SNAPSHOT).length) {
    throw new Error("снимок PostgreSQL среды A не создан или пуст");
  }
}

async function restoreAuditPostgres() {
  if (process.env.AIWS_DB_DRIVER !== "postgres" || !process.env.DATABASE_URL) {
    throw new Error("для восстановления среды A требуется PostgreSQL");
  }
  if (!existsSync(PG_SNAPSHOT) || !readFileSync(PG_SNAPSHOT).length) {
    throw new Error("не найден снимок PostgreSQL среды A: " + PG_SNAPSHOT);
  }
  // Verify ownership again immediately before the destructive restore.
  const { Pool } = require("pg");
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  try { await assertUiAuditDatabase(pool); }
  finally { await pool.end(); }
  // Вызывается до startServer(): у приложения нет открытых соединений с очищаемой БД.
  execFileSync("pg_restore", [
    "--clean", "--if-exists", "--no-owner", "--no-privileges",
    "--exit-on-error", "--dbname", process.env.DATABASE_URL, PG_SNAPSHOT
  ], { stdio: "inherit" });
}

async function bootstrapAdmin(setupCode, pin) {
  const body = { login: ADMIN.login, password: ADMIN.password, password2: ADMIN.password };
  if (setupCode) body.setupCode = setupCode;
  if (pin) body.pin = pin;
  let r = await fetch(BASE + "/api/auth/bootstrap", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (r.status === 400 && !setupCode && !pin) {
    // production-сервер пишет одноразовый .data/setup-token при старте — берём его (это «код из консоли»)
    const code = readSetupCodeFromLog();
    if (code) {
      body.setupCode = code;
      r = await fetch(BASE + "/api/auth/bootstrap", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    }
  }
  if (!r.ok) throw new Error("bootstrap → " + r.status + " " + (await r.text()).slice(0, 120));
  return r.headers.get("set-cookie")?.split(";")[0] ?? "";
}

async function resetAuditPostgres() {
  if (process.env.AIWS_DB_DRIVER !== "postgres" || !process.env.DATABASE_URL) return;
  const { Pool } = require("pg");
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    await assertUiAuditDatabase(pool);
    const tables = await pool.query(
      "SELECT to_regclass('public.workspaces') AS workspaces, to_regclass('public.saas_tenants') AS tenants"
    );
    if (!tables.rows[0]?.workspaces || !tables.rows[0]?.tenants) return;
    await pool.query(
      `TRUNCATE TABLE
         workspaces,
         saas_tenants,
         saas_platform_operator_grants,
         saas_control_plane_audit
       CASCADE`
    );
  } finally {
    await pool.end();
  }
}

/**
 * Provision a disposable Tenant fixture for the UI audit.
 * Bootstrap intentionally creates a session without an active Workspace; the
 * audit must establish a real, approved Tenant mapping before calling Tenant APIs.
 */
async function provisionAuditTenant(cookie) {
  if (process.env.AIWS_DB_DRIVER !== "postgres" || !process.env.DATABASE_URL) {
    throw new Error("UI audit requires its isolated PostgreSQL service (AIWS_DB_DRIVER=postgres)");
  }

  // The workspace discovery API is tenant-bounded and intentionally returns no Workspace
  // until this bootstrap fixture has approved a Tenant mapping. Discover the bootstrap
  // Workspace from the isolated audit database, before that mapping is created.
  const { Pool } = require("pg");
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const tenantId = randomUUID();
  let userId;
  let workspaceId;
  try {
    await assertUiAuditDatabase(pool);
    const adminMemberships = await pool.query(
      `SELECT wm.workspace_id, wm.user_id
         FROM workspace_members wm
         JOIN workspaces w ON w.id = wm.workspace_id
        WHERE wm.role = 'admin'`
    );
    if (adminMemberships.rows.length !== 1) {
      throw new Error("UI audit bootstrap must create exactly one admin Workspace");
    }
    workspaceId = String(adminMemberships.rows[0].workspace_id);

    const memberships = await pool.query(
      "SELECT user_id, role FROM workspace_members WHERE workspace_id = $1",
      [workspaceId]
    );
    if (memberships.rows.length !== 1 || memberships.rows[0].role !== "admin") {
      throw new Error("UI audit bootstrap must create exactly one admin Workspace membership");
    }
    userId = String(memberships.rows[0].user_id);

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "INSERT INTO saas_tenants (id, name, status) VALUES ($1, $2, 'active')",
        [tenantId, "Ephemeral UI audit Tenant"]
      );
      await client.query(
        `INSERT INTO saas_tenant_workspaces
           (workspace_id, tenant_id, mapping_state, approved_at, approved_by)
         VALUES ($1, $2, 'approved', now(), $3)`,
        [workspaceId, tenantId, userId]
      );
      await client.query(
        `INSERT INTO saas_tenant_memberships (tenant_id, user_id, role, status)
         VALUES ($1, $2, 'tenant_admin', 'active')`,
        [tenantId, userId]
      );
      // Global account management is a platform-operator operation. The audit fixture
      // needs an independent operator grant to seed manager/viewer accounts after its
      // disposable Tenant mapping is established.
      await client.query(
        `INSERT INTO saas_platform_operator_grants (user_id, status, granted_by)
         VALUES ($1, 'active', $1)
         ON CONFLICT (user_id) DO UPDATE
           SET status = 'active', granted_by = EXCLUDED.granted_by,
               revoked_by = NULL, revoked_at = NULL`,
        [userId]
      );
      await client.query(
        `INSERT INTO saas_control_plane_audit
           (id, actor_user_id, tenant_id, workspace_id, action, target_type, target_id, outcome, metadata)
         VALUES
           ($1, $2, $3, $4, 'tenant.created', 'tenant', $7, 'success', $5::jsonb),
           ($6, $2, $3, $4, 'workspace.mapping.approved', 'workspace', $4, 'success', $5::jsonb)`,
        [randomUUID(), userId, tenantId, workspaceId, JSON.stringify({ fixture: "ui-audit", fixtureOnly: true }), randomUUID(), tenantId]
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }

  const switched = await fetch(BASE + "/api/workspaces/switch", {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ workspaceId })
  });
  if (!switched.ok) {
    throw new Error("workspace switch → " + switched.status + " " + (await switched.text()).slice(0, 160));
  }
  return { tenantId, workspaceId, adminUserId: userId };
}

async function adminSession(page) {
  if (page._audit) page._audit.authBootstrap = true;
  await page.goto(BASE + "/overview", { waitUntil: "networkidle" }).catch(() => {});
  // ждём появления либо гейта, либо каркаса (гейт рендерится клиентом, на domcontentloaded его может не быть)
  // 40с: на холодной VM первый рендер каркаса после старта сервера может превышать 15с
  // (этап 12: снятые «флаки» P1a «гейта нет» — именно тайминг, не код)
  await page.waitForSelector("[data-testid=auth-gate], aside", { timeout: 40000 }).catch(() => {});
  const gate = page.locator("[data-testid=auth-gate]");
  if (await gate.count()) {
    await page.locator("[data-testid=auth-login]").fill(ADMIN.login);
    await page.locator("[data-testid=auth-password]").fill(ADMIN.password);
    await page.locator("[data-testid=auth-submit]").click();
    await page.waitForFunction(() => !document.querySelector("[data-testid=auth-gate]"), null, { timeout: 10000 });
  }
  // Login intentionally starts in compatibility mode. Select the seeded, approved
  // Workspace explicitly so browser screenshots exercise real Tenant-scoped APIs.
  const workspaceState = await page.evaluate(async () => {
    const response = await fetch("/api/workspaces", { cache: "no-store" });
    if (!response.ok) throw new Error("workspace discovery → " + response.status);
    return response.json();
  });
  if (!workspaceState.activeWorkspaceId || workspaceState.activeWorkspaceId === "default") {
    const candidateWorkspace = workspaceState.workspaces?.[0];
    if (!candidateWorkspace?.id) {
      throw new Error("browser workspace selection: no approved Tenant Workspace is available for this audit session");
    }
    const switched = await page.evaluate(async (workspaceId) => {
      const response = await fetch("/api/workspaces/switch", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ workspaceId })
      });
      return { ok: response.ok, status: response.status };
    }, candidateWorkspace.id);
    if (!switched.ok) throw new Error("browser workspace switch → " + switched.status);
    await page.reload({ waitUntil: "networkidle" });
  }
  // Discard only pre-auth/bootstrap responses collected while the login gate was active.
  if (page._audit?.failed) page._audit.failed.length = 0;
  if (page._audit) page._audit.authBootstrap = false;
  await page.locator("aside").first().waitFor({ timeout: 20000 }).catch(() => {});
  // диагностика этапа 12: стабильный FAIL «гейта нет» — смотрим фактическое состояние
  const dbgGate = await page.locator("[data-testid=auth-gate]").count();
  const dbgAside = await page.locator("aside").count();
  console.log(`  [dbg] gate=${dbgGate} aside=${dbgAside} url=${page.url()}`);
  try { await page.screenshot({ path: path.join(BASE_DIR(), "dbg-admin-session.png") }); } catch {}
}

async function prepareEnvA({ users = true, demo = true } = {}) {
  await resetAuditPostgres();
  swapData(null);
  await startServer();
  const cookie = await bootstrapAdmin();
  const tenantFixture = await provisionAuditTenant(cookie);
  if (demo) { const r = await fetch(BASE + "/api/data/demo", { method: "POST", headers: { cookie } }); if (!r.ok) throw new Error("demo → " + r.status + " " + (await r.text()).slice(0, 160)); }
  if (users) {
    const roleUsers = [];
    for (const [login, role] of [["manager1", "manager"], ["viewer1", "viewer"]]) {
      const response = await fetch(BASE + "/api/auth/users", {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({ login, password: "Password123", password2: "Password123", role })
      });
      if (response.status !== 201 && response.status !== 409) throw new Error("users " + login + " → " + response.status);
      let user;
      if (response.status === 201) {
        user = await response.json();
      } else {
        const listed = await fetch(BASE + "/api/auth/users", { headers: { cookie } });
        if (!listed.ok) throw new Error("users list → " + listed.status);
        user = (await listed.json()).users.find((candidate) => candidate.login === login);
      }
      if (!user?.id) throw new Error("users " + login + " → account id is missing");
      roleUsers.push({ userId: user.id, role });
    }

    // Global account creation is deliberately separate from Tenant/Workspace membership.
    // Seed both durable membership edges in this disposable audit fixture; never weaken guards.
    const { Pool } = require("pg");
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    try {
      for (const { userId, role } of roleUsers) {
        await pool.query(
          `INSERT INTO saas_tenant_memberships (tenant_id, user_id, role, status, scope_generation_epoch)
           SELECT $1, $2, 'member', 'active', generation_epoch FROM saas_tenants WHERE id = $1
           ON CONFLICT (tenant_id, user_id) DO UPDATE
             SET role = 'member', status = 'active', revoked_at = NULL,
                 scope_generation_epoch = EXCLUDED.scope_generation_epoch, updated_at = now()`,
          [tenantFixture.tenantId, userId]
        );
        await pool.query(
          `INSERT INTO workspace_members (workspace_id, user_id, role)
           VALUES ($1, $2, $3)
           ON CONFLICT (workspace_id, user_id) DO UPDATE SET role = EXCLUDED.role`,
          [tenantFixture.workspaceId, userId, role]
        );
      }
      const counts = await pool.query(
        `SELECT
           (SELECT count(*)::int FROM saas_tenant_memberships WHERE tenant_id = $1 AND status = 'active') AS tenant_members,
           (SELECT count(*)::int FROM workspace_members WHERE workspace_id = $2) AS workspace_members`,
        [tenantFixture.tenantId, tenantFixture.workspaceId]
      );
      if (counts.rows[0]?.tenant_members !== 3 || counts.rows[0]?.workspace_members !== 3) {
        throw new Error("audit role fixture must contain one admin, one manager and one viewer membership");
      }
    } finally {
      await pool.end();
    }
  }
  check(`среда подготовлена (demo=${demo}, users=${users})`, true);
}

/* ---------- P1: все разделы и вкладки, обе темы, 1440, admin, среды A и B ----------
   Этап 8 «Тёплой редакции»: списки синхронизированы с новой навигацией — 7 главных + «Ещё»
   (lib/nav.ts, этап 2) и 6 вкладок «Настроек» (SETTINGS_TABS lib/selectors/system.ts, этап 4);
   старые URL (leads, docs, calendar, team) редиректят, отдельные снимки не нужны. */
const SECTION_IDS = ["overview", "agents", "dialogs", "crm", "tasks", "storage", "analytics", "supply", "training", "integrations", "settings", "help"];
const SETTINGS_TABS = ["profile", "roles", "channels", "automation", "security", "data"];

async function shotSectionDefaults(page, env, { sizes = ["d1440", "d390"], role = "admin" } = {}) {
  for (const id of SECTION_IDS) {
    await gotoSection(page, id);
    await shot(page, { section: id, name: id, env, role, sizes });
  }
  // AI-сотрудники: карточка и вкладки (карточка — ссылка «Открыть», идём напрямую по id из API)
  await gotoSection(page, "agents");
  // Проба списка сотрудников тем же API, которым живёт раздел: ok/status отличают пустой
  // список (среда B — ожидаемо) от сломанного запроса (ошибка в любой среде).
  const probeAgents = () => page.evaluate(() =>
    fetch("/api/collections/agents")
      .then((r) => r.json().then((list) => ({ ok: r.ok, status: r.status, count: Array.isArray(list) ? list.length : null, firstId: Array.isArray(list) && list.length ? list[0].id : null })))
      .catch(() => ({ ok: false, status: 0, count: null, firstId: null })));
  let agentId = null;
  let agentsProbe = null;
  for (let i = 0; i < 5; i++) {
    agentsProbe = await probeAgents();
    // сотрудник найден — снимаем карточку; API подтвердил пустой список — дальше ждать
    // нечего (среда B), ошибки ответа — ретраим как раньше
    if (agentsProbe.firstId) { agentId = agentsProbe.firstId; break; }
    if (agentsProbe.ok && agentsProbe.count === 0) break;
    await new Promise((r) => setTimeout(r, 2000));
  }
  if (env === "A") {
    // Среда A «Демо»: сотрудники обязательны и в API, и в списке раздела — их отсутствие
    // (в том числе сломанный запрос или пустая выдача) остаётся честным FAIL.
    await page.locator("[data-testid=agent-card]").first().waitFor({ state: "visible", timeout: 5000 }).catch(() => {});
    const listCards = await page.locator("[data-testid=agents-grid] [data-testid=agent-card]").count().catch(() => 0);
    check("agents (среда A): демо-сотрудники в API и карточки в списке раздела", !!agentId && listCards > 0, JSON.stringify({ api: agentsProbe, listCards }));
  } else {
    // Среда B «Пусто»: отсутствие сотрудников — ожидаемый и подтверждаемый результат:
    // API реально ответил 200 с пустым списком, а раздел показывает пустое состояние.
    const emptyState = await page.locator("[data-testid=agents-empty]").count().catch(() => 0);
    check("agents (среда B): сотрудников нет — пустота подтверждена API (200, список пуст) и empty-state раздела", agentsProbe?.ok === true && agentsProbe?.count === 0 && emptyState > 0, JSON.stringify({ api: agentsProbe, emptyState }));
  }
  if (agentId) {
    await page.goto(`${BASE}/agents/${agentId}`, { waitUntil: "networkidle" }).catch(() => {});
    await settle(page);
    await shot(page, { section: "agents", name: "agent-card-instrukciya", env, role, sizes, state: "card" });
    for (const tab of ["Знания", "Каналы", "Воронка", "Правила согласования", "Тест"]) {
      await page.locator("[data-testid=agent-tab]", { hasText: tab }).first().click().catch(() => {});
      await settle(page);
      await shot(page, { section: "agents", name: "agent-card-tab-" + tab.toLowerCase().replace(/[^a-zа-я]+/gi, "-"), env, role, sizes, state: "card-tab" });
    }
  }
  // Диалоги: чипы каналов и подпункты
  await gotoSection(page, "dialogs");
  await shot(page, { section: "dialogs", name: "dialogs-all", env, role, sizes, state: "chip-all" });
  for (const chip of ["Чаты", "Почта", "Telegram"]) {
    await page.getByRole("button", { name: chip, exact: true }).first().click().catch(() => {});
    await settle(page);
    await shot(page, { section: "dialogs", name: "dialogs-" + chip.toLowerCase(), env, role, sizes, state: "chip-" + chip.toLowerCase() });
    await page.getByRole("button", { name: "Все", exact: true }).first().click().catch(() => {});
  }
  // CRM: виды + инспектор
  await gotoSection(page, "crm");
  for (const view of ["Журнал", "Канбан", "Таблица"]) {
    await page.getByRole("button", { name: view, exact: true }).first().click().catch(() => {});
    await settle(page);
    await shot(page, { section: "crm", name: "crm-" + view.toLowerCase(), env, role, sizes, state: "view-" + view.toLowerCase() });
    if (view === "Канбан") {
      await page.locator("main [draggable=true], main [data-testid^=crm-card]").first().click().catch(() => {});
      await settle(page);
      await shot(page, { section: "crm", name: "crm-kanban-inspektor", env, role, sizes, state: "inspector" });
    }
  }
  // Задачи: список и доска
  await gotoSection(page, "tasks");
  for (const view of ["Список", "Доска"]) {
    await page.getByRole("button", { name: view, exact: true }).first().click().catch(() => {});
    await settle(page);
    await shot(page, { section: "tasks", name: "tasks-" + view.toLowerCase(), env, role, sizes, state: "view-" + view.toLowerCase() });
  }
  // Настройки: все вкладки
  for (const tab of SETTINGS_TABS) {
    await gotoSection(page, "settings?tab=" + tab);
    await page.locator(`[data-testid=settings-tab-${tab}]`).click().catch(() => {});
    await settle(page);
    await shot(page, { section: "settings", name: "settings-" + tab, env, role, sizes });
  }
}

async function phaseP1() {
  await prepareEnvA();
  dumpAuditPostgres();
  saveData(ENV.A);
  const browser = await newBrowser();
  let page = await newPage(browser);
  await adminSession(page);
  await shotSectionDefaults(page, "A");
  await flushRows("p1a");
  // среда B — пустые состояния
  stopServer();
  await prepareEnvA({ users: false, demo: false });
  saveData(ENV.B);
  page = await newPage(browser);
  await adminSession(page);
  await shotSectionDefaults(page, "B");
  await flushRows("p1b");
  await browser.close();
  stopServer();
  reportResults("P1");
}

/* ---------- P2: модалки, формы, dropdowns, режимы меню; среда C — ошибки и загрузка ---------- */
async function openCreate(page, section, btnName) {
  await gotoSection(page, section);
  // имя кнопки может совпадать с disabled-submit внутри формы — кликаем первую активную
  const btns = page.getByRole("button", { name: btnName });
  const n = await btns.count();
  let opened = false;
  for (let i = 0; i < n; i++) {
    const b = btns.nth(i);
    if (await b.isEnabled().catch(() => false)) { await b.click(); opened = true; break; }
  }
  if (!opened) throw new Error("активная кнопка «" + btnName + "» не найдена");
  await settle(page);
}

async function emptySubmitValidate(page, submitName) {
  // пустая форма может честно держать submit disabled — тогда фиксируем сам факт (dispatchEvent без ожидания)
  const btns = page.getByRole("button", { name: submitName });
  const n = await btns.count();
  let clicked = false;
  for (let i = 0; i < n; i++) {
    const b = btns.nth(i);
    if (await b.isEnabled().catch(() => false)) { await b.click().catch(() => {}); clicked = true; break; }
  }
  if (!clicked) await btns.first().dispatchEvent("click").catch(() => {});
  await settle(page);
}

async function phaseP2() {
  await restoreAuditPostgres();
  swapData(ENV.A);
  await startServer();
  const browser = await newBrowser();
  const page = await newPage(browser);
  await adminSession(page);

  // --- модальные окна и формы с пустой отправкой
  const forms = [
    ["crm", "Создать лид", "crm-create-lead", "Создать"],
    ["agents", "Создать сотрудника", "agents-create", "Создать"],
    ["docs", "Создать документ", "docs-create", "Создать"],
    ["training", "Создать курс", "training-create", "Создать"],
    ["tasks", "Новая задача", "tasks-create", "Создать"],
  ];
  // Биллинг: форма «Выставить счёт» инлайн, пустая отправка честно заблокирована (submit disabled) —
  // модалки нет, состояние формы снято в P1 (settings-billing); отмечается в coverage.
  for (const [sec, btn, slug, submit] of forms) {
    await openCreate(page, sec, btn);
    await shot(page, { section: sec.split("?")[0], name: slug + "-modal", env: "A", modal: true, state: "modal" });
    await emptySubmitValidate(page, submit);
    await shot(page, { section: sec.split("?")[0], name: slug + "-validation", env: "A", modal: true, state: "validation" });
    await page.keyboard.press("Escape").catch(() => {});
  }
  // --- диалоги «Ключи» amoCRM и Bitrix24 (тестовые значения)
  await gotoSection(page, "integrations");
  for (const svc of ["amoCRM", "Bitrix24"]) {
    const card = page.locator(`[data-testid=integrations-card]`, { hasText: svc }).first();
    await card.locator(`[data-testid=integrations-keys]`).click().catch(() => { card.getByRole("button", { name: "Ключи" }).click().catch(() => {}); });
    await settle(page);
    await shot(page, { section: "integrations", name: "keys-" + (svc === "amoCRM" ? "amocrm" : "bitrix24"), env: "A", modal: true, state: "modal" });
    await page.locator("input").first().fill(svc === "amoCRM" ? "sk-TEST-0000" : "https://test.example.com").catch(() => {});
    await shot(page, { section: "integrations", name: "keys-" + (svc === "amoCRM" ? "amocrm" : "bitrix24") + "-filled", env: "A", modal: true, state: "filled" });
    await page.keyboard.press("Escape").catch(() => {});
  }
  // --- подтверждения удаления и сброса
  await gotoSection(page, "crm");
  await page.getByRole("button", { name: "Журнал", exact: true }).first().click().catch(() => {});
  await page.locator("main table tbody tr, main [data-testid^=crm-card]").first().click().catch(() => {});
  await settle(page);
  await page.getByRole("button", { name: /Удалить/ }).first().click().catch(() => {});
  await settle(page);
  await shot(page, { section: "crm", name: "delete-confirm", env: "A", modal: true, state: "confirm" });
  await page.keyboard.press("Escape").catch(() => {});
  await gotoSection(page, "settings?tab=data");
  await page.getByRole("button", { name: /Сброс|сброс/ }).first().click().catch(() => {});
  await settle(page);
  await shot(page, { section: "settings", name: "reset-confirm", env: "A", modal: true, state: "confirm" });
  await page.keyboard.press("Escape").catch(() => {});
  // --- выпадающие списки и панели
  await gotoSection(page, "overview");
  await page.locator("[data-testid=nav-create]").click().catch(() => {});
  await settle(page);
  await shot(page, { section: "shell", name: "menu-create-dropdown", env: "A", modal: true, state: "dropdown" });
  await page.keyboard.press("Escape").catch(() => {});
  await page.locator("[data-testid=topbar-avatar]").click().catch(() => {});
  await settle(page);
  await shot(page, { section: "shell", name: "menu-profile", env: "A", modal: true, state: "dropdown" });
  await page.keyboard.press("Escape").catch(() => {});
  await page.locator("header button[aria-label='Центр уведомлений']").first().click().catch(() => {});
  await settle(page);
  await shot(page, { section: "shell", name: "notifications-panel", env: "A", modal: true, state: "panel" });
  await page.keyboard.press("Escape").catch(() => {});
  await page.keyboard.press("ControlOrMeta+k");
  await settle(page);
  await page.keyboard.type("лид");
  await settle(page);
  await shot(page, { section: "shell", name: "command-palette-query", env: "A", modal: true, state: "palette" });
  await page.keyboard.press("Escape").catch(() => {});
  // --- режим «Настроить меню» до/после; свёрнутый сайдбар; мобильная шторка
  await gotoSection(page, "overview");
  await page.getByRole("button", { name: "Настроить меню" }).click().catch(() => {});
  await settle(page);
  await shot(page, { section: "shell", name: "nav-edit-before", env: "A", state: "nav-edit" });
  await page.getByRole("button", { name: /Переименовать/ }).first().click().catch(() => {});
  await page.locator("input").first().fill("Заказчики").catch(() => {});
  await page.keyboard.press("Enter").catch(() => {});
  await settle(page);
  await shot(page, { section: "shell", name: "nav-edit-after-rename", env: "A", state: "nav-edit" });
  await page.getByRole("button", { name: "Готово" }).click().catch(() => {});
  await page.getByRole("button", { name: "Свернуть меню" }).click().catch(() => {});
  await settle(page);
  await shot(page, { section: "shell", name: "sidebar-collapsed-64", env: "A", state: "collapsed" });
  await page.getByRole("button", { name: "Развернуть меню" }).click().catch(() => {});
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Открыть меню" }).click().catch(() => {});
  await settle(page);
  await shot(page, { section: "shell", name: "mobile-drawer", env: "A", sizes: ["d390"], state: "drawer" });
  await page.setViewportSize({ width: 1440, height: 900 });
  // --- тултипы пилюль «Состояние» (native title: в кадр не попадает, фиксируем атрибут)
  await page.locator("[data-testid=nav-status]").first().hover().catch(() => {});
  await settle(page);
  await shot(page, { section: "shell", name: "status-pill-hover", env: "A", modal: true, state: "tooltip" });

  await flushRows("p2-shapes");
  await browser.close();
  stopServer();

  // --- среда C: моки API (500 / 403 / пустой / медленный 5 с)
  swapData(ENV.A);
  await startServer();
  const browser2 = await newBrowser();
  const page2 = await newPage(browser2);
  await adminSession(page2);
  const mock = (page, glob, status, body) => page.route(glob, (route) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body ?? { message: "Симулированная ошибка для аудита" }) }));
  // 500 на диалоги
  await mock(page2, "**/api/collections/conversations", 500);
  await gotoSection(page2, "dialogs");
  await shot(page2, { section: "dialogs", name: "error-500-conversations", env: "C", state: "error", themes: ["light"] });
  await page2.unroute("**/api/collections/conversations");
  // 500 на сотрудников
  await mock(page2, "**/api/collections/agents", 500);
  await gotoSection(page2, "agents");
  await shot(page2, { section: "agents", name: "error-500-agents", env: "C", state: "error", themes: ["light"] });
  await page2.unroute("**/api/collections/agents");
  // 403 на журнал интеграций
  await mock(page2, "**/api/integrations/runs", 403);
  await gotoSection(page2, "integrations");
  await shot(page2, { section: "integrations", name: "error-403-runs", env: "C", state: "error", themes: ["light"] });
  await page2.unroute("**/api/integrations/runs");
  // пустой ответ на лиды
  await mock(page2, "**/api/collections/leads", 200, []);
  await gotoSection(page2, "crm");
  await shot(page2, { section: "crm", name: "empty-response-leads", env: "C", state: "empty", themes: ["light"] });
  await page2.unroute("**/api/collections/leads");
  // медленный 5 с на активность «Обзора» — состояние загрузки (скелетон)
  await page2.route("**/api/reference/activity", async (route) => { await new Promise((r) => setTimeout(r, 5000)); route.fulfill({ status: 200, contentType: "application/json", body: "[]" }); });
  await gotoSection(page2, "overview");
  await page2.waitForTimeout(900);
  await shot(page2, { section: "overview", name: "loading-activity-5s", env: "C", state: "loading", themes: ["light"] });
  await flushRows("p2-errors");
  await browser2.close();
  stopServer();
  reportResults("P2");
}

/* ---------- P3: 1024 и 390 для ключевых экранов ---------- */
async function phaseP3() {
  swapData(ENV.A);
  await startServer();
  const browser = await newBrowser();
  const page = await newPage(browser);
  await adminSession(page);
  const screens = [["overview", "overview"], ["dialogs", "dialogs"], ["crm", "crm"], ["tasks", "tasks"], ["settings", "settings"], ["integrations", "integrations"], ["agents", "agents"], ["docs", "docs"]];
  for (const [id, name] of screens) {
    await gotoSection(page, id);
    await shot(page, { section: id, name: name + "-d1024", env: "A", sizes: ["d1024"] });
    for (const size of ["d360", "d390", "d430"]) {
      await shot(page, { section: id, name: name + "-" + size, env: "A", sizes: [size] });
    }
  }
  await flushRows("p3");
  await browser.close();
  stopServer();
  reportResults("P3");
}

/* ---------- P4: роли manager и viewer + попытки запрещённых URL ---------- */
async function phaseP4() {
  swapData(ENV.A);
  await startServer();
  const browser = await newBrowser();
  for (const role of ["manager", "viewer"]) {
    const page = await newPage(browser, { role });
    await shot(page, { section: "shell", name: "role-sidebar-" + role, env: "A", role, state: "role" });
    await gotoSection(page, "overview");
    await settle(page);
    if (role === "viewer") {
      const integrationRunsRequests = page._audit?.integrationRunsRequests?.length ?? 0;
      check("viewer shell does not request manager/admin-only integration journal",
        integrationRunsRequests === 0, String(integrationRunsRequests));
    }
    await shot(page, { section: "overview", name: "role-overview-" + role, env: "A", role, state: "role" });
    await gotoSection(page, "dialogs");
    await shot(page, { section: "dialogs", name: "role-dialogs-" + role, env: "A", role, state: "role" });
    await gotoSection(page, "settings");
    await shot(page, { section: "settings", name: "role-settings-attempt-" + role, env: "A", role, state: "forbidden-attempt" });
    await gotoSection(page, "integrations");
    await shot(page, { section: "integrations", name: "role-integrations-attempt-" + role, env: "A", role, state: "forbidden-attempt" });
    await flushRows("p4-" + role);
    await page.context().close();
  }
  await browser.close();
  stopServer();
  reportResults("P4");
}

/* ---------- P5: первый запуск, вход, 2FA, блокировка; страницы оплаты ---------- */
function totpNow(secret) {
  const { createHmac } = requireCrypto();
  const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0, value = 0; const bytes = [];
  for (const ch of secret.toUpperCase()) {
    const idx = ALPHABET.indexOf(ch); if (idx < 0) continue;
    value = (value << 5) | idx; bits += 5;
    if (bits >= 8) { bytes.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  const counter = Math.floor(Date.now() / 30000);
  const buf = Buffer.alloc(8);
  buf.writeUInt32BE(Math.floor(counter / 2 ** 32), 0);
  buf.writeUInt32BE(counter % 2 ** 32, 4);
  const hmac = createHmac("sha1", Buffer.from(bytes)).update(buf).digest();
  const off = hmac[hmac.length - 1] & 15;
  const bin = ((hmac[off] & 127) << 24) | (hmac[off + 1] << 16) | (hmac[off + 2] << 8) | hmac[off + 3];
  return String(bin % 1000000).padStart(6, "0");
}
let _crypto = null;
function requireCrypto() { if (!_crypto) _crypto = require("node:crypto"); return _crypto; }
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

async function writePinBlock(pin = "1555") {
  const { scryptSync, createHmac } = require("node:crypto");
  const pinSalt = "a1b2c3d4e5f60718";
  const pinHash = scryptSync(pin, pinSalt, 32).toString("hex");
  mkdirSync(path.join(ROOT_DATA(), ".data"), { recursive: true });
  writeFileSync(SECRETS, JSON.stringify({ version: 1, credentials: {}, auth: { pinHash, pinSalt, users: [], sessions: [], fails: [] } }), { mode: 0o600 });
}
function ROOT_DATA() { return path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."); }

async function phaseP5() {
  // --- оплаты: среда A с тестовыми реквизитами и счетами в трёх статусах
  swapData(ENV.A);
  await startServer();
  const browser = await newBrowser();
  {
    const page = await newPage(browser);
    await adminSession(page);
    const billingSettingsFixture = await page.evaluate(async () => {
      const response = await fetch("/api/billing/settings", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ cardNumber: "4111 1111 1111 1111", cardHolder: "TEST HOLDER" })
      });
      const body = await response.json().catch(() => null);
      return { status: response.status, ok: response.ok, error: body?.error ?? body?.message ?? null };
    });
    check("P5 billing: fixture follows /api/billing/settings contract", billingSettingsFixture.status === 200 && billingSettingsFixture.ok,
      JSON.stringify(billingSettingsFixture));
    // три счёта: sent, claimed, paid
    const invoiceSetup = await page.evaluate(async () => {
      const created = [];
      for (const [amount, purpose] of [[45000, "Настройка AI Workspace"], [12000, "Подписка на квартал"], [8000, "Обучение команды"]]) {
        const response = await fetch("/api/billing/invoices", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ amountRub: amount, purpose }) });
        const body = await response.json().catch(() => null);
        created.push({ status: response.status, ok: response.ok, body });
      }
      const listResponse = await fetch("/api/billing/invoices");
      const listBody = await listResponse.json().catch(() => null);
      const items = Array.isArray(listBody?.items) ? listBody.items : [];
      return {
        created,
        listStatus: listResponse.status,
        listOk: listResponse.ok,
        listError: listBody?.error ?? listBody?.message ?? null,
        items: items.map((i) => ({ id: i.id, payToken: i.payToken, status: i.status }))
      };
    });
    const invoices = invoiceSetup.items;
    // Не падаем на чтении id у undefined: сохраняем HTTP-диагностику и продолжаем остальные P5-сценарии.
    if (invoices.length < 3) {
      check("P5 billing: созданы три тестовых счёта", false, JSON.stringify({
        createResponses: invoiceSetup.created.map((r) => ({ status: r.status, ok: r.ok, error: r.body?.error ?? r.body?.message ?? null })),
        listStatus: invoiceSetup.listStatus,
        listOk: invoiceSetup.listOk,
        listError: invoiceSetup.listError,
        itemCount: invoices.length
      }));
    } else {
      // статусы: первый sent, второй claimed, третий paid
      for (const [idx, status] of [[1, "claimed"], [2, "paid"]]) {
        const inv = invoices[invoices.length - 1 - idx];
        const transition = await page.evaluate(async ({ id, payToken, status }) => {
          const isClaim = status === "claimed";
          const response = await fetch(isClaim ? "/api/billing/claim" : `/api/billing/invoices/${id}`, {
            method: isClaim ? "POST" : "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(isClaim ? { id: payToken } : { status })
          });
          const body = await response.json().catch(() => null);
          return { status: response.status, ok: response.ok, error: body?.error ?? body?.message ?? null };
        }, { id: inv.id, payToken: inv.payToken, status });
        check(`P5 billing: invoice ${status} fixture follows API contract`, transition.status === 200 && transition.ok,
          JSON.stringify(transition));
      }
    }
    await page.evaluate(() => fetch("/api/billing/invoices").then((r) => r.json())); // ленивая выдача токенов
    const list = await page.evaluate(async () => (await (await fetch("/api/billing/invoices")).json()).items ?? []);
    const byStatus = (s) => list.find((i) => i.status === s);
    // страницы /pay/<token>: sent (кнопка «Я оплатил»), claimed, paid, несуществующий токен
    await gotoSection(page, "settings?tab=billing");
    await page.locator(`[data-testid=settings-tab-billing]`).click().catch(() => {});
    await settle(page);
    await shot(page, { section: "public", name: "pay-billing-tab", env: "A" });
    const qrBtn = page.locator("button[aria-label*='QR'], button[aria-label*='qr'], [data-testid^=billing-qr]").first();
    await qrBtn.click().catch(() => {});
    await settle(page);
    await shot(page, { section: "public", name: "pay-qr-modal", env: "A", modal: true, state: "modal" });
    await page.keyboard.press("Escape").catch(() => {});
    for (const [status, slug] of [["sent", "pay-sent"], ["claimed", "pay-claimed"], ["paid", "pay-paid"]]) {
      const inv = byStatus(status);
      if (!inv?.payToken) { check(`/pay ${status}: счёт или токен не найден`, false); continue; }
      await page.goto(`${BASE}/pay/${inv.payToken}`, { waitUntil: "networkidle" }).catch(() => {});
      await settle(page);
      await shot(page, { section: "public", name: slug, env: "A", state: "pay-" + status });
    }
    await page.goto(`${BASE}/pay/definitely-wrong-token-000`, { waitUntil: "networkidle" }).catch(() => {});
    await settle(page);
    await shot(page, { section: "public", name: "pay-invalid-token", env: "A", state: "pay-invalid" });
    // 404 и страница ошибки
    await page.goto(`${BASE}/no-such-page-000`, { waitUntil: "networkidle" }).catch(() => {});
    await settle(page);
    await shot(page, { section: "public", name: "not-found-404", env: "A", state: "404" });
    await page.goto(`${BASE}/agents`, { waitUntil: "domcontentloaded" }).catch(() => {});
    await page.unrouteAll?.().catch?.(() => {});
    await flushRows("p5-pay");
    await page.context().close();
  }
  stopServer();

  // --- первый запуск: открытый режим без администратора, форма с кодом установки (AIWS_REQUIRE_SETUP_CODE не задан)
  swapData(null);
  stopServer();
  await startServer({ setupCode: true });
  const setupCode = readSetupCodeFromLog();
  check("код установки получен из консоли/файла", !!setupCode, setupCode ? "ок" : "не найден");
  const browser2 = await newBrowser();
  {
    const page = await newPage(browser2);
    await page.goto(BASE + "/settings?tab=roles", { waitUntil: "networkidle" }).catch(() => {});
    await settle(page);
    await shot(page, { section: "auth", name: "first-run-bootstrap-form", env: "D", state: "first-run", themes: ["light"] });
    if (setupCode) await page.locator("input").first().fill(setupCode).catch(() => {});
    await shot(page, { section: "auth", name: "first-run-bootstrap-code-filled", env: "D", state: "first-run", themes: ["light"] });
    await page.context().close();
  }
  // --- экран входа, 2FA, блокировка, повторно использованный код (PIN-миграция как в system.check)
  stopServer();
  swapData(null);
  rmSync(SECRETS, { force: true });
  await startServer({ setupCode: false });
  await writePinBlock("1555");
  {
    const page = await newPage(browser2);
    await page.goto(BASE + "/overview", { waitUntil: "networkidle" }).catch(() => {});
    await settle(page);
    await shot(page, { section: "auth", name: "login-gate", env: "D", state: "gate", themes: ["light"] });
    await page.locator("[data-testid=auth-pin]").fill("1555");
    await page.locator("[data-testid=auth-submit]").click();
    await page.waitForFunction(() => !document.querySelector("[data-testid=auth-gate]"), null, { timeout: 10000 }).catch(() => {});
    await bootstrapAdmin(undefined, "1555"); // PIN-миграция: право создать админа подтверждает PIN
    // bootstrap создаёт первого пользователя — миграционная PIN-сессия страницы гаснет
    // (sessionContextOf: pending-pin живёт, только пока users пусто), и экран входа снова
    // закрывает приложение. Входим настоящей формой логина/пароля — у страницы появляется
    // живая сессия админа, вкладка «Безопасность» и её 2FA-сценарий реально доступны
    // (раньше вкладка не открывалась вовсе — POST /api/auth/totp не отправлялся).
    await page.goto(BASE + "/settings?tab=security", { waitUntil: "networkidle" }).catch(() => {});
    await page.waitForSelector("[data-testid=auth-gate]", { timeout: 10000 }).catch(() => {});
    if (await page.locator("[data-testid=auth-gate]").count()) {
      await page.locator("[data-testid=auth-login]").fill(ADMIN.login);
      await page.locator("[data-testid=auth-password]").fill(ADMIN.password);
      await page.locator("[data-testid=auth-submit]").click();
      await page.waitForFunction(() => !document.querySelector("[data-testid=auth-gate]"), null, { timeout: 10000 });
      await page.goto(BASE + "/settings?tab=security", { waitUntil: "networkidle" }).catch(() => {});
    }
    // включение 2FA
    const totpSetupResponsePromise = page.waitForResponse(
      (response) => response.url().endsWith("/api/auth/totp") && response.request().method() === "POST",
      { timeout: 10000 }
    ).catch(() => null);
    await page.locator("[data-testid=totp-setup-start]").click().catch(() => {});
    const totpSetupResponse = await totpSetupResponsePromise;
    const totpSetupResult = totpSetupResponse
      ? {
          status: totpSetupResponse.status(),
          ok: totpSetupResponse.ok(),
          error: totpSetupResponse.ok()
            ? null
            : ((await totpSetupResponse.json().catch(() => null))?.message ?? "TOTP API returned an error without a message")
        }
      : { status: null, ok: false, error: "POST /api/auth/totp was not observed" };
    await page.waitForSelector("[data-testid=totp-secret]", { timeout: 10000 }).catch(() => {});
    await settle(page);
    await shot(page, { section: "auth", name: "totp-setup", env: "D", state: "2fa-setup", themes: ["light"] });
    const secretText = (await page.locator("[data-testid=totp-secret]").innerText().catch(() => "")).trim();
    // Реальное включение 2FA: «setup» только выдаёт секрет — вход начнёт требовать код
    // после подтверждения «enable» свежим кодом из аутентификатора (штатная форма).
    // Без этого шага «вход с 2FA» ниже не снялся бы: сервер не просил бы код.
    let totpEnabled = false;
    if (secretText) {
      await page.locator("[data-testid=totp-enable-code]").fill(totpNow(secretText));
      await page.locator("[data-testid=totp-enable-submit]").click();
      await page.waitForSelector("[data-testid=totp-enabled-note]", { timeout: 10000 }).catch(() => {});
      totpEnabled = (await page.locator("[data-testid=totp-enabled-note]").count()) === 1;
      check("2FA включена: код из аутентификатора подтверждён штатной формой (резервные коды выданы)", totpEnabled);
    }
    await page.context().close();
    // вход с шагом «Код из аутентификатора» + повторно использованный код + блокировка
    const page3 = await newPage(browser2);
    await gotoSection(page3, "overview");
    await page3.locator("[data-testid=auth-login]").fill(ADMIN.login);
    await page3.locator("[data-testid=auth-password]").fill(ADMIN.password);
    await page3.locator("[data-testid=auth-submit]").click().catch(() => {});
    await page3.waitForSelector("[data-testid=auth-totp], input[inputmode=numeric]", { timeout: 10000 }).catch(() => {});
    await settle(page3);
    await shot(page3, { section: "auth", name: "login-totp-step", env: "D", state: "2fa-step", themes: ["light"] });
    if (secretText && totpEnabled) {
      const code = totpNow(secretText);
      const totpInput = page3.locator("[data-testid=auth-totp], input[inputmode=numeric]").first();
      await totpInput.fill(code).catch(() => {});
      await page3.locator("[data-testid=auth-submit]").click().catch(() => {});
      await page3.waitForFunction(() => !document.querySelector("[data-testid=auth-gate]"), null, { timeout: 10000 }).catch(() => {});
      // выйти и ввести тот же код повторно
      await page3.goto(BASE + "/settings?tab=profile", { waitUntil: "networkidle" }).catch(() => {});
      await page3.locator("[data-testid=settings-tab-profile]").click().catch(() => {});
      await page3.locator("[data-testid=settings-lock-button]").click().catch(() => {});
      await page3.waitForSelector("[data-testid=auth-gate]", { timeout: 10000 }).catch(() => {});
      await page3.locator("[data-testid=auth-login]").fill(ADMIN.login);
      await page3.locator("[data-testid=auth-password]").fill(ADMIN.password);
      await page3.locator("[data-testid=auth-submit]").click().catch(() => {});
      await page3.locator("[data-testid=auth-totp], input[inputmode=numeric]").first().fill(code).catch(() => {});
      await page3.locator("[data-testid=auth-submit]").click().catch(() => {});
      await settle(page3);
      await shot(page3, { section: "auth", name: "totp-code-reused", env: "D", state: "2fa-reused", themes: ["light"] });
      // блокировка: 5 неверных паролей
      for (let i = 0; i < 5; i++) {
        await page3.locator("[data-testid=auth-login]").fill(ADMIN.login);
        await page3.locator("[data-testid=auth-password]").fill("Wrong999999");
        await page3.locator("[data-testid=auth-submit]").click().catch(() => {});
        await page3.waitForTimeout(700);
      }
      await settle(page3);
      await shot(page3, { section: "auth", name: "login-lockout-5-fails", env: "D", state: "lockout", themes: ["light"] });
    } else {
      const visibleTotpErrors = await page.locator('[role="alert"]').allTextContents().catch(() => []);
      check("2FA-секрет не получен — шаги входа с 2FA не сняты", false, JSON.stringify({
        api: totpSetupResult,
        enabled: totpEnabled,
        visibleErrors: visibleTotpErrors.map((value) => value.trim()).filter(Boolean).slice(0, 3)
      }));
    }
    await flushRows("p5-auth");
    await page3.context().close();
  }
  rmSync(SECRETS, { force: true });
  await browser2.close();
  stopServer();
  reportResults("P5");
  /* Этап 5: phaseP5 завершал работу, но процесс не выходил (незакрытые хендлы сервера/браузера
     держали event loop — вся цепочка npm run audit:screens зависала после p5, до post-шага дело
     не доходило). Манифесты к этому моменту записаны (flushRows), поэтому выход явный.
     2FA-сценарий (run 51738078242): реальный POST /api/auth/totp от интерфейса, секрет из
     ответа, включение кодом, вход с кодом/повтор/блокировка — шаги снимаются штатно. */
  process.exit(0);
}

function readSetupCodeFromLog() {
  // код установки лежит в .data/setup-token и печатается в консоль сервера
  try { return readFileSync(path.join(ROOT_DATA(), ".data", "setup-token"), "utf-8").trim(); } catch { return null; }
}

async function phaseP1a() {
  // Свежий клон не имеет сохранённой среды A (раньше: «среда A не сохранена — запустите p1»,
  // а p1 целиком не помещается в таймаут-бюджет) — готовим среду A на месте, как это делает p1.
  // Всегда свежая среда A: старый снимок мог быть снят на другом билде (этап 12: прогон
  // со снимком прошлой сессии дал пустые списки и «Application error» на /agents).
  rmSync(ENV.A, { force: true, recursive: true });
  await prepareEnvA();
  dumpAuditPostgres();
  saveData(ENV.A);
  stopServer();
  swapData(ENV.A);
  await startServer();
  const browser = await newBrowser();
  const page = await newPage(browser);
  await adminSession(page);
  check("сессия админа: каркас виден, гейта нет", (await page.locator("[data-testid=auth-gate]").count()) === 0 && (await page.locator("aside").count()) === 1);
  await shotSectionDefaults(page, "A");
  await flushRows("p1a");
  await browser.close();
  stopServer();
  reportResults("P1a");
}

/* P1b — вторая половина P1 (среда B, пустые состояния) отдельным запуском: p1 целиком
   не помещается в таймаут-бюджет, разбивка p1a/p1b ничего не меняет по покрытию. */
async function phaseP1b() {
  await prepareEnvA({ users: false, demo: false });
  saveData(ENV.B);
  const browser = await newBrowser();
  const page = await newPage(browser);
  await adminSession(page);
  check("сессия админа (среда B): каркас виден, гейта нет", (await page.locator("[data-testid=auth-gate]").count()) === 0 && (await page.locator("aside").count()) === 1);
  await shotSectionDefaults(page, "B");
  await flushRows("p1b");
  await browser.close();
  stopServer();
  reportResults("P1b");
}

const PHASES = { p1: phaseP1, p1a: phaseP1a, p1b: phaseP1b, p2: phaseP2, p3: phaseP3, p4: phaseP4, p5: phaseP5 };
/* Промпт 3.1: фазу можно передать позиционно (p1), флагом --phase=p1 или переменной AUDIT_PHASES=p1.
   Приоритет: позиционный аргумент → --phase= → AUDIT_PHASES. Поведение npm run audit:screens
   (позиционные фазы) не меняется. */
function resolvePhase(argv) {
  const positional = argv[2];
  const flag = argv.find((a) => typeof a === "string" && a.startsWith("--phase="));
  if (flag) return flag.slice("--phase=".length).toLowerCase();
  if (positional) return String(positional).toLowerCase();
  const env = process.env.AUDIT_PHASES?.trim().toLowerCase();
  if (env) return env.split(",")[0].trim();
  return undefined;
}
const phase = PHASES[resolvePhase(process.argv)];
if (!phase) { console.error("фаза не найдена: " + (resolvePhase(process.argv) ?? "(не указана)")); process.exit(1); }

async function runPhase() {
  try {
    const { Pool } = require("pg");
    const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
    try { await assertUiAuditDatabase(pool); }
    finally { await pool.end(); }
    const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
    assertUiAuditFileFixture({ root, dataDir: path.join(root, ".data") });
    await phase();
  } catch (error) {
    stopServer();
    console.error("фаза упала:", error);
    process.exitCode = 1;
  } finally {
    stopServer();
  }

  // Playwright/Next.js occasionally leave handles in the event loop even after browser.close()
  // and stopServer(). Exit explicitly so a completed audit phase cannot hang for its workflow timeout.
  process.exit(process.exitCode ?? 0);
}

runPhase();
