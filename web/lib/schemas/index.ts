import { z } from "zod";

/**
 * Zod-схемы — единственный источник истины для форм данных. Правила перенесены из валидаторов прототипа (`../download/db.js`):
 * безопасный формат id (id попадает в атрибуты и URL), допустимые значения полей, границы длин.
 * Типы выводятся из схем (z.infer), поэтому код и валидация не расходятся.
 */

export const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;

const id = z.string().regex(ID_RE, "Недопустимый id");
const text = (max = 2000) => z.string().max(max);
const optText = z.string().max(2000).nullish();

export const CHANNEL_IDS = ["telegram", "whatsapp", "max", "vk", "avito", "email", "phone", "site"] as const;
export const channelId = z.enum(CHANNEL_IDS);
/** Каналы CRM, обслуживаемые агрегаторами мессенджеров (Волна 2, Шаг 6: Wazzup24/Green-API/Salebot). */
export const MESSENGER_CHANNELS = ["whatsapp", "vk", "max"] as const;
export type MessengerLeadChannel = (typeof MESSENGER_CHANNELS)[number];
export const agentRole = z.enum(["sales", "support", "supply", "hr", "rop"]);
export const agentStatus = z.enum(["online", "idle", "offline", "error"]);
export const actor = z.enum(["ai", "human"]);
export const conversationMode = z.enum(["ai", "human", "reading"]);

/** Статусы обработки обращения (этап 21/22 для писем и Telegram; R5 пункт 5 — и для чатов). */
export const MAIL_STATUSES = ["Новое", "В работе", "Обработано"] as const;
export const mailStatus = z.enum(MAIL_STATUSES);

/* ---------------------------------------------------------------- справочники (не меняются пользователем) */
export const channelSchema = z.object({ id: channelId, name: text(100), icon: text(60) });
export const stageSchema = z.object({ id: id, name: text(100), order: z.number().int().min(0) });
export const funnelSchema = z.object({ id, name: text(100), agentId: id, stages: z.array(id) });
export const activityPointSchema = z.object({ day: text(20), ai: z.number().min(0), human: z.number().min(0) });

/* ---------------------------------------------------------------- сущности, которые сохраняются */
export const leadEventSchema = z.object({
  t: text(40),
  /** Метка времени (мс): у демо-событий нет, новые события всегда выше демо-событий. */
  ts: z.number().optional(),
  actor,
  text: text()
});

/**
 * Состояние синхронизации с внешней CRM (Волна 5, Шаг 19: AmoCRM / Bitrix24) — идемпотентность:
 * externalCrmLeadId (id сделки/лида в CRM) и externalCrmUrl (прямая ссылка на карточку) хранятся
 * на лиде или диалоге; у записи с externalId повторный триггер не создаёт дубль — добавляет
 * только примечание. У старых записей поля нет (совместимость).
 */
export const crmSyncStateSchema = z.object({
  provider: z.enum(["bitrix24", "amocrm"]),
  /** externalCrmLeadId: id сделки/лида (Bitrix24) или лида (amoCRM) во внешней CRM. */
  externalId: optText,
  /** externalCrmUrl: прямая ссылка на карточку сделки/лида в CRM (если домен известен). */
  externalUrl: optText,
  /** Момент последней синхронизации, мс. */
  syncedAt: z.number().int().positive(),
  status: z.enum(["synced", "error"]),
  /** Последняя ошибка (status="error"); при повторной успешной синхронизации очищается. */
  error: optText
});
export type CrmSyncState = z.infer<typeof crmSyncStateSchema>;

