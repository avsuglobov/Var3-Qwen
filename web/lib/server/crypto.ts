import fs from "node:fs";
import path from "node:path";
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";

/**
 * Шифрование секретов (R4B, пункт 1.5): AES-256-GCM для secrets.json. Ключ — переменная
 * окружения AIWS_MASTER_KEY (hex-64 или base64, ровно 32 байта) либо файл
 * <dataDir>/master.key (создаётся при первом обращении: randomBytes(32), запись атомарно
 * tmp+rename с правами 0600). Ключ кэшируется в модуле: чтение с диска — один раз за жизнь
 * процесса; сброс — resetMasterKeyCache() (тесты и смена ключа в окружении).
 *
 * Формат шифротекста-строки: "enc:v1:<iv-base64>:<tag-base64>:<ciphertext-base64>".
 * decryptValue идемпотентен для незашифрованных строк (не начинается с "enc:v1:" —
 * возвращается как есть): так живут плоские secrets.json установок до миграции и e2e.
 * При расшифровке с чужим/повреждённым ключом GCM-аутентификация падает — бросается
 * понятная ошибка (файл не молча «расшифровывается» мусором).
 */

/** Префикс шифротекста: остальное — iv, тег аутентичности и данные в base64 через «:». */
export const ENC_PREFIX = "enc:v1:";

function dataDir(): string {
  return process.env.AIWS_DATA_DIR ?? path.join(process.cwd(), ".data");
}

/** Путь к файлу мастер-ключа <dataDir>/master.key. */
export function masterKeyPath(): string {
  return path.join(dataDir(), "master.key");
}

/** Кэш ключа модуля: source различает env и файл (env приоритетен при каждом чтении). */
let cachedKey: Buffer | null = null;

/** Этап 2: разрешено ли автоматическое создание файлового ключа — вне production или при явном opt-in. */
export function masterKeyFileAllowed(): boolean {
  return process.env.NODE_ENV !== "production" || process.env.AIWS_ALLOW_MASTER_KEY_FILE === "1";
}

/**
 * Мастер-ключ AES-256: AIWS_MASTER_KEY (hex-64 или base64, 32 байта) приоритетнее файла;
 * иначе файл master.key (при отсутствии создаётся: randomBytes(32), tmp+rename, 0600 —
 * ТОЛЬКО вне production или при явном AIWS_ALLOW_MASTER_KEY_FILE=1; этап 2: в production
 * автоматическое создание файлового ключа запрещено — fail-closed, честная ошибка вместо
 * «незаметного ключа на диске»). Бросает понятную ошибку, если ключ задан в неверном
 * формате, файл не создаётся или политика запрещает файловый источник.
 */
export function loadMasterKey(): Buffer {
  const env = process.env.AIWS_MASTER_KEY;
  if (env && env.trim()) {
    const raw = env.trim();
    const buf = /^[0-9a-fA-F]{64}$/.test(raw) ? Buffer.from(raw, "hex") : Buffer.from(raw, "base64");
    if (buf.length !== 32) {
      throw new Error("AIWS_MASTER_KEY задан, но не является 32 байтами (ожидался hex-64 или base64)");
    }
    cachedKey = buf;
    return buf;
  }
  if (cachedKey) return cachedKey;
  const keyPath = masterKeyPath();
  if (fs.existsSync(keyPath)) {
    const buf = fs.readFileSync(keyPath);
    if (buf.length !== 32) {
      throw new Error(`Файл ${keyPath} повреждён: ожидается 32 байта мастер-ключа`);
    }
    cachedKey = buf;
    return buf;
  }
  // Этап 2 (fail-closed): production без env-ключа и без существующего файла — молча создавать
  // ключ запрещено. Оператор получает понятную ошибку и инструкцию; данные не шифруются
  // «незаметным» ключом.
  if (!masterKeyFileAllowed()) {
    throw new Error(
      "AIWS_MASTER_KEY не задан, файл master.key отсутствует — в production автоматическое создание файлового ключа запрещено (fail-closed). " +
        "Задайте переменную окружения AIWS_MASTER_KEY (генерация: openssl rand -hex 32) или явно разрешите файловый ключ: AIWS_ALLOW_MASTER_KEY_FILE=1 (не рекомендуется)."
    );
  }
  // Ключа нет — создаём: атомарно (tmp + rename), права 0600.
  const key = randomBytes(32);
  fs.mkdirSync(path.dirname(keyPath), { recursive: true });
  const tmp = `${keyPath}.tmp`;
  fs.writeFileSync(tmp, key, { mode: 0o600 });
  fs.renameSync(tmp, keyPath);
  try { fs.chmodSync(keyPath, 0o600); } catch { /* режим уже выставлен при записи */ }
  cachedKey = key;
  return key;
}

/** Сброс кэша мастер-ключа (тесты: смена AIWS_MASTER_KEY / каталога данных между кейсами). */
export function resetMasterKeyCache(): void {
  cachedKey = null;
}

/** Предупреждения политики — один раз за жизнь процесса (существующий файловый ключ и opt-in). */
let prodFileKeyWarned = false;
let prodOptInWarned = false;

/** Сброс предупреждений политики (только тесты: между кейсами с разными окружениями). */
export function resetMasterKeyPolicyWarnings(): void {
  prodFileKeyWarned = false;
  prodOptInWarned = false;
}

/**
 * Источник мастер-ключа БЕЗ создания файла и БЕЗ чтения значения (для health-check, этап 2):
 * "env" — задан AIWS_MASTER_KEY, "file" — существует master.key, "missing" — источника нет.
 * Наружу отдаётся только категория источника, никогда — значение ключа.
 */
