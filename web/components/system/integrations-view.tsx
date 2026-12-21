"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowDown, Calendar, Code, ExternalLink, FileText, KeyRound, MessageCircle, Mic, PanelTop, Phone, Plug, Plus, RefreshCw, Send, Store } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/state";
import { useAutoSync, useAuthStatus, useCompanyProfile, useIntegrationAction, useIntegrationRuns, useIntegrations, useSaveCompanyProfile, useSetAutoSync } from "@/lib/api/hooks";
import { CredentialsDialog } from "@/components/system/credentials-dialog";
import { AiProviderCard } from "@/components/system/ai-provider-card";
import { AiGatewayCard } from "@/components/system/ai-gateway-card";
import { WebSearchCard } from "@/components/system/web-search-card";
import { SttCard } from "@/components/system/stt-card";
import { CrmCard } from "@/components/system/crm-card";
import { VkCard } from "@/components/system/vk-card";
import { AvitoCard } from "@/components/system/avito-card";
import { WidgetCard } from "@/components/system/widget-card";
import { MessengerCard } from "@/components/system/messenger-card";
import { NoAccessView } from "@/components/system/no-access";
import { adapterOf } from "@/lib/integrations/adapters";
import { managedElsewhere } from "@/lib/integrations/managed";
import { INTEGRATION_ANCHORS, INTEGRATION_BLOCKS, INTEGRATIONS_TABS, matchesGroup, groupOfReference, type IntegrationAnchor, type IntegrationsTab } from "@/lib/integrations/view-groups";
import type { IntegrationRun, IntegrationStatus } from "@/lib/integrations/types";
import { applyConnectionStates, integrationRunStateText, integrationRunStateTone, integrationStatusText } from "@/lib/selectors/system";
import { cn } from "@/lib/utils";
import { isAuthReadOnly } from "@/lib/selectors/auth-ui";
import { Switch } from "@/components/ui/switch";
import type { Integration } from "@/lib/schemas";

const INTEGRATION_ICON: Record<string, typeof FileText> = {
  refresh: RefreshCw,
  "send-paper-plane": Send,
  "message-circle": MessageCircle,
  calendar: Calendar,
  code: Code,
  "file-text": FileText,
  phone: Phone,
  // иконки якорных карточек Волны 5 (UX-правка витрины)
  store: Store,
  mic: Mic,
  "panel-top": PanelTop
};

/**
 * Раздел «Интеграции» (этап 3, финальная группа) — поведение integrations() прототипа:
 * сетка карточек D.INTEGRATIONS со статусом «Подключено / Не подключено» и кнопка
 * «Запросить интеграцию». Этап 7: «Подключить»/«Отключить» сохраняют состояние в профиле
 * компании (connections) и переживают перезагрузку. Этап 8: у интеграций с адаптерами
 * (amoCRM, Bitrix24, REST API/webhook) кнопки «Ключи», «Проверить связь» и
 * «Синхронизировать» выполняют реальные HTTP-запросы через сервер, журнал прогонов —
 * в .data/integration-runs.json; у остальных карточек адаптер появится позже.
 * Этап 14: у интеграций с адаптерами тумблер «Автосинхронизация (15 мин)» включает/выключает
 * серверный планировщик для карточки (состояние в .data/secrets.json), прогоны планировщика
 * в журнале помечены припиской «(авто)».
 * Этап 5 «Тёплой редакции»: карточки — по паттерну карточек сотрудников (шапка: иконка-плашка,
 * название, бейдж состояния; футер с деталями прогона и действием выровнен через mt-auto).
 * Правка приёмки п.6: у карточки ОДИН статус (бейдж в шапке: «Не подключено» либо состояние
 * из журнала прогонов); каналы из «Настроек» ведут туда одной кнопкой «Настроить»; неработающие
 * («Скоро») собраны в свёрнутый блок без кнопок; тумблеры нейтральные.
 * Волна 1 (Шаг 4): рядом с LLM-карточками — карточка «Веб-поиск» (провайдер/ключ/число результатов).
 * UX-правка: под заголовком — панель вкладок-фильтров (Все / Каналы связи / CRM и календари /
 * AI, голос и API), активная вкладка в URL (?tab=); в верхней витрине — 4 якорные карточки
 * Волны 5 (ВКонтакте, Авито, STT, Веб-виджет) с честным статусом из конфигов; кнопка «Настроить»
 * якоря плавно прокручивает к развёрнутому блоку ниже и подсвечивает его 1.5 с. ID, поля и
 * обработчики существующих форм не менялись.
 */
