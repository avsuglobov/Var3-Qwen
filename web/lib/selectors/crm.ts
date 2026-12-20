import { nowStamp } from "@/lib/clock";
import { readLocalPref, writeLocalPref } from "@/lib/local-pref";
import type { IntegrationRunState, IntegrationStatus } from "@/lib/integrations/types";
import type { Funnel, Lead, LeadEvent, Stage } from "@/lib/schemas";
import type { Actor } from "@/lib/types";

/**
 * Чистые функции раздела «CRM» (этап 3, группа 3). Поведение перенесено из прототипа
 * (`../download/sections.js` crm()/crmJournal()/crmKanban()/crmTable(), `db.js` LEADS):
 * журнал смены по воронке, канбан стадий, таблица с фильтром и сортировкой,
 * правила создания/перемещения/удаления лида.
 */

/** Виды раздела: переключатель в шапке (как segmented в прототипе). */
export type CrmView = "journal" | "kanban" | "table";

export const VIEW_META: Record<CrmView, { label: string }> = {
  journal: { label: "Журнал" },
  kanban: { label: "Канбан" },
  table: { label: "Таблица" }
};

/* ------------------------------------------------------------------ вид по умолчанию и localStorage (блок 4) */

/** Вид по умолчанию — «Канбан» (блок 4). Выбранный вид сохраняется в localStorage и восстанавливается. */
export const CRM_DEFAULT_VIEW: CrmView = "kanban";

/** Ключ localStorage для вида CRM. */
export const CRM_VIEW_PREF_KEY = "crm-view:v1";

const CRM_VIEW_VALUES: readonly string[] = Object.keys(VIEW_META);

/**
 * Читает сохранённый вид: нет значения, битый JSON или недопустимое значение → «Канбан».
 * Обращение к localStorage — через lib/local-pref.ts (try/catch: SSR и приватный режим не падают).
 */
export function loadCrmView(storage?: Pick<Storage, "getItem">): CrmView {
  return readLocalPref(CRM_VIEW_PREF_KEY, CRM_DEFAULT_VIEW, CRM_VIEW_VALUES, storage) as CrmView;
}

/** Сохраняет выбранный вид (тихо пропускается, если localStorage недоступен). */
export function saveCrmView(view: CrmView, storage?: Pick<Storage, "setItem">): void {
  writeLocalPref(CRM_VIEW_PREF_KEY, view, storage);
}

/** Сортировки таблицы и цикл кнопки «Сортировка»: ID → Имя → Активность (как CRM_SORTS прототипа). */
export type TableSort = "id" | "name" | "activity";

export const CRM_SORTS: readonly { id: TableSort; label: string }[] = [
  { id: "id", label: "ID" },
  { id: "name", label: "Имя" },
  { id: "activity", label: "Активность" }
];

export function nextSort(current: TableSort): TableSort {
  const i = CRM_SORTS.findIndex((s) => s.id === current);
  return CRM_SORTS[(i + 1) % CRM_SORTS.length].id;
}

/** Подпись автора события журнала (как actor-ai/actor-human прототипа): ИИ / Менеджер. */
export const ACTOR_META: Record<Actor, string> = { ai: "ИИ", human: "Менеджер" };

/** Строка «Журнала смены»: событие любого лида воронки. */
export interface JournalRow {
  t: string;
  /** Метка времени (мс); у демо-событий нет — новые события всегда выше демо-событий. */
  ts?: number;
  actor: Actor;
  text: string;
  leadId: string;
}

/**
 * Новые события выше демо-событий; внутри группы — по времени ЧЧ:ММ по убыванию,
 * равные не меняют порядок (как evNewestFirst прототипа). Вход не мутируется.
 */
function evNewestFirst(a: JournalRow, b: JournalRow): number {
  const x = a.ts ?? 0;
  const y = b.ts ?? 0;
  if (x !== y) return y - x;
  return a.t < b.t ? 1 : a.t > b.t ? -1 : 0;
}

/** Лиды воронки в порядке хранилища. */
export function funnelLeads(leads: readonly Lead[], funnelId: string): Lead[] {
  return leads.filter((l) => l.funnelId === funnelId);
}

/** Все события лидов воронки, новейшие сверху (как crmJournal прототипа). */
export function journalEvents(leads: readonly Lead[], funnelId: string): JournalRow[] {
  const rows: JournalRow[] = [];
  for (const lead of funnelLeads(leads, funnelId)) {
    for (const e of lead.events) rows.push({ t: e.t, ts: e.ts, actor: e.actor, text: e.text, leadId: lead.id });
  }
  return rows.sort(evNewestFirst);
}

