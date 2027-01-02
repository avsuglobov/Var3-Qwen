import { z } from "zod";

/**
 * Типы слоя внешних интеграций (этап 8). Адаптеры выполняют реальные HTTP-запросы к внешним
 * сервисам — только на сервере (маршруты app/api/integrations/*): ключи хранятся в отдельном
 * файле .data/secrets.json вне снимка данных и отдаются в браузер только маскированными.
 */

/** Поле конфигурации интеграции: набор задаёт адаптер, значения вводятся вручную в диалоге «Ключи». */
export interface IntegrationFieldDef {
  key: string;
  label: string;
  /** Секретное поле: вводится как пароль, с сервера отдаётся только маска (последние 4 знака). */
  secret: boolean;
  /** Подсказка о формате значения. */
  hint?: string;
  /** Обязательное по умолчанию; false — необязательная альтернатива (например OAuth-тройка amoCRM). */
  required?: boolean;
}

/** Итог одного вызова адаптера (проверки связи или синхронизации). */
export interface IntegrationRunOutcome {
  ok: boolean;
  detail: string;
  /** HTTP-статус внешнего сервиса; null — до ответа не дошло (сеть, таймаут, некорректная конфигурация). */
  status: number | null;
  /**
   * Этап 10: обновившиеся ключи авторизации (OAuth amoCRM), которые исполнитель сохраняет
   * обратно в .data/secrets.json тем же атомарным механизмом; в браузер не отдаётся.
   */
  rotate?: Record<string, string>;
}

/** Действие прогона. */
export const integrationAction = z.enum(["check", "sync"]);
export type IntegrationAction = z.infer<typeof integrationAction>;

/** Сущность «лид», полученная от внешнего сервиса до маппинга в снимок (этап 9). */
export const externalLeadSchema = z.object({
  /** Идентификатор записи у внешнего сервиса (числовые id amoCRM/Bitrix24 приводятся к строке). */
  externalId: z.string().min(1).max(100),
  name: z.string().min(1).max(300),
  value: z.number().min(0).max(1_000_000_000).nullable()
});
export type ExternalLead = z.infer<typeof externalLeadSchema>;

/** Результат синхронизации: итог связи плюс — если адаптер переносит данные — полученные лиды.
    Этап 12: truncated — изменённых записей больше потолка прогона; курсор не сдвигается,
    следующий прогон продолжит выгрузку с прежнего места. */
export type SyncResult = IntegrationRunOutcome & { leads?: ExternalLead[]; truncated?: boolean };

/** Кто запустил прогон: ручная кнопка или тик авто-синхронизации (этап 14). */
export const runTrigger = z.enum(["auto", "manual"]);
export type RunTrigger = z.infer<typeof runTrigger>;

/** Запись журнала интеграций (.data/integration-runs.json, вне снимка данных). */
export const integrationRunSchema = z.object({
  id: z.string().max(40),
  integrationId: z.string().max(40),
  action: integrationAction,
  ok: z.boolean(),
  detail: z.string().max(500),
  status: z.number().int().nullable(),
  latencyMs: z.number().int().min(0).nullable(),
  /** Время прогона, мс с эпохи. */
  at: z.number().int(),
  /** Этап 14: кто запустил прогон; в записях до этапа 14 поля нет — журнал совместим со старыми файлами. */
  trigger: runTrigger.optional()
});
export type IntegrationRun = z.infer<typeof integrationRunSchema>;

/**
 * Честный статус интеграции (блок «честность интерфейса»): выводится из истории прогонов
 * (журнал runs), а не из наличия ключей или тумблера в профиле. Статусы:
 *  - "idle"  — «Не запускалась»: прогонов нет (или ключей нет — запускать было нечем);
 *  - "ok"    — «Работает»: последний прогон успешный и свежий (в пределах порога, 24 ч по умолчанию);
 *  - "stale" — «Давно не запускалась»: последний прогон успешный, но старше порога — данным доверять вслепую не стоит;
 *  - "error" — «Ошибка»: последний прогон завершился ошибкой, текст ошибки показывается пользователю.
 * Тип общий для сервера (расчёт) и клиента (карточка интеграции) — расползания полей нет.
 */
export type IntegrationRunState = "idle" | "ok" | "stale" | "error";

/** Честный статус интеграции: состояние + время последнего прогона и последняя ошибка. */
export interface IntegrationStatus {
  state: IntegrationRunState;
  /** Момент последнего прогона (любого), мс с эпохи; null — прогонов не было. */
  lastRunAt: number | null;
  /** Момент последнего успешного прогона, мс с эпохи; null — успешных не было. */
  lastOkAt: number | null;
  /** Последняя ошибка: момент и краткое сообщение (detail прогона); null — ошибок не было. */
  lastError: { at: number; message: string } | null;
  /** Свежий порог «Работает», мс (24 ч по умолчанию) — нужен клиенту для честной подписи. */
  freshMs: number;
  /**
   * Есть ли сохранённые ключи (R5, пункт 2): при state «idle» различает честные причины —
   * без ключей это «Не настроено», с ключами без прогонов — «Ключи введены, связь не проверялась».
   * Опционально: getIntegrationStatus всегда заполняет; у старых ручных значений может отсутствовать.
   */
  hasKeys?: boolean;
}

/** Состояние входа через OAuth (этап 11): одноразовый state и время старта; лежит рядом с ключами. */
export const oauthPendingSchema = z.object({
  state: z.string().min(16).max(128),
  createdAt: z.number().int().positive()
});

/** Курсор инкрементальной синхронизации (этап 12): момент последнего успешного полного прогона. */
export const syncCursorSchema = z.object({
  /** Момент прогона, мс с эпохи: следующий sync фильтрует внешние записи «обновлённые с этого момента». */
  at: z.number().int().positive()
});
export type SyncCursor = z.infer<typeof syncCursorSchema>;

/** Состояние тумблера авто-синхронизации интеграции (этап 14). */
export const autoSyncStateSchema = z.object({ enabled: z.boolean() });
export type AutoSyncState = z.infer<typeof autoSyncStateSchema>;

/** Сессия пользователя (этап 18): случайный токен HttpOnly-куки, чей пользователь и время создания.
 *  Промпт 1.1: активный workspace сессии (переключение арендатора); записи нет — default-режим. */
export const authSessionSchema = z.object({
  token: z.string().min(16).max(128),
  userId: z.string().min(1).max(64),
  createdAt: z.number().int().positive(),
  workspaceId: z.string().regex(/^[A-Za-z0-9-]{1,64}$/).optional()
});
export type AuthSession = z.infer<typeof authSessionSchema>;

/** R4A: одноразовый резервный код 2FA — scrypt-хэш с индивидуальной солью и признак «погашен». */
export const backupCodeEntrySchema = z.object({
  hash: z.string().min(16).max(200),
  salt: z.string().min(8).max(100),
  used: z.boolean(),
  createdAt: z.number().int().positive()
});
export type BackupCodeEntry = z.infer<typeof backupCodeEntrySchema>;

/**
 * Учётная запись пользователя (этап 18): scrypt-хэш пароля с солью; пароль никогда не хранится и не уходит на клиент.
 * R4A: одноразовые резервные коды 2FA — только scrypt-хэши с индивидуальной солью (сам код нигде
 * не хранится и показывается один раз при выпуске).
 */