export function IntegrationsView({ initialTab }: { initialTab?: IntegrationsTab }) {
  const integrationsQ = useIntegrations();
  const profileQ = useCompanyProfile();
  const save = useSaveCompanyProfile();
  const runsQ = useIntegrationRuns();
  const actionM = useIntegrationAction();
  const authQ = useAuthStatus();
  const [feedback, setFeedback] = useState("");
  const [keysFor, setKeysFor] = useState<Integration | null>(null);
  // UX-правка: вкладки-фильтры витрины (deep-link ?tab= валидируется на странице /integrations).
  const [tab, setTab] = useState<IntegrationsTab>(initialTab ?? "all");
  // Подсветка развёрнутого блока после клика «Настроить» на карточке-якоре (1.5 с).
  const [highlightKey, setHighlightKey] = useState<string | null>(null);
  const highlightTimer = useRef<number | null>(null);
  useEffect(() => () => { if (highlightTimer.current !== null) window.clearTimeout(highlightTimer.current); }, []);

  /** Смена вкладки: состояние клиента + ?tab= в URL (replaceState — без лишней навигации). */
  const switchTab = (next: IntegrationsTab): void => {
    setTab(next);
    const url = new URL(window.location.href);
    if (next === "all") url.searchParams.delete("tab");
    else url.searchParams.set("tab", next);
    window.history.replaceState(null, "", url.toString());
  };

  /**
   * Кнопка «Настроить» якорной карточки: плавная прокрутка к развёрнутому блоку настроек
   * ниже и подсветка на 1.5 секунды (повторный клик перезапускает таймер).
   */
  const scrollToBlock = (blockId: string, key: string): void => {
    document.getElementById(blockId)?.scrollIntoView({ behavior: "smooth", block: "start" });
    setHighlightKey(key);
    if (highlightTimer.current !== null) window.clearTimeout(highlightTimer.current);
    highlightTimer.current = window.setTimeout(() => setHighlightKey(null), 1500);
  };

  // Экран «ИИ-провайдера» — только admin (открытый режим демо/e2e без auth-блока — как admin).
  const isAdmin = authQ.data?.mode === "open" || authQ.data?.user?.role === "admin";
  // Честность роли (этап 10): наблюдателю — страница «Нет доступа» без карточек и контролов
  // (сервер по-прежнему отвечает 403 на запись — интерфейс не дублирует заведомо отказанные действия).
  const isReadOnly = isAuthReadOnly({ isPending: authQ.isPending, isError: authQ.isError, data: authQ.data });

  /** Действие адаптера: реальный вызов на сервере; итог связи ok:false — тоже результат. */
  const runAction = (id: string, action: "check" | "sync"): void => {
    actionM.mutate(
      { integrationId: id, action },
      {
        onSuccess: ({ run }) => setFeedback(`${nameOf(integrationsQ.data ?? [], id)}: ${action === "check" ? "проверка связи" : "синхронизация"} — ${run.ok ? "успех" : "ошибка"} (${run.detail})`),
        onError: (e) => setFeedback(e.message)
      }
    );
  };

  if (authQ.isError || (!authQ.isPending && !authQ.data)) {
    return (
      <div className="min-w-0 space-y-6">
        <Header />
        <ErrorState message="Не удалось определить права доступа. Настройки интеграций временно заблокированы." onRetry={() => void authQ.refetch()} />
      </div>
    );
  }
  if (authQ.data && isReadOnly) {
    return <NoAccessView section="integrations" description="Каналы и интеграции — настройка подключений" />;
  }

  if (authQ.isPending || integrationsQ.isPending || profileQ.isPending) {
    return (
      <div className="min-w-0 space-y-6" aria-busy="true" aria-label="Загрузка интеграций">
        <Header />
        <div className="grid min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Skeleton className="h-36" />
          <Skeleton className="h-36" />
          <Skeleton className="h-36" />
          <Skeleton className="h-36" />
        </div>
      </div>
    );
  }
  if (integrationsQ.isError || profileQ.isError) {
    const err = integrationsQ.isError ? integrationsQ.error : profileQ.isError ? profileQ.error : null;
    return (
      <div className="min-w-0 space-y-6">
        <Header />
        <ErrorState message={err?.message ?? "Ошибка загрузки"} onRetry={() => { void integrationsQ.refetch(); void profileQ.refetch(); }} />
      </div>
    );
  }

  const items = integrationsQ.data ?? [];
  const effective = applyConnectionStates(items, profileQ.data?.connections);
  const runs = runsQ.data?.runs ?? [];
  // Честные статусы из журнала прогонов (сервер считает по истории запусков, а не по ключам).
  const statuses = runsQ.data?.statuses ?? {};

  /** Переключение состояния: в профиль сохраняются явные состояния всех интеграций справочника. */
  const toggle = (id: string, next: boolean): void => {
    const connections = effective.map((it) => ({ id: it.id, connected: it.id === id ? next : it.connected }));
    save.mutate(
      { connections },
      {
        onSuccess: () => setFeedback(`${nameOf(items, id)}: состояние сохранено`),
        onError: (e) => setFeedback(e.message)
      }
    );
  };

  return (
    <div className="min-w-0 space-y-6">
      <Header onRequest={() => setFeedback("Запрос интеграции отправлен (демо)")} />

      {/* UX-правка: панель вкладок-фильтров под заголовком — тот же стиль подчёркивания, что
          у вкладок «Настроек»; на узкой ширине — горизонтальный скролл. Активная вкладка
          сохраняется в URL (?tab=) — прямые ссылки работают. */}
      <nav data-testid="integrations-tabs" aria-label="Группы интеграций" className="min-w-0 border-b border-border">
        <ul className="flex items-center gap-1 overflow-x-auto">
          {INTEGRATIONS_TABS.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                aria-pressed={tab === t.id}
                onClick={() => switchTab(t.id)}
                className={cn(
                  "transition-ui inline-flex h-9 items-center whitespace-nowrap border-b-2 px-3 text-[13.5px] focus-visible:outline-2 focus-visible:outline-ring",
                  tab === t.id ? "border-primary font-semibold text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
                )}
                data-testid={`integrations-tab-${t.id}`}
              >
                {t.label}
              </button>
            </li>
          ))}
        </ul>
      </nav>

      {feedback ? (
        <p role="status" aria-live="polite" className="text-[13px]" data-testid="integrations-feedback">
          {feedback}
        </p>
      ) : null}

      <div className="grid min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-4 [&>*]:min-w-0" data-testid="integrations-grid">
        {effective.filter((it) => (it.available || managedElsewhere(it.id)) && matchesGroup(tab, groupOfReference(it.id))).map((it) => (
          <IntegrationCard
            key={it.id}
            item={it}
            run={runs.find((r) => r.integrationId === it.id) ?? null}
            status={statuses[it.id] ?? null}
            onToggle={toggle}
            onKeys={() => setKeysFor(it)}
            onAction={runAction}
            actionBusy={actionM.isPending && actionM.variables?.integrationId === it.id}
            onAutoSyncResult={(message) => setFeedback(message)}
          />
        ))}
        {/* Якорные карточки Волны 5 в едином дизайне витрины (admin — как и блоки ниже):
            честный статус подключения из реальных конфигов и кнопка «Настроить», ведущая
            прокруткой к развёрнутому блоку. */}
        {isAdmin ? INTEGRATION_ANCHORS.filter((a) => matchesGroup(tab, a.group)).map((a) => (
          <Wave5AnchorCard key={a.key} anchor={a} onSetup={() => scrollToBlock(a.blockId, a.key)} />
        )) : null}
      </div>

      {/* Правка приёмки п.6: неработающие интеграции (без адаптера и не в «Настройках») —
          в одном свёрнутом блоке «Скоро», без кнопок «Подключить» и пунктирных рамок;
          содержимое фильтруется вкладкой, пустой список — блок не показывается. */}
      {effective.filter((it) => !it.available && !managedElsewhere(it.id) && matchesGroup(tab, groupOfReference(it.id))).length > 0 ? (
      <details className="min-w-0 rounded-card bg-muted" data-testid="integrations-soon">
        <summary className="flex cursor-pointer select-none flex-wrap items-center gap-2 px-5 py-3 text-[13px] font-medium">
          Скоро
          <span className="min-w-0 text-muted-foreground">
            {effective.filter((it) => !it.available && !managedElsewhere(it.id) && matchesGroup(tab, groupOfReference(it.id))).map((it) => it.name).join(" · ")}
          </span>
        </summary>
        <div className="space-y-2 px-5 pb-4">
          {effective.filter((it) => !it.available && !managedElsewhere(it.id) && matchesGroup(tab, groupOfReference(it.id))).map((it) => {
            const Icon = INTEGRATION_ICON[it.icon] ?? Plug;
            return (
              <p key={it.id} className="flex min-w-0 items-start gap-2 text-[13px]" data-testid="integrations-soon-item" data-int={it.id}>
                <Icon className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                <span className="min-w-0"><span className="font-medium">{it.name}</span> — {it.desc}</span>
              </p>
            );
          })}
        </div>
      </details>
      ) : null}

      {/* П.3.1 этапа 12: сохранение ключей подключает интеграцию (состояние — из профиля,
          по факту действия пользователя, без заглушек); дальше — «Отключить» на карточке. */}
      <CredentialsDialog
        key={keysFor?.id ?? "none"}
        open={keysFor !== null}
        integration={keysFor ?? effective[0]}
        onOpenChange={(next) => (next ? null : setKeysFor(null))}
        onSaved={(name) => {
          if (keysFor && !keysFor.connected) toggle(keysFor.id, true);
          setFeedback(`${name}: ключи сохранены, интеграция подключена`);
        }}
      />

      {/* R5, пункт 1.4: экран «ИИ-провайдера» — конфигурация LLM без правки secrets.json и без перезапуска.
          Волна 1 (Шаг 4): рядом — карточка «Веб-поиск» (поисковый провайдер тумблера «Искать в интернете»).
          Волна 2 (Шаг 5): рядом — карточка «Веб-виджет чата» (токен, сниппет встраивания, приветствие, домены).
          Волна 2 (Шаг 6): рядом — карточка «Мессенджеры (WhatsApp/VK/Max)» — Wazzup24/Green-API/Salebot.
          UX-правка: каждый блок обёрнут в секцию-якорь (id из INTEGRATION_BLOCKS) — кнопка «Настроить»
          якорной карточки прокручивает сюда; сама карточка (testid, поля, обработчики) не изменена.
          Секции фильтруются вкладкой: чужая группа — не рендерится. */}
      {isAdmin ? (
        <>
          <BlockSection blockKey="ai-provider" tab={tab} highlighted={highlightKey === "ai-provider"}>
            <AiProviderCard />
          </BlockSection>
          <BlockSection blockKey="ai-gateway" tab={tab} highlighted={highlightKey === "ai-gateway"}>
            <AiGatewayCard />
          </BlockSection>
          <BlockSection blockKey="web-search" tab={tab} highlighted={highlightKey === "web-search"}>
            <WebSearchCard />
          </BlockSection>
          {/* Волна 5 (Шаг 18): STT-шлюз — распознавание голосовых (whisper/yandex), секреты воркспейса */}
          <BlockSection blockKey="stt" tab={tab} highlighted={highlightKey === "stt"}>
            <SttCard />
          </BlockSection>
          {/* Волна 5 (Шаг 19): CRM-шлюз — AmoCRM / Bitrix24 (вебхук/токен, режим срабатывания), секреты воркспейса */}
          <BlockSection blockKey="crm" tab={tab} highlighted={highlightKey === "crm"}>
            <CrmCard />
          </BlockSection>
          {/* Волна 5 (Шаг 20): канал ВКонтакте — Callback API сообщества (токен/секрет/подтверждение), секреты воркспейса */}
          <BlockSection blockKey="vk" tab={tab} highlighted={highlightKey === "vk"}>
            <VkCard />
          </BlockSection>
          {/* Волна 5 (Шаг 21): канал Авито Мессенджер — OAuth2 + Messenger API v3, секреты воркспейса */}
          <BlockSection blockKey="avito" tab={tab} highlighted={highlightKey === "avito"}>
            <AvitoCard />
          </BlockSection>
          <BlockSection blockKey="widget" tab={tab} highlighted={highlightKey === "widget"}>
            <WidgetCard />
          </BlockSection>
          <BlockSection blockKey="messenger" tab={tab} highlighted={highlightKey === "messenger"}>
            <MessengerCard />
          </BlockSection>
        </>
      ) : null}

      <p className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
        <Plug className="size-3.5" aria-hidden />
        Состояние подключения сохраняется в данных приложения. «Проверить связь» и «Синхронизировать» выполняют реальные
        HTTP-запросы через сервер; ключи вводятся вручную («Ключи»), хранятся только на сервере и в браузер отдаётся только маска.
        Тумблер «Автосинхронизация» включает прогоны планировщиком каждые 15 минут, такие прогоны в журнале помечены «(авто)».
        Статус карточки — из журнала прогонов: время последней синхронизации и последняя ошибка видны прямо в карточке.
      </p>
    </div>
  );
}

