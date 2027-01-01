import { ApiError } from "@/lib/api/types";
import { createSession, createUser, ipOf, sessionCookieHeaders, validateLogin, validatePassword, verifySecret } from "@/lib/server/auth";
import { assertSetupCodeRate } from "@/lib/server/bootstrap-guard";
import { errorResponse, getServerStore, readJsonBody } from "@/lib/server/store";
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

/* Доппроверка Подэтапа 1 (§3): конкурентные запросы bootstrap сериализуются — обработка
   следующего запроса начинается только после завершения предыдущего, поэтому повторное
   чтение auth-блока видит пользователя, созданного первым запросом, и честно отвечает
   409 (без гонки «оба увидели пустой список — оба создали админа»). Развёртывание
   документировано как один инстанс процесса на каталог данных; для кластера инстансов
   гонку исключал бы внешний примитив, чего текущее развёртывание не предполагает. */
let bootstrapChain: Promise<unknown> = Promise.resolve();

export function POST(req: Request): Promise<Response> {
  const run = bootstrapChain.then(() => handleBootstrap(req));
  bootstrapChain = run.catch(() => undefined); // цепочка не рвётся на ошибке обработчика
  return run;
}

async function handleBootstrap(req: Request): Promise<Response> {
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
    // PostgreSQL SaaS installs must not create an unmapped legacy Workspace here.
    // Tenant registration/activation provisions the first customer Workspace through
    // the transactional Tenant control plane. Keep the historical bootstrap behavior
    // only for file/SQLite compatibility deployments.
    if (getServerStore().driver.name !== "postgres") {
      await ensureUserWorkspace(user.id);
    }
    const token = createSession(final, user.id);
    if (setupCodeChecked) consumeSetupCode(); // код одноразовый — файл удаляется после успеха
    return Response.json({ ok: true, user: { id: user.id, login: user.login, role: user.role } }, { headers: sessionCookieHeaders(token, req) });
  } catch (e) {
    return errorResponse(e);
  }
}
