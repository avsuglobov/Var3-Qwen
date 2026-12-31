import type { IntegrationStatus } from "@/lib/integrations/types";
import type { UserRole } from "@/lib/constants";
import { integrationRunStateText } from "@/lib/selectors/system";
import { isOverdue, todayISO } from "@/lib/selectors/tasks";
import type { Conversation, Document, Email, OnboardingStep, Task, TgMessage } from "@/lib/schemas";
import {
  buildUnifiedInbox,
  type ConversationListItem
} from "@/lib/selectors/unified-inbox";

/**
 * Данные для индикаторов навигации (R6, блок A): счётчики «Диалогов», «Документов», «Задач»,
 * состояния каналов и прогресс настройки — всё считается из данных, ничего не выдумывается.
 * Правила честности:
 *  - значение не посчитать (нет поля, данные не загружены) — оно не отдаётся (null/без поля):
 *    элемент интерфейса с таким значением не показывается;
 *  - нулевой счётчик отдаётся числом 0 — решение «спрятать» принимает интерфейс (блок B);
 *  - состояния каналов — из getChannelStatuses() сервера: CRM и ИИ-провайдер по журналу
 *    прогонов, Telegram и Почта по результатам фоновых опросов (lastOkAt/lastError);
 *  - роль учитывается: у «наблюдателя» разделы настройки («Интеграции», «Настройки») недоступны —
 *    их состояния не отдаются.
 *
 * dialogs.mine — «назначенные текущему пользователю» — НЕ отдаётся: поля назначения нет ни в
 * одном из трёх источников диалогов (conversations, emails, tg-messages). Строка «Мои» в сайдбаре
 * (блок B) не показывается; появится, когда в данных появится поле исполнителя диалога.
 */

/* ------------------------------------------------------------ типы */

/** Integration run journal is manager/admin-only; open demo mode is the legacy admin context. */
export function canReadIntegrationRuns(role: UserRole | null | undefined, authMode?: string): boolean {
  return role !== "viewer" && (authMode === "open" || role === "admin" || role === "manager");
}


/** Состояние пилюли канала: ok/error — реальные результаты проверки связи; idle — не проверялась; unknown — данных нет. */
export type NavStatusState = "ok" | "error" | "idle" | "unknown";

export interface NavStatusItem {
  state: NavStatusState;
  /** Краткая причина: «Связь OK», текст последней ошибки, «Не настроено», «Ключи введены, связь не проверялась»… */
  reason: string;
  /** Момент последней проверки связи, мс с эпохи; null — проверок не было или момент неизвестен. */
  lastCheckAt: number | null;
}

export interface NavSetup {
  done: number;
  total: number;
  /** Первый невыполненный шаг: название и маршрут раздела (null — маршрута для шага нет). */
  next: { name: string; route: string | null } | null;
}

export interface NavIndicators {
  dialogs: { new: number | null; needHuman: number | null; unanswered: number | null };
  docs: { pending: number | null };
  tasks: { overdue: number | null };
  status: { ai: NavStatusItem | null; telegram: NavStatusItem | null; mail: NavStatusItem | null; crm: NavStatusItem | null };
  setup: NavSetup | null;
}

/* ------------------------------------------------------------ счётчики «Диалогов» */

/**
 * Обращения со статусом «Новое» по всем каналам: у чатов поля status нет — честное «Новое»
 * (нет поля — новое обращение), у писем и Telegram — их собственный статус.
 */
export function countDialogsNew(items: readonly ConversationListItem[]): number {
  return items.filter((it) => it.status === "Новое").length;
}

/**
 * Эскалации и режим «Менеджер отвечает», не обработанные. Эскалация в диалогах — это передача
 * человеку: у чатов режим mode «human» (событие handoff.requested этапа 23 рождается именно
 * этим переключением), у писем и Telegram — поле responder «human». Обработанные (статус
 * «Обработано») не считаются: менеджер их закрыл.
 */
export function countDialogsNeedHuman(items: readonly ConversationListItem[]): number {
  return items.filter((it) => it.responder === "human" && it.status !== "Обработано").length;
}

