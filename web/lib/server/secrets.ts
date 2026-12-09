import fs from "node:fs";
import path from "node:path";
import { credentialsFileSchema, type AiBlock, type AuthBlock, type CalendarBlock, type CredentialsFile, type EventsBlock, type MailBlock, type NotificationsBlock, type ReportsBlock, type TelegramBlock } from "@/lib/integrations/types";
import { decryptValue, encryptValue, ENC_PREFIX } from "@/lib/server/crypto";
import { DEFAULT_WORKSPACE_ID, currentWorkspaceId } from "@/lib/server/workspaces/context";

/**
 * Хранилище ключей внешних сервисов (этап 8): файл `.data/secrets.json` рядом со снимком,
 * но вне его — ключи не попадают в экспорт данных, в снимок и в клиент. Запись атомарная
 * (tmp + rename, права 0600); чтение — каждый раз с диска без кеша: e2e удаляет файл между
 * шагами, а dev-сервер переживает ручные правки. Этап 12: рядом с ключами лежат курсоры
 * инкрементальной синхронизации — момент последнего успешного полного прогона по интеграции.
 * R4B (пункт 1.5): файл шифруется ЦЕЛИКОМ AES-256-GCM (lib/server/crypto.ts) — на диске
 * строка «enc:v1:…». Чтение принимает и плоский JSON (обратная совместимость, миграция
 * при следующей записи); если мастер-ключ недоступен — в production ошибка, в dev
 * предупреждение один раз и запись открытым текстом.
 *
 * Мультитенантность (Промпт 1.1): в контексте именованного workspace все блоки, КРОМЕ auth
 * (пользователи/сессии/audit — глобальные), читаются и пишутся в отдельный файл
 * `.data/secrets-ws/<workspaceId>.json` — LLM-ключи, Telegram-боты, IMAP/SMTP, ключи
 * интеграций, календари, отчёты, вебхуки и т.д. изолированы по арендаторам; наследования
 * секретов default-workspace нет — новый workspace начинает с пустого набора.
 */

const SECRETS_FILE = "secrets.json";
const WS_SECRETS_DIR = "secrets-ws";

/** Предупреждение «пишем открытым текстом» — один раз за жизнь процесса (dev-режим). */
let plainTextWarned = false;

export function secretsPath(): string {
  return path.join(process.env.AIWS_DATA_DIR ?? path.join(process.cwd(), ".data"), SECRETS_FILE);
}

/** Путь к файлу секретов workspace (арендатора); default/global — общий secrets.json. */
export function wsSecretsPath(workspaceId: string): string {
  return path.join(process.env.AIWS_DATA_DIR ?? path.join(process.cwd(), ".data"), WS_SECRETS_DIR, `${workspaceId}.json`);
}

/** Активный workspace-файл контекста; null — default/открытый режим (общий secrets.json). */
function activeWsSecretsPath(): string | null {
  const ws = currentWorkspaceId();
  return ws && ws !== DEFAULT_WORKSPACE_ID ? wsSecretsPath(ws) : null;
}

/**
 * Читает файл секретов: «enc:v1:…» — расшифровывается целиком, плоский JSON — парсится как
 * раньше (миграция на шифрование при следующей записи). Файла нет или он бит — пустой набор
 * (валидация отбрасывает мусор).
 *
 * В контексте именованного workspace: workspace-scoped блоки — из файла арендатора (без
 * наследования default), auth — из общего файла. В default-контексте — общий файл как раньше.
 */
export function readCredentials(): CredentialsFile {
  const read = (file: string): CredentialsFile | null => {
    try {
      const raw = fs.readFileSync(file, "utf8");
      const parsed: unknown = JSON.parse(raw.startsWith(ENC_PREFIX) ? decryptValue(raw) : raw);
      const parsedFile = credentialsFileSchema.safeParse(parsed);
      return parsedFile.success ? parsedFile.data : null;
    } catch {
      return null;
    }
  };
  const globalFile = read(secretsPath()) ?? { version: 1 as const, credentials: {} };
  const wsPath = activeWsSecretsPath();
  if (!wsPath) return globalFile;
  const wsFile = read(wsPath);
  if (!wsFile) return { version: 1 as const, credentials: {}, auth: globalFile.auth };
  // Результат: все workspace-блоки — арендатора, auth — глобальный (из общего файла).
  const wsScoped: CredentialsFile = { ...wsFile };
  delete wsScoped.auth;
  return { ...wsScoped, auth: globalFile.auth };
}

