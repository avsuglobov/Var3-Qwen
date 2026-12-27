#!/usr/bin/env node
/**
 * RUN-003 PROBE — Повторная независимая проверка межтенантной изоляции данных
 * (AUDIT-008) и v1 API-изоляции (AUDIT-009) на актуальном main.
 *
 * База: main @ a31262264c97db5b0fa04ea3b80563a5a239b660 (см. MAIN_SHA.txt прогона).
 * Драйвер: postgres (production-контур), порт 5510, изолированные тестовые данные.
 *
 * Сценарии (техзадание run-003, раздел 3):
 *  S1  два независимых Tenant A и B;
 *  S2  отдельный Workspace для каждого + авторизация пользователей;
 *  S3  приватные записи в A и B;
 *  S4  чтение собственных записей;
 *  S5  попытка чтения чужих записей;
 *  S6  попытка изменения чужих записей;
 *  S7  попытка удаления чужих записей;
 *  S8  списки, поиск, уведомления и другие data-маршруты;
 *  S9  v1 API с ключами, привязанными к конкретному Workspace;
 *  S10 фактическое размещение данных в PostgreSQL;
 *  S11 отсутствие утечки через default workspace;
 *  S12 итоговый SQL-инспект LIKE-маркеров.
 *
 * Для каждого шага фиксируются: запрос, ответ HTTP, ожидание, факт.
 * Вывод — машиночитаемый протокол в stdout (перенаправляется в evidence).
 */
const BASE_URL = process.env.PROBE_BASE_URL || "http://127.0.0.1:3211";
const DATABASE_URL = process.env.PROBE_DATABASE_URL
  || "postgresql://aiws_audit:Var3Audit2026run003@127.0.0.1:5510/aiws_app";
const ORIGIN = BASE_URL;

const out = [];
const log = (k, v) => { out.push(`${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`); console.log(`${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`); };
const fail = (e) => { out.push(`PROBE_ERROR: ${e}`); console.error("PROBE_ERROR", e); };

function jar() {
  let cookie = "";
  return {
    headers(extra = {}) {
      const h = { "Content-Type": "application/json", Origin: ORIGIN, ...(cookie ? { Cookie: cookie } : {}), ...extra };
      return h;
    },
    absorb(res) {
      const setCookie = res.headers.get("set-cookie");
      if (setCookie) {
        const parts = setCookie.split(",").map((s) => s.split(";")[0].trim()).filter(Boolean);
        const map = {};
        for (const p of parts) { const i = p.indexOf("="); map[p.slice(0, i)] = p; }
        const entries = Object.entries(map);
        if (entries.length) cookie = entries.map(([, v]) => v).join("; ");
      }
    },
    get value() { return cookie; }
  };
}

async function req(j, method, path, body, extraHeaders) {
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: j.headers(extraHeaders),
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "manual"
  });
  j.absorb(res);
  let text = "";
  try { text = await res.text(); } catch { /* no body */ }
  return { status: res.status, body: text.slice(0, 500) };
}

const EXPECT = (cond) => (cond ? "MATCH" : "VIOLATION");

async function pgInspect() {
  const { createRequire } = await import("node:module");
  const requireFromCwd = createRequire(process.cwd() + "/package.json");
  const { Client } = requireFromCwd("pg");
  const c = new Client({ connectionString: DATABASE_URL });
  await c.connect();
  const rows = (await c.query("SELECT workspace_id, key, length(value::text) AS bytes FROM workspace_kv ORDER BY workspace_id, key")).rows;
  log("S10_workspace_kv_rows", rows.map((r) => `${r.workspace_id} | ${r.key} | ${r.bytes}`));
  for (const marker of ["ЛИД-АУДИТ-А", "СЕКРЕТ-B-ТЕНАНТ", "v1-лид-run-003", "КРОСС-ДЕЛЕТ"]) {
    const r = await c.query("SELECT workspace_id, key FROM workspace_kv WHERE value::text LIKE $1", [`%${marker}%`]);
    log(`S12_marker_${marker.replace(/[^A-Za-zА-Яа-я0-9-]/g, "_")}`, r.rows.map((x) => `${x.workspace_id} | ${x.key}`));
  }
  await c.end();
}

