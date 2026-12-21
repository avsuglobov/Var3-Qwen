"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { isAuthError, qk, useAuthStatus, useBootstrapAdmin, useLogin } from "@/lib/api/hooks";
import { resolveAuthGateMode, type AuthGateMode } from "@/lib/selectors/auth-gate-mode";

const FIELD = "h-9 w-full rounded-sm border border-input bg-card px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring";

/** Режим гейта: «open» — приложение открыто (демо и e2e), «login» — вход по логину/паролю,
 *  «pin» — миграционный вход по PIN, «setup» — первичная настройка (этап 2, fail-closed:
 *  production без настроенной авторизации — форма первого администратора вместо открытого API). */


/**
 * Хук статуса входа (этап 18). Показывается по открытому маршруту /api/auth/status, а также
 * мгновенно при 401 от любого запроса данных (сессия истекла во время работы) — подписка на
 * кэш TanStack Query. Блок 4: гейт поднимается НАД каркасом (app-shell рендерит только его,
 * пока приложение закрыто) — до успешного входа не видно ни сайдбара, ни шапки, ни данных.
 */
export function useAuthGateMode(): AuthGateMode {
  const qc = useQueryClient();
  const status = useAuthStatus();
  const [forced, setForced] = useState(false);

  // 401 «Требуется вход…» от любого запроса данных — приложение заблокировано прямо сейчас.
  // Запрос, отправленный до входа (без куки), может вернуться 401 уже после того, как статус
  // стал unlocked=true, — такой «поздний» 401 гейт не форсирует, иначе он зависает навсегда
  // (сброс forced сидит на изменении unlocked, а значение уже не меняется).
  const unlockedRef = useRef(false);
  useEffect(() => {
    unlockedRef.current = status.data?.unlocked ?? false;
    if (status.data?.unlocked) setForced(false);
  }, [status.data?.unlocked]);
  useEffect(() => {
    const unsub = qc.getQueryCache().subscribe((ev) => {
      if (ev.query.state.status === "error" && isAuthError(ev.query.state.error) && !unlockedRef.current) setForced(true);
    });
    return unsub;
  }, [qc]);

  return resolveAuthGateMode({
    isPending: status.isPending,
    isSuccess: status.isSuccess,
    isError: status.isError,
    data: status.data,
    forced
  });
}

/** Экран ожидания/ошибки проверки auth status. Защищённое приложение не монтируется. */
function AuthStatusGateScreen({ mode }: { mode: "loading" | "error" }) {
  const qc = useQueryClient();
  const failed = mode === "error";
  return (
    <div role="main" className="flex min-h-dvh items-center justify-center bg-background p-4" data-testid="auth-gate">
      <Card className="w-full max-w-sm">
        <CardContent className="space-y-3 p-5">
          <h1 className="text-lg font-semibold">
            {failed ? "Не удалось проверить авторизацию" : "Проверяем авторизацию…"}
          </h1>
          <p className="text-xs text-muted-foreground">
            {failed
              ? "Приложение закрыто, пока статус авторизации недоступен. Повторите проверку."
              : "Защищённые разделы пока не загружаются."}
          </p>
          {failed ? (
            <Button
              className="w-full"
              onClick={() => void qc.invalidateQueries({ queryKey: qk.authStatus })}
            >
              Повторить проверку
            </Button>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

/**
 * Экран «Приложение закрыто» (блок 4): заменяет собой весь каркас — единственный контент
 * до успешного входа. В карточке допустимы: заголовок, подзаголовок, форма (логин, пароль,
 * 2FA-код при необходимости) и кнопка «Войти» — никаких разделов и счётчиков данных.
 */
export function AuthGateScreen({ mode }: { mode: "login" | "pin" }) {
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [pin, setPin] = useState("");
  const [code, setCode] = useState("");
  const [totpStep, setTotpStep] = useState(false); // сервер ответил totpRequired — нужен код из аутентификатора
  const doLogin = useLogin();

  const busy = doLogin.isPending;
  const error = doLogin.error;

  const submit = (): void => {
    if (mode === "pin") doLogin.mutate({ pin }, { onSuccess: () => setPin("") });
    else
      doLogin.mutate(
        { login, password, code: totpStep ? code : undefined },
        {
          onSuccess: () => {
            setLogin("");
            setPassword("");
            setCode("");
            setTotpStep(false);
          },
          onError: (err) => {
            // 401 с totpRequired — сервер ждёт второй фактор: показываем поле кода
            const detail = (err as Error & { totpRequired?: boolean }).totpRequired;
            if (detail) setTotpStep(true);
          }
        }
      );
  };

  return (
    <div role="main" className="flex min-h-dvh items-center justify-center bg-background p-4" data-testid="auth-gate">
      <Card className="w-full max-w-sm">
        <CardContent className="space-y-3 p-5">
          <h1 className="text-lg font-semibold">{mode === "pin" ? "Вход по PIN" : "Приложение закрыто"}</h1>
          <p className="text-xs text-muted-foreground">
            {mode === "pin"
              ? "Приложение ещё защищено PIN-кодом (миграция на учётные записи). Введите PIN, затем создайте администратора в Настройках → Пользователи."
              : "Введите логин и пароль. Сессия после входа живёт 7 дней; после 5 неудачных попыток с одного адреса вход блокируется на 15 минут."}
          </p>
          {mode === "pin" ? (
            <input
              className={FIELD}
              type="password"
              autoComplete="current-password"
              placeholder="PIN"
              aria-label="PIN"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !busy) submit(); }}
              data-testid="auth-pin"
            />
          ) : (
            <>
              <input
                className={FIELD}
                type="text"
                autoComplete="username"
                placeholder="Логин"
                aria-label="Логин"
                value={login}
                onChange={(e) => setLogin(e.target.value)}
                data-testid="auth-login"
              />
              <input
                className={FIELD}
                type="password"
                autoComplete="current-password"
                placeholder="Пароль"
                aria-label="Пароль"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && !busy) submit(); }}
                data-testid="auth-password"
              />
              {totpStep ? (
                <input
                  className={FIELD}
                  type="text"
                  autoComplete="one-time-code"
                  placeholder="Код из аутентификатора или резервный код"
                  aria-label="Код из аутентификатора или резервный код"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter" && !busy) submit(); }}
                  data-testid="auth-totp"
                />
              ) : null}
            </>
          )}
          {error ? (
            <p role="alert" className="text-[13px] text-critical" data-testid="auth-error">
              {error.message}
            </p>
          ) : null}
          <Button
            className="w-full"
            disabled={busy || (mode === "pin" ? pin.length < 4 : login.length === 0 || password.length === 0)}
            onClick={submit}
            data-testid="auth-submit"
          >
            {busy ? "Проверяем…" : "Войти"}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

