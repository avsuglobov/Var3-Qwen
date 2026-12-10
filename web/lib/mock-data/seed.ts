/* Сгенерировано scripts/gen-seed.mjs из ../download/data.js.
   Волна 1, Шаг 0: download/ удалён из репозитория (гигиена) — генерация больше не запускается,
   изменения вносятся прямо в этот файл (с Волны 1 — вручную).
   Этап 31 «Чистый старт»: это данные демо-режима (кнопка «Загрузить демо-данные»), префикс «Демо-» в именах снят;
   названия сотрудников — с приставкой «AI-» вместо «ИИ-» (правило scripts/ai-naming.mjs, этап 3).
   Блок 4: даты задач (due) и событий календаря (date) — относительные: relDays(n) даёт локальную дату
   со смещением n дней от «сегодня» (механизм lib/selectors/tasks.ts todayISO). Диапазон −3…+7,
   просроченных задач («Просрочено») не больше двух при любой дате запуска.
   Волна 1 (Шаг 1): у проиндексированных источников (ks-1…ks-3) добавлены демонстрационные
   тезисы content — они попадают в базу знаний сотрудников (collectAgentKnowledge). */
import type { DbSnapshot } from "@/lib/schemas";
import { todayISO } from "@/lib/selectors/tasks";

/** Локальная дата YYYY-MM-DD со смещением n дней от «сегодня» (момент загрузки модуля). */
function relDays(days: number, now: Date = new Date()): string {
  return todayISO(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days));
}

