/**
 * CORE — real-HTTP two-Tenant acceptance (AUDIT-008 / AUDIT-009 adversarial closure).
 *
 * Отличие от tests/postgres-tenancy.test.ts: этот набор поднимает ПРОДАКШН-СБОРКУ Next.js
 * (`next start`) и проверяет межтенантную изоляцию через настоящие HTTP-запросы (TCP,
 * cookie-сессии, X-API-Key, публичные вебхуки) на живом PostgreSQL 16 и 17 — то есть
 * ровно тот runtime-путь, о котором идёт речь в корневом задании (§5: «Tenant acceptance
 * должна проверяться через реальные HTTP runtime paths и PostgreSQL 16 и 17»).
 *
 * Матрица (синтетические Tenant A/B, никаких реальных данных):
 *  1. вход A и B по логину/паролю, переключение в свой Workspace сессией;
 *  2. cross-tenant CRUD: B не читает/не меняет/не удаляет лида A (404), списки разделены,
 *     данные A не повреждены;
 *  3. подмена Tenant через body / query / header / switch — остаётся своя область данных;
 *  4. v1 API-ключи (AUDIT-009): ключ A видит только A, ключ B — только B; ключ без
 *     привязки Workspace и ключ с workspaceId=default — отказ 403; чужая привязка — 403;
 *  5. вебхуки: список/hooks-контент изолирован, публичный приём — 401/404, а также
 *     200 с верным секретом + событие hook.received строго в колокольчике A (DESIGN
 *     PR #137 stage 34: контракт публичного вебхука 401/200 на durable Tenant mapping);
 *  6. параллельные запросы A/B вперемешку — нет утечки async-контекста между запросами;
 *  7. отзыв членства Tenant по SQL — следующая сессия B получает 403 (stale membership);
 *  8. перезапуск процесса next start — данные и сессии Tenant переживают рестарт;
 *  9. SQL-проверка физического размещения: workspace_kv / search_docs строго по
 *     workspace_id A и B, в default-пуле сентиinel-записей нет.
 * 10. session lifecycle: повторный вход A (второе устройство), список живых сессий,
 *     logout одного устройства — токен погашен (replay 401), прочие сессии живы;
 *     финальный logout-all гасит все сессии A.
 * 11. провижининг пользователей (DESIGN PR #137 stage 18): GET/POST /api/auth/users —
 *     401 без сессии; обычный tenant-admin без grant — 403; синтетический Platform
 *     Operator grant (disposable fixture, как в e2e/lib/audit-fixture.mjs) — 200/201;
 *     отзыв grant по SQL — немедленный 403 (durable-проверка на каждом запросе).
 * 12. операторский boundary: grant A не открывает данные чужого Tenant (cross-tenant
 *     read B→A остаётся 404 и при активном grant оператора).
 *
 * Запуск (GitHub Actions hosted runner, см. .github/workflows/core-hosted-e2e.yml):
 *   TEST_DATABASE_URL=postgresql://... npm run e2e:tenant-http
 * Отчёт: web/artifacts/tenant-http-pg.json (загружается как артефакт воркфлоу).
 */

import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { createHash, createHmac, randomBytes, randomUUID, scryptSync } from "node:crypto";
import { createServer } from "node:http";
import { assertDisposableTenantHttpDatabaseIdentity, createTenantHttpDatabaseName, quoteTenantHttpDatabaseIdentifier, redactTenantHttpDatabaseUrl, TENANT_HTTP_DATABASE_IDENTITY_SQL, tenantHttpDatabaseUrl, validateTenantHttpAdminUrl } from "./lib/tenant-http-db-safety.mjs";

const ADMIN_DB_URL = process.env.TEST_DATABASE_URL || "";
let TEST_DB_URL = "";
let disposableDbName = "";
try { validateTenantHttpAdminUrl(ADMIN_DB_URL, process.env); }
catch (error) { console.error(error instanceof Error ? error.message : "tenant-http safety: invalid database configuration"); process.exit(2); }

/* --------------------------------------------------------------- подготовка окружения сервера */

const PORT = process.env.PORT || "3141";
process.env.PORT = PORT;

const dataDir = mkdtempSync(path.join(os.tmpdir(), "aiws-tenant-http-"));
process.env.AIWS_DATA_DIR = dataDir;
process.env.AIWS_DB_DRIVER = "postgres";
// DATABASE_URL is assigned only after the isolated database is created and verified.
process.env.AIWS_MASTER_KEY = process.env.AIWS_MASTER_KEY ||
  "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"; // тестовый ключ, не секрет
process.env.NEXT_TELEMETRY_DISABLED = "1";

/* Эфемерный TAC keyring (fail-closed запуск без него невозможен): создаём одноразовый,
   если окружение его уже не предоставило (как это делает ci.yml для security-e2e). */
let keyringPath = process.env.AIWS_TAC_KEYRING_PATH || "";
let keyringDir = "";
if (!keyringPath) {
  keyringDir = mkdtempSync(path.join(os.tmpdir(), "aiws-tenant-http-tac-"));
  keyringPath = path.join(keyringDir, "tac.keyring.json");
  const payload = [{
    key_id: `tac-${new Date().toISOString().slice(0, 7).replace("-", "")}-test-1`,
    secret: randomBytes(32).toString("hex"),
    max_ttl_seconds: 120
  }];
  writeFileSync(keyringPath, JSON.stringify(payload));
  chmodSync(keyringPath, 0o600);
  process.env.AIWS_TAC_KEYRING_PATH = keyringPath;
  process.env.AIWS_TAC_ENV = "test";
}

const { startServer, stopServer, waitReady, serverStorageDiagnostics } = await import("./lib/harness.mjs");

/* --------------------------------------------------------------- синтетические Tenant A/B */

const suffix = `${Date.now().toString(36)}${randomBytes(2).toString("hex")}`;
const wsA = `http-a-${suffix}`;
const wsB = `http-b-${suffix}`;
const tenantA = randomUUID();
const tenantB = randomUUID();
const idA = randomUUID();
const idB = randomUUID();
const loginA = `http-a-${suffix}`;
const loginB = `http-b-${suffix}`;
const password = "Password12345";
const leadA = `LD-HTA-${suffix}`;
const leadB = `LD-HTB-${suffix}`;
const leadB2 = `LD-HTB2-${suffix}`;
const sentinelNameA = `Сентиinel Tenant A ${suffix}`;

const saltOf = () => randomBytes(16).toString("hex");
const hashSecret = (secret, salt) => scryptSync(secret, salt, 32).toString("hex");
const hashApiKey = (key) => createHash("sha256").update(key).digest("hex");

const mkUser = (id, login) => {
  const passSalt = saltOf();
  return { id, login, passHash: hashSecret(password, passSalt), passSalt, role: "admin", createdAt: Date.now() };
};
const mkKey = (id, userId, workspaceId) => {
  const secret = `aiws_${randomBytes(16).toString("hex")}`;
  return { entry: { id, name: `http-tenant-http ${id}`, userId, keyHash: hashApiKey(secret), prefix: secret.slice(0, 9), createdAt: Date.now(), enabled: true, ...(workspaceId ? { workspaceId } : {}) }, secret };
};

const userA = mkUser(idA, loginA);
const userB = mkUser(idB, loginB);
const keyA = mkKey("http-key-a", idA, wsA);
const keyB = mkKey("http-key-b", idB, wsB);
const keyDefault = mkKey("http-key-default", idA, "default");
const keyNoWs = mkKey("http-key-nows", idA, null);
const keyRebound = mkKey("http-key-rebound", idA, wsB);
const keyOrphan = mkKey("http-key-orphan", "http-missing-owner", wsB);

const { Client } = createRequire(import.meta.url)("pg");

async function sql(text, values) {
  if (!TEST_DB_URL) throw new Error("tenant-http safety: isolated database was not established");
  const client = new Client({ connectionString: TEST_DB_URL });
  await client.connect();
  try {
    return await client.query(text, values);
  } finally {
    await client.end();
  }
}

async function withTenantHttpDatabaseUnavailable(run) {
  if (!disposableDbName) throw new Error("tenant-http safety: no isolated database for outage simulation");
  const adminClient = new Client({ connectionString: ADMIN_DB_URL });
  await adminClient.connect();
  let connectionsDisabled = false;
  try {
    await adminClient.query("ALTER DATABASE " + quoteTenantHttpDatabaseIdentifier(disposableDbName) + " WITH ALLOW_CONNECTIONS false");
    connectionsDisabled = true;
    await adminClient.query(
      "SELECT pg_terminate_backend(pid, 5000) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()",
      [disposableDbName]
    );
    return await run();
  } finally {
    try {
      if (connectionsDisabled) {
        await adminClient.query("ALTER DATABASE " + quoteTenantHttpDatabaseIdentifier(disposableDbName) + " WITH ALLOW_CONNECTIONS true");
      }
    } finally {
      await adminClient.end();
    }
  }
}

const report = { kind: "core-tenant-http-acceptance", startedAt: new Date().toISOString(), db: null, disposableDatabase: null, wsA, wsB, tenantA, tenantB, checks: [] };
let failures = 0;
const check = (name, ok, detail) => {
  report.checks.push({ name, ok: !!ok, ...(detail ? { detail: String(detail).slice(0, 300) } : {}) });
  if (!ok) failures += 1;
  console.log(`${ok ? "  ok   " : "  FAIL "}${name}${!ok && detail ? " — " + detail : ""}`);
};

const base = `http://127.0.0.1:${PORT}`;
const storageDiagnostics = async () => {
  try {
    const response = await fetch(base + "/api/health");
    const health = response.ok ? await response.json() : null;
    return { health: health?.storage ?? null, pgWriteErrors: serverStorageDiagnostics() };
  } catch {
    return { health: null, pgWriteErrors: serverStorageDiagnostics() };
  }
};

const json = (method, url, body, headers = {}) => {
  const init = { method, headers: { ...(body !== undefined ? { "content-type": "application/json" } : {}), ...headers } };
  if (body !== undefined) init.body = JSON.stringify(body);
  return fetch(base + url, init);
};
const cookieOf = (res) => {
  const raw = res.headers.get("set-cookie") || "";
  const m = /aiws_session=([^;]+)/.exec(raw);
  return m ? `aiws_session=${m[1]}` : null;
};

/* --------------------------------------------------------------- фаза 0: схема и фикстуры БД */

