import { ApiError } from "@/lib/api/types";
import { guardTenantApi } from "@/lib/server/auth";
import { errorResponse, readJsonBody } from "@/lib/server/store";
import { readCalendarBlock, writeCalendarBlock } from "@/lib/server/secrets";
import { caldavProbe } from "@/lib/server/calendar/caldav";
import { runCalendarSync } from "@/lib/server/calendar/sync";

/**
 * Синхронизация календаря (этап 24). POST { id, probe? } — админ: probe=true — проверка
 * связи (PROPFIND depth 0, реально открывает соединение и честно пишет ошибку в lastError),
 * иначе полный прогон push+pull; итог пишется в lastSync блока. PUT — интервал фоновой
 * синхронизации (менеджер и выше; редактирование аккаунтов — админ, в /api/calendar/accounts).
 */

/** Копия записи без ключа (spread с undefined создаёт ключ-мусор). */
function withoutKey<T>(record: Record<string, T> | undefined, id: string): Record<string, T> {
  const { [id]: _drop, ...rest } = record ?? {};
  void _drop;
  return rest as Record<string, T>;
}

/** PUT /api/calendar/sync — интервал фоновой синхронизации, секунд (300–86400, дефолт 1800). */
export async function PUT(req: Request) {
  const denied = await guardTenantApi(req);
  if (denied) return denied;
  try {
    const body = (await readJsonBody(req)) as { syncIntervalSec?: unknown };
    const raw = body.syncIntervalSec;
    const value = raw === undefined || raw === "" ? 1800 : typeof raw === "number" ? raw : Number(raw);
    if (!Number.isInteger(value) || value < 300 || value > 86400) {
      throw new ApiError("validation", "Интервал синхронизации — целое число секунд от 300 до 86400");
    }
    const block = readCalendarBlock();
    writeCalendarBlock({ accounts: block?.accounts ?? [], syncIntervalSec: value, lastSync: block?.lastSync, lastError: block?.lastError, remindersNotified: block?.remindersNotified });
    return Response.json({ ok: true, syncIntervalSec: value });
  } catch (e) {
    return errorResponse(e);
  }
}

/** POST /api/calendar/sync — проверка связи или прогон синхронизации по аккаунту (админ). */
export async function POST(req: Request) {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  try {
    const body = (await readJsonBody(req)) as { id?: unknown; probe?: unknown };
    const block = readCalendarBlock();
    const account = block?.accounts.find((a) => a.id === body.id);
    if (!block || !account) throw new ApiError("not_found", `Учётная запись ${String(body.id).slice(0, 40)} не найдена`);
    if (body.probe === true) {
      try {
        await caldavProbe({ url: account.url, user: account.user, pass: account.pass });
        writeCalendarBlock({ ...block, lastError: withoutKey(block.lastError, account.id) });
        return Response.json({ ok: true, message: "Соединение установлено — CalDAV-сервер ответил 207" });
      } catch (e) {
        const message = e instanceof Error ? e.message : "неизвестная ошибка";
        writeCalendarBlock({ ...block, lastError: { ...(block.lastError ?? {}), [account.id]: { message: message.slice(0, 300), at: Date.now() } } });
        return Response.json({ ok: false, message: `Соединение не установлено: ${message.slice(0, 200)}` });
      }
    }
    const result = await runCalendarSync(account).catch((e: unknown) => {
      const message = e instanceof Error ? e.message : "неизвестная ошибка";
      return { ok: false as const, message: `Синхронизация не выполнена: ${message.slice(0, 200)}` };
    });
    return Response.json(result);
  } catch (e) {
    return errorResponse(e);
  }
}