export const userAccountSchema = z.object({
  id: z.string().min(1).max(64),
  login: z.string().min(3).max(40),
  passHash: z.string().min(16).max(200),
  passSalt: z.string().min(8).max(100),
  role: z.enum(["admin", "manager", "viewer"]),
  createdAt: z.number().int().positive(),
  /** Двухфакторная аутентификация (этап 29): base32-секрет TOTP в secrets.json (вне снимка). */
  totpSecret: z.string().min(32).max(64).optional(),
  /** 2FA включена (секрет подтверждён кодом из аутентификатора) — вход требует шестизначный код. */
  totpEnabled: z.boolean().optional(),
  /** Последний использованный при входе шаг TOTP (replay-защита): код этого или более старого шага повторно не принимается. */
  totpLastStep: z.number().int().nonnegative().optional(),
  /** R4A: резервные коды 2FA (хэши); гасятся при использовании, перевыпуск удаляет прежние. */
  backupCodes: z.array(backupCodeEntrySchema).max(20).optional(),
  /** Волна 4 (Шаг 15): email учётной записи для профиля (не секрет, но хранится рядом с учётной записью). */
  email: z.string().max(120).optional(),
  /** Волна 4 (Шаг 15): часовой пояс пользователя (IANA-идентификатор, «Europe/Moscow»). */
  timezone: z.string().max(64).optional()
});
export type UserAccount = z.infer<typeof userAccountSchema>;

/**
 * Запись счётчика неудачных входов (этап 18). R4A: блокировка — по паре «логин + IP»
 * (5 неудач этой пары → 15 минут); поле ip — адрес неудачной попытки (отсутствует в записях
 * старого формата — тогда пара считается без адреса).
 */
export const authFailSchema = z.object({
  login: z.string().min(1).max(40),
  ip: z.string().min(1).max(64).optional(),
  count: z.number().int().min(1),
  lockedUntil: z.number().int().positive().optional()
});
export type AuthFail = z.infer<typeof authFailSchema>;

/** R4A: трассировка неудач по логину (без блокировки): суммарный счётчик для растущей задержки, недавние IP для алерта перебора. */
export const loginTraceSchema = z.object({
  login: z.string().min(1).max(40),
  /** Всего неудачных попыток по логину (растущая задержка 0.25 с × счётчик, максимум 2 с); успех сбрасывает в 0. */
  fails: z.number().int().min(0).max(100000),
  /** Неудачи за последние 15 минут: уникальные IP с моментом последней попытки (алерт перебора с ≥3 адресов). */
  ips: z.array(z.object({ ip: z.string().min(1).max(64), at: z.number().int().positive() })).max(30).default([]),
  /** Момент последней записи «много неудачных попыток входа» — не чаще одной за 15 минут. */
  notifiedAt: z.number().int().positive().optional()
});
export type LoginTrace = z.infer<typeof loginTraceSchema>;

/** API-ключ внешней системы (этап 28): sha256-хэш вместо ключа, префикс для показа в UI. */
export const apiKeyEntrySchema = z.object({
  id: z.string().min(1).max(64),
  /** Имя ключа («Кабинет-бот», «Интеграция 1С») — видит администратор. */
  name: z.string().min(1).max(120),
  /** Владелец ключа: права внешнего вызова = роли этого пользователя. */
  userId: z.string().min(1).max(64),
  /** sha256 полного ключа; сам ключ показывается один раз при создании и нигде не хранится. */
  keyHash: z.string().min(32).max(128),
  /** Первые 9 символов ключа (aiws_xxx) — чтобы отличать ключи в списке. */
  prefix: z.string().min(5).max(16),
  createdAt: z.number().int().positive(),
  lastUsedAt: z.number().int().positive().optional(),
  enabled: z.boolean().default(true),
  /** Промпп 1.1: workspace, в котором ключ создан (вызовы /api/v1 идут в его данные); записи нет — default. */
  workspaceId: z.string().regex(/^[A-Za-z0-9-]{1,64}$/).optional()
});
export type ApiKeyEntry = z.infer<typeof apiKeyEntrySchema>;

/** Запись журнала аудита (этап 28): один вызов /api/v1 — новые сверху, максимум 200. */
export const auditEntrySchema = z.object({
  time: z.number().int().positive(),
  /** Префикс ключа (или "no-key" при 401, "limit" при 429). */
  keyPrefix: z.string().min(2).max(16),
  route: z.string().min(1).max(200),
  method: z.string().min(2).max(10),
  status: z.number().int().min(100).max(599)
});
export type AuditEntry = z.infer<typeof auditEntrySchema>;

/**
 * Блок защиты API (этап 18): учётные записи пользователей, активные сессии и счётчики неудачных
 * входов; лежит рядом с ключами, вне снимка и экспорта. pinHash/pinSalt остались только от
 * установок этапов 15–17: пока пользователи не созданы, вход идёт по старому PIN, а после
 * создания первого админа PIN-хэш удаляется (PIN отключается совсем). Этап 28: API-ключи
 * внешних систем (хэши, не ключи) и журнал аудита вызовов /api/v1.
 */
export const authBlockSchema = z.object({
  pinHash: z.string().min(16).max(200).optional(),
  pinSalt: z.string().min(8).max(100).optional(),
  users: z.array(userAccountSchema).max(20).default([]),
  sessions: z.array(authSessionSchema).max(20).default([]),
  fails: z.array(authFailSchema).max(50).default([]),
  /** R4A: трассировка неудач по логину (растущая задержка и алерт перебора); в записях старого формата отсутствует. */
  loginTrace: z.array(loginTraceSchema).max(50).optional(),
  apiKeys: z.array(apiKeyEntrySchema).max(10).default([]),
  audit: z.array(auditEntrySchema).max(200).default([])
});
export type AuthBlock = z.infer<typeof authBlockSchema>;

/** Этап 16: настройки LLM-провайдера AI-сотрудников; блока нет — отвечает scripted-fallback (демо). */
export const aiBlockSchema = z.object({
  /** Какой адаптер использовать: SDK z-ai-web-dev-sdk ("zai") или OpenAI-совместимая точка ("openai"). */
  provider: z.enum(["zai", "openai"]),
  /** Ключ провайдера; в браузер уходит только маска maskSecret(), полное значение не покидает сервер. */
  apiKey: z.string().max(2000).optional(),
  /** Базовый адрес OpenAI-совместимой точки (например, https://api.example.com/v1). */
  baseUrl: z.string().max(500).optional(),
  /** Имя модели; не задано — используется дефолт провайдера. */
  model: z.string().max(120).optional()
});
export type AiBlock = z.infer<typeof aiBlockSchema>;

/** Промпт 2.1: протокол вызова LLM-провайдера. "zai" — SDK z-ai-web-dev-sdk (legacy-режим этапа 16). */
export const aiProviderProtocol = z.enum(["openai-compatible", "anthropic", "yandex-gpt", "zai"]);
export type AiProviderProtocol = z.infer<typeof aiProviderProtocol>;

/** Промпт 2.1: юрисдикция / контур данных провайдера (152-ФЗ для РФ, локальный сервер — без внешних передач). */
export const aiJurisdiction = z.enum(["ru", "cn", "us-eu", "local"]);
export type AiJurisdiction = z.infer<typeof aiJurisdiction>;

/**
 * Профиль подключённого LLM-провайдера (Промпт 2.1). API-ключ хранится строго в зашифрованном
 * блоке секретов воркспейса (.data/secrets-ws/<workspaceId>.json), в браузер уходит только маска.
 */
export const aiProviderProfileSchema = z.object({
  id: z.string().max(60),
  /** Название профиля, например «YandexGPT Продакшн», «DeepSeek API», «Локальный Ollama». */
  name: z.string().max(120),
  protocol: aiProviderProtocol,
  /** Произвольный адрес эндпоинта; не нужен только для протокола "zai" (SDK сам знает адрес). */
  baseUrl: z.string().max(500).optional(),
  apiKey: z.string().max(2000).optional(),
  /** Свободный ввод названия модели + подсказки популярных моделей (datalist в UI). */
  model: z.string().max(120).optional(),
  jurisdiction: aiJurisdiction.default("us-eu"),
  /**
   * Тумблер «Обезличивать ПДн перед отправкой во внешний LLM»; не задан — автоматически:
   * юрисдикция ru/local → выключено, cn/us-eu → включено (данные уходят за рубеж).
   */
  piiScrubbing: z.boolean().optional(),
  /**
   * Волна 3 (Шаг 12): тумблер «Поддержка изображений (Vision)». Не задан (по умолчанию) —
   * модель без Vision: изображения из вложений не отправляются, шлюз честно помечает
   * «изображения пропущены». Включён — сообщения уходят с image_url-частями.
   */
  visionSupport: z.boolean().optional(),
  /** YandexGPT: идентификатор каталога (x-folder-id / modelUri gpt://{folderId}/{model}). */
  yandexFolderId: z.string().max(120).optional()
});
export type AiProviderProfile = z.infer<typeof aiProviderProfileSchema>;

