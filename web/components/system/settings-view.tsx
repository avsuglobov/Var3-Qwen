"use client";

import { AlertTriangle, Clock, Download, RefreshCw, Upload } from "lucide-react";
import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useAddCalendarAccount, useAuthStatus, useBootstrapAdmin, useCalendarAccounts, useCalendarSync, useChannels, useCompanyProfile, useCreateUser, useDeleteCalendarAccount, useDeleteUser, useEventsCenter, useExportData, useImportData, useLoadDemoData, useLogout, useNotifySettings, usePatchUser, useResetData, useSaveCompanyProfile, useSaveProfile, useSaveSmtp, useSaveWebhooks, useSendDigestNow, useSetDigestMode, useSetEventToggle, useSetNotifyToggle, useTestNotification, useUpdateCalendarAccount, useUsers } from "@/lib/api/hooks";
import type { PublicUser } from "@/lib/api/hooks";
import { MailSettingsTab } from "@/components/system/mail-settings-tab";
import { NoAccessView } from "@/components/system/no-access";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/state";
import { TelegramSettingsTab } from "@/components/system/telegram-settings-tab";
import { WorkflowsSettingsTab } from "@/components/system/workflows-settings-tab";
import { ApiSettingsTab } from "@/components/system/api-settings-tab";
import { HooksSettingsTab } from "@/components/system/hooks-settings-tab";
import { BillingSettingsTab } from "@/components/system/billing-settings-tab";
import { SecuritySettingsTab } from "@/components/system/security-settings-tab";
import { UsageDashboard } from "@/components/system/usage-dashboard";
import {
  DEFAULT_SETTINGS_TAB,
  DEFAULT_TARIFF,
  NOTIFICATION_TOGGLES,
  ROLE_ACCESS,
  SETTINGS_DEFAULTS,
  SETTINGS_TABS,
  TARIFFS,
  importFeedback,
  type SettingsTab
} from "@/lib/selectors/system";
import { cn } from "@/lib/utils";
import { isAuthReadOnly } from "@/lib/selectors/auth-ui";
import { USER_ROLES, userRoleLabel } from "@/lib/constants";
import type { CompanyProfile } from "@/lib/schemas";

const FIELD = "h-9 w-full rounded-sm border border-input bg-card px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring";

/**
 * Раздел «Настройки» — этап 35 «Тёплой редакции»: 15 прежних вкладок собраны в 6 горизонтальных
 * вкладок (SETTINGS_TABS), каждая прежняя вкладка стала секцией внутри своей вкладки. Формы
 * одноуровневые — секции идут друг под другом без вложенных карточек; опасное действие
 * («Очистить данные») — внизу вкладки «Тариф и данные», отдельной секцией. Механика выбора
 * вкладки — состояние клиента, deep-link ?tab= задаёт начальную (карта легаси 15→6 —
 * LEGACY_SETTINGS_TAB_MAP). Профиль: имя — логин из auth (только чтение), email, часовой
 * пояс и смена пароля — самообслуживание (Волна 4, Шаг 15: PATCH /api/auth/profile с
 * подтверждением текущего пароля и записью в журнал аудита).
 */
export function SettingsView({ initialTab }: { initialTab?: SettingsTab }) {
  // Deep-link ?tab= (R5, пункт 4): начальная вкладка из URL, дальше — состояние клиента,
  // как раньше (выбор вкладки URL не меняет). Страница валидирует значение и пересоздаёт
  // вид по key при переходе по ссылкам между вкладками.
  const [tab, setTab] = useState<SettingsTab>(initialTab ?? DEFAULT_SETTINGS_TAB);
  const channelsQ = useChannels();
  const profileQ = useCompanyProfile();
  // Честность роли (этап 10): наблюдателю — страница «Нет доступа» без вкладок и форм
  // (сервер по-прежнему 403 — интерфейс не показывает заведомо отказанные действия).
  const auth = useAuthStatus();
  if (auth.isPending) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Загрузка прав доступа">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-5 w-72" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }
  if (auth.isError || !auth.data) {
    return (
      <div className="space-y-4">
        <ErrorState message="Не удалось определить права доступа. Настройки временно заблокированы." onRetry={() => void auth.refetch()} />
      </div>
    );
  }
  if (isAuthReadOnly({ isPending: auth.isPending, isError: auth.isError, data: auth.data })) {
    return <NoAccessView section="settings" description="Настройки рабочего пространства" />;
  }

  return (
    <div className="min-w-0 space-y-6">
      <Header />

      {/* Этап 35: шесть горизонтальных вкладок с подчёркиванием — тот же стиль, что у
          SectionTabs разделов; на узкой ширине — горизонтальный скролл. Механика выбора
          вкладки (состояние клиента) не изменилась. */}
      <nav data-testid="settings-tabs" aria-label="Разделы настроек" className="min-w-0 border-b border-border">
        <ul className="flex items-center gap-1 overflow-x-auto">
          {SETTINGS_TABS.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                aria-pressed={tab === t.id}
                onClick={() => setTab(t.id)}
                className={cn(
                  "transition-ui inline-flex h-9 items-center whitespace-nowrap border-b-2 px-3 text-[13.5px] focus-visible:outline-2 focus-visible:outline-ring",
                  tab === t.id ? "border-primary font-semibold text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
                )}
                data-testid={`settings-tab-${t.id}`}
              >
                {t.label}
              </button>
            </li>
          ))}
        </ul>
      </nav>

      {/* Одноуровневые секции активной вкладки: без вложенных карточек, секции разделены
          верхней границей; опасные действия — отдельной секцией внизу вкладки данных. */}
      <div className="min-w-0 max-w-[680px] space-y-8 pb-4">
        {tab === "profile" ? (
          <>
            <SettingsSection title="Учётная запись">
              <ProfileSection />
            </SettingsSection>
            {/* «Защита приложения» — отдельная секция внизу вкладки под линией, без рамки
                (правка приёмки 2.7; раньше была рамкой внутри «Учётной записи»). */}
            <SettingsSection title="Защита приложения">
              <AppLockSection />
            </SettingsSection>
          </>
        ) : tab === "roles" ? (
          <>
            <SettingsSection title="Роли и доступ">
              <RolesTable />
            </SettingsSection>
            <SettingsSection title="Пользователи и вход">
              <SecurityCard />
            </SettingsSection>
            {/* «Компания» — на вкладке «Команда и роли» (правка приёмки 2.7: блок вынесен
                из «Профиля» на вкладку по месту — профиль компании касается команды). */}
            <SettingsSection title="Компания">
              <CompanyForm profileQ={profileQ} />
            </SettingsSection>
          </>
        ) : tab === "channels" ? (
          <>
            <SettingsSection title="Каналы">
              <ChannelsSection channelsQ={channelsQ} />
            </SettingsSection>
            <SettingsSection title="Почта">
              <MailSettingsTab />
            </SettingsSection>
            <SettingsSection title="Telegram">
              <TelegramSettingsTab />
            </SettingsSection>
            <SettingsSection title="Календарь">
              <CalendarSettingsTab />
            </SettingsSection>
            <SettingsSection title="Открытый API">
              <ApiSettingsTab />
            </SettingsSection>
          </>
        ) : tab === "automation" ? (
          <>
            <SettingsSection title="Автоматизации">
              <WorkflowsSettingsTab />
            </SettingsSection>
            <SettingsSection title="Вебхуки">
              <HooksSettingsTab />
            </SettingsSection>
            <SettingsSection title="Уведомления">
              <NotificationsTab />
            </SettingsSection>
          </>
        ) : tab === "security" ? (
          <SettingsSection title="Безопасность">
            <SecuritySettingsTab />
          </SettingsSection>
        ) : (
          <>
            <SettingsSection title="Тариф">
              <TariffTab profileQ={profileQ} />
            </SettingsSection>
            {/* Волна 2 (Шаг 8): потребление воркспейса за сутки и месяц против лимитов тарифа,
                пороги предупреждений и политика при 100% лимита. */}
            <SettingsSection title="Потребление и лимиты">
              <UsageDashboard />
            </SettingsSection>
            <SettingsSection title="Счета клиентам">
              <BillingSettingsTab />
            </SettingsSection>
            <DataSections />
          </>
        )}
      </div>
    </div>
  );
}

