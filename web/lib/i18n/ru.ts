/** Словарь интерфейса (русский). Все строки — здесь, чтобы позже добавить другие локали. */
export const ru = {
  skipToContent: "Перейти к содержимому",
  search: { placeholder: "Поиск по разделам, сотрудникам, лидам…", dialogTitle: "Командная палитра", empty: "Ничего не найдено", groupSections: "Разделы", groupActions: "Действия" },
  topbar: {
    openMenu: "Открыть меню",
    collapse: "Свернуть меню",
    expand: "Развернуть меню",
    agents: "агентов",
    agentsOnline: "в сети",
    agentsLoading: "Статус агентов загружается",
    trial: "Пробный период",
    trialDays: "дн.",
    notifications: "Уведомления",
    demoUser: "Администратор",
    demoMonogram: "А",
    loading: "—"
  },
  theme: { label: "Тема оформления", light: "Светлая", dark: "Тёмная", system: "Системная", toggle: "Переключить тему" },
  nav: { label: "Основная навигация", drawerTitle: "Меню" },
  placeholder: { soon: "Раздел появится позже", reference: "Эталон поведения: демо-прототип, раздел", demo: "Демо", wip: "В разработке" }
} as const;

export type Dictionary = typeof ru;
