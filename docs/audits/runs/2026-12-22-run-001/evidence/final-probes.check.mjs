#!/usr/bin/env node
/* final-probes.check.mjs — run-001 supplementary probes: API key lifecycle, export snapshot, traversal with auth. */
const BASE = process.env.BASE_URL || "http://127.0.0.1:3222";
const STAMP = Date.now();
const ev = {};
async function req(path, { method = "GET", body, cookie, key } = {}) {
  const h = { "content-type": "application/json" };
  if (cookie) h.cookie = cookie;
  if (key) h["x-api-key"] = key;
  const res = await fetch(BASE + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
  const setCookie = (res.headers.getSetCookie?.() ?? [res.headers.get("set-cookie")].filter(Boolean))[0] ?? "";
  const text = await res.text().catch(() => "");
  let json = null; try { json = JSON.parse(text); } catch {}
  return { status: res.status, json, text, setCookie };
}
const boot = await req("/api/auth/bootstrap", { method: "POST", body: { login: `audit-fin-${STAMP}`, password: "AuditPass-2026-F", password2: "AuditPass-2026-F" } });
const cookie = (boot.setCookie || "").split(";")[0];
const wsList = await req("/api/workspaces", { cookie });
const wsId = wsList.json?.workspaces?.[0]?.id;
await req("/api/workspaces/switch", { method: "POST", cookie, body: { workspaceId: wsId } });

// 1. API key lifecycle
const mk = await req("/api/api-keys", { method: "POST", cookie, body: { name: `audit-key-${STAMP}` } });
ev.api_key_create = { status: mk.status, hasFullKey: typeof mk.json?.key === "string" && mk.json.key.startsWith("aiws_"), fields: Object.keys(mk.json || {}) };
const key = mk.json?.key;
if (key) {
  const list = await req("/api/api-keys", { cookie });
  ev.api_key_list = { status: list.status, keyExposed: JSON.stringify(list.json).includes(key), hashesOnly: !JSON.stringify(list.json).includes(key) && JSON.stringify(list.json).includes("prefix") };
  const v1 = await req("/api/v1/collections/tasks", { key });
  ev.v1_get_with_key = { status: v1.status, isArray: Array.isArray(v1.json) };
  const v1bad = await req("/api/v1/collections/tasks", { key: "aiws_00000000000000000000000000000000" });
  ev.v1_bad_key = { status: v1bad.status };
  const v1write = await req("/api/v1/collections/tasks", { method: "POST", key, body: { id: `v1-${STAMP}`, title: "v1-key-write", done: false, priority: "low" } });
  ev.v1_write = { status: v1write.status, body: v1write.json };
  const v1audit = await req("/api/api-keys/audit", { cookie });
  ev.v1_audit = { status: v1audit.status, count: (v1audit.json?.items || v1audit.json || []).length };
}

// 2. workspace snapshot export: secret leak probe
const exp = await req("/api/data/export", { cookie });
let probe = null;
if (exp.text) {
  const s = exp.text;
  probe = {
    status: exp.status,
    bytes: s.length,
    leaks_passHash: s.includes("passHash"),
    leaks_session_tokens: s.includes('"sessions"'),
    leaks_api_key_hash: s.includes("keyHash"),
    leaks_master: s.includes("AIWS_MASTER"),
    top_keys: (() => { try { return Object.keys(JSON.parse(s)).slice(0, 10); } catch { return null; } })()
  };
}
ev.workspace_export = probe;

// 3. path traversal & null byte WITH auth
const trav = await req("/api/collections/..%2f..%2fsecrets", { cookie });
ev.traversal_authed = { status: trav.status, body: trav.json };
const nb = await req("/api/collections/tasks%00extra", { cookie });
ev.nullbyte_authed = { status: nb.status };

// 4. role enforcement: viewer cannot write — create viewer, login, try POST
const mkv = await req("/api/auth/users", { method: "POST", cookie, body: { login: `audit-view-${STAMP}`, password: "ViewPass-2026-V", password2: "ViewPass-2026-V", role: "viewer" } });
ev.viewer_created = { status: mkv.status };
const vlogin = await req("/api/auth/login", { method: "POST", body: { login: `audit-view-${STAMP}`, password: "ViewPass-2026-V" } });
const vcookie = (vlogin.setCookie || "").split(";")[0];
const vget = await req("/api/collections/tasks", { cookie: vcookie });
const vpost = await req("/api/collections/tasks", { method: "POST", cookie: vcookie, body: { title: "viewer write attempt", done: false, priority: "low" } });
ev.viewer_role = { get_status: vget.status, post_status: vpost.status, post_body: vpost.json };

console.log(JSON.stringify(ev, null, 2));
