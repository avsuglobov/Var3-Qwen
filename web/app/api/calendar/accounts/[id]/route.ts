import { ApiError } from "@/lib/api/types";
import { calDavAccountSchema } from "@/lib/integrations/types";
import { guardTenantApi } from "@/lib/server/auth";
import { errorResponse, readJsonBody } from "@/lib/server/store";
import { readCalendarBlock, writeCalendarBlock } from "@/lib/server/secrets";

/**
 * Одна учётная запись CalDAV (этап 24). PUT — правка (админ; пустое поле pass — «оставить
 * сохранённый пароль», как у SMTP-ключей этапа 20); DELETE — удаление вместе с итогами
 * и ошибками. Пароль в ответах не возвращается вовсе.
 */

type Ctx = { params: Promise<{ id: string }> };

function findAccount(id: string) {
  const block = readCalendarBlock();
  const account = block?.accounts.find((a) => a.id === id);
  if (!block || !account) throw new ApiError("not_found", `Учётная запись ${id} не найдена`);
  return { block, account };
}

/** Копия записи без ключа (spread с undefined создаёт ключ-мусор). */
function withoutKey<T>(record: Record<string, T> | undefined, id: string): Record<string, T> {
  const { [id]: _drop, ...rest } = record ?? {};
  void _drop;
  return rest as Record<string, T>;
}

/** PUT /api/calendar/accounts/[id] — правка аккаунта (админ). */
export async function PUT(req: Request, ctx: Ctx) {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  try {
    const { id } = await ctx.params;
    const { block, account } = findAccount(id);
    const body = (await readJsonBody(req)) as Record<string, unknown>;
    const str = (key: string, fallback: string, max = 200): string => {
      const raw = body[key];
      if (raw === undefined || raw === null || (typeof raw === "string" && raw.trim().length === 0)) return fallback;
      if (typeof raw !== "string") throw new ApiError("validation", `Поле «${key}» должно быть строкой`);
      if (raw.trim().length > max) throw new ApiError("validation", `Поле «${key}» длиннее ${max} знаков`);
      return raw.trim();
    };
    // Пустой pass = оставить сохранённый.
    const passRaw = body["pass"];
    const pass = typeof passRaw === "string" && passRaw.trim().length > 0 ? passRaw.trim() : account.pass;
    const url = str("url", account.url, 500);
    if (!/^https?:\/\/\S+$/.test(url)) throw new ApiError("validation", "URL календаря должен быть http(s)-адресом коллекции");
    const parsed = calDavAccountSchema.safeParse({
      ...account,
      name: str("name", account.name, 120),
      url,
      user: str("user", account.user),
      pass,
      autoSync: body["autoSync"] === undefined ? (account.autoSync ?? true) : body["autoSync"] === true
    });
    if (!parsed.success) throw new ApiError("validation", `Некорректные данные аккаунта: ${parsed.error.issues[0]?.message ?? "проверьте поля"}`);
    writeCalendarBlock({ ...block, accounts: block.accounts.map((a) => (a.id === id ? parsed.data : a)) });
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}

/** DELETE /api/calendar/accounts/[id] — удаление (админ), вместе с итогом и ошибкой аккаунта. */
export async function DELETE(req: Request, ctx: Ctx) {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  try {
    const { id } = await ctx.params;
    const { block } = findAccount(id);
    writeCalendarBlock({
      ...block,
      accounts: block.accounts.filter((a) => a.id !== id),
      lastSync: withoutKey(block.lastSync, id),
      lastError: withoutKey(block.lastError, id)
    });
    return new Response(null, { status: 204 });
  } catch (e) {
    return errorResponse(e);
  }
}