/** Карточка «КРИТИЧНО» на канбане: заметка содержит «Эскалация» (как в прототипе). */
export function isCritical(note: string | null | undefined): boolean {
  return !!note && note.includes("Эскалация");
}

/** Текст пустого состояния таблицы различает пустую воронку и пустой результат фильтра. */
export function crmTableEmptyMessage(totalCount: number, filter: string): string {
  if (totalCount === 0) return "В этой воронке пока нет лидов. Создайте лид кнопкой «Создать лид».";
  if (filter !== "all") return "На выбранной стадии пока нет лидов. Выберите другую стадию или нажмите «Все».";
  return "Лидов для отображения нет.";
}

/** Фильтр таблицы: «all» или стадия (как chip-фильтр crmTable). */
export function filterByStage(leads: readonly Lead[], stageId: string): Lead[] {
  return leads.filter((l) => stageId === "all" || l.stageId === stageId);
}

/**
 * Сортировка таблицы: ID — числовой порядок; Имя — ru-локаль; Активность — по убыванию
 * времени (как в прототипе). Вход не мутируется.
 */
export function sortTableLeads(leads: readonly Lead[], sort: TableSort): Lead[] {
  const copy = [...leads];
  if (sort === "name") copy.sort((x, y) => x.name.localeCompare(y.name, "ru"));
  else if (sort === "activity") copy.sort((x, y) => String(y.lastActivity ?? "").localeCompare(String(x.lastActivity ?? ""), "ru"));
  else copy.sort((x, y) => x.id.localeCompare(y.id, "ru", { numeric: true }));
  return copy;
}

/** Метка времени событий (ISO, lib/clock): хранится как есть, в местное время ПК форматируется при отображении (formatLocalHM). */
export function nowTime(): string {
  return nowStamp();
}

/**
 * Следующий номер лида: max числовой части «LD-NNNN» + 1, ведущие нули до 4 знаков
 * (как nextNum("LD-") прототипа; у сида максимум LD-1042 → новый LD-1043).
 */
