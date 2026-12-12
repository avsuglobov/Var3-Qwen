import { guardApi } from "@/lib/server/auth";
import { readAvitoBlock, writeAvitoBlock } from "@/lib/server/secrets";
import { currentWorkspaceId, DEFAULT_WORKSPACE_ID } from "@/lib/server/workspaces/context";
import { errorResponse } from "@/lib/server/store";
import { avitoGetSelf, avitoRegisterWebhook, avitoErrorText } from "@/lib/server/avito/api";

/**
 * POST /api/avito/test (Волна 5, Шаг 21, только admin) — «Проверить подключение и подписать
 * вебхук» карточки «Авито (Мессенджер)»: OAuth2 client_credentials (токен кэшируется в блоке
 * avito с обновлением за 5 минут до expires_in), userId профиля при необходимости заполняется
 * через GET /core/v1/accounts/self, затем URL вебхука воркспейса регистрируется через
 * POST /messenger/v3/webhook (флаг webhookEnabled блока). Ошибка каждого шага — честный
 * ok:false с причиной; успех гасит lastError и ставит lastOkAt.
 */
export async function POST(req: Request): Promise<Response> {
  const denied = guardApi(req, "admin");
  if (denied) return denied;
  try {
    const block = readAvitoBlock();
    if (!block) return Response.json({ ok: false, detail: "Авито не настроен — сохраните clientId и clientSecret" }, { status: 400 });
    const ws = currentWorkspaceId() ?? DEFAULT_WORKSPACE_ID;
    const env = (process.env.AIWS_PUBLIC_URL ?? "").trim();
    const base = env || `${(req.headers.get("x-forwarded-proto") ?? "http").split(",")[0]?.trim() || "http"}://${req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "localhost:3000"}`;
    const webhookUrl = `${base.replace(/\/+$/, "")}/api/webhooks/avito/${encodeURIComponent(ws)}`;
    let updated = block;
    // userId не задан — получаем из профиля (accounts/self) и сохраняем в блок.
    if (!block.userId.trim()) {
      try {
        const self = await avitoGetSelf(block);
        updated = { ...updated, userId: String(self.id) };
        writeAvitoBlock(updated);
      } catch (e) {
        const detail = avitoErrorText(e);
        writeAvitoBlock({ ...updated, lastError: detail, ...(updated.lastOkAt ? { lastOkAt: updated.lastOkAt } : {}) });
        return Response.json({ ok: false, detail: `Подключение не удалось (accounts/self): ${detail}` });
      }
    }
    try {
      await avitoRegisterWebhook(updated, webhookUrl);
    } catch (e) {
      const detail = avitoErrorText(e);
      writeAvitoBlock({ ...updated, lastError: detail, webhookEnabled: false, ...(updated.lastOkAt ? { lastOkAt: updated.lastOkAt } : {}) });
      return Response.json({ ok: false, detail: `Токен получен, но вебхук не подписан: ${detail}` });
    }
    writeAvitoBlock({ ...updated, lastOkAt: Date.now(), lastError: undefined, webhookEnabled: true });
    return Response.json({
      ok: true,
      detail: `Подключение установлено: userId ${updated.userId}, вебхук подписан (${webhookUrl})`,
      userId: updated.userId,
      webhookUrl
    });
  } catch (e) {
    return errorResponse(e);
  }
}
