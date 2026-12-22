import { z } from "zod";
import { ApiError } from "@/lib/api/types";
import { guardSessionApi, sessionContextOf } from "@/lib/server/auth";
import { errorResponse } from "@/lib/server/store";
import { ALLOWED_PREF_KEYS, deletePref, readPref, writePref } from "@/lib/server/prefs";
import { navLayoutSchema } from "@/lib/nav-layout";

type Ctx = { params: Promise<{ key: string }> };

/** Схемы значений по ключу: тело PUT проверяется той же zod-схемой, что и клиент (импорт из lib). */
const PREF_SCHEMAS: Record<string, z.ZodType> = { "nav-layout": navLayoutSchema };
/** Лимит тела PUT — 16 КБ. */
const MAX_BODY_BYTES = 16 * 1024;

/**
 * Пользовательские настройки (раунд 3): /api/user-prefs/[key], пока один допустимый key —
 * «nav-layout». Идентификатор пользователя берётся только из сессии (как в /api/auth/status),
 * никогда из тела или параметров; без сессии — 401. Чужие записи недоступны ни на чтение,
 * ни на запись: userId подставляется в ключ хранилища из сессии. GET — своё значение или
 * {value: null}; PUT — валидация схемой lib/nav-layout.ts, 400 при неверном теле, 413 при
 * теле больше 16 КБ, updated_at ставит сервер, ответ содержит сохранённое значение и
 * updated_at; DELETE — удалить («Сбросить» в меню). Роль «наблюдатель» — только чтение.
 */

async function prefContext(req: Request, ctx: Ctx): Promise<{ userId: string; key: string } | Response> {
  const denied = await guardSessionApi(req);
  if (denied) return denied;
  const session = sessionContextOf(req);
  // открытый режим (блока auth нет) — сессий тоже нет: настройки только локальные (клиент не запрашивает сервер)
  if (!session) return Response.json({ message: "Требуется вход" }, { status: 401 });
  const { key } = await ctx.params;
  if (!ALLOWED_PREF_KEYS.has(key)) return Response.json({ code: "not_found", message: `Неизвестный ключ настройки: ${key}` }, { status: 404 });
  return { userId: session.user.id, key };
}

/** GET /api/user-prefs/[key] — своя настройка: {value, updatedAt} или {value: null, updatedAt: null}. */
export async function GET(req: Request, ctx: Ctx) {
  const context = await prefContext(req, ctx);
  if (context instanceof Response) return context;
  try {
    const pref = readPref(context.userId, context.key);
    return Response.json(pref ?? { value: null, updatedAt: null });
  } catch (e) {
    return errorResponse(e);
  }
}

/** PUT /api/user-prefs/[key] — сохранить настройку (тело — значение по zod-схеме lib/nav-layout.ts). */
export async function PUT(req: Request, ctx: Ctx) {
  const context = await prefContext(req, ctx);
  if (context instanceof Response) return context;
  try {
    const text = await req.text();
    if (text.length > MAX_BODY_BYTES) return Response.json({ code: "validation", message: "Тело больше 16 КБ" }, { status: 413 });
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      throw new ApiError("validation", "Тело запроса не является корректным JSON");
    }
    const schema = PREF_SCHEMAS[context.key];
    const parsed = schema.safeParse(body);
    if (!parsed.success) throw new ApiError("validation", "Тело не соответствует схеме настройки");
    const { updatedAt } = writePref(context.userId, context.key, parsed.data);
    return Response.json({ value: parsed.data, updatedAt });
  } catch (e) {
    return errorResponse(e);
  }
}

/** DELETE /api/user-prefs/[key] — удалить настройку («Сбросить»): на всех устройствах — по умолчанию. */
export async function DELETE(req: Request, ctx: Ctx) {
  const context = await prefContext(req, ctx);
  if (context instanceof Response) return context;
  try {
    deletePref(context.userId, context.key);
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
