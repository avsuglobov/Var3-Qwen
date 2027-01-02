import fs from "node:fs";
import path from "node:path";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { aiGatewaySchema, credentialsFileSchema, type AiBlock, type AiGateway, type AuthBlock, type CalendarBlock, type CsatBlock, type CredentialsFile, type EventsBlock, type MailAccount, type MailBlock, type MessengerBlock, type NotificationsBlock, type ReportsBlock, type RoutingBlock, type AvitoBlock, type CrmBlock, type SttBlock, type VkBlock, type TelegramBot, type TelegramBlock, type UsageBlock, type WebSearchBlock, type WidgetBlock, csatBlockSchema, messengerBlockSchema, usageBlockSchema, widgetBlockSchema } from "@/lib/integrations/types";
import { decryptValue, ENC_PREFIX, ensureMasterKeyPolicy, loadMasterKey } from "@/lib/server/crypto";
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

/* ------------------------------------------------------------------ шифрование на диске
   (Промпт 1.1, Шаг 2/3): файлы секретов — общий secrets.json и все secrets-ws/<id>.json —
   шифруются ЦЕЛИКОМ AES-256-GCM (node:crypto): случайный 12-байтный IV на каждую запись,
   тег аутентичности 16 байт, ключ — AIWS_MASTER_KEY (32 байта hex/base64) или файл
   .data/master.key (lib/server/crypto.ts). На диске — JSON-конверт с явным заголовком
   { "encrypted": true, "v": 1, "iv", "tag", "data" }: отличается от открытого JSON одним
   взглядом, версия даёт пространство для будущих ротаций формата. Чтение принимает все три
   вида: новый конверт, legacy-строку «enc:v1:iv:tag:data» (R4B) и открытый JSON — открытые
   и legacy-файлы переводятся в конверт при первой же записи (автомиграция, migrateSecretsFiles).
   GCM с неверным ключом не «расшифровывает мусор» — бросается понятная ошибка. */

const ENVELOPE_VERSION = 1;
/** AAD конверта: шифротекст привязан к назначению, а не к пути файла (файлы переезжают при DR). */
const ENVELOPE_AAD = "aiws-secrets-file-v1";

interface EncryptedEnvelope {
  encrypted: true;
  v: number;
  iv: string;
  tag: string;
  data: string;
}

/** Распознаёт новый конверт {encrypted:true, v:1, iv, tag, data} в сырном тексте файла. */
export function isEncryptedEnvelope(raw: string): boolean {
  try {
    const parsed = JSON.parse(raw) as Partial<EncryptedEnvelope> | null;
    return (
      parsed?.encrypted === true &&
      parsed.v === ENVELOPE_VERSION &&
      typeof parsed.iv === "string" &&
      typeof parsed.tag === "string" &&
      typeof parsed.data === "string"
    );
  } catch {
    return false;
  }
}

/** Шифрует содержимое файла секретов в JSON-конверт (AES-256-GCM, IV 12 байт, AAD). */
function encryptSecretsText(plain: string): string {
  const key = loadMasterKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(ENVELOPE_AAD, "utf8"));
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const envelope: EncryptedEnvelope = {
    encrypted: true,
    v: ENVELOPE_VERSION,
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
    data: data.toString("base64")
  };
  return JSON.stringify(envelope);
}

/**
 * Расшифровывает сырный текст файла секретов: новый конверт, legacy «enc:v1:…», открытый
 * JSON (возвращается как есть — миграция произойдёт при следующей записи). Неверный ключ
 * или чужой конверт — понятная ошибка (файл не молча превращается в пустоту).
 */
export function decryptSecretsText(raw: string): string {
  if (isEncryptedEnvelope(raw)) {
    const env = JSON.parse(raw) as EncryptedEnvelope;
    const key = loadMasterKey();
    try {
      const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(env.iv, "base64"));
      decipher.setAAD(Buffer.from(ENVELOPE_AAD, "utf8"));
      decipher.setAuthTag(Buffer.from(env.tag, "base64"));
      return Buffer.concat([decipher.update(Buffer.from(env.data, "base64")), decipher.final()]).toString("utf8");
    } catch {
      throw new Error("Не удалось расшифровать файл секретов — мастер-ключ не подходит (проверьте AIWS_MASTER_KEY / master.key)");
    }
  }
  if (raw.startsWith(ENC_PREFIX)) return decryptValue(raw);
  return raw;
}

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
 * Читает файл секретов с диска: конверт/legacy расшифровываются, открытый JSON — как есть.
 * Файла нет — null; файл бит (невалидный JSON) — null (валидация отбросит мусор); ошибка
 * расшифровки (чужой AIWS_MASTER_KEY) — БРОСАЕТСЯ: молча «потерять» секреты из-за опечатки
 * в ключе опаснее, чем упасть с понятным сообщением.
 */