/**
 * Атомарно записывает файл секретов с правами 0600, шифруя содержимое целиком (AES-256-GCM).
 * Ключ недоступен: production — ошибка (секреты не пишутся открытым текстом), dev — один раз
 * console.warn и запись открытым текстом (миграция на шифрование произойдёт, когда ключ
 * появится: env AIWS_MASTER_KEY или созданный приложением master.key).
 *
 * В контексте именованного workspace запись разделяется: workspace-блоки — в файл арендатора
 * `.data/secrets-ws/<id>.json`, auth (пользователи/сессии) — в общий secrets.json. Блоки
 * default-workspace при этом не трогаются — перекрёстной записи арендаторов нет.
 */
export function writeCredentials(file: CredentialsFile): void {
  const wsPath = activeWsSecretsPath();
  if (wsPath) {
    const { auth, ...wsScoped } = file;
    const global = readCredentialsGlobal();
    if (auth !== undefined) writeSecretsFile(secretsPath(), { ...global, auth });
    // wsScoped — полный CredentialsFile без auth: все workspace-блоки арендатора.
    writeSecretsFile(wsPath, wsScoped);
    return;
  }
  writeSecretsFile(secretsPath(), file);
}

/** Читает общий файл секретов без workspace-слияния (auth — глобальный блок). */
function readCredentialsGlobal(): CredentialsFile {
  try {
    const raw = fs.readFileSync(secretsPath(), "utf8");
    const parsed: unknown = JSON.parse(raw.startsWith(ENC_PREFIX) ? decryptValue(raw) : raw);
    const file = credentialsFileSchema.safeParse(parsed);
    return file.success ? file.data : { version: 1, credentials: {} };
  } catch {
    return { version: 1, credentials: {} };
  }
}

/** Пишет один файл секретов (шифрование, права 0600, tmp + rename). */
function writeSecretsFile(target: string, file: CredentialsFile): void {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  let text: string;
  try {
    text = encryptValue(JSON.stringify(file));
  } catch (e) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        `Секреты не записаны: мастер-ключ недоступен (${e instanceof Error ? e.message : "неизвестная ошибка"}) — задайте AIWS_MASTER_KEY или обеспечьте запись ${target}`
      );
    }
    if (!plainTextWarned) {
      plainTextWarned = true;
      console.warn("[secrets] мастер-ключ недоступен — secrets.json пишется ОТКРЫТЫМ ТЕКСТОМ (dev-режим):", e instanceof Error ? e.message : e);
    }
    text = JSON.stringify(file);
  }
  const tmp = `${target}.tmp`;
  fs.writeFileSync(tmp, text, { mode: 0o600 });
  fs.renameSync(tmp, target);
}

/** Сохранённые поля интеграции; null — ключи ещё не задавались. */
export function credentialsOf(integrationId: string): { fields: Record<string, string>; updatedAt: number } | null {
  return readCredentials().credentials[integrationId] ?? null;
}

/** Сохраняет набор полей интеграции целиком (диалог «Ключи» отправляет все поля адаптера). */
export function saveCredentials(integrationId: string, fields: Record<string, string>): void {
  const file = readCredentials();
  file.credentials[integrationId] = { fields, updatedAt: Date.now() };
  writeCredentials(file);
}

/** Курсор синхронизации интеграции (мс с эпохи); null — успешного полного прогона ещё не было. */
export function syncCursorOf(integrationId: string): number | null {
  return readCredentials().syncCursor?.[integrationId]?.at ?? null;
}

/** Сохраняет курсор инкрементальной синхронизации — только после успешного полного прогона (этап 12). */
export function saveSyncCursor(integrationId: string, at: number): void {
  const file = readCredentials();
  file.syncCursor = { ...file.syncCursor, [integrationId]: { at } };
  writeCredentials(file);
}

/** Этап 14: включена ли авто-синхронизация интеграции; записи нет — включена (поведение этапа 13). */
export function autoSyncEnabledOf(integrationId: string): boolean {
  return readCredentials().autoSync?.[integrationId]?.enabled ?? true;
}

/** Сохраняет тумблер авто-синхронизации («Интеграции» → карточка, этап 14). */
export function saveAutoSync(integrationId: string, enabled: boolean): void {
  const file = readCredentials();
  file.autoSync = { ...file.autoSync, [integrationId]: { enabled } };
  writeCredentials(file);
}

