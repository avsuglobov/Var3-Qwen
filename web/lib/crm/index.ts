import { ApiError } from "@/lib/api/types";
import { crmBlockSchema } from "@/lib/integrations/types";
import { credentialsOf, readCrmBlock } from "@/lib/server/secrets";
import { currentWorkspaceId, DEFAULT_WORKSPACE_ID } from "@/lib/server/workspaces/context";
import { assertTenantSideEffectAllowed } from "@/lib/server/tenant-side-effect-fence";
import { APP_NAME } from "@/lib/config";
import fs from "node:fs";
import path from "node:path";

/**
 * CRM-шлюз (Волна 5, Шаг 19): единая точка синхронизации лидов/диалогов с внешней CRM —
 * AmoCRM и Bitrix24. Один интерфейс для всех триггеров (bookSlot / закрытие диалога /
 * кнопка «Отправить в CRM») и для обоих провайдеров.
 *
 * Драйверы:
 *  — bitrix24: входящий вебхук REST (`<webhookUrl>/crm.contact.add`, `crm.deal.add` или
 *    `crm.lead.add`, `crm.timeline.comment.add`) — подключение без модерации маркетплейса,
 *    токен внутри URL вебхука; сделка ведётся к контакту, примечание — в таймлайн сделки;
 *  — amocrm: REST API v4 c долгосрочным токеном (или токен OAuth-интеграции int-amocrm,
 *    сохранённый этапом 11): POST /api/v4/leads/complex атомарно создаёт сделку + контакт
 *    + тег «AI-платформе», POST /api/v4/leads/<id>/notes — примечание с диалогом.
 *
 * Формат: контакт = имя клиента + телефон/email; сделка/лид = «Заявка из AI-платформе
 * (<Канал>)» + тег «AI-платформе»; примечание = саммари диалога, слот bookSlot (если была
 * запись) и прямая ссылка на диалог в AI-платформе.
 *
 * Надёжность: таймаут запросов 8 с (AbortSignal); сбой CRM — честный ApiError, не ломает
 * ответ AI-сотрудника (триггеры вызывают шлюз fire-and-forget и логируют событие
 * crm.sync.failed). Идемпотентность: externalCrmLeadId/externalCrmUrl хранятся в
 * crmSync лида/диалога (lib/schemas); у записи с externalId повторный триггер не создаёт
 * дубль — добавляет только примечание с обновлённой перепиской.
 */

/** Таймаут запросов к API CRM, мс (требование шага 19). */
export const CRM_TIMEOUT_MS = 8_000;

/** Тег, которым помечаются сделки/лиды, созданные из AI-платформы (название продукта — из lib/config). */
export const CRM_TAG = APP_NAME;

export interface CrmConfig {
  provider: "bitrix24" | "amocrm";
  triggerMode: "on_lead_or_booking" | "on_conversation_close" | "manual";
  webhookUrl?: string;
  domain?: string;
  accessToken?: string;
  pipelineId?: string;
  statusId?: string;
}

export interface CrmMessage {
  from: "client" | "operator" | "ai";
  text: string;
}

export interface CrmSyncInput {
  /** Имя клиента (или ник из мессенджера). */
  contactName: string;
  /** Канал (название) — попадает в заголовок сделки. */
  channel: string;
  /** Контакт: телефон и/или email (может быть пусто — CRM создаст запись без контакта). */
  phone?: string | null;
  email?: string | null;
  /** Последние сообщения диалога (саммари в примечании). */
  messages: CrmMessage[];
  /** Онлайн-запись bookSlot (если была): дата и время слота. */
  booking?: { date: string; time: string } | null;
  /** Прямая ссылка на диалог в AI-платформе. */
  dialogUrl?: string | null;
  /** Уже сохранённое состояние синхронизации (идемпотентность): есть externalId — только примечание. */
  existing?: { externalId?: string | null; provider?: string } | null;
}

export interface CrmSyncOutcome {
  ok: boolean;
  /** externalCrmLeadId: id сделки (Bitrix24) или лида (amoCRM) во внешней CRM. */
  externalId?: string;
  /** externalCrmUrl: прямая ссылка на карточку сделки/лида. */
  externalUrl?: string;
  /** true — создана новая запись; false — запись уже была, добавлено примечание. */
  created: boolean;
  detail: string;
}

export interface CrmDeps {
  fetchImpl?: typeof fetch;
}

/** Конфиг CRM воркспейса; не настроен или не валиден — null (синхронизация выключена). */
export function readCrmConfig(): CrmConfig | null {
  const block = readCrmBlock();
  if (!block) return null;
  const parsed = crmBlockSchema.safeParse(block);
  if (!parsed.success) return null;
  return parsed.data as unknown as CrmConfig;
}

