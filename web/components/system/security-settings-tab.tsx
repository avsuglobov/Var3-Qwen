"use client";

import { useState } from "react";
import { ShieldCheck, ShieldOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/state";
import { useAuditLog, useAuthStatus, useBackups, useCreateBackup, useDownloadFullCopy, useKillSessions, useRestoreBackup, useSessions, useTotpAction, useTotpStatus, useUsers } from "@/lib/api/hooks";

const FIELD = "h-11 min-h-11 w-32 rounded-sm border border-input bg-card px-2.5 text-sm focus-visible:outline-2 focus-visible:outline-ring";

/**
 * Вкладка «Безопасность» (этап 29): 2FA (TOTP через аутентификатор — секрет и otpauth:// URI,
 * включение кодом, отключение действующим кодом), управление сессиями (список живых входов,
 * «выйти со всех устройств») и резервные копии .data/ (расписание 24 ч, максимум 5 с ротацией,
 * копия сейчас, восстановление снимка — secrets.json сознательно не трогается).
 */

/**
 * Журнал аудита действий (Волна 3, Шаг 10): неизменяемые события изменения критичных
 * настроек воркспейса. Только admin (403 у API для остальных ролей — честная пометка),
 * фильтры по типу события, пользователю и диапазону дат (с/по, Волна 4, Шаг 17),
 * постраничная выдача («Страница N из M», по 25 записей), «Экспорт CSV» (до 5000 записей).
 * Записи только добавляются — интерфейсов изменения/удаления у журнала нет и не будет.
 */
const AUDIT_PAGE_SIZE = 25;

function AuditLogSection({ isAdmin }: { isAdmin: boolean }) {
  const [action, setAction] = useState("all");
  const [actor, setActor] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const auditQ = useAuditLog({ action, actor, from, to, page, pageSize: AUDIT_PAGE_SIZE });
  const usersQ = useUsers();
  const entries = auditQ.data?.entries ?? [];
  const actions = auditQ.data?.actions ?? [];
  const total = auditQ.data?.total ?? 0;
  const totalPages = Math.max(Math.ceil(total / AUDIT_PAGE_SIZE), 1);

  // Смена фильтра возвращает на первую страницу (иначе можно остаться за границей списка).
  const onFilter = <T,>(setter: (v: T) => void) => (v: T) => {
    setPage(1);
    setter(v);
  };

  if (!isAdmin) {
    return (
      <section className="space-y-2" data-testid="audit-block">
        <p className="text-sm font-medium">Журнал аудита действий</p>
        <p className="text-[12.5px] text-muted-foreground">Журнал доступен только администратору воркспейса.</p>
      </section>
    );
  }

  return (
    <section className="space-y-2" data-testid="audit-block">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium">Журнал аудита действий</p>
        <a
          className="transition-ui inline-flex min-h-11 items-center px-2 text-xs underline decoration-dotted hover:text-foreground"
          href={`/api/audit-log/export?action=${encodeURIComponent(action)}&actor=${encodeURIComponent(actor)}${from ? `&from=${encodeURIComponent(from)}` : ""}${to ? `&to=${encodeURIComponent(to)}` : ""}`}
          download
          data-testid="audit-export-csv"
        >
          Экспорт CSV
        </a>
      </div>
      <p className="text-[12.5px] text-muted-foreground">
        Неизменяемые события: AI-сотрудники и правила согласования, ключи интеграций, вебхуки, мессенджеры, LLM-провайдеры, роли, 2FA. Секретные значения в журнал не попадают — только маски и имена полей. Экспорт CSV — до 5000 записей (размер журнала).
      </p>
      <div className="flex flex-wrap items-end gap-2" data-testid="audit-filters">
        <label className="space-y-1 text-xs text-muted-foreground" htmlFor="audit-action">
          Тип события
          <select
            id="audit-action"
            className={FIELD}
            value={action}
            onChange={(e) => onFilter(setAction)(e.target.value)}
            data-testid="audit-filter-action"
          >
            <option value="all">Все события</option>
            {actions.map((a) => (
              <option key={a.id} value={a.id}>{a.title}</option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-xs text-muted-foreground" htmlFor="audit-actor">
          Пользователь
          <select
            id="audit-actor"
            className={FIELD}
            value={actor}
            onChange={(e) => onFilter(setActor)(e.target.value)}
            data-testid="audit-filter-actor"
          >
            <option value="all">Все пользователи</option>
            {(usersQ.data?.users ?? []).map((u) => (
              <option key={u.id} value={u.login}>{u.login}</option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-xs text-muted-foreground" htmlFor="audit-from">
          С даты
          <input
            id="audit-from"
            type="date"
            className={FIELD}
            value={from}
            max={to || undefined}
            onChange={(e) => onFilter(setFrom)(e.target.value)}
            data-testid="audit-filter-from"
          />
        </label>
        <label className="space-y-1 text-xs text-muted-foreground" htmlFor="audit-to">
          По дату
          <input
            id="audit-to"
            type="date"
            className={FIELD}
            value={to}
            min={from || undefined}
            onChange={(e) => onFilter(setTo)(e.target.value)}
            data-testid="audit-filter-to"
          />
        </label>
      </div>
      {auditQ.isLoading ? (
        <Skeleton className="h-16 w-full" />
      ) : auditQ.isError ? (
        <ErrorState message={"Журнал не загрузился: " + auditQ.error.message} onRetry={() => void auditQ.refetch()} />
      ) : entries.length === 0 ? (
        <p className="text-xs text-muted-foreground" data-testid="audit-empty">
          Записей нет — события появляются при изменении критичных настроек воркспейса (под фильтр дат тоже может не попасть ничего).
        </p>
      ) : (
        <>
          <div className="min-w-0 overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm" data-testid="audit-table">
              <thead>
                <tr className="border-b border-border text-[13px] text-muted-foreground">
                  <th className="py-2 pr-3 font-medium">Время</th>
                  <th className="py-2 pr-3 font-medium">Кто</th>
                  <th className="py-2 pr-3 font-medium">Событие</th>
                  <th className="py-2 pr-3 font-medium">Цель</th>
                  <th className="py-2 pr-3 font-medium">Описание</th>
                  <th className="py-2 font-medium">IP</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((e) => (
                  <tr key={e.id} className="border-b border-border last:border-b-0" data-testid="audit-row" data-action={e.action}>
                    <td className="py-2 pr-3 text-xs">{fmtTime(e.ts)}</td>
                    <td className="py-2 pr-3 text-xs">{e.actorName ?? "—"}</td>
                    <td className="py-2 pr-3 text-xs">{actions.find((a) => a.id === e.action)?.title ?? e.action}</td>
                    <td className="py-2 pr-3 font-data text-xs">{e.targetType}{e.targetId ? ` · ${e.targetId}` : ""}</td>
                    <td className="py-2 pr-3 text-xs">{e.summary}</td>
                    <td className="py-2 font-data text-xs">{e.ip ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2" data-testid="audit-pagination">
            <span className="text-xs text-muted-foreground" data-testid="audit-page-info">
              Страница {page} из {totalPages} · всего {total}
            </span>
            <span className="flex gap-2">
              <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((p) => Math.max(p - 1, 1))} className="h-11 min-h-11" data-testid="audit-page-prev">
                Назад
              </Button>
              <Button variant="secondary" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="h-11 min-h-11" data-testid="audit-page-next">
                Дальше
              </Button>
            </span>
          </div>
        </>
      )}
    </section>
  );
}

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
  const downloadCopy = useDownloadFullCopy();
  const authQ = useAuthStatus();
  const [code, setCode] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [secret, setSecret] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  // R4A: резервные коды показываются один раз — сразу после включения 2FA или перевыпуска
  const [codes, setCodes] = useState<string[] | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmRestore, setConfirmRestore] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const copyCodes = async (): Promise<void> => {
    if (!codes) return;
    try {
      await navigator.clipboard.writeText(codes.join("\n"));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Браузер не дал доступ к буферу обмена — скопируйте коды вручную");
    }
  };

  const downloadCodes = (): void => {
    if (!codes) return;
    const blob = new Blob([`Резервные коды 2FA (${codes.length} шт., одноразовые):\n\n${codes.join("\n")}\n`], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "backup-codes.txt";
    a.click();
    URL.revokeObjectURL(url);
  };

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
              <ShieldCheck className="size-3.5" aria-hidden /> Включена — при входе нужен код из аутентификатора или резервный код.
            </p>
            {/* R4A: перевыпуск резервных кодов — по текущему паролю; прежние коды отзываются */}
            <form
              className="flex items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                totp.mutate({ action: "regenerate", password: regPassword }, {
                  onSuccess: (d) => { setRegPassword(""); setError(null); setNotice("Выпущены новые резервные коды — прежние больше не работают"); setCodes(d.codes ?? []); },
                  onError: (err) => setError(err.message)
                });
              }}
              data-testid="totp-regenerate-form"
            >
              <div className="space-y-1">
                <label htmlFor="totp-regen-password" className="text-[13px] font-medium text-muted-foreground">Текущий пароль для перевыпуска кодов</label>
                <input id="totp-regen-password" className={FIELD} type="password" autoComplete="current-password" value={regPassword} onChange={(e) => setRegPassword(e.target.value)} data-testid="totp-regenerate-password" />
              </div>
              <Button type="submit" variant="secondary" disabled={regPassword.length === 0 || totp.isPending} className="h-11 min-h-11" data-testid="totp-regenerate-submit">
                Создать новые коды
              </Button>
            </form>
            <form
              className="flex items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                totp.mutate({ action: "disable", code }, {
                  onSuccess: () => { setCode(""); setError(null); setNotice("2FA отключена"); setCodes(null); },
                  onError: (err) => setError(err.message)
                });
              }}
              data-testid="totp-disable-form"
            >
              <div className="space-y-1">
                <label htmlFor="totp-off-code" className="text-[13px] font-medium text-muted-foreground">Код для отключения</label>
                <input id="totp-off-code" className={FIELD} inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="000000" data-testid="totp-disable-code" />
              </div>
              <Button type="submit" variant="secondary" disabled={code.replace(/\D/g, "").length !== 6 || totp.isPending} className="h-11 min-h-11" data-testid="totp-disable-submit">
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
                <div tabIndex={0} role="region" aria-label="URI для приложения-аутентификатора" className="min-w-0 overflow-x-auto rounded-sm bg-card px-2 py-1.5" data-testid="totp-uri">
                  <code className="whitespace-nowrap font-data text-xs">{secret.otpauthUrl}</code>
                </div>
                <code className="block overflow-x-auto rounded-sm bg-card px-2 py-1.5 font-data text-[12px] tracking-wider" data-testid="totp-secret">{secret.secret}</code>
                <form
                  className="flex items-end gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    totp.mutate({ action: "enable", code }, {
                      onSuccess: (d) => { setSecret(null); setCode(""); setError(null); setNotice("2FA включена — при следующем входе потребуется код"); setCodes(d.codes ?? []); },
                      onError: (err) => setError(err.message)
                    });
                  }}
                  data-testid="totp-enable-form"
                >
                  <div className="space-y-1">
                    <label htmlFor="totp-enable-code" className="text-[13px] font-medium text-muted-foreground">Код из аутентификатора</label>
                    <input id="totp-enable-code" className={FIELD} inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="000000" data-testid="totp-enable-code" />
                  </div>
                  <Button type="submit" disabled={code.replace(/\D/g, "").length !== 6 || totp.isPending} className="h-11 min-h-11" data-testid="totp-enable-submit">Включить 2FA</Button>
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
                className="h-11 min-h-11" data-testid="totp-setup-start"
              >
                Настроить 2FA
              </Button>
            )}
          </div>
        )}
      </section>

      {/* --- R4A: резервные коды 2FA — единственный показ --- */}
      {codes && codes.length > 0 ? (
        <section className="space-y-2" data-testid="backup-codes-block">
          <p className="text-sm font-medium">Резервные коды 2FA</p>
          <p className="text-[12.5px] text-muted-foreground">
            Одноразовые коды для входа без аутентификатора. Показаны только сейчас — сохраните их в надёжном месте; каждый код работает один раз.
          </p>
          <ul className="grid min-w-0 grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-2" data-testid="backup-codes-list">
            {codes.map((c) => (
              <li key={c} className="font-data text-[13px] tracking-wider text-foreground">{c}</li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => void copyCodes()} className="h-11 min-h-11" data-testid="backup-codes-copy">
              {copied ? "Скопировано" : "Скопировать"}
            </Button>
            <Button type="button" variant="secondary" size="sm" onClick={downloadCodes} className="h-11 min-h-11" data-testid="backup-codes-download">
              Скачать .txt
            </Button>
          </div>
        </section>
      ) : null}

      {/* --- Сессии --- */}
      <section className="space-y-2" data-testid="sessions-block">
        <p className="text-sm font-medium">Активные сессии</p>
        {sessionsQ.isLoading ? (
          <Skeleton className="h-8 w-2/3" />
        ) : (
          <ul className="space-y-1" data-testid="session-list">
            {sessions.map((s, i) => (
              <li key={i} className="text-xs text-muted-foreground">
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
          className="h-11 min-h-11" data-testid="sessions-kill"
        >
          Выйти со всех устройств (кроме текущей)
        </Button>
      </section>

      {/* --- Резервные копии --- */}
      <section className="space-y-2" data-testid="backups-block">
        <p className="text-sm font-medium">Резервные копии</p>
        <p className="text-xs text-muted-foreground">
          Расписание: раз в 24 ч, хранится максимум {backupsQ.data?.keep ?? 5} копий (ротация). Копия содержит снимок данных, файл ключей
          и копию базы данных. Восстановление подменяет снимок данных; текущие ключи и сессии не трогаются — копия секретов остаётся в файле копии для ручного восстановления.
        </p>
        <p className="text-[12.5px]" role="note" data-testid="backups-master-key-warning">
          Важно: копия содержит зашифрованный файл ключей, но НЕ содержит мастер-ключ шифрования — храните его отдельно (переменная окружения AIWS_MASTER_KEY); без него восстановить ключи интеграций нельзя.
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
            className="h-11 min-h-11" data-testid="backups-create"
          >
            Создать копию сейчас
          </Button>
          {/* R5, пункт 1.5: скачивание полной копии (снимок базы + зашифрованный secrets.json,
              master.key в файл не входит) — файл сохраняется в «Загрузки» браузера */}
          <Button
            variant="secondary"
            size="sm"
            disabled={downloadCopy.isPending}
            onClick={() => downloadCopy.mutate(undefined, {
              onSuccess: (name) => { setError(null); setNotice(`Полная копия скачана: ${name}`); },
              onError: (err) => setError(err.message)
            })}
            className="h-11 min-h-11" data-testid="backups-download"
          >
            Скачать полную копию
          </Button>
          <span className="text-xs text-muted-foreground">Последняя: {fmtTime(backupsQ.data?.lastBackupTime)}</span>
        </div>
        <p className="text-xs text-muted-foreground" data-testid="backups-download-note">
          Полная копия — один JSON-файл: снимок базы данных и зашифрованный secrets.json. master.key в копию не входит.
        </p>
        {backups.length === 0 ? (
          <p className="text-xs text-muted-foreground" data-testid="backups-empty">Копий ещё нет — первая появится по расписанию или по кнопке.</p>
        ) : (
          <ul className="space-y-1" data-testid="backups-list">
            {backups.map((b) => (
              <li key={b.file} className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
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
                      className="h-11 min-h-11" data-testid="backups-restore-confirm"
                    >
                      Подтвердить
                    </Button>
                    <Button className="h-11 min-h-11" variant="ghost" size="sm" onClick={() => setConfirmRestore(null)}>Отмена</Button>
                  </span>
                ) : (
                  <Button variant="ghost" size="sm" onClick={() => setConfirmRestore(b.file)} className="h-11 min-h-11" data-testid="backups-restore">Восстановить</Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* --- Волна 3 (Шаг 10): журнал аудита действий — только чтение, только admin --- */}
      <AuditLogSection isAdmin={authQ.data?.user?.role === "admin"} />

      {notice ? (
        <p aria-live="polite" className="text-[12.5px]" data-testid="security-notice">{notice}</p>
      ) : null}
      {error ? (
        <p role="alert" aria-live="polite" className="text-[12.5px] text-muted-foreground" data-testid="security-error">{error}</p>
      ) : null}
    </div>
  );
}
