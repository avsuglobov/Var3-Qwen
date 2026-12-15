import { ApiError } from "@/lib/api/types";
import {
  LOCKOUT_MAX_FAILS,
  clearFails,
  createSession,
  distinctIpCountOf,
  findUser,
  ipOf,
  lockedUntilOf,
  loginDelayMsOf,
  registerFail,
  sessionCookieHeaders,
  takeBruteforceAlert,
  tryConsumeBackupCode,
  verifySecret
} from "@/lib/server/auth";
import { emitEvent } from "@/lib/server/events/bus";
import { totpStepOf } from "@/lib/server/totp";
import { errorResponse, readJsonBody } from "@/lib/server/store";
import { readAuthBlock, writeAuthBlock } from "@/lib/server/secrets";
import { logAudit } from "@/lib/server/audit-log";

/**
 * POST /api/auth/login — вход: { login, password }. Неверные данные — 401 с растущей задержкой
 * (R4A: 0.25 с × неудачи логина, максимум 2 с — замедление перебора без блокировки логина).
 * R4A: 5 неудач блокируют пару «логин + IP» на 15 минут (lockout, срок в ответе); вход с другого
 * адреса при этом работает. Для установок этапов 15–17, где пользователи ещё не созданы, работает
 * старый вход по PIN: { pin } — сессия открывает API и Настройки, где создаётся первый администратор.
 * 2FA (этап 29): у пользователя включён TOTP — вход требует шестизначный код из аутентификатора
 * или одноразовый резервный код (R4A); использованный резервный код гасится, повторно не принимается.
 * Вход по резервному коду помечается в ответе usedBackupCode: true — интерфейс показывает
 * «Вход по резервному коду». После восстановления доступа скриптом admin:reset --reset-2fa
 * (секрет TOTP сброшен, 2FA включена, выпущены новые резервные коды) вход возможен
 * по паролю и резервному коду до повторного включения TOTP в Настройках.
 * Этап 2: вход, выход и каждая неудачная попытка фиксируются в журнале аудита
 * (auth.login / auth.login.failed / auth.logout) — пароли, хэши, коды 2FA и токены
 * НЕ логируются: только логин, факт 2FA/резервного кода и факт блокировки пары.
 */
