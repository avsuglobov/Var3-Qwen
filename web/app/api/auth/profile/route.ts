import { ApiError } from "@/lib/api/types";
import { guardSessionApi, hashSecret, newSalt, sessionContextOf, validatePassword, verifySecret } from "@/lib/server/auth";
import { errorResponse, readJsonBody } from "@/lib/server/store";
import { readAuthBlock, writeAuthBlock } from "@/lib/server/secrets";
import { logAudit } from "@/lib/server/audit-log";

/**
 * PATCH /api/auth/profile — профиль учётной записи (Волна 4, Шаг 15; самообслуживание).
 *
 * Что можно менять своей рукой (роль — любая):
 * - email (валидируется по форме, до 120 знаков; пустая строка — очистить);
 * - часовой пояс (IANA-строка до 64 знаков, «Europe/Moscow»; пустая — убрать, останется браузерный);
 * - пароль — ТОЛЬКО при верном currentPassword (verifySecret, timing-safe); новый пароль
 *   проходит ту же политику, что и при создании (не короче 10, хотя бы одна цифра),
 *   прочие сессии пользователя гасятся (текущая остаётся).
 *
 * Каждое изменение — запись аудита воркспейса (security.password / member.profile.update,
 * без значений паролей). Логин (имя учётной записи) — идентификатор входа, меняется
 * администратором в «Пользователях», себе пользователь его не меняет (честная пометка в UI).
 * Открытый режим (блока auth нет, демо/e2e) — честная ошибка 400: учётной записи нет.
 */
export async function PATCH(req: Request) {
  const denied = await guardSessionApi(req);
  if (denied) return denied;
  try {
    const ctx = sessionContextOf(req);
    const body = (await readJsonBody(req)) as { email?: unknown; timezone?: unknown; currentPassword?: unknown; newPassword?: unknown; newPassword2?: unknown };
    const auth = readAuthBlock();
    if (!ctx || !auth) {
      throw new ApiError("validation", "Учётная запись не создана — открытый режим демо. Профиль появится после создания первого администратора");
    }
    const user = auth.users.find((u) => u.id === ctx.user.id);
    if (!user) throw new ApiError("not_found", "Пользователь не найден");

    /* ------------------------------------------------------------ email и часовой пояс */
    let email = user.email;
    let timezone = user.timezone;
    let profileChanged = false;
    if (body.email !== undefined) {
      if (typeof body.email !== "string") throw new ApiError("validation", "Email должен быть строкой");
      const value = body.email.trim().slice(0, 120);
      if (value && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) {
        throw new ApiError("validation", "Некорректный email — ожидается «имя@домен.зона»");
      }
      email = value || undefined;
      profileChanged = true;
    }
    if (body.timezone !== undefined) {
      if (typeof body.timezone !== "string") throw new ApiError("validation", "Часовой пояс должен быть строкой");
      const value = body.timezone.trim().slice(0, 64);
      if (value && !/^[A-Za-z0-9_+-]+(\/[A-Za-z0-9_+-]+){0,2}$/.test(value)) {
        throw new ApiError("validation", "Некорректный часовой пояс — ожидается IANA-идентификатор, например Europe/Moscow");
      }
      timezone = value || undefined;
      profileChanged = true;
    }

    /* ----------------------------------------------------------------------- пароль */
    let nextAuth = auth;
    let passwordChanged = false;
    if (body.newPassword !== undefined || body.currentPassword !== undefined) {
      // Смена пароля требует текущий пароль — даже если в вызове нет новых полей.
      if (typeof body.currentPassword !== "string" || !body.currentPassword) {
        throw new ApiError("validation", "Для смены пароля нужен текущий пароль");
      }
      if (!verifySecret(body.currentPassword, user.passSalt, user.passHash)) {
        throw new ApiError("validation", "Текущий пароль неверный — смена не применена");
      }
      if (body.newPassword === undefined) throw new ApiError("validation", "Укажите новый пароль");
      const password = validatePassword(body.newPassword);
      if (body.newPassword2 !== password) throw new ApiError("validation", "Новый пароль и подтверждение не совпадают");
      if (verifySecret(password, user.passSalt, user.passHash)) {
        throw new ApiError("validation", "Новый пароль совпадает с текущим — придумайте другой");
      }
      const salt = newSalt();
      nextAuth = {
        ...auth,
        users: auth.users.map((u) => (u.id === user.id ? { ...u, passHash: hashSecret(password, salt), passSalt: salt } : u))
      };
      passwordChanged = true;
    }

    if (profileChanged) {
      nextAuth = { ...nextAuth, users: nextAuth.users.map((u) => (u.id === user.id ? { ...u, email, timezone } : u)) };
    }

    /* ------------------------------------------------- сохранение и гашение чужих сессий */
    if (passwordChanged) {
      // Прочие сессии пользователя гасятся (пароль мог утечь); текущая остаётся живой.
      const ownToken = ctx.session.token;
      nextAuth = { ...nextAuth, sessions: nextAuth.sessions.filter((s) => s.userId !== user.id || s.token === ownToken) };
    }
    if (passwordChanged || profileChanged) writeAuthBlock(nextAuth);

    if (passwordChanged) {
      logAudit({ action: "security.password", targetType: "user", targetId: user.id, summary: "Пользователь сменил свой пароль (текущий подтверждён); прочие сессии гашены", req });
    }
    if (profileChanged) {
      const parts: string[] = [];
      if (email !== user.email) parts.push(email ? `email: ${email}` : "email очищен");
      if (timezone !== user.timezone) parts.push(timezone ? `часовой пояс: ${timezone}` : "часовой пояс сброшен на браузерный");
      logAudit({ action: "member.profile.update", targetType: "user", targetId: user.id, summary: parts.length ? `Изменён профиль учётной записи: ${parts.join(", ")}` : "Профиль учётной записи сохранён без изменений", req });
    }

    return Response.json({
      login: user.login,
      role: user.role,
      email: email ?? null,
      timezone: timezone ?? null,
      passwordChanged,
      profileChanged
    });
  } catch (e) {
    return errorResponse(e);
  }
}
