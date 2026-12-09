import fs from "node:fs";
import path from "node:path";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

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

/**
 * Мастер-ключ AES-256: AIWS_MASTER_KEY (hex-64 или base64, 32 байта) приоритетнее файла;
 * иначе файл master.key (при отсутствии создаётся: randomBytes(32), tmp+rename, 0600).
 * Бросает понятную ошибку, если ключ задан в неверном формате или файл не создаётся.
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

/** Предупреждение «production без AIWS_MASTER_KEY» — один раз за жизнь процесса. */
let prodKeyWarned = false;

/**
 * Есть ли источник мастер-ключа БЕЗ создания файла: env AIWS_MASTER_KEY или уже
 * существующий master.key. Для политики запуска (не порождает файлы side-эффектом).
 */
export function hasMasterKeySource(): boolean {
  const env = process.env.AIWS_MASTER_KEY;
  if (env && env.trim()) return true;
  return fs.existsSync(masterKeyPath());
}

/**
 * Политика мастер-ключа (Промпт 1.1, Шаг 2/3): вызывается при старте сервера
 * (instrumentation.register) и перед каждой записью секретов.
 *  - AIWS_REQUIRE_MASTER_KEY=1 и AIWS_MASTER_KEY не задан → бросает ошибку: старт/запись
 *    блокируются, пока ключ не появится в окружении;
 *  - NODE_ENV=production без AIWS_MASTER_KEY → чёткое предупреждение в консоль один раз
 *    (ключом служит файл .data/master.key; без него записи секретов в проде невозможны).
 * Заданный AIWS_MASTER_KEY (генерация: openssl rand -hex 32) проходит проверку молча.
 */
export function ensureMasterKeyPolicy(): void {
  if (process.env.AIWS_MASTER_KEY?.trim()) return;
  if (process.env.AIWS_REQUIRE_MASTER_KEY === "1") {
    throw new Error(
      "AIWS_REQUIRE_MASTER_KEY=1, но AIWS_MASTER_KEY не задан — запуск заблокирован. Сгенерируйте ключ командой: openssl rand -hex 32"
    );
  }
  if (process.env.NODE_ENV === "production" && !prodKeyWarned) {
    prodKeyWarned = true;
    console.warn(
      "[secrets] NODE_ENV=production, но AIWS_MASTER_KEY не задан — секреты шифруются файловым ключом .data/master.key. " +
        "Задайте переменную окружения AIWS_MASTER_KEY (генерация: openssl rand -hex 32) и храните её в менеджере секретов."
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
