import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { ApiError } from "@/lib/api/types";
import type { AuthBlock, AuthFail, AuthSession, BackupCodeEntry, LoginTrace, UserAccount } from "@/lib/integrations/types";
import { readAuthBlock, writeAuthBlock } from "@/lib/server/secrets";
import { DEFAULT_WORKSPACE_ID, WORKSPACE_ID_RE, enterWorkspaceContext, runWithWorkspace, updateWorkspaceContext, workspaceContext } from "@/lib/server/workspaces/context";
import { hasRuntimePlatformOperatorGrant, resolveRuntimeTenantRequestContext } from "@/lib/server/tenant-context-store";
import type { TenantRequestContext } from "@/lib/server/tenant-context";

/**
 * Защита API (этап 18): вход по логину и паролю с ролями admin/manager/viewer вместо общего
 * PIN этапа 15. Учётные записи, сессии и счётчики неудачных входов хранятся в блоке auth
 * файла .data/secrets.json — рядом с ключами, вне снимка данных и экспорта. Сессия — случайный
 * токен в HttpOnly-cookie, TTL 7 дней; logout удаляет токен из secrets.json.
 * R4A, семантика блокировки: счётчик неудач ведётся по паре «логин + IP» — 5 неудач этой пары
 * блокируют её на 15 минут (lockout, снимается автоматически; успех сбрасывает счётчик пары).
 * Реальный пользователь с другого адреса чужим перебором не блокируется. Дополнительно по
 * логину (без блокировки) растёт задержка ответа при неверном пароле — 0.25 с за неудачу,
 * максимум 2 с; перебор одного логина-администратора с ≥3 разных IP за 15 минут даёт запись
 * «много неудачных попыток входа» в колокольчик (не чаще одной за 15 минут).
 * 2FA (этап 29) и резервные коды (R4A): вход с включённой 2FA принимает код из аутентификатора
 * или одноразовый резервный код формата xxxxx-xxxxx; резервные коды хранятся только scrypt-хэшами
 * с индивидуальной солью, использованный гасится, перевыпуск удаляет прежние.
 * Роли: viewer — только чтение (GET/HEAD), manager — всё, кроме админ-группы маршрутов,
 * admin — всё, включая /api/debug, /api/data/reset|import и управление пользователями.
 * Совместимость: при отсутствии блока auth в secrets.json API открыт (демо-режим и e2e),
 * но ТОЛЬКО вне production или при явном AIWS_ALLOW_OPEN_MODE=1 (этап 2, fail-closed):
 * в production без настройки guard честно отвечает 503 — отсутствие auth-конфигурации
 * больше не открывает бизнес-API;
 * блок с PIN-хэшем от этапов 15–17, но без пользователей — вход по PIN до создания админа
 * (POST /api/auth/bootstrap), после чего PIN-хэш удаляется. Промпт 1.1 (Этап 1): мультитенантность —
 * один инстанс обслуживает несколько компаний: сессия несёт активный workspaceId; bootstrap первого
 * администратора и вход создают/назначают workspace («Основное»), переключение — POST /api/workspaces/switch;
 * guardApi устанавливает контекст арендатора { userId, role, workspaceId } для всего маршрута.
 */

export type Role = "admin" | "manager" | "viewer";

export const SESSION_COOKIE = "aiws_session";
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const LOGIN_DELAY_MS = 250;
/** R4A: потолок растущей задержки ответа по логину (0.25 с × неудачи, максимум 2 с). */
export const LOGIN_DELAY_MAX_MS = 2000;
export const LOCKOUT_MAX_FAILS = 5;
export const LOCKOUT_MS = 15 * 60 * 1000;
/** R4A: алерт перебора — неудачи с этого числа разных IP за окно 15 минут по логину админа. */
export const BRUTEFORCE_MIN_IPS = 3;
/** R4A: не чаще одной записи «много неудачных попыток входа» за это окно. */
export const BRUTEFORCE_NOTIFY_THROTTLE_MS = 15 * 60 * 1000;
export const PASSWORD_MIN = 10;
export const LOGIN_MIN = 3;
export const LOGIN_MAX = 40;
/** PIN остаётся только как способ миграции с установок этапов 15–17. */
export const PIN_MIN = 4;
export const PIN_MAX = 12;
export const ROLES: Role[] = ["admin", "manager", "viewer"];

