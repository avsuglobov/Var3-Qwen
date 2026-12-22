import { errorResponse, readJsonBody } from "@/lib/server/store";
import { guardTenantApi } from "@/lib/server/auth";
import { readOutboundBlock, writeOutboundBlock } from "@/lib/server/hooks";
import { maskSecret } from "@/lib/server/secrets";
import { sendOutboundExport } from "@/lib/server/outbound";

/**
 * Выгрузка лидов наружу (этап 34): GET — состояние (URL виден, секрет маской, статусы),
 * PUT — сохранить приёмник (url, secret, intervalHours 0/24/168), POST {action:"send"} —
 * выгрузить сейчас. Изменения — менеджер или администратор; честные ошибки приёмника
 * пишутся в блок outbound и показываются в «Настройках».
 */

/** GET /api/outbound — состояние выгрузки. */
export async function GET(req: Request): Promise<Response> {
  const denied = await guardTenantApi(req);
  if (denied) return denied;
  try {
    const block = readOutboundBlock();
    if (!block) return Response.json({ configured: false, intervalHours: 0 });
    return Response.json({
      configured: true,
      url: block.url,
      secretMasked: block.secret ? maskSecret(block.secret) : null,
      intervalHours: block.intervalHours,
      lastSentAt: block.lastSentAt ?? null,
      lastCount: block.lastCount ?? null,
      lastError: block.lastError ?? null
    });
  } catch (e) {
    return errorResponse(e);
  }
}

/** PUT /api/outbound — сохранить приёмник и расписание. */
export async function PUT(req: Request): Promise<Response> {
  const denied = await guardTenantApi(req, "manager");
  if (denied) return denied;
  try {
    const body = await (await readJsonBody(req)) as { url?: unknown; secret?: unknown; intervalHours?: unknown; clearSecret?: unknown };
    const prev = readOutboundBlock();
    const url = typeof body.url === "string" ? body.url.trim() : prev?.url ?? "";
    if (!/^https?:\/\/.+/.test(url) || url.length > 500) {
      return Response.json({ code: "bad_request", message: "URL приёмника — http(s)://… до 500 знаков" }, { status: 400 });
    }
    const intervalHours = body.intervalHours === undefined ? prev?.intervalHours ?? 0 : body.intervalHours;
    if (intervalHours !== 0 && intervalHours !== 24 && intervalHours !== 168) {
      return Response.json({ code: "bad_request", message: "Интервал — 0 (выкл), 24 или 168 часов" }, { status: 400 });
    }
    let secret = prev?.secret;
    if (body.clearSecret === true) {
      secret = undefined;
    } else if (typeof body.secret === "string") {
      const s = body.secret.trim();
      // маска «••••1234» — не перезаписывать сохранённый секрет замаскированным значением;
      // секрет едет заголовком X-Export-Secret — только печатные ASCII (ByteString)
      if (s && !s.startsWith("••••")) {
        if (!/^[\x21-\x7E]{1,120}$/.test(s)) {
          return Response.json({ code: "bad_request", message: "Секрет — 1–120 печатных латинских символов/знаков без пробелов (уходит HTTP-заголовком)" }, { status: 400 });
        }
        secret = s;
      }
    }
    writeOutboundBlock({ url, secret, intervalHours, updatedAt: Date.now() });
    return Response.json({ ok: true, intervalHours, secretMasked: secret ? maskSecret(secret) : null });
  } catch (e) {
    return errorResponse(e);
  }
}

/** POST /api/outbound {action:"send"} — выгрузить сейчас (итог — в блоке outbound). */
export async function POST(req: Request): Promise<Response> {
  const denied = await guardTenantApi(req, "manager");
  if (denied) return denied;
  try {
    const body = await (await readJsonBody(req)) as { action?: unknown };
    if (body.action !== "send") {
      return Response.json({ code: "bad_request", message: "Ожидается {action: \"send\"}" }, { status: 400 });
    }
    return Response.json(await sendOutboundExport());
  } catch (e) {
    return errorResponse(e);
  }
}
