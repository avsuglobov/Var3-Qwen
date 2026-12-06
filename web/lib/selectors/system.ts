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

/** Вкладки «Настроек» — этап 35 «Тёплой редакции»: 15 прежних вкладок собраны в 6 горизонтальных
 *  (Профиль, Команда и роли, Каналы и интеграции, Автоматизации, Безопасность, Тариф и данные);
 *  прежние вкладки стали секциями внутри них (карта — LEGACY_SETTINGS_TAB_MAP). */
/** Лимит открытого API (этап 28): запросов в минуту на ключ (дубль V1_RATE_LIMIT сервера — проверяется тестом). */
export const V1_RATE_LIMIT = 60;

export const SETTINGS_TABS = [
  { id: "profile", label: "Профиль" },
  { id: "roles", label: "Команда и роли" },
  { id: "channels", label: "Каналы и интеграции" },
  { id: "automation", label: "Автоматизации" },
  { id: "security", label: "Безопасность" },
  { id: "data", label: "Тариф и данные" }
] as const;

export type SettingsTab = (typeof SETTINGS_TABS)[number]["id"];

export const DEFAULT_SETTINGS_TAB = "profile";

/**
 * Карта прежних вкладок (до этапа 35) в новые: deep-link /settings?tab=<старый id> открывает
 * вкладку, где теперь живёт соответствующая секция. Вкладки, чей id совпал с новым (profile,
 * roles, channels, security, data), в карту не входят — попадают напрямую. Чистая функция —
 * покрывается unit-тестом.
 */
export const LEGACY_SETTINGS_TAB_MAP: readonly { from: string; to: SettingsTab }[] = [
  { from: "company", to: "profile" },
  { from: "mail", to: "channels" },
  { from: "telegram", to: "channels" },
  { from: "calendar", to: "channels" },
  { from: "api", to: "channels" },
  { from: "notifications", to: "automation" },
  { from: "workflows", to: "automation" },
  { from: "hooks", to: "automation" },
  { from: "billing", to: "data" },
  { from: "tariff", to: "data" }
] as const;

/**
 * Deep-link «Настроек» (R5, пункт 4: карточки-каналы в «Интеграциях» ведут на свою вкладку):
 * /settings?tab=… открывает конкретную вкладку — по текущему id или по карте легаси
 * (этап 35: 15 вкладок → 6). Неизвестный или отсутствующий tab — undefined (профиль по
 * умолчанию); легаси-таба «integrations» сюда не доходит — её перехватывает legacyRedirect()
 * на страницу. Чистая функция — покрывается unit-тестом.
 */
export function initialSettingsTab(tab?: string | null): SettingsTab | undefined {
  if (SETTINGS_TABS.some((t) => t.id === tab)) return tab as SettingsTab;
  return LEGACY_SETTINGS_TAB_MAP.find((r) => r.from === tab)?.to;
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
  // этап 35: поля учётной записи больше не демо-заглушки — имя из auth, часовой пояс
  // определяется браузером (тот же источник, что у часов шапки); остались поля компании.
  companySite: "demo.site"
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
