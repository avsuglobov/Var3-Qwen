import { ApiError } from "@/lib/api/types";
import { sessionContextOf, guardApi } from "@/lib/server/auth";
import { errorResponse, readJsonBody } from "@/lib/server/store";
import { readAuthBlock, writeAuthBlock } from "@/lib/server/secrets";
import { generateTotpSecret, totpUri, verifyTotp } from "@/lib/server/totp";

/**
 * Двухфакторная аутентификация (TOTP, этап 29). POST {action}: "setup" — выдаёт новый секрет и
 * otpauth:// URI (секрет ещё не активен); "enable" {code} — подтверждает секрет кодом из
 * аутентификатора и включает 2FA; "disable" {code} — выключает (требуется действующий код).
 * Все три — для своей учётной записи под guardApi (любая роль — 2FA личное дело пользователя).
 */

/** GET /api/auth/totp — статус 2FA своей учётной записи. */
export async function GET(req: Request) {
  const denied = guardApi(req);
  if (denied) return denied;
  const ctx = sessionContextOf(req);
  if (!ctx) return Response.json({ enabled: false });
  return Response.json({ enabled: !!ctx.user.totpEnabled, hasSecret: !!ctx.user.totpSecret });
}

/** POST /api/auth/totp {action: "setup"|"enable"|"disable", code?} */
export async function POST(req: Request) {
  const denied = guardApi(req);
  if (denied) return denied;
  try {
    const ctx = sessionContextOf(req);
    if (!ctx) return Response.json({ message: "Сессия не найдена" }, { status: 401 });
    const body = (await readJsonBody(req)) as { action?: unknown; code?: unknown };
    const auth = readAuthBlock();
    if (!auth) throw new ApiError("validation", "Открытый режим без учётных записей — 2FA недоступна");
    const users = auth.users.map((u) => {
      if (u.id !== ctx.user.id) return u;
      if (body.action === "setup") {
        const secret = generateTotpSecret();
        return { ...u, totpSecret: secret, totpEnabled: false };
      }
      if (body.action === "enable") {
        if (!u.totpSecret) throw new ApiError("validation", "Сначала запросите секрет (setup)");
        if (typeof body.code !== "string" || !verifyTotp(u.totpSecret, body.code)) {
          throw new ApiError("validation", "Код не подошёл — проверьте время на устройстве и введите свежий код");
        }
        return { ...u, totpEnabled: true };
      }
      if (body.action === "disable") {
        if (!u.totpEnabled) throw new ApiError("validation", "2FA не включена");
        if (typeof body.code !== "string" || !u.totpSecret || !verifyTotp(u.totpSecret, body.code)) {
          throw new ApiError("validation", "Для отключения нужен действующий код из аутентификатора");
        }
        return { ...u, totpSecret: undefined, totpEnabled: false, totpLastStep: undefined };
      }
      throw new ApiError("validation", "Ожидается action: setup | enable | disable");
    });
    writeAuthBlock({ ...auth, users });
    const me = users.find((u) => u.id === ctx.user.id)!;
    if (body.action === "setup") {
      return Response.json({ ok: true, secret: me.totpSecret, otpauthUrl: totpUri(me.totpSecret!, me.login), enabled: false });
    }
    return Response.json({ ok: true, enabled: !!me.totpEnabled });
  } catch (e) {
    return errorResponse(e);
  }
}
