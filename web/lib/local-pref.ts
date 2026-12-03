/**
 * Единый helper локальных настроек интерфейса (блок 4): чтение/запись строкового значения в
 * localStorage с валидацией по списку допустимых значений. Все обращения — строго в try/catch:
 * SSR (window нет), приватный режим браузера и переполнение квоты не должны ломать приложение —
 * при любом сбое возвращается значение по умолчанию / запись тихо пропускается.
 * Тот же паттерн ввода-вывода, что у readNavCache/writeNavCache в lib/nav-layout.ts
 * (storage передаётся параметром с дефолтом globalThis.localStorage — подменяется в тестах).
 */

/** Читает сохранённое значение (JSON-строка); битый JSON, недопустимое значение или отсутствие localStorage → fallback. */
export function readLocalPref(
  key: string,
  fallback: string,
  allowed: readonly string[],
  storage: Pick<Storage, "getItem"> | undefined = globalThis.localStorage
): string {
  try {
    const raw = storage?.getItem(key);
    if (!raw) return fallback;
    const parsed: unknown = JSON.parse(raw);
    return typeof parsed === "string" && allowed.includes(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

/** Сохраняет значение (JSON-строкой, чтобы битые данные не съедались как «сырой текст»). */
export function writeLocalPref(
  key: string,
  value: string,
  storage: Pick<Storage, "setItem"> | undefined = globalThis.localStorage
): void {
  try {
    storage?.setItem(key, JSON.stringify(value));
  } catch {
    /* приватный режим или переполнение квоты — настройка живёт только в памяти */
  }
}