export const leadSchema = z.object({
  id,
  name: text(300),
  channel: channelId,
  stageId: id,
  funnelId: id,
  agentId: id,
  value: z.number().nullish(),
  lastActivity: optText,
  note: optText,
  /** E-mail контакта (этап 21): сопоставление отправителей писем с лидами; у старых записей поля нет. */
  email: optText,
  /** Телефон контакта (этап 22): третья ступень сопоставления Telegram-сообщений с лидами (chat_id → username → phone); у старых записей поля нет. */
  phone: optText,
  /** Chat id Telegram-лида (этап 22): первая ступень сопоставления сообщений с лидами. */
  telegramChatId: optText,
  /** @username Telegram-лида (этап 22): вторая ступень сопоставления (без @, без учёта регистра). */
  telegramUsername: optText,
  /** Волна 5 (Шаг 19): состояние синхронизации лида с внешней CRM (AmoCRM/Bitrix24); поля нет — не синхронизирован. */
  crmSync: crmSyncStateSchema.nullish(),
  events: z.array(leadEventSchema)
});

/* ---------------------------------------------------------------- вложения диалогов (этап 6) */
/** Лимиты: не больше трёх файлов на сообщение, каждый — до 1 МБ (содержимое хранится в снимке в base64). */
export const MAX_MESSAGE_ATTACHMENTS = 3;
export const MAX_ATTACHMENT_BYTES = 1_048_576;
/** Граница поля data: base64 раздувает полезную нагрузку на ~⅓ (1 МБ → ~1,37 млн знаков) — с запасом до 1,5 млн. С этапа 17 в сохранённом снимке на месте data — ссылка `blob:<sha256>` (серверное хранилище), наружу через REST отдаётся прежний base64. */
export const MAX_ATTACHMENT_DATA = 1_500_000;

export const attachmentSchema = z.object({
  /** Имя файла не бывает пустым (используется как имя при скачивании) — в отличие от текстовых полей. */
  name: z.string().min(1).max(300),
  size: z.number().int().min(1).max(MAX_ATTACHMENT_BYTES),
  mime: optText,
  /** Содержимое файла в base64 (в демо-сидах вложений нет — поле необязательное); в сериализованном снимке вместо него ссылка `blob:<sha256>` (этап 17), клиенту возвращается base64. */
  data: z.string().max(MAX_ATTACHMENT_DATA).optional()
});

export const messageSchema = z.object({
  from: z.enum(["client", "ai", "human"]),
  text: text(10000),
  time: optText,
  /** Календарная дата сообщения (этап 31, «YYYY-MM-DD»): активность за неделю считается из реальных дат. */
  date: optText,
  /** Пометка источника ответа (этап 16): «демо-ответ по сценарию, не LLM» или модель провайдера. */
  note: optText,
  attachments: z.array(attachmentSchema).max(MAX_MESSAGE_ATTACHMENTS).nullish()
});

/** Внутренняя заметка диалога (Волна 4, Шаг 17): автор, момент, текст и упомянутые логины. */
export const conversationNoteSchema = z.object({
  id,
  text: text(2000),
  authorLogin: text(120),
  at: z.number().int().positive(),
  mentions: z.array(z.string().min(1).max(40)).max(10)
});
export type ConversationNote = z.infer<typeof conversationNoteSchema>;


export const conversationSchema = z.object({
  id,
  contactName: text(300),
  channel: channelId,
  agentId: id,
  mode: conversationMode,
  /** Статус обработки диалога (R5, пункт 5): «Новое / В работе / Обработано»; нет поля — «Новое». */
  status: mailStatus.nullish(),
  unread: z.number().int().min(0).optional(),
  lastPreview: optText,
  lastTime: optText,
  messages: z.array(messageSchema),
  context: z.object({
    who: text(),
    channel: text(),
    history: text(),
    nextStep: text(),
    files: z.number().finite(),
    /** Волна 5 (Шаг 21): контекст объявления Авито при первом сообщении чата (title/price/url) — для промпта и оператора. */
    item: z.object({ title: optText, price: optText, url: optText }).nullish()
  }),
  /** Волна 2 (Шаги 5–6): внешний ключ диалога — сессия посетителя веб-виджета или chat-ключ
   *  агрегатора мессенджеров (WhatsApp/VK/Max); у старых записей поля нет (совместимость). */
  externalId: optText,
  /** Волна 2 (Шаг 5): лид CRM, привязанный к диалогу виджета; у старых записей поля нет. */
  leadId: optText,
  /** Волна 4 (Шаг 17): внутренние заметки команды (клиенту не отправляются) с @упоминаниями
   *  коллег (логины); у старых записей поля нет (совместимость). */
  notes: z.array(conversationNoteSchema).max(100).optional(),
  /** Волна 5 (Шаг 19): состояние синхронизации с внешней CRM; у старых записей поля нет. */
  crmSync: crmSyncStateSchema.nullish()
});

