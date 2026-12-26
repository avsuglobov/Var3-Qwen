import {
  BarChart3,
  Bot,
  CheckSquare,
  Columns3,
  Database,
  LayoutDashboard,
  MessagesSquare,
  Plug,
  Settings,
  Truck,
  GraduationCap,
  Headset,
  type LucideIcon
} from "lucide-react";

/**
 * Этап «Тёплая редакция»: 16 разделов сжаты в 7 главных + группу «Ещё».
 *
 * Правила этапа:
 *  - маршруты не удаляются и не переименовываются: бывшие разделы «Лиды и автокасания»,
 *    «Документы» стали вкладками CRM (/leads, /docs → редирект на /crm?tab=…), «Цепочки» —
 *    вкладкой AI-сотрудников (/team → /agents?tab=team), «Календарь» — вкладкой Задач
 *    (/calendar → /tasks?tab=calendar); страницы старых адресов делают redirect
 *    (lib/nav-redirects.ts — единственное место знания о старых адресах);
 *  - «Справка» в меню больше не живёт — она в личном меню (аватар внизу сайдбара);
 *    маршрут /help остался;
 *  - «Интеграции» переименованы в «Каналы и интеграции» (id не менялся, дубли «Каналов»
 *    из «Настроек» объединяются на этапе настроек);
 *  - порядок главных пунктов: Обзор, Диалоги, CRM, Задачи, AI-сотрудники, База знаний,
 *    Аналитика; в «Ещё» — разделы, нужные реже (Снабжение и Обучение с бейджем «Бета»,
 *    каналы и настройки).
 *
 * Индикаторы (компоненты layout): «Диалоги» — счётчик «нужен человек», «Задачи» —
 * счётчик просроченных; единый числовой бейдж справа, нулевое значение скрыто.
 */

export interface NavItem {
  /** Сегмент маршрута: /<id>. */
  id: string;
  label: string;
  description: string;
  icon: LucideIcon;
  /** Этап плана (MIGRATION.md), на котором раздел получит полную реализацию. */
  stage: number;
}

export interface NavGroup {
  /** Стабильный идентификатор группы (раскладка меню, lib/nav-layout). */
  id: string;
  label: string;
  items: readonly NavItem[];
}

export const NAV_GROUPS: readonly NavGroup[] = [
  {
    id: "main",
    label: "Разделы",
    items: [
      { id: "overview", label: "Обзор", description: "Сводка по работе AI-сотрудников и текущая активность", icon: LayoutDashboard, stage: 2 },
      { id: "dialogs", label: "Диалоги", description: "Единый inbox: переписка, режим «Человек + ИИ», контекст клиента", icon: MessagesSquare, stage: 3 },
      { id: "crm", label: "CRM", description: "Сделки и лиды: воронка, журнал, автокасания, документы", icon: Columns3, stage: 3 },
      { id: "tasks", label: "Задачи", description: "Задачи и календарь: список, доска, события, экспорт .ics", icon: CheckSquare, stage: 7 },
      { id: "agents", label: "AI-сотрудники", description: "Команда AI-сотрудников, цепочки, мастер создания и тест-чат", icon: Bot, stage: 3 },
      { id: "storage", label: "База знаний", description: "Описание компании и источники знаний", icon: Database, stage: 6 },
      { id: "analytics", label: "Аналитика", description: "Разбор диалогов и качество цепочки", icon: BarChart3, stage: 7 }
    ]
  },
  {
    id: "more",
    label: "Ещё",
    items: [
      { id: "supply", label: "Снабжение", description: "Запросы поставщикам и сводная таблица условий", icon: Truck, stage: 7 },
      { id: "training", label: "Обучение", description: "Программы, тесты и сертификаты", icon: GraduationCap, stage: 7 },
      { id: "integrations", label: "Каналы и интеграции", description: "Telegram, почта, календари, amoCRM, Bitrix24 и API-ключи", icon: Plug, stage: 8 },
      { id: "settings", label: "Настройки", description: "Профиль, команда, тариф, автоматизации, безопасность", icon: Settings, stage: 8 },
      { id: "support", label: "Поддержка", description: "Обращения, SLA и состояние сервиса", icon: Headset, stage: 8 }
    ]
  }
] as const;

export const NAV_ITEMS: readonly NavItem[] = NAV_GROUPS.flatMap((g) => g.items);

/** Главная группа меню (7 пунктов без заголовка в сайдбаре). */
export const NAV_MAIN_GROUP_ID = "main";
/** Группа «Ещё»: редкие разделы, отделяется заголовком в сайдбаре. */
export const NAV_MORE_GROUP_ID = "more";

export function findNavItem(id: string): NavItem | undefined {
  return NAV_ITEMS.find((i) => i.id === id);
}

export const DEFAULT_ROUTE = "overview";