/** Секция вкладки: заголовок h2 + контент, разделены верхней границей (первая — без неё). */
function SettingsSection({ title, danger = false, children }: { title: string; danger?: boolean; children: ReactNode }) {
  return (
    <section className={cn("min-w-0 space-y-3.5 border-t border-border pt-6 first:border-t-0 first:pt-0", danger && "border-destructive/40")}>
      <h2 className={cn("text-sm font-semibold", danger && "text-critical-text")}>{title}</h2>
      {children}
    </section>
  );
}

/* ------------------------------------------------------------ Профиль */

/**
 * Учётная запись (этап 35; правка приёмки 2.7). Волна 4 (Шаг 15): профиль редактируется —
 * email и часовой пояс сохраняются в учётной записи (PATCH /api/auth/profile, аудит
 * member.profile.update), пароль меняется ТОЛЬКО с подтверждением текущего (аудит
 * security.password, прочие сессии гасятся). Имя — логин входа: только чтение, честная
 * пометка (логин меняет администратор в «Пользователях»). Открытый режим (демо, без учётных
 * записей) — честное пояснение без форм: менять нечего.
 */
function ProfileSection() {
  const auth = useAuthStatus();
  const user = auth.data?.user ?? null;
  return (
    <div className="space-y-3">
      <ReadOnlyField label="Имя (логин)" value={user?.login ?? "Администратор"} id="settings-name" testId="settings-field-name" />
      <p className="text-xs text-muted-foreground">Логин — идентификатор входа; меняет администратор в «Роли и доступ → Пользователи и вход».</p>
      {user ? (
        <ProfileEditForm user={user} />
      ) : (
        <p className="text-[13px] text-muted-foreground" data-testid="settings-profile-demo">
          Открытый режим (демо): учётная запись не создана — email, часовой пояс и смена пароля появятся после создания первого администратора (вход в приложение).
        </p>
      )}
    </div>
  );
}

/**
 * Формы профиля (Волна 4, Шаг 15): email + часовой пояс (сохранение — PATCH /api/auth/profile)
 * и смена пароля с обязательным текущим паролем. Каждая форма — своя кнопка и свой честный
 * фидбек; ошибка сервера показывается текстом (например «Текущий пароль неверный»).
 */
function ProfileEditForm({ user }: { user: { login: string; role: string; email?: string | null; timezone?: string | null } }) {
  const save = useSaveProfile();
  const [email, setEmail] = useState(user.email ?? "");
  const [timezone, setTimezone] = useState(user.timezone ?? browserTimezoneRaw());
  const [profileMsg, setProfileMsg] = useState("");
  const [profileErr, setProfileErr] = useState("");
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [next2, setNext2] = useState("");
  const [passMsg, setPassMsg] = useState("");
  const [passErr, setPassErr] = useState("");

  const saveProfile = (): void => {
    setProfileErr("");
    setProfileMsg("");
    save.mutate(
      { email, timezone },
      {
        onSuccess: (res) => setProfileMsg("Профиль сохранён" + (res.profileChanged ? " — изменения записаны в журнал аудита" : " (без изменений)")),
        onError: (e) => setProfileErr(e.message)
      }
    );
  };

  const changePassword = (): void => {
    setPassErr("");
    setPassMsg("");
    save.mutate(
      { currentPassword: current, newPassword: next, newPassword2: next2 },
      {
        onSuccess: () => {
          setPassMsg("Пароль изменён — прочие сессии погашены, текущая осталась");
          setCurrent("");
          setNext("");
          setNext2("");
        },
        onError: (e) => setPassErr(e.message)
      }
    );
  };

  return (
    <>
      <div className="space-y-3" data-testid="settings-profile-form">
        <div className="space-y-1.5">
          <label htmlFor="settings-profile-email" className="text-[13px] font-medium text-muted-foreground">
            Email
          </label>
          <input id="settings-profile-email" className={FIELD} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="имя@домен.зона" autoComplete="off" data-testid="settings-profile-email" />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="settings-profile-tz" className="text-[13px] font-medium text-muted-foreground">
            Часовой пояс (IANA)
          </label>
          <input id="settings-profile-tz" className={FIELD} value={timezone} onChange={(e) => setTimezone(e.target.value)} placeholder="Europe/Moscow" autoComplete="off" data-testid="settings-profile-tz" />
        </div>
        <Button size="sm" disabled={save.isPending} onClick={saveProfile} data-testid="settings-profile-save">
          Сохранить профиль
        </Button>
        {profileMsg ? (
          <p role="status" aria-live="polite" className="text-[12.5px]" data-testid="settings-profile-message">
            {profileMsg}
          </p>
        ) : null}
        {profileErr ? (
          <p role="alert" aria-live="polite" className="text-[12.5px] text-critical" data-testid="settings-profile-error">
            {profileErr}
          </p>
        ) : null}
      </div>
      <div className="space-y-3 border-t border-border pt-4" data-testid="settings-password-form">
        <p className="text-[13px] font-medium">Смена пароля</p>
        <p className="text-xs text-muted-foreground">Текущий пароль обязателен — без него смена не применяется. После смены прочие сессии погашаются (текущая остаётся), событие пишется в журнал аудита.</p>
        <div className="grid min-w-0 gap-2 sm:grid-cols-2">
          <PasswordInput value={current} onChange={setCurrent} label="Текущий пароль" testId="settings-password-current" autoComplete="current-password" />
          <PasswordInput value={next} onChange={setNext} label="Новый пароль" testId="settings-password-new" autoComplete="new-password" />
          <PasswordInput value={next2} onChange={setNext2} label="Новый пароль ещё раз" testId="settings-password-new2" autoComplete="new-password" />
        </div>
        <Button size="sm" disabled={!current || !next || save.isPending} onClick={changePassword} data-testid="settings-password-submit">
          Изменить пароль
        </Button>
        {passMsg ? (
          <p role="status" aria-live="polite" className="text-[12.5px]" data-testid="settings-password-message">
            {passMsg}
          </p>
        ) : null}
        {passErr ? (
          <p role="alert" aria-live="polite" className="text-[12.5px] text-critical" data-testid="settings-password-error">
            {passErr}
          </p>
        ) : null}
      </div>
    </>
  );
}

/** Поле пароля: type=password с подписью и testId (единый стиль полей вкладки). */
function PasswordInput({ value, onChange, label, testId, autoComplete }: { value: string; onChange: (v: string) => void; label: string; testId: string; autoComplete: string }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={testId} className="text-[13px] font-medium text-muted-foreground">
        {label}
      </label>
      <input id={testId} type="password" className={FIELD} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} data-testid={testId} />
    </div>
  );
}

/** Сырой IANA-идентификатор браузерного пояса — начальное значение поля «Часовой пояс». */
function browserTimezoneRaw(): string {
  if (typeof Intl === "undefined") return "UTC";
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}

/** Поле только для чтения: значение показывается текстом (правка приёмки 2.7 — не серым полем ввода). */
function ReadOnlyField({ label, value, id, testId }: { label: string; value: string; id: string; testId: string }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-[13px] font-medium text-muted-foreground">
        {label}
      </label>
      <p id={id} data-testid={testId} className="text-sm text-foreground">
        {value}
      </p>
    </div>
  );
}

