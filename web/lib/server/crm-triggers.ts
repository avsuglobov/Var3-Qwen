import type { Conversation, Lead } from "@/lib/schemas";
import { buildCrmNote, crmTitleOf, readCrmConfig, syncToCrm, type CrmMessage, type CrmSyncOutcome } from "@/lib/crm";
import { emitEvent } from "@/lib/server/events/bus";
import { getServerStore } from "@/lib/server/store";
import { APP_NAME } from "@/lib/config";
import { assertTenantSideEffectAllowed } from "@/lib/server/tenant-side-effect-fence";

/**
 * Триггеры CRM-синхронизации (Волна 5, Шаг 19): объединяют данные лида/диалога и вызывают
 * шлюз lib/crm с соблюдением режима срабатывания и идемпотентности.
 *
 * Режимы (crmBlock.triggerMode):
 *  — on_lead_or_booking: bookSlot (запись на встречу = фиксация контакта в лиде) и ручная отправка;
 *  — on_conversation_close: закрытие диалога (статус «Обработано») и ручная отправка;
 *  — manual: только кнопка «Отправить в CRM» в инбоксе/инспекторе лида.
 *
 * Идемпотентность: externalCrmLeadId/externalCrmUrl хранятся в crmSync лида (приоритет) или
 * диалога; если запись в CRM уже создана — повторный триггер добавляет только примечание
 * с обновлённой перепиской (дубль не создаётся).
 *
 * Надёжность: сбой CRM не ломает основной сценарий (ответ ИИ, закрытие диалога) — ошибка
 * логируется событием crm.sync.failed и пишется в crmSync.status="error" (честный статус
 * синхронизации виден в карточке диалога/лида).
 */

const RECENT_MESSAGES = 20;

/** Сообщения диалога → формат шлюза (последние RECENT_MESSAGES). */
function messagesOf(conversation: Conversation): CrmMessage[] {
  // Роли диалога: client / ai / human (оператор). «human» → «operator» в примечании CRM.
  return conversation.messages.slice(-RECENT_MESSAGES).map((m) => ({ from: m.from === "client" ? "client" : m.from === "human" ? "operator" : "ai", text: m.text }));
}

/** Название канала для заголовка сделки (по контексту диалога или справочнику каналов). */
function channelTitleOf(lead: Lead | undefined, conversation: Conversation | undefined, channelName: string | null): string {
  return conversation?.context.channel || channelName || lead?.channel || "Сайт";
}

/** Адрес диалога: страница «Диалоги» AI-платформе (без знания внешнего хоста — относительная ссылка разрешена CRM). */
function dialogUrlOf(origin: string | null, conversationId: string | null): string | null {
  if (!origin || !conversationId) return null;
  return `${origin.replace(/\/+$/, "")}/dialogs?conversation=${encodeURIComponent(conversationId)}`;
}

/** Контакт лида: телефон/email полей лида; пусто — из резервного контакта (bookSlot: «телефон или email»). */
function contactOf(lead: Lead | undefined, fallbackContact?: string | null): { phone: string | null; email: string | null } {
  const fallback = (fallbackContact ?? "").trim();
  const email = ((lead?.email ?? "").trim() || (fallback.includes("@") ? fallback : "")).trim() || null;
  const phone = ((lead?.phone ?? "").trim() || (fallback && !fallback.includes("@") ? fallback : "")).trim() || null;
  return { phone, email };
}

/**
 * Единая отправка лида/диалога в CRM: режим, идемпотентность, вызов шлюза, запись crmSync.
 * Возвращает исход синхронизации; сбои — { ok: false, error } (не бросают: событие уже записано).
 */