/* -------------------------------------------------------------- пароли и логины */

/** scrypt-хэш секрета (пароль или PIN) с солью (32 байта, hex). */
export function hashSecret(secret: string, salt: string): string {
  return scryptSync(secret, salt, 32).toString("hex");
}

/** Сверка секрета с хэшем — за постоянное время (timingSafeEqual). */
export function verifySecret(secret: string, salt: string, stored: string): boolean {
  const storedBuf = Buffer.from(stored, "hex");
  const computed = scryptSync(secret, salt, 32);
  return storedBuf.length === computed.length && timingSafeEqual(storedBuf, computed);
}

/** Соль для нового хэша — 16 случайных байт, hex. */
export function newSalt(): string {
  return randomBytes(16).toString("hex");
}

/** Валидация логина: 3–40 знаков, латиница/цифры/точка/подчёркивание/дефис; иначе 400. */
export function validateLogin(login: unknown): string {
  if (typeof login !== "string" || !/^[A-Za-z0-9._-]{3,40}$/.test(login)) {
    throw new ApiError("validation", `Логин: от ${LOGIN_MIN} до ${LOGIN_MAX} знаков — латиница, цифры, точка, подчёркивание, дефис`);
  }
  return login;
}

/** Валидация PIN (миграция): строка от 4 до 12 знаков; иначе 400. */
export function validatePin(pin: unknown): string {
  if (typeof pin !== "string" || pin.length < PIN_MIN || pin.length > PIN_MAX) {
    throw new ApiError("validation", `PIN должен быть строкой от ${PIN_MIN} до ${PIN_MAX} знаков`);
  }
  return pin;
}

/** Валидация пароля: от 10 знаков и хотя бы одна цифра; иначе 400. */
export function validatePassword(password: unknown): string {
  if (typeof password !== "string" || password.length < PASSWORD_MIN || password.length > 100) {
    throw new ApiError("validation", `Пароль должен быть не короче ${PASSWORD_MIN} знаков`);
  }
  if (!/\d/.test(password)) throw new ApiError("validation", "Пароль должен содержать хотя бы одну цифру");
  return password;
}

/** Валидация роли из строки; иначе 400. */
export function validateRole(role: unknown): Role {
  if (typeof role !== "string" || !ROLES.includes(role as Role)) {
    throw new ApiError("validation", `Роль должна быть одной из: ${ROLES.join(", ")}`);
  }
  return role as Role;
}

/* -------------------------------------------------------------- пользователи */

export function findUser(auth: AuthBlock, login: string): UserAccount | undefined {
  return auth.users.find((u) => u.login === login);
}

/** Создаёт пользователя: логин уникален (без учёта регистра), пароль по правилам; возвращает новую запись и обновлённый блок. */
export function createUser(auth: AuthBlock, login: string, password: string, role: Role): { user: UserAccount; auth: AuthBlock } {
  if (auth.users.some((u) => u.login.toLowerCase() === login.toLowerCase())) {
    throw new ApiError("duplicate", "Пользователь с таким логином уже есть");
  }
  const salt = newSalt();
  const user: UserAccount = {
    id: randomUUID(),
    login,
    passHash: hashSecret(password, salt),
    passSalt: salt,
    role,
    createdAt: Date.now()
  };
  return { user, auth: { ...auth, users: [...auth.users, user] } };
}

/* -------------------------------------------------------------- резервные коды 2FA (R4A) */

/** Алфавит резервных кодов: без похожих символов (I, L, O, 0, 1). */
export const BACKUP_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
/** Резервных кодов в выпуске. */
export const BACKUP_CODES_COUNT = 10;

/** Одноразовый резервный код формата xxxxx-xxxxx (криптостойкий randomBytes, алфавит без похожих символов). */
export function generateBackupCodes(count = BACKUP_CODES_COUNT): string[] {
  const codes: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const bytes = randomBytes(10);
    const chunk = (offset: number): string =>
      Array.from({ length: 5 }, (_, k) => BACKUP_ALPHABET[bytes[offset + k] % BACKUP_ALPHABET.length]).join("");
    codes.push(`${chunk(0)}-${chunk(5)}`);
  }
  return codes;
}

