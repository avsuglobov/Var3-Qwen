import { ApiError } from "@/lib/api/types";
import { EVENT_CODES, EVENT_DEFS, notificationVisibleTo, type EventCode } from "@/lib/server/events/bus";
import { guardApi, sessionRole, apiContextOf } from "@/lib/server/auth";
import { errorResponse, getServerStore, readJsonBody } from "@/lib/server/store";
import { readEventsBlock, writeEventsBlock } from "@/lib/server/secrets";

/**
 * Центр уведомлений и подписки шины событий (этап 23). GET — записи NOTIFICATIONS, видимые
 * роли сессии (подписки по роли), непрочитанное сверху, плюс коды событий с тумблерами и
 * webhook-блок (URL не секрет, но редактируется только админом). PUT — три действия:
 * mark-all-read (любая роль — это состояние колокольчика, не данные), toggles (менеджер и
 * выше) и webhooks (только админ: адрес приёмника — секрет уровня интеграционных ключей).
 */

/** GET /api/events — колокольчик + подписки. */
export async function GET(req: Request) {
  const denied = guardApi(req);
  if (denied) return denied;
  try {
    const role = sessionRole(req) ?? "viewer";
    // Волна 4 (Шаг 17): адресные записи (упоминания в заметках) видны только их получателям
    const userId = apiContextOf(req)?.userId ?? null;
    const all = await getServerStore().api.notifications.list();
    const visible = all
      .filter((n) => notificationVisibleTo(n.roles, role, n.users, userId))
      .sort((a, b) => Number(a.read) - Number(b.read) || (b.type ?? "").localeCompare(a.type ?? ""));
    const block = readEventsBlock();
    return Response.json({
      role,
      notifications: visible,
      unread: visible.filter((n) => !n.read).length,
      codes: EVENT_CODES.map((code) => ({
        code,
        title: EVENT_DEFS[code].title,
        minRole: EVENT_DEFS[code].minRole,
        bell: block?.toggles?.[code]?.bell ?? true,
        webhook: block?.toggles?.[code]?.webhook ?? false
      })),
      webhooks: {
        enabled: block?.webhooks?.enabled ?? false,
        urls: block?.webhooks?.urls ?? [],
        lastError: block?.webhookLastError ?? null
      }
    });
  } catch (e) {
    return errorResponse(e);
  }
}

function isEventCode(value: unknown): value is EventCode {
  return typeof value === "string" && (EVENT_CODES as readonly string[]).includes(value);
}

function isHttpUrl(value: string): boolean {
  return /^https?:\/\/\S+$/.test(value);
}

/** PUT /api/events — { action: "mark-all-read" } | { code, channels } | { webhooks: { enabled, urls } }. */
export async function PUT(req: Request) {
  const denied = guardApi(req);
  if (denied) return denied;
  try {
    const body = (await readJsonBody(req)) as {
      action?: unknown;
      code?: unknown;
      channels?: { bell?: unknown; webhook?: unknown };
      webhooks?: { enabled?: unknown; urls?: unknown };
    };

    if (body.action === "mark-all-read") {
      // Отдельно от guardApi:viewer выше — отметка «прочитано» доступна любой роли (состояние UI).
      const role = sessionRole(req);
      if (!role) return Response.json({ message: "Требуется вход — сессия не найдена" }, { status: 401 });
      const userId = apiContextOf(req)?.userId ?? null;
      const api = getServerStore().api.notifications;
      const all = await api.list();
      for (const n of all.filter((x) => !x.read && notificationVisibleTo(x.roles, role, x.users, userId))) {
        await api.update(n.id, { read: true });
      }
      return Response.json({ ok: true });
    }

    if (body.code !== undefined) {
      if (!isEventCode(body.code)) throw new ApiError("validation", `Неизвестный код события: ${String(body.code).slice(0, 40)}`);
      const channels = body.channels ?? {};
      const patch: { bell?: boolean; webhook?: boolean } = {};
      if (channels.bell !== undefined) {
        if (typeof channels.bell !== "boolean") throw new ApiError("validation", "Тумблер bell должен быть булевым");
        patch.bell = channels.bell;
      }
      if (channels.webhook !== undefined) {
        if (typeof channels.webhook !== "boolean") throw new ApiError("validation", "Тумблер webhook должен быть булевым");
        patch.webhook = channels.webhook;
      }
      const block = readEventsBlock();
      const toggles = { ...(block?.toggles?.[body.code] ?? {}), ...patch };
      writeEventsBlock({ ...block, toggles: { ...(block?.toggles ?? {}), [body.code]: toggles } });
      return Response.json({ ok: true, toggles });
    }

    if (body.webhooks !== undefined) {
      const adminDenied = guardApi(req, "admin");
      if (adminDenied) return adminDenied;
      const enabled = body.webhooks.enabled;
      const urls = body.webhooks.urls;
      if (typeof enabled !== "boolean") throw new ApiError("validation", "Поле enabled должно быть булевым");
      if (!Array.isArray(urls) || urls.length > 3) throw new ApiError("validation", "Список URL: массив до 3 адресов");
      const clean = urls.map((u) => {
        if (typeof u !== "string" || !isHttpUrl(u.trim())) throw new ApiError("validation", `Адрес приёмника должен быть http(s) URL: ${String(u).slice(0, 60)}`);
        return u.trim().slice(0, 500);
      });
      const block = readEventsBlock();
      writeEventsBlock({ ...block, webhooks: { enabled, urls: clean }, webhookLastError: undefined });
      return Response.json({ ok: true, webhooks: { enabled, urls: clean } });
    }

    throw new ApiError("validation", "Пустое действие: нужен action=mark-all-read, code или webhooks");
  } catch (e) {
    return errorResponse(e);
  }
}