/**
 * Мульти-провайдерный шлюз воркспейса (Промпт 2.1): список подключённых провайдеров,
 * основной и резервный (fallback на 429/5xx/таймаут), таймаут и суточные квоты на воркспейс.
 * Блок лежит в зашифрованных секретах воркспейса; его нет — используется legacy-блок ai
 * (обратная совместимость этапа 16).
 */
export const aiGatewaySchema = z.object({
  providers: z.array(aiProviderProfileSchema).max(20),
  /** Основной провайдер; не задан — первый из списка. */
  primaryId: z.string().max(60).optional(),
  /** Резервный провайдер — автоматический переход при отказе основного (429/5xx/таймаут). */
  fallbackId: z.string().max(60).optional(),
  /** Таймаут одной попытки вызова провайдера, мс (по умолчанию 30 с). */
  timeoutMs: z.number().int().min(1000).max(120_000).default(30_000),
  /** Суточный лимит запросов на воркспейс (защита бюджета). */
  maxRequestsPerDay: z.number().int().min(1).max(1_000_000).default(500),
  /** Суточный лимит токенов на воркспейс (prompt + completion). */
  maxTokensPerDay: z.number().int().min(1000).max(100_000_000).default(500_000)
});
export type AiGateway = z.infer<typeof aiGatewaySchema>;

/** Настройки уведомлений (этап 20): SMTP-сервер и тумблеры событий — вне снимка и экспорта. */
export const smtpConfigSchema = z.object({
  host: z.string().min(1).max(200),
  port: z.number().int().min(1).max(65535),
  /** true — неявный TLS сразу (порт 465), false — STARTTLS при поддержке сервера. */
  secure: z.boolean(),
  user: z.string().max(200).optional(),
  pass: z.string().max(200).optional(),
  from: z.string().min(3).max(200),
  /** Список получателей через запятую. */
  to: z.string().min(3).max(500)
});
export type SmtpConfig = z.infer<typeof smtpConfigSchema>;

/** Последняя ошибка отправки — показывается в Настройках, чтобы сбой не был немым. */
export const notifyErrorSchema = z.object({ message: z.string().max(300), at: z.number().int() });
export type NotifyError = z.infer<typeof notifyErrorSchema>;

/** Настройки дайджеста (Волна 4, Шаг 17): режим, момент последней отправки и её итог. */
export const digestSettingsSchema = z.object({
  mode: z.enum(["off", "daily", "weekly"]).default("off"),
  lastSentAt: z.number().int().positive().optional(),
  lastResult: z.string().max(300).optional()
});
export type DigestSettings = z.infer<typeof digestSettingsSchema>;

export const notificationsBlockSchema = z.object({
  smtp: smtpConfigSchema.optional(),
  /** Серверные тумблеры событий; записи нет — дефолт из NOTIFICATION_TOGGLES (клиентский список). */
  toggles: z.record(z.string().max(60), z.boolean()).optional(),
  lastError: notifyErrorSchema.optional(),
  /** Волна 4 (Шаг 17): SMTP-дайджест сводки для администраторов (off/daily/weekly). */
  digest: digestSettingsSchema.optional()
});
export type NotificationsBlock = z.infer<typeof notificationsBlockSchema>;

/* ---------------------------------------------------------------- Почта (этап 21) */

/** Учётная запись почтового канала (этап 21): IMAP для входящих, SMTP для исходящих. Пароль — только на сервере. */
export const mailAccountSchema = z.object({
  id: z.string().min(1).max(60),
  /** Человекочитаемое имя аккаунта в интерфейсе («Продажи@…»). */
  name: z.string().min(1).max(120),
  imapHost: z.string().min(1).max(200),
  imapPort: z.number().int().min(1).max(65535),
  /** true — неявный TLS (порт 993), false — STARTTLS/plain 143. */
  imapSecure: z.boolean(),
  smtpHost: z.string().min(1).max(200),
  smtpPort: z.number().int().min(1).max(65535),
  smtpSecure: z.boolean(),
  user: z.string().min(1).max(200),
  /** Пароль ящика; в браузер уходит только маска maskSecret(), полное значение не покидает сервер. */
  pass: z.string().min(1).max(200),
  /** Адрес отправителя исходящих писем (по умолчанию равен user). */
  from: z.string().min(3).max(200),
  /** Папки IMAP для чтения: INBOX всегда входит первым (решение этапа 21), далее — настраиваемые. */
  folders: z.array(z.string().min(1).max(200)).min(1).max(10)
});
export type MailAccount = z.infer<typeof mailAccountSchema>;

/** Курсор чтения папки: наибольший загруженный UID (инкрементальная загрузка, как syncCursor этапа 12). */
export const mailCursorSchema = z.object({ uid: z.number().int().min(0) });

/* ---------------------------------------------------------------- Telegram (этап 22) */

/** Бот Telegram-канала (этап 22): токен Bot API — секрет уровня интеграционных ключей, в браузер уходит только маска. */
export const telegramBotSchema = z.object({
  id: z.string().min(1).max(60),
  /** Человекочитаемое имя бота в интерфейсе («Бот продаж»). */
  name: z.string().min(1).max(120),
  /** Токен бота из @BotFather; в браузер не уходит никогда — только маска maskSecret(). */
  token: z.string().min(10).max(200),
  /** @username бота — заполняется автоматически при «Проверить соединение» (getMe); у старых записей поля нет. */
  botUsername: z.string().max(120).optional(),
  /**
   * Волна 4 (Шаг 14): webhook-транспорт. webhookUrl — адрес, переданный в setWebhook
   * (устанавливается кнопкой в Настройках → Telegram); поле есть — бот принимает апдейты
   * вебхуком, опросник его пропускает (getUpdates при активном вебхуке запрещён Telegram).
   * webhookSecret — проверка заголовка X-Telegram-Bot-Api-Secret-Token (timing-safe),
   * генерируется при установке и уходит в setWebhook секретом. webhookSetAt — момент установки.
   */
  webhookUrl: z.string().max(500).optional(),
  webhookSecret: z.string().max(120).optional(),
  webhookSetAt: z.number().int().optional()
});
export type TelegramBot = z.infer<typeof telegramBotSchema>;

/** Фиче-флаги AI-функций Telegram-сообщений (этап 22, решение пользователя: все три включены, каждую можно выключить). */
export const telegramAiFlagsSchema = z.object({
  summary: z.boolean().default(true),
  classify: z.boolean().default(true),
  draft: z.boolean().default(true)
});
export type TelegramAiFlags = z.infer<typeof telegramAiFlagsSchema>;

/** Курсор бота: offset для getUpdates = update_id последнего обработанного апдейта + 1 (инкремент как у UID-курсоров этапа 21). */
export const telegramCursorSchema = z.object({ offset: z.number().int().min(0) });

/**
 * Транспорт входящих (этап 22; актуализация Волны 4, Шаг 14): long polling — основной режим
 * для локальной разработки без HTTPS; webhook — на уровне каждого бота (webhookUrl бота
 * устанавливается кнопкой setWebhook, входящий маршрут /api/hook/telegram/<workspaceId>/<botId>).
 * Поле transport сохраняется для совместимости настроек; фактический режим определяет webhookUrl бота.
 */
export const telegramTransportSchema = z.enum(["long-polling", "webhook"]);

