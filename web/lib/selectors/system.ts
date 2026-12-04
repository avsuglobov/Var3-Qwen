import type { IntegrationRunState } from "@/lib/integrations/types";
import type { Integration } from "@/lib/schemas";

/**
 * Чистые функции и константы финальной группы этапа 3 — «Интеграции, Настройки, Справка» (блок 3.3: «Помощь» → «Справка»):
 * данные захардкожены в разделах прототипа (sections2.js integrations()/settings()/help()),
 * поэтому портируются как есть, а не через сид data.js.
 */

/* ----------------------------------------------------------- Интеграции */

/** Текст статус-бейджа карточки (status-badge on/off прототипа). */
export function integrationStatusText(connected: boolean): string {
  return connected ? "Подключено" : "Не подключено";
}

/**
 * Честный текст статуса прогона карточки (блок «честность интерфейса»): слово
 * соответствует состоянию из журнала, а не наличию ключей или тумблеру подключения.
 * "stale" выделен отдельно — успех старше порога честнее назвать «давно», чем «работает».
 * R5, пункт 2: при idle hasKeys различает причины — без ключей «Не настроено», с ключами
 * без прогонов «Ключи введены, связь не проверялась»; hasKeys не передан (журнал не загружен,
 * старые callers) — прежнее «Не запускалась».
 */
export function integrationRunStateText(state: IntegrationRunState, hasKeys?: boolean): string {
  if (state === "ok") return "Работает";
  if (state === "error") return "Ошибка";
  if (state === "stale") return "Давно не запускалась";
  return hasKeys === undefined ? "Не запускалась" : hasKeys ? "Ключи введены, связь не проверялась" : "Не настроено";
}

/** Точка статуса прогона: успех — зелёная, ошибка — красная, остальное — нейтральная (не только цветом: рядом слово). */
export function integrationRunStateTone(state: IntegrationRunState): "status" | "critical" | "muted" {
  return state === "ok" ? "status" : state === "error" ? "critical" : "muted";
}

/**
 * Наложение сохранённых состояний подключений на справочник (этап 7): у интеграции
 * с сохранённым состоянием — оно, у остальных — статус справочника; неизвестные id
 * игнорируются, вход не мутируется.
 */
export function applyConnectionStates(
  reference: readonly Integration[],
  saved: readonly { id: string; connected: boolean }[] | null | undefined
): Integration[] {
  if (!saved || saved.length === 0) return [...reference];
  const map = new Map(saved.map((c) => [c.id, c.connected]));
  return reference.map((it) => (map.has(it.id) ? { ...it, connected: map.get(it.id) === true } : it));
}

/* ----------------------------------------------------------- Настройки */

/** Вкладки «Настроек» — порядок и подписи tabs[] прототипа (settingsTab по умолчанию «profile»). Этап 21 добавил «mail», этап 22 — «telegram». Блок 3.3: «Биллинг» переименован в «Счета клиентам». */
/** Лимит открытого API (этап 28): запросов в минуту на ключ (дубль V1_RATE_LIMIT сервера — проверяется тестом). */
export const V1_RATE_LIMIT = 60;

export const SETTINGS_TABS = [
  { id: "profile", label: "Профиль" },
  { id: "company", label: "Компания" },
  { id: "roles", label: "Роли" },
  { id: "channels", label: "Каналы" },
  { id: "notifications", label: "Уведомления" },
  { id: "mail", label: "Почта" },
  { id: "telegram", label: "Telegram" },
  { id: "calendar", label: "Календарь" },
  { id: "workflows", label: "Автоматизации" },
  { id: "api", label: "Открытый API" },
  { id: "hooks", label: "Вебхуки" },
  { id: "security", label: "Безопасность" },
  { id: "billing", label: "Счета клиентам" },
  { id: "tariff", label: "Тариф" },
  { id: "data", label: "Данные" }
] as const;

export type SettingsTab = (typeof SETTINGS_TABS)[number]["id"];

export const DEFAULT_SETTINGS_TAB = "profile";

/**
 * Deep-link «Настроек» (R5, пункт 4: карточки-каналы в «Интеграциях» ведут на свою вкладку):
 * /settings?tab=… открывает конкретную вкладку. Неизвестный или отсутствующий tab — undefined
 * (профиль по умолчанию); легаси-таба «integrations» сюда не доходит — её перехватывает
 * legacyRedirect() на страницу. Чистая функция — покрывается unit-тестом.
 */
export function initialSettingsTab(tab?: string | null): SettingsTab | undefined {
  return SETTINGS_TABS.some((t) => t.id === tab) ? (tab as SettingsTab) : undefined;
}

/* ------------------------------------------- Группы вкладок (блок 3.2) */

