import { ApiError } from "@/lib/api/types";
import { guardSessionApi, newBackupCodeEntries, generateBackupCodes, sessionContextOf, verifySecret } from "@/lib/server/auth";
import { errorResponse, readJsonBody } from "@/lib/server/store";
import { readAuthBlock, writeAuthBlock } from "@/lib/server/secrets";
import { generateTotpSecret, totpUri, verifyTotp } from "@/lib/server/totp";
import { logAudit } from "@/lib/server/audit-log";

/**
 * Двухфакторная аутентификация (TOTP, этап 29) и резервные коды (R4A). POST {action}:
 * "setup" — выдаёт новый секрет и otpauth:// URI (секрет ещё не активен); "enable" {code} —
 * подтверждает секрет кодом из аутентификатора, включает 2FA и выпускает 10 одноразовых
 * резервных кодов формата xxxxx-xxxxx (в ответе — единственный раз в открытом виде, в
 * secrets.json остаются только scrypt-хэши); "disable" {code} — выключает (требуется
 * действующий код) и удаляет резервные коды; "regenerate" {password} — по текущему паролю
 * отзывает прежние коды и выпускает новые (старые хэши удаляются).
 * Все четыре — для своей учётной записи под guardSessionApi (любая роль — 2FA личное дело пользователя).
 */

/** GET /api/auth/totp — статус 2FA своей учётной записи. */
export async function GET(req: Request) {
  const denied = await guardSessionApi(req);
  if (denied) return denied;
  const ctx = sessionContextOf(req);
  if (!ctx) return Response.json({ enabled: false });
  return Response.json({ enabled: !!ctx.user.totpEnabled, hasSecret: !!ctx.user.totpSecret, hasBackupCodes: (ctx.user.backupCodes ?? []).some((c) => !c.used) });
}

/** POST /api/auth/totp {action: "setup"|"enable"|"disable"|"regenerate", code?, password?} */
export async function POST(req: Request) {
  const denied = await guardSessionApi(req);
  if (denied) return denied;
  try {
    const ctx = sessionContextOf(req);
    if (!ctx) return Response.json({ message: "Сессия не найдена" }, { status: 401 });
    const body = (await readJsonBody(req)) as { action?: unknown; code?: unknown; password?: unknown };
    const auth = readAuthBlock();
    if (!auth) throw new ApiError("validation", "Открытый режим без учётных записей — 2FA недоступна");
    let issuedCodes: string[] | null = null;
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
        // R4A: при включении 2FA выпускается набор одноразовых резервных кодов; открытым
        // текстом они возвращаются только в этом ответе — в secrets.json остаются хэши.
        issuedCodes = generateBackupCodes();
        return { ...u, totpEnabled: true, backupCodes: newBackupCodeEntries(issuedCodes) };
      }
      if (body.action === "disable") {
        if (!u.totpEnabled) throw new ApiError("validation", "2FA не включена");
        if (typeof body.code !== "string" || !u.totpSecret || !verifyTotp(u.totpSecret, body.code)) {
          throw new ApiError("validation", "Для отключения нужен действующий код из аутентификатора");
        }
        return { ...u, totpSecret: undefined, totpEnabled: false, totpLastStep: undefined, backupCodes: undefined };
      }
      if (body.action === "regenerate") {
        // R4A: перевыпуск резервных кодов подтверждается текущим паролем; прежние коды
        // (включая непогашенные) удаляются, выпускается новый набор.
        if (!u.totpEnabled) throw new ApiError("validation", "2FA не включена — резервные коды выпускаются при включении");
        if (typeof body.password !== "string" || !verifySecret(body.password, u.passSalt, u.passHash)) {
          throw new ApiError("validation", "Неверный текущий пароль — перевыпуск резервных кодов им подтверждается");
        }
        issuedCodes = generateBackupCodes();
        return { ...u, backupCodes: newBackupCodeEntries(issuedCodes) };
      }
      throw new ApiError("validation", "Ожидается action: setup | enable | disable | regenerate");
    });
    writeAuthBlock({ ...auth, users });
    const me = users.find((u) => u.id === ctx.user.id)!;
    // Волна 3 (Шаг 10): настройка 2FA — событие аудита; секреты и коды в описание не попадают.
    const actionText = body.action === "setup" ? "запрошен секрет 2FA" : body.action === "enable" ? "2FA включена" : body.action === "disable" ? "2FA выключена" : "резервные коды 2FA перевыпущены";
    logAudit({ action: "security.2fa", targetType: "user", targetId: me.id, summary: `${actionText} для «${me.login}»`, req });
    if (body.action === "setup") {
      return Response.json({ ok: true, secret: me.totpSecret, otpauthUrl: totpUri(me.totpSecret!, me.login), enabled: false });
    }
    return Response.json({ ok: true, enabled: !!me.totpEnabled, ...(issuedCodes ? { codes: issuedCodes } : {}) });
  } catch (e) {
    return errorResponse(e);
  }
}