/** Настройки Telegram-канала (этап 22); блока нет — канал не настроен, опрос не выполняется. */
export const telegramBlockSchema = z.object({
  /** До 3 ботов на проект (решение пользователя). */
  bots: z.array(telegramBotSchema).max(3).default([]),
  /** Интервал фонового опроса в секундах (long polling): 5–600, дефолт 10 с. */
  pollIntervalSec: z.number().int().min(5).max(600).default(10),
  transport: telegramTransportSchema.default("long-polling"),
  /** URL вебхука для будущего этапа; сейчас хранится, но не используется (честно задокументировано). */
  webhookUrl: z.string().max(500).optional(),
  aiFlags: telegramAiFlagsSchema.optional(),
  /** Курсоры по ботам — ключ botId. */
  cursors: z.record(z.string().max(60), telegramCursorSchema).optional(),
  /** Последняя ошибка опроса по боту — показывается в Настройках → Telegram. */
  lastError: z.record(z.string().max(60), notifyErrorSchema).optional(),
  /** R6 (блок A): моменты последних успешных опросов по боту — ключ botId. Источник честного
   *  состояния Telegram-канала для пилюли «Состояния» в сайдбаре: успех опроса = связь OK. */
  lastOkAt: z.record(z.string().max(60), z.number().int()).optional()
});
export type TelegramBlock = z.infer<typeof telegramBlockSchema>;

/** Настройки почтового канала (этап 21); блока нет — канал не настроен, опрос не выполняется. */
export const mailBlockSchema = z.object({
  accounts: z.array(mailAccountSchema).max(5).default([]),
  /** Интервал фонового опроса IMAP в секундах (решение этапа 21: дефолт 2 минуты). */
  pollIntervalSec: z.number().int().min(30).max(3600).default(120),
  /** Курсоры по папкам — ключ «accountId:folder». */
  cursors: z.record(z.string().max(270), mailCursorSchema).optional(),
  /** Последняя ошибка опроса по аккаунту — показывается в Настройках → Почта. */
  lastError: z.record(z.string().max(60), notifyErrorSchema).optional(),
  /** R6 (блок A): моменты последних успешных опросов по аккаунту — ключ accountId. Источник
   *  честного состояния почтового канала для пилюли «Состояния» в сайдбаре: успех опроса = связь OK. */
  lastOkAt: z.record(z.string().max(60), z.number().int()).optional()
});
export type MailBlock = z.infer<typeof mailBlockSchema>;

/* ------------------------------------------------- Маршрутизация входящих (Волна 1, Шаг 2) */

/**
 * Правило маршрутизации входящего обращения на AI-сотрудника (Волна 1, Шаг 2): канал +
 * уточнение (бот/чат Telegram, учётная запись/отправитель почты, endpoint вебхука) +
 * ключевые слова текста → agentId. Незаданные уточнения — «любой»: правило с одним каналом
 * и пустыми ключевыми словами ловит все обращения канала. Правила проверяются по порядку —
 * первое совпавшее выигрывает (lib/server/routing.ts, resolveRouting).
 */
export const routingRuleSchema = z.object({
  id: z.string().min(1).max(60),
  /** Канал правила: telegram (бот/чат), email (аккаунт/отправитель), hook (вебхук),
   *  widget (веб-виджет сайта, Волна 2 Шаг 5), messenger (агрегатор WhatsApp/VK/Max, Волна 2 Шаг 6),
   *  vk (нативный Callback API сообщества ВКонтакте, Волна 5 Шаг 20; уточнение — accountId = ID сообщества),
   *  avito (Авито Мессенджер, Волна 5 Шаг 21; уточнение — accountId = user_id профиля Авито). */
  channel: z.enum(["telegram", "email", "hook", "widget", "messenger", "vk", "avito"]),
  /** Telegram: id бота; null — любой бот воркспейса. */
  botId: z.string().max(60).nullish(),
  /** Telegram: chat id; null — любой чат бота. */
  chatId: z.string().max(60).nullish(),
  /** Email: id учётной записи (блок mail); null — любой аккаунт. */
  accountId: z.string().max(60).nullish(),
  /** Email: адрес отправителя (без имени, без учёта регистра); null — любой отправитель. */
  fromAddress: z.string().max(200).nullish(),
  /** Вебхук: id endpoint'а (POST /api/hook/<id>); null — любой вебхук воркспейса. */
  hookId: z.string().max(60).nullish(),
  /** Ключевые слова: текст содержит любое из них (подстрока, без учёта регистра); пусто — текст не проверяется. */
  keywords: z.array(z.string().min(1).max(120)).max(20).default([]),
  /** Целевой AI-сотрудник (коллекция AGENTS). */
  agentId: z.string().min(1).max(60)
});
export type RoutingRule = z.infer<typeof routingRuleSchema>;

/** Блок маршрутизации воркспейса (в secrets рядом с mail/telegram): правила + сотрудник по умолчанию. */
export const routingBlockSchema = z.object({
  rules: z.array(routingRuleSchema).max(50).default([]),
  /** Кому уходят обращения, не попавшие ни под одно правило; не задан — прежний дефолт (ag-sales / первый агент). */
  defaultAgentId: z.string().max(60).optional()
});
export type RoutingBlock = z.infer<typeof routingBlockSchema>;

/* ------------------------------------------------- Веб-поиск (Волна 1, Шаг 4) */

/**
 * Конфигурация веб-поиска воркспейса (Волна 1, Шаг 4): поисковый провайдер + ключ + число
 * результатов. Используется reply.ts, когда у сотрудника включён тумблер «Искать в интернете»:
 * запрос обезличивается (scrubPii), результаты обёртываются в <untrusted_search_results>.
 * duckduckgo работает без ключа (lite-фолбэк); serper/tavily требуют ключ (секрет воркспейса,
 * в браузер только маска).
 */
export const webSearchBlockSchema = z.object({
  provider: z.enum(["serper", "tavily", "duckduckgo"]),
  /** API-ключ провайдера; для duckduckgo не нужен. В браузер уходит только маска maskSecret(). */
  apiKey: z.string().max(500).optional(),
  /** Сколько результатов брать в промпт (3–10, дефолт 5). */
  num: z.number().int().min(3).max(10).default(5)
});
export type WebSearchBlock = z.infer<typeof webSearchBlockSchema>;

/**
 * Блок STT-шлюза (Волна 5, Шаг 18): распознавание голосовых сообщений (speech-to-text).
 * Драйверы: whisper — совместимый с OpenAI POST /v1/audio/transcriptions (кастомный baseUrl
 * для Groq и локального whisper-сервера, модель по умолчанию whisper-1); yandex — Yandex
 * SpeechKit REST (stt.api.cloud.yandex.net/speech/v1/stt:recognize, нативный oggopus,
 * нужен folderId облака). Ключи и Folder ID — секреты воркспейса (AES-256-GCM,
 * .data/secrets-ws/<workspaceId>.json), в браузер только маска. Блока нет — голосовые
 * сохраняются как медиа без распознавания (честно, без выдуманного текста).
 */
export const sttBlockSchema = z.object({
  provider: z.enum(["whisper", "yandex"]),
  /** API-ключ провайдера; в браузер уходит только маска maskSecret(). */
  apiKey: z.string().min(3).max(500),
  /** Кастомный адрес (OpenAI-совместимый: Groq — https://api.groq.com, локальный whisper); по умолчанию api.openai.com. */
  baseUrl: z.string().max(500).optional(),
  /** Модель whisper (по умолчанию whisper-1; для Groq — например, whisper-large-v3). */
  model: z.string().max(120).optional(),
  /** Folder ID облака Яндекс (обязателен для SpeechKit). */
  folderId: z.string().max(200).optional()
});
export type SttBlock = z.infer<typeof sttBlockSchema>;