/** Позиция печатной формы (pdf.js itemsFor); цены не выдумываются — null допустим. */
export const documentItemSchema = z.object({
  name: text(300),
  qty: z.number().finite(),
  price: z.number().nullish()
});

export const documentSchema = z.object({
  id,
  type: z.enum(["invoice", "offer", "act"]),
  number: text(300),
  client: text(300),
  status: z.enum(["pending", "approved", "rejected"]),
  approver: text(300),
  created: optText,
  /** Сумма в рублях; null — не задана (цены не выдумываем). */
  amount: z.number().nullish(),
  /** Позиции печатной формы; придут с бэкенда — в демо сиде их нет. */
  items: z.array(documentItemSchema).nullish(),
  /** Загруженный файл документа (этап 26): имя/размер/mime/содержимое (blob-ссылка в снимке); у старых записей поля нет. */
  attachment: attachmentSchema.nullish(),
  /** AI-саммари документа (этап 26): пишется маршрутом /api/ai/doc-summary; «демо-ответ…» пометка источника — в source. */
  summary: optText,
  /** Источник саммари: "llm" или "scripted" (честная пометка, как в этапах 16/21). */
  summarySource: optText
});

export const onboardingStepSchema = z.object({ id, name: text(300), done: z.boolean() });

export const taskSchema = z.object({
  id, title: text(1000), done: z.boolean(), priority: z.enum(["high", "med", "low"]), due: optText, assignee: optText, tag: optText
});

export const calendarEventSchema = z.object({
  id, title: text(1000), date: optText, time: optText, duration: optText, type: optText, assignee: optText
});

/** Роли пользователей (этап 18) для поля roles уведомления (этап 23): кому видно событие; поля нет — всем. */
export const notificationRole = z.enum(["admin", "manager", "viewer"]);
export const notificationSchema = z.object({
  id,
  text: text(),
  time: optText,
  /** Код события шины (этап 23: lead.created, task.due, …); у демо-записей — тип «lead», «mail» и т.п. */
  type: optText,
  read: z.boolean(),
  /** Кому видно событие (этап 23); поля нет — видно всем ролям (демо-записи и события без ограничения). */
  roles: z.array(notificationRole).max(3).optional(),
  /** Волна 4 (Шаг 17): адресная видимость — id пользователей (упоминания в заметках);
   *  поле задано — запись видна ТОЛЬКО этим пользователям, роли не расширяют видимость. */
  users: z.array(z.string().min(1).max(64)).max(20).optional()
});

/* ---------------------------------------------------------------- автоматизации (этап 27) */

/** Триггер правила: код шины событий этапа 23 или «schedule» — по расписанию (тикер каждую минуту). */
export const workflowTrigger = z.enum(["schedule", "lead.created", "handoff.requested", "email.received", "telegram.received", "hook.received", "task.due", "ai.reply.ready", "doc.summary.ready", "agent.error", "sync.finished", "event.reminder", "invoice.paid"]);
export type WorkflowTrigger = z.infer<typeof workflowTrigger>;

/** Поле условия: ключ payload события; "none" — условие отсутствует (правило выполняется всегда). */
export const workflowConditionField = z.enum(["from", "subject", "title", "assignee", "category", "knownSender", "hook", "bodyJson", "none"]);