/**
 * Последнее сообщение от клиента без ответа. Источники считаются по-разному — по тому, что
 * данные честно хранят:
 *  - чат: последнее сообщение в треде от клиента И диалог не помечен «Обработано» (отметку
 *    оператора уважаем: закрытый им диалог не «висит без ответа»);
 *  - письмо/Telegram: статус «Новое». Поле «ответ отправлен» в записях не хранится; единственный
 *    маркер ответа — переход статуса при отправке (/api/mail/[id]/reply переводит «Новое»
 *    в «В работе»), поэтому «В работе» не считается ни отвеченным, ни без ответа — честно
 *    утверждать «без ответа» можно только про тронутое ни разу.
 */
export function countDialogsUnanswered(parts: {
  chats?: readonly Conversation[];
  emails?: readonly Email[];
  telegram?: readonly TgMessage[];
}): number {
  let n = 0;
  for (const c of parts.chats ?? []) {
    const last = c.messages[c.messages.length - 1];
    const status = c.status ?? "Новое";
    if (last && last.from === "client" && status !== "Обработано") n += 1;
  }
  for (const m of parts.emails ?? []) if (m.status === "Новое") n += 1;
  for (const m of parts.telegram ?? []) if (m.status === "Новое") n += 1;
  return n;
}

/* ------------------------------------------------------------ «Документы» и «Задачи» */

/** Документы в «Очереди согласования» со статусом «На согласовании» (поле status = pending). */
export function countDocsPending(documents: readonly Document[]): number {
  return documents.filter((d) => d.status === "pending").length;
}

/** Просроченные и невыполненные задачи (сравнение строк YYYY-MM-DD — как в «Задачах»). */
export function countTasksOverdue(tasks: readonly Task[], today: string): number {
  return tasks.filter((t) => isOverdue(t, today)).length;
}

/* ------------------------------------------------------------ формат счётчика (блок B) */

/**
 * Формат числа-индикатора: null/undefined и 0 — не показывать (null), больше 99 — «99+»,
 * остальное — число строкой. Чистая функция — сама разметка в блоке B.
 */
export function formatNavCount(value: number | null | undefined): string | null {
  if (value === null || value === undefined || value <= 0) return null;
  return value > 99 ? "99+" : String(value);
}

/* ------------------------------------------------------------ состояния каналов */

/**
 * Состояние канала для пилюли из статуса getIntegrationStatus/getChannelStatuses:
 *  - статус не пришёл (журнал ещё не загружен, запрос не удался) — unknown («данных нет»);
 *  - ok — «Связь OK», момент — последний успешный прогон/тик;
 *  - error — краткая причина = текст последней ошибки (до 120 знаков), момент — прогона;
 *  - stale («Давно не запускалась») — честно показывается как idle с этой причиной:
 *    связь не подтверждена свежей проверкой, врать «OK» нельзя;
 *  - idle — причина различает «Не настроено» и «Ключи введены, связь не проверялась»
 *    (hasKeys из статуса; не передан — прежнее «Не запускалась»).
 */
export function mapChannelStatus(status: IntegrationStatus | undefined): NavStatusItem {
  if (!status) return { state: "unknown", reason: "Состояние пока не определено", lastCheckAt: null };
  if (status.state === "ok") return { state: "ok", reason: "Связь OK", lastCheckAt: status.lastOkAt ?? status.lastRunAt };
  if (status.state === "error") {
    const reason = (status.lastError?.message ?? integrationRunStateText("error")).slice(0, 120);
    return { state: "error", reason, lastCheckAt: status.lastRunAt };
  }
  if (status.state === "stale") return { state: "idle", reason: integrationRunStateText("stale"), lastCheckAt: status.lastRunAt };
  return { state: "idle", reason: integrationRunStateText("idle", status.hasKeys), lastCheckAt: status.lastRunAt };
}

/* ------------------------------------------------------------ «Настройка: N из M» */

/**
 * Маршруты шагов онбординга («С чего начать», сид ONBOARDING): id шага → раздел приложения,
 * где шаг делается. Шаг с неизвестным id (создан не сидом) — маршрут null: показываем только
 * название, ссылку не выдумываем.
 */
export const ONBOARDING_STEP_ROUTES: Record<string, string> = {
  reg: "/settings",
  company: "/settings",
  agent: "/agents",
  instruct: "/agents",
  "kb-test": "/storage",
  channels: "/integrations",
  crm: "/crm"
};

/** Прогресс настройки: выполнено N из M и первый невыполненный шаг. Шагов нет — null (карточка скрыта). */
export function setupProgress(steps: readonly OnboardingStep[]): NavSetup | null {
  if (steps.length === 0) return null;
  const total = steps.length;
  const done = steps.filter((s) => s.done).length;
  const nextStep = steps.find((s) => !s.done);
  return {
    done,
    total,
    next: nextStep ? { name: nextStep.name, route: ONBOARDING_STEP_ROUTES[nextStep.id] ?? null } : null
  };
}

