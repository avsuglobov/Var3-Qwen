import { ApiError } from "@/lib/api/types";
import { guardTenantApi } from "@/lib/server/auth";
import { errorResponse, readJsonBody } from "@/lib/server/store";
import { readReportsBlock, writeReportsBlock } from "@/lib/server/secrets";
import { sendReportNow } from "@/lib/server/reports/report";

/**
 * Периодические отчёты на email (этап 25). GET — состояние блока (интервал, последняя
 * отправка, ошибка). PUT — интервал (менеджер и выше): 0 — выключено, 24 — ежедневно,
 * 168 — еженедельно; другое значение — честная 400. POST — «отправить сейчас» (админ:
 * письмо уходит получателям SMTP-канала этапа 20); результат честный {ok, message},
 * при отказе ошибка остаётся в lastError.
 */

/** GET /api/reports/settings — состояние отчётов. */
export async function GET(req: Request) {
  const denied = await guardTenantApi(req);
  if (denied) return denied;
  const block = readReportsBlock();
  return Response.json({
    intervalHours: block?.intervalHours ?? 0,
    lastSentAt: block?.lastSentAt ?? null,
    lastError: block?.lastError ?? null
  });
}

/** PUT /api/reports/settings — интервал периодической отправки (менеджер и выше). */
export async function PUT(req: Request) {
  const denied = await guardTenantApi(req);
  if (denied) return denied;
  try {
    const body = (await readJsonBody(req)) as { intervalHours?: unknown };
    const v = body.intervalHours;
    if (v !== 0 && v !== 24 && v !== 168) throw new ApiError("validation", "Интервал отчёта — 0 (выключено), 24 (ежедневно) или 168 (еженедельно) часов");
    writeReportsBlock({ intervalHours: v, lastSentAt: readReportsBlock()?.lastSentAt, lastError: readReportsBlock()?.lastError });
    return Response.json({ ok: true, intervalHours: v });
  } catch (e) {
    return errorResponse(e);
  }
}

/** POST /api/reports/settings — «отправить сейчас» (админ), честный {ok, message}. */
export async function POST(req: Request) {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  try {
    const result = await sendReportNow();
    return Response.json(result);
  } catch (e) {
    return errorResponse(e);
  }
}