/**
 * Блок CRM-шлюза (Волна 5, Шаг 19): синхронизация лидов/диалогов с AmoCRM и Bitrix24.
 * Драйверы: bitrix24 — входящий вебхук REST (crm.contact.add, crm.deal.add / crm.lead.add,
 * crm.timeline.comment.add; токен внутри URL вебхука — без модерации маркетплейса); amocrm —
 * долгосрочный токен доступа (или токен OAuth-интеграции int-amocrm) и домен, API v4
 * (POST /api/v4/leads/complex атомарно создаёт сделку + контакт + тег, POST /api/v4/leads/<id>/notes —
 * примечание с диалогом). Режим срабатывания: on_lead_or_booking (bookSlot / фиксация контакта),
 * on_conversation_close (закрытие диалога), manual (только кнопка «Отправить в CRM»).
 * Секреты воркспейса (.data/secrets-ws/<workspaceId>.json, AES-256-GCM), в браузер только маска.
 */
export const crmBlockSchema = z.object({
  provider: z.enum(["bitrix24", "amocrm"]),
  /** Режим срабатывания синхронизации; не задан — on_lead_or_booking. */
  triggerMode: z.enum(["on_lead_or_booking", "on_conversation_close", "manual"]).default("on_lead_or_booking"),
  /** Bitrix24: полный URL входящего вебхука (https://<домен>/rest/<user>/<код>). */
  webhookUrl: z.string().max(500).optional(),
  /** amoCRM: домен портала (https://<subdomain>.amocrm.ru). */
  domain: z.string().max(200).optional(),
  /** amoCRM: долгосрочный токен доступа; пустой — используется токен OAuth-интеграции (int-amocrm), если есть. */
  accessToken: z.string().max(1000).optional(),
  /** Воронка по умолчанию (Bitrix24 CATEGORY_ID; amoCRM pipeline_id); пусто — воронка CRM по умолчанию. */
  pipelineId: z.string().max(60).optional(),
  /** Стадия по умолчанию (Bitrix24 STAGE_ID; amoCRM status_id); пусто — первая стадия воронки CRM. */
  statusId: z.string().max(60).optional(),
  /** Последняя ошибка синхронизации/подключения (для статуса в карточке). */
  lastError: z.string().max(300).optional(),
  /** Момент последнего успешного вызова CRM (мс). */
  lastOkAt: z.number().int().positive().optional()
});
export type CrmBlock = z.infer<typeof crmBlockSchema>;

/**
 * Блок канала ВКонтакте (Волна 5, Шаг 20): нативное подключение Callback API сообщества.
 * События confirmation/message_new/message_event приходят на вебхук
 * /api/webhooks/vk/<workspaceId>; secretKey проверяется timing-safe, строка подтверждения
 * возвращается plain text. Исходящие — messages.send (community token), CSAT — inline-клавиатура
 * (callback-кнопки 1–5) + sendMessageEventAnswer. Секреты воркспейса
 * (.data/secrets-ws/<workspaceId>.json, AES-256-GCM), в браузер только маски.
 */
export const vkBlockSchema = z.object({
  /** ID сообщества VK (без минуса, как в настройках Callback API). */
  groupId: z.string().min(1).max(60),
  /** Токен доступа сообщества (scopes: messages, manage). */
  accessToken: z.string().min(1).max(300),
  /** Строка подтверждения сервера из настроек Callback API сообщества. */
  confirmationCode: z.string().min(1).max(200),
  /** Секретный ключ Callback API (защита вебхука от подделки). */
  secretKey: z.string().min(1).max(200),
  /** Версия VK API (5.199 по умолчанию). */
  apiVersion: z.string().max(20).default("5.199"),
  /** Кэш имён пользователей users.get (userId → «Имя Фамилия»), чтобы не дёргать API на каждое сообщение. */
  userCache: z.record(z.string().max(60), z.string().max(300)).optional(),
  /** Дедуп событий Callback API (group_id:event_id, последние 200) — защита от повторных ретраев. */
  seenEvents: z.array(z.string().max(120)).max(200).optional(),
  /** Последняя ошибка отправки/приёма (для статуса в карточке). */
  lastError: z.string().max(300).optional(),
  /** Момент последнего успешного вызова VK API (мс). */
  lastOkAt: z.number().int().positive().optional()
});
export type VkBlock = z.infer<typeof vkBlockSchema>;

/**
 * Блок канала Авито Мессенджер (Волна 5, Шаг 21): нативное подключение Avito API.
 * OAuth2 client_credentials (POST https://api.avito.ru/token) с кэшем токена и обновлением
 * с запасом за 5 минут до истечения expires_in; вебхуки Messenger API v3
 * (POST /api/webhooks/avito/<workspaceId>; регистрация — POST /messenger/v3/webhook).
 * Исходящие — POST /messenger/v1/accounts/{user_id}/chats/{chat_id}/messages. Секреты
 * воркспейса (.data/secrets-ws/<workspaceId>.json, AES-256-GCM), в браузер только маски.
 */
export const avitoBlockSchema = z.object({
  /** Client ID приложения Авито (профиль → «Работа с API»). */
  clientId: z.string().min(1).max(120),
  /** Client Secret приложения Авито. */
  clientSecret: z.string().min(1).max(300),
  /** ID профиля продавца Авито (user_id); может быть получен автоматически GET /core/v1/accounts/self. */
  userId: z.string().max(60),
  /** Флаг активности вебхука: true — URL подписан через POST /messenger/v3/webhook. */
  webhookEnabled: z.boolean().default(false),
  /** Этап 2: токен входящего вебхука (hex 16–64, randomBytes-24 → hex-48) — обязательный
   *  сегмент URL POST /api/webhooks/avito/<workspaceId>/<token>; хранится в зашифрованном
   *  блоке секретов, наружу отдаётся только в составе URL для админа. */
  webhookToken: z.string().max(64).optional(),
  /** Кэш OAuth2-токена (access_token + момент истечения, мс) — обновление за 5 минут до expiry. */
  tokenCache: z.object({ accessToken: z.string().max(600), expiresAt: z.number().int().positive() }).optional(),
  /** Дедуп входящих сообщений (ID сообщений Авито, последние 200) — идемпотентность вебхука. */
  seenMessages: z.array(z.string().max(120)).max(200).optional(),
  /** Последняя ошибка отправки/подписки (для статуса в карточке). */
  lastError: z.string().max(300).optional(),
  /** Момент последнего успешного вызова Avito API (мс). */
  lastOkAt: z.number().int().positive().optional()
});
export type AvitoBlock = z.infer<typeof avitoBlockSchema>;

/* ------------------------------------------------- Веб-виджет (Волна 2, Шаг 5) */

/** Позиция окна виджета на экране (левый/правый нижний угол). */
export const widgetPositionSchema = z.enum(["bottom-right", "bottom-left"]);
export type WidgetPosition = z.infer<typeof widgetPositionSchema>;

/**
 * Конфигурация публичного встраиваемого чат-виджета воркспейса (Волна 2, Шаг 5). Блок лежит
 * в зашифрованных секретах воркспейса (виден только админу, ключей в нём нет — виджет
 * публичный); widgetToken — адрес страницы /widget/<widgetToken> и параметр embed-скрипта,
 * регистрируется в реестре публичных маршрутов (registerPublicRoute "widget").
 * Домены: список разрешённых источников для проверки Origin (пусто — только свой хост).
 */
export const widgetBlockSchema = z.object({
  /** Публичный токен виджета (wgt-<случайная часть>); генерируется один раз в «Интеграциях». */
  token: z.string().min(12).max(80),
  /** Записи нет — виджет включён. Выключенный виджет отвечает честным 403. */
  enabled: z.boolean().optional(),
  /** Заголовок окна чата. */
  title: z.string().max(120).default("Чат поддержки"),
  /** Приветственное сообщение — первая реплика от имени ИИ в новом диалоге посетителя. */
  greeting: z.string().max(500).default("Здравствуйте! Задайте вопрос — ответим и при необходимости передадим менеджеру."),
  /** Цвет акцента (кнопка/шапка) в формате #RRGGBB — задаёт владелец сайта. */
  accent: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Цвет акцента — в формате #RRGGBB").optional(),
  position: widgetPositionSchema.optional(),
  /** Разрешённые домены embed'а («example.com», «*.example.com»); пусто — только собственный хост. */
  domains: z.array(z.string().max(200)).max(20).default([]),
  createdAt: z.number().int().positive()
});
export type WidgetBlock = z.infer<typeof widgetBlockSchema>;

