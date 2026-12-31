import { randomUUID } from "node:crypto";
import { nowStamp } from "@/lib/clock";
import type { Role } from "@/lib/server/auth";
import { notifyEvent, type NotifyEvent } from "@/lib/server/notify";
import type { SocketFactory } from "@/lib/server/notify/smtp";
import { readEventsBlock, writeEventsBlock } from "@/lib/server/secrets";
import { getServerStore } from "@/lib/server/store";
import { runWorkflowRules } from "@/lib/server/workflows";
import { webhookSignatureHeaders } from "@/lib/server/webhook-sign";
import { assertTenantSideEffectAllowed } from "@/lib/server/tenant-side-effect-fence";
import { enqueueOutboxDeliveries, runOutboxWorkerBatch } from "@/lib/server/outbox";
import { workspaceContext } from "@/lib/server/workspaces/context";

/**
 * Внутренняя шина событий (этап 23): единая точка emitEvent — запись в коллекцию
 * NOTIFICATIONS (колокольчик) и разветвление доставок: email через SMTP-движок этапа 20
 * (код события маппится на событие этапа 20 — тумблеры «Уведомлений» остаются совместимыми)
 * и webhook POST на настроенные URL (до 3, таймаут 10 с, fire-and-forget; Волна 6, Шаг 22:
 * при заданном секрете приёмника каждая доставка подписывается HMAC-SHA256 — заголовки
 * X-AIWS-Timestamp / X-AIWS-Signature от строки `${timestamp}.${rawBody}`; повторная
 * доставка использует стабильные eventId / Idempotency-Key, чтобы приёмник мог дедуплицировать retry).
 * Подписки по роли: у каждого кода минимальная роль видимости — запись с roles видна в
 * колокольчике только этим ролям (фильтрует GET /api/events); записи нет — всем.
 * Шина никогда не роняет вызвавший поток: каждая доставка в try/catch, сбои — в лог и
 * webhookLastError блока events (показывается в Настройках → Уведомления).
 */

/** Коды событий шины (этап 23, дорожная карта): ключи записываются в поле type NOTIFICATIONS. */
export const EVENT_CODES = [
  "lead.created",
  "handoff.requested",
  "email.received",
  "telegram.received",
  "hook.received",
  "task.due",
  "ai.reply.ready",
  "doc.summary.ready",
  "agent.error",
  "sync.finished",
  // R4A: перебор логина администратора с разных адресов — запись в колокольчик (видна только админам)
  "auth.bruteforce",
  "event.reminder",
  // Промпт 2.1: суточный лимит ИИ исчерпан — диалог «Требует человека», менеджер в курсе
  "ai.handoff.required",
  // Волна 2 (Шаг 8): порог потребления тарифа (80%/100% лимита) — виден только админам воркспейса
  "usage.threshold",
  // Волна 4 (Шаг 15): счёт оплачен онлайн через ЮKassa (вебхук подтвердил платеж по API)
  "invoice.paid",
  // Волна 4 (Шаг 17): @упоминание коллеги во внутренней заметке диалога — адресное уведомление
  "member.mentioned",
  // Волна 5 (Шаг 19): сбой синхронизации с внешней CRM (AmoCRM/Bitrix24) — менеджерам
  "crm.sync.failed"
] as const;
export type EventCode = (typeof EVENT_CODES)[number];

export interface EventDef {
  /** Человекочитаемое название — в UI «Настроек» и в теле webhook. */
  readonly title: string;
  /** Минимальная роль видимости в колокольчике (подписки по роли, решение этапа 23). */
  readonly minRole: Role;
  /** Маппинг на письмо этапа 20; нет — email-доставки у кода нет. */
  readonly smtp?: NotifyEvent;
}

