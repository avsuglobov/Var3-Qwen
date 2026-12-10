import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.AIWS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "aiws-audit-"));

import { beforeEach, describe, expect, it } from "vitest";
import { logAudit, readAuditEntries, auditCsv, AUDIT_ACTIONS, resetAuditLogForTests } from "@/lib/server/audit-log";
import { createSession, SESSION_COOKIE } from "@/lib/server/auth";
import { readAuthBlock, writeAuthBlock, writeCredentials } from "@/lib/server/secrets";
import { getServerStore } from "@/lib/server/store";
import { createWorkspace } from "@/lib/server/workspaces";
import { runWithWorkspace } from "@/lib/server/workspaces/context";
import { GET as auditGet } from "@/app/api/audit-log/route";
import { GET as auditExportGet } from "@/app/api/audit-log/export/route";
import { POST as collectionPost } from "@/app/api/collections/[collection]/route";
import { PUT as collectionPut, DELETE as collectionDelete } from "@/app/api/collections/[collection]/[id]/route";
import { PUT as credentialsPut } from "@/app/api/integrations/credentials/route";
import { PUT as messengerPut } from "@/app/api/messenger/config/route";
import { PATCH as userPatch } from "@/app/api/auth/users/[id]/route";
import { read as readSource } from "./helpers";

/**
 * Волна 3, Шаг 10: журнал аудита действий (Configuration Audit Log). Неизменяемые события
 * в рамках воркспейса: AI-сотрудники и approvalRule, ключи интеграций (в записи — только
 * маски и имена полей, без значений), вебхуки, мессенджеры, LLM-провайдеры, роли, 2FA.
 * Маршрутов изменения/удаления записей у журнала НЕТ (структурная проверка исходников);
 * чтение и экспорт CSV — только admin. Изоляция по workspaceId — по файлу журнала.
 */

const json = (body: unknown, method = "POST", headers: Record<string, string> = {}): Request =>
  new Request("http://x/api", { method, headers: { "content-type": "application/json", ...headers }, body: method === "GET" ? undefined : JSON.stringify(body) });

beforeEach(async () => {
  getServerStore().setFaults({ fail: false, latencyMs: 0 });
  await getServerStore().api.data.reset();
  writeCredentials({ version: 1, credentials: {} }); // открытый режим для маршрутов коллекций
  resetAuditLogForTests(); // журнал вне снимка — чистится отдельно (API-очистки у журнала нет)
});

describe("волна 3, шаг 10: записи аудита", () => {
  it("logAudit фиксирует все обязательные поля; без запроса автор — «Система», IP неизвестен", () => {
    const entry = logAudit({ action: "agent.create", targetType: "agent", targetId: "ag-1", summary: "Создан AI-сотрудник «Продажи»" });
    expect(entry).not.toBeNull();
    expect(entry!.ts).toBeGreaterThan(0);
    expect(entry!.actorUserId).toBeNull();
    expect(entry!.actorName).toBe("Система");
    expect(entry!.action).toBe("agent.create");
    expect(entry!.targetType).toBe("agent");
    expect(entry!.targetId).toBe("ag-1");
    expect(entry!.summary).toContain("Продажи");
    expect(entry!.ip).toBeNull();
    expect(entry!.id).toMatch(/^aud-/);
  });

  it("читается новыми сверху; фильтры по действию и по пользователю", () => {
    logAudit({ action: "agent.create", targetType: "agent", targetId: "a", summary: "первая", req: json({}) });
    logAudit({ action: "webhook.create", targetType: "webhook", targetId: "h", summary: "вторая", req: json({}) });
    logAudit({ action: "agent.create", targetType: "agent", targetId: "b", summary: "третья", req: json({}) });
    const all = readAuditEntries();
    expect(all.map((e) => e.summary)).toEqual(["третья", "вторая", "первая"]);
    expect(readAuditEntries({ action: "agent.create" })).toHaveLength(2);
    expect(readAuditEntries({ action: "all" })).toHaveLength(3);
    // Фильтр по автору: без сессии автор пуст — фильтр по логину отбирает только его записи.
    expect(readAuditEntries({ actor: "admin@example.com" })).toHaveLength(0);
  });

  it("сессия пользователя → actorUserId/actorLogin и IP запроса в записи", () => {
    writeAuthBlock({
      users: [
        {
          id: "u-admin-1",
          login: "admin@example.com",
          passHash: "h".repeat(16),
          passSalt: "s".repeat(8),
          role: "admin",
          createdAt: Date.now()
        }
      ],
      sessions: [],
      fails: [],
      apiKeys: [],
      audit: []
    });
    const auth = readAuthBlock()!;
    // createSession сам дописывает сессию в блок auth и сохраняет его.
    const token = createSession(auth, "u-admin-1");
    const req = json({}, "POST", { cookie: `${SESSION_COOKIE}=${token}`, "x-forwarded-for": "203.0.113.7" });
    const entry = logAudit({ action: "security.2fa", targetType: "user", targetId: "u-admin-1", summary: "2FA включена", req });
    expect(entry!.actorUserId).toBe("u-admin-1");
    expect(entry!.actorLogin).toBe("admin@example.com");
    expect(entry!.ip).toBe("203.0.113.7");
    expect(readAuditEntries({ actor: "admin@example.com" })).toHaveLength(1);
  });

  it("изоляция воркспейсов: записи именованного воркспейса не видны в default", async () => {
    logAudit({ action: "agent.create", targetType: "agent", targetId: "default-1", summary: "в default" });
    const ws = await createWorkspace("Компания Аудита");
    await runWithWorkspace(ws.id, () => {
      logAudit({ action: "messenger.update", targetType: "messenger", targetId: null, summary: "в workspace" });
      return null;
    });
    expect(readAuditEntries().map((e) => e.summary)).toEqual(["в default"]);
    const wsEntries = await runWithWorkspace(ws.id, () => readAuditEntries());
    expect(wsEntries.map((e) => e.summary)).toEqual(["в workspace"]);
  });
});