export async function syncToCrmForEntity(input: {
  lead?: Lead | null;
  conversation?: Conversation | null;
  /** Идентификаторы вместо объектов (bookSlot: у триггера только leadId). */
  leadId?: string | null;
  conversationId?: string | null;
  /** Резервный контакт (bookSlot: «телефон или email» из записи), если у лида полей нет. */
  fallbackContact?: string | null;
  /** Ручная отправка (кнопка) игнорирует triggerMode; авто-триггер проверяет его до вызова. */
  manual?: boolean;
  /** Вид авто-триггера: bookSlot/фиксация контакта или закрытие диалога (проверка triggerMode). */
  trigger?: "lead_or_booking" | "close";
  /** Канал для заголовка (название из справочника, если нет контекста диалога). */
  channelName?: string | null;
  /** Внешний адрес AI-платформе для ссылки в примечании (publicOriginOf запроса). */
  origin?: string | null;
  /** Слот онлайн-записи, если триггер — bookSlot. */
  booking?: { date: string; time: string } | null;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: boolean; outcome?: CrmSyncOutcome; error?: string; skipped?: string }> {
  const config = readCrmConfig();
  if (!config) return { ok: false, skipped: "CRM не настроена — настройте шлюз в «Настройках → Интеграции» (карточка CRM)" };
  if (!input.manual && config.triggerMode !== (input.trigger === "close" ? "on_conversation_close" : "on_lead_or_booking")) {
    return { ok: false, skipped: `Режим срабатывания «${config.triggerMode}» — автоматическая отправка не предусмотрена` };
  }
  const store = getServerStore().api;
  const conversation = input.conversation ?? (input.conversationId ? ((await store.conversations.get(input.conversationId)) ?? null) : null);
  // Лид: передан явно, по leadId, или связанный с диалогом (conversation.leadId) — приоритет у лида.
  const lead =
    input.lead ?? (input.leadId ? ((await store.leads.get(input.leadId)) ?? null) : null) ?? (conversation?.leadId ? ((await store.leads.get(conversation.leadId)) ?? null) : null);
  if (!lead && !conversation) return { ok: false, skipped: "Нет лида или диалога для синхронизации" };

  const resolvedLead = lead?.id ? ((await store.leads.get(lead.id)) ?? lead) : null; // get: Lead | undefined → null ок
  const resolvedConversation = conversation?.id ? ((await store.conversations.get(conversation.id)) ?? conversation) ?? null : null;
  // Идемпотентность: уже созданная запись (лид приоритетнее диалога) — только примечание.
  const existing = resolvedLead?.crmSync ?? resolvedConversation?.crmSync ?? null;

  const contactName = (resolvedConversation?.contactName || resolvedLead?.name || "Клиент").slice(0, 250);
  const contact = contactOf(resolvedLead ?? undefined, input.fallbackContact ?? null);
  const messages = resolvedConversation ? messagesOf(resolvedConversation) : [{ from: "ai" as const, text: resolvedLead?.note ?? `Лид создан из ${APP_NAME}` }];
  const booking = input.booking ?? (new RegExp("Онлайн-запись на встречу (\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2})").exec(resolvedLead?.note ?? "")?.[1] ? { date: RegExp.$1.slice(0, 10), time: RegExp.$1.slice(11) } : null);

  try {
    await assertTenantSideEffectAllowed();
    const outcome = await syncToCrm(
      {
        contactName,
        channel: channelTitleOf(resolvedLead ?? undefined, resolvedConversation ?? undefined, input.channelName ?? null),
        phone: contact.phone,
        email: contact.email,
        messages,
        booking,
        dialogUrl: dialogUrlOf(input.origin ?? null, resolvedConversation?.id ?? null),
        existing: existing ? { externalId: existing.externalId, provider: existing.provider } : null
      },
      config,
      { fetchImpl: input.fetchImpl }
    );
    // externalCrmLeadId/externalCrmUrl — в метаданные лида (приоритет) или диалога.
    // A provider call can outlive a Tenant lifecycle transition; do not persist its result into a revoked Tenant.\n    await assertTenantSideEffectAllowed();\n    const syncState = { provider: config.provider, externalId: outcome.externalId, externalUrl: outcome.externalUrl ?? null, syncedAt: Date.now(), status: "synced" as const, error: null };
    if (resolvedLead) await store.leads.update(resolvedLead.id, { crmSync: syncState });
    if (resolvedConversation) await store.conversations.update(resolvedConversation.id, { crmSync: syncState });
    return { ok: true, outcome };
  } catch (e) {
    const error = e instanceof Error ? e.message.slice(0, 200) : "неизвестная ошибка синхронизации с CRM";
    // If Tenant mapping was revoked during the provider call, do not write error metadata or emit a new event.
    try { await assertTenantSideEffectAllowed(); } catch { return { ok: false, error }; }
    const syncState = { provider: config.provider, externalId: existing?.externalId ?? null, externalUrl: existing?.externalUrl ?? null, syncedAt: Date.now(), status: "error" as const, error };
    if (resolvedLead) await store.leads.update(resolvedLead.id, { crmSync: syncState }).catch(() => undefined);
    if (resolvedConversation) await store.conversations.update(resolvedConversation.id, { crmSync: syncState }).catch(() => undefined);
    // Сбой CRM не ломает основной сценарий: честное событие менеджерам (колокольчик).
    void emitEvent("crm.sync.failed", {
      text: `Синхронизация с CRM (${config.provider}) не удалась: ${contactName} — ${error}`,
      payload: { leadId: resolvedLead?.id, conversationId: resolvedConversation?.id, provider: config.provider }
    });
    return { ok: false, error };
  }
}

/** Название записи CRM для логов/событий (заголовок сделки строится в шлюзе). */
export { crmTitleOf, buildCrmNote };
