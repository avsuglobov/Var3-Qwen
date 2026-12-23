import { telegramPollTick } from "@/lib/server/telegram/ingest";
import { guardTenantApi } from "@/lib/server/auth";
import { errorResponse } from "@/lib/server/store";

/**
 * «Проверить Telegram сейчас» (этап 22): POST /api/telegram/poll — тот же тик, что у
 * планировщика, с немедленным результатом. manager и выше.
 */

export async function POST(req: Request) {
  const denied = await guardTenantApi(req);
  if (denied) return denied;
  try {
    const result = await telegramPollTick();
    return Response.json(result);
  } catch (e) {
    return errorResponse(e);
  }
}