export function nextLeadId(leads: readonly Lead[]): string {
  let max = 0;
  for (const lead of leads) {
    const m = /^LD-(\d+)$/.exec(lead.id);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `LD-${String(max + 1).padStart(4, "0")}`;
}

/** Первое событие созданного вручную лида (как db.createLead прототипа). */
export function createdLeadEvent(time: string = nowTime()): LeadEvent {
  return { t: time, ts: Date.now(), actor: "human", text: "Лид создан вручную" };
}

export interface NewLeadInput {
  name: string;
  channel: Lead["channel"];
  funnelId: string;
  agentId: string;
  note?: string;
}

/**
 * Новый лид из модалки создания: стадия «new», пустая заметка → пусто, пустое имя →
 * «Новый лид» (как в прототипе); событие «Лид создан вручную» и время UTC.
 */
export function buildLead(input: NewLeadInput, leads: readonly Lead[], time: string = nowTime()): Lead {
  return {
    id: nextLeadId(leads),
    name: input.name.trim() || "Новый лид",
    channel: input.channel,
    stageId: "new",
    funnelId: input.funnelId,
    agentId: input.agentId,
    value: null,
    lastActivity: time,
    note: input.note?.trim() ?? "",
    events: [createdLeadEvent(time)]
  };
}

/**
 * Патч перемещения лида на стадию (поведение db.moveLeadStage прототипа): стадия меняется,
 * добавляется событие «Перемещён в стадию „…"», обновляется активность. Тот же стадия —
 * изменения нет (null), как и в прототипе.
 */
export function moveStagePatch(lead: Lead, stageId: string, stages: readonly Stage[], time: string = nowTime()): Partial<Lead> | null {
  if (lead.stageId === stageId) return null;
  const stageName = stages.find((s) => s.id === stageId)?.name ?? stageId;
  return {
    stageId,
    lastActivity: time,
    events: [...lead.events, { t: time, ts: Date.now(), actor: "human", text: `Перемещён в стадию «${stageName}»` }]
  };
}

/** Диалог лида: контакт диалога совпадает с именем лида (как в прототипе). */
export function conversationForLead(lead: Lead, conversations: readonly { id: string; contactName: string }[]): { id: string } | undefined {
  return conversations.find((c) => c.contactName === lead.name);
}

/** Стадии воронки по справочнику стадий в порядке order (колонки канбана). */
export function funnelStages(funnel: Funnel, stages: readonly Stage[]): Stage[] {
  const byId = new Map(stages.map((s) => [s.id, s]));
  return funnel.stages.map((id) => byId.get(id)).filter((s): s is Stage => !!s).sort((a, b) => a.order - b.order);
}

/* ---------------------------------------------------------------- синхронизация с внешними CRM (этап 6) */

/** Внешние CRM из справочника интеграций (id записей INTEGRATIONS, генерируются gen:seed). */
export const CRM_SYNC_IDS = ["int-amocrm", "int-bitrix"] as const;

export interface CrmSyncRow {
  id: string;
  name: string;
  connected: boolean;
  /**
   * Честное состояние из журнала прогонов (R5, пункт 2: getIntegrationStatus в шапке CRM):
   * ok/stale/error/idle. null — журнал ещё не загружен (бейдж рисуется по справочнику).
   */
  state: IntegrationRunState | null;
  /** Есть ли ключи (для честного idle: «не настроено»/«не проверялась»); null — неизвестно. */
  hasKeys: boolean | null;
}

/**
 * Строки статуса синхронизации: внешние CRM из справочника интеграций в его порядке, с
 * состоянием из журнала прогонов (statuses[id] из /api/integrations/runs — тот же расчёт,
 * что у карточек «Интеграций»). statuses не задан (загрузка) — state null. Вход не мутируется.
 */
export function crmSyncRows(
  integrations: readonly { id: string; name: string; connected: boolean }[],
  statuses?: Record<string, IntegrationStatus> | null
): CrmSyncRow[] {
  return CRM_SYNC_IDS.map((id) => integrations.find((i) => i.id === id))
    .filter((i): i is { id: string; name: string; connected: boolean } => !!i)
    .map((i) => {
      // undefined/null — журнал ещё не загружен (fallback справочника); объект без записи —
      // журнал загружен: честный idle с причиной по hasKeys (R5, пункт 2)
      const status = statuses == null ? null : statuses[i.id];
      return {
        id: i.id,
        name: i.name,
        connected: i.connected,
        state: status?.state ?? (statuses == null ? null : "idle"),
        hasKeys: status?.hasKeys ?? null
      };
    });
}

/** Короткое состояние для бейджа шапки CRM (полные тексты — integrationRunStateText на карточках). */
export function crmSyncStateText(state: IntegrationRunState | null, connected: boolean, hasKeys?: boolean | null): string {
  if (state === "ok") return "ОК";
  if (state === "error") return "Ошибка";
  if (state === "stale") return "давно";
  if (state === "idle") {
    // R5, пункт 2: idle с причиной — «не настроено» (без ключей) / «не проверялась» (ключи есть,
    // прогонов не было); hasKeys неизвестен — прежнее «не запускалась».
    return hasKeys === undefined || hasKeys === null ? "не запускалась" : hasKeys ? "не проверялась" : "не настроено";
  }
  return connected ? "ОК" : "нет связи"; // журнал ещё не загружен — прежнее поведение по справочнику
}

/**
 * Текст бейджа синхронизации в шапке CRM: «Синхр. amoCRM: ОК · Bitrix24: не запускалась».
 * Состояние — из журнала прогонов (честный статус, как на карточках «Интеграций»), а не
 * тумблер подключения; справочник используется, только пока журнал не загружен.
 * Без внешних CRM в справочнике — «нет подключения».
 */
export function crmSyncLabel(rows: readonly CrmSyncRow[]): string {
  if (rows.length === 0) return "Синхр. с CRM: нет подключения";
  return "Синхр. " + rows.map((r) => `${r.name}: ${crmSyncStateText(r.state, r.connected, r.hasKeys)}`).join(" · ");
}

/**
 * Тон точки бейджа (не только цветом — текст рядом): зелёная — все внешние CRM «ОК» по
 * журналу; красная — у любой «Ошибка»; серая — «давно»/«не запускалась» или журнал ещё
 * не загружен: это не ошибка, но и не работающая синхронизация.
 */
export function crmSyncTone(rows: readonly CrmSyncRow[]): "status" | "critical" | "muted" {
  if (rows.length === 0) return "muted";
  if (rows.some((r) => r.state === "error")) return "critical";
  if (rows.every((r) => r.state === "ok")) return "status";
  return "muted";
}