export const EVENT_DEFS: Record<EventCode, EventDef> = {
  "lead.created": { title: "Новый лид", minRole: "viewer", smtp: "Новый лид" },
  "handoff.requested": { title: "Передача менеджеру", minRole: "viewer", smtp: "Передача менеджеру" },
  "email.received": { title: "Входящее письмо", minRole: "viewer" },
  "telegram.received": { title: "Сообщение Telegram", minRole: "viewer" },
  // Этап 34: входящий вебхук сторонней системы (POST /api/hook/<id>, секрет в заголовке)
  "hook.received": { title: "Входящий вебхук", minRole: "viewer" },
  // Этап 24: дедлайны задач уходят и письмом («Дедлайн задачи», тумблер этапа 20, включён по умолчанию)
  "task.due": { title: "Дедлайн задачи", minRole: "viewer", smtp: "Дедлайн задачи" },
  "ai.reply.ready": { title: "Ответ AI готов", minRole: "viewer" },
  // Этап 26: саммари документа готово (письма нет — операция запрос-ответ, колокольчик для сведения)
  "doc.summary.ready": { title: "Саммари документа готово", minRole: "viewer" },
  "agent.error": { title: "Ошибка агента (КРИТИЧНО)", minRole: "admin", smtp: "Ошибка агента (КРИТИЧНО)" },
  "sync.finished": { title: "Итог синхронизации", minRole: "manager", smtp: "Итог синхронизации" },
  // R4A: перебор логина администратора с ≥3 разных IP за 15 минут (без письма — только колокольчик)
  "auth.bruteforce": { title: "Много неудачных попыток входа", minRole: "admin" },
  // Этап 24: напоминание о событии календаря в ближайшие 24 ч (без письма — в колокольчик и webhook)
  "event.reminder": { title: "Напоминание о событии", minRole: "viewer" },
  // Промпт 2.1: превышение суточного лимита ИИ — диалог передан менеджеру (handoff), а не 500-я ошибка
  "ai.handoff.required": { title: "Диалог требует человека: лимит ИИ", minRole: "manager" },
  // Волна 2 (Шаг 8): порог потребления тарифа — уведомление администратору воркспейса без дублей
  "usage.threshold": { title: "Лимит тарифа", minRole: "admin" },
  // Волна 4 (Шаг 15): онлайн-оплата счёта подтверждена провайдером — менеджерам и админу
  "invoice.paid": { title: "Счёт оплачен онлайн", minRole: "manager" },
  // Волна 4 (Шаг 17): упоминание в заметке видно только упомянутым пользователям (users записи)
  "member.mentioned": { title: "Упоминание в заметке диалога", minRole: "viewer" },
  // Волна 5 (Шаг 19): CRM недоступна или отклонила запрос — менеджерам и админу, ответ клиенту не затронут
  "crm.sync.failed": { title: "Сбой синхронизации с CRM", minRole: "manager" }
};

/** Кому видно событие с данной минимальной ролью; undefined — всем (поле roles у записи отсутствует). */
export function rolesVisibleTo(minRole: Role): Exclude<Role, "viewer">[] | undefined {
  if (minRole === "viewer") return undefined;
  return minRole === "manager" ? ["admin", "manager"] : ["admin"];
}

/**
 * Видна ли запись колокольчика роли сессии (учитывая, что поля roles может не быть).
 * Волна 4 (Шаг 17): адресная запись (users — id упомянутых пользователей) видна ТОЛЬКО
 * этим пользователям — роли при адресной записи не расширяют видимость.
 */
export function notificationVisibleTo(roles: string[] | undefined, role: Role, users?: string[], userId?: string | null): boolean {
  if (users && users.length > 0) return Boolean(userId) && users.includes(userId as string);
  if (!roles || roles.length === 0) return true;
  return roles.includes(role);
}

export interface EmitOptions {
  /** Текст записи колокольчика / тела webhook (обрезается до 2000 знаков схемой). */
  text: string;
  /** Контекст события для правил автоматизаций (этап 27): поля условия (from, subject, knownSender…). */
  payload?: Record<string, string | boolean | number | undefined | null>;
  /** Тема и строки письма для SMTP-доставки; у кодов без smtp-маппинга игнорируется. */
  smtp?: { subject: string; lines: string[] };
  /** Волна 4 (Шаг 17): id пользователей, которым адресно видна запись (упоминания в заметках). */
  users?: string[];
  /** Инъекция сокета для юнит-тестов SMTP (этап 20) — без сети. */
  socketFactory?: SocketFactory;
  /** Инъекция fetch для юнит-тестов webhook — без сети. */
  fetchImpl?: typeof fetch;
}

