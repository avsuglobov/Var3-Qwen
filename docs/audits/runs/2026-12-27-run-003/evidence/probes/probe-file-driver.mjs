#!/usr/bin/env node
/**
 * RUN-003 PROBE — file-драйвер (dev/демо-контур): AUDIT-010 (публичные маршруты 404),
 * AUDIT-011 (авторизованный режим на file), AUDIT-001/005 (FIXED-подтверждения),
 * CSRF/cookie-флаги. Запускать против сервера на AIWS_DB_DRIVER=file.
 */
const BASE_URL = process.env.PROBE_BASE_URL || "http://127.0.0.1:3210";
const ORIGIN = BASE_URL;
const out = [];
const log = (k, v) => { out.push(`${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`); };

function jar() {
  let cookie = "";
  return {
    headers(extra = {}) {
      return { "Content-Type": "application/json", Origin: ORIGIN, ...(cookie ? { Cookie: cookie } : {}), ...extra };
    },
    absorb(res) {
      const sc = res.headers.get("set-cookie");
      if (sc) {
        const parts = sc.split(",").map((s) => s.split(";")[0].trim()).filter(Boolean);
        const map = {};
        for (const p of parts) { const i = p.indexOf("="); map[p.slice(0, i)] = p; }
        const e = Object.entries(map);
        if (e.length) cookie = e.map(([, v]) => v).join("; ");
      }
    }
  };
}
async function req(j, method, path, body, extraHeaders) {
  const res = await fetch(`${BASE_URL}${path}`, {
    method, headers: j.headers(extraHeaders),
    body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual"
  });
  j.absorb(res);
  let text = "";
  try { text = await res.text(); } catch { /* empty */ }
  const setCookie = res.headers.get("set-cookie") || "";
  return { status: res.status, body: text.slice(0, 400), setCookie };
}

(async () => {
  log("META_base", BASE_URL);
  // AUDIT-010 (open mode до bootstrap): создать вебхук → 201; публичный приём → 404 на file
  const open = jar();
  let r = await req(open, "POST", "/api/hooks", { name: "run003-hook" });
  log("F7_hook_created_status", r.status);
  log("F7_hook_created_body", r.body.slice(0, 220));
  const hook = JSON.parse(r.body || "{}") || {};
  const publicPath = `/api/hook/${hook.id}`;
  const secretHeader = { "X-Webhook-Secret": String(hook.secret || "") };
  log("F7_hook_publicPath", publicPath);
  const anon = jar();
  r = await req(anon, "POST", publicPath, { event: "lead.created", payload: { hello: "run003" } }, secretHeader);
  log("F8_public_webhook_receive_status", r.status);
  log("F8_public_webhook_receive_body", r.body.slice(0, 160));
  log("F8_expectation", "на postgres — 200 (run-002 B9); file-драйвер — 404 (AUDIT-010)");

  const admin = jar();
  // AUDIT-001 (FIXED confirm): bootstrap → users fields only id/login/role/createdAt
  r = await req(admin, "POST", "/api/auth/bootstrap", { login: "file-admin-run003", password: "FileRun003!Adm", password2: "FileRun003!Adm" });
  log("F1_bootstrap_status", r.status);
  log("F1_bootstrap_body_fields", Object.keys(JSON.parse(r.body || "{}").user || {}));
  r = await req(admin, "POST", "/api/auth/login", { login: "file-admin-run003", password: "FileRun003!Adm" });
  log("F2_login_status", r.status);
  log("F2_cookie_flags", r.setCookie.slice(0, 200));

  // AUDIT-005 (FIXED confirm): data routes without workspace → 403
  r = await req(admin, "GET", "/api/collections/leads");
  log("F3_leads_without_workspace_status", r.status);
  log("F3_leads_without_workspace_body", r.body.slice(0, 160));

  // AUDIT-011: workspaces discovery / platform checks → 503 на file
  r = await req(admin, "GET", "/api/workspaces");
  log("F4_workspaces_discovery_status", r.status);
  log("F4_workspaces_discovery_body", r.body.slice(0, 160));
  r = await req(admin, "GET", "/api/auth/users");
  log("F5_users_status", r.status);
  r = await req(admin, "POST", "/api/workspaces/switch", { workspaceId: "00000000-0000-4000-8000-000000000001" });
  log("F6_switch_status", r.status);

  // CSRF: чужой Origin → 403
  r = await req(admin, "POST", "/api/collections/leads", { id: "LD-F1", name: "x", channel: "telegram", stageId: "new", funnelId: "fn-sales", agentId: "ag-sales", value: 1, note: "csrf-test", events: [] }, { Origin: "https://evil.example" });
  log("F9_csrf_foreign_origin_status", r.status);
  log("F9_csrf_expectation", "403");

  // Rate limit: 8 подряд неверных логинов → 429 на 10-м
  const rl = jar();
  let last = 0;
  for (let i = 0; i < 12; i++) {
    r = await req(rl, "POST", "/api/auth/login", { login: "file-admin-run003", password: `wrong-${i}` });
    last = r.status;
    if (r.status === 429) break;
  }
  log("F10_login_rate_limit_final_status", last);
  log("F10_rate_limit_expectation", "429");

  log("PROBE_FILE_DONE", new Date().toISOString());
  const { writeFileSync } = await import("node:fs");
  writeFileSync(process.env.PROBE_OUT || "/tmp/probe-run003-file-driver.out", out.join("\n") + "\n");
  console.log(out.join("\n"));
  process.exit(0);
})().catch((e) => { console.error("PROBE_ERROR", e); process.exit(1); });