/** Условие «поле → оператор → значение»; exists/empty значение не требуют. */
export const workflowConditionSchema = z.object({
  field: workflowConditionField,
  op: z.enum(["exists", "equals", "contains", "empty"]),
  value: optText
});

/** Действие: создать лида (email/telegram), уведомить менеджера (колокольчик manager), создать задачу. */
export const workflowAction = z.enum(["createLead", "notifyManager", "createTask"]);

/** Запись журнала срабатываний (новые сверху, максимум 5). */
export const workflowRunEntrySchema = z.object({ time: text(20), summary: text(500) });

export const MAX_WORKFLOW_RUNS = 5;
export const MAX_WORKFLOWS = 50;
/** Интервал schedule-правила: от 5 минут до суток. */
export const WORKFLOW_INTERVAL_MIN = 5;
export const WORKFLOW_INTERVAL_MAX = 1440;

export const workflowRuleSchema = z.object({
  id,
  name: text(300),
  enabled: z.boolean(),
  trigger: workflowTrigger,
  /** Только для trigger "schedule": интервал в минутах; у событийных правил поля нет. */
  intervalMinutes: z.number().int().min(WORKFLOW_INTERVAL_MIN).max(WORKFLOW_INTERVAL_MAX).nullish(),
  condition: workflowConditionSchema.nullish(),
  action: workflowAction,
  /** Параметр действия: канал лида (channelId) для createLead, исполнитель задачи для createTask. */
  actionParam: optText,
  /** Момент последнего запуска schedule-правила (мс с эпохи, строкой) — дедуп тикера. */
  lastRunAt: optText,
  /** Журнал последних срабатываний (новые сверху). */
  runs: z.array(workflowRunEntrySchema).max(MAX_WORKFLOW_RUNS)
});

// Промпт 1.1, Шаг 3/3: режим по умолчанию — "approve" (пилот ИИ: непроверенные ответы и действия — только с одобрения менеджера).
export const approvalRuleSchema = z.object({ action: text(300), mode: z.enum(["auto", "approve"]).default("approve"), note: text(500) });

export const agentSchema = z.object({
  id,
  name: text(120),
  role: agentRole,
  status: agentStatus,
  monogram: text(6),
  summary: text(),
  instruction: text(5000),
  funnelId: id.nullable(),
  channels: z.array(channelId),
  knowledge: z.array(text(300)),
  /** Волна 1 (Шаг 1): режим базы знаний — «all» вся база источников воркспейса, «selected» только выбранные. */
  knowledgeScope: z.enum(["all", "selected"]).default("all"),
  /** Волна 1 (Шаг 1): id источников KNOWLEDGE_SOURCES, включённых при knowledgeScope "selected". */
  knowledgeSourceIds: z.array(z.string()).default([]),
  /** Волна 1 (Шаг 4): тумблер «Искать в интернете» — при отсутствии ответа в базе сотрудник ищет в вебе (провайдер — блок webSearch секретов); поле не задано — выключен (обратная совместимость старых записей). */
  webSearch: z.boolean().optional(),
  /** Волна 2 (Шаг 7): тумблер «Онлайн-запись» — сотрудник предлагает свободные окна календаря и бронирует слоты инструментом bookSlot; поле не задано — выключен (обратная совместимость). */
  booking: z.boolean().optional(),
  funnel: z.array(text(300)),
  approvals: z.array(approvalRuleSchema)
});

/** Вопрос теста курса: 2–6 вариантов, один верный (порог — QUIZ_PASS); у демо-курсов и у созданных пользователем (этап 6). */
export const quizQuestionSchema = z.object({
  q: text(500),
  options: z.array(text(300)).min(2).max(6),
  answer: z.number().int().min(0).max(5)
});

