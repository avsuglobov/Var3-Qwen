"use client";

import { Calendar, Code, ExternalLink, FileText, KeyRound, MessageCircle, Phone, Plug, Plus, RefreshCw, Send } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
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
import type { IntegrationRun, IntegrationStatus } from "@/lib/integrations/types";
import { applyConnectionStates, integrationRunStateText, integrationRunStateTone, integrationStatusText } from "@/lib/selectors/system";
import { cn } from "@/lib/utils";
import { Switch } from "@/components/ui/switch";
import type { Integration } from "@/lib/schemas";

const INTEGRATION_ICON: Record<string, typeof FileText> = {
  refresh: RefreshCw,
  "send-paper-plane": Send,
  "message-circle": MessageCircle,
  calendar: Calendar,
  code: Code,
  "file-text": FileText,
  phone: Phone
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
 */
export function IntegrationsView() {
  const integrationsQ = useIntegrations();
  const profileQ = useCompanyProfile();
  const save = useSaveCompanyProfile();
  const runsQ = useIntegrationRuns();
  const actionM = useIntegrationAction();
  const authQ = useAuthStatus();
  const [feedback, setFeedback] = useState("");
  const [keysFor, setKeysFor] = useState<Integration | null>(null);
  // Экран «ИИ-провайдера» — только admin (открытый режим демо/e2e без auth-блока — как admin).
  const isAdmin = authQ.data?.mode === "open" || authQ.data?.user?.role === "admin";
  // Честность роли (этап 10): наблюдателю — страница «Нет доступа» без карточек и контролов
  // (сервер по-прежнему отвечает 403 на запись — интерфейс не дублирует заведомо отказанные действия).
  const isViewer = authQ.data?.user?.role === "viewer";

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

  if (isViewer) {
    return <NoAccessView section="integrations" description="Каналы и интеграции — настройка подключений" />;
  }

  if (integrationsQ.isPending || profileQ.isPending) {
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

      {feedback ? (
        <p role="status" aria-live="polite" className="text-[13px]" data-testid="integrations-feedback">
          {feedback}
        </p>
      ) : null}

      <div className="grid min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-4" data-testid="integrations-grid">
        {effective.filter((it) => it.available || managedElsewhere(it.id)).map((it) => (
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
      </div>

      {/* Правка приёмки п.6: неработающие интеграции (без адаптера и не в «Настройках») —
          в одном свёрнутом блоке «Скоро», без кнопок «Подключить» и пунктирных рамок. */}
      <details className="min-w-0 rounded-card bg-muted" data-testid="integrations-soon">
        <summary className="flex cursor-pointer select-none flex-wrap items-center gap-2 px-5 py-3 text-[13px] font-medium">
          Скоро
          <span className="min-w-0 text-muted-foreground">
            {effective.filter((it) => !it.available && !managedElsewhere(it.id)).map((it) => it.name).join(" · ")}
          </span>
        </summary>
        <div className="space-y-2 px-5 pb-4">
          {effective.filter((it) => !it.available && !managedElsewhere(it.id)).map((it) => {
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
          Волна 2 (Шаг 6): рядом — карточка «Мессенджеры (WhatsApp/VK/Max)» — Wazzup24/Green-API/Salebot. */}
      {isAdmin ? <AiProviderCard /> : null}
      {isAdmin ? <AiGatewayCard /> : null}
      {isAdmin ? <WebSearchCard /> : null}
      {/* Волна 5 (Шаг 18): STT-шлюз — распознавание голосовых (whisper/yandex), секреты воркспейса */}
      {isAdmin ? <SttCard /> : null}
      {/* Волна 5 (Шаг 19): CRM-шлюз — AmoCRM / Bitrix24 (вебхук/токен, режим срабатывания), секреты воркспейса */}
      {isAdmin ? <CrmCard /> : null}
      {/* Волна 5 (Шаг 20): канал ВКонтакте — Callback API сообщества (токен/секрет/подтверждение), секреты воркспейса */}
      {isAdmin ? <VkCard /> : null}
      {/* Волна 5 (Шаг 21): канал Авито Мессенджер — OAuth2 + Messenger API v3, секреты воркспейса */}
      {isAdmin ? <AvitoCard /> : null}
      {isAdmin ? <WidgetCard /> : null}
      {isAdmin ? <MessengerCard /> : null}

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
    <Card soft className="h-full" data-testid="integrations-card" data-int={item.id}>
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
        <p className="min-h-[34px] text-[13px] text-muted-foreground">{item.desc}</p>
        {/* П.3.1 этапа 12: кнопки не противоречат статусу. «Не подключено» — только
            «Настроить» и «Ключи» (ввод ключей; сохранение ключей подключает интеграцию),
            без «Отключить», без прогонов и без включённой автосинхронизации;
            «Подключено» — «Отключить», автосинхронизация и прогоны. Одинаково для
            amoCRM, Bitrix24 и REST API/webhook. */}
        {adapter ? (
          <div className="space-y-1.5">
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