/* --------------------------------- Потребление и лимиты тарифа (Волна 2, Шаг 8) */

/** Политика воркспейса при достижении 100% лимита тарифа. */
export const usagePolicySchema = z.enum(["handoff", "pause"]);
export type UsagePolicy = z.infer<typeof usagePolicySchema>;

/**
 * Настройки потребления воркспейса (Волна 2, Шаг 8): порог предупреждения (запись в
 * колокольчик админа при достижении доли лимита) и политика при 100% лимита — перевод
 * диалогов на человека (handoff) или пауза автоответов (pause). Блок в секретах воркспейса;
 * notified — дедуп уведомлений (ключ «YYYY-MM-DD:метрика:порог» → момент записи).
 */
export const usageBlockSchema = z.object({
  warnPercent: z.number().int().min(50).max(95).default(80),
  policy: usagePolicySchema.default("handoff"),
  notified: z.record(z.string().max(60), z.number().int()).optional(),
  updatedAt: z.number().int().positive().optional()
});
export type UsageBlock = z.infer<typeof usageBlockSchema>;

/* --------------------------------- CSAT — оценка качества обслуживания (Волна 3, Шаг 9) */

/**
 * Заявка на оценку качества (CSAT) закрытого диалога (Волна 3, Шаг 9): создаётся один раз
 * при переводе диалога/сообщения Telegram в статус «Обработано». token — адрес публичной
 * страницы /rate/<token> (реестр публичных маршрутов, kind "rate"); оценка ставится один
 * раз (повторная отправка — честный 409, защита от накрутки). score — 1..5 (👍 = 5,
 * 👎 = 1, звёзды в веб-виджете — 1..5). Блок лежит в секретах воркспейса — изоляция по
 * workspaceId без отдельных усилий.
 */
export const csatRequestSchema = z.object({
  token: z.string().min(12).max(80),
  /** Канал, на котором закрылся диалог: виджет, Telegram, агрегатор мессенджеров, нативное сообщество ВК или Авито. */
  channel: z.enum(["widget", "telegram", "messenger", "vk", "avito"]),
  /** Диалог CONVERSATIONS (widget/messenger); у Telegram-сообщения его нет. */
  conversationId: z.string().max(100).optional(),
  /** Запись TG_MESSAGES (telegram). */
  tgMessageId: z.string().max(100).optional(),
  /** Telegram: бот и чат для отправки inline-кнопок. */
  botId: z.string().max(60).optional(),
  chatId: z.string().max(60).optional(),
  /** Снимок на момент закрытия: контакт и сотрудник (имя — чтобы аналитика не зависела от удаления записей). */
  contactName: z.string().max(300),
  agentId: z.string().max(100).optional(),
  agentName: z.string().max(120).optional(),
  /** В диалоге отвечал человек (менеджер) — для разбивки «менеджеры» в аналитике. */
  handledByHuman: z.boolean().optional(),
  createdAt: z.number().int().positive(),
  score: z.number().int().min(1).max(5).optional(),
  comment: z.string().max(500).optional(),
  ratedAt: z.number().int().positive().optional(),
  /** Волна 4 (Шаг 17): момент последнего повторного запроса оценки (кулдаун от спама). */
  resentAt: z.number().int().positive().optional()
});
export type CsatRequest = z.infer<typeof csatRequestSchema>;

/** Блок CSAT воркспейса: заявки на оценку закрытых диалогов (последние 2000). */
export const csatBlockSchema = z.object({
  requests: z.array(csatRequestSchema).max(2000).default([])
});
export type CsatBlock = z.infer<typeof csatBlockSchema>;

/* --------------------------------- Агрегаторы мессенджеров (Волна 2, Шаг 6) */

/** Провайдеры-агрегаторы мессенджеров (WhatsApp / VK / Max): универсальный адаптер поверх их API. */
export const messengerProviderSchema = z.enum(["wazzup24", "green-api", "salebot"]);
export type MessengerProvider = z.infer<typeof messengerProviderSchema>;

/**
 * Канал агрегатора мессенджеров (Волна 2, Шаг 6): провайдер, API-ключ и ID канала — секреты
 * воркспейса (зашифрованный .data/secrets-ws/<workspaceId>.json, в браузер только маски).
 * Входящие — вебхук POST /api/hook/messenger/<workspaceId>/<channelId> с секретом в заголовке
 * X-Messenger-Secret (или ?secret=); исходящие — lib/server/messenger (адаптер провайдера).
 */
export const messengerChannelSchema = z.object({
  id: z.string().min(1).max(60),
  /** Человекочитаемое имя («WhatsApp продажи»). */
  name: z.string().min(1).max(120),
  provider: messengerProviderSchema,
  /** API-ключ агрегатора (Wazzup24 apiToken / Green-API idToken / Salebot token); маска в браузер. */
  apiKey: z.string().min(4).max(300),
  /** ID канала у агрегатора (Wazzup24 channel id / Green-API instanceId / Salebot project id); маска в браузер. */
  channelId: z.string().min(1).max(120),
  /** Секрет проверки вебхука (X-Messenger-Secret / ?secret=); показывается целиком один раз. */
  webhookSecret: z.string().min(12).max(120),
  /** Записи нет — канал включён. */
  enabled: z.boolean().optional(),
  createdAt: z.number().int().positive(),
  /** Последняя ошибка (входящий вебхук или исходящая отправка) — показывается в карточке. */
  lastError: notifyErrorSchema.optional(),
  /** Момент последнего успешного вебхука/отправки (мс) — честное «связь есть» в карточке. */
  lastOkAt: z.number().int().optional()
});
export type MessengerChannel = z.infer<typeof messengerChannelSchema>;

/** Блок мессенджеров воркспейса; блока нет — канал не настроен, вебхуки дают честный 404. */
export const messengerBlockSchema = z.object({
  channels: z.array(messengerChannelSchema).max(10).default([]),
  /** Дедуп вебхуков: channelId → последние 100 message-id агрегатора (повторная доставка не создаёт дублей). */
  dedup: z.record(z.string().max(60), z.array(z.string().max(100)).max(100)).optional()
});
export type MessengerBlock = z.infer<typeof messengerBlockSchema>;

/* ---------------------------------------------------------------- Шина событий (этап 23) */

/** Тумблеры доставки события по каналам (этап 23): записи нет — дефолт (колокольчик вкл, webhook выкл). Email-доставка — тумблеры SMTP этапа 20 (маппинг кода на событие этапа 20), отдельного тумблера нет. */
export const eventChannelTogglesSchema = z.object({
  /** Запись в коллекцию NOTIFICATIONS (колокольчик). */
  bell: z.boolean().optional(),
  /** POST на настроенные webhook-URL (этап 23; HMAC-подпись — Волна 6, Шаг 22). */
  webhook: z.boolean().optional()
});
export type EventChannelToggles = z.infer<typeof eventChannelTogglesSchema>;

/** Блок шины событий (этап 23): тумблеры по кодам, webhook-адреса, дедуп task.due. Вне снимка и экспорта. */
export const eventsBlockSchema = z.object({
  /** Тумблеры по коду события (lead.created, task.due, …). */
  toggles: z.record(z.string().max(40), eventChannelTogglesSchema).optional(),
  /** Webhook-адреса: до 3 URL (решение этапа 23). */
  webhooks: z.object({
    enabled: z.boolean(),
    urls: z.array(z.string().min(8).max(500)).max(3),
    /** Волна 6, Шаг 22: общий секрет приёмников — HMAC-SHA256 подпись доставок
     *  (X-AIWS-Timestamp / X-AIWS-Signature от строки `${timestamp}.${rawBody}`). Пусто — без подписи. */
    secret: z.string().max(200).optional()
  }).optional(),
  /** Последняя ошибка webhook-доставки — показывается в Настройках → Уведомления. */
  webhookLastError: notifyErrorSchema.optional(),
  /** Дедуп task.due: taskId → момент последнего уведомления (мс); записи старше 7 дней вычищаются. */
  taskDueNotified: z.record(z.string().max(60), z.number().int()).optional()
});
export type EventsBlock = z.infer<typeof eventsBlockSchema>;