/** Таймаут одного webhook-вызова (медленный приёмник не подвешивает шину). */
const WEBHOOK_TIMEOUT_MS = 10_000;

/**
 * Публикует событие: колокольчик (по тумблеру bell, дефолт вкл) + SMTP (по маппингу и
 * тумблерам этапа 20) + webhook (по тумблеру webhook, дефолт выкл, и включённому блоку
 * webhooks). Возвращает число записанных в колокольчик уведомлений (0 или 1 — для тестов).
 */
export async function emitEvent(code: EventCode, opts: EmitOptions): Promise<number> {
  try { await assertTenantSideEffectAllowed(); }
  catch (error) {
    console.warn("[events] Tenant lifecycle fence denied event", error);
    return 0;
  }
  const eventId = randomUUID();
  const def = EVENT_DEFS[code];
  const block = readEventsBlock();
  const toggles = block?.toggles?.[code];
  const bell = toggles?.bell ?? true;
  const webhook = toggles?.webhook ?? false;
  let written = 0;

  if (bell) {
    try {
      await getServerStore().api.notifications.create({
        id: `NT-${randomUUID().slice(0, 8)}`,
        text: opts.text.slice(0, 2000),
        time: nowStamp(),
        type: code,
        read: false,
        roles: rolesVisibleTo(def.minRole),
        // Волна 4 (Шаг 17): адресная видимость — только упомянутым пользователям
        ...(opts.users && opts.users.length > 0 ? { users: opts.users.slice(0, 20) } : {})
      });
      written = 1;
    } catch (e) {
      const message = e instanceof Error ? e.message : "неизвестная ошибка хранилища";
      console.warn(`[events] ${code}: запись колокольчика не сохранена: ${message.slice(0, 200)}`);
    }
  }

  if (def.smtp && opts.smtp) {
    void assertTenantSideEffectAllowed()
      .then(() => notifyEvent(def.smtp!, { subject: opts.smtp!.subject, lines: opts.smtp!.lines }, opts.socketFactory))
      .catch((error) => console.warn("[events] SMTP Tenant lifecycle fence denied delivery", error));
  }

  if (webhook && block?.webhooks?.enabled && block.webhooks.urls.length > 0) {
    // Persist every destination-specific delivery before a worker can perform any HTTP request.
    const deliveryPayload = { eventId, code, title: def.title, text: opts.text.slice(0, 2000), at: Date.now() };
    if (getServerStore().driver.name === "postgres") {
      try {
        await enqueueOutboxDeliveries(block.webhooks.urls.map((destination) => ({
          kind: "webhook" as const,
          destination,
          secret: block.webhooks!.secret,
          payload: deliveryPayload,
          idempotencyKey: eventId
        })));
        // Fast path; the startup poller and other workers recover the same durable rows after a crash.
        void runOutboxWorkerBatch({ fetchImpl: opts.fetchImpl }).catch((error) => {
          console.warn("[events] durable webhook worker deferred:", error instanceof Error ? error.message : "unknown error");
        });
      } catch (error) {
        // Fail closed: never fall back to an unpersisted network delivery on PostgreSQL.
        console.warn("[events] durable webhook enqueue failed; delivery remains unsent:", error instanceof Error ? error.message : "unknown error");
      }
    } else {
      // File/SQLite legacy mode is not Tenant production runtime and has no PostgreSQL outbox.
      void deliverWebhooks(block.webhooks.urls, deliveryPayload, opts.fetchImpl, block.webhooks.secret);
    }
  }

  // Этап 27: событийные правила автоматизаций — после записи события; fire-and-forget,
  // сбои правил изолированы внутри движка и не влияют на результат emitEvent.
  try {
    void runWorkflowRules(code, opts.payload);
  } catch { /* движок сам гасит исключения — защита формальная */ }

  return written;
}

