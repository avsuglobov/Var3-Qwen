#!/usr/bin/env node
/* tenant-isolation.check.mjs — VAR3-QWEN runtime tenant isolation verification (audit run-001).
 * Independent audit harness: creates two separate users (tenant A admin, tenant B admin),
 * two workspaces, seeds data in A, then attempts cross-tenant access from B.
 * Every step captures HTTP status + body into an evidence object printed as JSON at the end.
 * Usage: BASE_URL=http://127.0.0.1:3210 node /tmp/tenant-isolation.check.mjs
 */
const BASE = process.env.BASE_URL || "http://127.0.0.1:3210";
const STAMP = Date.now();
const ev = {};
const log = (k, v) => { ev[k] = v; };

async function req(path, { method = "GET", body, cookie, origin, headers = {} } = {}) {
  const h = { "content-type": "application/json", ...headers };
  if (cookie) h.cookie = cookie;
  if (origin) h.origin = origin;
  const res = await fetch(BASE + path, { method, headers: h, body: body === undefined ? undefined : (typeof body === "string" ? body : JSON.stringify(body)), redirect: "manual" });
  const setCookie = res.headers.get("set-cookie");
  let text = "";
  try { text = await res.text(); } catch {}
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: res.status, json, text, setCookie };
}
const cookieOf = (r) => (r.setCookie || "").split(";")[0];

// ---------- 1. bootstrap tenant A admin ----------
const loginA = `audit-a-${STAMP}`;
const bootA = await req("/api/auth/bootstrap", { method: "POST", body: { login: loginA, password: "AuditPass-2026-A", password2: "AuditPass-2026-A" } });
log("A_bootstrap", { status: bootA.status, body: bootA.json });
const cookieA = bootA.json?.ok ? cookieOf(bootA) : null;
if (!cookieA) { console.log(JSON.stringify(ev, null, 2)); console.error("FATAL: bootstrap A failed"); process.exit(1); }

// ---------- 2. workspace A list (auto-created "Основное") ----------
const wsA = await req("/api/workspaces", { cookie: cookieA });
log("A_workspaces_list", { status: wsA.status, body: wsA.json });
const wsAId = wsA.json?.workspaces?.[0]?.id;
const wsAIdActual = wsA.json?.activeWorkspaceId;

// ---------- 3. switch A to its workspace ----------
const swA = await req("/api/workspaces/switch", { method: "POST", cookie: cookieA, body: { workspaceId: wsAId } });
log("A_switch", { status: swA.status, body: swA.json });

// ---------- 4. seed task in A ----------
const taskA = await req("/api/collections/tasks", { method: "POST", cookie: cookieA, body: { id: `audit-a-${STAMP}`, title: "TenantA-Secret-Task", done: false, priority: "high" } });
log("A_create_task", { status: taskA.status, body: taskA.json });
const tasksA = await req("/api/collections/tasks", { cookie: cookieA });
log("A_tasks_list", { status: tasksA.status, count: Array.isArray(tasksA.json) ? tasksA.json.length : null, sample: Array.isArray(tasksA.json) ? tasksA.json.slice(0, 2) : tasksA.json });

// ---------- 5. seed lead in A ----------
const leadA = await req("/api/collections/leads", { method: "POST", cookie: cookieA, body: { id: `LD-A-${STAMP}`, name: "TenantA-Secret-Lead", stageId: "new" } });
log("A_create_lead", { status: leadA.status, body: leadA.json });

// ---------- 6. bootstrap tenant B admin (separate user) ----------
const loginB = `audit-b-${STAMP}`;
// bootstrap requires no existing admin (first-admin only). Check auth status first:
const st = await req("/api/auth/status");
log("auth_status_after_A", { status: st.status, body: st.json });
// Login as A admin, then create user B via admin API, then login as B.
const loginA2 = await req("/api/auth/login", { method: "POST", body: { login: loginA, password: "AuditPass-2026-A" } });
log("A_login", { status: loginA2.status, ok: loginA2.json?.ok });
const cookieA2 = cookieOf(loginA2);
// create user B (role admin — global admin, like A)
const mkB = await req("/api/auth/users", { method: "POST", cookie: cookieA2, body: { login: loginB, password: "AuditPass-2026-B", password2: "AuditPass-2026-B", role: "admin" } });
log("create_user_B", { status: mkB.status, body: mkB.json });
// login as B
const loginB2 = await req("/api/auth/login", { method: "POST", body: { login: loginB, password: "AuditPass-2026-B" } });
log("B_login", { status: loginB2.status, ok: loginB2.json?.ok });
const cookieB = cookieOf(loginB2);
if (!cookieB) { console.log(JSON.stringify(ev, null, 2)); console.error("FATAL: login B failed"); process.exit(1); }

