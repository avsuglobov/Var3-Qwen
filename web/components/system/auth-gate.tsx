"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { isAuthError, useAuthStatus, useLogin } from "@/lib/api/hooks";

const FIELD = "h-9 w-full rounded-sm border border-input bg-card px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring";

/** Режим гейта: «open» — приложение открыто (демо и e2e), «login» — вход по логину/паролю, «pin» — миграционный вход по PIN. */
export type AuthGateMode = "open" | "login" | "pin";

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

  return status.data?.mode === "open" ? "open" : forced || (status.isSuccess && !status.data.unlocked) ? (status.data?.mode === "pin" ? "pin" : "login") : "open";
}

/**
 * Экран «Приложение закрыто» (блок 4): заменяет собой весь каркас — единственный контент
 * до успешного входа. В карточке допустимы: заголовок, подзаголовок, форма (логин, пароль,
 * 2FA-код при необходимости) и кнопка «Войти» — никаких разделов и счётчиков данных.
 */
export function AuthGateScreen({ mode }: { mode: Exclude<AuthGateMode, "open"> }) {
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
    <div className="flex min-h-dvh items-center justify-center bg-background p-4" data-testid="auth-gate">
      <Card className="w-full max-w-sm">
        <CardContent className="space-y-3 p-5">
          <h2 className="text-lg font-semibold">{mode === "pin" ? "Вход по PIN" : "Приложение закрыто"}</h2>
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

/** Обёртка каркаса: пока приложение закрыто — только экран входа, children (сайдбар, шапка, данные) не рендерятся. */
export function AuthGate({ children }: { children: ReactNode }) {
  const mode = useAuthGateMode();
  if (mode === "open") return <>{children}</>;
  return <AuthGateScreen mode={mode} />;
}