describe("волна 3, шаг 10: CSV-экспорт и API", () => {
  it("CSV: заголовок, экранирование кавычек и точка с запятой в описании", () => {
    logAudit({ action: "agent.update", targetType: "agent", targetId: "ag-9", summary: 'Правила: «a»; mode — approve' });
    const csv = auditCsv(readAuditEntries());
    const lines = csv.split("\n");
    expect(lines[0]).toBe("ts;datetime;actorUserId;actorLogin;action;targetType;targetId;summary;ip");
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain("agent.update");
    expect(lines[1]).toContain('"Правила: «a»; mode — approve"');
    expect(lines[1]).not.toMatch(/(^|;)Правила: «a»; mode — approve(;|$)/); // значение в кавычках
  });

  it("GET /api/audit-log — только admin; реестр действий отдаётся целиком", async () => {
    logAudit({ action: "webhook.delete", targetType: "webhook", targetId: "h1", summary: "удалён" });
    const res = await auditGet(new Request("http://x/api/audit-log?action=all&actor=all"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { entries: Array<{ action: string }>; actions: Array<{ id: string }> };
    expect(body.entries).toHaveLength(1);
    expect(body.actions.map((a) => a.id)).toEqual(AUDIT_ACTIONS.map((a) => a.id));
    // Фильтр по действию работает на уровне API.
    const filtered = await auditGet(new Request("http://x/api/audit-log?action=webhook.delete"));
    const filteredBody = (await filtered.json()) as { entries: Array<{ action: string }> };
    expect(filteredBody.entries).toHaveLength(1);
    expect(filteredBody.entries[0]!.action).toBe("webhook.delete");
  });

  it("GET /api/audit-log/export — CSV с content-disposition; фильтры применяются", async () => {
    logAudit({ action: "agent.create", targetType: "agent", targetId: "ag-x", summary: "экспортируемая" });
    logAudit({ action: "webhook.create", targetType: "webhook", targetId: "h-x", summary: "не попадёт" });
    const res = await auditExportGet(new Request("http://x/api/audit-log/export?action=agent.create"));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toContain(".csv");
    const csv = await res.text();
    expect(csv).toContain("экспортируемая");
    expect(csv).not.toContain("не попадёт");
  });

  it("журнал неизменяем: у маршрутов аудита нет методов записи (структурная проверка)", () => {
    for (const file of ["app/api/audit-log/route.ts", "app/api/audit-log/export/route.ts"]) {
      const src = readSource(file);
      expect(src).not.toMatch(/export async function (POST|PUT|PATCH|DELETE)\b/);
    }
  });
});

describe("волна 3, шаг 10: события аудита из маршрутов", () => {
  it("создание, правка и удаление AI-сотрудника + изменение approvalRule", async () => {
    const created = await collectionPost(json({ id: "ag-audit", name: "Аудит-бот", role: "support", status: "idle", monogram: "АБ", summary: "", instruction: "", funnelId: null, channels: [], knowledge: [], funnel: [], approvals: [{ action: "Любые действия ИИ", mode: "approve", note: "" }] }), { params: Promise.resolve({ collection: "agents" }) });
    expect(created.status).toBe(201);
    let entries = readAuditEntries();
    expect(entries[0]?.action).toBe("agent.create");
    expect(entries[0]?.targetId).toBe("ag-audit");

    const updated = await collectionPut(json({ instruction: "Новая инструкция" }, "PUT"), { params: Promise.resolve({ collection: "agents", id: "ag-audit" }) });
    expect(updated.status).toBe(200);
    entries = readAuditEntries();
    expect(entries[0]?.action).toBe("agent.update");
    expect(entries[0]?.summary).toContain("instruction");

    const approval = await collectionPut(json({ approvals: [{ action: "Любые действия ИИ", mode: "auto", note: "" }] }, "PUT"), { params: Promise.resolve({ collection: "agents", id: "ag-audit" }) });
    expect(approval.status).toBe(200);
    entries = readAuditEntries();
    expect(entries[0]?.action).toBe("approval.rule.update");
    expect(entries[0]?.summary).toContain("auto");

    const removed = await collectionDelete(new Request("http://x", { method: "DELETE" }), { params: Promise.resolve({ collection: "agents", id: "ag-audit" }) });
    expect(removed.status).toBe(204);
    entries = readAuditEntries();
    expect(entries[0]?.action).toBe("agent.delete");
    expect(entries[0]?.summary).toContain("Аудит-бот");
  });

  it("ключи интеграции: в записи только имена полей и маски — значения секретов не попадают", async () => {
    const res = await credentialsPut(json({ integrationId: "int-amocrm", fields: { accessToken: "SUPER-SECRET-KEY-VALUE-123456", subdomain: "mycompany" } }, "PUT"));
    expect(res.status).toBe(200);
    const entries = readAuditEntries();
    expect(entries[0]?.action).toBe("integration.keys.update");
    expect(entries[0]?.summary).toContain("accessToken (маска)");
    expect(entries[0]?.summary).toContain("subdomain");
    expect(entries[0]?.summary).not.toContain("SUPER-SECRET-KEY-VALUE-123456");
  });

  it("мессенджеры: сохранение каналов — событие messenger.update с провайдером, без API-ключей", async () => {
    const res = await messengerPut(json({ channels: [{ name: "WhatsApp продажи", provider: "wazzup24", apiKey: "SECRET-AGGREGATOR-KEY-999", channelId: "ch-1" }] }, "PUT"));
    expect(res.status).toBe(200);
    const entries = readAuditEntries();
    expect(entries[0]?.action).toBe("messenger.update");
    expect(entries[0]?.summary).toContain("wazzup24");
    expect(entries[0]?.summary).toContain("WhatsApp продажи");
    expect(entries[0]?.summary).not.toContain("SECRET-AGGREGATOR-KEY-999");
  });

  it("роли пользователей: смена роли админом — событие member.role.update со старой и новой ролью", async () => {
    writeAuthBlock({
      users: [
        { id: "u-admin", login: "root@example.com", passHash: "h".repeat(16), passSalt: "s".repeat(8), role: "admin", createdAt: Date.now() },
        { id: "u-2", login: "manager@example.com", passHash: "h".repeat(16), passSalt: "s".repeat(8), role: "manager", createdAt: Date.now() }
      ],
      sessions: [],
      fails: [],
      apiKeys: [],
      audit: []
    });
    const auth = readAuthBlock()!;
    const token = createSession(auth, "u-admin");
    const req = json({ role: "viewer" }, "PATCH", { cookie: `${SESSION_COOKIE}=${token}` });
    const res = await userPatch(req, { params: Promise.resolve({ id: "u-2" }) });
    expect(res.status).toBe(200);
    const entries = readAuditEntries();
    expect(entries[0]?.action).toBe("member.role.update");
    expect(entries[0]?.summary).toContain("manager → viewer");
    expect(entries[0]?.actorLogin).toBe("root@example.com");
  });
});