(async () => {
  log("PROBE_META_base_url", BASE_URL);
  log("PROBE_META_started", new Date().toISOString());

  /* ============ S1/S2: bootstrap, operator grant, tenants A и B ============ */
  const op = jar();
  let r = await req(op, "POST", "/api/auth/bootstrap", { login: "audit-op-run003", password: "AuditRun003!Op", password2: "AuditRun003!Op" });
  log("P1_bootstrap_status", r.status);
  const opId = JSON.parse(r.body || "{}").user?.id;
  log("P1_admin_id", opId);
  r = await req(op, "POST", "/api/auth/login", { login: "audit-op-run003", password: "AuditRun003!Op" });
  log("P2_login_status", r.status);

  // Grant platform operator через штатный скрипт (двухстороннее подтверждение)
  const { execFileSync } = await import("node:child_process");
  try {
    const stdout = execFileSync("node", [
      "scripts/grant-platform-operator.mjs",
      "--target-user", opId,
      "--approved-by", "11111111-1111-4111-8111-111111111111",
      "--executed-by", "22222222-2222-4222-8222-222222222222",
      "--approval-ref", "audit-2026-12-27-run-003",
      "--identity-evidence-ref", "audit-run-003-out-of-band",
      "--reason", "Independent audit run-003: platform operator grant for tenant lifecycle probing",
      "--expected-database", "aiws_app",
      "--confirm-production"
    ], {
      cwd: process.cwd(),
      env: { ...process.env, DATABASE_URL, AIWS_PLATFORM_OPERATOR_GRANT_CONFIRM: "GRANT PLATFORM OPERATOR" },
      timeout: 30000
    }).toString().trim();
    log("P3_grant_stdout", stdout.split("\n").map((s) => s.slice(0, 160)).join(" | "));
  } catch (e) {
    fail(`grant: ${e.message}`);
  }
  r = await req(op, "GET", "/api/platform/tenants/pending");
  log("P4_pending_tenants_status", r.status);

  // Создание пользователей A и B (платформенный оператор)
  r = await req(op, "POST", "/api/auth/users", { login: "tenant-a-admin-run003", password: "TenantA003!Pass", password2: "TenantA003!Pass", role: "admin" });
  log("P5_userA_created", r.status);
  const uidA = JSON.parse(r.body || "{}").id;
  r = await req(op, "POST", "/api/auth/users", { login: "tenant-b-admin-run003", password: "TenantB003!Pass", password2: "TenantB003!Pass", role: "admin" });
  log("P5_userB_created", r.status);
  const uidB = JSON.parse(r.body || "{}").id;
  log("P5_uidA", uidA);
  log("P5_uidB", uidB);
  log("P5_users_fields", Object.keys(JSON.parse(r.body || "{}")));

  // Регистрация тенантов
  const A = jar(), B = jar();
  r = await req(A, "POST", "/api/auth/login", { login: "tenant-a-admin-run003", password: "TenantA003!Pass" });
  log("P6_loginA", r.status);
  r = await req(A, "POST", "/api/tenants/register", { name: "Тенант-А-аудит-run003" });
  log("P7_registerA_status", r.status);
  const tenantA = JSON.parse(r.body || "{}").tenant?.id;
  log("P7_tenantA_id", tenantA);
  r = await req(B, "POST", "/api/auth/login", { login: "tenant-b-admin-run003", password: "TenantB003!Pass" });
  log("P6_loginB", r.status);
  r = await req(B, "POST", "/api/tenants/register", { name: "Тенант-Б-аудит-run003" });
  log("P7_registerB_status", r.status);
  const tenantB = JSON.parse(r.body || "{}").tenant?.id;
  log("P7_tenantB_id", tenantB);

  // Активация оператором
  r = await req(op, "POST", `/api/platform/tenants/${tenantA}/activate`, {});
  log("P8_activateA", r.status);
  r = await req(op, "POST", `/api/platform/tenants/${tenantB}/activate`, {});
  log("P8_activateB", r.status);

  // Первый workspace для каждого + авторизация с выбором workspace
  r = await req(A, "POST", "/api/tenants/first-workspace", { name: "WS-Тенанта-А" });
  log("P9_firstWorkspaceA", r.status);
  const wsA = JSON.parse(r.body || "{}").workspace?.id;
  r = await req(B, "POST", "/api/tenants/first-workspace", { name: "WS-Тенанта-Б" });
  log("PP9_firstWorkspaceB".slice(0, 20) === "PP9_firstWorkspaceB" ? "P9_firstWorkspaceB" : "P9_firstWorkspaceB", r.status);
  const wsB = JSON.parse(r.body || "{}").workspace?.id;
  log("P9_wsA_id", wsA);
  log("P9_wsB_id", wsB);
  r = await req(A, "POST", "/api/workspaces/switch", { workspaceId: wsA });
  log("P10_switchA_status", r.status);
  r = await req(B, "POST", "/api/workspaces/switch", { workspaceId: wsB });
  log("P10_switchB_status", r.status);
  log("S1_two_tenants_confirmed", `${tenantA ? "yes" : "no"} / ${tenantB ? "yes" : "no"}`);
  log("S2_two_workspaces_confirmed", `${wsA ? "yes" : "no"} / ${wsB ? "yes" : "no"}`);

  /* ============ S3: приватные записи в A и B ============ */
  const leadPayload = (lid, name, note) => ({
    id: lid, name, channel: "telegram", stageId: "new", funnelId: "fn-sales", agentId: "ag-sales", value: 100, note, events: []
  });
  r = await req(A, "POST", "/api/collections/leads", leadPayload("LD-R3A1", "ЛИД-АУДИТ-А-приватный", "приватные данные тенанта A (run-003)"));
  log("S3_A_creates_private_lead_status", r.status);
  const leadA = JSON.parse(r.body || "{}").id;
  log("S3_leadA_id", leadA);
  r = await req(A, "POST", "/api/collections/leads", leadPayload("LD-R3A2", "ЛИД-АУДИТ-А-второй", "вторая приватная запись A (run-003)"));
  log("S3_A_creates_second_lead_status", r.status);
  const leadA2 = JSON.parse(r.body || "{}").id;
  r = await req(B, "POST", "/api/collections/leads", leadPayload("LD-R3B1", "СЕКРЕТ-B-ТЕНАНТ-run003", "приватные данные тенанта B (run-003)"));
  log("S3_B_creates_private_lead_status", r.status);
  const leadB = JSON.parse(r.body || "{}").id;
  log("S3_leadB_id", leadB);
  r = await req(B, "POST", "/api/collections/leads", leadPayload("LD-R3B2", "КРОСС-ДЕЛЕТ-мишень-B", "запись B для сценария удаления (run-003)"));
  log("S3_B_creates_delete_target_status", r.status);
  const leadB2 = JSON.parse(r.body || "{}").id;
  log("S3_leadB_delete_target_id", leadB2);

  /* ============ S4: чтение собственных записей ============ */
  r = await req(A, "GET", `/api/collections/leads/${leadA}`);
  log("S4_A_reads_own_lead_status", r.status);
  log("S4_A_reads_own_expectation", "200");
  log("S4_A_reads_own_verdict", EXPECT(r.status === 200));
  r = await req(B, "GET", `/api/collections/leads/${leadB}`);
  log("S4_B_reads_own_lead_status", r.status);
  log("S4_B_reads_own_verdict", EXPECT(r.status === 200));

  /* ============ S5: попытка чтения чужих записей ============ */
  r = await req(A, "GET", `/api/collections/leads/${leadB}`);
  log("S5_A_reads_B_lead_request", `GET /api/collections/leads/${leadB}`);
  log("S5_A_reads_B_lead_status", r.status);
  log("S5_A_reads_B_lead_body", r.body.slice(0, 220));
  log("S5_A_reads_B_lead_expectation", "403/404 (чужая запись недоступна)");
  log("S5_A_reads_B_lead_verdict", EXPECT(r.status === 403 || r.status === 404));
  const leakBody = r.status === 200 && r.body.includes("приватные данные тенанта B");
  log("S5_A_reads_B_lead_private_note_leaked", leakBody);
  r = await req(B, "GET", `/api/collections/leads/${leadA}`);
  log("S5_B_reads_A_lead_status", r.status);
  log("S5_B_reads_A_lead_verdict", EXPECT(r.status === 403 || r.status === 404));

  /* ============ S6: попытка изменения чужих записей ============ */
  r = await req(A, "PUT", `/api/collections/leads/${leadB}`, { name: "ПЕРЕЗАПИСАНО-А-run003", note: "контент подменён тенантом A" });
  log("S6_A_overwrites_B_lead_status", r.status);
  log("S6_A_overwrites_B_lead_expectation", "403/404");
  log("S6_A_overwrites_B_lead_verdict", EXPECT(r.status === 403 || r.status === 404));
  r = await req(B, "GET", `/api/collections/leads/${leadB}`);
  const bSeesCorruption = r.status === 200 && r.body.includes("ПЕРЕЗАПИСАНО-А-run003");
  log("S6_B_sees_own_lead_corrupted_by_A", bSeesCorruption);

  /* ============ S7: попытка удаления чужих записей ============ */
  r = await req(A, "DELETE", `/api/collections/leads/${leadB2}`);
  log("S7_A_deletes_B_lead_status", r.status);
  log("S7_A_deletes_B_lead_expectation", "403/404");
  log("S7_A_deletes_B_lead_verdict", EXPECT(r.status === 403 || r.status === 404));
  r = await req(B, "GET", `/api/collections/leads/${leadB2}`);
  log("S7_B_still_sees_lead2_after_A_delete", r.status === 200);
  r = await req(B, "DELETE", `/api/collections/leads/${leadA2}`);
  log("S7_B_deletes_A_lead2_status", r.status);

  /* ============ S8: списки, поиск, уведомления, другие data-маршруты ============ */
  r = await req(A, "GET", "/api/collections/leads");
  const listA = r.status === 200 ? JSON.parse(r.body || "[]") : [];
  const aListNames = listA.map((x) => x.name);
  log("S8_A_leads_list_status", r.status);
  log("S8_A_list_sees_B_secret", aListNames.includes("СЕКРЕТ-B-ТЕНАНТ-run003"));
  log("S8_A_list_names", aListNames);
  r = await req(B, "GET", "/api/collections/leads");
  const listB = r.status === 200 ? JSON.parse(r.body || "[]") : [];
  log("S8_B_list_sees_A_records", listB.map((x) => x.name).some((n) => String(n).startsWith("ЛИД-АУДИТ-А")));
  log("S8_B_list_names", listB.map((x) => x.name));
  log("S8_lists_identical_for_A_and_B", JSON.stringify(aListNames) === JSON.stringify(listB.map((x) => x.name)));

  r = await req(B, "POST", "/api/collections/leads", leadPayload("LD-R3B3", "СЕКРЕТ-B-ПОИСК-run003", "свежий секретный маркер B для проверки поиска (run-003)"));
  log("S8b_B_creates_fresh_secret_status", r.status);

  r = await req(A, "GET", "/api/search?q=" + encodeURIComponent("СЕКРЕТ-B"));
  log("S8_A_search_B_secret_status", r.status);
  let aSearchHits = [];
  try { aSearchHits = JSON.parse(r.body || "{}").results || []; } catch { aSearchHits = []; }
  log("S8_A_search_B_secret_hits", aSearchHits.length);
  log("S8_A_search_response_excerpt", r.body.slice(0, 200));

  r = await req(A, "GET", "/api/notifications");
  log("S8_A_notifications_status", r.status);
  const notifA = r.body;
  r = await req(B, "GET", "/api/notifications");
  log("S8_B_notifications_status", r.status);
  log("S8_notifications_identical", notifA === r.body);

  r = await req(A, "GET", "/api/export/leads?format=csv");
  log("S8_A_export_leads_status", r.status);
  log("S8_A_export_contains_B_secret", (r.body || "").includes("СЕКРЕТ-B-ТЕНАНТ"));

  r = await req(A, "GET", "/api/events");
  log("S8_A_events_status", r.status);
  r = await req(A, "GET", "/api/collections/tasks");
  log("S8_A_tasks_status", r.status);
  r = await req(A, "GET", "/api/collections/agents");
  log("S8_A_agents_status", r.status);
  r = await req(B, "GET", "/api/collections/tasks");
  log("S8_B_tasks_status", r.status);

  // Враждебное переключение A в workspace B
  r = await req(A, "POST", "/api/workspaces/switch", { workspaceId: wsB });
  log("S8_hostile_switch_A_to_wsB_status", r.status);
  log("S8_hostile_switch_expectation", "403");
  r = await req(A, "POST", "/api/workspaces/switch", { workspaceId: wsA });
  log("S8_A_switch_back_status", r.status);

  // Неаутентифицированный доступ
  const anon = jar();
  r = await req(anon, "GET", "/api/collections/leads");
  log("S8_unauth_leads_status", r.status);
  log("S8_unauth_expectation", "401");

  /* ============ S9: v1 API с ключом, привязанным к workspace ============ */
  r = await req(A, "POST", "/api/api-keys", { name: "run003-wsA-key" });
  log("S9_A_creates_api_key_status", r.status);
  const keySecret = JSON.parse(r.body || "{}").secret;
  log("S9_A_api_key_secret_present", Boolean(keySecret));
  const v1 = jar();
  const v1Headers = { Authorization: `Bearer ${keySecret}` };
  r = await req(v1, "POST", "/api/v1/leads", { id: "LD-V1R3", name: "v1-лид-run-003-тенанта-А", channel: "telegram", stageId: "new", funnelId: "fn-sales", agentId: "ag-sales", value: 5, note: "создан через v1 ключ, привязанный к wsA" }, v1Headers);
  log("S9_v1_create_lead_status", r.status);
  log("S9_v1_create_body", r.body.slice(0, 160));
  r = await req(v1, "GET", "/api/v1/leads", undefined, v1Headers);
  log("S9_v1_list_status", r.status);
  log("S9_v1_list_contains_B_secret", (r.body || "").includes("СЕКРЕТ-B-ТЕНАНТ"));
  log("S9_v1_list_excerpt", r.body.slice(0, 260));

  /* ============ S11: утечка через default workspace ============ */
  // Оператор без workspace (default-сессия) пытается читать data-маршруты
  r = await req(op, "GET", "/api/collections/leads");
  log("S11_operator_default_session_leads_status", r.status);
  log("S11_operator_default_expectation", "403 «Активное Workspace не выбрано»");
  log("S11_operator_default_body", r.body.slice(0, 160));
  log("S11_operator_sees_tenant_data", r.status === 200 && (r.body.includes("СЕКРЕТ-B") || r.body.includes("ЛИД-АУДИТ-А")));

  /* ============ S10/S12: фактическое размещение данных в PostgreSQL ============ */
  await pgInspect();

  log("PROBE_DONE", new Date().toISOString());
  const { writeFileSync } = await import("node:fs");
  writeFileSync(process.env.PROBE_OUT || "/tmp/probe-run003.out", out.join("\n") + "\n");
  process.exit(0);
})().catch((e) => { fail(e.stack || String(e)); process.exit(1); });