/** Нормализация введённого кода: верхний регистр, без дефисов и пробелов. */
export function normalizeBackupCode(code: string): string {
  return (code ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** Выпуск нового набора: в auth-блок уходят только scrypt-хэши с индивидуальной солью. */
export function newBackupCodeEntries(codes: string[]): BackupCodeEntry[] {
  const now = Date.now();
  return codes.map((code) => {
    const salt = newSalt();
    return { hash: hashSecret(normalizeBackupCode(code), salt), salt, used: false, createdAt: now };
  });
}

/**
 * Сверяет код с непогашенными резервными кодами пользователя; при совпадении возвращает
 * копию записи пользователя с погашенным кодом (повторно он не принимается), иначе null.
 */
export function tryConsumeBackupCode(user: UserAccount, code: string): UserAccount | null {
  const norm = normalizeBackupCode(code);
  if (!/^[A-Z0-9]{10}$/.test(norm)) return null;
  const codes = user.backupCodes ?? [];
  for (let i = 0; i < codes.length; i += 1) {
    const entry = codes[i];
    if (entry.used) continue;
    if (verifySecret(norm, entry.salt, entry.hash)) {
      return { ...user, backupCodes: codes.map((c, j) => (j === i ? { ...c, used: true } : c)) };
    }
  }
  return null;
}

/* -------------------------------------------------------------- lockout (R4A: пара «логин + IP») */

/** IP клиента из заголовков прокси: первое значение x-forwarded-for, затем x-real-ip, иначе «-». */
export function ipOf(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const real = req.headers.get("x-real-ip");
  if (real && real.trim()) return real.trim().slice(0, 64);
  return "-";
}

/** Активная блокировка пары «логин + IP»? Возвращает момент снятия или null. */
export function lockedUntilOf(auth: AuthBlock, login: string, ip: string): number | null {
  const fail = auth.fails.find((f) => f.login === login && (f.ip ?? undefined) === (ip || undefined));
  return fail?.lockedUntil && fail.lockedUntil > Date.now() ? fail.lockedUntil : null;
}

/**
 * Регистрирует неудачный вход: 5-я подряд для пары «логин + IP» ставит блокировку на 15 минут.
 * Параллельно пополняется трассировка логина (растущая задержка и алерт перебора с разных IP).
 */
export function registerFail(auth: AuthBlock, login: string, ip: string): AuthBlock {
  const now = Date.now();
  const pairIp = ip || undefined;
  const samePair = (f: AuthFail): boolean => f.login === login && (f.ip ?? undefined) === pairIp;
  const prev = auth.fails.find(samePair);
  const alive = prev && (!prev.lockedUntil || prev.lockedUntil <= now);
  const count = alive ? prev!.count + 1 : 1;
  const next: AuthFail = {
    login,
    ...(pairIp ? { ip: pairIp } : {}),
    count,
    ...(count >= LOCKOUT_MAX_FAILS ? { lockedUntil: now + LOCKOUT_MS } : {})
  };
  const fails = [...auth.fails.filter((f) => !samePair(f)), next].slice(-50);
  return { ...auth, fails, loginTrace: updateLoginTrace(auth, login, ip, now) };
}

/** Окно алерта перебора: неудачи старше этого срока перестают считаться. */
const TRACE_WINDOW_MS = LOCKOUT_MS;

function updateLoginTrace(auth: AuthBlock, login: string, ip: string, now: number): LoginTrace[] {
  const rest = (auth.loginTrace ?? []).filter((t) => t.login !== login);
  const prev = (auth.loginTrace ?? []).find((t) => t.login === login);
  const ips = (prev?.ips ?? []).filter((x) => now - x.at < TRACE_WINDOW_MS && x.ip !== ip);
  ips.push({ ip: ip || "-", at: now });
  return [...rest, { login, fails: Math.min((prev?.fails ?? 0) + 1, 99999), ips: ips.slice(-30), notifiedAt: prev?.notifiedAt }].slice(-50);
}

/** Сколько разных IP с неудачами у логина за последние 15 минут. */
export function distinctIpCountOf(auth: AuthBlock, login: string, now = Date.now()): number {
  const trace = auth.loginTrace?.find((t) => t.login === login);
  return trace ? new Set(trace.ips.filter((x) => now - x.at < TRACE_WINDOW_MS).map((x) => x.ip)).size : 0;
}

/**
 * Пора ли записать «много неудачных попыток входа»: логин админа, ≥3 разных IP за 15 минут,
 * и по этому логину запись ещё не делалась в последние 15 минут. Обновляет notifiedAt.
 */
export function takeBruteforceAlert(auth: AuthBlock, login: string): { auth: AuthBlock; alert: boolean } {
  const user = findUser(auth, login);
  const trace = auth.loginTrace?.find((t) => t.login === login);
  if (!user || user.role !== "admin" || !trace) return { auth, alert: false };
  const now = Date.now();
  if (trace.notifiedAt && now - trace.notifiedAt < BRUTEFORCE_NOTIFY_THROTTLE_MS) return { auth, alert: false };
  if (distinctIpCountOf(auth, login, now) < BRUTEFORCE_MIN_IPS) return { auth, alert: false };
  return {
    auth: { ...auth, loginTrace: (auth.loginTrace ?? []).map((t) => (t.login === login ? { ...t, notifiedAt: now } : t)) },
    alert: true
  };
}

/** Растущая задержка ответа при неверном пароле: 0.25 с × (неудачи логина + 1), максимум 2 с. */
export function loginDelayMsOf(auth: AuthBlock, login: string): number {
  const fails = auth.loginTrace?.find((t) => t.login === login)?.fails ?? 0;
  return Math.min(LOGIN_DELAY_MAX_MS, (fails + 1) * LOGIN_DELAY_MS);
}

/**
 * Успешный вход: счётчик неудач и задержка логина сбрасываются (и счётчик пары «логин + IP»
 * этого адреса). Чужие пары (например, блокировка переборщика с другого IP) не трогаются,
 * история IP остаётся — алерт перебора продолжает работать.
 */
export function clearFails(auth: AuthBlock, login: string, ip: string): AuthBlock {
  const pairIp = ip || undefined;
  return {
    ...auth,
    fails: auth.fails.filter((f) => !(f.login === login && (f.ip ?? undefined) === pairIp)),
    loginTrace: (auth.loginTrace ?? []).map((t) => (t.login === login ? { ...t, fails: 0 } : t))
  };
}

/* -------------------------------------------------------------- сессии */

export function isSessionAlive(s: AuthSession, now: number): boolean {
  return now - s.createdAt < SESSION_TTL_MS;
}

/** Создаёт сессию пользователя: новый токен добавляется в secrets.json (истёкшие вытесняются, максимум 20).
 *  Промпт 1.1: сессия несёт активный workspace арендатора (переключается POST /api/workspaces/switch). */
export function createSession(auth: AuthBlock, userId: string, workspaceId?: string): string {
  const now = Date.now();
  const token = randomUUID().replaceAll("-", "") + randomUUID().replaceAll("-", "");
  const alive = auth.sessions.filter((s) => isSessionAlive(s, now)).slice(-19);
  const session: AuthSession = { token, userId, createdAt: now, ...(workspaceId ? { workspaceId } : {}) };
  writeAuthBlock({ ...auth, sessions: [...alive, session] });
  return token;
}

/** Переключение активного workspace живой сессии (membership проверяет вызывающий маршрут). */
export function switchSessionWorkspace(auth: AuthBlock, token: string, workspaceId: string): AuthBlock {
  return { ...auth, sessions: auth.sessions.map((s) => (s.token === token ? { ...s, workspaceId } : s)) };
}

/** Удаляет сессию (logout) — токен больше не открывает API. */
export function dropSession(auth: AuthBlock, token: string): void {
  writeAuthBlock({ ...auth, sessions: auth.sessions.filter((s) => s.token !== token) });
}

/** Удаляет все сессии пользователя (например, при смене роли или удалении учётной записи). */
export function dropUserSessions(auth: AuthBlock, userId: string): AuthBlock {
  return { ...auth, sessions: auth.sessions.filter((s) => s.userId !== userId) };
}

/** Токен сессии из cookie-заголовка; null — куки нет. */
export function sessionTokenOf(req: Request): string | null {
  const raw = req.headers.get("cookie");
  if (!raw) return null;
  for (const part of raw.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === SESSION_COOKIE && rest.length > 0) return rest.join("=");
  }
  return null;
}

export interface SessionContext {
  auth: AuthBlock;
  session: AuthSession;
  user: UserAccount;
  /** Активный workspace сессии (Промпт 1.1); null — default-режим совместимости. */
  workspaceId: string | null;
}

/**
 * Живая сессия запроса: токен в куке, TTL не истёк, пользователь существует и не удалён.
 * null — входа нет. Блок auth отсутствует → открытый режим (демо/e2e), null.
 */
export function sessionContextOf(req: Request): SessionContext | null {
  const auth = readAuthBlock();
  if (!auth) return null;
  const token = sessionTokenOf(req);
  if (!token) return null;
  const now = Date.now();
  const session = auth.sessions.find((s) => s.token === token && isSessionAlive(s, now));
  if (!session) return null;
  const workspaceId = session.workspaceId && WORKSPACE_ID_RE.test(session.workspaceId) ? session.workspaceId : null;
  const user = auth.users.find((u) => u.id === session.userId);
  if (!user) {
    // Миграционная сессия по PIN (этапы 15–17 → 18): права админа, живёт только пока
    // пользователи не созданы и PIN-хэш на месте; после bootstrap гаснет сама.
    if (session.userId === "pending-pin" && auth.users.length === 0 && auth.pinHash) {
      return { auth, session, user: { id: "pending-pin", login: "migration", passHash: "", passSalt: "", role: "admin", createdAt: session.createdAt }, workspaceId };
    }
    return null;
  }
  return { auth, session, user, workspaceId };
}

/** Разблокирован ли запрос: блока auth нет (открытый режим) или сессия живая и пользователь существует. */
export function isUnlocked(req: Request): boolean {
  return sessionContextOf(req) !== null;
}

const unauthorized = (): Response =>
  Response.json({ message: "Требуется вход — сессия не найдена или истекла" }, { status: 401 });

/**
 * Этап 2 (fail-closed): открытый режим (блока auth нет — всё без входа) разрешён ТОЛЬКО вне
 * production (локальная разработка, юнит-тесты) или при явном AIWS_ALLOW_OPEN_MODE=1.
 * Флаг-«0» запрещает открытый режим даже там, где он разрешён по умолчанию; значение кроме
 * «1» (в том числе «0» и мусор) в production открытый режим не включает. Уже настроенная
 * система флагом не ослабляется: при наличии блока auth доступ всегда по сессии.
 */
export function openModeAllowed(): boolean {
  if (process.env.NODE_ENV !== "production") return process.env.AIWS_ALLOW_OPEN_MODE !== "0";
  return process.env.AIWS_ALLOW_OPEN_MODE === "1";
}

/**
 * Этап 2 (fail-closed): честный отказ для production при не настроенной авторизации —
 * 503 вместо молчаливого открытого доступа. Служебные маршруты (/api/auth/status, вход,
 * bootstrap, /api/health) этот guard не проходят и продолжают работать: гейт показывает
 * экран первичной настройки.
 */
export function authNotConfiguredResponse(): Response {
  return Response.json(
    {
      message:
        "Авторизация не настроена — доступ к API закрыт (fail-closed). Выполните первичную настройку: первый администратор создаётся на экране входа (bootstrap)."
    },
    { status: 503 }
  );
}

/**
 * Контекст API-запроса: идентификатор пользователя из сессии и роль из уже
 * авторизованного Tenant ALS-контекста. Глобальная роль аккаунта не является
 * fallback для Workspace и не может использоваться как tenant authorization.
 */
export function apiContextOf(req: Request): { userId: string; role: Role | null; workspaceId: string | null } | null {
  const ctx = sessionContextOf(req);
  if (!ctx) return null;
  const requestContext = workspaceContext();
  if (!requestContext || requestContext.userId !== ctx.user.id || requestContext.workspaceId !== ctx.workspaceId) {
    return { userId: ctx.user.id, role: null, workspaceId: ctx.workspaceId };
  }
  return { userId: ctx.user.id, role: requestContext.role, workspaceId: requestContext.workspaceId };
}

/** Session-only guard for personal account security endpoints that do not access Tenant data. */
export async function guardSessionApi(req: Request): Promise<Response | null> {
  if (readAuthBlock() === null) {
    return openModeAllowed() ? null : authNotConfiguredResponse();
  }
  return sessionContextOf(req) ? null : unauthorized();
}

/**
 * Guard маршрута: null — запрос разрешён; Response — 401 (нет входа) или 403 (роль не подходит).
 * required === "admin" — только админ (админ-группа: debug, reset, import, пользователи).
 * required === "manager" — менеджер и выше (этап 25: выгрузка CSV/XLSX всей клиентской базы —
 * действие уровня экспорта данных; viewer-у достаточно чтения разделов).
 * Без required: viewer допускается только на чтение (GET/HEAD), manager и admin — на всё.
 * В открытом режиме (нет блока auth) разрешает всё — так живут демо и e2e.
 *
 * Промпт 1.1: при разрешённом доступе guard УСТАНАВЛИВАЕТ контекст арендатора
 * { userId, role, workspaceId } (als.enterWith — до первого await маршрута): все обращения
 * к store/secrets в маршруте попадают в данные активного workspace; роль — membership-роль
 * в workspace (workspace_members, admin/manager/viewer), без membership — глобальная роль.
 */
export async function guardApi(req: Request, required?: "admin" | "manager"): Promise<Response | null> {
  if (readAuthBlock() === null) {
    // Этап 2 (fail-closed): открытый режим — только вне production или с явным
    // AIWS_ALLOW_OPEN_MODE=1; в production без настройки — честный 503, а не открытый API.
    if (openModeAllowed()) return null;
    return authNotConfiguredResponse();
  }
  const ctx = sessionContextOf(req);
  if (!ctx) return unauthorized();
  if (!ctx.workspaceId) {
    return Response.json({ message: "Активное Workspace не выбрано; доступ к данным Tenant запрещён" }, { status: 403 });
  }
  // Establish ALS before the first await: the route handler continuation inherits this store.
  // The durable authorization result is merged into the same store after the lookup.
  enterWorkspaceContext(ctx.workspaceId, { userId: ctx.user.id, role: null });
  let tenantContext: TenantRequestContext | null;
  try {
    tenantContext = await resolveRuntimeTenantRequestContext(ctx.user.id, ctx.workspaceId);
  } catch {
    return Response.json({ message: "Проверка Tenant-доступа временно недоступна" }, { status: 503 });
  }
  if (!tenantContext) {
    return Response.json({ message: "Нет активного членства или подтверждённой привязки Workspace к Tenant" }, { status: 403 });
  }
  const role: Role = tenantContext.workspaceRole;
  if (required === "admin" && role !== "admin") {
    return Response.json({ message: "Недостаточно прав — нужно быть администратором" }, { status: 403 });
  }
  if (required === "manager" && role !== "admin" && role !== "manager") {
    return Response.json({ message: "Недостаточно прав — нужно быть менеджером или администратором" }, { status: 403 });
  }
  if (!required && role === "viewer" && req.method !== "GET" && req.method !== "HEAD") {
    return Response.json({ message: "Роль «наблюдатель» — доступно только чтение" }, { status: 403 });
  }
  // Mutate the inherited ALS store; enterWith after an await would not reach the caller continuation.
  updateWorkspaceContext({ role, tenantId: tenantContext.tenantId, tenantRole: tenantContext.tenantRole });
  return null;
}

/**
 * Guard системного уровня (Промпт 1.1, Шаг 2/3): null — разрешено; Response — 401/403.
 * Доступ только у СИСТЕМНОГО суперадмина: админ default-workspace (глобальный уровень) либо
 * legacy-админ без workspace-membership (установки до мультитенантности). Админ арендатора
 * (чужой workspace) сюда не допускается: полная копия содержит секреты всех компаний.
 * Успешный guard ставит контекст default-workspace: системные операции (создание копий,
 * список копий) идут вне данных арендаторов. Открытый режим (демо и e2e) — разрешено.
 */
export async function guardSystemApi(req: Request): Promise<Response | null> {
  if (readAuthBlock() === null) {
    // Этап 2 (fail-closed): как guardApi — без настройки авторизации в production 503.
    if (openModeAllowed()) return null;
    return authNotConfiguredResponse();
  }
  const ctx = sessionContextOf(req);
  if (!ctx) return unauthorized();
  // Establish the system workspace before awaiting the independent operator-grant lookup.
  enterWorkspaceContext(DEFAULT_WORKSPACE_ID, { userId: ctx.user.id, role: "admin" });
  let isSuper = false;
  try {
    isSuper = await hasRuntimePlatformOperatorGrant(ctx.user.id);
  } catch {
    return Response.json({ message: "Проверка полномочий платформенного оператора временно недоступна" }, { status: 503 });
  }
  if (!isSuper) {
    return Response.json(
      { message: "Недостаточно прав — полная системная копия доступна только системному администратору" },
      { status: 403 }
    );
  }
  return null;
}

/** Tenant-facing guard: durable Tenant membership and Workspace role are mandatory. */
export const guardTenantApi = guardApi;

/**
 * Execute the complete Tenant route handler inside a freshly resolved Workspace context.
 * guardTenantApi remains the authorization gate; this wrapper re-resolves the durable
 * context after the guard so the handler does not depend on ALS propagation across await.
 * Open/demo mode without an authenticated Tenant session is intentionally denied.
 */
export async function withTenantWorkspace<T>(
  req: Request,
  required: "admin" | "manager" | undefined,
  handler: (context: TenantRequestContext | null) => T | Promise<T>
): Promise<Response | T> {
  // Legacy/demo requests remain in their explicitly selected local Workspace. Do not
  // call guardApi here: its enterWith() + awaited authorization is not a safe boundary
  // for a wrapper that must establish an independent async context for the handler.
  if (readAuthBlock() === null) {
    if (!openModeAllowed()) return authNotConfiguredResponse();
    const current = workspaceContext();
    return runWithWorkspace(
      current?.workspaceId ?? DEFAULT_WORKSPACE_ID,
      () => handler(null),
      { userId: current?.userId ?? null, role: current?.role ?? null }
    );
  }

  const session = sessionContextOf(req);
  if (!session) return unauthorized();
  if (!session.workspaceId) {
    return Response.json(
      { code: "tenant_context_required", message: "Требуется активный Tenant и выбранный Workspace" },
      { status: 403 }
    );
  }

  let tenant: TenantRequestContext | null;
  try {
    tenant = await resolveRuntimeTenantRequestContext(session.user.id, session.workspaceId);
  } catch {
    return Response.json(
      { code: "tenant_authorization_unavailable", message: "Проверка Tenant-контекста временно недоступна" },
      { status: 503 }
    );
  }
  if (!tenant) {
    return Response.json(
      { code: "tenant_context_required", message: "Workspace не связан с активным Tenant" },
      { status: 403 }
    );
  }
  if (required === "admin" && tenant.workspaceRole !== "admin") {
    return Response.json({ code: "forbidden", message: "Недостаточно прав — нужно быть администратором" }, { status: 403 });
  }
  if (required === "manager" && tenant.workspaceRole !== "admin" && tenant.workspaceRole !== "manager") {
    return Response.json({ code: "forbidden", message: "Недостаточно прав — нужно быть менеджером или администратором" }, { status: 403 });
  }
  if (!required && tenant.workspaceRole === "viewer" && req.method !== "GET" && req.method !== "HEAD") {
    return Response.json({ code: "forbidden", message: "Роль «наблюдатель» — доступно только чтение" }, { status: 403 });
  }

  return runWithWorkspace(
    tenant.workspaceId,
    () => handler(tenant),
    {
      userId: tenant.userId,
      role: tenant.workspaceRole,
      tenantId: tenant.tenantId,
      tenantRole: tenant.tenantRole
    }
  );
}

/** Strict Tenant wrapper for routes that must never be exposed in legacy open/demo mode. */
export async function withRequiredTenantWorkspace<T>(
  req: Request,
  required: "admin" | "manager" | undefined,
  handler: (context: TenantRequestContext | null) => T | Promise<T>
): Promise<Response | T> {
  if (readAuthBlock() === null) {
    return Response.json(
      { code: "tenant_context_required", message: "Требуется активный Tenant и выбранный Workspace" },
      { status: 403 }
    );
  }
  return withTenantWorkspace(req, required, handler);
}

/** Platform control-plane guard retained for existing system routes. */
export const guardPlatformOperatorApi = guardSystemApi;

/**
 * Strict approval guard for Tenant lifecycle mutations. Unlike the legacy system
 * guard, this never accepts open/demo mode. The independent durable grant is checked
 * before setting the system workspace context used by platform control-plane handlers.
 */
export async function guardStrictPlatformOperatorApi(req: Request): Promise<Response | null> {
  if (readAuthBlock() === null) {
    return Response.json({ code: "platform_authorization_unconfigured" }, { status: 503 });
  }
  const ctx = sessionContextOf(req);
  if (!ctx || ctx.user.id === "pending-pin") return Response.json({ code: "authentication_required" }, { status: 401 });
  try {
    if (!(await hasRuntimePlatformOperatorGrant(ctx.user.id))) {
      return Response.json({ code: "platform_operator_required" }, { status: 403 });
    }
  } catch {
    return Response.json({ code: "platform_authorization_unavailable" }, { status: 503 });
  }
  enterWorkspaceContext(DEFAULT_WORKSPACE_ID, { userId: ctx.user.id, role: "admin" });
  return null;
}

/**
 * Роль сессии запроса (этап 23, для фильтрации событий колокольчика по роли): в открытом
 * режиме (демо и e2e) — "admin"; сессии нет — null. Не заменяет guardApi: только чтение роли.
 */
export function sessionRole(req: Request): Role | null {
  // В открытом режиме (демо/e2e) — admin. Для настроенной системы возвращаем
  // только роль из ALS, установленную guardApi после durable Tenant authorization.
  // Глобальная роль аккаунта и холодный membership-кэш не являются источником AuthZ.
  if (readAuthBlock() === null) return openModeAllowed() ? "admin" : null;
  return apiContextOf(req)?.role ?? null;
}

/**
 * Боевой HTTPS-контур (Промпт 1.1, Шаг 3/3): запрос считается HTTPS, если запрос пришёл
 * с x-forwarded-proto: https (прокси/nginx перед контуром) или задан AIWS_SECURE_COOKIE=1
 * (принудительный Secure независимо от прокси). Определение по заголовку запроса —
 * cookie выдаётся в ответе на конкретный запрос.
 */
export function isSecureRequest(req?: Request | { headers: Headers }): boolean {
  if (process.env.AIWS_SECURE_COOKIE === "1") return true;
  const proto = req?.headers.get("x-forwarded-proto");
  if (!proto) return false;
  // Прокси может прислать цепочку "https,http" — учитываем первый (клиентский) хоп.
  return proto.split(",")[0]?.trim().toLowerCase() === "https";
}

/**
 * Заголовки Set-Cookie для выданной сессии (HttpOnly, SameSite=Lax, 7 дней).
 * Промпт 1.1, Шаг 3/3: если запрос пришёл по HTTPS (x-forwarded-proto: https) или задан
 * AIWS_SECURE_COOKIE=1 — добавляется флаг Secure (cookie не уйдёт по HTTP).
 * Передайте req из маршрута входа/bootstrap; без req Secure ставится только по env-флагу.
 */
export function sessionCookieHeaders(token: string, req?: Request): Headers {
  const headers = new Headers();
  const secure = isSecureRequest(req) ? "; Secure" : "";
  headers.append("set-cookie", `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}${secure}`);
  return headers;
}

/** Заголовок сброса куки (logout). Secure — по тем же правилам, что и выдача сессии. */
export function clearCookieHeaders(req?: Request): Headers {
  const headers = new Headers();
  const secure = isSecureRequest(req) ? "; Secure" : "";
  headers.append("set-cookie", `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`);
  return headers;
}