export const courseSchema = z.object({
  id, title: text(300), lessons: z.number().int().min(0).max(200), progress: z.number().min(0).max(1), status: text(60),
  /** Названия уроков созданного пользователем курса; у демо-сида задано только число уроков. */
  lessonTitles: z.array(text(300)).nullish(),
  /** Тест курса: у демо-курсов вопросы в справочнике QUIZZES, у созданных — в записи. */
  questions: z.array(quizQuestionSchema).nullish(),
  /** false — курс создан пользователем; у демо-сида поле не задано, записи демонстрационные. */
  demo: z.boolean().nullish(),
  /** Источник знаний, из материала которого собран тест (этап 7); у остальных курсов поле не задано. */
  sourceId: optText
});

export const certificateSchema = z.object({
  id, name: text(120), course: text(300), date: text(60), score: z.number().min(0).max(1).nullish()
});

/* Разделы «Хранилище», «Команда», «Снабжение», «Обучение» (этап 3, группа 7). */
export const knowledgeSourceSchema = z.object({
  id,
  type: optText,
  name: text(300),
  status: optText,
  /** Волна 1 (Шаг 1): извлечённые тезисы источника — попадают в базу знаний сотрудников (collectAgentKnowledge). */
  content: z.array(z.string().max(500)).nullish()
});

export const chainNodeSchema = z.object({ role: text(60), name: text(300) });
export const chainTemplateSchema = z.object({ id, name: text(120), nodes: z.array(chainNodeSchema).min(1) });

export const supplyRequestSchema = z.object({
  id, item: text(300), suppliers: z.number().int().min(0).max(1000), replies: z.number().int().min(0).max(1000), status: optText
});

export const supplyOfferSchema = z.object({ id, supplier: text(300), price: z.number().min(0).nullish(), term: text(60), note: optText });

/**
 * Интеграция раздела «Интеграции» (data.js INTEGRATIONS): справочник карточек со статусом
 * подключения. available — честная пометка «есть адаптер»: у карточек без адаптера функции
 * «Ключи/Проверить связь/Синхронизировать» недоступны, интерфейс показывает «В разработке · Скоро»
 * (блок «честность интерфейса»), а не позволяет включить то, что ещё не работает.
 */
export const integrationSchema = z.object({ id, name: text(100), desc: text(300), connected: z.boolean(), icon: text(60), available: z.boolean() });

/** Сохранённое состояние подключения интеграции (этап 7): id из справочника INTEGRATIONS. */
export const connectionStateSchema = z.object({ id, connected: z.boolean() });

export const companyProfileSchema = z.object({
  name: text(300),
  about: text(2000),
  audience: text(2000),
  /** Выбранный тариф (этап 7); названия без цен — биллинг внешний, в демо не подключён. */
  tariff: optText,
  /** Состояния подключений интеграций (этап 7); у записей без состояния — статус справочника. */
  connections: z.array(connectionStateSchema).nullish(),
  /** Демо-режим (этап 31): данные загружены кнопкой «Загрузить демо-данные» — в шапке плашка «Демо». */
  demoMode: z.boolean().nullish()
});

export type KnowledgeSource = z.infer<typeof knowledgeSourceSchema>;
export type ChainNode = z.infer<typeof chainNodeSchema>;
export type ChainTemplate = z.infer<typeof chainTemplateSchema>;
export type SupplyRequest = z.infer<typeof supplyRequestSchema>;
export type SupplyOffer = z.infer<typeof supplyOfferSchema>;
export type Integration = z.infer<typeof integrationSchema>;
export type CompanyProfile = z.infer<typeof companyProfileSchema>;
export type QuizQuestion = z.infer<typeof quizQuestionSchema>;

