import { randomUUID } from "node:crypto";
import { ApiError } from "@/lib/api/types";
import { calDavAccountSchema } from "@/lib/integrations/types";
import { guardTenantApi } from "@/lib/server/auth";
import { errorResponse, readJsonBody } from "@/lib/server/store";
import { maskSecret, readCalendarBlock, writeCalendarBlock } from "@/lib/server/secrets";

/**
 * Учётные записи CalDAV (этап 24). GET — список с маской пароля (пароль никогда не покидает
 * сервер). POST — создание (только админ: ключи календарного сервера — секрет уровня
 * интеграционных токенов). До 3 аккаунтов (решение этапа 24, как боты Telegram).
 */

function strField(body: Record<string, unknown>, key: string, max: number, required: boolean): string | undefined {
  const raw = body[key];
  if (raw === undefined || raw === null || (typeof raw === "string" && raw.trim().length === 0)) {
    if (required) throw new ApiError("validation", `Не заполнено поле «${key}»`);
    return undefined;
  }
  if (typeof raw !== "string") throw new ApiError("validation", `Поле «${key}» должно быть строкой`);
  const value = raw.trim();
  if (value.length > max) throw new ApiError("validation", `Поле «${key}» длиннее ${max} знаков`);
  return value;
}

/** Аккаунт для клиента: пароль заменён маской. */
function maskedAccount(account: { id: string; name: string; url: string; user: string; pass: string; autoSync?: boolean }) {
  const { pass, ...rest } = account;
  return { ...rest, passMask: maskSecret(pass) };
}

/** GET /api/calendar/accounts — список аккаунтов (маски). */
export async function GET(req: Request) {
  const denied = await guardTenantApi(req);
  if (denied) return denied;
  const block = readCalendarBlock();
  return Response.json({
    accounts: (block?.accounts ?? []).map(maskedAccount),
    lastSync: block?.lastSync ?? {},
    lastError: block?.lastError ?? {}
  });
}

/** POST /api/calendar/accounts — добавление аккаунта (админ): url — http(s), пароль — на сервер. */
export async function POST(req: Request) {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  try {
    const body = (await readJsonBody(req)) as Record<string, unknown>;
    const name = strField(body, "name", 120, true);
    const url = strField(body, "url", 500, true);
    const user = strField(body, "user", 200, true);
    const pass = strField(body, "pass", 200, true);
    if (!url || !/^https?:\/\/\S+$/.test(url)) throw new ApiError("validation", "URL календаря должен быть http(s)-адресом коллекции (…/calendars/user/calendar/)");
    const parsed = calDavAccountSchema.safeParse({
      id: `cd-${randomUUID().replaceAll("-", "").slice(0, 12)}`,
      name: name ?? "",
      url,
      user: user ?? "",
      pass: pass ?? "",
      autoSync: body["autoSync"] !== false
    });
    if (!parsed.success) throw new ApiError("validation", `Некорректные данные аккаунта: ${parsed.error.issues[0]?.message ?? "проверьте поля"}`);
    const account = parsed.data;
    const block = readCalendarBlock();
    if ((block?.accounts.length ?? 0) >= 3) throw new ApiError("validation", "Максимум 3 учётные записи (блок calendar в secrets.json)");
    writeCalendarBlock({ accounts: [...(block?.accounts ?? []), account], syncIntervalSec: block?.syncIntervalSec ?? 1800, lastSync: block?.lastSync, lastError: block?.lastError, remindersNotified: block?.remindersNotified });
    return Response.json({ ok: true, account: maskedAccount(account) }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