/**
 * Токен amoCRM: явный долгосрочный токен из CRM-карточки; пустой — токен OAuth-интеграции
 * int-amocrm (этап 11), если тот получен. Ни одного — честная ошибка настройки.
 */
export function amocrmTokenOf(config: CrmConfig): string {
  const explicit = (config.accessToken ?? "").trim();
  if (explicit) return explicit;
  const oauth = (credentialsOf("int-amocrm")?.fields.accessToken ?? "").trim();
  if (oauth) return oauth;
  throw new ApiError("validation", "CRM amocrm: не задан токен доступа (введите долгосрочный токен или выполните вход через amoCRM)");
}

/** Саммари переписки: последние сообщения в формате «Кто: текст» (лимит примечания CRM). */
export function summaryOf(messages: CrmMessage[], limit = 20): string {
  const who: Record<CrmMessage["from"], string> = { client: "Клиент", operator: "Менеджер", ai: "ИИ" };
  return messages
    .slice(-limit)
    .map((m) => `${who[m.from]}: ${m.text.replace(/\s+/g, " ").slice(0, 300)}`)
    .join("\n");
}

/** Текст примечания/таймлайна: саммари диалога, слот записи и ссылка на диалог. */
export function buildCrmNote(input: CrmSyncInput): string {
  const lines: string[] = [`Саммари диалога из ${APP_NAME}:`];
  const summary = summaryOf(input.messages);
  if (summary) lines.push(summary);
  if (input.booking) lines.push(`Онлайн-запись (bookSlot): ${input.booking.date} ${input.booking.time}`);
  if (input.dialogUrl) lines.push(`Диалог в ${APP_NAME}: ${input.dialogUrl}`);
  return lines.join("\n").slice(0, 4000);
}

/** Заголовок сделки/лида: «Заявка из AI-платформе (<Канал>)» (название продукта — из lib/config). */
export function crmTitleOf(channel: string): string {
  return `Заявка из ${APP_NAME} (${channel.slice(0, 60)})`;
}

/** Один запрос к API CRM с таймаутом 8 с и честным разбором ошибки. */
async function crmFetch(url: string, init: RequestInit, deps: CrmDeps): Promise<Record<string, unknown> | unknown[]> {
  // Bitrix/amo may require several HTTP calls per sync; revalidate before every external write.
  await assertTenantSideEffectAllowed();
  const res = await (deps.fetchImpl ?? fetch)(url, { ...init, signal: AbortSignal.timeout(CRM_TIMEOUT_MS) });
  if (!res.ok) {
    const detail = (await res.text().catch(() => "")).slice(0, 200);
    throw new ApiError("unavailable", `CRM: HTTP ${res.status} ${new URL(url).host}${detail ? ` — ${detail}` : ""}`);
  }
  const body = (await res.json().catch(() => null)) as unknown;
  if (body === null) throw new ApiError("unavailable", "CRM: пустой ответ провайдера");
  return (body ?? {}) as Record<string, unknown> | unknown[];
}

/** Нормализация ответа Bitrix24 REST: { result, error?, error_description? } — ошибки честно наружу. */
function bitrixResult<T>(body: unknown, action: string): T {
  const b = (body ?? {}) as { result?: T; error?: string; error_description?: string };
  if (b.error) throw new ApiError("unavailable", `CRM bitrix24 (${action}): ${b.error} — ${b.error_description ?? "без описания"}`);
  return b.result as T;
}