function nameOf(items: readonly Integration[], id: string): string {
  return items.find((it) => it.id === id)?.name ?? id;
}

/** Секция-якорь развёрнутого блока настроек: id для scrollIntoView, фильтр по вкладке
    и подсветка (ring) на 1.5 с после клика «Настроить» на якорной карточке. Внутри —
    прежняя карточка без изменений. */
function BlockSection({
  blockKey,
  tab,
  highlighted,
  children
}: {
  blockKey: string;
  tab: IntegrationsTab;
  highlighted: boolean;
  children: ReactNode;
}) {
  const block = INTEGRATION_BLOCKS.find((b) => b.key === blockKey);
  if (!block || !matchesGroup(tab, block.group)) return null;
  return (
    <section
      id={block.id}
      data-testid="integrations-block"
      data-block={blockKey}
      aria-label={block.name}
      className={cn(
        "min-w-0 scroll-mt-24",
        highlighted && "ring-2 ring-primary ring-offset-2 ring-offset-background"
      )}
    >
      {children}
    </section>
  );
}

/** Статус якорной карточки Волны 5 по фактическому конфигу (те же маршруты, что читают
    развёрнутые блоки ниже): ключ сохранён → «Подключено», иначе «Не настроено». */
function anchorConfigured(key: string, data: unknown): boolean {
  const d = data as { vk?: { accessTokenMask?: string } | null; avito?: { clientSecretMask?: string } | null; stt?: { apiKeyMask?: string } | null; token?: string | null } | null;
  if (!d) return false;
  if (key === "vk") return Boolean(d.vk?.accessTokenMask);
  if (key === "avito") return Boolean(d.avito?.clientSecretMask);
  if (key === "stt") return Boolean(d.stt?.apiKeyMask);
  if (key === "widget") return Boolean(d.token);
  return false;
}

