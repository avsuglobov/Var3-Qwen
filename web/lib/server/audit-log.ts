import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DEFAULT_WORKSPACE_ID, currentWorkspaceId } from "@/lib/server/workspaces/context";
import { apiContextOf, ipOf } from "@/lib/server/auth";
import { readAuthBlock } from "@/lib/server/secrets";

/**
 * Журнал аудита изменений конфигурации (Волна 3, Шаг 10). Неизменяемые события в рамках
 * воркспейса: создание/правка/удаление AI-сотрудников и правил согласования, ключи
 * интеграций, вебхуки, мессенджеры и LLM-провайдеры, роли пользователей, 2FA и сессии.
 * Каждая запись фиксирует момент, автора (id + логин), действие, цель, честное описание
 * (БЕЗ секретных значений — только маски и имена полей) и IP запроса.
 *
 * Хранение — файл .data/audit/<workspaceId>.json (последние 5000 записей, режим 0600,
 * вне снимка и экспорта данных, как secrets): записи только добавляются — маршрутов
 * изменения/удаления у журнала НЕТ (GET /api/audit-log и экспорт CSV — только чтение,
 * доступно только админу воркспейса). Изоляция по workspaceId — по имени файла.
 */

export interface AuditEntry {
  id: string;
  /** Момент события, мс. */
  ts: number;
  actorUserId: string | null;
  /** Логин автора (в этой системе он же адрес учётной записи). */
  actorLogin: string | null;
  /** Кто действовал: «Система» — фоновые процессы без запроса пользователя. */
  actorName: string | null;
  action: AuditAction;
  targetType: string;
  targetId: string | null;
  /** Честное человекочитаемое описание без секретных значений. */
  summary: string;
  ip: string | null;
}

/** Реестр действий аудита (для UI-фильтра и единых текстов). */
export const AUDIT_ACTIONS = [
  { id: "agent.create", title: "Создание AI-сотрудника" },
  { id: "agent.update", title: "Изменение AI-сотрудника" },
  { id: "agent.delete", title: "Удаление AI-сотрудника" },
  { id: "approval.rule.update", title: "Изменение правил согласования" },
  { id: "integration.keys.update", title: "Изменение ключей интеграции" },
  { id: "webhook.create", title: "Создание вебхука" },
  { id: "webhook.update", title: "Изменение вебхука" },
  { id: "webhook.delete", title: "Удаление вебхука" },
  { id: "messenger.update", title: "Изменение мессенджеров" },
  { id: "llm.provider.update", title: "Изменение LLM-провайдеров" },
  { id: "member.role.update", title: "Изменение ролей пользователей" },
  { id: "member.profile.update", title: "Изменение профиля учётной записи" },
  { id: "security.2fa", title: "Настройка 2FA" },
  { id: "security.password", title: "Смена пароля" },
  { id: "security.sessions", title: "Управление сессиями" },
  // Этап 2: аудит входа/выхода/неудачных попыток (события безопасности доступа)
  { id: "auth.login", title: "Вход в систему" },
  { id: "auth.login.failed", title: "Неудачная попытка входа" },
  { id: "auth.logout", title: "Выход из системы" },
  { id: "billing.payment", title: "Оплата счёта (онлайн)" },
  { id: "billing.provider.update", title: "Изменение платёжного провайдера" },
  { id: "conversation.note", title: "Заметка к диалогу" },
  // Волна 5 (Шаг 19): ручная и автоматическая отправка лида/диалога в CRM
  { id: "crm.sync", title: "Отправка в CRM" }
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number]["id"];

/** Лимит журнала воркспейса (старые записи вытесняются при переполнении). */
const AUDIT_LIMIT = 5000;

/** Идентификатор воркспейса для файлов журнала + безопасное имя файла. */
function wsKey(): string {
  const ws = currentWorkspaceId() ?? DEFAULT_WORKSPACE_ID;
  return ws.replace(/[^A-Za-z0-9-]/g, "_").slice(0, 64);
}

function auditFile(): string {
  return path.join(process.env.AIWS_DATA_DIR ?? path.join(process.cwd(), ".data"), "audit", `${wsKey()}.json`);
}

function readJson(): AuditEntry[] {
  try {
    const raw = JSON.parse(fs.readFileSync(auditFile(), "utf8")) as unknown;
    return Array.isArray(raw) ? (raw as AuditEntry[]) : [];
  } catch {
    return [];
  }
}

