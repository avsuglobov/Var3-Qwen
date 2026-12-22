#!/usr/bin/env node
/* same-user-2ws.check.mjs — exact replication of the earlier session's IDOR scenario:
 * ONE admin user, TWO workspaces (A = auto "Основное", B = created), task created in A
 * context, session switched to B, then cross-tenant GET/PUT attempted.
 */
const BASE = process.env.BASE_URL || "http://127.0.0.1:3225";
const STAMP = Date.now();
const ev = {};
async function req(path, { method = "GET", body, cookie } = {}) {
  const h = { "content-type": "application/json" };
  if (cookie) h.cookie = cookie;
  const res = await fetch(BASE + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
  const setCookie = (res.headers.getSetCookie?.() ?? [])[0] ?? "";
  const text = await res.text().catch(() => "");
  let json = null; try { json = JSON.parse(text); } catch {}
  return { status: res.status, json, text, setCookie };
}
const cookieOf = (r) => (r.setCookie || "").split(";")[0];

// 1. bootstrap ONE admin (same as earlier session)
const boot = await req("/api/auth/bootstrap", { method: "POST", body: { login: `audit-1u-${STAMP}`, password: "AuditPass-2026-S", password2: "AuditPass-2026-S" } });
const cookie = cookieOf(boot);
ev.bootstrap = { status: boot.status, ok: boot.json?.ok };

// 2. list workspaces (auto "Основное" = A)
const ws1 = await req("/api/workspaces", { cookie });
const wsA = ws1.json?.workspaces?.[0]?.id;
ev.ws_list1 = { activeWorkspaceId: ws1.json?.activeWorkspaceId, wsA, count: ws1.json?.workspaces?.length };

// 3. switch to A
const swA = await req("/api/workspaces/switch", { method: "POST", cookie, body: { workspaceId: wsA } });
ev.switch_a = { status: swA.status, active: swA.json?.activeWorkspaceId };

// 4. verify session context is now A
const ws2 = await req("/api/workspaces", { cookie });
ev.ws_list_after_switch = { activeWorkspaceId: ws2.json?.activeWorkspaceId };

// 5. create task in A context
const taskId = `t-${STAMP}`;
const mk = await req("/api/collections/tasks", { method: "POST", cookie, body: { id: taskId, title: "TenantA-Secret-Task", done: false, priority: "high" } });
ev.task_created = { status: mk.status, id: mk.json?.id };
const listA = await req("/api/collections/tasks", { cookie });
ev.tasks_in_A = { count: Array.isArray(listA.json) ? listA.json.length : null, has: Array.isArray(listA.json) && listA.json.some(t => t.id === taskId) };

// 6. create workspace B (same user)
const mkB = await req("/api/workspaces", { method: "POST", cookie, body: { name: `audit-ws-b-${STAMP}` } });
const wsB = mkB.json?.workspace?.id;
ev.ws_create_b = { status: mkB.status, wsB };

// 7. check active workspace after create (does it reset?)
const ws3 = await req("/api/workspaces", { cookie });
ev.ws_list_after_create_b = { activeWorkspaceId: ws3.json?.activeWorkspaceId, count: ws3.json?.workspaces?.length };

// 8. switch to B
const swB = await req("/api/workspaces/switch", { method: "POST", cookie, body: { workspaceId: wsB } });
ev.switch_b = { status: swB.status, active: swB.json?.activeWorkspaceId };

// 9. verify context is B
const ws4 = await req("/api/workspaces", { cookie });
ev.ws_list_after_switch_b = { activeWorkspaceId: ws4.json?.activeWorkspaceId };

// 10. IDOR: GET task of A from B context
const idorGet = await req(`/api/collections/tasks/${taskId}`, { cookie });
ev.IDOR_B_get_task = { status: idorGet.status, body: idorGet.json };

// 11. IDOR: list tasks from B
const listB = await req("/api/collections/tasks", { cookie });
ev.tasks_in_B = { count: Array.isArray(listB.json) ? listB.json.length : null, leaked: Array.isArray(listB.json) && listB.json.some(t => t.id === taskId) };

// 12. IDOR: PUT task of A from B
const idorPut = await req(`/api/collections/tasks/${taskId}`, { method: "PUT", cookie, body: { title: "HACKED-FROM-B", done: true, priority: "low" } });
ev.IDOR_B_put_task = { status: idorPut.status, body: idorPut.json };

// 13. switch back to A and verify integrity
const swA2 = await req("/api/workspaces/switch", { method: "POST", cookie, body: { workspaceId: wsA } });
const taskA = await req(`/api/collections/tasks/${taskId}`, { cookie });
ev.A_task_integrity = { status: taskA.status, title: taskA.json?.title, hacked: taskA.json?.title === "HACKED-FROM-B" };

// verdicts
console.log("=== VERDICTS (same-user, two workspaces) ===");
console.log(`${ev.ws_list_after_switch?.activeWorkspaceId === wsA ? "PASS" : "FAIL"}  switch A sets context to ws-A`);
console.log(`${ev.tasks_in_A?.has === true ? "PASS" : "FAIL"}  task created and visible in A`);
console.log(`${ev.ws_list_after_create_b?.activeWorkspaceId === wsA ? "PASS" : "NOTE"}  create B does not reset active (was ${ev.ws_list_after_create_b?.activeWorkspaceId})`);
console.log(`${ev.ws_list_after_switch_b?.activeWorkspaceId === wsB ? "PASS" : "FAIL"}  switch B sets context to ws-B`);
console.log(`${ev.IDOR_B_get_task?.status === 404 ? "PASS" : "FAIL"}  IDOR B->A GET blocked (404 expected, got ${ev.IDOR_B_get_task?.status})`);
console.log(`${ev.tasks_in_B?.leaked === false ? "PASS" : "FAIL"}  B task list does not leak A task`);
console.log(`${ev.IDOR_B_put_task?.status === 404 ? "PASS" : "FAIL"}  IDOR B->A PUT blocked (404 expected, got ${ev.IDOR_B_put_task?.status})`);
console.log(`${ev.A_task_integrity?.hacked === false ? "PASS" : "FAIL"}  A task not tampered (title=${ev.A_task_integrity?.title})`);
console.log("=== EVIDENCE ===");
console.log(JSON.stringify(ev, null, 2));
