"use client";

import Link from "next/link";
import { LogOut, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuthStatus, useLogout } from "@/lib/api/hooks";
import { TRIAL_DAYS } from "@/lib/config";
import { userRoleLabel } from "@/lib/constants";
import { formatLocalHM } from "@/lib/clock";
import { useNavIndicators } from "@/lib/hooks/use-nav-indicators";
import { ru } from "@/lib/i18n/ru";
import { useUi } from "@/lib/stores/ui-store";
import { cn } from "@/lib/utils";

/**
 * Нижний блок сайдбара (R6, блок B), закреплён границей сверху:
 *  a. «Состояние» — четыре пилюли каналов (ИИ, Telegram, Почта, CRM); точка 8 px: ok — status,
 *     error — critical, idle/unknown — muted. Состояние не только цветом: при error пилюля
 *     содержит слово «ошибка», у остальных состояние и время — в title и aria-label
 *     («Связь OK · 10:42»). Переходы: ИИ и CRM → «Интеграции» (карточки провайдера и amoCRM),
 *     Telegram → «Настройки → Telegram», Почта → «Настройки → Почта» (каналы настраиваются
 *     там после раунда 5 — маршрут честный, не выдуманный). Состояния не пришли — пилюли нет;
 *     роль без доступа к разделу — текст без ссылки.
 *  b. «Настройка: N из M» — прогресс 6 px токеном primary и ссылка «Дальше: <шаг> →» на маршрут
 *     первого невыполненного шага (маршрута нет — текст без ссылки). Скрыта при N = M.
 *  c. «Пробный период · N дн.» и ссылка «Тариф» (единственное место — дубль из шапки убран).
 *  d. Профиль: аватар с инициалами, логин, роль из USER_ROLES; иконки «Настроить меню»
 *     (существующий режим редактирования) и «Выйти». Свёрнутый режим: колонка точек состояния
 *     и аватар, без текстов и кнопок редактирования.
 */
