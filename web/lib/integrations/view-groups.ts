/**
 * UX-правка страницы «Каналы и интеграции»: панель вкладок-фильтров под заголовком и
 * карточки-якоря Волны 5 в верхней витрине. Чистая логика без React — покрывается
 * unit-тестом (tests/integrations-view-groups.test.ts); вид использует только эти карты.
 *
 * Проблема: в верхней витрине были только 5 базовых плиток справочника INTEGRATIONS
 * (amoCRM, Bitrix24, Telegram, Календари, REST API), а карточки Волны 5 (STT, CRM-шлюз,
 * ВКонтакте, Авито, Веб-виджет, Мессенджеры) — далеко ниже под прокруткой: на первом
 * экране казалось, что новых интеграций нет.
 */

/** Группа содержимого страницы. */
export type IntegrationsGroup = "channels" | "crm-cal" | "ai-api";
/** Активная вкладка: «Все» (по умолчанию) или одна из групп. */
export type IntegrationsTab = "all" | IntegrationsGroup;

/** Вкладки страницы — рендерятся под заголовком в том же стиле, что SETTINGS_TABS. */
export const INTEGRATIONS_TABS: readonly { id: IntegrationsTab; label: string }[] = [
  { id: "all", label: "Все" },
  { id: "channels", label: "Каналы связи" },
  { id: "crm-cal", label: "CRM и календари" },
  { id: "ai-api", label: "AI, голос и API" }
] as const;

/**
 * Группа верхней карточки справочника INTEGRATIONS (id → группа). Нет записи — карточка
 * относится только к «Все» (например, «Документы» и «Телефония» из блока «Скоро»).
 */
export const REFERENCE_GROUP: Record<string, IntegrationsGroup> = {
  "int-tg": "channels",
  "int-wa": "channels",
  "int-cal": "crm-cal",
  "int-amocrm": "crm-cal",
  "int-bitrix": "crm-cal",
  "int-api": "ai-api"
};

/** Развёрнутый блок настроек ниже витрины (обёртка-секция вокруг существующей карточки). */
export interface IntegrationBlock {
  /** Короткий ключ (совпадает с ключом якорной карточки Волны 5, если она есть). */
  key: string;
  /** id секции-якоря для scrollIntoView (уникален на странице). */
  id: string;
  group: IntegrationsGroup;
  /** Название для aria-label секции. */
  name: string;
}

/**
 * Все развёрнутые блоки настроек под витриной. id секций новые, но внутренности
 * (карточки с их data-testid, полями и обработчиками) не тронуты — существующие
 * e2e/unit тесты продолжают находить всё по прежним селекторам.
 */
export const INTEGRATION_BLOCKS: readonly IntegrationBlock[] = [
  { key: "ai-provider", id: "int-block-ai-provider", group: "ai-api", name: "ИИ-провайдер" },
  { key: "ai-gateway", id: "int-block-ai-gateway", group: "ai-api", name: "LLM-шлюз" },
  { key: "web-search", id: "int-block-web-search", group: "ai-api", name: "Веб-поиск" },
  { key: "stt", id: "int-block-stt", group: "ai-api", name: "Распознавание голоса (STT)" },
  { key: "crm", id: "int-block-crm", group: "crm-cal", name: "CRM-шлюз" },
  { key: "vk", id: "int-block-vk", group: "channels", name: "ВКонтакте" },
  { key: "avito", id: "int-block-avito", group: "channels", name: "Авито" },
  { key: "widget", id: "int-block-widget", group: "channels", name: "Веб-виджет" },
  { key: "messenger", id: "int-block-messenger", group: "channels", name: "Мессенджеры (WhatsApp/VK/Max)" }
] as const;

/** Якорная карточка Волны 5 в верхней витрине (статус + «Настроить» → прокрутка к блоку). */
export interface IntegrationAnchor {
  key: string;
  /** id блока из INTEGRATION_BLOCKS, к которому ведёт кнопка «Настроить». */
  blockId: string;
  group: IntegrationsGroup;
  name: string;
  desc: string;
  /** Ключ иконки INTEGRATION_ICON вида (страница). */
  icon: "message-circle" | "store" | "mic" | "panel-top";
}

/** Четыре якоря Волны 5: ВКонтакте, Авито, STT, Веб-виджет (в едином дизайне витрины). */
export const INTEGRATION_ANCHORS: readonly IntegrationAnchor[] = [
  { key: "vk", blockId: "int-block-vk", group: "channels", name: "ВКонтакте", desc: "Сообщества и Callback API", icon: "message-circle" },
  { key: "avito", blockId: "int-block-avito", group: "channels", name: "Авито", desc: "Мессенджер и контекст объявлений", icon: "store" },
  { key: "stt", blockId: "int-block-stt", group: "ai-api", name: "Распознавание голоса (STT)", desc: "Whisper / Yandex SpeechKit", icon: "mic" },
  { key: "widget", blockId: "int-block-widget", group: "channels", name: "Веб-виджет", desc: "Онлайн-чат для сайта", icon: "panel-top" }
] as const;

/** Валидация deep-link ?tab=: известное значение — вкладка, остальное — «Все». */
export function initialIntegrationsTab(tab?: string | null): IntegrationsTab {
  return INTEGRATIONS_TABS.some((t) => t.id === tab) ? (tab as IntegrationsTab) : "all";
}

/** Видима ли сущность с группой `group` на вкладке `tab` (нет группы — только на «Все»). */
export function matchesGroup(tab: IntegrationsTab, group: IntegrationsGroup | null): boolean {
  return tab === "all" || group === tab;
}

/** Группа верхней карточки справочника (null — только «Все»). */
export function groupOfReference(id: string): IntegrationsGroup | null {
  return REFERENCE_GROUP[id] ?? null;
}
