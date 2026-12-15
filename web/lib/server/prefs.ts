import { getServerStore } from "@/lib/server/store";
import type { Api } from "@/lib/api/types";

/**
 * Пользовательские настройки (раунд 3): раскладка бокового меню и будущие настройки —
 * на пользователя, вне снимка данных (сброс разделов раскладку не трогает), но в экспорте,
 * импорте и резервных копиях. Каждая настройка — отдельная запись движка под ключом
 * `aiws-pref:<userId>:<key>` с конвертом {value, updatedAt} (updated_at ставит сервер);
 * отдельная запись на пару (пользователь, ключ) — нет перекрёстных гонок записи.
 * Идентификатор пользователя берётся только из сессии (route /api/user-prefs/[key]).
 */

export const PREF_KEY_PREFIX = "aiws-pref:";
/** Допустимые ключи настроек; пока один — раскладка бокового меню. */
export const ALLOWED_PREF_KEYS = new Set(["nav-layout"]);

export interface PrefRow {
  userId: string;
  key: string;
  value: unknown;
  updatedAt: string;
}

const prefKey = (userId: string, key: string): string => `${PREF_KEY_PREFIX}${userId}:${key}`;

interface Envelope {
  value: unknown;
  updatedAt: string;
}

/** Настройка пользователя: {value, updatedAt} или null (не сохранялась). */
export function readPref(userId: string, key: string): { value: unknown; updatedAt: string | null } | null {
  const raw = getServerStore().driver.getItem(prefKey(userId, key));
  if (raw === null) return null;
  try {
    const env = JSON.parse(raw) as Envelope;
    return { value: env.value, updatedAt: typeof env.updatedAt === "string" ? env.updatedAt : null };
  } catch {
    return null; // битый конверт читается как «не сохранялась»
  }
}

/** Сохраняет настройку; updated_at ставит сервер. Возвращает момент сохранения. */
export function writePref(userId: string, key: string, value: unknown): { updatedAt: string } {
  const updatedAt = new Date().toISOString();
  getServerStore().driver.setItem(prefKey(userId, key), JSON.stringify({ value, updatedAt } satisfies Envelope));
  return { updatedAt };
}

/** Удаляет настройку («Сбросить» в меню): на всех устройствах вернётся состояние по умолчанию. */
export function deletePref(userId: string, key: string): void {
  getServerStore().driver.removeItem(prefKey(userId, key));
}

/** Все настройки (для экспорта и резервных копий). */
export function listPrefs(): PrefRow[] {
  const driver = getServerStore().driver;
  const rows: PrefRow[] = [];
  for (const fullKey of driver.keys(PREF_KEY_PREFIX)) {
    const rest = fullKey.slice(PREF_KEY_PREFIX.length);
    const sep = rest.indexOf(":");
    if (sep <= 0 || sep === rest.length - 1) continue;
    try {
      const env = JSON.parse(driver.getItem(fullKey) ?? "") as Envelope;
      rows.push({ userId: rest.slice(0, sep), key: rest.slice(sep + 1), value: env.value, updatedAt: env.updatedAt });
    } catch {
      /* битая запись в экспорт не попадает */
    }
  }
  return rows.sort((a, b) => a.userId.localeCompare(b.userId) || a.key.localeCompare(b.key));
}

/** Заменяет все настройки (импорт и восстановление копии); неверные записи отбрасываются. Возвращает число принятых. */
export function replacePrefs(rows: unknown): number {
  const driver = getServerStore().driver;
  for (const old of driver.keys(PREF_KEY_PREFIX)) driver.removeItem(old);
  if (!Array.isArray(rows)) return 0;
  let accepted = 0;
  for (const row of rows) {
    const r = row as Partial<PrefRow> | null;
    if (typeof r?.userId !== "string" || !r.userId || typeof r.key !== "string" || !ALLOWED_PREF_KEYS.has(r.key)) continue;
    driver.setItem(prefKey(r.userId, r.key), JSON.stringify({ value: r.value ?? null, updatedAt: typeof r.updatedAt === "string" ? r.updatedAt : new Date().toISOString() } satisfies Envelope));
    accepted += 1;
  }
  return accepted;
}

/** Экспортный снимок + секция USER_PREFS (экспорт данных, резервные копии). */
export async function exportSnapshotWithPrefs(): Promise<string> {
  const snapshot = JSON.parse(await getServerStore().api.data.exportJSON()) as Record<string, unknown>;
  snapshot.USER_PREFS = listPrefs();
  return JSON.stringify(snapshot);
}

/** Импорт снимка: секция USER_PREFS заменяет настройки, коллекции уходят в движок как раньше. */
export async function importSnapshotWithPrefs(text: string): Promise<{ acceptedPrefs: number; result: Awaited<ReturnType<Api["data"]["importJSON"]>> }> {
  // некорректный JSON здесь не падение: секции USER_PREFS нет — движок валидирует текст и отдаст invalid_import
  let acceptedPrefs = 0;
  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed) && Array.isArray((parsed as Record<string, unknown>).USER_PREFS)) {
      acceptedPrefs = replacePrefs((parsed as Record<string, unknown>).USER_PREFS);
    }
  } catch {
    /* не JSON — движение текста в движок без изменений */
  }
  const result = await getServerStore().api.data.importJSON(text);
  return { acceptedPrefs, result };
}