/** Bitrix24: contact.add → deal.add / lead.add → timeline.comment.add. Возвращает id записи. */
async function syncBitrix(input: CrmSyncInput, config: CrmConfig, deps: CrmDeps): Promise<CrmSyncOutcome> {
  const base = (config.webhookUrl ?? "").trim().replace(/\/+$/, "");
  if (!/^https?:\/\//.test(base)) throw new ApiError("validation", "CRM bitrix24: укажите полный URL входящего вебхука (https://<домен>/rest/<user>/<код>)");
  const call = async <T>(method: string, params: Record<string, unknown>): Promise<T> =>
    bitrixResult<T>(await crmFetch(`${base}/${method}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(params) }, deps), method);

  const note = buildCrmNote(input);
  // Повторный триггер: запись уже есть — не создаём дубль, добавляем примечание в таймлайн.
  const existingId = input.existing?.externalId && input.existing.provider === "bitrix24" ? String(input.existing.externalId) : null;
  const entityBase = config.webhookUrl ? new URL(base).origin : "";
  if (existingId) {
    const isDeal = existingId.startsWith("d");
    await call("crm.timeline.comment.add", { fields: { ENTITY_ID: isDeal ? existingId.slice(1) : existingId, ENTITY_TYPE: isDeal ? "deal" : "lead", COMMENT: note } });
    return { ok: true, externalId: existingId, externalUrl: `${entityBase}/crm/${isDeal ? "deal" : "lead"}/details/${isDeal ? existingId.slice(1) : existingId}/`, created: false, detail: "Примечание добавлено в таймлайн существующей записи" };
  }

  // Контакт: имя клиента + телефон/email (многострочные поля USER_TYPE_PHONE/EMAIL).
  const contact: Record<string, unknown> = { NAME: input.contactName.slice(0, 250) };
  const phone = (input.phone ?? "").trim();
  const email = (input.email ?? "").trim();
  if (phone) contact["PHONE"] = [{ VALUE: phone.slice(0, 100), VALUE_TYPE: "WORK" }];
  if (email) contact["EMAIL"] = [{ VALUE: email.slice(0, 200), VALUE_TYPE: "WORK" }];
  const contactId = String(await call<number | string>("crm.contact.add", { fields: contact }));

  // Сделка (воронка/стадия из настроек, 0 — воронка CRM по умолчанию); пусто → лид.
  const title = crmTitleOf(input.channel);
  let recordId: string;
  let kind: "deal" | "lead";
  if (config.pipelineId || config.statusId) {
    const deal: Record<string, unknown> = { TITLE: title, CONTACT_ID: contactId, COMMENTS: note };
    if (config.pipelineId) deal["CATEGORY_ID"] = config.pipelineId;
    if (config.statusId) deal["STAGE_ID"] = config.statusId;
    recordId = String(await call<number | string>("crm.deal.add", { fields: deal }));
    kind = "deal";
  } else {
    const lead: Record<string, unknown> = { TITLE: title, CONTACT_ID: contactId, COMMENTS: note };
    recordId = String(await call<number | string>("crm.lead.add", { fields: lead }));
    kind = "lead";
  }
  await call("crm.timeline.comment.add", { fields: { ENTITY_ID: recordId, ENTITY_TYPE: kind, COMMENT: note } });
  return { ok: true, externalId: kind === "deal" ? `d${recordId}` : recordId, externalUrl: `${entityBase}/crm/${kind}/details/${recordId}/`, created: true, detail: `Создана запись (${kind === "deal" ? "сделка" : "лид"}) с контактом и таймлайном` };
}

/** amoCRM: POST /api/v4/leads/complex (сделка + контакт + тег) и POST /api/v4/leads/<id>/notes. */
async function syncAmocrm(input: CrmSyncInput, config: CrmConfig, deps: CrmDeps): Promise<CrmSyncOutcome> {
  const domain = (config.domain ?? "").trim().replace(/\/+$/, "");
  if (!/^https?:\/\//.test(domain)) throw new ApiError("validation", "CRM amocrm: укажите домен портала (https://<subdomain>.amocrm.ru)");
  const token = amocrmTokenOf(config);
  const auth = { authorization: `Bearer ${token}`, "content-type": "application/json" };
  const note = buildCrmNote(input);

  // Повторный триггер: только примечание (дубль сделки не создаём).
  const existingId = input.existing?.externalId && input.existing.provider === "amocrm" ? String(input.existing.externalId) : null;
  if (existingId) {
    await crmFetch(`${domain}/api/v4/leads/${existingId}/notes`, { method: "POST", headers: auth, body: JSON.stringify([{ note_type: "common", text: note }]) }, deps);
    return { ok: true, externalId: existingId, externalUrl: `${domain}/leads/detail/${existingId}`, created: false, detail: "Примечание добавлено к существующему лиду" };
  }

  const contact: Record<string, unknown> = { name: input.contactName.slice(0, 250) };
  const fields: Array<Record<string, unknown>> = [];
  const phone = (input.phone ?? "").trim();
  const email = (input.email ?? "").trim();
  if (phone) fields.push({ field_code: "PHONE", values: [{ value: phone.slice(0, 100) }] });
  if (email) fields.push({ field_code: "EMAIL", values: [{ value: email.slice(0, 200) }] });
  if (fields.length > 0) contact["custom_fields_values"] = fields;

  const lead: Record<string, unknown> = {
    name: crmTitleOf(input.channel),
    _embedded: { contacts: [contact], tags: [{ name: CRM_TAG }] }
  };
  if (config.pipelineId) lead["pipeline_id"] = Number(config.pipelineId) || config.pipelineId;
  if (config.statusId) lead["status_id"] = Number(config.statusId) || config.statusId;

  const created = (await crmFetch(`${domain}/api/v4/leads/complex`, { method: "POST", headers: auth, body: JSON.stringify([lead]) }, deps)) as Array<{ id?: number }>;
  const leadId = Array.isArray(created) ? created[0]?.id : undefined;
  if (!leadId) throw new ApiError("unavailable", "CRM amocrm: провайдер не вернул id созданного лида");

  await crmFetch(`${domain}/api/v4/leads/${leadId}/notes`, { method: "POST", headers: auth, body: JSON.stringify([{ note_type: "common", text: note }]) }, deps);
  return { ok: true, externalId: String(leadId), externalUrl: `${domain}/leads/detail/${leadId}`, created: true, detail: "Создан лид с контактом, тегом и примечанием" };
}

/**
 * Синхронизация: выбор драйвера по провайдеру; сбои — честный ApiError (unavailable/validation),
 * который триггер ловит и логирует событием (ответ клиенту при этом не ломается).
 */
export async function syncToCrm(input: CrmSyncInput, config: CrmConfig, deps: CrmDeps = {}): Promise<CrmSyncOutcome> {
  const outcome = config.provider === "amocrm" ? await syncAmocrm(input, config, deps) : await syncBitrix(input, config, deps);
  markCrmOk();
  return outcome;
}

/** Проверка подключения: Bitrix24 — вызов rest/profile вебхука; amoCRM — /api/v4/accounts/current. */
export async function checkCrmConnection(config: CrmConfig, deps: CrmDeps = {}): Promise<{ ok: boolean; detail: string; userName?: string }> {
  try {
    if (config.provider === "bitrix24") {
      const base = (config.webhookUrl ?? "").trim().replace(/\/+$/, "");
      if (!/^https?:\/\//.test(base)) throw new ApiError("validation", "Укажите полный URL входящего вебхука Bitrix24");
      const body = (await crmFetch(`${base}/profile`, { method: "GET" }, deps)) as { result?: { NAME?: string } };
      const name = body?.result?.NAME ?? "";
      markCrmOk();
      return { ok: true, detail: `Подключение установлено${name ? `: пользователь ${name}` : ""}`, userName: name };
    }
    const domain = (config.domain ?? "").trim().replace(/\/+$/, "");
    if (!/^https?:\/\//.test(domain)) throw new ApiError("validation", "Укажите домен портала amoCRM");
    const token = amocrmTokenOf(config);
    const body = (await crmFetch(`${domain}/api/v4/accounts/current`, { method: "GET", headers: { authorization: `Bearer ${token}` } }, deps)) as { name?: string; subdomain?: string };
    markCrmOk();
    return { ok: true, detail: `Подключение установлено: ${body?.name ?? body?.subdomain ?? "аккаунт amoCRM"}`, userName: body?.name };
  } catch (e) {
    const message = e instanceof Error ? e.message.slice(0, 200) : "неизвестная ошибка подключения";
    markCrmError(message);
    return { ok: false, detail: message };
  }
}

/* ---------------------------------------- статус последней синхронизации блока CRM */

function wsKey(): string {
  const ws = currentWorkspaceId() ?? DEFAULT_WORKSPACE_ID;
  return ws.replace(/[^A-Za-z0-9-]/g, "_").slice(0, 64);
}

function crmStateFile(): string {
  return path.join(process.env.AIWS_DATA_DIR ?? path.join(process.cwd(), ".data"), "crm-status", `${wsKey()}.json`);
}

function readState(): { lastError?: string; lastOkAt?: number } {
  try {
    return JSON.parse(fs.readFileSync(crmStateFile(), "utf8")) as { lastError?: string; lastOkAt?: number };
  } catch {
    return {};
  }
}

function writeState(state: { lastError?: string; lastOkAt?: number }): void {
  fs.mkdirSync(path.dirname(crmStateFile()), { recursive: true });
  const tmp = `${crmStateFile()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state), { mode: 0o600 });
  fs.renameSync(tmp, crmStateFile());
}

/** Успешный вызов CRM: отметка времени в статус воркспейса (для карточки и /api/crm/config). */
export function markCrmOk(): void {
  writeState({ ...readState(), lastError: undefined, lastOkAt: Date.now() });
}

/** Сбой CRM: текст ошибки в статус воркспейса (событие об ошибке шлёт триггер). */
export function markCrmError(message: string): void {
  writeState({ ...readState(), lastError: message.slice(0, 300), lastOkAt: readState().lastOkAt });
}

/** Последний статус CRM воркспейса (ошибка/время успеха) — честный статус в карточке диалога. */
export function readCrmStatus(): { lastError?: string; lastOkAt?: number } {
  return readState();
}