/** Блок защиты API (этап 15); null — PIN ещё не задан, API открыт для первичной настройки. */
export function readAuthBlock(): AuthBlock | null {
  return readCredentials().auth ?? null;
}

/**
 * Блок настроек LLM-провайдера (этап 16); null — провайдер не настроен, маршруты /api/ai/*
 * отвечают scripted-fallback с пометкой «демо-ответ». Ключ никогда не уходит в браузер целиком.
 */
export function readAiBlock(): AiBlock | null {
  return readCredentials().ai ?? null;
}

/** Блок уведомлений (этап 20): SMTP-сервер, тумблеры событий, последняя ошибка отправки. */
export function readNotificationsBlock(): NotificationsBlock | null {
  return readCredentials().notifications ?? null;
}

/** Атомарно сохраняет блок уведомлений целиком (маршруты /api/notifications, движок событий). */
export function writeNotificationsBlock(notifications: NotificationsBlock): void {
  const file = readCredentials();
  file.notifications = notifications;
  writeCredentials(file);
}

/** Атомарно сохраняет блок защиты (PIN-хэш и сессии) в secrets.json. */
export function writeAuthBlock(auth: AuthBlock): void {
  const file = readCredentials();
  file.auth = auth;
  writeCredentials(file);
}

/**
 * Блок почтового канала (этап 21): учётные записи IMAP/SMTP, интервал опроса, курсоры папок.
 * Блока нет — канал не настроен: вкладка «Почта» пуста, опрос не выполняется.
 */
export function readMailBlock(): MailBlock | null {
  return readCredentials().mail ?? null;
}

/** Атомарно сохраняет блок почтового канала целиком (маршруты /api/mail/*, планировщик). */
export function writeMailBlock(mail: MailBlock): void {
  const file = readCredentials();
  file.mail = mail;
  writeCredentials(file);
}

/**
 * Блок Telegram-канала (этап 22): боты с токенами, интервал опроса, флаги AI, курсоры.
 * Блока нет — канал не настроен: вкладка «Telegram» пуста, опрос не выполняется.
 */
export function readTelegramBlock(): TelegramBlock | null {
  return readCredentials().telegram ?? null;
}

/** Атомарно сохраняет блок Telegram-канала целиком (маршруты /api/telegram/*, планировщик). */
export function writeTelegramBlock(telegram: TelegramBlock): void {
  const file = readCredentials();
  file.telegram = telegram;
  writeCredentials(file);
}

/**
 * Блок шины событий (этап 23): тумблеры доставки по кодам, webhook-адреса, дедуп task.due.
 * Блока нет — дефолты (колокольчик вкл для всех кодов, webhook выкл).
 */
export function readEventsBlock(): EventsBlock | null {
  return readCredentials().events ?? null;
}

/** Атомарно сохраняет блок шины событий (маршрут /api/events, шина, планировщик дедлайнов). */
export function writeEventsBlock(events: EventsBlock): void {
  const file = readCredentials();
  file.events = events;
  writeCredentials(file);
}

/**
 * Блок календарного канала (этап 24): CalDAV-аккаунты, интервал синка, итоги/ошибки,
 * дедуп напоминаний. Блока нет — канал не настроен: вкладка «Календарь» пуста, синк не идёт.
 */
export function readCalendarBlock(): CalendarBlock | null {
  return readCredentials().calendar ?? null;
}

/** Атомарно сохраняет блок календарного канала (маршруты /api/calendar/*, планировщики). */
export function writeCalendarBlock(calendar: CalendarBlock): void {
  const file = readCredentials();
  file.calendar = calendar;
  writeCredentials(file);
}

/**
 * Блок периодических отчётов (этап 25): интервал отправки, последняя успешная отправка,
 * последняя ошибка. Блока нет — отчёты выключены (intervalHours 0).
 */
export function readReportsBlock(): ReportsBlock | null {
  return readCredentials().reports ?? null;
}

/** Атомарно сохраняет блок отчётов (маршрут /api/reports/settings, планировщик отчётов). */
export function writeReportsBlock(reports: ReportsBlock): void {
  const file = readCredentials();
  file.reports = reports;
  writeCredentials(file);
}

/**
 * Маска для показа в браузере: короткие значения полностью закрываются, у длинных виден
 * только хвост. Полное значение с сервера не уходит никогда.
 */
export function maskSecret(value: string): string {
  if (value.length <= 8) return "••••";
  return `••••${value.slice(-4)}`;
}