/** Маршрут статуса якорной карточки — тот же, что читает её развёрнутый блок. */
function anchorStatusUrl(key: string): string {
  if (key === "vk") return "/api/vk/config";
  if (key === "avito") return "/api/avito/config";
  if (key === "stt") return "/api/ai/status";
  return "/api/widget/config";
}

/**
 * Якорная карточка Волны 5 в верхней витрине (UX-правка): единый дизайн с карточками
 * справочника — иконка-плашка, название, бейдж честного статуса («Подключено» /
 * «Не настроено»), описание и кнопка «Настроить», которая плавно прокручивает страницу
 * к развёрнутому блоку настроек ниже (scrollIntoView smooth) и подсвечивает его 1.5 с.
 */
function Wave5AnchorCard({ anchor, onSetup }: { anchor: IntegrationAnchor; onSetup: () => void }) {
  const statusQ = useQuery({
    queryKey: ["integrations-anchor", anchor.key],
    queryFn: async () => {
      const res = await fetch(anchorStatusUrl(anchor.key), { headers: { "content-type": "application/json" } });
      if (!res.ok) throw new Error("Не удалось получить статус");
      return (await res.json()) as unknown;
    }
  });
  const Icon = INTEGRATION_ICON[anchor.icon] ?? Plug;
  const configured = statusQ.data !== undefined ? anchorConfigured(anchor.key, statusQ.data) : false;
  return (
    <Card soft className="h-full" data-testid="integrations-anchor-card" data-int={anchor.key}>
      <CardContent className="flex h-full min-w-0 flex-col gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-sm bg-card" aria-hidden>
            <Icon className="size-4 text-muted-foreground" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-[14px] font-semibold">{anchor.name}</h2>
            <Badge variant="outline" className="mt-1 text-xs" data-testid="integrations-anchor-status">
              <span className={cn("size-1.5 rounded-full", configured ? "bg-status" : "bg-muted-foreground")} aria-hidden />
              {statusQ.isPending ? "Проверка…" : configured ? "Подключено" : "Не настроено"}
            </Badge>
          </div>
        </div>
        <p className="min-h-[34px] text-[13px] text-muted-foreground">{anchor.desc}</p>
        <div className="mt-auto flex min-w-0 items-center justify-end border-t border-border pt-3">
          <Button variant="secondary" size="sm" onClick={onSetup} data-testid="integrations-anchor-open" data-int={anchor.key}>
            Настроить
            <ArrowDown className="size-3.5" aria-hidden />
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

/** Строка последнего прогона: статус не только цветом (точка + слово «успех»/«ошибка»);
    прогоны планировщика — приписка «(авто)» (этап 14). */
function RunLine({ run }: { run: IntegrationRun }) {
  const time = new Date(run.at).toLocaleTimeString("ru-RU", { hour12: false });
  return (
    <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground" data-testid="integrations-run" data-int={run.integrationId}>
      <span className={cn("size-1.5 shrink-0 rounded-full", run.ok ? "bg-status" : "bg-critical")} aria-hidden />
      <span className="min-w-0 truncate">
        {run.action === "check" ? "Проверка" : "Синхронизация"}
        {run.trigger === "auto" ? " (авто)" : ""} · {run.ok ? "успех" : "ошибка"} · {run.detail} · {time}
      </span>
    </p>
  );
}

/** Тумблер «Автосинхронизация (15 мин)» карточки (этап 14): состояние — в .data/secrets.json
    (маршрут /api/integrations/auto-sync); записи нет — включена (поведение этапа 13). */
function AutoSyncRow({ id, name, disabled, onResult }: { id: string; name: string; disabled?: boolean; onResult: (message: string) => void }) {
  const q = useAutoSync(id);
  const set = useSetAutoSync();
  // П.1 этапа 13: у карточки без ключей тумблер выключен и недоступен (disabled), у настроенной —
  // состояние с сервера (.data/secrets.json); записи нет — включена (поведение этапа 14).
  const enabled = disabled ? false : (q.data?.enabled ?? true);
  return (
    <div className="flex min-w-0 items-center justify-between gap-2" data-testid="integrations-autosync-row" data-int={id}>
      <span className="min-w-0 truncate text-xs text-muted-foreground">Автосинхронизация (15 мин)</span>
      <Switch
        checked={enabled}
        disabled={disabled}
        label={`Автосинхронизация ${name}`}
        testId="integrations-autosync"
        onCheckedChange={(next) =>
          set.mutate(
            { integrationId: id, enabled: next },
            {
              onSuccess: () => onResult(`${name}: автосинхронизация ${next ? "включена" : "выключена"}`),
              onError: (e) => onResult(e.message)
            }
          )
        }
      />
    </div>
  );
}

/** Время последнего прогона для карточки: дата и время (прогоны бывают и старше суток). */
function runTimeOf(at: number | null): string {
  return at === null ? "—" : new Date(at).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/**
 * Единый статус карточки (правка приёмки п.6): одно слово по фактическим данным —
 * отключено в приложении → «Не подключено»; подключено → состояние из журнала прогонов
 * («Работает» / «Ошибка» / «Давно не запускалась» / «Не настроено» / «Ключи введены,
 * связь не проверялась»); у каналов из «Настроек» при подключении — «Подключено».
 * Никогда не показываются два статуса одновременно.
 */
function cardStatusText(item: Integration, status: IntegrationStatus | null): string {
  if (!item.connected) return "Не подключено";
  // П.1 этапа 13: подключено в профиле, но ключей нет (credentials) — честное «Не настроено»
  // (state «idle», hasKeys false), кнопки карточки ему соответствуют («Настроить» + «Ключи»).
  if (status) return integrationRunStateText(status.state, status.hasKeys);
  return integrationStatusText(item.connected);
}

/** Тон единого статуса: успех — зелёная точка, ошибка — красная, остальное — нейтральная. */
function cardStatusTone(item: Integration, status: IntegrationStatus | null): "status" | "critical" | "muted" {
  if (!item.connected) return "muted";
  if (status) return integrationRunStateTone(status.state);
  return "status";
}

/** Детали по факту (без слова статуса — он один, в бейдже шапки): время последнего прогона
    и — при ошибке — текст последней ошибки отдельной строкой. */
function RunDetails({ status }: { status: IntegrationStatus | null }) {
  if (!status) return null;
  return (
    <div className="space-y-1" data-testid="integrations-run-details">
      {status.lastRunAt !== null ? (
        <p className="text-xs text-muted-foreground">Последний прогон: {runTimeOf(status.lastRunAt)}</p>
      ) : null}
      {status.lastError ? (
        <p className="flex min-w-0 items-center gap-1.5 text-xs" title={status.lastError.message} data-testid="integrations-status-error">
          {/* Текст ошибки — обычным текстовым токеном: критический токен по дизайн-системе
              («не цвет мелкого текста») в тёмной теме даёт контраст ниже WCAG AA (3.04:1);
              ошибку передают точка bg-critical и слово «Ошибка». */}
          <span className="size-1.5 shrink-0 rounded-full bg-critical" aria-hidden />
          <span className="min-w-0 truncate text-foreground">Ошибка: {status.lastError.message}</span>
        </p>
      ) : null}
    </div>
  );
}

/**
 * Карточка интеграции (правка приёмки п.6): единый статус бейджем в шапке; у каналов из
 * «Настроек» — одна кнопка «Настроить» (deep-link на вкладку «Каналы и интеграции», без
 * бейджа-дубля и круговых подписей); тумблер нейтральный. Неработающие («Скоро») живут
 * в отдельном свёрнутом блоке и сюда не попадают.
 */
function IntegrationCard({
  item,
  run,
  status,
  onToggle,
  onKeys,
  onAction,
  actionBusy,
  onAutoSyncResult
}: {
  item: Integration;
  run: IntegrationRun | null;
  status: IntegrationStatus | null;
  onToggle: (id: string, next: boolean) => void;
  onKeys: () => void;
  onAction: (id: string, action: "check" | "sync") => void;
  actionBusy: boolean;
  onAutoSyncResult: (message: string) => void;
}) {
  const Icon = INTEGRATION_ICON[item.icon] ?? Plug;
  const adapter = adapterOf(item.id);
  // П.1 этапа 13: «настроено» — по фактическим данным, не по заглушке профиля:
  // подключено в приложении И есть сохранённые ключи (credentials; hasKeys из статуса
  // журнала прогонов). «Подключено» без ключей — честное «Не настроено»: кнопки как у
  // отключённой («Настроить» + «Ключи»), без «Отключить», автосинхронизация выключена
  // и недоступна; журнал прогонов не загружен (status null) — прежнее поведение.
  const configured = item.connected && (status ? status.hasKeys !== false : true);
  // R5, пункт 4 + правка приёмки п.6: канал, настройка которого реализована во вкладке
  // «Настроек» (Telegram, Календари), ведёт туда ОДНОЙ кнопкой — без дублей в шапке.
  const managed = managedElsewhere(item.id);
  const tone = cardStatusTone(item, status);
  return (
    <Card soft className="h-full min-w-0" data-testid="integrations-card" data-int={item.id}>
      <CardContent className="flex h-full flex-col gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-sm bg-card" aria-hidden>
            <Icon className="size-4 text-muted-foreground" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-[14px] font-semibold">{item.name}</h2>
            {/* Единый статус: одно слово + точка (цвет — не единственный носитель). */}
            <Badge variant="outline" className="mt-1 text-xs" data-testid="integrations-status">
              <span className={cn("size-1.5 rounded-full", tone === "status" ? "bg-status" : tone === "critical" ? "bg-critical" : "bg-muted-foreground")} aria-hidden />
              {cardStatusText(item, status)}
            </Badge>
          </div>
        </div>
        <p className="min-h-[34px] min-w-0 break-words text-[13px] text-muted-foreground">{item.desc}</p>
        {/* П.3.1 этапа 12: кнопки не противоречат статусу. «Не подключено» — только
            «Настроить» и «Ключи» (ввод ключей; сохранение ключей подключает интеграцию),
            без «Отключить», без прогонов и без включённой автосинхронизации;
            «Подключено» — «Отключить», автосинхронизация и прогоны. Одинаково для
            amoCRM, Bitrix24 и REST API/webhook. */}
        {adapter ? (
          <div className="min-w-0 space-y-1.5">
            <div className="flex min-w-0 flex-wrap gap-1.5">
              {configured ? (
                <>
                  <Button variant="secondary" size="sm" data-testid="integrations-keys" data-int={item.id} onClick={onKeys}>
                    <KeyRound className="size-3.5" aria-hidden />
                    Ключи
                  </Button>
                  <Button variant="secondary" size="sm" data-testid="integrations-check" data-int={item.id} disabled={actionBusy} onClick={() => onAction(item.id, "check")}>
                    Проверить связь
                  </Button>
                  <Button variant="secondary" size="sm" data-testid="integrations-sync" data-int={item.id} disabled={actionBusy} onClick={() => onAction(item.id, "sync")}>
                    Синхронизировать
                  </Button>
                </>
              ) : (
                <>
                  <Button variant="secondary" size="sm" data-testid="integrations-setup" data-int={item.id} onClick={onKeys}>
                    Настроить
                  </Button>
                  <Button variant="secondary" size="sm" data-testid="integrations-keys" data-int={item.id} onClick={onKeys}>
                    <KeyRound className="size-3.5" aria-hidden />
                    Ключи
                  </Button>
                </>
              )}
            </div>
            {/* П.1 этапа 13: тумблер автосинхронизации виден у каждого адаптера (честная
                картина), но без ключей выключен и недоступен; прогоны — только у настроенных. */}
            <AutoSyncRow id={item.id} name={item.name} disabled={!configured} onResult={onAutoSyncResult} />
            {configured ? (
              run ? <RunLine run={run} /> : <p className="text-xs text-muted-foreground">Прогонов ещё не было</p>
            ) : (
              <p className="min-h-[34px] text-xs text-muted-foreground">Для запуска введите ключи — кнопками «Настроить» или «Ключи».</p>
            )}
          </div>
        ) : null}
        {/* Футер: справа — единственное действие карточки («Отключить» у подключённых; у каналов
            из «Настроек» — deep-link); слева — детали по факту без слова статуса. */}
        <div className="mt-auto flex min-w-0 items-center justify-between gap-2 border-t border-border pt-3">
          <div className="min-w-0 flex-1">
            <RunDetails status={adapter ? status : null} />
          </div>
          {managed ? (
            <Button variant="secondary" size="sm" asChild className="ml-auto shrink">
              <Link href={`/settings?tab=${managed.tab}`} data-testid="integrations-managed-open" data-int={item.id}>
                Настроить
                <ExternalLink className="size-3.5" aria-hidden />
              </Link>
            </Button>
          ) : configured ? (
            <Button
              variant="secondary"
              size="sm"
              aria-label={`Отключить ${item.name}`}
              data-testid="integrations-toggle"
              data-int={item.id}
              onClick={() => onToggle(item.id, false)}
            >
              Отключить
            </Button>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}

function Header({ onRequest }: { onRequest?: () => void }) {
  return (
    <PageHeader
      title="Каналы и интеграции"
      description="Подключение внешних сервисов и каналов"
      actions={
        onRequest ? (
          <Button onClick={onRequest} data-testid="integrations-request">
            <Plus className="size-4" aria-hidden />
            Запросить интеграцию
          </Button>
        ) : null
      }
    />
  );
}