// B's auto workspace
const wsB = await req("/api/workspaces", { cookie: cookieB });
log("B_workspaces_list", { status: wsB.status, body: wsB.json });
const wsBId = wsB.json?.workspaces?.[0]?.id;
log("B_ws_id", { wsBId });
// B must NOT see A's workspace in its list
log("CHECK_B_does_not_see_A_ws", { pass: !(wsB.json?.workspaces || []).some(w => w.id === wsAId) });

const swB = await req("/api/workspaces/switch", { method: "POST", cookie: cookieB, body: { workspaceId: wsBId } });
log("B_switch", { status: swB.status, body: swB.json });

// ---------- 7. IDOR attempts: B reads/writes A's data ----------
const idorGetTask = await req(`/api/collections/tasks/${`audit-a-${STAMP}`}`, { cookie: cookieB });
log("IDOR_B_get_task_of_A", { status: idorGetTask.status, body: idorGetTask.json });
const idorPutTask = await req(`/api/collections/tasks/${`audit-a-${STAMP}`}`, { method: "PUT", cookie: cookieB, body: { title: "HACKED-FROM-B", done: true, priority: "low" } });
log("IDOR_B_put_task_of_A", { status: idorPutTask.status, body: idorPutTask.json });
const idorGetLead = await req(`/api/collections/leads/${`LD-A-${STAMP}`}`, { cookie: cookieB });
log("IDOR_B_get_lead_of_A", { status: idorGetLead.status, body: idorGetLead.json });
const tasksB = await req("/api/collections/tasks", { cookie: cookieB });
log("B_tasks_list", { status: tasksB.status, count: Array.isArray(tasksB.json) ? tasksB.json.length : null, leaked: Array.isArray(tasksB.json) ? tasksB.json.some(t => t.id === `audit-a-${STAMP}`) : null });
const leadsB = await req("/api/collections/leads", { cookie: cookieB });
log("B_leads_list", { status: leadsB.status, count: Array.isArray(leadsB.json) ? leadsB.json.length : null, leaked: Array.isArray(leadsB.json) ? leadsB.json.some(l => l.id === `LD-A-${STAMP}`) : null });
// verify A's data unchanged (integrity)
const recheckA = await req(`/api/collections/tasks/${`audit-a-${STAMP}`}`, { cookie: cookieA2 });
log("A_task_after_B_put", { status: recheckA.status, body: recheckA.json });

// ---------- 8. workspace switch authorization: B tries to switch into A's workspace ----------
const hostileSwitch = await req("/api/workspaces/switch", { method: "POST", cookie: cookieB, body: { workspaceId: wsAId } });
log("B_switch_into_A_workspace", { status: hostileSwitch.status, body: hostileSwitch.json });
if (hostileSwitch.status === 200) {
  const afterHostile = await req(`/api/collections/tasks/${`audit-a-${STAMP}`}`, { cookie: cookieB });
  log("IDOR_after_hostile_switch", { status: afterHostile.status, body: afterHostile.json });
}

// ---------- 9. CSRF: state-changing request with foreign Origin ----------
const csrf = await req("/api/collections/tasks", { method: "POST", cookie: cookieA2, origin: "https://evil.example.com", body: { title: "csrf" } });
log("CSRF_foreign_origin", { status: csrf.status, body: csrf.json });

// ---------- 10. auth: wrong password + unauthenticated access ----------
const badLogin = await req("/api/auth/login", { method: "POST", body: { login: loginA, password: "WrongPass-999" } });
log("bad_login", { status: badLogin.status });
const unauth = await req("/api/collections/tasks");
log("unauthenticated_tasks", { status: unauth.status, body: unauth.json });

// ---------- summary ----------
const checks = {
  "B cannot see A workspace in list": ev.CHECK_B_does_not_see_A_ws?.pass === true,
  "IDOR B->A GET task blocked (404 expected)": ev.IDOR_B_get_task_of_A?.status === 404,
  "IDOR B->A PUT task blocked (404 expected)": ev.IDOR_B_put_task_of_A?.status === 404,
  "IDOR B->A GET lead blocked (404 expected)": ev.IDOR_B_get_lead_of_A?.status === 404,
  "B task list does not leak A task": ev.B_tasks_list?.leaked === false,
  "B lead list does not leak A lead": ev.B_leads_list?.leaked === false,
  "B switch into A workspace blocked (403/404 expected)": ev.B_switch_into_A_workspace?.status !== 200,
  "CSRF foreign origin blocked (403)": ev.CSRF_foreign_origin?.status === 403,
  "bad login rejected (401)": ev.bad_login?.status === 401,
  "unauthenticated API blocked (401/503)": [401, 503].includes(ev.unauthenticated_tasks?.status)
};
console.log("=== VERDICTS ===");
for (const [k, v] of Object.entries(checks)) console.log(`${v ? "PASS" : "FAIL"}  ${k}`);
console.log("=== EVIDENCE ===");
console.log(JSON.stringify(ev, null, 2));