export interface SettingsTabGroup {
  /** Стабильный id группы (не роут). */
  id: string;
  /** Заголовок группы — некликабельный. */
  label: string;
  /** id вкладок в порядке показа; все вкладки SETTINGS_TABS попадают ровно один раз. */
  tabs: readonly SettingsTab[];
}

/**
 * Группировка вкладок «Настроек» для вертикального бокового меню (блок 3.2). Состав подобран
 * по фактическому списку вкладок; сами вкладки и их порядок внутри группы не меняют механики
 * выбора (состояние клиента), меняется только визуальная структура.
 */
export const SETTINGS_TAB_GROUPS: readonly SettingsTabGroup[] = [
  { id: "account", label: "Аккаунт и доступ", tabs: ["profile", "company", "roles", "security", "api"] },
  { id: "channels", label: "Каналы", tabs: ["channels", "mail", "telegram", "calendar"] },
  { id: "data", label: "Данные и автоматизация", tabs: ["workflows", "hooks", "data"] },
  { id: "service", label: "Сервис", tabs: ["notifications", "billing", "tariff"] }
] as const;

/** Группы с подписями вкладок: группы → вкладки; вкладка без группы — ошибка сборки списка (для теста). */
export function settingsTabGroups(): { id: string; label: string; tabs: { id: SettingsTab; label: string }[] }[] {
  return SETTINGS_TAB_GROUPS.map((g) => ({
    id: g.id,
    label: g.label,
    tabs: g.tabs.map((tab) => {
      const def = SETTINGS_TABS.find((t) => t.id === tab);
      if (!def) throw new Error(`Неизвестная вкладка «${tab}» в группе «${g.id}»`);
      return { id: def.id, label: def.label };
    })
  }));
}

export interface RoleAccessRow {
  role: string;
  access: string;
}

/** Таблица «Роли и доступ» — фикстура settingsTab("roles") прототипа. */
export const ROLE_ACCESS: readonly RoleAccessRow[] = [
  { role: "Владелец", access: "Полный" },
  { role: "Менеджер", access: "Диалоги, CRM" },
  { role: "Бухгалтерия", access: "Документы" }
];

export interface NotificationToggle {
  key: string;
  def: boolean;
}

/** Переключатели «Уведомлений» — toggleRow() прототипа (4 ключа) + «Итог синхронизации» этапа 20. */
export const NOTIFICATION_TOGGLES: readonly NotificationToggle[] = [
  { key: "Новый лид", def: true },
  { key: "Передача менеджеру", def: true },
  { key: "Согласование документа", def: true },
  { key: "Ошибка агента (КРИТИЧНО)", def: false },
  // Этап 20: событие «итог синхронизации» — пятый тумблер; по умолчанию выключен (авто-синк раз в 15 минут — не спамить)
  { key: "Итог синхронизации", def: false },
  // Этап 24: напоминания о дедлайнах задач письмом (шина: task.due → SMTP-маппинг); включён по умолчанию
  { key: "Дедлайн задачи", def: true }
];

/** Значения полей «Профиля» и «Компании» — fieldRow() прототипа (статичные демо-значения). */
export const SETTINGS_DEFAULTS = {
  profileName: "ВВ",
  profileEmail: "demo@ai-workspace",
  profileTz: "UTC+3 Москва",
  companyName: "",
  companySite: "demo.site",
  companyAbout: ""
} as const;

/* ----------------------------------------------------------- Тариф (этап 7) */

/** Доступные тарифы: названия без цен — цены не выдумываются (биллинг — внешний сервис). */
export const TARIFFS: readonly string[] = ["Пробный", "Базовый", "Профи"];

/** Тариф по умолчанию: демо (пробный период). */
export const DEFAULT_TARIFF = "Пробный";

/** Сообщение после импорта файла данных — текст тоста importJSON прототипа (db.js). */
export function importFeedback(dropped: number): string {
  return dropped > 0
    ? `Данные импортированы, пропущено некорректных записей: ${dropped}`
    : "Данные импортированы";
}

/* ----------------------------------------------------------- Справка (бывш. «Помощь», блок 3.3) */

/** Каждая строка переименована по правилу «AI-» вместо «ИИ-» (scripts/ai-naming.mjs, этап 3). */
export const HELP_INITIAL = "Спросите, как настроить AI-сотрудника или подключить канал.";

/** Автор ответов чата обучения (bindChat("helpInput", …, "Справка", …) прототипа). Блок 3.3: «Помощь» → «Справка». */
export const HELP_WHO = "Справка";

/** Ответ поддержки без сценария — fallback bindChat прототипа (scriptedReply отвечает по ключевым словам). */
export const HELP_FALLBACK_REPLY = "Вот краткое руководство по этому вопросу (демо).";
