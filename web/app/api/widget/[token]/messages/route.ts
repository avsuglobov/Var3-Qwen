import { createHash } from "node:crypto";
import { limit } from "@/lib/rate-limit";
import { ApiError } from "@/lib/api/types";
import { publicRouteTenantIdentity } from "@/lib/server/workspaces";
import { runWithWorkspace } from "@/lib/server/workspaces/context";
import { getServerStore, errorResponse, readJsonBody } from "@/lib/server/store";
import { ipOf } from "@/lib/server/auth";
import {
  MAX_WIDGET_TEXT,
  WIDGET_IP_LIMIT,
  WIDGET_SESSION_LIMIT,
  WIDGET_WINDOW_MS,
  WIDGET_SESSION_RE,
  handleWidgetMessage,
  parseWidgetAttachments,
  requestHost,
  widgetBlockByToken,
  widgetOriginAllowed,
  widgetMessagesOf
} from "@/lib/server/widget";
import { ratingStateForConversation } from "@/lib/server/csat";
import { assertTenantSideEffectAllowed } from "@/lib/server/tenant-side-effect-fence";

type Ctx = { params: Promise<{ token: string }> };

/**
 * Публичный API сообщений веб-виджета (Волна 2, Шаг 5). GET ?sessionId=… — реплики диалога
 * посетителя (для iframe-страницы /widget/<token>); POST { sessionId, text, visitorName? } —
 * новая реплика: лимит частоты по IP и по сессии (скользящее окно минуты), проверка Origin
 * против разрешённых доменов воркспейса (свой хост разрешён, отсутствующий Origin — не
 * браузер), затем пайплайн lib/server/widget.ts: диалог CONVERSATIONS + лид CRM + ответ
 * AI-сотрудника через resolveRouting и aiReply. Workspace разрешается по отображению
 * token → workspaceId (registerPublicRoute) — вся обработка в контексте арендатора.
 */
export async function GET(req: Request, ctx: Ctx): Promise<Response> {
  const { token } = await ctx.params;
  const identity = await publicRouteTenantIdentity("widget", token);
  if (!identity) return Response.json({ code: "not_found", message: "Виджет не найден" }, { status: 404 });
  return runWithWorkspace(identity.workspaceId, () => handleGet(req, token), { userId: null, role: null, tenantId: identity.tenantId, actorType: identity.tenantId ? "public_widget_anonymous" : undefined });
}

export async function POST(req: Request, ctx: Ctx): Promise<Response> {
  const { token } = await ctx.params;
  const identity = await publicRouteTenantIdentity("widget", token);
  if (!identity) return Response.json({ code: "not_found", message: "Виджет не найден" }, { status: 404 });
  return runWithWorkspace(identity.workspaceId, () => handlePost(req, token), { userId: null, role: null, tenantId: identity.tenantId, actorType: "public_widget_anonymous" });
}

async function handleGet(req: Request, token: string): Promise<Response> {
  try {
    widgetBlockByToken(token);
    const sessionId = new URL(req.url).searchParams.get("sessionId") ?? "";
    if (!WIDGET_SESSION_RE.test(sessionId)) {
      throw new ApiError("validation", "Некорректная сессия посетителя");
    }
    const list = await getServerStore().api.conversations.list();
    const conversation = list.find((c) => c.channel === "site" && (c.externalId ?? "") === sessionId);
    // Волна 3 (Шаг 9): состояние интерактивного блока оценки — заявку создаёт закрытие
    // диалога (статус «Обработано»); блок виден до первой оценки, после — благодарность.
    return Response.json(
      {
        messages: conversation ? widgetMessagesOf(conversation) : [],
        rating: ratingStateForConversation(conversation?.id)
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (e) {
    return widgetErrorResponse(e);
  }
}

async function handlePost(req: Request, token: string): Promise<Response> {
  try {
    const block = widgetBlockByToken(token);
    const ip = ipOf(req);
    // Лимит по IP: защита от флуда с одного адреса; по сессии: от автоспама в открытом окне.
    const byIp = limit(`widget-ip:${token}:${ip}`, WIDGET_IP_LIMIT, WIDGET_WINDOW_MS);
    if (!byIp.ok) return tooMany(byIp.retryAfterMs);
    const body = (await readJsonBody(req)) as { sessionId?: unknown; text?: unknown; visitorName?: unknown; attachments?: unknown };
    const requestKey = req.headers.get("idempotency-key")?.trim() ?? "";
    if (!/^[A-Za-z0-9._:-]{16,128}$/.test(requestKey)) throw new ApiError("validation", "A valid Idempotency-Key header is required");
    const sessionId = typeof body.sessionId === "string" ? body.sessionId : "";
    if (!WIDGET_SESSION_RE.test(sessionId)) throw new ApiError("validation", "Некорректная сессия посетителя");
    const bySession = limit(`widget-sess:${token}:${sessionId}`, WIDGET_SESSION_LIMIT, WIDGET_WINDOW_MS);
    if (!bySession.ok) return tooMany(bySession.retryAfterMs);
    // Origin: свой хост и домены из списка разрешены; чужой/битый — 403.
    if (!widgetOriginAllowed(req.headers.get("origin"), block.domains, requestHost(req.headers))) {
      return Response.json({ code: "forbidden", message: "Домен сайта не разрешён в настройках виджета" }, { status: 403 });
    }
    const text = typeof body.text === "string" ? body.text.trim() : "";
    if (text.length < 1 || text.length > MAX_WIDGET_TEXT) {
      throw new ApiError("validation", `Текст сообщения: от 1 до ${MAX_WIDGET_TEXT} знаков`);
    }
    const visitorName = typeof body.visitorName === "string" && body.visitorName.trim() ? body.visitorName.trim().slice(0, 300) : undefined;
    // Волна 3 (Шаг 12): вложения (JPG/PNG/WebP/PDF/TXT, ≤3 файла ≤1 МБ) — белый список
    // MIME, лимиты и извлечение текста; нарушение — честная validation-ошибка.
    const attachments = parseWidgetAttachments(body.attachments);
    const operationId = `widget:${createHash("sha256").update([token, sessionId, requestKey, text].join("|")).digest("hex")}`;
    await assertTenantSideEffectAllowed();
    const result = await handleWidgetMessage({ token, sessionId, text, operationId, visitorName, attachments });
    const conversation = await getServerStore().api.conversations.get(result.conversationId);
    return Response.json({
      ok: true,
      conversationId: result.conversationId,
      messages: conversation ? widgetMessagesOf(conversation) : [{ from: "ai", text: result.reply }]
    });
  } catch (e) {
    return widgetErrorResponse(e);
  }
}

function tooMany(retryAfterMs: number): Response {
  return Response.json({ code: "rate_limit", message: "Слишком много сообщений — подождите немного" }, { status: 429, headers: { "Retry-After": String(Math.max(1, Math.ceil(retryAfterMs / 1000))), "Cache-Control": "no-store" } });
}

/** Честные коды публичного API: 404 токен неизвестен, 403 виджет выключен, остальное — errorResponse. */
function widgetErrorResponse(e: unknown): Response {
  if (e instanceof ApiError && e.code === "not_found") return Response.json({ code: "not_found", message: e.message }, { status: 404 });
  if (e instanceof ApiError && e.code === "unavailable" && e.message.includes("выключен")) return Response.json({ code: "disabled", message: e.message }, { status: 403 });
  return errorResponse(e);
}