function writeJsonAtomic(entries: AuditEntry[]): void {
  fs.mkdirSync(path.dirname(auditFile()), { recursive: true });
  const tmp = `${auditFile()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(entries), { mode: 0o600 });
  fs.renameSync(tmp, auditFile());
}

/** Автор события по запросу: сессия → пользователь (id + логин); null — вызов вне запроса. */
function actorOf(req?: Request): { actorUserId: string | null; actorLogin: string | null; actorName: string | null } {
  if (!req) return { actorUserId: null, actorLogin: null, actorName: "Система" };
  const ctx = apiContextOf(req);
  const userId = ctx?.userId ?? null;
  const user = userId ? readAuthBlock()?.users.find((u) => u.id === userId) : undefined;
  return { actorUserId: userId, actorLogin: user?.login ?? null, actorName: user?.login ?? (userId ? `id ${userId}` : null) };
}

export interface LogAuditInput {
  action: AuditAction;
  targetType: string;
  targetId?: string | null;
  /** Описание БЕЗ секретных значений (вызывающий код передаёт только маски/имена полей). */
  summary: string;
  /** Запрос — источник автора и IP; не задан — автор «Система», IP неизвестен. */
  req?: Request;
}

/**
 * Добавляет неизменяемую запись аудита текущего воркспейса. Никогда не бросает и не
 * роняет вызвавший маршрут: сбой записи журнала (диск, права) — предупреждение в логе.
 */
export function logAudit(input: LogAuditInput): AuditEntry | null {
  try {
    const actor = actorOf(input.req);
    const entry: AuditEntry = {
      id: `aud-${randomUUID().replaceAll("-", "").slice(0, 16)}`,
      ts: Date.now(),
      actorUserId: actor.actorUserId,
      actorLogin: actor.actorLogin,
      actorName: actor.actorName,
      action: input.action,
      targetType: input.targetType.slice(0, 60),
      targetId: input.targetId?.slice(0, 100) ?? null,
      summary: input.summary.slice(0, 500),
      ip: input.req ? ipOf(input.req) : null
    };
    const entries = readJson();
    entries.push(entry);
    writeJsonAtomic(entries.slice(-AUDIT_LIMIT));
    return entry;
  } catch (e) {
    console.warn(`[audit] запись аудита не сохранена: ${e instanceof Error ? e.message.slice(0, 200) : "неизвестная ошибка"}`);
    return null;
  }
}

export interface AuditFilter {
  /** Точное действие или «все». */
  action?: string;
  /** Логин автора (точное совпадение) или «все». */
  actor?: string;
  /** Лимит выборки (новые сверху), по умолчанию 200. Волна 4 (Шаг 17): максимум поднят до 5000 — размер журнала. */
  limit?: number;
  /** Волна 4 (Шаг 17): дата «с» (включительно, «YYYY-MM-DD», локальный день). */
  from?: string;
  /** Волна 4 (Шаг 17): дата «по» (включительно, «YYYY-MM-DD», локальный день). */
  to?: string;
  /** Волна 4 (Шаг 17): страница выдачи (с 1) — для readAuditPage. */
  page?: number;
  /** Волна 4 (Шаг 17): размер страницы (1–200) — для readAuditPage. */
  pageSize?: number;
}

/** Границы дня «YYYY-MM-DD» в миллисекундах [начало, конец); некорректная дата — null. */
function dayRange(value: string | undefined): [number, number] | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const start = new Date(`${value}T00:00:00`).getTime();
  if (!Number.isFinite(start)) return null;
  return [start, start + 86_400_000];
}

/**
 * Записи журнала воркспейса (новые сверху) с фильтрами; изменения записей API не предоставляет.
 * Волна 4 (Шаг 17): добавлены фильтры диапазона дат (с/по, дни включительно) и лимит до 5000 —
 * размер журнала (постраничную выдачу делает readAuditPage поверх этого фильтра).
 */
export function readAuditEntries(filter: AuditFilter = {}): AuditEntry[] {
  const limit = Math.min(Math.max(filter.limit ?? 200, 1), 5000);
  const from = dayRange(filter.from);
  const to = dayRange(filter.to);
  return readJson()
    .filter((e) => (filter.action && filter.action !== "all" ? e.action === filter.action : true))
    .filter((e) => (filter.actor && filter.actor !== "all" ? e.actorLogin === filter.actor : true))
    .filter((e) => (from ? e.ts >= from[0] : true))
    .filter((e) => (to ? e.ts < to[1] : true))
    .slice(-limit)
    .reverse();
}

export interface AuditPage {
  entries: AuditEntry[];
  /** Всего записей под фильтром (без учёта страницы) — для «Страница N из M». */
  total: number;
  page: number;
  pageSize: number;
  /** Страниц больше нет (page > 1 и записей меньше смещения). */
  empty: boolean;
}

/**
 * Постраничная выдача журнала (Волна 4, Шаг 17): фильтры те же, что у readAuditEntries
 * (даты с/по, действие, автор); pageSize 1–200 (по умолчанию 50), page с 1. Страница за
 * границей — entries пусто, total честный (UI показывает «нет записей», а не ошибку).
 */
export function readAuditPage(filter: AuditFilter = {}): AuditPage {
  const pageSize = Math.min(Math.max(filter.pageSize ?? 50, 1), 200);
  const page = Math.max(filter.page ?? 1, 1);
  const all = readAuditEntries({ ...filter, limit: 5000 });
  const total = all.length;
  const start = (page - 1) * pageSize;
  return { entries: all.slice(start, start + pageSize), total, page, pageSize, empty: total === 0 };
}

/** CSV-экспорт журнала (заголовок + строки; кавычки и переводы строк экранируются по RFC 4180). */
export function auditCsv(entries: readonly AuditEntry[]): string {
  const esc = (v: string | number | null): string => {
    const s = v === null ? "" : String(v);
    return `"${s.replaceAll('"', '""')}"`;
  };
  const header = ["ts", "datetime", "actorUserId", "actorLogin", "action", "targetType", "targetId", "summary", "ip"];
  const rows = entries.map((e) => [e.ts, new Date(e.ts).toISOString(), e.actorUserId, e.actorLogin, e.action, e.targetType, e.targetId, e.summary, e.ip].map(esc).join(";"));
  return [header.join(";"), ...rows].join("\n");
}

/** Очистка журнала воркспейса — ТОЛЬКО для unit-тестов: у журнала нет и не будет API-очистки. */
export function resetAuditLogForTests(): void {
  try {
    fs.rmSync(path.dirname(auditFile()), { recursive: true, force: true });
  } catch {
    /* нет файла — очищать нечего */
  }
}