/* ---------------------------------------------------------------- Календарь (этап 24) */

/** Учётная запись CalDAV-сервера (этап 24): URL коллекции VEVENT, Basic auth. Пароль — только маской в браузер. */
export const calDavAccountSchema = z.object({
  id: z.string().min(1).max(60),
  /** Человекочитаемое имя («Рабочий календарь Nextcloud»). */
  name: z.string().min(1).max(120),
  /** URL коллекции календаря (…/calendars/user/calendar/); на нём выполняются PROPFIND/REPORT/PUT. */
  url: z.string().min(8).max(500),
  user: z.string().min(1).max(200),
  /** Пароль Basic auth; в браузер уходит только маска maskSecret(). */
  pass: z.string().min(1).max(200),
  /** Тумблер «участвует в фоновой синхронизации» (записи нет — включён). */
  autoSync: z.boolean().optional()
});
export type CalDavAccount = z.infer<typeof calDavAccountSchema>;

/** Итог прогона синхронизации календаря (push + pull), показывается в Настройках → Календарь. */
export const calDavSyncResultSchema = z.object({
  pushed: z.number().int().min(0),
  pulled: z.number().int().min(0),
  updated: z.number().int().min(0),
  skipped: z.number().int().min(0),
  at: z.number().int()
});
export type CalDavSyncResult = z.infer<typeof calDavSyncResultSchema>;

/** Блок календарного канала (этап 24); блока нет — канал не настроен, синк не выполняется. */
export const calendarBlockSchema = z.object({
  /** До 3 CalDAV-аккаунтов (решение этапа 24, как боты Telegram этапа 22). */
  accounts: z.array(calDavAccountSchema).max(3).default([]),
  /** Интервал фоновой синхронизации в секундах: 300–86400, дефолт 30 минут. */
  syncIntervalSec: z.number().int().min(300).max(86400).default(1800),
  /** Последний итог синхронизации по аккаунту — ключ accountId. */
  lastSync: z.record(z.string().max(60), calDavSyncResultSchema).optional(),
  /** Последняя ошибка по аккаунту — показывается в Настройках → Календарь. */
  lastError: z.record(z.string().max(60), notifyErrorSchema).optional(),
  /** Дедуп напоминаний: id события/задачи → момент последнего напоминания (повтор ≥20 ч, вычистка >7 дней). */
  remindersNotified: z.record(z.string().max(80), z.number().int()).optional()
});
export type CalendarBlock = z.infer<typeof calendarBlockSchema>;


/* ---------------------------------------------------------------- Биллинг (этап 31) */

/** Реквизиты биллинга (этап 31): карта получателя для ручной оплаты счетов (перевод по номеру карты).
    Номер хранится только в secrets.json; страница оплаты /pay/<id> показывает его как реквизит перевода. */
export const billingBlockSchema = z.object({
  /** Номер карты получателя: 13–19 цифр, проверяется алгоритмом Луна при сохранении. */
  cardNumber: z.string().min(13).max(25),
  /** Имя владельца для страницы оплаты («ООО Ромашка», «Иван И.»). */
  cardHolder: z.string().max(120).optional(),
  /** Публичный базовый адрес приложения для QR (https://…); пусто — собирается из заголовков запроса. */
  publicBaseUrl: z.string().max(300).optional(),
  updatedAt: z.number().int().positive()
});
export type BillingBlock = z.infer<typeof billingBlockSchema>;

/* --------------------------------- Онлайн-оплата счетов (Волна 4, Шаг 15) */

/**
 * Подключение внешнего платёжного провайдера (Волна 4, Шаг 15): ЮKassa (карты, СБП).
 * shopId и secretKey хранятся ТОЛЬКО в файле секретов воркспейса
 * .data/secrets-ws/<workspaceId>.json (весь файл шифруется AES-256-GCM) — вне снимка,
 * экспорта и клиента; в браузер уходят только маски. Оплата — редирект на подтверждение
 * ЮKassa со страницы /pay/<токен>; приём результата — вебхук
 * POST /api/hook/payments/<workspaceId> (без подписи в теле — честная проверка повторным
 * запросом платежа в API ЮKassa перед сменой статуса).
 */
export const paymentsBlockSchema = z.object({
  /** Провайдер онлайн-оплаты; пока один — ЮKassa (расширение — новым значением enum). */
  provider: z.enum(["yookassa"]),
  /** Идентификатор магазина в ЮKassa (число-строка, «123456»). */
  shopId: z.string().min(1).max(60),
  /** Секретный ключ магазина ЮKassa (live/test); хранится только в зашифрованном файле секретов. */
  secretKey: z.string().min(8).max(200),
  /** Записи нет — приём платежей включён; явное false — временно выключен (реквизиты сохранены). */
  enabled: z.boolean().optional(),
  /** Последняя ошибка обращения к API провайдера — показывается в «Счетах клиентам». */
  lastError: notifyErrorSchema.optional(),
  updatedAt: z.number().int().positive()
});
export type PaymentsBlock = z.infer<typeof paymentsBlockSchema>;

/* ---------------------------------------------------------------- Отчёты (этап 25) */

/** Блок периодических отчётов на email (этап 25); блока нет — отчёты выключены (intervalHours 0). */
export const reportsBlockSchema = z.object({
  /** Интервал отправки в часах: 0 — выключено, 24 — ежедневно, 168 — еженедельно. */
  intervalHours: z.union([z.literal(0), z.literal(24), z.literal(168)]).default(0),
  /** Момент последней успешной отправки (мс). */
  lastSentAt: z.number().int().optional(),
  /** Последняя ошибка отправки (SMTP не настроен / сервер отказал) — в «Аналитике». */
  lastError: notifyErrorSchema.optional()
});
export type ReportsBlock = z.infer<typeof reportsBlockSchema>;

/* ---------------------------------------------------------------- Вебхуки и экспорт (этап 34) */

/** Входящий вебхук (этап 34): endpoint POST /api/hook/<id> с секретом в заголовке.
    Секрет хранится в secrets.json (вне снимка и экспорта); в браузер — только маска. */
export const inboundHookSchema = z.object({
  id: z.string().min(1).max(60),
  /** Человекочитаемое имя («Заявки с лендинга»). */
  name: z.string().min(1).max(120),
  /** Секрет проверки запросов (заголовок X-Webhook-Secret); показывается целиком один раз при создании. */
  secret: z.string().min(16).max(120),
  /** Записи нет — вебхук включён. */
  enabled: z.boolean().optional(),
  createdAt: z.number().int().positive(),
  lastReceivedAt: z.number().int().optional(),
  /** HTTP-код последнего ответа (200/400/401/409/413). */
  lastStatus: z.number().int().optional(),
  lastError: notifyErrorSchema.optional()
});
export type InboundHook = z.infer<typeof inboundHookSchema>;

/** Блок входящих вебхуков (этап 34); блока нет — вебхуков нет. */
export const hooksBlockSchema = z.object({
  hooks: z.array(inboundHookSchema).max(10).default([])
});
export type HooksBlock = z.infer<typeof hooksBlockSchema>;

/** Выгрузка лидов наружу (этап 34): generic webhook-приёмник (URL задаёт пользователь),
    POST JSON {sentAt, count, leads:[…]} c заголовком X-Export-Secret. Расписание — тикер по образцу отчётов этапа 25. */