function readSecretsText(file: string): string | null {
  let raw: string;
  try {
    raw = fs.readFileSync(file, "utf8");
  } catch {
    return null; // файла нет (или недоступен) — «секреты ещё не задавались»
  }
  try {
    return decryptSecretsText(raw);
  } catch (e) {
    if (isEncryptedEnvelope(raw) || raw.startsWith(ENC_PREFIX)) throw e; // чужой ключ — наверх
    return null; // не шифротекст, а битый/чужой файл — ведём себя как раньше
  }
}

function parseSecretsText(text: string): CredentialsFile | null {
  try {
    const parsedFile = credentialsFileSchema.safeParse(JSON.parse(text));
    return parsedFile.success ? parsedFile.data : null;
  } catch {
    return null;
  }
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
    const text = readSecretsText(file);
    return text === null ? null : parseSecretsText(text);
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
/**
 * Reads one named Workspace secret file directly for the trusted TXCORE vault adapter.
 * Unlike readCredentials(), this never falls back to the default/global secrets file.
 */
export function readWorkspaceCredentialsForVault(workspaceId: string): CredentialsFile {
  if (!/^[A-Za-z0-9-]{1,64}$/.test(workspaceId) || workspaceId === DEFAULT_WORKSPACE_ID) {
    throw new Error("A named W-3 Workspace is required for vault access");
  }
  const text = readSecretsText(wsSecretsPath(workspaceId));
  if (text === null) return {version:1,credentials:{}};
  const parsed = parseSecretsText(text);
  if (!parsed) throw new Error("Workspace secret file is invalid; vault access denied");
  const workspaceFile: CredentialsFile = {...parsed};
  delete workspaceFile.auth;
  return workspaceFile;
}

/**
 * Provisioning-only full Workspace secret-file writer. Never accepts the default/global
 * Workspace and never writes the global auth block into a tenant file.
 */
export function writeWorkspaceCredentialsForVault(workspaceId: string, file: CredentialsFile): void {
  if (!/^[A-Za-z0-9-]{1,64}$/.test(workspaceId) || workspaceId === DEFAULT_WORKSPACE_ID) {
    throw new Error("A named W-3 Workspace is required for vault provisioning");
  }
  const workspaceFile: CredentialsFile = {...file};
  delete workspaceFile.auth;
  writeSecretsFile(wsSecretsPath(workspaceId),workspaceFile);
}

/**
 * Provisioning-only metadata update. The binding is stored inside the already encrypted
 * Workspace secrets file; no credential value is copied into TC JSONB or audit records.
 */
export function writeWorkspaceSecretReferenceBinding(input: {
  workspaceId: string;
  provider: "imap" | "telegram";
  accountId: string;
  secretReferenceId: string;
  keyVersion: number;
}): void {
  if (!/^[A-Za-z0-9-]{1,64}$/.test(input.workspaceId) || input.workspaceId === DEFAULT_WORKSPACE_ID ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.secretReferenceId) ||
      !Number.isSafeInteger(input.keyVersion) || input.keyVersion < 1 ||
      !/^[A-Za-z0-9][A-Za-z0-9._:@/-]{0,59}$/.test(input.accountId)) {
    throw new Error("Invalid Workspace secret-reference binding");
  }
  const file = readWorkspaceCredentialsForVault(input.workspaceId);
  const accountExists = input.provider === "imap"
    ? Boolean(file.mail?.accounts.some((account) => account.id === input.accountId))
    : Boolean(file.telegram?.bots.some((bot) => bot.id === input.accountId));
  if (!accountExists) throw new Error("Secret-reference binding does not match an existing provider account");
  const bindings = {...(file.secretReferenceBindings ?? {})};
  for (const [id,binding] of Object.entries(bindings)) {
    if (binding.provider === input.provider && binding.accountId === input.accountId) delete bindings[id];
  }
  bindings[input.secretReferenceId] = {
    provider:input.provider,accountId:input.accountId,keyVersion:input.keyVersion
  };
  writeSecretsFile(wsSecretsPath(input.workspaceId),{...file,secretReferenceBindings:bindings});
}