/* ---------------------------------------------------------------- типы */
export type Channel = z.infer<typeof channelSchema>;
export type Stage = z.infer<typeof stageSchema>;
export type Funnel = z.infer<typeof funnelSchema>;
export type ActivityPoint = z.infer<typeof activityPointSchema>;
export type LeadEvent = z.infer<typeof leadEventSchema>;
export type Lead = z.infer<typeof leadSchema>;
export type Attachment = z.infer<typeof attachmentSchema>;
export type Message = z.infer<typeof messageSchema>;
export type Conversation = z.infer<typeof conversationSchema>;
export type Document = z.infer<typeof documentSchema>;
export type OnboardingStep = z.infer<typeof onboardingStepSchema>;
export type Task = z.infer<typeof taskSchema>;
export type CalendarEvent = z.infer<typeof calendarEventSchema>;
export type AppNotification = z.infer<typeof notificationSchema>;
export type ApprovalRule = z.infer<typeof approvalRuleSchema>;
export type Agent = z.infer<typeof agentSchema>;
export type Course = z.infer<typeof courseSchema>;
export type Certificate = z.infer<typeof certificateSchema>;

/* ---------------------------------------------------------------- входящие письма (этап 21) */
/** Категория классификации письма (этап 21: AI или ключевая оценка; «другое» — ничего не подошло). */
export const MAIL_CATEGORIES = ["спам", "продажи", "поддержка", "другое"] as const;
export const mailCategory = z.enum(MAIL_CATEGORIES);

/** Лимиты писем (этап 21, решение пользователя): вложений не больше 10 на письмо, каждое — до 10 МБ в blob; тело — до 100 тыс. знаков. */
export const MAX_MAIL_ATTACHMENTS = 10;
export const MAX_MAIL_ATTACHMENT_BYTES = 10 * 1_048_576;
export const MAX_MAIL_BODY = 100_000;

export const mailAttachmentSchema = z.object({
  name: z.string().min(1).max(300),
  contentType: optText,
  size: z.number().finite().min(0),
  /** Содержимое base64; в сохранённом снимке — ссылка `blob:<sha256>` (этап 17), наружу — снова base64. Крупнее лимита — поле пусто (только метаданные). */
  data: optText
});

export const emailSchema = z.object({
  id,
  /** Учётная запись почты (блок mail в secrets.json), с которой получено письмо. */
  accountId: z.string().max(60),
  folder: text(200),
  uid: z.number().int().min(0),
  /** Message-ID с сервера: защита от повторной загрузки того же письма. */
  messageId: optText,
  from: text(500),
  to: text(2000),
  subject: optText,
  /** Дата письма в мс с эпохи (Date-header сервера; нет — момент загрузки). */
  date: z.number().int(),
  body: z.string().max(MAX_MAIL_BODY).nullish(),
  status: mailStatus,
  /** Привязка к лиду CRM (сопоставление по email или вручную из карточки). */
  leadId: z.string().max(40).nullish(),
  /** Кто отвечает (R5, пункт 5): «ai / human / reading»; нет поля — «ai» (ИИ). */
  responder: conversationMode.nullish(),
  /** Волна 1 (Шаг 2): назначенный AI-сотрудник — маршрутизацией при приёме или вручную в карточке; null — не назначен. */
  agentId: optText,
  /** Категория классификации; null — ещё не классифицировано. */
  category: mailCategory.nullish(),
  /** Источник классификации: "llm" или "scripted" (честная пометка, как в этапах 16/21). */
  categorySource: optText,
  attachments: z.array(mailAttachmentSchema).max(MAX_MAIL_ATTACHMENTS)
});

export type Email = z.infer<typeof emailSchema>;
export type MailAttachment = z.infer<typeof mailAttachmentSchema>;

export type WorkflowRule = z.infer<typeof workflowRuleSchema>;
export type WorkflowCondition = z.infer<typeof workflowConditionSchema>;
export type WorkflowConditionOp = z.infer<typeof workflowConditionSchema>["op"];
export type WorkflowConditionField = z.infer<typeof workflowConditionField>;
export type WorkflowActionType = z.infer<typeof workflowAction>;
export type WorkflowRunEntry = z.infer<typeof workflowRunEntrySchema>;