export const outboundBlockSchema = z.object({
  /** URL приёмника (https://… или http://127.0.0.1:… для проверки). */
  url: z.string().min(8).max(500),
  /** Секрет в заголовок X-Export-Secret; пусто — заголовок не отправляется. */
  secret: z.string().max(120).optional(),
  /** Интервал выгрузки в часах: 0 — выключено (только «Отправить сейчас»), 24 — ежедневно, 168 — еженедельно. */
  intervalHours: z.union([z.literal(0), z.literal(24), z.literal(168)]).default(0),
  lastSentAt: z.number().int().optional(),
  /** Сколько лидов ушло в последней выгрузке. */
  lastCount: z.number().int().min(0).optional(),
  lastError: notifyErrorSchema.optional(),
  updatedAt: z.number().int().positive()
});
export type OutboundBlock = z.infer<typeof outboundBlockSchema>;

/** Содержимое файла секретов: ключи не попадают в снимок, экспорт данных и клиент. */
const secretReferenceBindingSchema = z.object({
  provider: z.enum(["imap","telegram"]),
  accountId: z.string().min(1).max(60),
  keyVersion: z.number().int().min(1)
});

export const credentialsFileSchema = z.object({
  version: z.literal(1),
  /** Non-secret reference metadata; credential values remain in the encrypted Workspace file. */
  secretReferenceBindings: z.record(z.string().uuid(),secretReferenceBindingSchema).optional(),
  credentials: z.record(z.string().max(40), z.object({
    /** Только ключи, определённые адаптером этой интеграции (проверяется маршрутом при записи). */
    fields: z.record(z.string().max(100), z.string().max(2000)),
    updatedAt: z.number().int()
  })),
  /** Незавершённые входы через OAuth (этап 11): по интеграции — одноразовый state. */
  pending: z.record(z.string().max(40), oauthPendingSchema).optional(),
  /** Курсоры инкрементальной синхронизации (этап 12): по интеграции — момент последнего успешного полного прогона. */
  syncCursor: z.record(z.string().max(40), syncCursorSchema).optional(),
  /** Тумблер авто-синхронизации (этап 14): по интеграции — включена ли автосинхронизация (записи нет — включена). */
  autoSync: z.record(z.string().max(40), autoSyncStateSchema).optional(),
  /** Защита API (этап 15): PIN-хэш и активные сессии; блока нет — PIN не задан, API открыт. */
  auth: authBlockSchema.optional(),
  /** LLM-провайдер AI-сотрудников (этап 16): ключ вне снимка, экспорта и клиента; блока нет — демо-ответы. */
  ai: aiBlockSchema.optional(),
  /** Мульти-провайдерный шлюз (Промпт 2.1): профили провайдеров, fallback, квоты — в секретах воркспейса. */
  aiGateway: aiGatewaySchema.optional(),
  /** Уведомления (этап 20): SMTP, тумблеры событий и последняя ошибка отправки. */
  notifications: notificationsBlockSchema.optional(),
  /** Почтовый канал (этап 21): учётные записи IMAP/SMTP, интервал опроса, курсоры папок. */
  mail: mailBlockSchema.optional(),
  /** Telegram-канал (этап 22): боты (токены — только маской), интервал опроса, флаги AI, курсоры. */
  telegram: telegramBlockSchema.optional(),
  /** Маршрутизация входящих на AI-сотрудников (Волна 1, Шаг 2): правила + агент по умолчанию. */
  routing: routingBlockSchema.optional(),
  /** Веб-поиск (Волна 1, Шаг 4): поисковый провайдер, ключ, число результатов. */
  webSearch: webSearchBlockSchema.optional(),
  /** STT-шлюз (Волна 5, Шаг 18): распознавание голосовых (whisper/yandex) — ключ в секретах воркспейса. */
  stt: sttBlockSchema.optional(),
  /** CRM-шлюз (Волна 5, Шаг 19): AmoCRM / Bitrix24 (вебхук/токен, режим) — секреты воркспейса. */
  crm: crmBlockSchema.optional(),
  /** Канал ВКонтакте (Волна 5, Шаг 20): Callback API сообщества (токен/секрет/подтверждение) — секреты воркспейса. */
  vk: vkBlockSchema.optional(),
  /** Канал Авито Мессенджер (Волна 5, Шаг 21): OAuth2 client_credentials + Messenger API v3 — секреты воркспейса. */
  avito: avitoBlockSchema.optional(),
  /** Веб-виджет сайта (Волна 2, Шаг 5): токен, приветствие, акцент, позиция, домены. */
  widget: widgetBlockSchema.optional(),
  /** Агрегаторы мессенджеров (Волна 2, Шаг 6): каналы WhatsApp/VK/Max (Wazzup24/Green-API/Salebot). */
  messenger: messengerBlockSchema.optional(),
  /** Потребление и лимиты тарифа (Волна 2, Шаг 8): порог предупреждения, политика 100%. */
  usage: usageBlockSchema.optional(),
  /** CSAT (Волна 3, Шаг 9): заявки на оценку качества закрытых диалогов, токены /rate/<token>. */
  csat: csatBlockSchema.optional(),
  /** Шина событий (этап 23): тумблеры доставки по кодам, webhook-адреса, дедуп task.due. */
  events: eventsBlockSchema.optional(),
  /** Календарный канал (этап 24): CalDAV-аккаунты, интервал синка, итоги/ошибки, дедуп напоминаний. */
  calendar: calendarBlockSchema.optional(),
  /** Периодические отчёты на email (этап 25): интервал, последняя отправка/ошибка. */
  reports: reportsBlockSchema.optional(),
  /** Входящие вебхуки (этап 34): endpoints с секретами, статусы последних запросов. */
  hooks: hooksBlockSchema.optional(),
  /** Выгрузка лидов наружу (этап 34): приёмник, расписание, последний итог. */
  outbound: outboundBlockSchema.optional(),
  /** Биллинг (этап 31): карта владельца для ручной оплаты счетов — вне снимка, в браузер только маска. */
  billing: billingBlockSchema.optional(),
  /** Онлайн-оплата счетов (Волна 4, Шаг 15): ЮKassa shopId/secretKey в секретах воркспейса. */
  payments: paymentsBlockSchema.optional()
});
export type CredentialsFile = z.infer<typeof credentialsFileSchema>;

/**
 * Интерфейс адаптера внешнего сервиса. fetchImpl по умолчанию — глобальный fetch;
 * в unit-тестах подставляется заглушка, поэтому адаптеры проверяются без сети.
 */
export interface IntegrationAdapter {
  readonly id: string;
  readonly fields: readonly IntegrationFieldDef[];
  check(creds: Record<string, string>, fetchImpl?: typeof fetch): Promise<IntegrationRunOutcome>;
  /**
   * Синхронизация: доступность сервиса, а с этапа 9 — и выборка лидов (leads, если адаптер переносит данные).
   * Этап 12: cursorAt (мс с эпохи) — курсор последнего успешного полного прогона; адаптер, поддерживающий
   * инкремент, фильтрует внешние записи «обновлённые с этого момента», пагинирует выборку до потолка
   * прогона и помечает обрезку флагом truncated. Источники без инкремента (webhook, демо) курсор игнорируют.
   */
  sync(creds: Record<string, string>, fetchImpl?: typeof fetch, cursorAt?: number): Promise<SyncResult>;
}

/** Итог «до сети»: некорректная конфигурация адаптера (нет ключей, битый формат адреса). */
export function configError(detail: string): IntegrationRunOutcome {
  return { ok: false, detail, status: null };
}

/** Итог сетевой ошибки (DNS, отказ соединения, таймаут). Сообщение сервера обрезается. */
export function netError(e: unknown): IntegrationRunOutcome {
  return { ok: false, detail: `Сеть недоступна или таймаут: ${e instanceof Error ? e.message.slice(0, 200) : "ошибка запроса"}`, status: null };
}
