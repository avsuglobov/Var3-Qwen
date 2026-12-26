"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Bell, CalendarClock, RefreshCw, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

type SlaProjection = {
  policyVersion: number;
  firstResponseDueAt: string | null;
  resolutionDueAt: string | null;
  firstResponseBreached: boolean;
  resolutionBreached: boolean;
  escalationRoles: string[];
  businessCalendarCalculation: "elapsed_time" | "deferred";
};

type Ticket = {
  id: string;
  subject: string;
  status: string;
  priority: string;
  category: string | null;
  requester_user_id: string;
  assignee_user_id?: string | null;
  first_response_at: string | null;
  resolved_at: string | null;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
  sla: SlaProjection | null;
};

type TicketEvent = {
  ticket_id: string;
  event_type: string;
  created_at: string;
};

type Incident = {
  id: string;
  incident_key: string;
  title: string;
  severity: string;
  status: string;
  summary: string;
  started_at: string;
  resolved_at: string | null;
};

type IncidentUpdate = {
  incident_id: string;
  status: string;
  message: string;
  created_at: string;
};

type StatusComponent = {
  id: string;
  component_key: string;
  display_name: string;
  status: string;
  updated_at: string;
};

type InAppNotification = {
  id: string;
  incident_id: string;
  event_type: string;
  status: string;
  created_at: string;
};

type NotificationSubscription = {
  id: string;
  channel: string;
  event_types: string[];
  enabled: boolean;
  created_at: string;
};

type SupportPayload = {
  tickets: Ticket[];
  ticketEvents: TicketEvent[];
  slaPolicies: Array<{ id: string; plan_code: string; version: number }>;
  incidents: Incident[];
  components: StatusComponent[];
  incidentUpdates: IncidentUpdate[];
  notificationSubscriptions: NotificationSubscription[];
  inAppNotifications: InAppNotification[];
  notificationDispatchEnabled: boolean;
};

type LoadError = "unauthenticated" | "forbidden" | "unavailable" | "invalid" | "unknown";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function isNullableString(value: unknown): value is string | null {
  return value === null || isString(value);
}

function parsePayload(value: unknown): SupportPayload | null {
  if (!isRecord(value)) return null;
  const arrayKeys = ["tickets", "ticketEvents", "slaPolicies", "incidents", "components", "incidentUpdates", "notificationSubscriptions", "inAppNotifications"];
  if (arrayKeys.some((key) => !Array.isArray(value[key]))) return null;
  if (typeof value.notificationDispatchEnabled !== "boolean") return null;
  const tickets = value.tickets as unknown[];
  if (!tickets.every((ticket) => isRecord(ticket) &&
    isString(ticket.id) && isString(ticket.subject) && isString(ticket.status) &&
    isString(ticket.priority) && isString(ticket.requester_user_id) &&
    isString(ticket.created_at) && isString(ticket.updated_at) &&
    isNullableString(ticket.first_response_at) && isNullableString(ticket.resolved_at) &&
    isNullableString(ticket.closed_at) &&
    (ticket.sla === null || (isRecord(ticket.sla) &&
      typeof ticket.sla.policyVersion === "number" &&
      isNullableString(ticket.sla.firstResponseDueAt) &&
      isNullableString(ticket.sla.resolutionDueAt) &&
      typeof ticket.sla.firstResponseBreached === "boolean" &&
      typeof ticket.sla.resolutionBreached === "boolean" &&
      Array.isArray(ticket.sla.escalationRoles) && ticket.sla.escalationRoles.every(isString) &&
      (ticket.sla.businessCalendarCalculation === "elapsed_time" || ticket.sla.businessCalendarCalculation === "deferred"))))) return null;
  const ticketEvents = value.ticketEvents as unknown[];
  if (!ticketEvents.every((event) => isRecord(event) && isString(event.ticket_id) &&
    isString(event.event_type) && isString(event.created_at))) return null;
  const incidents = value.incidents as unknown[];
  if (!incidents.every((incident) => isRecord(incident) && isString(incident.id) &&
    isString(incident.incident_key) && isString(incident.title) && isString(incident.severity) &&
    isString(incident.status) && isString(incident.summary) && isString(incident.started_at))) return null;
  const components = value.components as unknown[];
  if (!components.every((component) => isRecord(component) && isString(component.id) &&
    isString(component.component_key) && isString(component.display_name) && isString(component.status))) return null;
  const incidentUpdates = value.incidentUpdates as unknown[];
  if (!incidentUpdates.every((update) => isRecord(update) && isString(update.incident_id) &&
    isString(update.status) && isString(update.message) && isString(update.created_at))) return null;
  const notifications = value.inAppNotifications as unknown[];
  if (!notifications.every((item) => isRecord(item) && isString(item.id) &&
    isString(item.incident_id) && isString(item.event_type) && isString(item.status) &&
    isString(item.created_at))) return null;
  const subscriptions = value.notificationSubscriptions as unknown[];
  if (!subscriptions.every((item) => isRecord(item) && isString(item.id) &&
    isString(item.channel) && Array.isArray(item.event_types) &&
    item.event_types.every(isString) && typeof item.enabled === "boolean")) return null;
  return value as unknown as SupportPayload;
}

