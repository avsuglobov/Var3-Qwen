/**
 * Этап 2 (production defaults): проверка обязательной production-конфигурации ДО старта
 * сервера (instrumentation.register) — запуск блокируется честной ошибкой, если контур
 * поднимается с отсутствующим или общеизвестным секретом БД. Локальная разработка, юнит-
 * тесты и e2e (NODE_ENV !== "production") не проверяются вовсе.
 *
 * Проверяется ТОЛЬКО конфигурация: значения секретов никогда не попадают в сообщения
 * об ошибках, логи и health-check — только факт и причина отказа.
 */

/** Общеизвестные пароли, с которыми production запускаться не должен. */
const KNOWN_WEAK_PASSWORDS = new Set(["aiws", "postgres", "password", "12345678"]);

/** Пароль из DATABASE_URL без раскрытия значения: строка или null (пароля нет/URL битый). */
export function databaseUrlPassword(url: string): string | null {
  try {
    const parsed = new URL(url);
    const pwd = parsed.password;
    return pwd ? decodeURIComponent(pwd) : "";
  } catch {
    return null;
  }
}

/**
 * Блокировка production-запуска при небезопасной конфигурации. Бросает Error с понятной
 * инструкцией (без значений секретов), если:
 *  - AIWS_DB_DRIVER=postgres и DATABASE_URL не задан;
 *  - DATABASE_URL не парсится как URL;
 *  - пароль БД пуст или совпадает с общеизвестным (aiws, postgres, password, 12345678).
 * При другом драйвере (sqlite/file) или вне production — проверок нет.
 */
export function assertProductionConfig(): void {
  if (process.env.NODE_ENV !== "production") return;
  if (process.env.AIWS_DB_DRIVER !== "postgres") return;
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    throw new Error(
      "AIWS_DB_DRIVER=production требует DATABASE_URL — переменная не задана, запуск заблокирован (fail-closed). " +
        "Задайте DATABASE_URL (пример: postgresql://aiws:<пароль>@db:5432/aiws) через секреты Docker/compose."
    );
  }
  const password = databaseUrlPassword(url);
  if (password === null) {
    throw new Error(
      "DATABASE_URL не парсится как URL — запуск заблокирован (fail-closed). Проверьте формат строки подключения (значение не выводится)."
    );
  }
  if (!password || KNOWN_WEAK_PASSWORDS.has(password.toLowerCase())) {
    throw new Error(
      "Пароль БД не задан или совпадает с общеизвестным — запуск в production заблокирован (fail-closed). " +
        "Задайте POSTGRES_PASSWORD (генерация: openssl rand -hex 16) и пересоберите DATABASE_URL; значение пароля не выводится."
    );
  }
}
