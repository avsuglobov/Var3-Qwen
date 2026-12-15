/**
 * Блок 3.1 + «Тёплая редакция»: таблица редиректов «старый адрес → новый адрес».
 *
 * История:
 *  - Управление интеграциями объединено в едином разделе «Интеграции» (/integrations):
 *    карточки с ключами/тумблерами/статусами живут только там. Исторически вкладка
 *    «Интеграции» внутри «Настроек» не существовала (выбор вкладки — состояние клиента,
 *    URL не менялся), но закладки и глубокие ссылки на старые адреса могли появиться
 *    в ранних версиях и в документации.
 *  - «Тёплая редакция» (этап 2): бывшие пункты меню стали вкладками разделов —
 *    «Лиды и автокасания» и «Документы» — вкладками CRM, «Цепочки» — вкладкой
 *    AI-сотрудников, «Календарь» — вкладкой Задач. Страницы старых адресов остались
 *    и делают redirect на вкладку (маршруты не удаляются); лишний query сохраняется.
 * Таблица ниже — единственное место знания о старых адресах: page.tsx соответствующих
 * разделов вызывает legacyRedirect() и делает redirect() на новый адрес; тесты проверяют
 * маппинг как чистую функцию (tests/nav-redirects.test.ts). ID роутов (deep-link, e2e)
 * не меняются.
 */

/** Старые адреса-пути: целиком совпадающие pathname (без query и хвостовых слэшей). */
export const LEGACY_PATH_REDIRECTS: readonly { from: string; to: string }[] = [
  { from: "/settings/integrations", to: "/integrations" },
  { from: "/settings/connections", to: "/integrations" },
  { from: "/leads", to: "/crm?tab=leads" },
  { from: "/docs", to: "/crm?tab=docs" },
  { from: "/team", to: "/agents?tab=team" },
  { from: "/calendar", to: "/tasks?tab=calendar" }
];

/** Старые значения query-параметра tab у «/settings» (вкладки, переехавшие в «Интеграции»). */
export const LEGACY_SETTINGS_TABS: readonly { from: string; to: string }[] = [
  { from: "integrations", to: "/integrations" }
];

/**
 * Чистая функция маппинга: возвращает новый адрес или null (редирект не нужен).
 * pathname нормализуется (хвостовые слэши); tab — значение ?tab= «Настроек», если есть.
 */
export function legacyRedirect(pathname: string, tab?: string | null): string | null {
  const path = pathname.replace(/\/+$/, "") || "/";
  const byPath = LEGACY_PATH_REDIRECTS.find((r) => r.from === path);
  if (byPath) return byPath.to;
  if (path === "/settings" && tab) {
    const byTab = LEGACY_SETTINGS_TABS.find((r) => r.from === tab);
    if (byTab) return byTab.to;
  }
  return null;
}
