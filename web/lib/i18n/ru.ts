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
  nav: { label: "Основная навигация", drawerTitle: "Меню", tabbar: "Нижняя навигация", tabbarMenu: "Меню" },
  sidebar: {
    create: "Создать",
    createLead: "Лид",
    createTask: "Задача",
    createDocument: "Документ",
    createInvoice: "Счёт клиенту",
    paletteHint: "Поиск по разделам и данным",
    statusTitle: "Состояние",
    statusAi: "ИИ",
    statusTelegram: "Telegram",
    statusMail: "Почта",
    statusCrm: "CRM",
    statusError: "ошибка",
    setupProgressAria: "Прогресс онбординга",
    setupTitle: "Настройка",
    setupNext: "Дальше",
    tariff: "Тариф",
    editMenu: "Настроить меню",
    logout: "Выйти",
    subNeedHuman: "Требуют человека",
    subUnanswered: "Без ответа",
    filterReset: "Сбросить фильтр",
    personalMenu: "Личное меню",
    personalSettings: "Настройки",
    personalHelp: "Справка"
  },
  status: {
    title: "Состояние каналов",
    agents: "Агенты",
    allOk: "Связь в порядке",
    hasError: "Есть ошибка связи",
    notChecked: "Связь не проверялась",
    openIntegrations: "Открыть «Каналы и интеграции»",
    // Названия каналов и короткие статусы в поповере точки состояния шапки (п.1.2 этапа 12);
    // полная причина — в title строки (как в прежних пилюлях сайдбара)
    channelAi: "AI-модель",
    channelTelegram: "Telegram",
    channelMail: "Почта",
    channelCrm: "CRM",
    // П.2.2 этапа 13: короткие статусы поповера согласованы со статусами интеграций —
    // «Не настроено» / «Подключено» / «Ошибка» (полная причина осталась в title строки)
    stateOk: "Подключено",
    stateError: "Ошибка",
    stateIdle: "Не настроено",
    stateNotConfigured: "Не настроено",
    stateUnknown: "Нет данных"
  },
  noAccess: {
    title: "Нет доступа",
    integrations: "Раздел «Каналы и интеграции» доступен администратору и менеджеру. Роль «Наблюдатель» видит данные, но не управляет подключениями и ключами.",
    settings: "Раздел «Настройки» доступен администратору. Роль «Наблюдатель» работает с данными в доступных разделах, но не меняет настройки рабочего пространства.",
    toOverview: "Обзор"
  },
  placeholder: { soon: "Раздел появится позже", reference: "Эталон поведения: демо-прототип, раздел", demo: "Демо", wip: "В разработке" }
} as const;

export type Dictionary = typeof ru;