let server = null;
let consumerServer = null;
try {
  /* Validate the ephemeral GitHub service identity before any writes, then use a new empty database. */
  const adminClient = new Client({ connectionString: ADMIN_DB_URL });
  try {
    await adminClient.connect();
    const adminIdentity = await adminClient.query(TENANT_HTTP_DATABASE_IDENTITY_SQL);
    assertDisposableTenantHttpDatabaseIdentity(adminIdentity.rows[0], "aiws", Date.now(), Number(process.env.TENANT_HTTP_EXPECTED_PG));
    const candidateDatabase = createTenantHttpDatabaseName(process.pid, randomUUID());
    await adminClient.query("CREATE DATABASE " + quoteTenantHttpDatabaseIdentifier(candidateDatabase) + " OWNER postgres TEMPLATE template0");
    disposableDbName = candidateDatabase;
    TEST_DB_URL = tenantHttpDatabaseUrl(ADMIN_DB_URL, disposableDbName);
    process.env.DATABASE_URL = TEST_DB_URL;
    process.env.TEST_DATABASE_URL = TEST_DB_URL;
    report.db = redactTenantHttpDatabaseUrl(TEST_DB_URL);
    report.disposableDatabase = disposableDbName;
    const isolatedClient = new Client({ connectionString: TEST_DB_URL });
    try {
      await isolatedClient.connect();
      const isolatedIdentity = await isolatedClient.query(TENANT_HTTP_DATABASE_IDENTITY_SQL);
      const identity = assertDisposableTenantHttpDatabaseIdentity(isolatedIdentity.rows[0], disposableDbName, Date.now(), Number(process.env.TENANT_HTTP_EXPECTED_PG));
      report.postgres = identity.major;
      console.log("tenant-http safety: verified fresh PostgreSQL " + identity.major + " database " + disposableDbName);
    } finally { await isolatedClient.end(); }
  } finally { await adminClient.end(); }

  /* Фаза −1 (разогрев схемы на отдельной пустой БД): все таблицы — базовые и saas_* — создаёт приложение
     идемпотентной миграцией migratePostgres при первом старте postgres-драйвера (store.whenReady,
     см. web/lib/server/storage/pg-migrations.ts). Раньше TRUNCATE ниже выполнялся до старта сервера
     и падал на чистой БД hosted-раннера («relation ... does not exist»): сервис-контейнер job'а
     стартует с пустой базой aiws. Поэтому: один раз поднимаем сервер, дожидаемся появления таблиц
     в каталоге PG (заодно дёргаем data-эндпоинт, чтобы ленивая инициализация store точно
     стартовала), останавливаем процесс — и только затем готовим фикстуры. На уже
     схематизированной БД разогрев безвреден: миграция идемпотентна. */
  server = await startServer();
  await waitReady("/api/health");
  let warmedUp = false;
  for (let i = 0; i < 90 && !warmedUp; i += 1) {
    try {
      await fetch(`${base}/api/collections/leads`).then((r) => r.arrayBuffer()).catch(() => { /* тело ответа не важно */ });
    } catch { /* пробуждение конвейера запросов — статус не важен */ }
    const cat = await sql("SELECT to_regclass('public.saas_tenant_memberships') AS memberships, to_regclass('public.workspace_kv') AS kv, to_regclass('public.search_docs') AS search");
    warmedUp = !!(cat.rows[0] && cat.rows[0].memberships && cat.rows[0].kv && cat.rows[0].search);
    if (!warmedUp) await new Promise((r) => setTimeout(r, 1000));
  }
  stopServer(server);
  server = null;
  await new Promise((r) => setTimeout(r, 1500));
  check("разогрев: схема PostgreSQL создана миграциями приложения (saas_ и базовые таблицы на месте)", warmedUp);

  // No TRUNCATE: this database was created uniquely from template0 and verified empty.
  await sql("INSERT INTO workspaces (id, name, slug) VALUES ($1, 'HTTP Tenant A', $1), ($2, 'HTTP Tenant B', $2)", [wsA, wsB]);
  await sql("INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'admin'), ($3, $4, 'admin')", [wsA, idA, wsB, idB]);
  await sql("INSERT INTO saas_tenants (id, name, status) VALUES ($1, 'HTTP acceptance Tenant A', 'active'), ($2, 'HTTP acceptance Tenant B', 'active')", [tenantA, tenantB]);
  await sql("INSERT INTO saas_tenant_workspaces (workspace_id, tenant_id, mapping_state, approved_at, approved_by) VALUES ($1, $2, 'approved', now(), 'http-tenant-acceptance'), ($3, $4, 'approved', now(), 'http-tenant-acceptance')", [wsA, tenantA, wsB, tenantB]);
  await sql("INSERT INTO saas_tenant_memberships (tenant_id, user_id, role, status) VALUES ($1, $2, 'tenant_admin', 'active'), ($3, $4, 'tenant_admin', 'active')", [tenantA, idA, tenantB, idB]);

  /* CredentialsFile имеет envelope version/credentials; auth — отдельный вложенный блок.
     Все синтетические пользователи и API-ключи должны находиться внутри auth, иначе
     credentialsFileSchema отклонит файл, readAuthBlock() вернёт null и HTTP-тест продолжит
     работу без сессий (ложные каскадные отказы и запись в default-пул). */
  const credentialsFixture = {
    version: 1,
    credentials: {},
    auth: {
      users: [userA, userB],
      sessions: [],
      fails: [],
      apiKeys: [keyA.entry, keyB.entry, keyDefault.entry, keyNoWs.entry, keyRebound.entry, keyOrphan.entry],
      audit: []
    }
  };
  writeFileSync(path.join(dataDir, "secrets.json"), JSON.stringify(credentialsFixture), { mode: 0o600 });

  server = await startServer();
  await waitReady("/api/health");

  /* ------------------------------------------------------------- фаза 1: вход и привязка Workspace */

  const loginAres = await json("POST", "/api/auth/login", { login: loginA, password });
  const cookieA = cookieOf(loginAres);
  const loginABody = await loginAres.clone().json();
  check("вход Tenant A по логину/паролю даёт сессию (200 + aiws_session)", loginAres.status === 200 && !!cookieA && loginABody.ok === true,
    `status=${loginAres.status}, body.ok=${loginABody.ok === true}, sessionCookie=${!!cookieA}`);

  const loginBres = await json("POST", "/api/auth/login", { login: loginB, password });
  const cookieB = cookieOf(loginBres);
  const loginBBody = await loginBres.clone().json();
  check("вход Tenant B по логину/паролю даёт сессию (200 + aiws_session)", loginBres.status === 200 && !!cookieB && loginBBody.ok === true,
    `status=${loginBres.status}, body.ok=${loginBBody.ok === true}, sessionCookie=${!!cookieB}`);

  const unauth = await json("GET", "/api/collections/leads");
  check("без сессии доступ к данным — 401", unauth.status === 401, `status=${unauth.status}`);

  const noWs = await json("GET", "/api/collections/leads", undefined, { cookie: cookieA });
  check("сессия без активного Workspace — 403 (fail-closed, а не default-пул)", noWs.status === 403, `status=${noWs.status}`);

  const switchA = await json("POST", "/api/workspaces/switch", { workspaceId: wsA }, { cookie: cookieA });
  const switchB = await json("POST", "/api/workspaces/switch", { workspaceId: wsB }, { cookie: cookieB });
  const switchABody = await switchA.clone().json();
  const switchBBody = await switchB.clone().json();
  check("переключение A → свой Workspace (200, activeWorkspaceId=A)",
    switchA.status === 200 && switchABody.ok === true && switchABody.activeWorkspaceId === wsA,
    `status=${switchA.status}, body.ok=${switchABody.ok === true}, activeWorkspaceId=${switchABody.activeWorkspaceId}`);
  check("переключение B → свой Workspace (200, activeWorkspaceId=B)",
    switchB.status === 200 && switchBBody.ok === true && switchBBody.activeWorkspaceId === wsB,
    `status=${switchB.status}, body.ok=${switchBBody.ok === true}, activeWorkspaceId=${switchBBody.activeWorkspaceId}`);

  /* Дождаться готовности хранилища: миграции PostgreSQL идут асинхронно при старте, и до готовности данные отвечают 503. */
  const awaitStoreReady = async () => {
    for (let i = 0; i < 30; i += 1) {
      const probe = await json("GET", "/api/collections/leads", undefined, { cookie: cookieA });
      if (probe.status !== 503) return true;
      await new Promise((r) => setTimeout(r, 1000));
    }
    return false;
  };
  check("хранилище PostgreSQL инициализировано (503 закончились)", await awaitStoreReady());

  const keyListA = await json("GET", "/api/api-keys", undefined, { cookie: cookieA });
  const keyListABody = await keyListA.json().catch(() => ({}));
  const keyListAIds = Array.isArray(keyListABody.items) ? keyListABody.items.map((item) => item.id) : [];
  check("API-key inventory A contains only keys with active Tenant A owner membership",
    keyListA.status === 200 && keyListAIds.length === 1 && keyListAIds[0] === keyA.entry.id,
    "status=" + keyListA.status + ", ids=" + keyListAIds.join(","));

  const keyListB = await json("GET", "/api/api-keys", undefined, { cookie: cookieB });
  const keyListBBody = await keyListB.json().catch(() => ({}));
  const keyListBIds = Array.isArray(keyListBBody.items) ? keyListBBody.items.map((item) => item.id) : [];
  check("API-key inventory B hides rebound A-owner and orphan keys",
    keyListB.status === 200 && keyListBIds.length === 1 && keyListBIds[0] === keyB.entry.id &&
      !JSON.stringify(keyListBBody).includes(loginA),
    "status=" + keyListB.status + ", ids=" + keyListBIds.join(","));

  const membershipOutage = await withTenantHttpDatabaseUnavailable(async () => ({
    session: await json("GET", "/api/collections/leads", undefined, { cookie: cookieA }),
    apiKey: await json("GET", "/api/v1/leads", undefined, { "x-api-key": keyA.secret })
  }));
  check("session authorization fails closed with 503 while Tenant membership PostgreSQL is unavailable",
    membershipOutage.session.status === 503, "status=" + membershipOutage.session.status);
  check("API-key authorization fails closed with 503 while Tenant membership PostgreSQL is unavailable",
    membershipOutage.apiKey.status === 503, "status=" + membershipOutage.apiKey.status);

  const restoredStore = await awaitStoreReady();
  check("Tenant PostgreSQL becomes ready after connection availability is restored", restoredStore);
  const restoredSession = await json("GET", "/api/collections/leads", undefined, { cookie: cookieA });
  check("session Tenant request recovers after membership PostgreSQL returns",
    restoredSession.status === 200, "status=" + restoredSession.status);
  const restoredApiKey = await json("GET", "/api/v1/leads", undefined, { "x-api-key": keyA.secret });
  check("API-key Tenant request recovers after membership PostgreSQL returns",
    restoredApiKey.status === 200, "status=" + restoredApiKey.status);

  /* ------------------------------------------------------------- фаза 2: cross-tenant CRUD (AUDIT-008) */

  const createA = await json("POST", "/api/collections/leads", { id: leadA, name: sentinelNameA, channel: "site", stageId: "new", funnelId: "fn-sales", agentId: "ag-sales", value: null, events: [] }, { cookie: cookieA });
  check("A создаёт лида-сентиinel в своём Workspace (201)", createA.status === 201, `status=${createA.status}`);
  const createB = await json("POST", "/api/collections/leads", { id: leadB, name: `Сентиinel Tenant B ${suffix}`, channel: "site", stageId: "new", funnelId: "fn-sales", agentId: "ag-sales", value: null, events: [] }, { cookie: cookieB });
  check("B создаёт лида-сентиinel в своём Workspace (201)", createB.status === 201, `status=${createB.status}`);

  const listA = await json("GET", "/api/collections/leads", undefined, { cookie: cookieA });
  const listAitems = (await listA.json()) || [];
  check("список A содержит только лида A (сентиinel B невидим)", Array.isArray(listAitems) && listAitems.some((l) => l.id === leadA) && !listAitems.some((l) => l.id === leadB));
  const listB = await json("GET", "/api/collections/leads", undefined, { cookie: cookieB });
  const listBitems = (await listB.json()) || [];
  check("список B содержит только лида B (сентиinel A невидим)", Array.isArray(listBitems) && listBitems.some((l) => l.id === leadB) && !listBitems.some((l) => l.id === leadA));

  // API-level search must apply the authenticated Tenant/Workspace scope, not merely
  // filter the UI after global results have already been returned.
  let searchA = { results: [] };
  let searchB = { results: [] };
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const [resA, resB] = await Promise.all([
      json("GET", `/api/search?q=${encodeURIComponent(sentinelNameA)}`, undefined, { cookie: cookieA }),
      json("GET", `/api/search?q=${encodeURIComponent(sentinelNameA)}`, undefined, { cookie: cookieB })
    ]);
    searchA = await resA.json().catch(() => ({ results: [] }));
    searchB = await resB.json().catch(() => ({ results: [] }));
    if ((searchA.results || []).some((hit) => hit.refId === leadA)) break;
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  check("API search A находит собственный sentinel lead A",
    (searchA.results || []).some((hit) => hit.refId === leadA));
  check("API search B не раскрывает sentinel lead A в результатах",
    !(searchB.results || []).some((hit) => hit.refId === leadA));
  const anonymousSearchWithForgedTenant = await json(
    "GET",
    `/api/search?q=${encodeURIComponent(sentinelNameA)}`,
    undefined,
    { "x-workspace": wsA, "x-tenant-id": tenantA }
  );
  check("unauthenticated API search cannot enter a Tenant/default namespace using forged identity headers",
    anonymousSearchWithForgedTenant.status === 401, "status=" + anonymousSearchWithForgedTenant.status);

  const readCross = await json("GET", `/api/collections/leads/${leadA}`, undefined, { cookie: cookieB });
  check("B читает лида A по прямому ID — 404", readCross.status === 404, `status=${readCross.status}`);
  const putCross = await json("PUT", `/api/collections/leads/${leadA}`, { name: "подменённый контент" }, { cookie: cookieB });
  check("B обновляет лида A — 404", putCross.status === 404, `status=${putCross.status}`);
  const delCross = await json("DELETE", `/api/collections/leads/${leadA}`, undefined, { cookie: cookieB });
  check("B удаляет лида A — 404", delCross.status === 404, `status=${delCross.status}`);
  const readAafter = await json("GET", `/api/collections/leads/${leadA}`, undefined, { cookie: cookieA });
  const leadAintact = readAafter.status === 200 && (await readAafter.json()).name === sentinelNameA;
  check("данные A не повреждены попытками B (имя неизменно)", leadAintact, `status=${readAafter.status}`);

  /* Подмена Tenant через body/query/header — контекст берётся из сессии, не из входа. */
  const forgedBody = await json("POST", "/api/collections/leads", { id: leadB2, name: `Второй B с чужим workspaceId ${suffix}`, channel: "site", stageId: "new", funnelId: "fn-sales", agentId: "ag-sales", value: null, events: [], workspaceId: wsA }, { cookie: cookieB });
  const listAafterForge = await json("GET", "/api/collections/leads", undefined, { cookie: cookieA });
  const listAafterForgeItems = (await listAafterForge.json()) || [];
  check("запись B с полем workspaceId=A в теле остаётся в B (A её не видит)", forgedBody.status === 201 && !listAafterForgeItems.some((l) => l.id === leadB2), `status=${forgedBody.status}`);

  const forgedQuery = await json("GET", `/api/collections/leads?workspaceId=${wsA}`, undefined, { cookie: cookieB });
  const forgedQueryItems = (await forgedQuery.json()) || [];
  check("запрос B с ?workspaceId=A в query не раскрывает данные A", !forgedQueryItems.some((l) => l.id === leadA), `status=${forgedQuery.status}`);
  const forgedHeader = await json("GET", "/api/collections/leads", undefined, { cookie: cookieB, "x-workspace": wsA });
  const forgedHeaderItems = (await forgedHeader.json()) || [];
  check("запрос B с заголовком x-workspace=A не раскрывает данные A", !forgedHeaderItems.some((l) => l.id === leadA), `status=${forgedHeader.status}`);

  const switchAttack = await json("POST", "/api/workspaces/switch", { workspaceId: wsB }, { cookie: cookieA });
  const listAafterSwitch = await json("GET", "/api/collections/leads", undefined, { cookie: cookieA });
  const listAafterSwitchItems = (await listAafterSwitch.json()) || [];
  check("A не может переключить сессию на Workspace B (403, данные A остаются)", switchAttack.status === 403 && !listAafterSwitchItems.some((l) => l.id === leadB), `status=${switchAttack.status}`);

  const discovery = await json("GET", "/api/workspaces", undefined, { cookie: cookieA });
  const discoveryBody = (await discovery.json()) || {};
  check("обнаружение Workspace показывает A только свой Workspace", discovery.status === 200 && Array.isArray(discoveryBody.workspaces) && discoveryBody.workspaces.every((w) => w.id === wsA) && discoveryBody.workspaces.length > 0);

  /* ------------------------------------------------------------- фаза 3: v1 API-ключи (AUDIT-009) */

  const v1A = await json("GET", "/api/v1/leads", undefined, { "x-api-key": keyA.secret });
  const v1Aitems = ((await v1A.json()) || {}).items || [];
  check("v1-ключ A видит только лида A", v1A.status === 200 && v1Aitems.some((l) => l.id === leadA) && !v1Aitems.some((l) => l.id === leadB), `status=${v1A.status}`);

  const v1B = await json("GET", "/api/v1/leads", undefined, { "x-api-key": keyB.secret });
  const v1Bitems = ((await v1B.json()) || {}).items || [];
  check("v1-ключ B видит только лида B", v1B.status === 200 && v1Bitems.some((l) => l.id === leadB) && !v1Bitems.some((l) => l.id === leadA), `status=${v1B.status}`);

  const v1Default = await json("GET", "/api/v1/leads", undefined, { "x-api-key": keyDefault.secret });
  check("v1-ключ с workspaceId=default — 403 (общий default-пул запрещён)", v1Default.status === 403, `status=${v1Default.status}`);
  const v1NoWs = await json("GET", "/api/v1/leads", undefined, { "x-api-key": keyNoWs.secret });
  check("v1-ключ без привязки к Workspace — 403", v1NoWs.status === 403, `status=${v1NoWs.status}`);
  const v1Rebound = await json("GET", "/api/v1/leads", undefined, { "x-api-key": keyRebound.secret });
  check("v1-ключ A с привязкой к Workspace B (чужой Tenant) — 403", v1Rebound.status === 403, `status=${v1Rebound.status}`);
  const v1NoKey = await json("GET", "/api/v1/leads");
  check("v1 без ключа — 401", v1NoKey.status === 401, `status=${v1NoKey.status}`);

  const v1Post = await json("POST", "/api/v1/leads", { name: `лид через v1 ${suffix}` }, { "x-api-key": keyA.secret });
  const v1Created = ((await v1Post.json()) || {}).id || "";
  check("v1-ключ A создаёт лида (201) в Workspace A", v1Post.status === 201 && /^LD-\d+$/.test(v1Created), `status=${v1Post.status}`);
  const v1Bafter = await json("GET", "/api/v1/leads", undefined, { "x-api-key": keyB.secret });
  const v1BafterItems = ((await v1Bafter.json()) || {}).items || [];
  check("лид, созданный v1-ключом A, не виден v1-ключу B", !v1BafterItems.some((l) => l.id === v1Created));

  /* ------------------------------------------------------------- фаза 4: вебхуки */

  const hookCreate = await json("POST", "/api/hooks", { name: `HTTP webhook A ${suffix}` }, { cookie: cookieA });
  const hook = (await hookCreate.json()) || {};
  check("A создаёт вебхук (201, id+secret)", hookCreate.status === 201 && /^hook-[0-9a-f]{8}$/.test(hook.id || "") && /^whk_[0-9a-f]{32}$/.test(hook.secret || ""), `status=${hookCreate.status}`);

  const hooksListA = await json("GET", "/api/hooks", undefined, { cookie: cookieA });
  const hooksA = ((await hooksListA.json()) || {}).hooks || [];
  const hooksListB = await json("GET", "/api/hooks", undefined, { cookie: cookieB });
  const hooksB = ((await hooksListB.json()) || {}).hooks || [];
  check("вебхук A виден только A (список B пуст от чужих вебхуков)", hooksA.some((h) => h.id === hook.id) && !hooksB.some((h) => h.id === hook.id));

  const hookWrongSecret = await json("POST", `/api/hook/${hook.id}`, { hello: "world" }, { "x-webhook-secret": "whk_ffffffffffffffffffffffffffffffff" });
  check("публичный приём вебхука с неверным секретом — 401", hookWrongSecret.status === 401, `status=${hookWrongSecret.status}`);
  const hookNoSecret = await json("POST", `/api/hook/${hook.id}`, { hello: "world" });
  check("публичный приём вебхука без секретa — 401", hookNoSecret.status === 401, `status=${hookNoSecret.status}`);
  const hookUnknown = await json("POST", "/api/hook/hook-00000000", { hello: "world" });
  check("публичный приём для неизвестного id — 404", hookUnknown.status === 404, `status=${hookUnknown.status}`);

  /* DESIGN PR #137 stage 34: целевой контракт публичного вебхука — не только отказы.
     Верный секрет (выдан один раз при создании) → 200 {ok:true}; событие hook.received
     публикуется строго в колокольщик Workspace A и не видно Tenant B. */
  const hookOk = await json("POST", `/api/hook/${hook.id}`, { hello: "core-w1", from: "real-http-acceptance" }, { "x-webhook-secret": hook.secret });
  const hookOkBody = (await hookOk.clone().json()) || {};
  check("публичный приём вебхука с верным секретом — 200 {ok:true} (stage 34)", hookOk.status === 200 && hookOkBody.ok === true,
    `status=${hookOk.status}, body=${JSON.stringify(hookOkBody).slice(0, 120)}`);

  const eventsA = await json("GET", "/api/events", undefined, { cookie: cookieA });
  const eventsABody = (await eventsA.clone().json()) || {};
  const hookSeenInA = Array.isArray(eventsABody.notifications) &&
    eventsABody.notifications.some((n) => n.type === "hook.received" && String(n.text ?? "").includes(hook.name));
  check("событие hook.received опубликовано в колокольчике Workspace A (stage 34)", eventsA.status === 200 && hookSeenInA,
    `status=${eventsA.status}`);
  const eventsB = await json("GET", "/api/events", undefined, { cookie: cookieB });
  const eventsBBody = (await eventsB.clone().json()) || {};
  const hookLeakedToB = Array.isArray(eventsBBody.notifications) &&
    eventsBBody.notifications.some((n) => n.type === "hook.received" && String(n.text ?? "").includes(hook.name));
  check("событие вебхука A не попадает в колокольчик Workspace B (stage 34)", !hookLeakedToB, `status=${eventsB.status}`);

  /* ------------------------------------------------------------- фаза 4c: pay / book / rate / widget public-route Tenant boundary */

  const bookPageA = await fetch(`${base}/book/${wsA}`);
  const bookPageAHtml = await bookPageA.text();
  check("публичная страница /book/<slug> разрешается по активному Tenant mapping A",
    bookPageA.status === 200 && bookPageAHtml.includes("HTTP Tenant A"),
    "status=" + bookPageA.status);
  const bookSlotsA = await json("GET", `/api/book/${wsA}?workspaceId=${wsB}`, undefined, {
    "x-workspace": wsB, "x-tenant-id": tenantB
  });
  const bookSlotsBody = await bookSlotsA.json().catch(() => ({}));
  check("GET /api/book A игнорирует forged Workspace/Tenant query и headers",
    bookSlotsA.status === 200 && bookSlotsBody.workspace === "HTTP Tenant A",
    "status=" + bookSlotsA.status + ", workspace=" + bookSlotsBody.workspace);

  const bookingDateObj = new Date(Date.now() + 36 * 60 * 60 * 1000);
  const bookingDate = `${bookingDateObj.getFullYear()}-${String(bookingDateObj.getMonth() + 1).padStart(2, "0")}-${String(bookingDateObj.getDate()).padStart(2, "0")}`;
  const bookingName = `Public booking Tenant A ${suffix}`;
  const bookingPost = await json("POST", `/api/book/${wsA}?workspaceId=${wsB}`, {
    date: bookingDate, time: "10:00", name: bookingName, contact: "booking-a@example.invalid",
    workspaceId: wsB, tenantId: tenantB
  }, { "x-workspace": wsB, "x-tenant-id": tenantB });
  const bookingBody = await bookingPost.json().catch(() => ({}));
  check("POST /api/book A сохраняет бронь при подмене Tenant/Workspace в body/query/headers",
    bookingPost.status === 200 && bookingBody.ok === true && typeof bookingBody.leadId === "string",
    "status=" + bookingPost.status + ", body=" + JSON.stringify(bookingBody).slice(0, 180));
  const bookingLeadsA = await json("GET", "/api/collections/leads", undefined, { cookie: cookieA });
  const bookingLeadsAItems = await bookingLeadsA.json().catch(() => []);
  const bookingLeadsB = await json("GET", "/api/collections/leads", undefined, { cookie: cookieB });
  const bookingLeadsBItems = await bookingLeadsB.json().catch(() => []);
  check("результат публичной брони существует только в Workspace A",
    Array.isArray(bookingLeadsAItems) && bookingLeadsAItems.some((lead) => lead.id === bookingBody.leadId) &&
      Array.isArray(bookingLeadsBItems) && !bookingLeadsBItems.some((lead) => lead.id === bookingBody.leadId));

  const invoiceCreate = await json("POST", "/api/billing/invoices", {
    amountRub: 2345, purpose: `Public pay Tenant A ${suffix}`
  }, { cookie: cookieA });
  const invoiceA = await invoiceCreate.json().catch(() => ({}));
  const payTokenA = typeof invoiceA.payToken === "string" ? invoiceA.payToken : "x".repeat(43);
  check("Tenant A invoice receives a durable public pay token",
    invoiceCreate.status === 201 && /^[A-Za-z0-9_-]{43}$/.test(payTokenA),
    "status=" + invoiceCreate.status);
  const payPageA = await fetch(`${base}/pay/${payTokenA}?workspaceId=${wsB}`, {
    headers: { "x-workspace": wsB, "x-tenant-id": tenantB }
  });
  const payPageAHtml = await payPageA.text();
  check("GET /pay/<token A> displays A invoice despite forged Tenant/Workspace query and headers",
    payPageA.status === 200 && payPageAHtml.includes(`Public pay Tenant A ${suffix}`),
    "status=" + payPageA.status);
  const payInternalId = await fetch(`${base}/pay/${encodeURIComponent(String(invoiceA.id ?? "inv-invalid"))}`);
  const payInternalHtml = await payInternalId.text();
  check("legacy internal invoice ID is not accepted as a public /pay token",
    payInternalId.status === 200 && payInternalHtml.includes("Счёт не найден"));
  const claimA = await json("POST", "/api/billing/claim", {
    id: payTokenA, workspaceId: wsB, tenantId: tenantB
  }, { "x-workspace": wsB, "x-tenant-id": tenantB });
  const claimABody = await claimA.json().catch(() => ({}));
  const claimReplayA = await json("POST", "/api/billing/claim", {
    id: payTokenA, workspaceId: wsB, tenantId: tenantB
  }, { "x-workspace": wsB, "x-tenant-id": tenantB });
  check("public payment claim mutates only token owner A and remains idempotent on replay",
    claimA.status === 200 && claimABody.status === "claimed" && claimReplayA.status === 200,
    "claim=" + claimA.status + ", replay=" + claimReplayA.status);
  const invoicesAAfterClaim = await json("GET", "/api/billing/invoices", undefined, { cookie: cookieA });
  const invoicesAItems = (await invoicesAAfterClaim.json().catch(() => ({}))).items || [];
  const invoicesBAfterClaim = await json("GET", "/api/billing/invoices", undefined, { cookie: cookieB });
  const invoicesBItems = (await invoicesBAfterClaim.json().catch(() => ({}))).items || [];
  check("payment claim status is persisted in A and invoice is invisible to B",
    invoicesAItems.some((invoice) => invoice.id === invoiceA.id && invoice.status === "claimed") &&
      !invoicesBItems.some((invoice) => invoice.id === invoiceA.id));

  const widgetConfigA = await json("PUT", "/api/widget/config", {
    generateToken: true, enabled: true, title: `Widget A ${suffix}`,
    greeting: `Welcome Tenant A ${suffix}`, domains: []
  }, { cookie: cookieA });
  const widgetA = await widgetConfigA.json().catch(() => ({}));
  const widgetTokenA = typeof widgetA.token === "string" ? widgetA.token : "wgt-invalid-token";
  check("Tenant A widget config creates and maps a public token",
    widgetConfigA.status === 200 && /^wgt-[a-f0-9]{24}$/.test(widgetTokenA),
    "status=" + widgetConfigA.status);
  const widgetPageA = await fetch(`${base}/widget/${widgetTokenA}`);
  check("GET /widget/<token A> resolves the owning Tenant Workspace", widgetPageA.status === 200,
    "status=" + widgetPageA.status);
  const widgetPublicConfig = await json("GET", `/api/widget/${widgetTokenA}/config?workspaceId=${wsB}`, undefined, {
    "x-workspace": wsB, "x-tenant-id": tenantB
  });
  const widgetPublicConfigBody = await widgetPublicConfig.json().catch(() => ({}));
  check("public widget config resolves token owner A, not forged Workspace B",
    widgetPublicConfig.status === 200 && widgetPublicConfigBody.title === `Widget A ${suffix}` &&
      widgetPublicConfigBody.greeting === `Welcome Tenant A ${suffix}`,
    "status=" + widgetPublicConfig.status);
  const invalidWidgetConfig = await json("GET", "/api/widget/wgt-000000000000000000000000/config");
  check("unknown public widget token is rejected with 404", invalidWidgetConfig.status === 404,
    "status=" + invalidWidgetConfig.status);

  const widgetSession1 = `widget-a1-${suffix}`;
  const widgetMessage1 = await json("POST", `/api/widget/${widgetTokenA}/messages?workspaceId=${wsB}`, {
    sessionId: widgetSession1, text: `Widget A visitor ${suffix}`, visitorName: `Widget visitor A ${suffix}`,
    workspaceId: wsB, tenantId: tenantB
  }, { "idempotency-key": `widget-acceptance-a1-${suffix}`, "x-workspace": wsB, "x-tenant-id": tenantB });
  const widgetMessage1Body = await widgetMessage1.json().catch(() => ({}));
  check("widget message with forged Tenant/Workspace data is processed under token owner A",
    widgetMessage1.status === 200 && widgetMessage1Body.ok === true && typeof widgetMessage1Body.conversationId === "string",
    "status=" + widgetMessage1.status);
  const widgetLeadA = await json("GET", "/api/collections/leads", undefined, { cookie: cookieA });
  const widgetLeadAItems = await widgetLeadA.json().catch(() => []);
  const widgetLeadB = await json("GET", "/api/collections/leads", undefined, { cookie: cookieB });
  const widgetLeadBItems = await widgetLeadB.json().catch(() => []);
  check("widget-created lead is stored only in Tenant A",
    Array.isArray(widgetLeadAItems) && widgetLeadAItems.some((lead) => lead.name === `Widget visitor A ${suffix}`) &&
      Array.isArray(widgetLeadBItems) && !widgetLeadBItems.some((lead) => lead.name === `Widget visitor A ${suffix}`));

  let searchAResponse = await json("GET", `/api/search?q=${encodeURIComponent(`Widget visitor A ${suffix}`)}&type=lead&limit=10`, undefined, { cookie: cookieA });
  let searchABody = await searchAResponse.json().catch(() => ({ results: [] }));
  for (let attempt = 0; attempt < 30 && !(searchABody.results || []).some((item) => item.title === `Widget visitor A ${suffix}`); attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    searchAResponse = await json("GET", `/api/search?q=${encodeURIComponent(`Widget visitor A ${suffix}`)}&type=lead&limit=10`, undefined, { cookie: cookieA });
    searchABody = await searchAResponse.json().catch(() => ({ results: [] }));
  }
  const searchBResponse = await json("GET", `/api/search?q=${encodeURIComponent(`Widget visitor A ${suffix}`)}&type=lead&limit=10`, undefined, { cookie: cookieB });
  const searchBBody = await searchBResponse.json().catch(() => ({ results: [] }));
  check("public search returns Tenant A document only inside A; B sees no result, snippet or metadata side-channel",
    searchAResponse.status === 200 && (searchABody.results || []).some((item) => item.title === `Widget visitor A ${suffix}`) &&
      searchBResponse.status === 200 && (searchBBody.results || []).length === 0 &&
      !(searchBBody.results || []).some((item) =>
        item.refId === bookingBody.leadId ||
        item.title === `Widget visitor A ${suffix}` ||
        String(item.snippet ?? "").includes(`Widget visitor A ${suffix}`)) &&
      !("total" in searchBBody) && !("count" in searchBBody) &&
      !("facets" in searchBBody) && !("metadata" in searchBBody),
    "A=" + (searchABody.results || []).length + ", B=" + (searchBBody.results || []).length);
  const [parallelSearchA, parallelSearchB] = await Promise.all([
    json("GET", `/api/search?q=${encodeURIComponent(`Widget visitor A ${suffix}`)}&type=lead&limit=1`, undefined, { cookie: cookieA }),
    json("GET", `/api/search?q=${encodeURIComponent(`Widget visitor A ${suffix}`)}&type=lead&limit=1`, undefined, { cookie: cookieB })
  ]);
  const [parallelSearchABody, parallelSearchBBody] = await Promise.all([
    parallelSearchA.json().catch(() => ({ results: [] })),
    parallelSearchB.json().catch(() => ({ results: [] }))
  ]);
  check("parallel A/B search preserves async Tenant context and applies type/limit filters",
    parallelSearchA.status === 200 && parallelSearchB.status === 200 &&
      (parallelSearchABody.results || []).length <= 1 &&
      (parallelSearchABody.results || []).some((item) => item.title === `Widget visitor A ${suffix}`) &&
      (parallelSearchBBody.results || []).length === 0);
  const invalidSearchType = await json("GET", "/api/search?q=widget&type=tenant-secret", undefined, { cookie: cookieA });
  check("search rejects unknown entity filters without returning index metadata", invalidSearchType.status === 400,
    "status=" + invalidSearchType.status);
  const directLeadFromB = await json("GET", `/api/collections/leads/${bookingBody.leadId}`, undefined, { cookie: cookieB });
  check("direct foreign lead ID remains unavailable through public collection API (404)", directLeadFromB.status === 404,
    "status=" + directLeadFromB.status);

  const closeWidget1 = await json("PUT", `/api/collections/conversations/${widgetMessage1Body.conversationId}`, {
    status: "Обработано"
  }, { cookie: cookieA });
  check("closing Tenant A widget conversation creates its CSAT request", closeWidget1.status === 200,
    "status=" + closeWidget1.status);
  let rateMapping = { rows: [] };
  for (let attempt = 0; attempt < 30 && rateMapping.rows.length === 0; attempt += 1) {
    rateMapping = await sql(
      "SELECT key FROM workspace_kv WHERE workspace_id='default' AND key LIKE 'aiws-route:rate:%' AND value #>> '{}' = $1 ORDER BY updated_at DESC LIMIT 1",
      [wsA]
    );
    if (rateMapping.rows.length === 0) await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const rateTokenA = rateMapping.rows[0]?.key ? String(rateMapping.rows[0].key).slice("aiws-route:rate:".length) : "";
  check("CSAT rate token is durably mapped to Tenant A Workspace", /^rt-[a-f0-9]{24}$/.test(rateTokenA));

  const ratePageA = await fetch(`${base}/rate/${rateTokenA}?workspaceId=${wsB}`, {
    headers: { "x-workspace": wsB, "x-tenant-id": tenantB }
  });
  const ratePageAHtml = await ratePageA.text();
  check("GET /rate/<token A> renders the real public page from approved Tenant A mapping despite forged Tenant B headers",
    ratePageA.status === 200 && ratePageAHtml.includes("Оценка качества"),
    "status=" + ratePageA.status);
  const unknownRatePage = await fetch(`${base}/rate/rt-000000000000000000000000`);
  check("GET /rate/<unknown token> returns 404 instead of rendering a default/global page",
    unknownRatePage.status === 404, "status=" + unknownRatePage.status);

  await sql("UPDATE saas_tenant_workspaces SET mapping_state='pending_review', approved_at=NULL, approved_by=NULL WHERE tenant_id=$1", [tenantA]);
  const revokedRatePage = await fetch(`${base}/rate/${rateTokenA}`);
  check("GET /rate/<token A> fails closed after Tenant A mapping revocation",
    revokedRatePage.status === 404, "status=" + revokedRatePage.status);
  await sql("UPDATE saas_tenant_workspaces SET mapping_state='approved', approved_at=now(), approved_by='http-tenant-acceptance' WHERE tenant_id=$1", [tenantA]);

  const rateStateA = await json("GET", `/api/rate/${rateTokenA}?workspaceId=${wsB}`, undefined, {
    "x-workspace": wsB, "x-tenant-id": tenantB
  });
  const rateStateABody = await rateStateA.json().catch(() => ({}));
  check("GET /api/rate token returns only minimal CSAT data from mapped Tenant A",
    rateStateA.status === 200 && rateStateABody.contactName === `Widget visitor A ${suffix}` &&
      !JSON.stringify(rateStateABody).includes(`Widget A visitor ${suffix}`),
    "status=" + rateStateA.status);
  const rateSubmitA = await json("POST", `/api/rate/${rateTokenA}`, {
    score: 5, comment: "A-only rating", workspaceId: wsB, tenantId: tenantB
  }, { "x-workspace": wsB, "x-tenant-id": tenantB });
  const rateReplayA = await json("POST", `/api/rate/${rateTokenA}`, {
    score: 4, workspaceId: wsB, tenantId: tenantB
  }, { "x-workspace": wsB, "x-tenant-id": tenantB });
  const rateAfterA = await json("GET", `/api/rate/${rateTokenA}`);
  const rateAfterABody = await rateAfterA.json().catch(() => ({}));
  check("public /rate mutation is bound to Tenant A and replay is rejected",
    rateSubmitA.status === 200 && rateReplayA.status === 409 && rateAfterABody.score === 5,
    "submit=" + rateSubmitA.status + ", replay=" + rateReplayA.status);

  const widgetSession2 = `widget-a2-${suffix}`;
  const widgetMessage2 = await json("POST", `/api/widget/${widgetTokenA}/messages`, {
    sessionId: widgetSession2, text: `Second widget session ${suffix}`, visitorName: `Second visitor A ${suffix}`
  }, { "idempotency-key": `widget-acceptance-a2-${suffix}` });
  const widgetMessage2Body = await widgetMessage2.json().catch(() => ({}));
  const closeWidget2 = await json("PUT", `/api/collections/conversations/${widgetMessage2Body.conversationId}`, {
    status: "Обработано"
  }, { cookie: cookieA });
  let secondRateMapping = { rows: [] };
  for (let attempt = 0; attempt < 30 && secondRateMapping.rows.length === 0; attempt += 1) {
    secondRateMapping = await sql(
      "SELECT key FROM workspace_kv WHERE workspace_id='default' AND key LIKE 'aiws-route:rate:%' AND value #>> '{}' = $1 AND key <> $2 LIMIT 1",
      [wsA, "aiws-route:rate:" + rateTokenA]
    );
    if (secondRateMapping.rows.length === 0) await new Promise((resolve) => setTimeout(resolve, 100));
  }
  check("second widget CSAT request is durably registered before rating mutation", secondRateMapping.rows.length === 1);
  const widgetRateA = await json("POST", `/api/widget/${widgetTokenA}/rate?workspaceId=${wsB}`, {
    sessionId: widgetSession2, score: 4, comment: "widget rating A", workspaceId: wsB, tenantId: tenantB
  }, { "x-workspace": wsB, "x-tenant-id": tenantB });
  const widgetRatingStateA = await json("GET", `/api/widget/${widgetTokenA}/messages?sessionId=${encodeURIComponent(widgetSession2)}`);
  const widgetRatingStateABody = await widgetRatingStateA.json().catch(() => ({}));
  check("public widget rating mutation retains Tenant A context and stores score only in A",
    widgetMessage2.status === 200 && closeWidget2.status === 200 && widgetRateA.status === 200 &&
      widgetRatingStateABody.rating?.score === 4,
    "message=" + widgetMessage2.status + ", close=" + closeWidget2.status + ", rate=" + widgetRateA.status);

  await sql("UPDATE saas_tenants SET status='suspended' WHERE id=$1", [tenantA]);
  const suspendedWidget = await json("GET", `/api/widget/${widgetTokenA}/config`);
  check("suspended Tenant public widget token fails closed (404)", suspendedWidget.status === 404,
    "status=" + suspendedWidget.status);
  await sql("UPDATE saas_tenants SET status='active' WHERE id=$1", [tenantA]);
  await sql("UPDATE saas_tenant_workspaces SET mapping_state='pending_review', approved_at=NULL, approved_by=NULL WHERE tenant_id=$1", [tenantA]);
  const revokedRate = await json("GET", `/api/rate/${rateTokenA}`);
  const revokedWidgetRate = await json("POST", `/api/widget/${widgetTokenA}/rate`, {
    sessionId: widgetSession2, score: 2
  });
  check("revoked/pending-review public rate mapping fails closed (404)", revokedRate.status === 404,
    "status=" + revokedRate.status);
  check("revoked/pending-review widget token cannot submit a CSAT mutation (404)", revokedWidgetRate.status === 404,
    "status=" + revokedWidgetRate.status);
  await sql("UPDATE saas_tenant_workspaces SET mapping_state='approved', approved_at=now(), approved_by='http-tenant-acceptance' WHERE tenant_id=$1", [tenantA]);

  /* ------------------------------------------------------------- фаза 4d: real HTTP webhook/export consumers */

  const receiverRequests = [];
  const receiverAccepted = [];
  const receiverAttempts = new Map();
  const receiverDedup = new Set();
  let releaseRevokedEvent;
  let resolveRevokedEventArrived;
  const revokedEventGate = new Promise((resolve) => { releaseRevokedEvent = resolve; });
  const revokedEventArrived = new Promise((resolve) => { resolveRevokedEventArrived = resolve; });
  let releaseRevokedCrmResponse;
  let resolveRevokedCrmArrived;
  const revokedCrmGate = new Promise((resolve) => { releaseRevokedCrmResponse = resolve; });
  const revokedCrmArrived = new Promise((resolve) => { resolveRevokedCrmArrived = resolve; });
  const verifyReceiverSignature = (secret, rawBody, headers) => {
    const timestamp = String(headers["x-aiws-timestamp"] ?? "");
    const signature = String(headers["x-aiws-signature"] ?? "");
    if (!secret || !timestamp || !signature) return false;
    const expected = "sha256=" + createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex");
    return signature === expected;
  };
  consumerServer = createServer((req, res) => {
    let rawBody = "";
    req.setEncoding("utf8");
    req.on("data", (chunk) => { rawBody += chunk; });
    req.on("end", async () => {
      const pathname = new URL(req.url || "/", "http://127.0.0.1").pathname;
      let parsedBody = {};
      try { parsedBody = JSON.parse(rawBody || "{}"); } catch { /* malformed consumer payload remains visible in evidence */ }
      const idempotencyKey = String(req.headers["idempotency-key"] ?? "");
      const attemptKey = `${pathname}:${idempotencyKey || receiverRequests.length + 1}`;
      const attempt = (receiverAttempts.get(attemptKey) ?? 0) + 1;
      receiverAttempts.set(attemptKey, attempt);
      const secret =
        pathname === "/events-a" || pathname === "/events-revoke" ? "event-secret-a" :
        pathname === "/events-b" ? "event-secret-b" :
        pathname === "/export-a" ? "export-secret-a" :
        pathname === "/export-b" ? "export-secret-b" : "";
      const record = {
        path: pathname, attempt, idempotencyKey, rawBody, body: parsedBody,
        exportSecret: String(req.headers["x-export-secret"] ?? ""),
        eventIdHeader: String(req.headers["x-aiws-event-id"] ?? ""),
        validSignature: secret ? verifyReceiverSignature(secret, rawBody, req.headers) : true
      };
      receiverRequests.push(record);

      if (pathname === "/events-revoke" && attempt === 1) {
        resolveRevokedEventArrived(true);
        // Return a retryable failure immediately. The next attempt is scheduled durably;
        // the acceptance test revokes the mapping during backoff, before that retry is due.
        res.statusCode = 503;
        res.end("retry after mapping revocation");
        return;
      }
      if (pathname === "/crm-revoke/crm.contact.add") {
        resolveRevokedCrmArrived(true);
        await revokedCrmGate;
        res.statusCode = 200;
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({ result: 5101 }));
        return;
      }
      if (pathname.startsWith("/crm-revoke/")) {
        const method = pathname.split("/").pop();
        const result = method === "crm.contact.add" ? 5101 : method === "crm.lead.add" ? 5201 : true;
        res.statusCode = 200;
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({ result }));
        return;
      }
      if ((pathname === "/events-a" || pathname === "/export-a") && attempt === 1) {
        res.statusCode = 503;
        res.end("retryable temporary failure");
        return;
      }
      if (pathname.startsWith("/crm-fail/")) {
        res.statusCode = 503;
        res.end("Tenant CRM receiver temporarily unavailable");
        return;
      }
      if (pathname.startsWith("/crm-a/") || pathname.startsWith("/crm-b/")) {
        const method = pathname.split("/").pop();
        const result = method === "crm.contact.add" ? (pathname.startsWith("/crm-a/") ? 1101 : 3101)
          : method === "crm.lead.add" ? (pathname.startsWith("/crm-a/") ? 2101 : 4101)
          : true;
        receiverAccepted.push(record);
        res.statusCode = 200;
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({ result }));
        return;
      }
      if (pathname.startsWith("/events-") || pathname.startsWith("/export-")) {
        const dedupeKey = `${pathname}:${idempotencyKey}`;
        if (!idempotencyKey || !receiverDedup.has(dedupeKey)) {
          receiverDedup.add(dedupeKey);
          receiverAccepted.push(record);
        }
        res.statusCode = 200;
        res.end("ok");
        return;
      }
      res.statusCode = 404;
      res.end("not found");
    });
  });
  await new Promise((resolve, reject) => {
    consumerServer.once("error", reject);
    consumerServer.listen(0, "127.0.0.1", resolve);
  });
  const receiverPort = consumerServer.address().port;
  const receiverUrl = (pathname) => `http://127.0.0.1:${receiverPort}${pathname}`;

  const eventConfigA = await json("PUT", "/api/events", {
    webhooks: { enabled: true, urls: [receiverUrl("/events-a")], secret: "event-secret-a" }
  }, { cookie: cookieA });
  const eventToggleA = await json("PUT", "/api/events", {
    code: "lead.created", channels: { webhook: true }
  }, { cookie: cookieA });
  const eventConfigB = await json("PUT", "/api/events", {
    webhooks: { enabled: true, urls: [receiverUrl("/events-b")], secret: "event-secret-b" }
  }, { cookie: cookieB });
  const eventToggleB = await json("PUT", "/api/events", {
    code: "lead.created", channels: { webhook: true }
  }, { cookie: cookieB });
  check("Tenant A/B webhook destinations and signing secrets are independently configurable",
    eventConfigA.status === 200 && eventToggleA.status === 200 && eventConfigB.status === 200 && eventToggleB.status === 200);

  const crmConfigA = await json("PUT", "/api/crm/config", {
    crm: { provider: "bitrix24", triggerMode: "on_lead_or_booking", webhookUrl: receiverUrl("/crm-a") }
  }, { cookie: cookieA });
  const crmConfigB = await json("PUT", "/api/crm/config", {
    crm: { provider: "bitrix24", triggerMode: "on_lead_or_booking", webhookUrl: receiverUrl("/crm-b") }
  }, { cookie: cookieB });
  check("Tenant A/B CRM credentials are independently bound to their own local HTTP endpoints",
    crmConfigA.status === 200 && crmConfigB.status === 200);

  const deliveryNameA = `Outbound event Tenant A ${suffix}`;
  const deliveryNameB = `Outbound event Tenant B ${suffix}`;
  const deliveryBookingA = await json("POST", `/api/book/${wsA}`, {
    date: bookingDate, time: "14:00", name: deliveryNameA, contact: "outbound-a@example.invalid"
  });
  const deliveryBookingB = await json("POST", `/api/book/${wsB}`, {
    date: bookingDate, time: "15:00", name: deliveryNameB, contact: "outbound-b@example.invalid"
  });
  const deliveryBookingABody = await deliveryBookingA.json().catch(() => ({}));
  const deliveryBookingBBody = await deliveryBookingB.json().catch(() => ({}));
  check("concurrent Tenant A/B booking triggers both event and CRM paths without request failure",
    deliveryBookingA.status === 200 && deliveryBookingB.status === 200 &&
      typeof deliveryBookingABody.leadId === "string" && typeof deliveryBookingBBody.leadId === "string");

  for (let attempt = 0; attempt < 50; attempt += 1) {
    const eventsDone = receiverAccepted.some((r) => r.path === "/events-a") && receiverAccepted.some((r) => r.path === "/events-b");
    const crmDone = receiverRequests.filter((r) => r.path.startsWith("/crm-a/")).length >= 3 &&
      receiverRequests.filter((r) => r.path.startsWith("/crm-b/")).length >= 3;
    if (eventsDone && crmDone) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const eventARecord = receiverAccepted.find((r) => r.path === "/events-a");
  const eventBRecord = receiverAccepted.find((r) => r.path === "/events-b");
  const eventAAttempts = receiverRequests.filter((r) => r.path === "/events-a").length;
  const eventBAttempts = receiverRequests.filter((r) => r.path === "/events-b").length;
  const eventOutboxA = await sql(
    "SELECT status, attempts, last_error FROM outbound_delivery_outbox WHERE workspace_id=$1 AND kind='webhook' ORDER BY created_at DESC LIMIT 5",
    [wsA]
  );
  const eventOutboxB = await sql(
    "SELECT status, attempts, last_error FROM outbound_delivery_outbox WHERE workspace_id=$1 AND kind='webhook' ORDER BY created_at DESC LIMIT 5",
    [wsB]
  );
  const eventStorageDebug = await storageDiagnostics();
  const eventDebug = JSON.stringify({
    storage: eventStorageDebug,
    configA: { status: eventConfigA.status, toggle: eventToggleA.status },
    configB: { status: eventConfigB.status, toggle: eventToggleB.status },
    leadCreatedA: deliveryBookingABody.leadCreated,
    leadCreatedB: deliveryBookingBBody.leadCreated,
    attemptsA: eventAAttempts,
    attemptsB: eventBAttempts,
    outboxA: eventOutboxA.rows,
    outboxB: eventOutboxB.rows
  });
  check("real webhook retry uses same eventId/Idempotency-Key and receiver accepts exactly once",
    eventAAttempts === 2 && eventARecord?.body?.eventId &&
      eventARecord.idempotencyKey === eventARecord.body.eventId &&
      eventARecord.eventIdHeader === eventARecord.body.eventId &&
      receiverAccepted.filter((r) => r.path === "/events-a").length === 1,
    eventDebug);
  check("real concurrent A/B webhook deliveries use correct payload, secret and HMAC signature",
    Boolean(eventARecord && eventBRecord) &&
      eventARecord.body.text.includes(deliveryNameA) && !eventARecord.body.text.includes(deliveryNameB) &&
      eventBRecord.body.text.includes(deliveryNameB) && !eventBRecord.body.text.includes(deliveryNameA) &&
      eventARecord.validSignature && eventBRecord.validSignature && eventBAttempts === 1,
    eventDebug);

  const crmARequests = receiverRequests.filter((r) => r.path.startsWith("/crm-a/"));
  const crmBRequests = receiverRequests.filter((r) => r.path.startsWith("/crm-b/"));
  check("real CRM HTTP calls stay bound to the configured Tenant-specific endpoint and contact data",
    crmARequests.length === 3 && crmBRequests.length === 3 &&
      crmARequests.some((r) => JSON.stringify(r.body).includes(deliveryNameA)) &&
      crmBRequests.some((r) => JSON.stringify(r.body).includes(deliveryNameB)) &&
      crmARequests.every((r) => !JSON.stringify(r.body).includes(deliveryNameB)) &&
      crmBRequests.every((r) => !JSON.stringify(r.body).includes(deliveryNameA)));
  let crmLeadStateA = [];
  let crmLeadStateB = [];
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const [a, b] = await Promise.all([
      json("GET", "/api/collections/leads", undefined, { cookie: cookieA }),
      json("GET", "/api/collections/leads", undefined, { cookie: cookieB })
    ]);
    crmLeadStateA = await a.json().catch(() => []);
    crmLeadStateB = await b.json().catch(() => []);
    const doneA = crmLeadStateA.some((lead) => lead.id === deliveryBookingABody.leadId && lead.crmSync?.status === "synced");
    const doneB = crmLeadStateB.some((lead) => lead.id === deliveryBookingBBody.leadId && lead.crmSync?.status === "synced");
    if (doneA && doneB) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  check("CRM success metadata and external IDs are written only into their owning Tenant lead",
    crmLeadStateA.some((lead) => lead.id === deliveryBookingABody.leadId && lead.crmSync?.externalId === "2101") &&
      !crmLeadStateA.some((lead) => lead.id === deliveryBookingBBody.leadId) &&
      crmLeadStateB.some((lead) => lead.id === deliveryBookingBBody.leadId && lead.crmSync?.externalId === "4101") &&
      !crmLeadStateB.some((lead) => lead.id === deliveryBookingABody.leadId));
  const crmReplayA = await json("POST", "/api/crm/sync", { leadId: deliveryBookingABody.leadId }, { cookie: cookieA });
  const crmLeadCallsAfterReplay = receiverRequests.filter((r) => r.path === "/crm-a/crm.lead.add").length;
  check("manual CRM replay adds only a timeline note and does not create a duplicate lead",
    crmReplayA.status === 200 && crmLeadCallsAfterReplay === 1);

  const crmFailureConfigA = await json("PUT", "/api/crm/config", {
    crm: { provider: "bitrix24", triggerMode: "on_lead_or_booking", webhookUrl: receiverUrl("/crm-fail") }
  }, { cookie: cookieA });
  const crmFailureName = `CRM failure Tenant A ${suffix}`;
  const crmFailureBooking = await json("POST", `/api/book/${wsA}`, {
    date: bookingDate, time: "13:00", name: crmFailureName, contact: "crm-failure@example.invalid"
  });
  const crmFailureBody = await crmFailureBooking.json().catch(() => ({}));
  let crmFailureLead = null;
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const response = await json("GET", "/api/collections/leads", undefined, { cookie: cookieA });
    const leads = await response.json().catch(() => []);
    crmFailureLead = leads.find((lead) => lead.id === crmFailureBody.leadId) ?? null;
    if (crmFailureLead?.crmSync?.status === "error") break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  check("CRM receiver failure is recorded only on the originating Tenant lead",
    crmFailureConfigA.status === 200 && crmFailureBooking.status === 200 &&
      crmFailureLead?.crmSync?.status === "error" && !crmFailureLead.crmSync.externalId);

  const crmRecoveryConfigA = await json("PUT", "/api/crm/config", {
    crm: { provider: "bitrix24", triggerMode: "on_lead_or_booking", webhookUrl: receiverUrl("/crm-a") }
  }, { cookie: cookieA });
  const crmRecoveryA = await json("POST", "/api/crm/sync", { leadId: crmFailureBody.leadId }, { cookie: cookieA });
  const crmRecoveryBody = await crmRecoveryA.json().catch(() => ({}));
  let crmRecoveredLead = null;
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const response = await json("GET", "/api/collections/leads", undefined, { cookie: cookieA });
    const leads = await response.json().catch(() => []);
    crmRecoveredLead = leads.find((lead) => lead.id === crmFailureBody.leadId) ?? null;
    if (crmRecoveredLead?.crmSync?.status === "synced") break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  check("CRM manual recovery retries a failed Tenant-local sync without affecting Tenant B",
    crmRecoveryConfigA.status === 200 && crmRecoveryA.status === 200 && crmRecoveryBody.ok === true &&
      crmRecoveredLead?.crmSync?.status === "synced" &&
      crmRecoveredLead.crmSync.externalId === "2101" && crmRecoveryBody.externalId === "2101");

  const outboundConfigA = await json("PUT", "/api/outbound", {
    url: receiverUrl("/export-a"), secret: "export-secret-a", intervalHours: 0
  }, { cookie: cookieA });
  const outboundConfigB = await json("PUT", "/api/outbound", {
    url: receiverUrl("/export-b"), secret: "export-secret-b", intervalHours: 0
  }, { cookie: cookieB });
  const [outboundSendA, outboundSendB] = await Promise.all([
    json("POST", "/api/outbound", { action: "send" }, { cookie: cookieA }),
    json("POST", "/api/outbound", { action: "send" }, { cookie: cookieB })
  ]);
  const [outboundSendABody, outboundSendBBody] = await Promise.all([
    outboundSendA.json().catch(() => ({})), outboundSendB.json().catch(() => ({}))
  ]);
  const exportARecord = receiverAccepted.find((r) => r.path === "/export-a");
  const exportBRecord = receiverAccepted.find((r) => r.path === "/export-b");
  const exportOutboxA = await sql(
    "SELECT status, attempts, last_error FROM outbound_delivery_outbox WHERE workspace_id=$1 AND kind='export' ORDER BY created_at DESC LIMIT 5",
    [wsA]
  );
  const exportOutboxB = await sql(
    "SELECT status, attempts, last_error FROM outbound_delivery_outbox WHERE workspace_id=$1 AND kind='export' ORDER BY created_at DESC LIMIT 5",
    [wsB]
  );
  const exportStorageDebug = await storageDiagnostics();
  const exportDebug = JSON.stringify({
    storage: exportStorageDebug,
    configA: outboundConfigA.status, configB: outboundConfigB.status,
    sendA: outboundSendABody, sendB: outboundSendBBody,
    requestsA: receiverRequests.filter((r) => r.path === "/export-a").length,
    requestsB: receiverRequests.filter((r) => r.path === "/export-b").length,
    outboxA: exportOutboxA.rows, outboxB: exportOutboxB.rows
  });
  check("real export retries with one stable exportId/Idempotency-Key and receiver accepts exactly once",
    outboundConfigA.status === 200 && outboundConfigB.status === 200 &&
      outboundSendABody.ok === true && outboundSendBBody.ok === true &&
      receiverRequests.filter((r) => r.path === "/export-a").length === 2 &&
      exportARecord?.body?.exportId && exportARecord.idempotencyKey === exportARecord.body.exportId &&
      receiverAccepted.filter((r) => r.path === "/export-a").length === 1,
    exportDebug);
  check("real A/B export consumers receive only their own leads, credentials and valid HMAC",
    Boolean(exportARecord && exportBRecord) &&
      exportARecord.body.leads.some((lead) => lead.name === deliveryNameA) &&
      !exportARecord.body.leads.some((lead) => lead.name === deliveryNameB) &&
      exportBRecord.body.leads.some((lead) => lead.name === deliveryNameB) &&
      !exportBRecord.body.leads.some((lead) => lead.name === deliveryNameA) &&
      exportARecord.exportSecret === "export-secret-a" && exportBRecord.exportSecret === "export-secret-b" &&
      exportARecord.validSignature && exportBRecord.validSignature,
    exportDebug);

  const eventRevokeConfig = await json("PUT", "/api/events", {
    webhooks: { enabled: true, urls: [receiverUrl("/events-revoke")], secret: "event-secret-a" }
  }, { cookie: cookieA });
  const eventRevokeToggle = await json("PUT", "/api/events", {
    code: "lead.created", channels: { webhook: true }
  }, { cookie: cookieA });
  const revokeBooking = await json("POST", `/api/book/${wsA}`, {
    date: bookingDate, time: "16:00", name: `Revoke before webhook retry ${suffix}`, contact: "revoke@example.invalid"
  });
  const revokeArrived = await Promise.race([
    revokedEventArrived,
    new Promise((resolve) => setTimeout(() => resolve(false), 5000))
  ]);
  // Wait until attempt 1 is durably recorded as pending with backoff. Do not revoke
  // while the first HTTP request is blocked: the delivery fence intentionally holds
  // a FOR SHARE mapping lock through the external side effect.
  let revokeRetryQueued = false;
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const queued = await sql(
      "SELECT 1 FROM outbound_delivery_outbox WHERE workspace_id=$1 AND kind='webhook' AND status='pending' AND attempts=1 ORDER BY created_at DESC LIMIT 1",
      [wsA]
    );
    if (queued.rows.length > 0) { revokeRetryQueued = true; break; }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  await sql("UPDATE saas_tenant_workspaces SET mapping_state='pending_review', approved_at=NULL, approved_by=NULL WHERE tenant_id=$1", [tenantA]);
  await new Promise((resolve) => setTimeout(resolve, 1300));
  const revokedEventAttempts = receiverRequests.filter((r) => r.path === "/events-revoke").length;
  check("Tenant mapping revocation between webhook attempts blocks retry before second HTTP side effect",
    eventRevokeConfig.status === 200 && eventRevokeToggle.status === 200 && revokeBooking.status === 200 && revokeArrived === true && revokeRetryQueued && revokedEventAttempts === 1 &&
      !receiverAccepted.some((r) => r.path === "/events-revoke"),
    "arrived=" + revokeArrived + ", attempts=" + revokedEventAttempts);
  await sql("UPDATE saas_tenant_workspaces SET mapping_state='approved', approved_at=now(), approved_by='http-tenant-acceptance' WHERE tenant_id=$1", [tenantA]);

  const disableWebhookA = await json("PUT", "/api/events", {
    webhooks: { enabled: false, urls: [receiverUrl("/events-a")], secret: "event-secret-a" }
  }, { cookie: cookieA });
  const crmRaceConfigA = await json("PUT", "/api/crm/config", {
    crm: { provider: "bitrix24", triggerMode: "on_lead_or_booking", webhookUrl: receiverUrl("/crm-revoke") }
  }, { cookie: cookieA });
  const crmRaceName = `CRM revoke race Tenant A ${suffix}`;
  const crmRaceBooking = await json("POST", `/api/book/${wsA}`, {
    date: bookingDate, time: "17:00", name: crmRaceName, contact: "crm-race@example.invalid"
  });
  const crmRaceBody = await crmRaceBooking.json().catch(() => ({}));
  const crmRaceArrived = await Promise.race([
    revokedCrmArrived,
    new Promise((resolve) => setTimeout(() => resolve(false), 5000))
  ]);
  await sql("UPDATE saas_tenant_workspaces SET mapping_state='pending_review', approved_at=NULL, approved_by=NULL WHERE tenant_id=$1", [tenantA]);
  releaseRevokedCrmResponse();
  await new Promise((resolve) => setTimeout(resolve, 350));
  const crmRaceRequests = receiverRequests.filter((r) => r.path.startsWith("/crm-revoke/"));
  await sql("UPDATE saas_tenant_workspaces SET mapping_state='approved', approved_at=now(), approved_by='http-tenant-acceptance' WHERE tenant_id=$1", [tenantA]);
  const leadsAfterCrmRace = await json("GET", "/api/collections/leads", undefined, { cookie: cookieA });
  const leadsAfterCrmRaceItems = await leadsAfterCrmRace.json().catch(() => []);
  const crmRaceLead = leadsAfterCrmRaceItems.find((lead) => lead.id === crmRaceBody.leadId);
  check("CRM lifecycle race revalidates before each provider HTTP write and skips post-revocation metadata",
    disableWebhookA.status === 200 && crmRaceConfigA.status === 200 && crmRaceBooking.status === 200 &&
      crmRaceArrived === true && crmRaceRequests.length === 1 &&
      crmRaceRequests[0].path.endsWith("crm.contact.add") && crmRaceLead && !crmRaceLead.crmSync,
    "arrived=" + crmRaceArrived + ", calls=" + crmRaceRequests.map((r) => r.path).join(","));

  /* ------------------------------------------------------------- фаза 4b: session lifecycle */

  const reloginA = await json("POST", "/api/auth/login", { login: loginA, password });
  const cookieA2 = cookieOf(reloginA);
  check("повторный вход A — вторая независимая сессия (второе устройство)", reloginA.status === 200 && !!cookieA2 && cookieA2 !== cookieA,
    `status=${reloginA.status}`);

  const sessionsA2 = await json("GET", "/api/auth/sessions", undefined, { cookie: cookieA2 });
  const sessionsA2Body = (await sessionsA2.clone().json()) || {};
  const sessionsListed = Array.isArray(sessionsA2Body.items) && sessionsA2Body.items.length >= 2 &&
    sessionsA2Body.items.some((item) => item.current === true);
  check("GET /api/auth/sessions — обе живые сессии A видны, текущая помечена", sessionsA2.status === 200 && sessionsListed,
    `status=${sessionsA2.status}, items=${(sessionsA2Body.items ?? []).length}`);

  const logoutA2 = await json("POST", "/api/auth/logout", undefined, { cookie: cookieA2 });
  check("logout второго устройства — 200", logoutA2.status === 200, `status=${logoutA2.status}`);
  const replayA2 = await json("GET", "/api/collections/leads", undefined, { cookie: cookieA2 });
  check("повторное использование погашенного токена (replay после logout) — 401", replayA2.status === 401, `status=${replayA2.status}`);
  const firstSessionAlive = await json("GET", "/api/collections/leads", undefined, { cookie: cookieA });
  check("logout одного устройства не трогает остальные сессии A", firstSessionAlive.status === 200, `status=${firstSessionAlive.status}`);

  /* ----------------------------------------------------- фаза 4c: провижининг пользователей (stage 18) */

  /* Контракт /api/auth/users (guardPlatformOperatorApi → hasRuntimePlatformOperatorGrant):
     управление учётными записями — полномочие Platform Operator, а не роль tenant-admin.
     Отрицательная часть (обычный админ Tenanta A и аноним) не зависит от фикстуры;
     положительная использует синтетический grant в disposable PostgreSQL — тот же
     одобренный паттерн, что и e2e/lib/audit-fixture.mjs (a11y-аудит), production-гранты
     выдаёт только scripts/grant-platform-operator.mjs с подтверждением владельца. */
  const usersAnon = await json("GET", "/api/auth/users");
  check("GET /api/auth/users без сессии — 401 (stage 18)", usersAnon.status === 401, `status=${usersAnon.status}`);

  const usersGetAdmin = await json("GET", "/api/auth/users", undefined, { cookie: cookieA });
  check("GET /api/auth/users обычным tenant-admin без operator grant — 403 (stage 18)", usersGetAdmin.status === 403,
    `status=${usersGetAdmin.status}`);
  const viewerLogin = `viewer1-${suffix}`;
  const usersPostAdmin = await json("POST", "/api/auth/users",
    { login: viewerLogin, password: "Password12345", password2: "Password12345", role: "viewer" }, { cookie: cookieA });
  check("POST /api/auth/users обычным tenant-admin без operator grant — 403 (stage 18)", usersPostAdmin.status === 403,
    `status=${usersPostAdmin.status}`);

  const grantAuditId = randomUUID();
  await sql("INSERT INTO saas_platform_operator_grants (user_id, status, granted_by) VALUES ($1, 'active', $1)", [idA]);
  await sql(
    "INSERT INTO saas_control_plane_audit (id, actor_user_id, tenant_id, workspace_id, action, target_type, target_id, outcome, metadata)" +
    " VALUES ($1, $2, NULL, NULL, 'platform_operator.grant', 'platform_operator_grant', $2, 'success', $3::jsonb)",
    [grantAuditId, idA, JSON.stringify({ fixture: "core-tenant-http", fixtureOnly: true })]
  );

  const usersGetOperator = await json("GET", "/api/auth/users", undefined, { cookie: cookieA });
  const usersGetOperatorBody = (await usersGetOperator.clone().json()) || {};
  check("GET /api/auth/users с активным Platform Operator grant — 200 (stage 18)",
    usersGetOperator.status === 200 && Array.isArray(usersGetOperatorBody.users),
    `status=${usersGetOperator.status}`);

  const usersPostOperator = await json("POST", "/api/auth/users",
    { login: viewerLogin, password: "Password12345", password2: "Password12345", role: "viewer" }, { cookie: cookieA });
  const usersPostOperatorBody = (await usersPostOperator.clone().json()) || {};
  check("POST /api/auth/users с активным Platform Operator grant — 201 (stage 18)",
    usersPostOperator.status === 201 && usersPostOperatorBody.login === viewerLogin,
    `status=${usersPostOperator.status}`);

  /* Operator grant не расширяет Tenant-данные: A с активным grant не читает данные B
     по прямому ID и не может переключить сессию на Workspace B. */
  const operatorCrossRead = await json("GET", `/api/collections/leads/${leadB}`, undefined, { cookie: cookieA });
  check("operator grant A не даёт читать лида Tenant B по прямому ID (404)", operatorCrossRead.status === 404,
    `status=${operatorCrossRead.status}`);
  const operatorCrossSwitch = await json("POST", "/api/workspaces/switch", { workspaceId: wsB }, { cookie: cookieA });
  check("operator grant A не позволяет переключиться на Workspace B (403)", operatorCrossSwitch.status === 403,
    `status=${operatorCrossSwitch.status}`);

  await sql("UPDATE saas_platform_operator_grants SET status='revoked', revoked_by=$2, revoked_at=now() WHERE user_id=$1",
    [idA, "core-tenant-http-fixture"]);
  const usersPostRevoked = await json("POST", "/api/auth/users",
    { login: `${viewerLogin}-2`, password: "Password12345", password2: "Password12345", role: "viewer" }, { cookie: cookieA });
  check("POST /api/auth/users после отзыва operator grant — 403 (немедленный эффект, без кэша)", usersPostRevoked.status === 403,
    `status=${usersPostRevoked.status}`);
  const usersGetRevoked = await json("GET", "/api/auth/users", undefined, { cookie: cookieA });
  check("GET /api/auth/users после отзыва operator grant — 403", usersGetRevoked.status === 403, `status=${usersGetRevoked.status}`);

  /* ------------------------------------------------------------- фаза 5: отзыв членства (stale session) */

  await sql("UPDATE saas_tenant_memberships SET status='revoked', revoked_at=now() WHERE tenant_id=$1 AND user_id=$2", [tenantB, idB]);
  const revokedB = await json("GET", "/api/collections/leads", undefined, { cookie: cookieB });
  check("после отзыва членства B по SQL следующая сессия B получает 403", revokedB.status === 403, `status=${revokedB.status}`);
  const revokedV1B = await json("GET", "/api/v1/leads", undefined, { "x-api-key": keyB.secret });
  check("v1-ключ B после отзыва членства — 403", revokedV1B.status === 403, `status=${revokedV1B.status}`);
  const stillA = await json("GET", "/api/collections/leads", undefined, { cookie: cookieA });
  check("сессия A не затронута отзывом в Tenant B", stillA.status === 200, `status=${stillA.status}`);
  /* Восстановить членство B: дальнейшие фазы (параллельность, рестарт) используют обе сессии. */
  await sql("UPDATE saas_tenant_memberships SET status='active', revoked_at=NULL WHERE tenant_id=$1 AND user_id=$2", [tenantB, idB]);
  const restoredB = await json("GET", "/api/collections/leads", undefined, { cookie: cookieB });
  check("членство B восстановлено по SQL — сессия B снова 200", restoredB.status === 200, `status=${restoredB.status}`);

  /* ------------------------------------------------------------- фаза 6: параллельные A/B без утечки контекста */

  const parallel = [];
  for (let i = 0; i < 6; i += 1) {
    parallel.push(json("GET", "/api/collections/leads", undefined, { cookie: cookieA }).then(async (res) => ({ who: "A", res, items: (await res.json()) || [] })));
    parallel.push(json("GET", "/api/collections/leads", undefined, { cookie: cookieB }).then(async (res) => ({ who: "B", res, items: (await res.json()) || [] })));
  }
  const settled = await Promise.all(parallel);
  check("параллельные запросы A/B (12 шт): каждый ответ только свои данные, без утечки async-контекста",
    settled.every((r) => (r.who === "A" ? r.items.some((l) => l.id === leadA) && !r.items.some((l) => l.id === leadB) : r.items.some((l) => l.id === leadB) && !r.items.some((l) => l.id === leadA))),
    settled.map((r) => `${r.who}:${r.res.status}`).join(","));

  /* ------------------------------------------------------------- фаза 7: перезапуск процесса (persistence) */

  stopServer(server);
  await new Promise((r) => setTimeout(r, 1500));
  server = await startServer();
  await waitReady("/api/health");
  check("хранилище PostgreSQL готово после перезапуска", await awaitStoreReady());

  const listA2 = await json("GET", "/api/collections/leads", undefined, { cookie: cookieA });
  const listA2items = (await listA2.json()) || [];
  check("после перезапуска next start сессия A и её данные живы (сентиinel на месте)", listA2.status === 200 && listA2items.some((l) => l.id === leadA) && !listA2items.some((l) => l.id === leadB), `status=${listA2.status}`);
  const crossAfterRestart = await json("GET", `/api/collections/leads/${leadA}`, undefined, { cookie: cookieB });
  check("после перезапуска cross-tenant read B → лида A всё ещё 404", crossAfterRestart.status === 404, `status=${crossAfterRestart.status}`);

  /* ------------------------------------------------------------- фаза 8: физическое размещение (SQL) */

  const kv = await sql("SELECT workspace_id, key, value::text AS value FROM workspace_kv ORDER BY workspace_id, key");
  const kvA = kv.rows.filter((r) => r.workspace_id === wsA);
  const kvB = kv.rows.filter((r) => r.workspace_id === wsB);
  const kvDefaultLeads = kv.rows.filter((r) => r.workspace_id === "default" && (r.value.includes(leadA) || r.value.includes(leadB) || r.value.includes(leadB2)));
  const snapshotA = kvA.find((r) => r.key === `aiws-db-v2@@ws:${wsA}`);
  const snapshotB = kvB.find((r) => r.key === `aiws-db-v2@@ws:${wsB}`);
  check("workspace_kv: снимок Workspace A существует и содержит только лида A",
    !!snapshotA && snapshotA.value.includes(leadA) && !snapshotA.value.includes(leadB) && !snapshotA.value.includes(leadB2));
  check("workspace_kv: снимок Workspace B существует и содержит лида B (и B2), но не A",
    !!snapshotB && snapshotB.value.includes(leadB) && snapshotB.value.includes(leadB2) && !snapshotB.value.includes(leadA));
  check("workspace_kv: sentinel-лиды A/B не попадают в общий default-пул (главный сценарий AUDIT-008)",
    kvDefaultLeads.length === 0,
    `defaultRowsWithSentinel=${kvDefaultLeads.length}`);

  /* Поисковый индекс строится дебаунсом после записей — дождаться строк перед проверкой. */
  let docs = { rows: [] };
  for (let i = 0; i < 20 && docs.rows.length === 0; i += 1) {
    docs = await sql("SELECT DISTINCT workspace_id FROM search_docs");
    if (docs.rows.length === 0) await new Promise((r) => setTimeout(r, 500));
  }
  check("search_docs: индекс существует и строго разделён по workspace_id A/B", docs.rows.length > 0 && docs.rows.every((r) => r.workspace_id === wsA || r.workspace_id === wsB), docs.rows.map((r) => r.workspace_id).join(","));

  /* ------------------------------------------------------------- фаза 9: logout на всех устройствах */

  const logoutAll = await json("DELETE", "/api/auth/sessions", { all: true }, { cookie: cookieA });
  const logoutAllBody = (await logoutAll.clone().json()) || {};
  check("DELETE /api/auth/sessions {all:true} — все сессии A погашены", logoutAll.status === 200 && logoutAllBody.loggedOut === true,
    `status=${logoutAll.status}, killed=${logoutAllBody.killed}`);
  const afterLogoutAll = await json("GET", "/api/collections/leads", undefined, { cookie: cookieA });
  check("после logout-all сессия A больше не открывает API (401)", afterLogoutAll.status === 401, `status=${afterLogoutAll.status}`);

  const version = await sql("SHOW server_version_num");
  const major = Math.floor(Number(version.rows[0].server_version_num) / 10000);
  report.postgres = major;
  report.finishedAt = new Date().toISOString();
  report.passed = report.checks.length - failures;
  report.failed = failures;
} catch (error) {
  console.error("tenant-http: неожиданная ошибка:", error);
  report.fatal = String(error && error.message ? error.message : error);
  failures += 1;
} finally {
  if (consumerServer) { await new Promise((resolve) => consumerServer.close(resolve)); consumerServer = null; }
  if (server) { stopServer(server); server = null; await new Promise((resolve) => setTimeout(resolve, 750)); }
  if (disposableDbName) {
    const cleanupClient = new Client({ connectionString: ADMIN_DB_URL });
    try {
      await cleanupClient.connect();
      await cleanupClient.query("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()", [disposableDbName]);
      await cleanupClient.query("DROP DATABASE IF EXISTS " + quoteTenantHttpDatabaseIdentifier(disposableDbName));
      console.log("tenant-http safety: dropped isolated database " + disposableDbName);
    } catch (error) {
      report.cleanupError = String(error instanceof Error ? error.message : error).slice(0, 300);
      failures += 1;
      console.error("tenant-http safety: isolated database cleanup failed:", report.cleanupError);
    } finally { await cleanupClient.end().catch(() => {}); }
  }
}

try {
  const artifactsDir = path.join(process.cwd(), "artifacts");
  mkdirSync(artifactsDir, { recursive: true });
  const outFile = path.join(artifactsDir, `tenant-http-pg${report.postgres ?? "x"}.json`);
  writeFileSync(outFile, JSON.stringify(report, null, 2));
  console.log(`\ntenant-http: отчёт записан ${outFile} (${report.passed ?? 0}/${report.checks.length} ok, ${failures} FAIL)`);
} catch (error) {
  console.error("tenant-http: не удалось записать отчёт:", error);
}

rmSync(dataDir, { recursive: true, force: true });
if (keyringDir) { try { rmSync(keyringDir, { recursive: true, force: true }); } catch { /* уже удалён */ } }

console.log(`\nREAL HTTP TWO-TENANT ACCEPTANCE: ${failures === 0 ? "PASS" : "FAIL"} (${report.checks.length} проверок, ${failures} провалов)`);
process.exit(failures === 0 ? 0 : 1);