/** Обёртка каркаса: пока приложение закрыто — только экран входа или первичной настройки (этап 2,
 *  fail-closed setup), children (сайдбар, шапка, данные) не рендерятся. */
export function AuthGate({ children }: { children: ReactNode }) {
  const mode = useAuthGateMode();
  if (mode === "open") return <>{children}</>;
  if (mode === "loading" || mode === "error") return <AuthStatusGateScreen mode={mode} />;
  if (mode === "setup") return <SetupGateScreen />;
  return <AuthGateScreen mode={mode === "pin" ? "pin" : "login"} />;
}

/**
 * Экран первичной настройки (этап 2, fail-closed): production без блока auth показывает форму
 * первого администратора вместо открытого приложения. Логин + пароль + подтверждение и,
 * когда сервер требует (свежая установка в production), одноразовый код установки — тот же
 * POST /api/auth/bootstrap, что и для PIN-миграции. После успешного bootstrap статус
 * становится «users», гейт переходит ко входу — бесконечного цикла настройки нет: уже
 * настроенная система флагом не ослабляется (без сессии — 401 даже при AIWS_ALLOW_OPEN_MODE=1).
 */
function SetupGateScreen() {
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [setupCode, setSetupCode] = useState("");
  const doBootstrap = useBootstrapAdmin();
  const status = useAuthStatus();

  const busy = doBootstrap.isPending;
  const error = doBootstrap.error;
  const needCode = status.data?.setupCodeRequired === true;

  const submit = (): void =>
    doBootstrap.mutate(
      { login, password, password2, ...(needCode && setupCode ? { setupCode } : {}) },
      {
        onSuccess: () => {
          setLogin("");
          setPassword("");
          setPassword2("");
          setSetupCode("");
        }
      }
    );

  return (
    <div role="main" className="flex min-h-dvh items-center justify-center bg-background p-4" data-testid="auth-gate">
      <Card className="w-full max-w-sm">
        <CardContent className="space-y-3 p-5">
          <h1 className="text-lg font-semibold">Первоначальная настройка</h1>
          <p className="text-xs text-muted-foreground">
            Создайте первого администратора — это единственный способ открыть приложение. Дальше вход выполняется по логину и паролю.
          </p>
          <input
            className={FIELD}
            type="text"
            autoComplete="username"
            placeholder="Логин"
            aria-label="Логин"
            value={login}
            onChange={(e) => setLogin(e.target.value)}
            data-testid="setup-login"
          />
          <input
            className={FIELD}
            type="password"
            autoComplete="new-password"
            placeholder="Пароль (от 10 знаков, с цифрой)"
            aria-label="Пароль"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            data-testid="setup-password"
          />
          <input
            className={FIELD}
            type="password"
            autoComplete="new-password"
            placeholder="Подтверждение пароля"
            aria-label="Подтверждение пароля"
            value={password2}
            onChange={(e) => setPassword2(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !busy) submit(); }}
            data-testid="setup-password2"
          />
          {needCode ? (
            <input
              className={FIELD}
              type="text"
              autoComplete="one-time-code"
              placeholder="Код установки (выводится в консоль сервера)"
              aria-label="Код установки"
              value={setupCode}
              onChange={(e) => setSetupCode(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !busy) submit(); }}
              data-testid="setup-code"
            />
          ) : null}
          {error ? (
            <p role="alert" className="text-[13px] text-critical" data-testid="setup-error">
              {error.message}
            </p>
          ) : null}
          <Button
            className="w-full"
            disabled={busy || login.length === 0 || password.length === 0 || password2.length === 0}
            onClick={submit}
            data-testid="setup-submit"
          >
            {busy ? "Создаём…" : "Создать администратора"}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
