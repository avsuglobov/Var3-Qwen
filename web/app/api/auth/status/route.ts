import { readAuthBlock } from "@/lib/server/secrets";
import { openModeAllowed, sessionContextOf } from "@/lib/server/auth";
import { bootstrapNeedsSetupCode } from "@/lib/server/setup-token";

/**
 * GET /api/auth/status — состояние входа (открытый маршрут). mode: «open» — блока auth нет
 * и открытый режим разрешён (демо и e2e, вне production или AIWS_ALLOW_OPEN_MODE=1);
 * «setup» — Этап 2 (fail-closed): авторизация не настроена в production — открытого режима
 * нет, гейт показывает форму первого администратора (bootstrap), бизнес-API закрыт (503);
 * «pin» — блок от этапов 15–17, пользователи ещё не созданы, вход по PIN до bootstrap;
 * «users» — вход по логину/паролю. unlocked — есть живая сессия (или открытый режим);
 * user — логин и роль текущего пользователя (null — входа нет). Волна 4 (Шаг 15):
 * у пользователя отдаются email и часовой пояс профиля (не секреты — форма «Профиля»).
 * R4A: setupCodeRequired — bootstrap требует одноразовый код установки (свежая установка,
 * production или выданный .data/setup-token; PIN-миграция — без кода).
 */
export async function GET(req: Request) {
  const auth = readAuthBlock();
  const fresh = !auth || (auth.users.length === 0 && !auth.pinHash);
  const mode: "open" | "setup" | "pin" | "users" = fresh
    ? openModeAllowed()
      ? "open"
      : "setup"
    : auth.users.length === 0
      ? "pin"
      : "users";
  const ctx = sessionContextOf(req);
  return Response.json({
    mode,
    unlocked: mode === "open" || ctx !== null,
    user: ctx ? { login: ctx.user.login, role: ctx.user.role, email: ctx.user.email ?? null, timezone: ctx.user.timezone ?? null } : null,
    setupCodeRequired: bootstrapNeedsSetupCode()
  });
}