function formatDate(value: string | null | undefined): string {
  if (!value) return "Не указано";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Не указано";
  return new Intl.DateTimeFormat("ru-RU", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

const ticketStatus: Record<string, string> = {
  open: "Открыта",
  in_progress: "В работе",
  waiting_customer: "Ожидает вас",
  waiting_internal: "Ожидает команду",
  resolved: "Решена",
  closed: "Закрыта"
};

const priorityLabel: Record<string, string> = {
  low: "Низкий",
  normal: "Обычный",
  high: "Высокий",
  critical: "Критический"
};

const eventLabel: Record<string, string> = {
  "ticket.created": "Обращение создано",
  "ticket.status_changed": "Изменён статус",
  "ticket.comment_added": "Добавлен комментарий",
  "ticket.assigned": "Назначен ответственный",
  "ticket.priority_changed": "Изменён приоритет",
  "ticket.first_response_recorded": "Зафиксирован первый ответ",
  "incident.updated": "Обновлён инцидент",
  "sla.escalated": "Эскалация SLA"
};

const incidentStatus: Record<string, string> = {
  investigating: "Исследуем",
  identified: "Причина установлена",
  monitoring: "Наблюдаем",
  resolved: "Устранён"
};

function SlaLine({ label, dueAt, breached, completedAt, deferred }: {
  label: string;
  dueAt: string | null;
  breached: boolean;
  completedAt: string | null;
  deferred: boolean;
}) {
  let text = "Цель не задана";
  let tone = "text-muted-foreground";
  if (completedAt) {
    text = `Выполнено ${formatDate(completedAt)}`;
    tone = "text-foreground";
  } else if (deferred) {
    text = "Не рассчитано: используется рабочий календарь";
  } else if (dueAt && breached) {
    text = `Нарушено · срок ${formatDate(dueAt)}`;
    tone = "text-destructive";
  } else if (dueAt) {
    text = `Срок ${formatDate(dueAt)}`;
    tone = "text-foreground";
  }
  return <p className={`text-xs ${tone}`}><span className="font-medium">{label}:</span> {text}</p>;
}

export function SupportView() {
  const [data, setData] = useState<SupportPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<LoadError | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [ticketSubject, setTicketSubject] = useState("");
  const [ticketDescription, setTicketDescription] = useState("");
  const [ticketPriority, setTicketPriority] = useState("normal");
  const [ticketCategory, setTicketCategory] = useState("");
  const [creatingTicket, setCreatingTicket] = useState(false);
  const [createTicketError, setCreateTicketError] = useState<string | null>(null);
  const [createTicketNotice, setCreateTicketNotice] = useState<string | null>(null);

  const load = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/saas/product-blocks/support", {
        method: "GET",
        cache: "no-store",
        credentials: "same-origin"
      });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        setData(null);
        setError(response.status === 401 ? "unauthenticated" :
          response.status === 403 ? "forbidden" :
          response.status >= 500 ? "unavailable" : "unknown");
        return;
      }
      const parsed = parsePayload(body);
      if (!parsed) {
        setData(null);
        setError("invalid");
        return;
      }
      setData(parsed);
    } catch {
      setData(null);
      setError("unavailable");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const createTicket = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (creatingTicket) return;
    setCreatingTicket(true);
    setCreateTicketError(null);
    setCreateTicketNotice(null);
    try {
      const response = await fetch("/api/saas/product-blocks/support", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject: ticketSubject.trim(),
          description: ticketDescription.trim(),
          priority: ticketPriority,
          category: ticketCategory.trim() || null
        })
      });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        setCreateTicketError(response.status === 401
          ? "Сессия не подтверждена. Войдите в систему и повторите действие."
          : response.status === 403
            ? "Сервер не разрешил создать обращение для текущего пользователя."
            : response.status >= 500
              ? "Не удалось подтвердить результат. Обращение могло сохраниться; перед повторной отправкой обновите список."
              : "Сервер отклонил данные обращения. Проверьте заполненные поля.");
        return;
      }
      if (response.status !== 201 || !isRecord(body) || !isString(body.id) || body.status !== "open") {
        setCreateTicketError("Сервер ответил, но не подтвердил создание обращения. Обновите список перед повторной отправкой.");
        return;
      }
      setTicketSubject("");
      setTicketDescription("");
      setTicketPriority("normal");
      setTicketCategory("");
      setCreateTicketNotice(`Обращение создано. Номер: ${body.id}`);
      void load(true);
    } catch {
      setCreateTicketError("Не удалось подтвердить результат. Обращение могло сохраниться; перед повторной отправкой обновите список.");
    } finally {
      setCreatingTicket(false);
    }
  };

  useEffect(() => {
    void load();
  }, [load]);

  const eventsByTicket = useMemo(() => {
    const grouped = new Map<string, TicketEvent[]>();
    for (const event of data?.ticketEvents ?? []) {
      const list = grouped.get(event.ticket_id) ?? [];
      list.push(event);
      grouped.set(event.ticket_id, list);
    }
    return grouped;
  }, [data]);

  const filteredTickets = useMemo(() => {
    const query = searchQuery.trim().toLocaleLowerCase("ru-RU");
    return (data?.tickets ?? []).filter((ticket) =>
      (statusFilter === "all" || ticket.status === statusFilter) &&
      (!query || `${ticket.subject} ${ticket.category ?? ""}`.toLocaleLowerCase("ru-RU").includes(query))
    );
  }, [data, searchQuery, statusFilter]);

  const errorCopy: Record<LoadError, { title: string; body: string }> = {
    unauthenticated: { title: "Требуется вход", body: "Сессия не подтверждена. Войдите в систему и откройте раздел снова." },
    forbidden: { title: "Нет доступа к Support", body: "Сервер не разрешил просмотр этого раздела для текущего пользователя." },
    unavailable: { title: "Сервис временно недоступен", body: "Не удалось получить данные Support. Попробуйте обновить страницу позже." },
    invalid: { title: "Неизвестный формат ответа", body: "Сервер вернул структуру, которую этот экран пока не умеет безопасно отображать." },
    unknown: { title: "Не удалось загрузить Support", body: "Сервер отклонил запрос. Повторите его позже." }
  };

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8" data-testid="saas-support">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Организация</p>
          <h1 className="mt-1 font-heading text-2xl font-medium tracking-tight sm:text-3xl">Поддержка</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
            Обращения, сроки ответа и состояние сервиса. Список обращений и уведомлений ограничивается серверными правами и текущей организацией.
          </p>
        </div>
        <Button type="button" variant="secondary" className="min-h-11 self-start" onClick={() => void load(true)} disabled={loading || refreshing}>
          <RefreshCw className={refreshing ? "size-4 animate-spin" : "size-4"} aria-hidden />
          Обновить
        </Button>
      </div>

      {loading && !data ? (
        <div className="mt-6 rounded-card border border-border bg-card p-6 text-sm text-muted-foreground" role="status" aria-busy="true">
          Загружаем обращения и состояние сервиса…
        </div>
      ) : error ? (
        <section className="mt-6 rounded-card border border-border bg-card p-5" role="alert">
          <ShieldAlert className="size-6 text-muted-foreground" aria-hidden />
          <h2 className="mt-3 text-base font-semibold">{errorCopy[error].title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{errorCopy[error].body}</p>
          <Button type="button" variant="secondary" className="mt-4 min-h-11" onClick={() => void load(true)} disabled={refreshing}>Повторить</Button>
        </section>
      ) : data ? (
        <>
          {!data.notificationDispatchEnabled ? (
            <div className="mt-5 flex items-start gap-2 rounded-sm border border-border bg-muted/50 p-3 text-sm" role="status" data-testid="support-notification-limitation">
              <Bell className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
              <p>Автоматическая доставка уведомлений по обращениям и SLA пока выключена. Ниже показаны только уже сохранённые уведомления о публичных инцидентах.</p>
            </div>
          ) : null}

          <section className="mt-6 rounded-card border border-border bg-card p-4 sm:p-5" aria-labelledby="support-create-heading">
            <h2 id="support-create-heading" className="text-lg font-semibold">Новое обращение</h2>
            <p className="mt-1 text-sm text-muted-foreground">Опишите вопрос — обращение будет создано в текущей организации.</p>
            <form className="mt-4 grid gap-3" onSubmit={createTicket}>
              <label className="grid gap-1 text-sm font-medium">
                Тема
                <input
                  required
                  maxLength={240}
                  value={ticketSubject}
                  onChange={(event) => setTicketSubject(event.target.value)}
                  className="min-h-11 rounded-md border border-input bg-background px-3 text-sm font-normal"
                />
              </label>
              <label className="grid gap-1 text-sm font-medium">
                Описание
                <textarea
                  required
                  maxLength={10000}
                  rows={4}
                  value={ticketDescription}
                  onChange={(event) => setTicketDescription(event.target.value)}
                  className="rounded-md border border-input bg-background px-3 py-2 text-sm font-normal"
                />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-sm font-medium">
                  Приоритет
                  <select
                    value={ticketPriority}
                    onChange={(event) => setTicketPriority(event.target.value)}
                    className="min-h-11 rounded-md border border-input bg-background px-3 text-sm font-normal"
                  >
                    {Object.entries(priorityLabel).map(([value, label]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1 text-sm font-medium">
                  Категория (необязательно)
                  <input
                    maxLength={80}
                    value={ticketCategory}
                    onChange={(event) => setTicketCategory(event.target.value)}
                    className="min-h-11 rounded-md border border-input bg-background px-3 text-sm font-normal"
                  />
                </label>
              </div>
              {createTicketError ? <p className="text-sm text-destructive" role="alert">{createTicketError}</p> : null}
              {createTicketNotice ? <p className="text-sm text-muted-foreground" role="status">{createTicketNotice}</p> : null}
              <div>
                <Button type="submit" className="min-h-11" disabled={creatingTicket}>
                  {creatingTicket ? "Создаём…" : "Создать обращение"}
                </Button>
              </div>
            </form>
          </section>

          <section className="mt-6" aria-labelledby="support-tickets-heading">
            <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <h2 id="support-tickets-heading" className="text-lg font-semibold">Обращения поддержки</h2>
              <span className="text-xs text-muted-foreground" aria-live="polite">Показано {filteredTickets.length} из {data.tickets.length}</span>
            </div>
            {data.tickets.length === 0 ? (
              <div className="rounded-card border border-border bg-card p-6 text-sm text-muted-foreground">Обращений пока нет.</div>
            ) : (
              <>
                <div className="mb-4 flex flex-col gap-2 sm:flex-row">
                  <label className="min-w-0 flex-1">
                    <span className="sr-only">Поиск по теме или категории обращения</span>
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(event) => setSearchQuery(event.target.value)}
                      placeholder="Найти обращение по теме или категории"
                      className="min-h-11 w-full rounded-md border border-input bg-background px-3 text-sm"
                    />
                  </label>
                  <label>
                    <span className="sr-only">Фильтр по статусу обращения</span>
                    <select
                      value={statusFilter}
                      onChange={(event) => setStatusFilter(event.target.value)}
                      className="min-h-11 w-full rounded-md border border-input bg-background px-3 text-sm sm:w-auto"
                    >
                      <option value="all">Все статусы</option>
                      {Object.entries(ticketStatus).map(([value, label]) => (
                        <option key={value} value={value}>{label}</option>
                      ))}
                    </select>
                  </label>
                </div>
                {filteredTickets.length === 0 ? (
                  <div className="rounded-card border border-border bg-card p-6 text-sm text-muted-foreground" role="status">
                    По заданным условиям обращения не найдены. Измените поисковый запрос или выберите другой статус.
                  </div>
                ) : (
              <ul className="space-y-3">
                {filteredTickets.map((ticket) => {
                  const events = eventsByTicket.get(ticket.id) ?? [];
                  const deferred = ticket.sla?.businessCalendarCalculation === "deferred";
                  return (
                    <li key={ticket.id} className="rounded-card border border-border bg-card p-4 sm:p-5" data-testid="support-ticket">
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0">
                          <h3 className="break-words text-sm font-semibold">{ticket.subject}</h3>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {ticketStatus[ticket.status] ?? ticket.status} · Приоритет: {priorityLabel[ticket.priority] ?? ticket.priority}
                            {ticket.category ? ` · ${ticket.category}` : ""}
                          </p>
                        </div>
                        <time className="shrink-0 text-xs text-muted-foreground" dateTime={ticket.updated_at}>Обновлено: {formatDate(ticket.updated_at)}</time>
                      </div>
                      <div className="mt-4 grid gap-2 rounded-sm bg-muted/40 p-3 sm:grid-cols-2">
                        {ticket.sla ? (
                          <>
                            <SlaLine label="Первый ответ" dueAt={ticket.sla.firstResponseDueAt} breached={ticket.sla.firstResponseBreached} completedAt={ticket.first_response_at} deferred={deferred} />
                            <SlaLine label="Решение" dueAt={ticket.sla.resolutionDueAt} breached={ticket.sla.resolutionBreached} completedAt={ticket.resolved_at ?? ticket.closed_at} deferred={deferred} />
                            <p className="text-xs text-muted-foreground">Версия SLA: {ticket.sla.policyVersion}</p>
                            {ticket.sla.escalationRoles.length > 0 ? <p className="text-xs text-muted-foreground">Роли эскалации: {ticket.sla.escalationRoles.join(", ")}</p> : null}
                          </>
                        ) : (
                          <p className="text-xs text-muted-foreground">Для плана этого обращения политика SLA не найдена.</p>
                        )}
                      </div>
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                        <span>Создано: {formatDate(ticket.created_at)}</span>
                        <span>{events.length} событий в истории</span>
                      </div>
                      {events.length > 0 ? (
                        <ul className="mt-3 space-y-1 border-t border-border pt-3" aria-label={`История обращения: ${ticket.subject}`}>
                          {events.slice(0, 4).map((event, index) => (
                            <li key={`${event.ticket_id}-${event.event_type}-${event.created_at}-${index}`} className="flex flex-wrap justify-between gap-2 text-xs">
                              <span>{eventLabel[event.event_type] ?? "Событие обращения"}</span>
                              <time dateTime={event.created_at} className="text-muted-foreground">{formatDate(event.created_at)}</time>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
                )}
              </>
            )}
          </section>

          <div className="mt-8 grid gap-6 lg:grid-cols-2">
            <section aria-labelledby="support-notifications-heading">
              <div className="mb-3 flex items-center gap-2">
                <Bell className="size-4 text-muted-foreground" aria-hidden />
                <h2 id="support-notifications-heading" className="text-lg font-semibold">Уведомления</h2>
              </div>
              {data.inAppNotifications.length === 0 ? (
                <div className="rounded-card border border-border bg-card p-5 text-sm text-muted-foreground">Сохранённых уведомлений о публичных инцидентах нет.</div>
              ) : (
                <ul className="divide-y divide-border rounded-card border border-border bg-card">
                  {data.inAppNotifications.map((item) => (
                    <li key={item.id} className="p-4">
                      <p className="text-sm font-medium">{eventLabel[item.event_type] ?? "Обновление сервиса"}</p>
                      <p className="mt-1 text-xs text-muted-foreground">Состояние записи: {item.status === "sent" ? "сохранена" : item.status} · {formatDate(item.created_at)}</p>
                    </li>
                  ))}
                </ul>
              )}
              {data.notificationSubscriptions.length > 0 ? (
                <p className="mt-2 text-xs text-muted-foreground">
                  Настроек подписки: {data.notificationSubscriptions.length}. Канал и список событий сохранены сервером; доставка пока отключена.
                </p>
              ) : null}
            </section>

            <section aria-labelledby="support-status-heading">
              <div className="mb-3 flex items-center gap-2">
                <CalendarClock className="size-4 text-muted-foreground" aria-hidden />
                <h2 id="support-status-heading" className="text-lg font-semibold">Состояние сервиса</h2>
              </div>
              {data.components.length === 0 ? (
                <div className="rounded-card border border-border bg-card p-5 text-sm text-muted-foreground">Компоненты статуса пока не опубликованы.</div>
              ) : (
                <ul className="divide-y divide-border rounded-card border border-border bg-card">
                  {data.components.map((component) => (
                    <li key={component.id} className="flex items-center justify-between gap-3 p-4">
                      <span className="text-sm font-medium">{component.display_name}</span>
                      <span className="text-xs text-muted-foreground">{component.status}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <section className="mt-8" aria-labelledby="support-incidents-heading">
            <h2 id="support-incidents-heading" className="mb-3 text-lg font-semibold">Публичные инциденты</h2>
            {data.incidents.length === 0 ? (
              <div className="rounded-card border border-border bg-card p-5 text-sm text-muted-foreground">Публичных инцидентов нет.</div>
            ) : (
              <ul className="space-y-3">
                {data.incidents.map((incident) => {
                  const updates = data.incidentUpdates.filter((update) => update.incident_id === incident.id);
                  return (
                    <li key={incident.id} className="rounded-card border border-border bg-card p-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <h3 className="text-sm font-semibold">{incident.title}</h3>
                        <span className="text-xs text-muted-foreground">{incidentStatus[incident.status] ?? incident.status} · {incident.severity}</span>
                      </div>
                      {incident.summary ? <p className="mt-2 text-sm text-muted-foreground">{incident.summary}</p> : null}
                      <p className="mt-2 text-xs text-muted-foreground">Начало: {formatDate(incident.started_at)}</p>
                      {updates.length > 0 ? (
                        <ul className="mt-3 space-y-2 border-t border-border pt-3">
                          {updates.slice(0, 5).map((update, index) => (
                            <li key={`${update.incident_id}-${update.created_at}-${index}`}>
                              <p className="text-xs font-medium">{incidentStatus[update.status] ?? update.status} · {formatDate(update.created_at)}</p>
                              <p className="mt-1 text-sm text-muted-foreground">{update.message}</p>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      ) : (
        <div className="mt-6 rounded-card border border-border bg-card p-6 text-sm text-muted-foreground" role="status">
          Данные Support пока не загружены.
        </div>
      )}
    </main>
  );
}
