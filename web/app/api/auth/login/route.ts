import { ApiError } from "@/lib/api/types";
import { LOGIN_DELAY_MS, LOCKOUT_MAX_FAILS, clearFails, createSession, findUser, lockedUntilOf, registerFail, sessionCookieHeaders, verifySecret } from "@/lib/server/auth";
import { totpStepOf } from "@/lib/server/totp";
import { errorResponse, readJsonBody } from "@/lib/server/store";
import { readAuthBlock, writeAuthBlock } from "@/lib/server/secrets";

/**
 * POST /api/auth/login — вход: { login, password }. Неверные данные — 401 с задержкой 250 мс
 * (замедление перебора); 5 неудач подряд — логин блокируется на 15 минут (lockout, срок в ответе).
 * Для установок этапов 15–17, где пользователи ещё не созданы, работает старый вход по PIN:
 * { pin } — сессия открывает API и Настройки, где создаётся первый администратор.
 */
export async function POST(req: Request) {
  try {
    const body = (await readJsonBody(req)) as { login?: unknown; password?: unknown; pin?: unknown; code?: unknown };
    const auth = readAuthBlock();
    if (!auth || (auth.users.length === 0 && !auth.pinHash)) {
      throw new ApiError("validation", "Вход ещё не настроен — создайте первого администратора");
    }
    const fail = (message: string): Response => Response.json({ message }, { status: 401 });

    if (auth.users.length === 0) {
      // Миграция с PIN-установки: верный PIN открывает приложение до создания первого админа.
      if (typeof body.pin !== "string" || !verifySecret(body.pin, auth.pinSalt ?? "", auth.pinHash ?? "")) {
        await new Promise((resolve) => setTimeout(resolve, LOGIN_DELAY_MS));
        return fail("Неверный PIN");
      }
      const token = createSession(auth, "pending-pin");
      return Response.json({ ok: true }, { headers: sessionCookieHeaders(token) });
    }

    const login = typeof body.login === "string" ? body.login : "";
    const lockedUntil = lockedUntilOf(auth, login);
    if (lockedUntil) {
      const minutes = Math.max(1, Math.ceil((lockedUntil - Date.now()) / 60000));
      return fail(`Вход временно заблокирован — повторите через ~${minutes} мин`);
    }
    const user = findUser(auth, login);
    const ok = !!user && typeof body.password === "string" && verifySecret(body.password, user.passSalt, user.passHash);
    if (!ok) {
      await new Promise((resolve) => setTimeout(resolve, LOGIN_DELAY_MS));
      const next = registerFail(auth, login || "-");
      writeAuthBlock(next);
      if (lockedUntilOf(next, login || "-")) {
        return fail(`Вход временно заблокирован — ${LOCKOUT_MAX_FAILS} неудачных попыток подряд, повторите через 15 минут`);
      }
      return fail("Неверный логин или пароль");
    }
    // 2FA (этап 29): у пользователя включён TOTP — вход требует шестизначный код из аутентификатора.
    // Без кода — 401 с признаком totpRequired (клиент показывает поле кода); неверный код — 401
    // с задержкой, как неверный пароль (перебор кода замедляется так же). Replay-защита: шаг
    // использованного кода запоминается (totpLastStep), код этого или более старого шага повторно
    // не принимается — перехваченный код не даёт второй вход в течение окна его жизни.
    let authNow = auth;
    if (user.totpEnabled && user.totpSecret) {
      if (typeof body.code !== "string" || !body.code.trim()) {
        return Response.json({ message: "Введите код из аутентификатора", totpRequired: true }, { status: 401 });
      }
      const step = totpStepOf(user.totpSecret, body.code);
      if (step === null) {
        await new Promise((resolve) => setTimeout(resolve, LOGIN_DELAY_MS));
        return Response.json({ message: "Код не подошёл — введите свежий код из аутентификатора", totpRequired: true }, { status: 401 });
      }
      if (user.totpLastStep !== undefined && step <= user.totpLastStep) {
        await new Promise((resolve) => setTimeout(resolve, LOGIN_DELAY_MS));
        return Response.json({ message: "Код уже использован — введите свежий код из аутентификатора", totpRequired: true }, { status: 401 });
      }
      authNow = { ...auth, users: auth.users.map((u) => (u.id === user.id ? { ...u, totpLastStep: step } : u)) };
      writeAuthBlock(authNow);
    }
    const token = createSession(clearFails(authNow, login), user.id);
    return Response.json({ ok: true }, { headers: sessionCookieHeaders(token) });
  } catch (e) {
    return errorResponse(e);
  }
}
