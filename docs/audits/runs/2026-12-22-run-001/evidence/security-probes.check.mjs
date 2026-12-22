#!/usr/bin/env node
/* security-probes.check.mjs — VAR3-QWEN audit run-001 security & SaaS probes.
 * Requires an admin session (bootstrap happens here if auth block is absent).
 */
const BASE = process.env.BASE_URL || "http://127.0.0.1:3215";
const STAMP = Date.now();
const ev = {};

async function req(path, { method = "GET", body, cookie, origin, key, headers = {} } = {}) {
  const h = { "content-type": "application/json", ...headers };
  if (cookie) h.cookie = cookie;
  if (origin) h.origin = origin;
  if (key) { h["x-api-key"] = key; }
  const res = await fetch(BASE + path, { method, headers: h, body: body === undefined ? undefined : (typeof body === "string" ? body : JSON.stringify(body)), redirect: "manual" });
  const setCookie = (res.headers.getSetCookie?.() ?? [res.headers.get("set-cookie")].filter(Boolean))[0] ?? "";
  let text = "";
  try { text = await res.text(); } catch {}
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: res.status, json, text, headers: Object.fromEntries(res.headers.entries()), setCookie };
}
const cookieOf = (r) => (r.setCookie || "").split(";")[0];

// ---------- setup: bootstrap admin ----------
const login = `audit-sec-${STAMP}`;
const boot = await req("/api/auth/bootstrap", { method: "POST", body: { login, password: "AuditPass-2026-X", password2: "AuditPass-2026-X" } });
ev.bootstrap = { status: boot.status, ok: boot.json?.ok, hasCookie: !!(boot.setCookie || "").split(";")[0], cookieHead: ((boot.setCookie || "").split(";")[0] || "").slice(0, 40), rawKeys: Object.keys(boot.json || {}) };
const cookie = cookieOf(boot);
const wsList = await req("/api/workspaces", { cookie });
const wsId = wsList.json?.workspaces?.[0]?.id;
await req("/api/workspaces/switch", { method: "POST", cookie, body: { workspaceId: wsId } });

// ---------- 1. GET /api/auth/users: hash material exposure ----------
const users = await req("/api/auth/users", { cookie });
const u0 = (users.json?.users || [])[0] || {};
ev.users_get_exposure = {
  status: users.status,
  count: users.json?.users?.length,
  fields_of_first_user: Object.keys(u0),
  leaks_passHash: "passHash" in u0,
  leaks_passSalt: "passSalt" in u0,
  leaks_backupCodes: "backupCodes" in u0 && (u0.backupCodes || []).length >= 0
};

// ---------- 2. login rate limit: 11 requests in a minute ----------
let got429 = false; let statuses = [];
for (let i = 0; i < 11; i++) {
  const r = await req("/api/auth/login", { method: "POST", body: { login: "nosuchuser-rl", password: "WrongPass-000" } });
  statuses.push(r.status);
  if (r.status === 429) got429 = true;
}
ev.login_rate_limit = { statuses, got429 };

// ---------- 3. API key flow (v1 open API) ----------
const mkKey = await req("/api/api-keys", { method: "POST", cookie, body: { label: `audit-key-${STAMP}` } });
ev.api_key_create = { status: mkKey.status, fields: Object.keys(mkKey.json || {}), hasFullKey: typeof mkKey.json?.key === "string" && mkKey.json.key.startsWith("aiws_") };
const apiKey = mkKey.json?.key;
if (apiKey) {
  const v1leads = await req("/api/v1/collections/leads", { key: apiKey });
  ev.v1_with_key = { status: v1leads.status, isArray: Array.isArray(v1leads.json) };
  const v1bad = await req("/api/v1/collections/leads", { key: "aiws_invalid_000" });
  ev.v1_bad_key = { status: v1bad.status, body: v1bad.json };
  const v1none = await req("/api/v1/collections/leads", {});
  ev.v1_no_key = { status: v1none.status };
  const v1write = await req("/api/v1/collections/leads", { method: "POST", key: apiKey, body: { id: `LD-V1-${STAMP}`, name: "v1 lead", channel: "email", stageId: "new" } });
  ev.v1_write_with_key = { status: v1write.status, body: v1write.json };
}

// ---------- 4. XSS payload through API (stored; rendering checked separately) ----------
const xss = await req("/api/collections/tasks", { method: "POST", cookie, body: { id: `xss-${STAMP}`, title: `<script>window.__xss=1</script><img src=x onerror=window.__xss=2>`, done: false, priority: "high" } });
ev.xss_stored_payload = { status: xss.status, echo_title: xss.json?.title === `<script>window.__xss=1</script><img src=x onerror=window.__xss=2>` };

// ---------- 5. path traversal / unknown collection slug ----------
const trav = await req("/api/collections/..%2f..%2fsecrets", {});
ev.path_traversal = { status: trav.status, body: trav.json };
const trav2 = await req("/api/collections/leads%00", {});
ev.null_byte_slug = { status: trav2.status };

// ---------- 6. billing surfaces (SaaS plan/billing readiness) ----------
const billingInvoices = await req("/api/billing/invoices", { cookie });
ev.billing_invoices = { status: billingInvoices.status, body: billingInvoices.json };
const billingPlans = await req("/api/billing/plans", { cookie });
ev.billing_plans = { status: billingPlans.status, body: billingPlans.json };
const usageAi = await req("/api/analytics/ai", { cookie });
ev.analytics_ai = { status: usageAi.status, body: usageAi.json };

// ---------- 7. AI usage metering: usage block without provider ----------
const aiReply = await req("/api/ai/reply", { method: "POST", cookie, body: { conversationId: `conv-${STAMP}`, message: "test" } });
ev.ai_reply_no_provider = { status: aiReply.status, body: aiReply.json };
const aiStatus = await req("/api/ai/status", { cookie });
ev.ai_status = { status: aiStatus.status, body: aiStatus.json };

// ---------- 8. workspace create + plan field ----------
const mkWs = await req("/api/workspaces", { method: "POST", cookie, body: { name: `AuditWs-${STAMP}` } });
ev.workspace_create = { status: mkWs.status, body: mkWs.json };

// ---------- 9. audit log surfaced ----------
const auditLog = await req("/api/audit-log", { cookie });
ev.audit_log = { status: auditLog.status, count: Array.isArray(auditLog.json) ? auditLog.json.length : (auditLog.json?.entries?.length ?? null), sample: Array.isArray(auditLog.json) ? auditLog.json.slice(0, 2) : auditLog.json?.entries?.slice?.(0, 2) ?? null };

// ---------- 10. secrets not in snapshot/export ----------
const exported = await req("/api/export", { cookie });
let exportLeaks = null;
if (exported.status === 200 && exported.text) {
  try {
    const parsed = JSON.parse(exported.text);
    const s = JSON.stringify(parsed);
    exportLeaks = { has_session_tokens: /aiws_session|"sessions"|passHash|passSalt|apiKeys/.test(s), keys: Object.keys(parsed).slice(0, 15) };
  } catch { exportLeaks = { error: "not json" }; }
}
ev.export_snapshot = { status: exported.status, probe: exportLeaks };

console.log(JSON.stringify(ev, null, 2));