export const SEED_DATA: DbSnapshot = {
  "LEADS": [
    {
      "id": "LD-1042",
      "name": "Клиент А",
      "channel": "telegram",
      "stageId": "new",
      "funnelId": "fn-sales",
      "agentId": "ag-sales",
      "value": null,
      "lastActivity": "13:02",
      "note": "Запрос тарифов",
      "events": [
        {
          "t": "12:58",
          "actor": "ai",
          "text": "Принято обращение, квалифицирован как новый лид"
        },
        {
          "t": "13:02",
          "actor": "ai",
          "text": "Отправлен приветственный ответ и каталог"
        }
      ]
    },
    {
      "id": "LD-1041",
      "name": "Клиент Б",
      "channel": "site",
      "stageId": "work",
      "funnelId": "fn-sales",
      "agentId": "ag-sales",
      "value": null,
      "lastActivity": "12:40",
      "note": "Уточнение условий",
      "events": [
        {
          "t": "11:30",
          "actor": "ai",
          "text": "Уточнена потребность, предложен тариф"
        },
        {
          "t": "12:40",
          "actor": "human",
          "text": "Скорректировал условия"
        }
      ]
    },
    {
      "id": "LD-1039",
      "name": "Клиент В",
      "channel": "whatsapp",
      "stageId": "qual",
      "funnelId": "fn-sales",
      "agentId": "ag-sales",
      "value": null,
      "lastActivity": "11:15",
      "note": "Согласование КП",
      "events": [
        {
          "t": "10:50",
          "actor": "ai",
          "text": "Подготовлено и отправлено КП"
        },
        {
          "t": "11:15",
          "actor": "human",
          "text": "Передано менеджеру на закрытие"
        }
      ]
    },
    {
      "id": "LD-1037",
      "name": "Клиент Г",
      "channel": "phone",
      "stageId": "deal",
      "funnelId": "fn-sales",
      "agentId": "ag-sales",
      "value": null,
      "lastActivity": "10:30",
      "note": "Закрытие сделки",
      "events": [
        {
          "t": "10:20",
          "actor": "human",
          "text": "Согласована сделка"
        },
        {
          "t": "10:30",
          "actor": "ai",
          "text": "Сформирован счёт"
        }
      ]
    },
    {
      "id": "LD-1036",
      "name": "Клиент Д",
      "channel": "email",
      "stageId": "new",
      "funnelId": "fn-support",
      "agentId": "ag-support",
      "value": null,
      "lastActivity": "09:55",
      "note": "Вопрос по возврату",
      "events": [
        {
          "t": "09:50",
          "actor": "ai",
          "text": "Принято обращение в поддержку"
        }
      ]
    },
    {
      "id": "LD-1035",
      "name": "Клиент Е",
      "channel": "site",
      "stageId": "work",
      "funnelId": "fn-support",
      "agentId": "ag-support",
      "value": null,
      "lastActivity": "09:30",
      "note": "Эскалация",
      "events": [
        {
          "t": "09:10",
          "actor": "ai",
          "text": "Вопрос вне базы — предложена эскалация"
        },
        {
          "t": "09:30",
          "actor": "human",
          "text": "Передано менеджеру (КРИТИЧНО)"
        }
      ]
    }
  ],
  "CONVERSATIONS": [
    {
      "id": "cv-1",
      "contactName": "Клиент А",
      "channel": "telegram",
      "agentId": "ag-sales",
      "mode": "ai",
      "unread": 2,
      "lastTime": "13:02",
      "lastPreview": "Спасибо, посмотрю тарифы",
      "messages": [
        {
          "from": "client",
          "text": "Здравствуйте, есть тарифы для команды из 8 человек?",
          "time": "12:58"
        },
        {
          "from": "ai",
          "text": "Здравствуйте! Да, подготовлю варианты под команду из 8 человек. Уточните, пожалуйста, приоритет: цена или функциональность?",
          "time": "12:59"
        },
        {
          "from": "client",
          "text": "Скорее функциональность.",
          "time": "13:01"
        },
        {
          "from": "ai",
          "text": "Понял. Отправлю каталог с подходящими тарифами.",
          "time": "13:02"
        }
      ],
      "context": {
        "who": "Клиент А",
        "channel": "Telegram",
        "history": "Первое обращение",
        "files": 0,
        "nextStep": "Отправить каталог тарифов"
      }
    },
    {
      "id": "cv-2",
      "contactName": "Клиент Е",
      "channel": "site",
      "agentId": "ag-support",
      "mode": "human",
      "unread": 0,
      "lastTime": "09:30",
      "lastPreview": "Передано менеджеру",
      "messages": [
        {
          "from": "client",
          "text": "Не могу оформить возврат, кнопка неактивна.",
          "time": "09:10"
        },
        {
          "from": "ai",
          "text": "Опишите, пожалуйста, шаг — посмотрю в инструкциях. Если не найду — подключу менеджера.",
          "time": "09:11"
        },
        {
          "from": "human",
          "text": "Добрый день, передаю обращение на оформление возврата.",
          "time": "09:30"
        }
      ],
      "context": {
        "who": "Клиент Е",
        "channel": "Сайт",
        "history": "3 обращения за месяц",
        "files": 1,
        "nextStep": "Оформить возврат менеджером"
      }
    },
    {
      "id": "cv-3",
      "contactName": "Клиент В",
      "channel": "whatsapp",
      "agentId": "ag-sales",
      "mode": "reading",
      "unread": 0,
      "lastTime": "11:15",
      "lastPreview": "Менеджер ведёт диалог",
      "messages": [
        {
          "from": "ai",
          "text": "Готовлю КП по согласованным условиям.",
          "time": "10:50"
        },
        {
          "from": "human",
          "text": "Добрый день! Высылаю финальное КП, обсудим детали.",
          "time": "11:15"
        }
      ],
      "context": {
        "who": "Клиент В",
        "channel": "WhatsApp",
        "history": "Квалифицирован",
        "files": 1,
        "nextStep": "Закрытие сделки"
      }
    }
  ],
  "DOCUMENTS": [
    {
      "id": "DOC-204",
      "type": "invoice",
      "number": "Счёт №204",
      "client": "Клиент В",
      "amount": null,
      "status": "pending",
      "approver": "Менеджер продаж",
      "created": "10:50"
    },
    {
      "id": "DOC-203",
      "type": "offer",
      "number": "КП №203",
      "client": "Клиент А",
      "amount": null,
      "status": "approved",
      "approver": "Менеджер продаж",
      "created": "09:20"
    },
    {
      "id": "DOC-202",
      "type": "act",
      "number": "Акт №202",
      "client": "Клиент Г",
      "amount": null,
      "status": "pending",
      "approver": "Бухгалтерия",
      "created": "08:11"
    },
    {
      "id": "DOC-201",
      "type": "invoice",
      "number": "Счёт №201",
      "client": "Клиент Б",
      "amount": null,
      "status": "rejected",
      "approver": "Менеджер продаж",
      "created": "вчера"
    }
  ],
  "ONBOARDING": [
    {
      "id": "reg",
      "name": "Регистрация",
      "done": true
    },
    {
      "id": "company",
      "name": "Компания",
      "done": true
    },
    {
      "id": "agent",
      "name": "AI-сотрудник",
      "done": true
    },
    {
      "id": "instruct",
      "name": "Инструкция",
      "done": true
    },
    {
      "id": "kb-test",
      "name": "База знаний / Тест",
      "done": false
    },
    {
      "id": "channels",
      "name": "Каналы",
      "done": false
    },
    {
      "id": "crm",
      "name": "CRM",
      "done": false
    }
  ],
  "TASKS": [
    {
      "id": "TK-1",
      "title": "Подготовить КП для клиента А",
      "done": false,
      "priority": "high",
      "due": relDays(0),
      "assignee": "AI-Продажи",
      "tag": "Документы"
    },
    {
      "id": "TK-2",
      "title": "Перезвонить клиенту В после срыва",
      "done": false,
      "priority": "high",
      "due": relDays(-1),
      "assignee": "Менеджер",
      "tag": "CRM"
    },
    {
      "id": "TK-3",
      "title": "Согласовать счёт №204 с бухгалтерией",
      "done": false,
      "priority": "med",
      "due": relDays(1),
      "assignee": "Менеджер",
      "tag": "Документы"
    },
    {
      "id": "TK-4",
      "title": "Запросить КП у поставщика «логистика»",
      "done": false,
      "priority": "med",
      "due": relDays(2),
      "assignee": "AI-Снабжение",
      "tag": "Снабжение"
    },
    {
      "id": "TK-5",
      "title": "Разобрать эскалацию в диалоге cv-3",
      "done": true,
      "priority": "low",
      "due": relDays(-3),
      "assignee": "AI-РОП",
      "tag": "Диалоги"
    },
    {
      "id": "TK-6",
      "title": "Обновить инструкцию агента «AI-Продажи»",
      "done": false,
      "priority": "low",
      "due": relDays(4),
      "assignee": "Менеджер",
      "tag": "Команда"
    }
  ],
  "CALENDAR_EVENTS": [
    {
      "id": "EV-1",
      "title": "Звонок клиенту А",
      "date": relDays(0),
      "time": "10:00",
      "duration": "45 мин",
      "type": "call",
      "assignee": "AI-Продажи"
    },
    {
      "id": "EV-2",
      "title": "Срок: КП для клиента А",
      "date": relDays(0),
      "time": "18:00",
      "duration": "",
      "type": "deadline",
      "assignee": "Менеджер"
    },
    {
      "id": "EV-3",
      "title": "Встреча: согласование счёта №204",
      "date": relDays(1),
      "time": "11:30",
      "duration": "30 мин",
      "type": "meeting",
      "assignee": "Бухгалтерия"
    },
    {
      "id": "EV-4",
      "title": "Обучение: скрипт продаж",
      "date": relDays(2),
      "time": "09:00",
      "duration": "60 мин",
      "type": "training",
      "assignee": "Команда"
    },
    {
      "id": "EV-5",
      "title": "Звонок клиенту Б",
      "date": relDays(3),
      "time": "15:00",
      "duration": "45 мин",
      "type": "call",
      "assignee": "AI-Продажи"
    }
  ],
  "NOTIFICATIONS": [
    {
      "id": "NT-1",
      "type": "lead",
      "text": "Новый лид «клиент Д» из канала Telegram",
      "time": "5 мин назад",
      "read": false
    },
    {
      "id": "NT-2",
      "type": "doc",
      "text": "Счёт №204 ожидает согласования",
      "time": "12 мин назад",
      "read": false
    },
    {
      "id": "NT-3",
      "type": "alert",
      "text": "Эскалация в диалоге cv-3 — требуется менеджер",
      "time": "30 мин назад",
      "read": false
    },
    {
      "id": "NT-4",
      "type": "system",
      "text": "AI-Снабжение собрал 3 предложения от поставщиков",
      "time": "1 ч назад",
      "read": true
    },
    {
      "id": "NT-5",
      "type": "lead",
      "text": "Клиент А перешёл на стадию «Квалификация»",
      "time": "2 ч назад",
      "read": true
    }
  ],
  "AGENTS": [
    {
      "id": "ag-sales",
      "name": "Продажи",
      "role": "sales",
      "status": "online",
      "channels": [
        "telegram",
        "whatsapp",
        "site",
        "phone"
      ],
      "funnelId": "fn-sales",
      "monogram": "ПР",
      "summary": "Квалифицирует обращения, ведёт по воронке, готовит КП.",
      "instruction": "Приветствовать клиента, уточнить потребность, предложить релевантный тариф. Не обещать скидку без согласования.",
      "knowledge": [
        "Тарифы",
        "Сценарии возражений",
        "Каталог"
      ],
      "knowledgeScope": "all",
      "knowledgeSourceIds": [],
      "funnel": [
        "Новые → В работе → Квалификация → Сделка"
      ],
      "approvals": [
        {
          "action": "Отправить КП",
          "mode": "auto",
          "note": "ИИ формирует и отправляет сам"
        },
        {
          "action": "Скидка более 10%",
          "mode": "approve",
          "note": "Согласует менеджер"
        },
        {
          "action": "Закрытие сделки",
          "mode": "approve",
          "note": "Согласует менеджер"
        }
      ]
    },
    {
      "id": "ag-support",
      "name": "Поддержка",
      "role": "support",
      "status": "online",
      "channels": [
        "telegram",
        "email",
        "site"
      ],
      "funnelId": "fn-support",
      "monogram": "ПП",
      "summary": "Отвечает на частые вопросы, оформляет обращения, эскалирует сложные.",
      "instruction": "Отвечать по базе знаний. Если вопрос вне базы — перевести на человека.",
      "knowledge": [
        "База FAQ",
        "Инструкции продуктов",
        "SLA"
      ],
      "knowledgeScope": "all",
      "knowledgeSourceIds": [],
      "funnel": [
        "Новые → В работе → Квалификация → Сделка"
      ],
      "approvals": [
        {
          "action": "Ответ из FAQ",
          "mode": "auto",
          "note": "ИИ отвечает сам"
        },
        {
          "action": "Возврат средств",
          "mode": "approve",
          "note": "Согласует менеджер"
        }
      ]
    },
    {
      "id": "ag-supply",
      "name": "Снабжение",
      "role": "supply",
      "status": "idle",
      "channels": [
        "email"
      ],
      "funnelId": "fn-supply",
      "monogram": "СН",
      "summary": "Запрашивает условия у поставщиков, сводит таблицу, передаёт результат.",
      "instruction": "Собирать коммерческие предложения, сравнивать по сроку и цене, готовить сводку.",
      "knowledge": [
        "Реестр поставщиков",
        "Шаблон запроса",
        "Критерии выбора"
      ],
      "knowledgeScope": "all",
      "knowledgeSourceIds": [],
      "funnel": [
        "Новые → В работе → Квалификация → Сделка"
      ],
      "approvals": [
        {
          "action": "Запрос КП поставщикам",
          "mode": "auto",
          "note": "ИИ рассылает сам"
        },
        {
          "action": "Выбор поставщика",
          "mode": "approve",
          "note": "Согласует закупщик"
        }
      ]
    },
    {
      "id": "ag-hr",
      "name": "HR",
      "role": "hr",
      "status": "offline",
      "channels": [
        "email",
        "site"
      ],
      "funnelId": null,
      "monogram": "HR",
      "summary": "Обучает сотрудников по материалам хранилища, проводит тест, выдаёт сертификат.",
      "instruction": "Собирать программу из материалов, проверять знания тестом.",
      "knowledge": [
        "Программы обучения",
        "Тесты"
      ],
      "knowledgeScope": "all",
      "knowledgeSourceIds": [],
      "funnel": [],
      "approvals": [
        {
          "action": "Выдача сертификата",
          "mode": "auto",
          "note": "ИИ формирует PDF сам"
        }
      ]
    },
    {
      "id": "ag-rop",
      "name": "РОП",
      "role": "rop",
      "status": "online",
      "channels": [
        "email"
      ],
      "funnelId": null,
      "monogram": "РО",
      "summary": "Разбирает диалоги менеджеров, находит нарушения скрипта, отвечает руководителю.",
      "instruction": "Анализировать выборку диалогов, оценивать качество, давать рекомендации.",
      "knowledge": [
        "Скрипты продаж",
        "Чек-лист качества"
      ],
      "knowledgeScope": "all",
      "knowledgeSourceIds": [],
      "funnel": [],
      "approvals": [
        {
          "action": "Оценка качества",
          "mode": "auto",
          "note": "ИИ считает сам"
        }
      ]
    }
  ],
  "COURSES": [
    {
      "id": "crs-1",
      "title": "Курс «Продукт и тарифы»",
      "lessons": 6,
      "progress": 0.5,
      "status": "В работе"
    },
    {
      "id": "crs-2",
      "title": "Курс «Скрипты продаж»",
      "lessons": 4,
      "progress": 0,
      "status": "Не начат"
    },
    {
      "id": "crs-3",
      "title": "Курс «Работа с возражениями»",
      "lessons": 5,
      "progress": 1,
      "status": "Завершён"
    }
  ],
  "CERTIFICATES": [
    {
      "id": "cert-1",
      "name": "А. Иванов",
      "course": "Курс «Работа с возражениями»",
      "date": "Демо · 2026-11-01"
    }
  ],
  "KNOWLEDGE_SOURCES": [
    {
      "id": "ks-1",
      "type": "pdf",
      "name": "Описание продукта.pdf",
      "status": "Индексировано",
      "content": [
        "Тарифы: «Старт» — до 3 сотрудников, «Команда» — до 10, «Бизнес» — без ограничения по числу сотрудников.",
        "SLA поддержки: ответ в чате — до 30 минут в рабочее время (пн–пт 9:00–19:00 мск).",
        "Интеграции из коробки: amoCRM, Bitrix24, Telegram, почта и REST API."
      ]
    },
    {
      "id": "ks-2",
      "type": "docx",
      "name": "Сценарии продаж.docx",
      "status": "Индексировано",
      "content": [
        "Первый каскад: приветствие → уточняющая задача → 2–3 вопроса о задаче клиента.",
        "Возражение «дорого»: показать экономию на рутине и предложить «Старт» на месяц.",
        "Демо назначается на удобный слот календаря; после демо счёт отправляется в течение дня."
      ]
    },
    {
      "id": "ks-3",
      "type": "xlsx",
      "name": "Реестр поставщиков.xlsx",
      "status": "Индексировано",
      "content": [
        "Комплектующие: ООО «Поставка-Про» — срок 5 дней; ИП «ТехСнаб» — 7 дней; скидка от 3 позиций.",
        "Минимальный заказ расходников — 10 000 ₽; доставка включена от 30 000 ₽."
      ]
    },
    {
      "id": "ks-4",
      "type": "web",
      "name": "Сайт компании",
      "status": "Обновляется"
    },
    {
      "id": "ks-5",
      "type": "api",
      "name": "Каталог через API",
      "status": "Подключён"
    }
  ],
  "SUPPLY_REQUESTS": [
    {
      "id": "SR-55",
      "item": "Заказ: комплектующие",
      "suppliers": 4,
      "replies": 2,
      "status": "В работе"
    },
    {
      "id": "SR-54",
      "item": "Заказ: расходники",
      "suppliers": 3,
      "replies": 3,
      "status": "Сводка готова"
    }
  ],
  "SUPPLY_OFFERS": [
    {
      "id": "so-1",
      "supplier": "Поставщик 1",
      "price": null,
      "term": "14 дн.",
      "note": "Базовые условия"
    },
    {
      "id": "so-2",
      "supplier": "Поставщик 2",
      "price": null,
      "term": "10 дн.",
      "note": "Быстрее срок"
    },
    {
      "id": "so-3",
      "supplier": "Поставщик 3",
      "price": null,
      "term": "21 дн.",
      "note": "Дольше, дешевле"
    }
  ],
  "COMPANY_PROFILE": {
    "name": "Наша компания",
    "about": "Описание деятельности компании для контекста AI-сотрудников.",
    "audience": "Целевая аудитория и ключевые предложения компании."
  },
  "EMAILS": [],
  "TG_MESSAGES": [],
  "WORKFLOWS": [
    {
      "id": "wf-1",
      "name": "Письмо от неизвестного отправителя — создать лида",
      "enabled": false,
      "trigger": "email.received",
      "condition": {
        "field": "knownSender",
        "op": "equals",
        "value": "false"
      },
      "action": "createLead",
      "actionParam": "email",
      "runs": []
    },
    {
      "id": "wf-2",
      "name": "Просрочена задача — уведомить менеджера",
      "enabled": false,
      "trigger": "task.due",
      "condition": null,
      "action": "notifyManager",
      "runs": []
    }
  ],
  "INVOICES": []
};