/** Блокиров приложения: завершить сессию на этом устройстве. Без рамки (правка приёмки 2.7). */
function AppLockSection() {
  const logout = useLogout();
  return (
    <div className="flex items-center justify-between gap-3" data-testid="settings-lock">
      <div className="min-w-0">
        <p className="text-sm font-medium">Завершить сессию</p>
        <p className="text-xs text-muted-foreground">До входа по логину и паролю приложение закрыто на этом устройстве.</p>
      </div>
      <Button variant="secondary" size="sm" disabled={logout.isPending} onClick={() => logout.mutate()} data-testid="settings-lock-button">
        Заблокировать
      </Button>
    </div>
  );
}

/* ----------------------------------------------------------- Компания */

/**
 * Секция «Компания» вкладки «Профиль»: название и описание подставляются из профиля компании
 * (GET /api/company-profile — те же данные, что в «Хранилище»; этап 31: без пустых
 * заглушек при заполненном профиле). Сайт — локальное значение пользователя.
 */
function CompanyForm({ profileQ }: { profileQ: { data?: CompanyProfile; isPending: boolean; isError: boolean; error: Error | null } }) {
  const [name, setName] = useState<string | null>(null);
  const [site, setSite] = useState<string>(SETTINGS_DEFAULTS.companySite);
  const [about, setAbout] = useState<string | null>(null);

  if (profileQ.isPending) {
    return (
      <p className="text-[13px] text-muted-foreground" aria-busy="true">
        Загрузка описания компании…
      </p>
    );
  }
  if (profileQ.isError) {
    return (
      <p role="alert" className="text-[13px] text-critical-text">
        {profileQ.error?.message ?? "Не удалось загрузить профиль"}
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <Field label="Название" value={name ?? profileQ.data?.name ?? ""} onChange={setName} id="settings-company-name" testId="settings-company-name" />
      <Field label="Сайт" value={site} onChange={setSite} id="settings-company-site" testId="settings-company-site" />
      <div className="space-y-1.5">
        <label htmlFor="settings-company-about" className="text-[13px] font-medium text-muted-foreground">
          О компании
        </label>
        <textarea
          id="settings-company-about"
          value={about ?? profileQ.data?.about ?? ""}
          rows={3}
          maxLength={2000}
          onChange={(e) => setAbout(e.target.value)}
          className="w-full rounded-sm border border-input bg-card px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-ring"
          data-testid="settings-company-about"
        />
      </div>
      <p className="text-xs text-muted-foreground">Контекст для AI-сотрудников редактируется в разделе «Хранилище и база знаний».</p>
    </div>
  );
}

/* --------------------------------------------------------------- Роли */

/** Таблица «Роли и доступ» — фикстура прототипа; заголовок секции даёт SettingsSection. */
function RolesTable() {
  return (
    <div className="min-w-0 overflow-x-auto">
      <table className="w-full min-w-[320px] text-left text-sm" data-testid="settings-roles">
        <thead>
          <tr className="border-b border-border text-[13px] text-muted-foreground">
            <th className="py-2 pr-3 font-medium">Роль</th>
            <th className="py-2 font-medium">Доступ</th>
          </tr>
        </thead>
        <tbody>
          {ROLE_ACCESS.map((r) => (
            <tr key={r.role} className="border-b border-border last:border-b-0" data-testid="settings-role-row" data-role={r.role}>
              <td className="py-2.5 pr-3">{r.role}</td>
              <td className="py-2.5 text-muted-foreground">{r.access}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ------------------------------------------------------ Пользователи (этап 18) */

/**
 * Управление учётными записями (этап 18): пока пользователей нет — создание первого
 * администратора (при миграции с PIN-установки нужен действующий PIN, после чего PIN
 * отключается); у админа — список пользователей, смена роли/пароля, удаление; прочим
 * ролям видна только их собственная роль. Сессия — 7 дней, lockout — 5 попыток/15 минут.
 */
function SecurityCard() {
  const status = useAuthStatus();
  const mode = status.data?.mode;
  const isAdmin = mode === "open" || status.data?.user?.role === "admin";
  const usersQ = useUsers();
  const [feedback, setFeedback] = useState<{ text: string; kind: "status" | "alert" }>({ text: "", kind: "status" });

  return (
    <div className="min-w-0" data-testid="settings-security">
      {feedback.text ? (
        <p role={feedback.kind} aria-live="polite" className="mb-3 text-[13px]" data-testid="settings-users-feedback">
          {feedback.text}
        </p>
      ) : null}
      {mode === "users" && status.data?.user ? (
        <p className="mb-3 text-[13px] text-muted-foreground" data-testid="settings-current-user">
          Вы вошли как <b>{status.data.user.login}</b> — роль {userRoleLabel(status.data.user.role)}.
        </p>
      ) : null}
      {mode === "open" || mode === "pin" ? <BootstrapForm onFeedback={(t, k) => setFeedback({ text: t, kind: k })} pinMode={mode === "pin"} setupCodeRequired={!!status.data?.setupCodeRequired} /> : null}
      {isAdmin && mode === "users" ? <UsersAdmin onFeedback={(t, k) => setFeedback({ text: t, kind: k })} /> : null}
      {usersQ.isError && isAdmin ? (
        <p role="alert" className="text-[13px] text-critical-text">{usersQ.error?.message}</p>
      ) : null}
    </div>
  );
}

/** Создание первого администратора: с PIN (миграция) или без (свежая установка).
 *  R4A: на свежей установке в production обязателен одноразовый код установки — он выводится
 *  в консоль сервера при старте и лежит в .data/setup-token. */
function BootstrapForm({ onFeedback, pinMode, setupCodeRequired }: { onFeedback: (t: string, k: "status" | "alert") => void; pinMode: boolean; setupCodeRequired: boolean }) {
  const bootstrap = useBootstrapAdmin();
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [pin, setPin] = useState("");
  const [setupCode, setSetupCode] = useState("");
  const busy = bootstrap.isPending;
  const submit = (): void =>
    bootstrap.mutate(
      pinMode ? { login, password, password2, pin } : { login, password, password2, setupCode: setupCode || undefined },
      {
        onSuccess: () => onFeedback(`Администратор ${login} создан — вход теперь по логину и паролю`, "status"),
        onError: (e) => onFeedback(e.message, "alert")
      }
    );
  return (
    <div className="space-y-3 rounded-sm border border-input p-3" data-testid="settings-bootstrap">
      <p className="text-[13.5px] font-medium">{pinMode ? "Создайте первого администратора" : "Включить вход по учётным записям"}</p>
      {pinMode ? (
        // R4A: поле старого PIN вернули — API миграции требует верный PIN (подтверждение права);
        // без него кнопка создания админа в режиме миграции заблокирована навсегда.
        <input
          className={FIELD}
          type="text"
          autoComplete="off"
          inputMode="numeric"
          placeholder="Текущий PIN"
          aria-label="Текущий PIN"
          value={pin}
          onChange={(e) => setPin(e.target.value)}
          data-testid="settings-bootstrap-pin"
        />
      ) : null}
      {!pinMode && setupCodeRequired ? (
        <input
          className={FIELD}
          type="text"
          autoComplete="off"
          placeholder="Код установки (из консоли сервера)"
          aria-label="Код установки"
          value={setupCode}
          onChange={(e) => setSetupCode(e.target.value)}
          data-testid="settings-bootstrap-code"
        />
      ) : null}
      <input className={FIELD} type="text" autoComplete="username" placeholder="Логин администратора" aria-label="Логин администратора" value={login} onChange={(e) => setLogin(e.target.value)} data-testid="settings-bootstrap-login" />
      <input className={FIELD} type="password" autoComplete="new-password" placeholder="Пароль (от 10 знаков, с цифрой)" aria-label="Пароль администратора" value={password} onChange={(e) => setPassword(e.target.value)} data-testid="settings-bootstrap-password" />
      <input className={FIELD} type="password" autoComplete="new-password" placeholder="Повторите пароль" aria-label="Повторите пароль" value={password2} onChange={(e) => setPassword2(e.target.value)} data-testid="settings-bootstrap-password2" />
      <Button size="sm" disabled={busy || !login || password.length < 10 || password2 !== password || (pinMode && !pin) || (!pinMode && setupCodeRequired && !setupCode)} onClick={submit} data-testid="settings-bootstrap-submit">
        {busy ? "Создаём…" : "Создать администратора"}
      </Button>
      <p className="text-xs text-muted-foreground">
        {pinMode
          ? "Верный PIN подтверждает право настроить вход; после создания администратора PIN отключается совсем."
          : setupCodeRequired
            ? "Код установки выведен в консоль сервера при старте (docker compose logs app) — он одноразовый и подтверждает право создать первого администратора."
            : "Пароль от 10 знаков с хотя бы одной цифрой; на сервере хранится только хэш — сам пароль нигде не сохраняется."}
      </p>
    </div>
  );
}

/** Список пользователей админом: смена роли, пароля, удаление; форма создания. */
function UsersAdmin({ onFeedback }: { onFeedback: (t: string, k: "status" | "alert") => void }) {
  const usersQ = useUsers();
  const create = useCreateUser();
  const patch = usePatchUser();
  const del = useDeleteUser();
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [role, setRole] = useState("viewer");

  const onCreate = (): void =>
    create.mutate(
      { login, password, password2, role },
      {
        onSuccess: (u) => { onFeedback(`Пользователь ${u.login} создан (роль ${userRoleLabel(u.role)})`, "status"); setLogin(""); setPassword(""); setPassword2(""); setRole("viewer"); },
        onError: (e) => onFeedback(e.message, "alert")
      }
    );

  const onRole = (u: PublicUser, next: string): void =>
    patch.mutate(
      { id: u.id, role: next },
      {
        onSuccess: (r) => onFeedback(`Роль ${r.login} изменена на ${userRoleLabel(r.role)}; его сессии завершены`, "status"),
        onError: (e) => onFeedback(e.message, "alert")
      }
    );

  const onDelete = (u: PublicUser): void =>
    del.mutate(u.id, {
      onSuccess: () => onFeedback(`Пользователь ${u.login} удалён`, "status"),
      onError: (e) => onFeedback(e.message, "alert")
    });

  return (
    <div className="space-y-4">
      <div className="min-w-0 overflow-x-auto" data-testid="settings-users-list">
        {(usersQ.data?.users ?? []).map((u) => (
          <div key={u.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-border py-2 last:border-b-0" data-testid="settings-user-row" data-login={u.login}>
            <div className="min-w-0">
              <div className="text-[13.5px] font-medium">{u.login}</div>
              <div className="text-xs text-muted-foreground">{userRoleLabel(u.role)}</div>
            </div>
            <div className="flex items-center gap-2">
              <select
                aria-label={`Роль: ${u.login}`}
                value={u.role}
                onChange={(e) => onRole(u, e.target.value)}
                className="h-8 rounded-sm border border-input bg-card px-2 text-xs focus-visible:outline-2 focus-visible:outline-ring"
                data-testid="settings-user-role"
              >
                {USER_ROLES.map((r) => (
                  <option key={r.id} value={r.id}>{r.label}</option>
                ))}
              </select>
              <Button variant="ghost" size="sm" disabled={del.isPending} onClick={() => onDelete(u)} data-testid="settings-user-delete">
                Удалить
              </Button>
            </div>
          </div>
        ))}
      </div>
      <div className="space-y-2 rounded-sm border border-input p-3" data-testid="settings-user-create">
        <p className="text-[13.5px] font-medium">Новый пользователь</p>
        <input className={FIELD} type="text" placeholder="Логин" aria-label="Логин нового пользователя" value={login} onChange={(e) => setLogin(e.target.value)} data-testid="settings-user-login" />
        <input className={FIELD} type="password" autoComplete="new-password" placeholder="Пароль (от 10 знаков, с цифрой)" aria-label="Пароль нового пользователя" value={password} onChange={(e) => setPassword(e.target.value)} data-testid="settings-user-password" />
        <input className={FIELD} type="password" autoComplete="new-password" placeholder="Повторите пароль" aria-label="Повторите пароль нового пользователя" value={password2} onChange={(e) => setPassword2(e.target.value)} data-testid="settings-user-password2" />
        <select aria-label="Роль нового пользователя" value={role} onChange={(e) => setRole(e.target.value)} className={FIELD} data-testid="settings-user-role-new">
          {USER_ROLES.map((r) => (
            <option key={r.id} value={r.id}>{r.label}</option>
          ))}
        </select>
        <Button size="sm" disabled={create.isPending || !login || password.length < 10 || password2 !== password} onClick={onCreate} data-testid="settings-user-create-button">
          {create.isPending ? "Создаём…" : "Создать пользователя"}
        </Button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------- Каналы */

function ChannelsSection({ channelsQ }: { channelsQ: { data?: { id: string; name: string }[] | undefined } }) {
  return (
    <div className="min-w-0">
      <div className="flex flex-wrap gap-2" data-testid="settings-channels">
        {(channelsQ.data ?? []).map((c, i) => (
          <span
            key={c.id}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-chip border px-2.5 py-1 text-xs",
              i < 3 ? "border-accent bg-accent-soft text-accent" : "border-border bg-card text-muted-foreground"
            )}
            data-testid="settings-channel-chip"
            data-channel={c.id}
          >
            {c.name}
          </span>
        ))}
      </div>
      {/* Блок 3.1: управление интеграциями — единый раздел «Интеграции»; здесь только краткая ссылка-переход. */}
      <p className="mt-3 text-xs text-muted-foreground">
        Ключи, тумблеры и статусы подключений — в разделе{" "}
        <Link href="/integrations" className="text-accent underline underline-offset-2 hover:no-underline" data-testid="settings-channels-integrations-link">
          «Интеграции»
        </Link>
        .
      </p>
    </div>
  );
}

/* ------------------------------------------------------- Уведомления */

function NotificationsTab() {
  const notifQ = useNotifySettings();
  const setToggle = useSetNotifyToggle();
  const saveSmtp = useSaveSmtp();
  const sendTest = useTestNotification();
  const setDigest = useSetDigestMode();
  const sendDigest = useSendDigestNow();
  const [toggles, setToggles] = useState<Record<string, boolean>>({});
  const [smtp, setSmtp] = useState({ host: "", port: "587", secure: false, user: "", pass: "", from: "", to: "" });
  const [smtpTouched, setSmtpTouched] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; kind: "status" | "alert" }>({ text: "", kind: "status" });

  if (notifQ.isPending) {
    return (
      <p className="text-[13px] text-muted-foreground" aria-busy="true">
        Загрузка уведомлений…
      </p>
    );
  }
  if (notifQ.isError) {
    return (
      <p role="alert" className="text-[13px] text-critical-text">
        {notifQ.error?.message ?? "Не удалось загрузить уведомления"}
      </p>
    );
  }
  const state = notifQ.data;

  const toggleOf = (key: string, def: boolean): boolean => (key in toggles ? toggles[key] : state.toggles[key] ?? def);
  const flip = (key: string, next: boolean): void => {
    setToggles((prev) => ({ ...prev, [key]: next })); // оптимистично, ответ подтверждает
    setToggle.mutate(
      { key, enabled: next },
      { onError: (e) => setFeedback({ text: e.message, kind: "alert" }) }
    );
  };

  const smtpForm = smtpTouched ? smtp : {
    host: state.smtp?.host ?? "",
    port: String(state.smtp?.port ?? 587),
    secure: state.smtp?.secure ?? false,
    user: state.smtp?.user ?? "",
    pass: "", // пусто = «оставить сохранённый пароль»
    from: state.smtp?.from ?? "",
    to: state.smtp?.to ?? ""
  };

  const save = (): void => {
    setFeedback({ text: "Сохранение SMTP…", kind: "status" });
    saveSmtp.mutate(
      { host: smtpForm.host.trim(), port: Number(smtpForm.port), secure: smtpForm.secure, user: smtpForm.user.trim(), pass: smtpForm.pass, from: smtpForm.from.trim(), to: smtpForm.to.trim() },
      {
        onSuccess: (d) => setFeedback({ text: d.ok ? "SMTP сохранён — события будут отправляться почтой" : "SMTP сохранён", kind: "status" }),
        onError: (e) => setFeedback({ text: e.message, kind: "alert" })
      }
    );
  };
  const test = (): void => {
    setFeedback({ text: "Отправка тестового письма…", kind: "status" });
    sendTest.mutate(undefined, {
      onSuccess: (d) => setFeedback({ text: d.message, kind: d.ok ? "status" : "alert" }),
      onError: (e) => setFeedback({ text: e.message, kind: "alert" })
    });
  };

  return (
    <div className="space-y-3.5">
      {NOTIFICATION_TOGGLES.map((t, i) => (
        <div key={t.key} className="flex items-center justify-between gap-3">
          <div className="min-w-0 text-[13.5px] font-medium">{t.key}</div>
          <Switch
            checked={toggleOf(t.key, t.def)}
            onCheckedChange={(next) => flip(t.key, next)}
            label={`Уведомление: ${t.key}`}
            testId={`settings-sw-${i}`}
          />
        </div>
      ))}
      <p className="text-xs text-muted-foreground">Тумблеры сохраняются на сервере; письма уходят почтой, когда настроен SMTP.</p>
      {state.lastError && (
        <p role="alert" className="text-xs text-critical-text" data-testid="settings-notify-lasterror">
          Последняя ошибка отправки: {state.lastError.message}
        </p>
      )}
      {/* Волна 4 (Шаг 17): SMTP-дайджест сводки для администраторов */}
      <div className="space-y-2 border-t border-border pt-3" data-testid="settings-digest">
        <div className="section-label">Дайджест для администраторов</div>
        <p className="text-xs text-muted-foreground">
          Регулярная сводка на email администраторов (email заполняется в «Настройки → Профиль»): новые лиды, закрытые диалоги, передачи человеку, сообщения Telegram и средняя оценка CSAT. Отправляется через SMTP выше; ежедневный и еженедельный — после 09:00, не чаще раза в период.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="digest-mode">Режим дайджеста</label>
          <select
            id="digest-mode"
            className="h-9 rounded-sm border border-input bg-card px-2 text-sm focus-visible:outline-2 focus-visible:outline-ring"
            value={state.digest?.mode ?? "off"}
            onChange={(e) =>
              setDigest.mutate(e.target.value as "off" | "daily" | "weekly", {
                onSuccess: () => setFeedback({ text: "Режим дайджеста сохранён", kind: "status" }),
                onError: (err) => setFeedback({ text: err.message, kind: "alert" })
              })
            }
            data-testid="settings-digest-mode"
          >
            <option value="off">Выключен</option>
            <option value="daily">Ежедневно</option>
            <option value="weekly">Еженедельно</option>
          </select>
          <Button
            variant="secondary"
            size="sm"
            disabled={sendDigest.isPending}
            onClick={() =>
              sendDigest.mutate("daily", {
                onSuccess: (d) => setFeedback({ text: d.message, kind: d.ok ? "status" : "alert" }),
                onError: (err) => setFeedback({ text: err.message, kind: "alert" })
              })
            }
            data-testid="settings-digest-send"
          >
            {sendDigest.isPending ? "Отправка…" : "Отправить сейчас (за сутки)"}
          </Button>
        </div>
        {state.digest?.lastResult ? (
          <p className="text-xs text-muted-foreground" data-testid="settings-digest-lastresult">
            Последний итог: {state.digest.lastResult}
          </p>
        ) : null}
      </div>
      <div className="space-y-2 border-t border-border pt-3">
        <div className="section-label">SMTP-сервер</div>
        <div className="grid min-w-0 gap-2 sm:grid-cols-2">
          <input className={FIELD} type="text" placeholder="Сервер (smtp.example.com)" aria-label="SMTP-сервер" value={smtpForm.host}
            onChange={(e) => { setSmtpTouched(true); setSmtp((p) => ({ ...p, host: e.target.value })); }} data-testid="settings-smtp-host" />
          <input className={FIELD} type="text" inputMode="numeric" placeholder="Порт (587)" aria-label="SMTP-порт" value={smtpForm.port}
            onChange={(e) => { setSmtpTouched(true); setSmtp((p) => ({ ...p, port: e.target.value })); }} data-testid="settings-smtp-port" />
          <input className={FIELD} type="text" placeholder="Логин (необязательно)" aria-label="SMTP-логин" value={smtpForm.user}
            onChange={(e) => { setSmtpTouched(true); setSmtp((p) => ({ ...p, user: e.target.value })); }} data-testid="settings-smtp-user" />
          <input className={FIELD} type="password" autoComplete="new-password" placeholder="Пароль (пусто — не менять)" aria-label="SMTP-пароль" value={smtpForm.pass}
            onChange={(e) => { setSmtpTouched(true); setSmtp((p) => ({ ...p, pass: e.target.value })); }} data-testid="settings-smtp-pass" />
          <input className={FIELD} type="text" placeholder="Адрес отправителя" aria-label="Адрес отправителя" value={smtpForm.from}
            onChange={(e) => { setSmtpTouched(true); setSmtp((p) => ({ ...p, from: e.target.value })); }} data-testid="settings-smtp-from" />
          <input className={FIELD} type="text" placeholder="Получатели через запятую" aria-label="Получатели" value={smtpForm.to}
            onChange={(e) => { setSmtpTouched(true); setSmtp((p) => ({ ...p, to: e.target.value })); }} data-testid="settings-smtp-to" />
        </div>
        <label className="flex items-center gap-2 text-[12.5px] text-muted-foreground" htmlFor="smtp-secure">
          <Switch checked={smtpForm.secure} onCheckedChange={(next) => { setSmtpTouched(true); setSmtp((p) => ({ ...p, secure: next })); }} label="SMTP: защищённое соединение" testId="settings-smtp-secure" />
          secure (STARTTLS); порт 465 — неявный TLS
        </label>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" data-testid="settings-smtp-save" onClick={save}>Сохранить SMTP</Button>
          <Button variant="secondary" size="sm" data-testid="settings-smtp-test" onClick={test}>Отправить тестовое письмо</Button>
        </div>
        {feedback.text && (
          <p role={feedback.kind === "alert" ? "alert" : "status"} className={cn("text-[12px]", feedback.kind === "alert" ? "text-critical-text" : "text-muted-foreground")} data-testid="settings-smtp-feedback">
            {feedback.text}
          </p>
        )}
      </div>
      <EventsBusSection />
    </div>
  );
}

/* ------------------------------------------------------- Шина событий (этап 23) */

/**
 * Секция «Шина событий» вкладки «Уведомления» (этап 23): по каждому коду события — тумблеры
 * доставки (колокольчик / webhook; email управляется тумблерами SMTP выше через маппинг этапа 20),
 * ниже — webhook-приёмники: до 3 URL, включение и последняя ошибка доставки. Минимальная роль
 * видимости кода показана подписью (подписки по роли). Тумблеры — менеджер и выше, URL — админ.
 */
function EventsBusSection() {
  const eventsQ = useEventsCenter();
  const setToggle = useSetEventToggle();
  const saveWebhooks = useSaveWebhooks();
  const [urls, setUrls] = useState<string[] | null>(null);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [secret, setSecret] = useState("");
  const [feedback, setFeedback] = useState<{ text: string; kind: "status" | "alert" }>({ text: "", kind: "status" });

  if (eventsQ.isPending) {
    return (
      <div className="space-y-2 border-t border-border pt-3" aria-busy="true">
        <div className="section-label">Шина событий</div>
        <p className="text-xs text-muted-foreground">Загрузка подписок…</p>
      </div>
    );
  }
  if (eventsQ.isError) {
    return (
      <div className="space-y-2 border-t border-border pt-3">
        <div className="section-label">Шина событий</div>
        <p role="alert" className="text-xs text-critical-text">
          {eventsQ.error?.message ?? "Не удалось загрузить подписки шины"}
        </p>
      </div>
    );
  }

  const state = eventsQ.data;
  const urlForm = urls ?? (state.webhooks.urls.length > 0 ? state.webhooks.urls : [""]);
  const enabledForm = enabled ?? state.webhooks.enabled;

  const save = (): void => {
    setFeedback({ text: "Сохранение webhook-приёмников…", kind: "status" });
    saveWebhooks.mutate(
      {
        enabled: enabledForm,
        urls: urlForm.map((u) => u.trim()).filter((u) => u.length > 0),
        ...(secret.trim() ? { secret: secret.trim() } : {})
      },
      {
        onSuccess: (d) => setFeedback({ text: `Webhook сохранён: приёмников ${d.webhooks.urls.length}${d.webhooks.enabled ? ", включён" : ", выключен"}${d.webhooks.secretMasked ? `, секрет подписи ${d.webhooks.secretMasked}` : ""}`, kind: "status" }),
        onError: (e) => setFeedback({ text: e.message, kind: "alert" })
      }
    );
    setSecret("");
  };

  const ROLE_LABEL: Record<string, string> = { viewer: "все роли", manager: "менеджер и выше", admin: "только админ" };

  return (
    <div className="space-y-2 border-t border-border pt-3" data-testid="settings-events-bus">
      <div className="section-label">Шина событий</div>
      <p className="text-xs text-muted-foreground">
        События платформы приходят в колокольчик; вебхук — уведомления POST-запросом на приёмники (повторные доставки — в
        разработке; при заданном секрете доставки подписываются HMAC-SHA256, см. ниже); письма — тумблеры SMTP выше.
      </p>
      <div className="space-y-2">
        {state.codes.map((c) => (
          /* Строка события — жёсткий flex без переноса: текст слева (min-width: 0, flex: 1 —
             длинные коды обрезаются внутри своего блока), тумблеры справа (shrink-0) всегда
             в одной строке и выстроены в ровную вертикальную колонку по правому краю. */
          <div key={c.code} className="flex items-center justify-between gap-4">
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-[13.5px]">
                <span className="font-medium">{c.title}</span>
                <span className="ml-2 font-data text-xs text-muted-foreground">{c.code} · {ROLE_LABEL[c.minRole]}</span>
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-3">
              <label className="flex items-center gap-1.5 text-[12px] text-muted-foreground" htmlFor={`bus-bell-${c.code}`}>
                <Switch
                  checked={c.bell}
                  onCheckedChange={(next) => setToggle.mutate({ code: c.code, channels: { bell: next } }, { onError: (e) => setFeedback({ text: e.message, kind: "alert" }) })}
                  label={`Колокольчик: ${c.title}`}
                  testId={`bus-bell-${c.code}`}
                />
                колокольчик
              </label>
              <label className="flex items-center gap-1.5 text-[12px] text-muted-foreground" htmlFor={`bus-webhook-${c.code}`}>
                <Switch
                  checked={c.webhook}
                  onCheckedChange={(next) => setToggle.mutate({ code: c.code, channels: { webhook: next } }, { onError: (e) => setFeedback({ text: e.message, kind: "alert" }) })}
                  label={`Webhook: ${c.title}`}
                  testId={`bus-webhook-${c.code}`}
                />
                webhook
              </label>
            </div>
          </div>
        ))}
      </div>
      <div className="space-y-2 border-t border-border pt-3">
        <label className="flex items-center gap-2 text-[12.5px] text-muted-foreground" htmlFor="bus-webhooks-enabled">
          <Switch
            checked={enabledForm}
            onCheckedChange={(next) => setEnabled(next)}
            label="Webhook-доставка включена"
            testId="bus-webhooks-enabled"
          />
          webhook-доставка включена
        </label>
        <div className="grid gap-2">
          {[0, 1, 2].map((i) => (
            <input
              key={i}
              className={FIELD}
              type="url"
              placeholder={i === 0 ? "https://example.com/hook (приёмник события)" : "Второй / третий приёмник (необязательно)"}
              aria-label={`Webhook URL ${i + 1}`}
              value={urlForm[i] ?? ""}
              data-testid={`bus-url-${i}`}
              onChange={(e) => {
                const next = [...urlForm];
                next[i] = e.target.value;
                setUrls(next);
              }}
            />
          ))}
        </div>
        {/* Волна 6 (Шаг 22): секрет HMAC-SHA256 подписи исходящих вебхуков (X-AIWS-Timestamp /
            X-AIWS-Signature от строки `${timestamp}.${rawBody}`); в браузер уходит только маска. */}
        <div className="grid min-w-0 gap-2 sm:grid-cols-[1fr_auto]" data-testid="bus-secret-row">
          <input
            className={FIELD}
            type="password"
            autoComplete="new-password"
            placeholder={state.webhooks.secretMasked ? `Секрет подписи (${state.webhooks.secretMasked}) — введите новый или оставьте пустым` : "Секрет HMAC-подписи приёмника (необязательно)"}
            aria-label="Секрет HMAC-подписи webhook-приёмника"
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
            data-testid="bus-secret"
          />
          {state.webhooks.secretMasked ? (
            <Button size="sm" variant="ghost" data-testid="bus-secret-clear" onClick={() => saveWebhooks.mutate({ enabled: enabledForm, urls: urlForm.map((u) => u.trim()).filter((u) => u.length > 0), clearSecret: true }, { onSuccess: () => setFeedback({ text: "Секрет подписи убран — доставки уходят без подписи", kind: "status" }), onError: (e) => setFeedback({ text: e.message, kind: "alert" }) })}>
              Убрать секрет
            </Button>
          ) : null}
        </div>
        <p className="text-xs text-muted-foreground">
          Секрет задан — каждая доставка подписывается: заголовки X-AIWS-Timestamp и X-AIWS-Signature «sha256=&lt;hex&gt;» от строки
          «время_в_мс.тело» ключом-секретом (HMAC-SHA256). Проверка на приёмнике: пересчитайте HMAC и сверьте подпись и свежесть timestamp.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" data-testid="bus-webhooks-save" onClick={save}>Сохранить webhook</Button>
        </div>
        {state.webhooks.lastError && (
          <p role="alert" className="text-xs text-critical-text" data-testid="bus-webhook-lasterror">
            Последняя ошибка webhook: {state.webhooks.lastError.message}
          </p>
        )}
        {feedback.text && (
          <p role={feedback.kind === "alert" ? "alert" : "status"} className={cn("text-[12px]", feedback.kind === "alert" ? "text-critical-text" : "text-muted-foreground")} data-testid="bus-feedback">
            {feedback.text}
          </p>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------- Календарь CalDAV (этап 24) */

const CALDAV_FIELD = "h-9 w-full rounded-sm border border-border bg-card px-3 text-[13px] outline-none placeholder:text-muted-foreground";

/**
 * Вкладка «Календарь» (этап 24): CalDAV-аккаунты (до 3, по прецеденту ботов Telegram),
 * «Проверить связь» (PROPFIND) и «Синхронизировать» (push+pull) с итогом, автосинк-тумблер,
 * последняя ошибка. Пароль уходит только на сервер; в форме пустое поле = «не менять».
 */
function CalendarSettingsTab() {
  const calQ = useCalendarAccounts();
  const addAccount = useAddCalendarAccount();
  const updateAccount = useUpdateCalendarAccount();
  const deleteAccount = useDeleteCalendarAccount();
  const runSync = useCalendarSync();
  const [form, setForm] = useState({ name: "", url: "", user: "", pass: "" });
  const [feedback, setFeedback] = useState<{ text: string; kind: "status" | "alert" }>({ text: "", kind: "status" });

  if (calQ.isPending) {
    return (
      <p className="text-[13px] text-muted-foreground" aria-busy="true">
        Загрузка календаря…
      </p>
    );
  }
  if (calQ.isError) {
    return (
      <p role="alert" className="text-[13px] text-critical-text">
        {calQ.error?.message ?? "Не удалось загрузить календарь"}
      </p>
    );
  }
  const state = calQ.data;

  const save = (): void => {
    setFeedback({ text: "Сохранение аккаунта…", kind: "status" });
    addAccount.mutate(
      { name: form.name.trim(), url: form.url.trim(), user: form.user.trim(), pass: form.pass, autoSync: true },
      {
        onSuccess: (d) => {
          setFeedback({ text: d.ok ? `Аккаунт «${d.account.name}» сохранён — нажмите «Синхронизировать»` : "Аккаунт сохранён", kind: "status" });
          setForm({ name: "", url: "", user: "", pass: "" });
        },
        onError: (e) => setFeedback({ text: e.message, kind: "alert" })
      }
    );
  };

  const fmtSync = (r: { pushed: number; pulled: number; updated: number; skipped: number }): string =>
    `push ${r.pushed}, pull ${r.pulled} (новых, обновлено ${r.updated}, совпало ${r.skipped})`;

  return (
    <div className="space-y-3.5" data-testid="settings-calendar">
      <p className="text-xs text-muted-foreground">
        CalDAV (RFC 4791): события публикуются на сервер (PUT) и загружаются из него (REPORT) по UID; Google Calendar API — отдельный OAuth-сервис, пока не поддержан. Дедлайны задач напоминают через шину (письмо — тумблер «Дедлайн задачи» в «Уведомлениях»).
      </p>
      {state.accounts.length === 0 ? (
        <p className="text-[13px] text-muted-foreground" data-testid="settings-caldav-empty">
          Календарных серверов нет — добавьте CalDAV-коллекцию (…/calendars/user/calendar/)
        </p>
      ) : (
        <div className="space-y-2">
          {state.accounts.map((a) => (
            <div key={a.id} className="space-y-1.5 rounded-sm border border-border p-2.5" data-testid={`caldav-account-${a.id}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13.5px] font-medium">{a.name}</span>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Button variant="secondary" size="sm" data-testid={`caldav-probe-${a.id}`} onClick={() => runSync.mutate({ id: a.id, probe: true }, { onSuccess: (d) => setFeedback({ text: d.message ?? "", kind: d.ok ? "status" : "alert" }), onError: (e) => setFeedback({ text: e.message, kind: "alert" }) })}>
                    Проверить связь
                  </Button>
                  <Button size="sm" data-testid={`caldav-sync-${a.id}`} onClick={() => runSync.mutate({ id: a.id, probe: false }, { onSuccess: (d) => setFeedback({ text: `Синхронизация: ${fmtSync({ pushed: d.pushed ?? 0, pulled: d.pulled ?? 0, updated: d.updated ?? 0, skipped: d.skipped ?? 0 })}`, kind: d.ok ? "status" : "alert" }), onError: (e) => setFeedback({ text: e.message, kind: "alert" }) })}>
                    Синхронизировать
                  </Button>
                  <Button variant="secondary" size="sm" data-testid={`caldav-autosync-${a.id}`} onClick={() => updateAccount.mutate({ id: a.id, patch: { autoSync: !a.autoSync } }, { onError: (e) => setFeedback({ text: e.message, kind: "alert" }) })}>
                    Автосинк: {a.autoSync ? "вкл" : "выкл"}
                  </Button>
                  <Button variant="secondary" size="sm" data-testid={`caldav-delete-${a.id}`} onClick={() => deleteAccount.mutate({ id: a.id }, { onError: (e) => setFeedback({ text: e.message, kind: "alert" }) })}>
                    Удалить
                  </Button>
                </div>
              </div>
              <div className="font-data text-xs text-muted-foreground">
                {a.url} · {a.user} · пароль {a.passMask}
              </div>
              {state.lastSync[a.id] && <div className="text-xs text-muted-foreground" data-testid={`caldav-lastsync-${a.id}`}>Последний синк: {fmtSync(state.lastSync[a.id])}</div>}
              {state.lastError[a.id] && (
                <p role="alert" className="flex items-start gap-1.5 text-xs" data-testid={`caldav-lasterror-${a.id}`}>
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-critical" aria-hidden />
                  <span>{state.lastError[a.id].message}</span>
                </p>
              )}
            </div>
          ))}
        </div>
      )}
      <div className="space-y-2 border-t border-border pt-3">
        <div className="section-label">Добавить CalDAV-сервер</div>
        <div className="grid min-w-0 gap-2 sm:grid-cols-2">
          <input className={CALDAV_FIELD} type="text" placeholder="Имя (Рабочий календарь)" aria-label="Имя CalDAV-аккаунта" value={form.name} data-testid="caldav-name"
            onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} />
          <input className={CALDAV_FIELD} type="url" placeholder="https://cloud.example.com/…/calendars/user/calendar/" aria-label="URL коллекции календаря" value={form.url} data-testid="caldav-url"
            onChange={(e) => setForm((p) => ({ ...p, url: e.target.value }))} />
          <input className={CALDAV_FIELD} type="text" placeholder="Логин" aria-label="Логин CalDAV" value={form.user} data-testid="caldav-user"
            onChange={(e) => setForm((p) => ({ ...p, user: e.target.value }))} />
          <input className={CALDAV_FIELD} type="password" autoComplete="new-password" placeholder="Пароль приложения" aria-label="Пароль CalDAV" value={form.pass} data-testid="caldav-pass"
            onChange={(e) => setForm((p) => ({ ...p, pass: e.target.value }))} />
        </div>
        <Button size="sm" data-testid="caldav-save" onClick={save}>Сохранить аккаунт</Button>
        {feedback.text && (
          <p role={feedback.kind === "alert" ? "alert" : "status"} className={cn("text-[12px]", feedback.kind === "alert" ? "text-critical-text" : "text-muted-foreground")} data-testid="caldav-feedback">
            {feedback.text}
          </p>
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------- Тариф */

/**
 * Вкладка «Тариф» (этап 7): выбор тарифа и сохранение в профиле компании
 * (companyProfile.update). Названия без цен; биллинг — внешний сервис, в демо не подключён.
 */
function TariffTab({ profileQ }: { profileQ: { data?: CompanyProfile; isPending: boolean; isError: boolean; error: Error | null } }) {
  const save = useSaveCompanyProfile();
  const [picked, setPicked] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; kind: "status" | "alert" }>({ text: "", kind: "status" });

  if (profileQ.isPending) {
    return (
      <p className="text-[13px] text-muted-foreground" aria-busy="true">
        Загрузка тарифа…
      </p>
    );
  }
  if (profileQ.isError) {
    return (
      <p role="alert" className="text-[13px] text-critical-text">
        {profileQ.error?.message ?? "Не удалось загрузить профиль"}
      </p>
    );
  }

  const current = picked ?? profileQ.data?.tariff ?? DEFAULT_TARIFF;
  const changed = current !== (profileQ.data?.tariff ?? DEFAULT_TARIFF);

  const submit = (): void =>
    save.mutate(
      { tariff: current },
      {
        onSuccess: () => setFeedback({ text: `Тариф сохранён: ${current}`, kind: "status" }),
        onError: (e) => setFeedback({ text: e.message, kind: "alert" })
      }
    );

  return (
    <div className="space-y-3">
      <div className="text-sm font-semibold" data-testid="settings-tariff-name">
        Тариф: {current}
      </div>
      <div className="space-y-1.5">
        <label htmlFor="settings-tariff-select" className="text-[13px] font-medium text-muted-foreground">
          Выбранный тариф
        </label>
        <select
          id="settings-tariff-select"
          value={current}
          onChange={(e) => { setPicked(e.target.value); setFeedback({ text: "", kind: "status" }); }}
          className="h-9 w-full rounded-sm border border-input bg-card px-2.5 text-sm focus-visible:outline-2 focus-visible:outline-ring"
          data-testid="settings-tariff-select"
        >
          {TARIFFS.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </div>
      <Button onClick={submit} disabled={save.isPending || !changed} data-testid="settings-tariff-save">
        Сохранить тариф
      </Button>
      {feedback.text ? (
        <p role={feedback.kind} aria-live="polite" className="text-[13px]" data-testid="settings-tariff-feedback">
          {feedback.text}
        </p>
      ) : null}
      <p className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
        <Clock className="size-3.5" aria-hidden />
        Цены не показываются. Смена тарифа сохраняется в данных приложения; биллинг — внешний сервис, в разработке.
      </p>
    </div>
  );
}

/* ------------------------------------------------------------- Данные */

/**
 * Секции «Данные» и «Опасные действия» вкладки «Тариф и данные» (этап 35): экспорт,
 * импорт и демо-загрузка — рабочие действия; очистка данных вынесена вниз, в отдельную
 * секцию с деструктивным оформлением. Обратная связь одна на обе секции
 * (data-testid=settings-data-feedback — контракты e2e сохранены).
 */
function DataSections() {
  const exportData = useExportData();
  const importData = useImportData();
  const resetData = useResetData();
  const loadDemo = useLoadDemoData();
  const [feedback, setFeedback] = useState<{ text: string; kind: "status" | "alert" }>({ text: "", kind: "status" });
  const fileRef = useRef<HTMLInputElement>(null);

  const onFeedback = (text: string, kind: "status" | "alert" = "status"): void => setFeedback({ text, kind });

  const onExport = (): void =>
    exportData.mutate(undefined, {
      onSuccess: (json) => {
        downloadJSON(json);
        onFeedback("Файл данных скачан");
      },
      onError: (e) => onFeedback(e.message, "alert")
    });

  const onFile = async (file: File | undefined): Promise<void> => {
    if (!file) return;
    const text = await file.text();
    importData.mutate(text, {
      onSuccess: (r) => onFeedback(importFeedback(r.dropped)),
      onError: (e) => onFeedback(e.message, "alert")
    });
  };

  const onReset = (): void =>
    resetData.mutate(undefined, {
      onSuccess: () => onFeedback("Данные очищены — чистый старт"),
      onError: (e) => onFeedback(e.message, "alert")
    });

  const onDemo = (): void =>
    loadDemo.mutate(undefined, {
      onSuccess: () => onFeedback("Демо-данные загружены — разделы заполнены примерами"),
      onError: (e) => onFeedback(e.message, "alert")
    });

  return (
    <>
      <SettingsSection title="Данные">
        {feedback.text ? (
          <p role={feedback.kind} aria-live="polite" className="text-[13px]" data-testid="settings-data-feedback">
            {feedback.text}
          </p>
        ) : null}
        <div className="space-y-3.5">
          {/* R5, пункт 1.4: подпись о ключе шифрования secrets.json — рядом с экспортом данных */}
          <p className="text-[12.5px] text-muted-foreground" role="note" data-testid="data-master-key-note">
            Ключ шифрования хранится в .data/master.key; на сервере задайте AIWS_MASTER_KEY.
          </p>
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[13.5px] font-medium">Экспорт в JSON</div>
              <div className="text-xs text-muted-foreground">Лиды, диалоги, документы, онбординг. Секреты и ключи интеграций в экспорт не входят</div>
            </div>
            <Button variant="secondary" size="sm" onClick={onExport} disabled={exportData.isPending} data-testid="settings-export">
              <Download className="size-4" aria-hidden />
              Экспорт
            </Button>
          </div>
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[13.5px] font-medium">Импорт из JSON</div>
              <div className="text-xs text-muted-foreground">Заменить текущие данные файлом</div>
            </div>
            <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()} disabled={importData.isPending} data-testid="settings-import">
              <Upload className="size-4" aria-hidden />
              Импорт
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                void onFile(e.target.files?.[0]);
                try { e.target.value = ""; } catch { /* сброс выбора файла */ }
              }}
              data-testid="settings-import-input"
              aria-hidden
              tabIndex={-1}
            />
          </div>
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[13.5px] font-medium">Демо-данные</div>
              <div className="text-xs text-muted-foreground">Заполнить разделы демонстрационными примерами (признак демо-режима — в личном меню аватара)</div>
            </div>
            <Button variant="secondary" size="sm" onClick={onDemo} disabled={loadDemo.isPending} data-testid="settings-demo">
              <Download className="size-4" aria-hidden />
              Загрузить демо-данные
            </Button>
          </div>
          <p className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <AlertTriangle className="size-3.5" aria-hidden />
            Данные хранятся на сервере приложения — они переживают перезагрузку и не теряются при закрытии браузера.
          </p>
        </div>
      </SettingsSection>
      {/* Опасные действия — внизу, отдельной секцией (этап 35): необратимая очистка данных. */}
      <SettingsSection title="Опасные действия" danger>
        <div className="flex items-center justify-between gap-3 rounded-sm border border-destructive/40 p-3">
          <div className="min-w-0">
            <div className="text-[13.5px] font-medium">Очистить данные</div>
            <div className="text-xs text-muted-foreground">Чистый старт: удалить все записи из всех разделов. Отменить нельзя — сделайте экспорт заранее.</div>
          </div>
          <Button variant="destructive" size="sm" onClick={onReset} disabled={resetData.isPending} data-testid="settings-reset">
            <RefreshCw className="size-4" aria-hidden />
            Очистить
          </Button>
        </div>
      </SettingsSection>
    </>
  );
}

/** Скачивание снимка данных — как exportJSON прототипа (db.js): Blob + ai-workspace-data.json. */
function downloadJSON(json: string): void {
  const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "ai-workspace-data.json";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/* ------------------------------------------------------------ общее */

function Field({ label, value, onChange, id, testId }: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  id: string;
  testId: string;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-[13px] font-medium text-muted-foreground">
        {label}
      </label>
      <input
        id={id}
        value={value}
        maxLength={300}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 w-full rounded-sm border border-input bg-card px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring"
        data-testid={testId}
      />
    </div>
  );
}

function Header() {
  // Правка приёмки: подзаголовок больше не перечисляет вкладки (дублирует меню под ним) —
  // одна спокойная фраза о содержимом раздела.
  return (
    <PageHeader title="Настройки" description="Аккаунт, команда, каналы и безопасность" />
  );
}
