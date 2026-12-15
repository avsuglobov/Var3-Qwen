import { newBackupCodeEntries, tryConsumeBackupCode } from "@/lib/server/auth";
import { readAuthBlock, writeAuthBlock } from "@/lib/server/secrets";
import type { BackupCodeEntry, UserAccount } from "@/lib/integrations/types";

/**
 * Резервные коды 2FA (R4A, пункт 1.3): модуль-фасад над логикой блок 1 части A. Каноническая
 * реализация выпуска и сверки одноразовых кодов живёт в lib/server/auth.ts (алфавит без похожих
 * символов, формат xxxxx-xxxxx, scrypt-хэш с индивидуальной солью), а здесь — операции,
 * которые нужны сценариям восстановления и маршрутам входа:
 *
 *  - generateBackupCodes — ровно 10 новых случайных кодов (node:crypto randomBytes);
 *  - verifyBackupCode — нормализация ввода (регистр/дефисы/пробелы не важны), сверка за
 *    постоянное время (timingSafeEqual внутри verifySecret), при совпадении код гасится
 *    (одноразовость) и изменения сразу сохраняются в secrets.json;
 *  - saveBackupCodes — выпуск нового набора: в auth-блок уходят только хэши, открытый текст
 *    на сервер не возвращается и нигде не хранится.
 *
 * Хранение в auth-блоке пользователя: backupCodes — массив записей { hash, salt, used, createdAt }
 * (соль у каждого кода своя, признак used заменяет удаление хэша из массива — погашенный код
 * остаётся в файле, но повторно не принимается). Скрипт scripts/reset-admin-password.mjs
 * дублирует формат хэширования для работы без TS-импортов — держать в соответствии с auth.ts.
 */

export {
  /** Алфавит кодов: без похожих символов (I, L, O, 0, 1). */
  BACKUP_ALPHABET,
  /** Резервных кодов в выпуске. */
  BACKUP_CODES_COUNT,
  /** Выпуск набора: ровно 10 криптостойких кодов формата xxxxx-xxxxx. */
  generateBackupCodes,
  /** Нормализация введённого кода: верхний регистр, без дефисов и пробелов. */
  normalizeBackupCode,
  /** Набор записей для auth-блока: только scrypt-хэши с индивидуальными солями. */
  newBackupCodeEntries,
  /** Чистая сверка без записи: возвращает копию пользователя с погашенным кодом или null. */
  tryConsumeBackupCode
} from "@/lib/server/auth";

/**
 * Сверяет код пользователя с непогашенными резервными кодами и при совпадении сразу сохраняет
 * погашение в secrets.json (true). Повторно тот же код и неизвестный код — false без записи.
 */
export function verifyBackupCode(user: UserAccount, code: string): boolean {
  const consumed = tryConsumeBackupCode(user, code);
  if (!consumed) return false;
  const auth = readAuthBlock();
  if (!auth) return false; // открытый режим (демо/e2e) — резервные коды не ведутся
  writeAuthBlock({ ...auth, users: auth.users.map((u) => (u.id === user.id ? consumed : u)) });
  return true;
}

/**
 * Выпуск нового набора для пользователя: прежние коды (включая непогашенные) заменяются,
 * в secrets.json уходят только хэши. Открытые коды показывает только вызывающий — один раз.
 */
export function saveBackupCodes(user: UserAccount, codes: string[]): BackupCodeEntry[] {
  const entries = newBackupCodeEntries(codes);
  const auth = readAuthBlock();
  if (auth) {
    writeAuthBlock({ ...auth, users: auth.users.map((u) => (u.id === user.id ? { ...u, backupCodes: entries } : u)) });
  }
  return entries;
}
