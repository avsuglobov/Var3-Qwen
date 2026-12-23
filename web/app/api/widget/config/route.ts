import { z } from "zod";
import { ApiError } from "@/lib/api/types";
import { widgetBlockSchema, widgetPositionSchema } from "@/lib/integrations/types";
import { guardTenantApi } from "@/lib/server/auth";
import { readWidgetBlock, writeWidgetBlock } from "@/lib/server/secrets";
import { registerPublicRoute } from "@/lib/server/workspaces";
import { DEFAULT_WORKSPACE_ID, currentWorkspaceId } from "@/lib/server/workspaces/context";
import { newWidgetToken } from "@/lib/server/widget";
import { errorResponse, readJsonBody } from "@/lib/server/store";

/**
 * Конфигурация веб-виджета воркспейса (Волна 2, Шаг 5), карточка «Веб-виджет» в «Интеграциях»:
 * GET — чтение (все роли, как у других каналов), PUT — сохранение (только админ). Первый
 * PUT (generateToken) генерирует публичный токен /widget/<token> и регистрирует его в реестре
 * публичных маршрутов (отображение token → workspaceId); далее сохраняются приветствие,
 * акцент, позиция и домены. Хранение — блок widget в секретах воркспейса.
 */

const putSchema = z.object({
  /** Первый запуск: создать токен и включить виджет. */
  generateToken: z.boolean().optional(),
  enabled: z.boolean().optional(),
  title: z.string().max(120).optional(),
  greeting: z.string().max(500).optional(),
  /** Цвет акцента #RRGGBB; пусто — оставить прежний (или дефолт приложения). */
  accent: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  position: widgetPositionSchema.optional(),
  /** Разрешённые домены: строки «example.com» / «*.example.com» (пустые отбрасываются). */
  domains: z.array(z.string().max(200)).max(20).optional()
});

/** Дефолты показываемых полей (совпадают с дефолами widgetBlockSchema). */
const DEFAULT_TITLE = "Чат поддержки";
const DEFAULT_GREETING = "Здравствуйте! Задайте вопрос — ответим и при необходимости передадим менеджеру.";

export async function GET(req: Request): Promise<Response> {
  const denied = await guardTenantApi(req);
  if (denied) return denied;
  const block = readWidgetBlock();
  if (!block) return Response.json({ token: null });
  return Response.json({
    token: block.token,
    enabled: block.enabled !== false,
    title: block.title,
    greeting: block.greeting,
    accent: block.accent ?? null,
    position: block.position ?? "bottom-right",
    domains: block.domains
  });
}

export async function PUT(req: Request): Promise<Response> {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  try {
    const body = putSchema.safeParse(await readJsonBody(req));
    if (!body.success) {
      throw new ApiError("validation", `Некорректные настройки виджета: ${body.error.issues[0]?.message ?? "проверьте поля"}`);
    }
    const existing = readWidgetBlock();
    if (!existing && !body.data.generateToken) {
      throw new ApiError("validation", "Токен виджета ещё не создан — сохраните форму с включённым «Создать токен»");
    }
    if (body.data.generateToken && existing) {
      throw new ApiError("duplicate", "Токен виджета уже создан — пересоздание не поддерживается (ссылки на сайтах не ломаются)");
    }
    const token = existing?.token ?? newWidgetToken();
    const merged = widgetBlockSchema.parse({
      token,
      ...(existing ?? {}),
      createdAt: existing?.createdAt ?? Date.now(),
      enabled: body.data.enabled ?? existing?.enabled ?? true,
      title: body.data.title ?? existing?.title ?? DEFAULT_TITLE,
      greeting: body.data.greeting ?? existing?.greeting ?? DEFAULT_GREETING,
      ...(body.data.accent ? { accent: body.data.accent.toUpperCase() } : existing?.accent ? { accent: existing.accent } : {}),
      ...(existing && (body.data.position ?? existing.position) ? { position: body.data.position ?? existing.position } : {}),
      ...(body.data.domains ? { domains: body.data.domains.map((d) => d.trim()).filter(Boolean) } : { domains: existing?.domains ?? [] })
    });
    writeWidgetBlock(merged);
    if (!existing) {
      const ws = currentWorkspaceId();
      if (ws && ws !== DEFAULT_WORKSPACE_ID) await registerPublicRoute("widget", token, ws);
    }
    return Response.json({
      token: merged.token,
      enabled: merged.enabled !== false,
      title: merged.title,
      greeting: merged.greeting,
      accent: merged.accent ?? null,
      position: merged.position ?? "bottom-right",
      domains: merged.domains
    });
  } catch (e) {
    return errorResponse(e);
  }
}