/** Trusted server-only lookup. Callers must consume the result only inside a vault callback. */
export function readWorkspaceSecretForReference(
  workspaceId: string,
  secretReferenceId: string,
  provider: "imap" | "telegram",
  keyVersion: number,
  accountKey: string
): MailAccount | TelegramBot {
  const file = readWorkspaceCredentialsForVault(workspaceId);
  const binding = file.secretReferenceBindings?.[secretReferenceId];
  if (!binding || binding.provider !== provider || binding.keyVersion !== keyVersion ||
      binding.accountId !== accountKey) {
    throw new Error("Workspace vault reference is absent, rotated or bound to another provider");
  }
  if (provider === "imap") {
    const account = file.mail?.accounts.find((item) => item.id === binding.accountId);
    if (!account) throw new Error("Workspace IMAP account for vault reference is missing");
    return account;
  }
  const bot = file.telegram?.bots.find((item) => item.id === binding.accountId);
  if (!bot) throw new Error("Workspace Telegram bot for vault reference is missing");
  return bot;
}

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
  const text = readSecretsText(secretsPath());
  if (text === null) return { version: 1, credentials: {} };
  return parseSecretsText(text) ?? { version: 1, credentials: {} };
}

/** Атомарная запись текста с правами 0600 (tmp + rename): одна механика для записи и миграции. */
function atomicWriteSecrets(target: string, text: string): void {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const tmp = `${target}.tmp`;
  fs.writeFileSync(tmp, text, { mode: 0o600 });
  fs.renameSync(tmp, target);
}

/** Пишет один файл секретов (шифрование, права 0600, tmp + rename). */
function writeSecretsFile(target: string, file: CredentialsFile): void {
  // Промпт 1.1 (Шаг 2/3): политика мастер-ключа — prod-предупреждение один раз,
  // AIWS_REQUIRE_MASTER_KEY=1 блокирует запись секретов без заданного AIWS_MASTER_KEY.
  ensureMasterKeyPolicy();
  let text: string;
  try {
    text = encryptSecretsText(JSON.stringify(file));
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
  atomicWriteSecrets(target, text);
}

/** Идентификаторы workspace, у которых есть файл секретов (.data/secrets-ws/<id>.json). */
export function listWsSecretsIds(): string[] {
  const dir = path.join(process.env.AIWS_DATA_DIR ?? path.join(process.cwd(), ".data"), WS_SECRETS_DIR);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => f.slice(0, -".json".length));
}

/**
 * Автомиграция открытых (и legacy «enc:v1:…») файлов секретов в конверт {encrypted:true,v:1}:
 * общий secrets.json и все secrets-ws/<id>.json. Вызывается автоматически при каждой записи
 * (writeSecretsFile шифрует всегда, когда ключ доступен) — эта функция для явного прогона
 * после задания AIWS_MASTER_KEY на уже работающей установке. Битые/чужие-ключ файлы не трогает.
 * Возвращает список мигрированных файлов.
 */
export function migrateSecretsFiles(): string[] {
  ensureMasterKeyPolicy();
  const migrated: string[] = [];
  const targets = [secretsPath(), ...listWsSecretsIds().map(wsSecretsPath)];
  for (const target of targets) {
    let raw: string;
    try {
      raw = fs.readFileSync(target, "utf8");
    } catch {
      continue; // файла нет — мигрировать нечего
    }
    if (isEncryptedEnvelope(raw)) continue; // уже в новом формате
    try {
      const plain = decryptSecretsText(raw);
      JSON.parse(plain); // мигрируем только валидный JSON
      atomicWriteSecrets(target, encryptSecretsText(plain));
      migrated.push(target);
    } catch {
      /* битый файл или шифротекст чужого ключа — оставляем как есть */
    }
  }
  return migrated;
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
  // Authentication state is installation-global, never Workspace-scoped.
  return readCredentialsGlobal().auth ?? null;
}

/**
 * Блок настроек LLM-провайдера (этап 16); null — провайдер не настроен, маршруты /api/ai/*
 * отвечают scripted-fallback с пометкой «демо-ответ». Ключ никогда не уходит в браузер целиком.
 */
export function readAiBlock(): AiBlock | null {
  return readCredentials().ai ?? null;
}

/**
 * Блок мульти-провайдерного шлюза воркспейса (Промпт 2.1); null — шлюз не настроен,
 * используется legacy-блок ai. В контексте арендатора читается из
 * .data/secrets-ws/<workspaceId>.json (workspace-блок readCredentials), API-ключи —
 * только в зашифрованном файле, в браузер уходят маски maskSecret().
 */