/* ---------------------------------------------------------------- Telegram-сообщения (этап 22) */
/** Статус сообщения Telegram-инбокса — те же статусы, что у писем (единая модель каналов). */
export const TG_STATUSES = ["Новое", "В работе", "Обработано"] as const;
export const tgStatus = z.enum(TG_STATUSES);

/** Лимиты Telegram-сообщений (этап 22): медиа на сообщение — до 10 (альбом), каждое до 10 МБ в blob; текст — до 4096 знаков (лимит Telegram). */
export const MAX_TG_ATTACHMENTS = 10;
export const MAX_TG_ATTACHMENT_BYTES = 10 * 1_048_576;
export const MAX_TG_BODY = 4096;

export const tgMessageSchema = z.object({
  id,
  /** Бот (блок telegram в secrets.json), через которого получено сообщение. */
  botId: z.string().max(60),
  /** Chat id Telegram (строкой; у Telegram он может превышать Number.MAX_SAFE_INTEGER в будущих версиях). */
  chatId: z.string().max(60),
  /** Тип чата: private | group | supergroup | channel. */
  chatType: z.string().max(20),
  /** message_id со стороны Telegram: защита от повторной загрузки. */
  messageId: z.string().max(40),
  /** Отправитель в человекочитаемом виде: «Имя (@username)» или просто имя. */
  from: z.string().max(500),
  /** @username отправителя (без @); null — не задан у пользователя Telegram. */
  username: optText,
  /** Момент сообщения, мс с эпохи (date из апдейта, сек → мс). */
  date: z.number().int(),
  /** Текст сообщения или подпись медиа; null — сообщение без текста (только медиа). */
  text: z.string().max(MAX_TG_BODY).nullish(),
  status: tgStatus,
  /** Привязка к лиду CRM (сопоставление chat_id → username → phone или вручную из карточки). */
  leadId: z.string().max(40).nullish(),
  /** Кто отвечает (R5, пункт 5): «ai / human / reading»; нет поля — «ai» (ИИ). */
  responder: conversationMode.nullish(),
  /** Волна 1 (Шаг 2): назначенный AI-сотрудник — маршрутизацией при приёме или вручную в карточке; null — не назначен. */
  agentId: optText,
  /** Категория классификации; null — ещё не классифицировано. */
  category: mailCategory.nullish(),
  /** Источник классификации: "llm" или "scripted" (честная пометка, как в этапах 16/21). */
  categorySource: optText,
  /** Волна 4 (Шаг 14): черновик авто-ответа ИИ, ожидающий одобрения менеджера (правило «Ответ клиенту» в режиме approve); null — черновика нет. */
  aiDraft: optText,
  /** Медиа: фото (крупнейший размер), документы, голос — до 10 шт., каждое ≤10 МБ в blob (крупнее — только метаданные). */
  attachments: z.array(mailAttachmentSchema).max(MAX_TG_ATTACHMENTS)
});

export type TgMessage = z.infer<typeof tgMessageSchema>;

/* ---------------------------------------------------------------- коллекции и снимок хранилища */
/* ---------------------------------------------------------------- счёта биллинга (этап 31) */

/** Статус счёта: sent — ждёт оплаты; claimed — клиент отметил «Я оплатил»; paid/cancelled — финальные. */
export const invoiceStatus = z.enum(["sent", "claimed", "paid", "cancelled"]);

/** Запись истории счёта: кто и что сделал (журнал изменений вместо шины — коды событий этапа 23 не расширялись). */
export const invoiceHistoryEntrySchema = z.object({ t: text(20), actor: z.enum(["owner", "client"]), text: text(300) });