export interface WebhookPayload {
  /** Stable identifier reused across all retries and receiver destinations. */
  eventId?: string;
  code: string;
  title: string;
  text: string;
  at: number;
}

/**
 * POST на все URL параллельно; любой сбой — webhookLastError блока events (Настройки показывают).
 * Волна 6 (Шаг 22): заданный secret приёмника подписывает каждую доставку HMAC-SHA256
 * (заголовки X-AIWS-Timestamp / X-AIWS-Signature, lib/server/webhook-sign.ts) — без секрета
 * доставка как прежде (совместимость с прежними приёмниками).
 */
export async function deliverWebhooks(urls: readonly string[], body: WebhookPayload, fetchImpl?: typeof fetch, secret?: string): Promise<void> {
  if (getServerStore().driver.name === "postgres") {
    if (workspaceContext()?.tenantId) await assertTenantSideEffectAllowed();
    throw new Error("PostgreSQL webhook delivery must use the durable outbox");
  }
  if (workspaceContext()?.tenantId) {
    await assertTenantSideEffectAllowed();
    throw new Error("Tenant webhook delivery requires PostgreSQL durable outbox");
  }
  const doFetch = fetchImpl ?? fetch;
  try {
    await assertTenantSideEffectAllowed();
    const eventId = body.eventId ?? randomUUID();
    const deliveryBody = { ...body, eventId };
    const rawBody = JSON.stringify(deliveryBody);
    const signature = webhookSignatureHeaders(secret, rawBody);
    const results = await Promise.allSettled(
      urls.map(async (url) => {
        let lastError: unknown;
        for (let attempt = 0; attempt < 2; attempt += 1) {
          // Revalidate immediately before every network attempt; a revoked mapping blocks retry.
          await assertTenantSideEffectAllowed();
          let res: Response;
          try {
            res = await doFetch(url, {
              method: "POST",
              headers: {
                "content-type": "application/json",
                "Idempotency-Key": eventId,
                "X-AIWS-Event-Id": eventId,
                ...signature
              },
              body: rawBody,
              signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS)
            });
          } catch (error) {
            lastError = error;
            if (attempt === 0) {
              await new Promise((resolve) => setTimeout(resolve, 100));
              continue;
            }
            throw error;
          }
          if (res.ok) return;
          const retryable = res.status === 408 || res.status === 425 || res.status === 429 || res.status >= 500;
          lastError = new Error(`HTTP ${res.status}`);
          if (attempt === 0 && retryable) {
            await new Promise((resolve) => setTimeout(resolve, 100));
            continue;
          }
          throw lastError;
        }
        throw lastError instanceof Error ? lastError : new Error("webhook delivery failed");
      })
    );
    const failed = results
      .filter((r): r is PromiseRejectedResult => r.status === "rejected")
      .map((r) => (r.reason instanceof Error ? r.reason.message : String(r.reason)).slice(0, 120));
    // Do not write delivery status after Tenant suspension/revocation.
    await assertTenantSideEffectAllowed();
    if (failed.length > 0) {
      saveWebhookError(failed.join("; "));
    } else {
      clearWebhookError();
    }
  } catch (e) {
    try {
      await assertTenantSideEffectAllowed();
      saveWebhookError(e instanceof Error ? e.message : "неизвестная ошибка webhook");
    } catch {
      // Lifecycle fence wins over diagnostics: no tenant-scoped write after revocation.
    }
  }
}

/** Фиксирует последнюю ошибку webhook-доставки (Настройки → Уведомления). */
export function saveWebhookError(message: string): void {
  try {
    const block = readEventsBlock();
    writeEventsBlock({ ...block, webhookLastError: { message: message.slice(0, 300), at: Date.now() } });
  } catch {
    /* secrets-файл недоступен — уже залогировано */
  }
}

/** Успешная доставка гасит прошлую ошибку. */
export function clearWebhookError(): void {
  const block = readEventsBlock();
  if (block?.webhookLastError) writeEventsBlock({ ...block, webhookLastError: undefined });
}
