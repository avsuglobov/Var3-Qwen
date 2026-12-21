"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { useAuthStatus, useShellStats } from "@/lib/api/hooks";
import { sectionAllowedForRole, type NavStatusItem } from "@/lib/selectors/nav-indicators";
import { useNavIndicators } from "@/lib/hooks/use-nav-indicators";
import { ru } from "@/lib/i18n/ru";
import { useUi } from "@/lib/stores/ui-store";
import { cn } from "@/lib/utils";

/**
 * Точка состояния каналов в шапке (правка приёмки этапа 12, п.1.2): видимая нейтральная точка
 * (одна на страницу, обе темы), поповер — состояния четырёх каналов, строка «Агенты: N из M»
 * (обычным шрифтом, считаются только «В сети») и ссылка «Открыть „Каналы и интеграции"».
 * Данные — существующий слой (useNavIndicators → runs.channels, useShellStats), новых
 * зависимостей нет. У наблюдателя ссылка на интеграции не отдаётся (раздел скрыт ролью,
 * серверный 403 не трогаем); состояния каналов при отсутствии данных — честное «Нет данных».
 * П.1.3: открытие управляется общим headerOverlay ("channels") — открытие закрывает другие
 * оверлеи шапки; закрытие — Escape и клик вне (как у панели колокольчика).
 */
export function ChannelStatusDot() {
  const overlay = useUi((s) => s.headerOverlay);
  const setHeaderOverlay = useUi((s) => s.setHeaderOverlay);
  const indicators = useNavIndicators();
  const stats = useShellStats();
  const auth = useAuthStatus();
  const open = overlay === "channels";
  const rootRef = useRef<HTMLDivElement>(null);
  // П1 (доступность): Escape закрывает панель и возвращает фокус на кнопку-триггер
  const triggerRef = useRef<HTMLButtonElement>(null);

  // Панель — не Radix: закрывается сама по Escape и клику вне (п.1.3 этапа 12);
  // открытие другого оверлея шапки закрывает её через общий headerOverlay.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setHeaderOverlay(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setHeaderOverlay(null);
        requestAnimationFrame(() => triggerRef.current?.focus());
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, setHeaderOverlay]);

  const canOpenIntegrations = sectionAllowedForRole(auth.data?.user?.role ?? "admin", "integrations");
  if (auth.isPending || auth.data?.user?.role === "viewer") return null;
  const channels: { key: keyof typeof indicators.status; label: string; item: NavStatusItem | null }[] = [
    { key: "ai", label: ru.status.channelAi, item: indicators.status.ai },
    { key: "telegram", label: ru.status.channelTelegram, item: indicators.status.telegram },
    { key: "mail", label: ru.status.channelMail, item: indicators.status.mail },
    { key: "crm", label: ru.status.channelCrm, item: indicators.status.crm }
  ];

  // Короткий статус строки (п.2.2 этапа 13): тот же словарь, что у статусов интеграций —
  // «Не настроено» / «Подключено» / «Ошибка» («Нет данных», когда журнал ещё не загружен).
  // Полная причина и время — в title строки (как в прежних пилюлях сайдбара R6).
  const stateText = (item: NavStatusItem | null): string => {
    if (!item || item.state === "unknown") return ru.status.stateUnknown;
    if (item.state === "ok") return ru.status.stateOk;
    if (item.state === "error") return ru.status.stateError;
    // idle/stale — связь не подтверждена свежей проверкой: не подключено (причина в title
    // различает «Не настроено» и «Ключи введены, связь не проверялась»)
    return ru.status.stateIdle;
  };
  const dotClass = (item: NavStatusItem | null): string => {
    if (item?.state === "ok") return "bg-foreground";
    if (item?.state === "error") return "bg-critical";
    return "bg-muted-foreground";
  };

  return (
    <div className="relative shrink-0" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="transition-ui flex size-9 items-center justify-center rounded-sm outline-offset-2 hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
        // П.2.2 этапа 13: подсказка «Состояние каналов» при наведении (title) + aria-label
        title={ru.status.title}
        aria-label={ru.status.title}
        aria-expanded={open}
        aria-haspopup="dialog"
        data-testid="channels-dot"
        onClick={() => setHeaderOverlay(open ? null : "channels")}
      >
        {/* Видимая нейтральная точка (обе темы); счётчики и слова в шапке нет — всё в поповере */}
        <span data-testid="channels-dot-mark" className={cn("size-2 rounded-full bg-muted-foreground", open && "bg-foreground")} aria-hidden />
      </button>

      {open ? (
        <div
          data-testid="channels-panel"
          // П.7 этапа 13: как у колокольчика — на <sm панель на всю ширину экрана (fixed)
          className="absolute right-0 top-[calc(100%+8px)] z-[var(--z-popover)] w-[min(300px,calc(100vw-32px))] rounded-sm border border-border bg-card shadow-pop max-sm:fixed max-sm:inset-x-2 max-sm:top-[calc(var(--topbar-h)+8px)] max-sm:w-auto"
          role="dialog"
          aria-label={ru.status.title}
        >
          <p className="section-label px-3 pb-1 pt-2.5 text-muted-foreground">{ru.status.title}</p>
          <ul className="py-1">
            {channels.map(({ key, label, item }) => (
              <li key={key} data-testid="channels-row" className="flex items-center gap-2 px-3 py-1.5 text-sm" title={item ? `${item.reason}${item.lastCheckAt ? ` · ${new Date(item.lastCheckAt).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}` : ""}` : undefined}>
                <span className={cn("size-2 shrink-0 rounded-full", dotClass(item))} aria-hidden />
                <span className="min-w-0 flex-1 truncate">{label}</span>
                <span className="shrink-0 text-muted-foreground">{stateText(item)}</span>
              </li>
            ))}
          </ul>
          {/* «Агенты: N из M» — обычным шрифтом (моно — только ID); считаются только «В сети» */}
          <p data-testid="channels-agents" className="border-t border-border px-3 py-2 text-sm text-muted-foreground">
            {ru.status.agents}: {stats.agentsOnline ?? "—"} из {stats.agentsTotal ?? "—"}
          </p>
          {canOpenIntegrations ? (
            <div className="border-t border-border px-3 py-2">
              <Link href="/integrations" data-testid="channels-open-integrations" className="text-sm text-primary hover:underline">
                {ru.status.openIntegrations}
              </Link>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