/* ------------------------------------------------------------ роль */

/**
 * Разделы, скрытые у «наблюдателя» (R6, блок B, и ожидание e2e): «Интеграции» и «Настройки» —
 * разделы настройки; их содержимое (ключи, пользователи, каналы, бэкапы) — действия уровня
 * записи, сервер на основную массу таких маршрутов требует admin/manager (guardApi).
 * Остальные разделы наблюдателю доступны на чтение — счётчики для них считаются.
 */
const VIEWER_HIDDEN_SECTIONS: readonly string[] = ["integrations", "settings"];

export function sectionAllowedForRole(role: UserRole, sectionId: string): boolean {
  return !(role === "viewer" && VIEWER_HIDDEN_SECTIONS.includes(sectionId));
}

/** У «наблюдателя» состояния каналов не отдаются (их пилюли ведут в скрытые у него разделы настройки). */
export function filterIndicatorsForRole(indicators: NavIndicators, role: UserRole): NavIndicators {
  if (sectionAllowedForRole(role, "integrations")) return indicators;
  return { ...indicators, status: { ai: null, telegram: null, mail: null, crm: null } };
}

/* ------------------------------------------------------------ сборка */

/** Ключи состояний каналов в ответе /api/integrations/runs (channels сервера). */
export type ChannelStatusKey = "ai" | "telegram" | "mail" | "crm";

export const CHANNEL_STATUS_KEYS: readonly ChannelStatusKey[] = ["ai", "telegram", "mail", "crm"];

export interface NavIndicatorsInput {
  /** Роль текущего пользователя (открытый режим — «admin»). */
  role: UserRole;
  /** Источники «Диалогов»; undefined — данные ещё не загружены (счётчик не показывается). */
  chats?: readonly Conversation[];
  emails?: readonly Email[];
  telegram?: readonly TgMessage[];
  documents?: readonly Document[];
  tasks?: readonly Task[];
  onboarding?: readonly OnboardingStep[];
  /** channels из /api/integrations/runs; undefined — журнал ещё не загружен (пилюли скрыты). */
  channelStatuses?: Record<string, IntegrationStatus>;
}

/** Счётчик: данные не загружены (undefined) — null; загружены — число (0 — интерфейс скроет). */
function countOrUndefined(value: readonly unknown[] | undefined, count: () => number): number | null {
  return value === undefined ? null : count();
}

/** Сборка всех индикаторов из сырых данных слоя lib/api. Чистая функция — покрывается unit-тестами. */
export function buildNavIndicators(input: NavIndicatorsInput): NavIndicators {
  const dialogsNew = countOrUndefined(input.chats ?? input.emails ?? input.telegram, () =>
    countDialogsNew(
      buildUnifiedInbox({ chats: input.chats ?? [], emails: input.emails ?? [], telegram: input.telegram ?? [] })
    )
  );
  const needHuman = countOrUndefined(input.chats ?? input.emails ?? input.telegram, () =>
    countDialogsNeedHuman(
      buildUnifiedInbox({ chats: input.chats ?? [], emails: input.emails ?? [], telegram: input.telegram ?? [] })
    )
  );
  const unanswered = countOrUndefined(input.chats ?? input.emails ?? input.telegram, () =>
    countDialogsUnanswered({ chats: input.chats, emails: input.emails, telegram: input.telegram })
  );
  const pending = countOrUndefined(input.documents, () => countDocsPending(input.documents ?? []));
  const overdue = countOrUndefined(input.tasks, () => countTasksOverdue(input.tasks ?? [], todayISO()));
  const statuses: NavIndicators["status"] = { ai: null, telegram: null, mail: null, crm: null };
  if (input.channelStatuses !== undefined) {
    for (const key of CHANNEL_STATUS_KEYS) {
      statuses[key] = mapChannelStatus(input.channelStatuses[key]);
    }
  }
  const setup =
    input.onboarding === undefined ? null : setupProgress(input.onboarding);
  return filterIndicatorsForRole(
    {
      dialogs: { new: dialogsNew, needHuman, unanswered },
      docs: { pending },
      tasks: { overdue },
      status: statuses,
      setup
    },
    input.role
  );
}