export async function POST(req: Request) {
  try {
    const body = (await readJsonBody(req)) as { login?: unknown; password?: unknown; pin?: unknown; code?: unknown };
    const ip = ipOf(req);
    const auth = readAuthBlock();
    if (!auth || (auth.users.length === 0 && !auth.pinHash)) {
      throw new ApiError("validation", "Вход ещё не настроен — создайте первого администратора");
    }
    const fail = (message: string): Response => Response.json({ message }, { status: 401 });

    if (auth.users.length === 0) {
      // Миграция с PIN-установки: верный PIN открывает приложение до создания первого админа.
      if (typeof body.pin !== "string" || !verifySecret(body.pin, auth.pinSalt ?? "", auth.pinHash ?? "")) {
        await new Promise((resolve) => setTimeout(resolve, 250));
        // Этап 2: неудачная попытка (PIN-миграция) — в аудит; PIN не логируется.
        logAudit({ action: "auth.login.failed", targetType: "auth", targetId: "pin", summary: "Неудачная попытка входа по PIN (миграция)", req });
        return fail("Неверный PIN");
      }
      const token = createSession(auth, "pending-pin");
      logAudit({ action: "auth.login", targetType: "auth", targetId: "pin", summary: "Вход по PIN (миграция на учётные записи)", req });
      return Response.json({ ok: true }, { headers: sessionCookieHeaders(token, req) });
    }

    const login = typeof body.login === "string" ? body.login : "";
    const lockedUntil = lockedUntilOf(auth, login, ip);
    if (lockedUntil) {
      const minutes = Math.max(1, Math.ceil((lockedUntil - Date.now()) / 60000));
      return fail(`Вход временно заблокирован — повторите через ~${minutes} мин`);
    }
    const user = findUser(auth, login);
    const ok = !!user && typeof body.password === "string" && verifySecret(body.password, user.passSalt, user.passHash);
    if (!ok) {
      await new Promise((resolve) => setTimeout(resolve, loginDelayMsOf(auth, login)));
      const afterFail = registerFail(auth, login || "-", ip);
      const alerted = takeBruteforceAlert(afterFail, login || "-");
      writeAuthBlock(alerted.auth);
      // Этап 2: каждая неудачная попытка — в аудит (логин, факт блокировки пары;
      // пароль и его хэш НЕ логируются).
      const pairLocked = lockedUntilOf(alerted.auth, login || "-", ip) !== null;
      logAudit({
        action: "auth.login.failed",
        targetType: "auth",
        targetId: login || "-",
        summary: `Неудачная попытка входа: логин «${login || "-"}»${pairLocked ? ", пара «логин + IP» заблокирована на 15 минут" : ""}`,
        req
      });
      if (alerted.alert) {
        // Перебор логина администратора с разных адресов — запись в колокольчик; пароли в текст не попадают.
        // R5 (пункт 1.6): запись ЖДЁМ до ответа — критичное уведомление безопасности должно быть
        // сохранено к моменту, когда клиент (и e2e) увидит ответ; шина сама гасит сбои доставки.
        const ips = distinctIpCountOf(alerted.auth, login || "-");
        await emitEvent("auth.bruteforce", {
          text: `Много неудачных попыток входа: логин «${login}» перебирают с ${ips} разных IP-адресов за 15 минут`
        }).catch(() => { /* шина сама гасит сбои доставки */ });
      }
      if (lockedUntilOf(alerted.auth, login || "-", ip)) {
        return fail(`Вход временно заблокирован — ${LOCKOUT_MAX_FAILS} неудачных попыток с этого адреса, повторите через 15 минут`);
      }
      return fail("Неверный логин или пароль");
    }
    let authNow = auth;
    // 2FA (этап 29 + R4A): принимается код из аутентификатора или одноразовый резервный код.
    // Replay-защита TOTP: шаг использованного кода запоминается (totpLastStep), код этого или
    // более старого шага повторно не принимается. Резервный код при совпадении гасится —
    // повторно тот же код вход не открывает.
    let usedBackupCode = false;
    const needCode = (): Response =>
      Response.json({ message: "Введите код из аутентификатора или резервный код", totpRequired: true }, { status: 401 });
    if (user.totpEnabled && user.totpSecret) {
      const code = typeof body.code === "string" ? body.code.trim() : "";
      if (!code) return needCode();
      const step = totpStepOf(user.totpSecret, code);
      if (step !== null && user.totpLastStep !== undefined && step <= user.totpLastStep) {
        await new Promise((resolve) => setTimeout(resolve, loginDelayMsOf(auth, login)));
        return Response.json({ message: "Код уже использован — введите свежий код из аутентификатора", totpRequired: true }, { status: 401 });
      }
      if (step === null) {
        const withConsumed = tryConsumeBackupCode(user, code);
        if (!withConsumed) {
          await new Promise((resolve) => setTimeout(resolve, loginDelayMsOf(auth, login)));
          return Response.json({ message: "Код не подошёл — введите свежий код из аутентификатора или резервный код", totpRequired: true }, { status: 401 });
        }
        authNow = { ...auth, users: auth.users.map((u) => (u.id === user.id ? withConsumed : u)) };
        writeAuthBlock(authNow);
        usedBackupCode = true;
      } else {
        authNow = { ...auth, users: auth.users.map((u) => (u.id === user.id ? { ...u, totpLastStep: step } : u)) };
        writeAuthBlock(authNow);
      }
    } else if (user.totpEnabled && !user.totpSecret && (user.backupCodes ?? []).some((c) => !c.used)) {
      // admin:reset --reset-2fa: секрет TOTP сброшен, вход — только по одноразовому резервному коду
      // (печатался скриптом один раз при восстановлении доступа). До повторного включения TOTP.
      const code = typeof body.code === "string" ? body.code.trim() : "";
      if (!code) return needCode();
      const withConsumed = tryConsumeBackupCode(user, code);
      if (!withConsumed) {
        await new Promise((resolve) => setTimeout(resolve, loginDelayMsOf(auth, login)));
        return Response.json({ message: "Код не подошёл — введите резервный код из выпуска восстановления доступа", totpRequired: true }, { status: 401 });
      }
      authNow = { ...auth, users: auth.users.map((u) => (u.id === user.id ? withConsumed : u)) };
      writeAuthBlock(authNow);
      usedBackupCode = true;
    }
    const token = createSession(clearFails(authNow, login, ip), user.id);
    // Этап 2: успешный вход — в аудит (логин, способ подтверждения; пароли/коды не логируются).
    logAudit({
      action: "auth.login",
      targetType: "auth",
      targetId: user.id,
      summary: `Вход выполнен: логин «${user.login}»${usedBackupCode ? " (резервный код)" : user.totpEnabled ? " (2FA: код аутентификатора)" : ""}`,
      req
    });
    return Response.json({ ok: true, ...(usedBackupCode ? { usedBackupCode: true } : {}) }, { headers: sessionCookieHeaders(token, req) });
  } catch (e) {
    return errorResponse(e);
  }
}