export function readAiGatewayBlock(): AiGateway | null {
  return readCredentials().aiGateway ?? null;
}

/**
 * Атомарно сохраняет блок шлюза воркспейса (маршрут PUT /api/ai/config). Валидация схемой
 * ДО записи обязательна: чтение секретов отбрасывает файл целиком при невалидном JSON,
 * поэтому «травить» хранилище некорректным блоком нельзя (лимиты, профили, протоколы).
 */
export function writeAiGatewayBlock(gateway: AiGateway): void {
  const parsed = aiGatewaySchema.safeParse(gateway);
  if (!parsed.success) {
    throw new Error(`aiGateway: конфигурация не прошла валидацию (${parsed.error.issues[0]?.path.join(".") ?? "структура"})`);
  }
  const file = readCredentials();
  file.aiGateway = parsed.data;
  writeCredentials(file);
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
  // Session and account records belong to the installation-global secrets.json.
  // Do not let a request Workspace ALS context create a synthetic secrets-ws file.
  const file = readCredentialsGlobal();
  file.auth = auth;
  writeSecretsFile(secretsPath(), file);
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
 * Блок STT-шлюза (Волна 5, Шаг 18): провайдер распознавания голосовых (whisper/yandex),
 * API-ключ, baseUrl/model/folderId. Ключи — в зашифрованных секретах воркспейса
 * (.data/secrets-ws/<workspaceId>.json, AES-256-GCM); блока нет — голосовые идут медиа
 * без распознавания (честно, текст не выдумывается).
 */
export function readSttBlock(): SttBlock | null {
  return readCredentials().stt ?? null;
}

/** Атомарно сохраняет блок STT целиком (маршрут PUT /api/ai/config { stt: … }, только admin). */
export function writeSttBlock(stt: SttBlock): void {
  const file = readCredentials();
  file.stt = stt;
  writeCredentials(file);
}

/**
 * Блок CRM-шлюза (Волна 5, Шаг 19): провайдер (bitrix24/amocrm), вебхук/токен, домен,
 * воронка/стадия по умолчанию и режим срабатывания. Ключи — в зашифрованных секретах
 * воркспейса (.data/secrets-ws/<workspaceId>.json, AES-256-GCM); блока нет — синхронизация
 * с CRM выключена (кнопка «Отправить в CRM» отвечает честной подсказкой о настройке).
 */
export function readCrmBlock(): CrmBlock | null {
  return readCredentials().crm ?? null;
}

/** Атомарно сохраняет блок CRM целиком (маршрут PUT /api/crm/config, только admin). */
export function writeCrmBlock(crm: CrmBlock): void {
  const file = readCredentials();
  file.crm = crm;
  writeCredentials(file);
}

/**
 * Блок канала ВКонтакте (Волна 5, Шаг 20): сообщество, токен, строка подтверждения,
 * секретный ключ Callback API, версия API, кэш имён и дедуп событий. Ключи — в зашифрованных
 * секретах воркспейса; блока нет — канал ВК не подключён (вебхук отвечает честной ошибкой).
 */
export function readVkBlock(): VkBlock | null {
  return readCredentials().vk ?? null;
}

/** Атомарно сохраняет блок VK целиком (маршрут PUT /api/vk/config, только admin). */
export function writeVkBlock(vk: VkBlock): void {
  const file = readCredentials();
  file.vk = vk;
  writeCredentials(file);
}

/**
 * Блок канала Авито (Волна 5, Шаг 21): clientId/clientSecret, user_id профиля, флаг вебхука,
 * кэш OAuth2-токена и дедуп сообщений. Ключи — в зашифрованных секретах воркспейса;
 * блока нет — канал Авито не подключён (вебхук отвечает честной ошибкой).
 */
export function readAvitoBlock(): AvitoBlock | null {
  return readCredentials().avito ?? null;
}

/** Атомарно сохраняет блок Avito целиком (маршрут PUT /api/avito/config, только admin). */
export function writeAvitoBlock(avito: AvitoBlock): void {
  const file = readCredentials();
  file.avito = avito;
  writeCredentials(file);
}

/**
 * Блок маршрутизации входящих (Волна 1, Шаг 2): правила «канал/адрес/вебхук + ключевые слова →
 * AI-сотрудник» и сотрудник по умолчанию. Блока нет — маршрутизация не настроена: входящие
 * уходят дефолтному сотруднику (ag-sales / первый в списке), как до Волны 1.
 */
export function readRoutingBlock(): RoutingBlock | null {
  return readCredentials().routing ?? null;
}

/** Атомарно сохраняет блок маршрутизации целиком (маршрут /api/routing/rules, вкладка «Каналы»). */
export function writeRoutingBlock(routing: RoutingBlock): void {
  const file = readCredentials();
  file.routing = routing;
  writeCredentials(file);
}

/**
 * Блок веб-поиска (Волна 1, Шаг 4): поисковый провайдер (Serper/Tavily/DuckDuckGo), API-ключ,
 * число результатов. Блока нет — веб-поиск не настроен: включённый у сотрудника тумблер даёт
 * честную ошибку с подсказкой, а не поиск без провайдера.
 */
export function readWebSearchBlock(): WebSearchBlock | null {
  return readCredentials().webSearch ?? null;
}

/** Атомарно сохраняет блок веб-поиска целиком (PUT /api/ai/config, поле webSearch). */
export function writeWebSearchBlock(webSearch: WebSearchBlock): void {
  const file = readCredentials();
  file.webSearch = webSearch;
  writeCredentials(file);
}

/**
 * Блок веб-виджета (Волна 2, Шаг 5): токен /widget/<token>, приветствие, акцент, позиция,
 * разрешённые домены. Блока нет — виджет не создан: публичные маршруты дают честный 404.
 */
export function readWidgetBlock(): WidgetBlock | null {
  return readCredentials().widget ?? null;
}

/** Атомарно сохраняет блок веб-виджета целиком (маршрут /api/widget/config, «Интеграции»). */
export function writeWidgetBlock(widget: WidgetBlock): void {
  const parsed = widgetBlockSchema.safeParse(widget);
  if (!parsed.success) {
    throw new Error(`widget: конфигурация не прошла валидацию (${parsed.error.issues[0]?.path.join(".") ?? "структура"})`);
  }
  const file = readCredentials();
  file.widget = parsed.data;
  writeCredentials(file);
}

/**
 * Блок агрегаторов мессенджеров (Волна 2, Шаг 6): каналы WhatsApp/VK/Max через Wazzup24 /
 * Green-API / Salebot — API-ключи и ID каналов в зашифрованных секретах воркспейса.
 * Блока нет — канал не настроен: вебхуки дают честный 404, исходящих отправок нет.
 */
export function readMessengerBlock(): MessengerBlock | null {
  return readCredentials().messenger ?? null;
}

/** Атомарно сохраняет блок мессенджеров целиком (маршрут /api/messenger/config, «Интеграции»). */
export function writeMessengerBlock(messenger: MessengerBlock): void {
  const parsed = messengerBlockSchema.safeParse(messenger);
  if (!parsed.success) {
    throw new Error(`messenger: конфигурация не прошла валидацию (${parsed.error.issues[0]?.path.join(".") ?? "структура"})`);
  }
  const file = readCredentials();
  file.messenger = parsed.data;
  writeCredentials(file);
}

/**
 * Блок потребления (Волна 2, Шаг 8): порог предупреждения и политика при 100% лимита тарифа,
 * дедуп уведомлений. Блока нет — дефолты (80%, handoff) из схемы.
 */
export function readUsageBlock(): UsageBlock | null {
  return readCredentials().usage ?? null;
}

/** Атомарно сохраняет блок потребления целиком (маршрут /api/billing/usage, «Тариф и данные»). */
export function writeUsageBlock(usage: UsageBlock): void {
  const parsed = usageBlockSchema.safeParse(usage);
  if (!parsed.success) {
    throw new Error(`usage: конфигурация не прошла валидацию (${parsed.error.issues[0]?.path.join(".") ?? "структура"})`);
  }
  const file = readCredentials();
  file.usage = parsed.data;
  writeCredentials(file);
}

/**
 * Блок CSAT (Волна 3, Шаг 9): заявки на оценку качества закрытых диалогов — токен
 * /rate/<token>, оценка (1..5), комментарий. Блока нет — заявок ещё не было.
 */
export function readCsatBlock(): CsatBlock | null {
  return readCredentials().csat ?? null;
}

/** Атомарно сохраняет блок CSAT целиком (lib/server/csat.ts — создание заявки и оценка). */
export function writeCsatBlock(csat: CsatBlock): void {
  const parsed = csatBlockSchema.safeParse(csat);
  if (!parsed.success) {
    throw new Error(`csat: конфигурация не прошла валидацию (${parsed.error.issues[0]?.path.join(".") ?? "структура"})`);
  }
  const file = readCredentials();
  file.csat = parsed.data;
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