export function SidebarBottom({ collapsed = false, onNavigate }: { collapsed?: boolean; onNavigate?: () => void }) {
  const indicators = useNavIndicators();
  const auth = useAuthStatus();
  const logout = useLogout();
  const setNavEditing = useUi((s) => s.setNavEditing);
  const user = auth.data?.user;
  const name = user?.login ?? ru.topbar.demoUser;
  const role = userRoleLabel(user?.role ?? "admin");
  const initials = name.slice(0, 2).toUpperCase();
  const setup = indicators.setup;
  const setupDone = setup !== null && setup.done >= setup.total;

  const pills: { key: "ai" | "telegram" | "mail" | "crm"; label: string; href: string | null }[] = [
    { key: "ai", label: ru.sidebar.statusAi, href: "/integrations" },
    { key: "telegram", label: ru.sidebar.statusTelegram, href: "/settings?tab=telegram" },
    { key: "mail", label: ru.sidebar.statusMail, href: "/settings?tab=mail" },
    { key: "crm", label: ru.sidebar.statusCrm, href: "/integrations" }
  ];

  const dotClass = (state: string) => (state === "ok" ? "bg-status" : state === "error" ? "bg-critical" : "bg-muted-foreground");
  const timeText = (at: number | null) => (at === null ? "" : ` · ${formatLocalHM(String(at))}`);
  const statusHint = (state: string, reason: string, at: number | null) =>
    `${state === "ok" ? reason : state === "error" ? `Ошибка: ${reason}` : reason}${timeText(at)}`;

  return (
    <div className="shrink-0 border-t border-border" data-testid="nav-bottom">
      {!collapsed ? (
        <>
          {/* a. Состояние каналов */}
          {indicators.status.ai || indicators.status.telegram || indicators.status.mail || indicators.status.crm ? (
            <div className="px-3 pt-3">
              <div className="section-label pb-1.5">{ru.sidebar.statusTitle}</div>
              <div className="flex flex-wrap gap-1.5" data-testid="nav-status-row">
                {pills.map((p) => {
                  const st = indicators.status[p.key];
                  if (!st) return null;
                  const hint = statusHint(st.state, st.reason, st.lastCheckAt);
                  const isError = st.state === "error";
                  // Доступное имя пилюли — из содержимого («Почта ошибка» при сбое): видимый текст
                  // входит в имя без искажений (axe label-content-name-mismatch); состояние и время —
                  // в title (подсказка). При ok/точка + подпись: состояние читается из title при наведении
                  // и из data-state тестами.
                  const body = (
                    <>
                      <span className={cn("size-2 shrink-0 rounded-chip", dotClass(st.state))} aria-hidden />
                      <span className="min-w-0 truncate">{p.label}</span>
                      {isError ? <span className="shrink-0 text-critical-text">{ru.sidebar.statusError}</span> : null}
                    </>
                  );
                  return p.href ? (
                    <Link
                      key={p.key}
                      href={p.href}
                      onClick={onNavigate}
                      className="transition-ui inline-flex h-6 min-w-0 max-w-full items-center gap-1.5 rounded-chip border border-border bg-card px-2 text-xs text-muted-foreground hover:border-border-strong hover:text-foreground"
                      title={hint}
                      data-testid="nav-status"
                      data-channel={p.key}
                      data-state={st.state}
                    >
                      {body}
                    </Link>
                  ) : (
                    <span
                      key={p.key}
                      className="inline-flex h-6 min-w-0 max-w-full items-center gap-1.5 rounded-chip border border-border bg-card px-2 text-xs text-muted-foreground"
                      title={hint}
                      data-testid="nav-status"
                      data-channel={p.key}
                      data-state={st.state}
                    >
                      {body}
                    </span>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* b. Настройка: N из M (скрыта при N = M) */}
          {setup && !setupDone ? (
            <div className="px-3 pt-3" data-testid="nav-setup">
              <div className="flex items-center justify-between gap-2 text-[13px]">
                <span className="min-w-0 truncate font-medium">
                  {ru.sidebar.setupTitle}: {setup.done} из {setup.total}
                </span>
                <span className="shrink-0 text-xs text-muted-foreground" aria-hidden>
                  {Math.round((setup.done / setup.total) * 100)}%
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-chip bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={setup.total} aria-valuenow={setup.done} aria-label={`${ru.sidebar.setupTitle}: ${setup.done} из ${setup.total}`}>
                <div className="h-full bg-primary" style={{ width: `${Math.round((setup.done / setup.total) * 100)}%` }} />
              </div>
              {setup.next ? (
                setup.next.route ? (
                  <Link href={setup.next.route} onClick={onNavigate} className="transition-ui mt-1.5 inline-flex min-h-6 max-w-full items-center gap-1 py-0.5 text-[13px] text-primary hover:underline" data-testid="nav-setup-next">
                    <span className="min-w-0 truncate">
                      {ru.sidebar.setupNext}: {setup.next.name} →
                    </span>
                  </Link>
                ) : (
                  <p className="mt-1.5 min-w-0 truncate text-[13px] text-muted-foreground" data-testid="nav-setup-next">
                    {ru.sidebar.setupNext}: {setup.next.name}
                  </p>
                )
              ) : null}
            </div>
          ) : null}

          {/* c. Пробный период · Тариф */}
          <div className="flex items-center justify-between gap-2 px-3 pt-3 text-[13px] text-muted-foreground" data-testid="nav-trial">
            <span className="min-w-0 truncate">
              {ru.topbar.trial} · {TRIAL_DAYS} {ru.topbar.trialDays}
            </span>
            <Link href="/settings?tab=tariff" onClick={onNavigate} className="transition-ui inline-flex min-h-6 shrink-0 items-center py-0.5 text-primary hover:underline">
              {ru.sidebar.tariff}
            </Link>
          </div>
        </>
      ) : (
        /* Свёрнутый: колонка точек состояния */
        indicators.status.ai || indicators.status.telegram || indicators.status.mail || indicators.status.crm ? (
          <div className="flex flex-col items-center gap-1.5 pt-3" data-testid="nav-status-dots">
            {pills.map((p) => {
              const st = indicators.status[p.key];
              if (!st) return null;
              return (
                <span
                  key={p.key}
                  className={cn("size-2 rounded-chip", dotClass(st.state))}
                  role="img"
                  aria-label={`${p.label}: ${statusHint(st.state, st.reason, st.lastCheckAt)}`}
                  title={`${p.label}: ${statusHint(st.state, st.reason, st.lastCheckAt)}`}
                  data-testid="nav-status-dot"
                  data-channel={p.key}
                  data-state={st.state}
                />
              );
            })}
          </div>
        ) : null
      )}

      {/* d. Профиль */}
      <div className={cn("flex items-center gap-2.5 px-3 py-3", collapsed && "justify-center px-0")} data-testid="nav-profile">
        <div
          className="font-data flex size-8 shrink-0 items-center justify-center rounded-[8px] bg-accent-soft text-xs font-semibold text-primary"
          role="img"
          aria-label={`${name}, ${role}`}
          data-testid="nav-avatar"
        >
          {initials}
        </div>
        {!collapsed ? (
          <>
            <div className="min-w-0 flex-1 leading-tight">
              <div className="truncate text-[13px] font-medium">{name}</div>
              <div className="truncate text-xs text-muted-foreground">{role}</div>
            </div>
            <Button variant="ghost" size="icon" className="size-8 shrink-0" aria-label={ru.sidebar.editMenu} title={ru.sidebar.editMenu} data-testid="nav-edit-menu" onClick={() => setNavEditing(true)}>
              <SlidersHorizontal className="size-4" aria-hidden />
            </Button>
            <Button variant="ghost" size="icon" className="size-8 shrink-0" aria-label={ru.sidebar.logout} title={ru.sidebar.logout} data-testid="nav-logout" onClick={() => logout.mutate()}>
              <LogOut className="size-4" aria-hidden />
            </Button>
          </>
        ) : null}
      </div>
    </div>
  );
}
