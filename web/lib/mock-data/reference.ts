/* Сгенерировано scripts/gen-seed.mjs из ../download/data.js — справочники (не меняются пользователем).
   Этап 31: записи снабжения и источников знаний переехали в снимок (seed.ts), график активности считается из диалогов. */
import { adapterOf } from "@/lib/integrations/adapters";
import type { ChainTemplate, Channel, Funnel, Integration, Stage, QuizQuestion } from "@/lib/schemas";

export const CHANNELS: Record<string, Channel> = {
  "telegram": {
    "id": "telegram",
    "name": "Telegram",
    "icon": "send-paper-plane"
  },
  "whatsapp": {
    "id": "whatsapp",
    "name": "WhatsApp",
    "icon": "message-circle"
  },
  "max": {
    "id": "max",
    "name": "MAX",
    "icon": "message-circle"
  },
  "vk": {
    "id": "vk",
    "name": "VK",
    "icon": "message-circle"
  },
  "avito": {
    "id": "avito",
    "name": "Авито",
    "icon": "globe"
  },
  "email": {
    "id": "email",
    "name": "Email",
    "icon": "mail"
  },
  "phone": {
    "id": "phone",
    "name": "Телефония",
    "icon": "phone"
  },
  "site": {
    "id": "site",
    "name": "Сайт",
    "icon": "globe"
  }
};
export const STAGES: Stage[] = [
  {
    "id": "new",
    "name": "Новые",
    "order": 0
  },
  {
    "id": "work",
    "name": "В работе",
    "order": 1
  },
  {
    "id": "qual",
    "name": "Квалификация",
    "order": 2
  },
  {
    "id": "deal",
    "name": "Сделка",
    "order": 3
  }
];
export const FUNNELS: Funnel[] = [
  {
    "id": "fn-sales",
    "name": "Продажи",
    "agentId": "ag-sales",
    "stages": [
      "new",
      "work",
      "qual",
      "deal"
    ]
  },
  {
    "id": "fn-support",
    "name": "Поддержка",
    "agentId": "ag-support",
    "stages": [
      "new",
      "work",
      "qual",
      "deal"
    ]
  },
  {
    "id": "fn-supply",
    "name": "Снабжение",
    "agentId": "ag-supply",
    "stages": [
      "new",
      "work",
      "qual",
      "deal"
    ]
  }
];
export const QUIZZES: Record<string, QuizQuestion[]> = {
  "crs-1": [
    {
      "q": "Что определяет, как AI-сотрудник отвечает клиенту?",
      "options": [
        "Цвет интерфейса",
        "Инструкция и база знаний",
        "Размер экрана",
        "Время суток"
      ],
      "answer": 1
    },
    {
      "q": "Какие действия ИИ выполняет только после согласования?",
      "options": [
        "Любые ответы клиенту",
        "Те, что в правилах отмечены «согласует менеджер»",
        "Только приветствия",
        "Никакие"
      ],
      "answer": 1
    },
    {
      "q": "Что делает AI-сотрудник поддержки, если вопроса нет в базе знаний?",
      "options": [
        "Выдумывает ответ",
        "Закрывает диалог",
        "Переводит диалог на человека",
        "Просит подождать неделю"
      ],
      "answer": 2
    },
    {
      "q": "Сколько дней длится пробный период?",
      "options": [
        "7",
        "14",
        "30",
        "90"
      ],
      "answer": 1
    },
    {
      "q": "Где менеджер забирает диалог у ИИ?",
      "options": [
        "В «Диалогах», кнопка «Передать менеджеру»",
        "В «Настройках»",
        "В «Календаре»",
        "В «Интеграциях»"
      ],
      "answer": 0
    }
  ],
  "crs-2": [
    {
      "q": "Какая главная цель первого сообщения клиенту?",
      "options": [
        "Сразу назвать цену",
        "Выяснить потребность",
        "Закрыть сделку",
        "Прислать каталог без вопросов"
      ],
      "answer": 1
    },
    {
      "q": "Можно ли обещать скидку без согласования?",
      "options": [
        "Да, всегда",
        "Только вечером",
        "Нет, скидку согласует менеджер",
        "Только постоянным клиентам"
      ],
      "answer": 2
    },
    {
      "q": "Какие стадии проходит сделка в воронке?",
      "options": [
        "Новые → В работе → Квалификация → Сделка",
        "Сделка → Новые",
        "Квалификация → Новые → Сделка",
        "Только «Новые»"
      ],
      "answer": 0
    },
    {
      "q": "Когда диалог стоит передать менеджеру?",
      "options": [
        "Никогда",
        "Когда клиент готов к сделке или вопрос вне базы знаний",
        "После каждого сообщения",
        "Только ночью"
      ],
      "answer": 1
    }
  ],
  "crs-3": [
    {
      "q": "Клиент говорит «дорого». Что сделать первым?",
      "options": [
        "Сразу предложить скидку",
        "Согласиться и завершить разговор",
        "Уточнить, с чем клиент сравнивает и что для него важно",
        "Проигнорировать"
      ],
      "answer": 2
    },
    {
      "q": "Какой первый шаг при любом возражении?",
      "options": [
        "Перебить клиента",
        "Выслушать и уточнить причину",
        "Сменить тему",
        "Отправить шаблон"
      ],
      "answer": 1
    },
    {
      "q": "Кто согласует скидку выше установленного порога?",
      "options": [
        "ИИ самостоятельно",
        "Клиент",
        "Менеджер",
        "Никто"
      ],
      "answer": 2
    },
    {
      "q": "Клиент недоволен и просит вернуть деньги. Как действовать?",
      "options": [
        "Пообещать возврат от имени ИИ",
        "Эскалировать человеку для согласования",
        "Не отвечать",
        "Закрыть обращение"
      ],
      "answer": 1
    },
    {
      "q": "Зачем нужна работа с возражением?",
      "options": [
        "Чтобы выиграть спор",
        "Чтобы понять причину и вернуть разговор к потребности",
        "Чтобы закончить диалог быстрее",
        "Чтобы снизить цену"
      ],
      "answer": 1
    }
  ]
};
export const QUIZ_PASS: number = 0.7;
export const CHAIN_TEMPLATES: ChainTemplate[] = [
  {
    "id": "ch-services",
    "name": "Услуги",
    "nodes": [
      {
        "role": "Поддержка",
        "name": "Приём обращения"
      },
      {
        "role": "Продажи",
        "name": "Квалификация и КП"
      },
      {
        "role": "РОП",
        "name": "Контроль качества"
      }
    ]
  },
  {
    "id": "ch-prod",
    "name": "Производство",
    "nodes": [
      {
        "role": "Продажи",
        "name": "Заказ от клиента"
      },
      {
        "role": "Снабжение",
        "name": "Закупка комплектующих"
      },
      {
        "role": "Поддержка",
        "name": "Сопровождение отгрузки"
      }
    ]
  }
];
/** Карточки интеграций прототипа (без пометки адаптера — она выводится из реестра адаптеров). */
const INTEGRATION_CARDS: Omit<Integration, "available">[] = [
  {
    "id": "int-amocrm",
    "name": "amoCRM",
    "desc": "Синхронизация сделок и контактов",
    "connected": true,
    "icon": "refresh"
  },
  {
    "id": "int-bitrix",
    "name": "Bitrix24",
    "desc": "Сделки, задачи, контакты",
    "connected": true,
    "icon": "refresh"
  },
  {
    "id": "int-tg",
    "name": "Telegram",
    "desc": "Боты и каналы для общения",
    "connected": true,
    "icon": "send-paper-plane"
  },
  {
    "id": "int-wa",
    "name": "WhatsApp",
    "desc": "Обмен сообщениями с клиентами",
    "connected": false,
    "icon": "message-circle"
  },
  {
    "id": "int-cal",
    "name": "Календари",
    "desc": "Google / iCal для встреч",
    "connected": false,
    "icon": "calendar"
  },
  {
    "id": "int-api",
    "name": "REST API",
    "desc": "Программный доступ к платформе",
    "connected": true,
    "icon": "code"
  },
  {
    "id": "int-docs",
    "name": "Документы",
    "desc": "Шаблоны счётов, КП, актов в PDF",
    "connected": false,
    "icon": "file-text"
  },
  {
    "id": "int-phone",
    "name": "Телефония",
    "desc": "Звонки и запись разговоров",
    "connected": false,
    "icon": "phone"
  }
];

/**
 * Справочник «Интеграций» с честной пометкой available (блок «честность интерфейса»):
 * available = есть реализованный адаптер (adapterOf); у карточек без адаптера интерфейс
 * показывает «В разработке · Скоро» и не даёт включить то, что ещё не работает.
 * Пометка выводится из реестра адаптеров, а не задаётся вручную — расползания нет.
 */
export const INTEGRATIONS: Integration[] = INTEGRATION_CARDS.map((it) => ({ ...it, available: adapterOf(it.id) !== null }));