/** Счёт (этап 31): сумма в рублях целиком, назначение, опциональная привязка к лиду; оплата — ручной перевод по карте. */
export const invoiceSchema = z.object({
  id,
  number: text(20),
  amountRub: z.number().int().min(1).max(100_000_000),
  purpose: text(300),
  leadId: optText,
  status: invoiceStatus,
  createdAt: text(20),
  paidAt: optText,
  /** R4B (пункт 1.4): токен публичной ссылки оплаты — 32 байта base64url (43 символа). Выдаётся лениво при первом показе QR/ссылки; старые id инвойса на /pay больше не работают. */
  payToken: optText,
  /** Волна 4 (Шаг 15): id платежа в провайдере онлайн-оплаты (ЮKassa) — связка вебхук → счёт. */
  payPaymentId: optText,
  history: z.array(invoiceHistoryEntrySchema).max(20)
});

export type InvoiceStatus = z.infer<typeof invoiceStatus>;
export type InvoiceHistoryEntry = z.infer<typeof invoiceHistoryEntrySchema>;
export type Invoice = z.infer<typeof invoiceSchema>;

export const COLLECTION_SCHEMAS = {
  LEADS: leadSchema,
  CONVERSATIONS: conversationSchema,
  DOCUMENTS: documentSchema,
  ONBOARDING: onboardingStepSchema,
  TASKS: taskSchema,
  CALENDAR_EVENTS: calendarEventSchema,
  NOTIFICATIONS: notificationSchema,
  AGENTS: agentSchema,
  COURSES: courseSchema,
  CERTIFICATES: certificateSchema,
  EMAILS: emailSchema,
  TG_MESSAGES: tgMessageSchema,
  WORKFLOWS: workflowRuleSchema,
  INVOICES: invoiceSchema,
  /** Этап 31: записи, а не справочники — в чистом старте пустые, наполняются демо-режимом или пользователем. */
  KNOWLEDGE_SOURCES: knowledgeSourceSchema,
  SUPPLY_REQUESTS: supplyRequestSchema,
  SUPPLY_OFFERS: supplyOfferSchema
} as const;

/** COMPANY_PROFILE — одиночная запись (объект, без id): валидируется companyProfileSchema отдельно (load/import/API). */
export const COMPANY_PROFILE_SCHEMA = companyProfileSchema;

export type CollectionName = keyof typeof COLLECTION_SCHEMAS;
export const COLLECTION_NAMES = Object.keys(COLLECTION_SCHEMAS) as CollectionName[];

export interface DbSnapshot {
  LEADS: Lead[];
  CONVERSATIONS: Conversation[];
  DOCUMENTS: Document[];
  ONBOARDING: OnboardingStep[];
  TASKS: Task[];
  CALENDAR_EVENTS: CalendarEvent[];
  NOTIFICATIONS: AppNotification[];
  AGENTS: Agent[];
  COURSES: Course[];
  CERTIFICATES: Certificate[];
  EMAILS: Email[];
  TG_MESSAGES: TgMessage[];
  WORKFLOWS: WorkflowRule[];
  INVOICES: Invoice[];
  KNOWLEDGE_SOURCES: KnowledgeSource[];
  SUPPLY_REQUESTS: SupplyRequest[];
  SUPPLY_OFFERS: SupplyOffer[];
  COMPANY_PROFILE: CompanyProfile;
}

export type ItemOf<K extends CollectionName> = DbSnapshot[K][number];

/**
 * Разбор коллекции из недоверенного источника (localStorage, импорт файла). Тот же алгоритм, что `pickValid` в прототипе:
 * не массив → null; битые записи отбрасываются; дубли id отбрасываются; если во входе были записи, но ни одна не валидна → null.
 */
export function parseCollection<K extends CollectionName>(name: K, value: unknown): { items: ItemOf<K>[]; dropped: number } | null {
  if (!Array.isArray(value)) return null;
  const schema = COLLECTION_SCHEMAS[name];
  const seen = new Set<string>();
  const items: ItemOf<K>[] = [];
  for (const raw of value) {
    const r = schema.safeParse(raw);
    if (!r.success) continue;
    const item = r.data as ItemOf<K>;
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    items.push(item);
  }
  if (value.length > 0 && items.length === 0) return null;
  return { items, dropped: value.length - items.length };
}
