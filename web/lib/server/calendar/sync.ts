import { caldavPull, caldavPut, buildVEvent, type CaldavConfig } from "@/lib/server/calendar/caldav";
import { getServerStore } from "@/lib/server/store";
import { readCalendarBlock, writeCalendarBlock } from "@/lib/server/secrets";
import type { CalDavAccount } from "@/lib/integrations/types";

/**
 * Синхронизация CalDAV (этап 24): двусторонняя упрощённая — push наших событий (UID
 * aiws-<id>@aiworkspace, PUT idempotent, повторный прогон перезаписывает без конфликтов)
 * и pull чужих (REPORT → апсерт по детерминированному id ext-caldav-<uid>, последний
 * выигрывает; etag-конфликтов нет — честно задокументировано). Внешние события в CRM не
 * пушатся обратно (uid вида ext-caldav-* пропускаются в push — зацикливания нет).
 * Итог и ошибки — в блоке calendar secrets.json (Настройки → Календарь), результат
 * никогда не роняет вызвавший поток.
 */

export interface SyncResult {
  pushed: number;
  pulled: number;
  updated: number;
  skipped: number;
  at: number;
}

function configOf(account: CalDavAccount): CaldavConfig {
  return { url: account.url, user: account.user, pass: account.pass };
}

/** Один прогон синхронизации аккаунта: push наших → pull внешних → блок calendar. */
export async function runCalendarSync(account: CalDavAccount, fetchImpl?: typeof fetch): Promise<SyncResult> {
  const store = getServerStore();
  const block = readCalendarBlock();
  try {
    const events = await store.api.calendarEvents.list();
    // push: только события без префикса ext-caldav- (внешние повторно не публикуем) и с распознанной датой
    let pushed = 0;
    const now = new Date();
    for (const e of events) {
      if (e.id.startsWith("ext-caldav-")) continue;
      if (!e.title || !e.date || !/^\d{4}-\d{2}-\d{2}$/.test(e.date)) continue;
      const uid = `aiws-${e.id}@aiworkspace`;
      await caldavPut(configOf(account), uid, buildVEvent(uid, e.title, e.date, e.time ?? null, `Тип: ${e.type ?? "событие"} · Исполнитель: ${e.assignee ?? "—"}`, now), fetchImpl);
      pushed++;
    }
    // pull: апсерт ext-caldav-<uid>, совпадающие по названию/дате/времени — skipped
    const remote = await caldavPull(configOf(account), fetchImpl);
    let pulled = 0;
    let updated = 0;
    let skipped = 0;
    for (const r of remote) {
      const id = `ext-caldav-${r.uid.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 60)}`;
      const existing = events.find((e) => e.id === id);
      if (existing && existing.title === r.summary && existing.date === r.date && (existing.time ?? null) === r.time) {
        skipped++;
        continue;
      }
      const item = {
        id,
        title: r.summary || "(без названия)",
        date: r.date,
        time: r.time,
        duration: null,
        type: "meeting",
        assignee: null
      };
      if (existing) {
        await store.api.calendarEvents.update(id, item);
        updated++;
      } else {
        await store.api.calendarEvents.create(item);
        pulled++;
      }
    }
    const result: SyncResult = { pushed, pulled, updated, skipped, at: Date.now() };
    const current = readCalendarBlock();
    writeCalendarBlock({
      accounts: current?.accounts ?? [],
      syncIntervalSec: current?.syncIntervalSec ?? 1800,
      lastSync: { ...(current?.lastSync ?? {}), [account.id]: result },
      lastError: withoutKey(current?.lastError, account.id),
      remindersNotified: current?.remindersNotified
    });
    return result;
  } catch (e) {
    const message = e instanceof Error ? e.message : "неизвестная ошибка";
    const current = readCalendarBlock();
    writeCalendarBlock({
      accounts: current?.accounts ?? [],
      syncIntervalSec: current?.syncIntervalSec ?? 1800,
      lastSync: current?.lastSync,
      lastError: { ...(current?.lastError ?? {}), [account.id]: { message: message.slice(0, 300), at: Date.now() } },
      remindersNotified: current?.remindersNotified
    });
    throw e;
  }
}

/** Копия записи без ключа (spread с undefined создаёт ключ-мусор). */
function withoutKey<T>(record: Record<string, T> | undefined, id: string): Record<string, T> {
  const { [id]: _drop, ...rest } = record ?? {};
  void _drop;
  return rest as Record<string, T>;
}

/** Синк всех аккаунтов с autoSync (фоновый тик): ошибки каждого аккаунта — в lastError, не роняют соседей. */
export async function syncAllAccounts(fetchImpl?: typeof fetch): Promise<void> {
  const block = readCalendarBlock();
  for (const account of block?.accounts ?? []) {
    if (account.autoSync === false) continue;
    try {
      await runCalendarSync(account, fetchImpl);
    } catch (e) {
      const message = e instanceof Error ? e.message : "неизвестная ошибка";
      console.warn(`[calendar] ${account.name}: синк не выполнен: ${message.slice(0, 200)}`);
    }
  }
}
