"use client";

import { useState } from "react";
import { ShieldCheck, ShieldOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/state";
import { useBackups, useCreateBackup, useKillSessions, useRestoreBackup, useSessions, useTotpAction, useTotpStatus } from "@/lib/api/hooks";

const FIELD = "h-9 w-32 rounded-sm border border-input bg-card px-2.5 text-sm focus-visible:outline-2 focus-visible:outline-ring";

/**
 * Вкладка «Безопасность» (этап 29): 2FA (TOTP через аутентификатор — секрет и otpauth:// URI,
 * включение кодом, отключение действующим кодом), управление сессиями (список живых входов,
 * «выйти со всех устройств») и резервные копии .data/ (расписание 24 ч, максимум 5 с ротацией,
 * копия сейчас, восстановление снимка — secrets.json сознательно не трогается).
 */

function fmtTime(ms?: number | null): string {
  if (!ms) return "—";
  return new Date(ms).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

function fmtBytes(n?: number | null): string {
  if (n === null || n === undefined) return "—";
  if (n < 1024) return `${n} Б`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} КБ`;
  return `${(n / 1024 / 1024).toFixed(1)} МБ`;
}

export function SecuritySettingsTab() {
  const totpQ = useTotpStatus();
  const totp = useTotpAction();
  const sessionsQ = useSessions();
  const kill = useKillSessions();
  const backupsQ = useBackups();
  const createBackup = useCreateBackup();
  const restore = useRestoreBackup();
  const [code, setCode] = useState("");
  const [secret, setSecret] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmRestore, setConfirmRestore] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (totpQ.isLoading || backupsQ.isLoading) return <div className="space-y-2"><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-4/5" /></div>;
  if (totpQ.isError) return <ErrorState message={"Статус 2FA не загрузился: " + totpQ.error.message} onRetry={() => void totpQ.refetch()} />;

  const totpEnabled = !!totpQ.data?.enabled;
  const sessions = sessionsQ.data?.items ?? [];
  const backups = backupsQ.data?.items ?? [];

  return (
    <div className="space-y-3">
      {/* --- 2FA (TOTP) --- */}
      <section className="space-y-2" data-testid="totp-block">
        <p className="text-sm font-medium">Двухфакторная аутентификация (TOTP)</p>
        {totpEnabled ? (
          <div className="space-y-2">
            <p className="flex items-center gap-1.5 text-[12.5px] text-muted-foreground" data-testid="totp-enabled-note">
              <ShieldCheck className="size-3.5" aria-hidden /> Включена — при входе нужен код из аутентификатора.
            </p>
            <form
              className="flex items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                totp.mutate({ action: "disable", code }, {
                  onSuccess: () => { setCode(""); setError(null); setNotice("2FA отключена"); },
                  onError: (err) => setError(err.message)
                });
              }}
              data-testid="totp-disable-form"
            >
              <div className="space-y-1">
                <label htmlFor="totp-off-code" className="text-[13px] font-medium text-muted-foreground">Код для отключения</label>
                <input id="totp-off-code" className={FIELD} inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="000000" data-testid="totp-disable-code" />
              </div>
              <Button type="submit" variant="secondary" disabled={code.replace(/\D/g, "").length !== 6 || totp.isPending} data-testid="totp-disable-submit">
                <ShieldOff className="size-3.5" aria-hidden /> Отключить 2FA
              </Button>
            </form>
          </div>
        ) : (
          <div className="space-y-2">
            <p className="text-[12.5px] text-muted-foreground">
              Второй фактор — шестизначный код из приложения-аутентификатора (Google Authenticator, 1Password и т.п.): добавьте аккаунт по otpauth:// URI или секрету вручную.
            </p>
            {secret ? (
              <div className="space-y-2 rounded-sm border border-accent bg-accent-soft p-3" data-testid="totp-setup">
                <p className="text-[12.5px] font-medium">Добавьте аккаунт в аутентификатор и подтвердите кодом:</p>
                <code className="block overflow-x-auto rounded-sm bg-card px-2 py-1.5 font-data text-[11.5px]" data-testid="totp-uri">{secret.otpauthUrl}</code>
                <code className="block overflow-x-auto rounded-sm bg-card px-2 py-1.5 font-data text-[12px] tracking-wider" data-testid="totp-secret">{secret.secret}</code>
                <form
                  className="flex items-end gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    totp.mutate({ action: "enable", code }, {
                      onSuccess: () => { setSecret(null); setCode(""); setError(null); setNotice("2FA включена — при следующем входе потребуется код"); },
                      onError: (err) => setError(err.message)
                    });
                  }}
                  data-testid="totp-enable-form"
                >
                  <div className="space-y-1">
                    <label htmlFor="totp-enable-code" className="text-[13px] font-medium text-muted-foreground">Код из аутентификатора</label>
                    <input id="totp-enable-code" className={FIELD} inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="000000" data-testid="totp-enable-code" />
                  </div>
                  <Button type="submit" disabled={code.replace(/\D/g, "").length !== 6 || totp.isPending} data-testid="totp-enable-submit">Включить 2FA</Button>
                </form>
              </div>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => totp.mutate({ action: "setup" }, {
                  onSuccess: (d) => { setSecret({ secret: d.secret ?? "", otpauthUrl: d.otpauthUrl ?? "" }); setError(null); },
                  onError: (err) => setError(err.message)
                })}
                data-testid="totp-setup-start"
              >
                Настроить 2FA
              </Button>
            )}
          </div>
        )}
      </section>

      {/* --- Сессии --- */}
      <section className="space-y-2" data-testid="sessions-block">
        <p className="text-sm font-medium">Активные сессии</p>
        {sessionsQ.isLoading ? (
          <Skeleton className="h-8 w-2/3" />
        ) : (
          <ul className="space-y-1" data-testid="session-list">
            {sessions.map((s, i) => (
              <li key={i} className="text-[11.5px] text-muted-foreground">
                Вход {fmtTime(s.createdAt)}{s.current ? " · текущая сессия" : ""}
              </li>
            ))}
          </ul>
        )}
        <Button
          variant="secondary"
          size="sm"
          disabled={kill.isPending}
          onClick={() => kill.mutate(false, {
            onSuccess: (d) => { setError(null); setNotice(`Завершено сессий: ${d.killed}`); },
            onError: (err) => setError(err.message)
          })}
          data-testid="sessions-kill"
        >
          Выйти со всех устройств (кроме текущей)
        </Button>
      </section>

      {/* --- Резервные копии --- */}
      <section className="space-y-2" data-testid="backups-block">
        <p className="text-sm font-medium">Резервные копии</p>
        <p className="text-[11.5px] text-muted-foreground">
          Расписание: раз в 24 ч, хранится максимум {backupsQ.data?.keep ?? 5} копий (ротация). Копия содержит снимок данных и файл ключей (secrets.json).
          Восстановление подменяет снимок данных; текущие ключи и сессии не трогаются — копия секретов остаётся в файле копии для ручного восстановления.
        </p>
        {backupsQ.data?.lastError ? (
          <p role="alert" aria-live="polite" className="text-[12.5px] text-muted-foreground" data-testid="backups-error">Последняя ошибка расписания: {backupsQ.data.lastError}</p>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={createBackup.isPending}
            onClick={() => createBackup.mutate(undefined, {
              onSuccess: (d) => { setError(null); setNotice(`Копия создана: ${d.file}`); },
              onError: (err) => setError(err.message)
            })}
            data-testid="backups-create"
          >
            Создать копию сейчас
          </Button>
          <span className="text-[11.5px] text-muted-foreground">Последняя: {fmtTime(backupsQ.data?.lastBackupTime)}</span>
        </div>
        {backups.length === 0 ? (
          <p className="text-[11.5px] text-muted-foreground" data-testid="backups-empty">Копий ещё нет — первая появится по расписанию или по кнопке.</p>
        ) : (
          <ul className="space-y-1" data-testid="backups-list">
            {backups.map((b) => (
              <li key={b.file} className="flex flex-wrap items-center gap-2 text-[11.5px] text-muted-foreground">
                <span className="font-data text-foreground">{b.file}</span>
                <span>{fmtTime(b.time)} · {fmtBytes(b.sizeBytes)}</span>
                {confirmRestore === b.file ? (
                  <span className="flex items-center gap-1.5">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => restore.mutate(b.file, {
                        onSuccess: () => { setConfirmRestore(null); setError(null); setNotice("Снимок восстановлен — данные в интерфейсе обновятся"); },
                        onError: (err) => setError(err.message)
                      })}
                      data-testid="backups-restore-confirm"
                    >
                      Подтвердить
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setConfirmRestore(null)}>Отмена</Button>
                  </span>
                ) : (
                  <Button variant="ghost" size="sm" onClick={() => setConfirmRestore(b.file)} data-testid="backups-restore">Восстановить</Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {notice ? (
        <p aria-live="polite" className="text-[12.5px]" data-testid="security-notice">{notice}</p>
      ) : null}
      {error ? (
        <p role="alert" aria-live="polite" className="text-[12.5px] text-muted-foreground" data-testid="security-error">{error}</p>
      ) : null}
    </div>
  );
}
