import { ApiError } from "@/lib/api/types";
import { createSession, createUser, ipOf, sessionCookieHeaders, validateLogin, validatePassword, verifySecret } from "@/lib/server/auth";
import { assertSetupCodeRate } from "@/lib/server/bootstrap-guard";
import { errorResponse, readJsonBody } from "@/lib/server/store";
import { readAuthBlock } from "@/lib/server/secrets";
import { bootstrapNeedsSetupCode, consumeSetupCode, readSetupCode, setupCodeMatches } from "@/lib/server/setup-token";
import { ensureUserWorkspace } from "@/lib/server/workspaces";

/**
 * POST /api/auth/bootstrap — создание первого администратора; работает только пока пользователей
 * нет. Для установок этапов 15–17 обязателен верный старый PIN ({ pin }) — подтверждение права
 * настраивать вход; PIN-хэш при этом удаляется (PIN отключается совсем, далее только пароли).
 * R4A: на свежей установке (нет пользователей и PIN-ветки) обязателен одноразовый код установки
 * ({ setupCode }) — он печатался в консоль при старте сервера и лежал в .data/setup-token;
 * проверка — constant-time, не чаще 5 попыток в минуту на IP, после успеха файл кода удаляется.
 * Ответ 200 ставит куку сессии нового админа.
 */
export async function POST(req: Request) {
  try {
    const body = (await readJsonBody(req)) as { login?: unknown; password?: unknown; password2?: unknown; pin?: unknown; setupCode?: unknown };
    const auth = readAuthBlock();
    if (auth && auth.users.length > 0) throw new ApiError("duplicate", "Пользователи уже созданы — используйте вход");
    let setupCodeChecked = false;
    if (bootstrapNeedsSetupCode()) {
      // R4A: перебор кода установки не бесплатен — не более 5 проверок в минуту на IP.
      assertSetupCodeRate(ipOf(req));
      const expected = readSetupCode();
      const provided = typeof body.setupCode === "string" ? body.setupCode.trim() : "";
      if (!expected || !provided || !setupCodeMatches(provided, expected)) {
        throw new ApiError("validation", "Неверный код установки — он выводится в консоль сервера при старте (docker compose logs app)");
      }
      setupCodeChecked = true;
    }
    const login = validateLogin(body.login);
    const password = validatePassword(body.password);
    if (body.password2 !== password) throw new ApiError("validation", "Пароль и подтверждение не совпадают");
    if (auth?.pinHash) {
      if (typeof body.pin !== "string" || !verifySecret(body.pin, auth.pinSalt ?? "", auth.pinHash)) {
        throw new ApiError("validation", "Укажите действующий PIN — он подтверждает право создать администратора");
      }
    }
    const base = auth ?? { users: [], sessions: [], fails: [], apiKeys: [], audit: [] };
    const { user, auth: withUser } = createUser(base, login, password, "admin");
    const final: typeof withUser = { ...withUser, pinHash: undefined, pinSalt: undefined }; // PIN отключается совсем
    // Промпт 1.1: bootstrap мультитенантности — первому администратору создаётся workspace
    // «Основное» (роль admin в workspace_members). Сессия стартует в default-режиме
    // (обратная совместимость: данные существующих установок лежат без суффикса workspace) —
    // в «Основное» пользователь переключается через POST /api/workspaces/switch.
    await ensureUserWorkspace(user.id);
    const token = createSession(final, user.id);
    if (setupCodeChecked) consumeSetupCode(); // код одноразовый — файл удаляется после успеха
    return Response.json({ ok: true, user: { id: user.id, login: user.login, role: user.role } }, { headers: sessionCookieHeaders(token, req) });
  } catch (e) {
    return errorResponse(e);
  }
}