export function masterKeySource(): "env" | "file" | "missing" {
  const env = process.env.AIWS_MASTER_KEY;
  if (env && env.trim()) return "env";
  return fs.existsSync(masterKeyPath()) ? "file" : "missing";
}

/**
 * Политика мастер-ключа (Промпт 1.1, Шаг 2/3; этап 2 — fail-closed): вызывается при старте
 * сервера (instrumentation.register) и перед каждой записью секретов.
 *  - AIWS_REQUIRE_MASTER_KEY=1 и AIWS_MASTER_KEY не задан → бросает ошибку: старт/запись
 *    блокируются, пока ключ не появится в окружении (любое окружение);
 *  - NODE_ENV=production без AIWS_MASTER_KEY: есть существующий файл master.key → установка
 *    продолжает работать с однократным предупреждением (совместимость: доступ к ранее
 *    зашифрованным данным сохранён, ротация не выполняется); файла нет → запуск блокируется
 *    (fail-closed) — автоматического создания ключа в production больше нет;
 *  - явный opt-in AIWS_ALLOW_MASTER_KEY_FILE=1 разрешает файловый источник в production
 *    (не рекомендуется — ключ на диске рядом с данными);
 *  - вне production файловый ключ работает как раньше (локальная разработка, тесты).
 * Заданный AIWS_MASTER_KEY (генерация: openssl rand -hex 32) проходит проверку молча.
 * Значение ключа НИКОГДА не попадает в сообщения об ошибках и логи.
 */
export function ensureMasterKeyPolicy(): void {
  const env = process.env.AIWS_MASTER_KEY?.trim();
  if (env) {
    // Fail-fast: env-ключ задан — проверяем формат СРАЗУ при старте (раньше кривой формат
    // всплывал только при первой записи секретов). Значение в ошибку не выводится.
    loadMasterKey();
    return;
  }
  if (process.env.AIWS_REQUIRE_MASTER_KEY === "1") {
    throw new Error(
      "AIWS_REQUIRE_MASTER_KEY=1, но AIWS_MASTER_KEY не задан — запуск заблокирован. Сгенерируйте ключ командой: openssl rand -hex 32"
    );
  }
  if (process.env.NODE_ENV === "production") {
    if (fs.existsSync(masterKeyPath())) {
      if (!prodFileKeyWarned) {
        prodFileKeyWarned = true;
        console.warn(
          "[secrets] NODE_ENV=production, но AIWS_MASTER_KEY не задан — используется существующий файловый ключ .data/master.key (совместимость). " +
            "Рекомендуется задать переменную окружения AIWS_MASTER_KEY (генерация: openssl rand -hex 32) и хранить её в менеджере секретов."
        );
      }
      return;
    }
    // Явный opt-in: оператор осознанно разрешает файловый ключ в production (не рекомендуется).
    if (process.env.AIWS_ALLOW_MASTER_KEY_FILE === "1") {
      if (!prodOptInWarned) {
        prodOptInWarned = true;
        console.warn(
          "[secrets] AIWS_ALLOW_MASTER_KEY_FILE=1 в production — файловый ключ .data/master.key разрешён явно (НЕ рекомендуется: ключ на диске рядом с данными). " +
            "Рекомендуется задать AIWS_MASTER_KEY и убрать opt-in."
        );
      }
      return;
    }
    throw new Error(
      "NODE_ENV=production, но AIWS_MASTER_KEY не задан и файл .data/master.key отсутствует — запуск заблокирован (fail-closed). " +
        "Сгенерируйте ключ командой: openssl rand -hex 32 и задайте переменную окружения AIWS_MASTER_KEY. " +
        "Явный opt-in для файлового ключа: AIWS_ALLOW_MASTER_KEY_FILE=1 (не рекомендуется)."
    );
  }
}

/** Шифрует строку AES-256-GCM: "enc:v1:<iv>:<tag>:<ciphertext>" (base64-части). */
export function encryptValue(plain: string): string {
  const key = loadMasterKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `${ENC_PREFIX}${iv.toString("base64")}:${cipher.getAuthTag().toString("base64")}:${data.toString("base64")}`;
}

/** Keyed digest for idempotency metadata; unlike a plain hash, this is not an offline secret verifier. */
export function fingerprintValue(plain: string): string {
  return createHmac("sha256", loadMasterKey()).update(plain, "utf8").digest("hex");
}

/**
 * Расшифровывает строку формата enc:v1:...; строка без префикса возвращается как есть
 * (обратная совместимость с незашифрованными secrets.json — миграция при следующей записи).
 * Чужой или отсутствующий ключ — понятная ошибка (GCM не даёт «мусор вместо данных»).
 */
export function decryptValue(value: string): string {
  if (!value.startsWith(ENC_PREFIX)) return value;
  // После префикса "enc:v1:" идут три base64-части через «:»: iv, тег аутентичности, данные.
  const [iv, tag, data] = value.slice(ENC_PREFIX.length).split(":");
  if (!iv || !tag || !data) {
    throw new Error("Значение имеет неизвестный формат шифротекста (ожидался enc:v1:iv:tag:data)");
  }
  const key = loadMasterKey();
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64"));
    decipher.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8");
  } catch {
    throw new Error("Не удалось расшифровать данные — мастер-ключ не подходит (проверьте AIWS_MASTER_KEY / master.key)");
  }
}
