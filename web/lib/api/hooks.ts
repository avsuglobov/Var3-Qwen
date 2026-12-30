"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getApi } from "@/lib/api";
import type { IntegrationRun, IntegrationStatus } from "@/lib/integrations/types";
import type { AiEffectiveness, AiPeriodDays } from "@/lib/selectors/ai-analytics";
import type { Agent, CompanyProfile, Conversation, Course, Document, Lead, OnboardingStep, Task, WorkflowRule } from "@/lib/schemas";

/** Ключи запросов. Все данные приходят через интерфейс Api (localStorage сейчас, REST потом). */
export const qk = {
  leads: ["leads"] as const,
  documents: ["documents"] as const,
  workflows: ["workflows"] as const,
  invoices: ["invoices"] as const,
  billingSettings: ["billing-settings"] as const,
  billingPayments: ["billing-payments"] as const,
  conversations: ["conversations"] as const,
  onboarding: ["onboarding"] as const,
  agents: ["agents"] as const,
  notifications: ["notifications"] as const,
  activity: ["activity"] as const,
  funnels: ["funnels"] as const,
  stages: ["stages"] as const,
  channels: ["channels"] as const,
  tasks: ["tasks"] as const,
  calendarEvents: ["calendarEvents"] as const,
  knowledgeSources: ["knowledgeSources"] as const,
  chainTemplates: ["chainTemplates"] as const,
  supplyRequests: ["supplyRequests"] as const,
  supplyOffers: ["supplyOffers"] as const,
  integrations: ["integrations"] as const,
  quizzes: ["quizzes"] as const,
  companyProfile: ["companyProfile"] as const,
  courses: ["courses"] as const,
  certificates: ["certificates"] as const,
  integrationRuns: ["integrationRuns"] as const,
  emails: ["emails"] as const,
  tgMessages: ["tgMessages"] as const,
  authStatus: ["authStatus"] as const,
  users: ["users"] as const,
  aiConfig: ["ai-config"] as const
};

/** Опциональные параметры наблюдателя запроса (R6, блок A): хук useNavIndicators включает
 *  обновление раз в 30 с и при возврате фокуса на вкладку; остальные потребители — как раньше. */
type QueryObserverOptions = { refetchInterval?: number; refetchOnWindowFocus?: boolean };

export const useLeads = () => useQuery({ queryKey: qk.leads, queryFn: () => getApi().leads.list() });
export const useDocuments = (options?: QueryObserverOptions) =>
  useQuery({ queryKey: qk.documents, queryFn: () => getApi().documents.list(), ...options });
export const useConversations = (options?: QueryObserverOptions) =>
  useQuery({ queryKey: qk.conversations, queryFn: () => getApi().conversations.list(), ...options });
export const useOnboarding = (options?: QueryObserverOptions) =>
  useQuery({ queryKey: qk.onboarding, queryFn: () => getApi().onboarding.list(), ...options });
export const useAgents = () => useQuery({ queryKey: qk.agents, queryFn: () => getApi().agents.list() });
export const useNotifications = () => useQuery({ queryKey: qk.notifications, queryFn: () => getApi().notifications.list() });
export const useActivity = () => useQuery({ queryKey: qk.activity, queryFn: () => getApi().reference.activity() });
export const useFunnels = () => useQuery({ queryKey: qk.funnels, queryFn: () => getApi().reference.funnels() });
export const useStages = () => useQuery({ queryKey: qk.stages, queryFn: () => getApi().reference.stages() });
export const useChannels = () => useQuery({ queryKey: qk.channels, queryFn: () => getApi().reference.channels() });
export const useTasks = (options?: QueryObserverOptions) =>
  useQuery({ queryKey: qk.tasks, queryFn: () => getApi().tasks.list(), ...options });
export const useCalendarEvents = () => useQuery({ queryKey: qk.calendarEvents, queryFn: () => getApi().calendarEvents.list() });
export const useKnowledgeSources = () => useQuery({ queryKey: qk.knowledgeSources, queryFn: () => getApi().reference.knowledgeSources() });
export const useChainTemplates = () => useQuery({ queryKey: qk.chainTemplates, queryFn: () => getApi().reference.chainTemplates() });
export const useSupplyRequests = () => useQuery({ queryKey: qk.supplyRequests, queryFn: () => getApi().reference.supplyRequests() });
export const useSupplyOffers = () => useQuery({ queryKey: qk.supplyOffers, queryFn: () => getApi().reference.supplyOffers() });
export const useIntegrations = () => useQuery({ queryKey: qk.integrations, queryFn: () => getApi().reference.integrations() });
export const useQuizzes = () => useQuery({ queryKey: qk.quizzes, queryFn: () => getApi().reference.quizzes() });
export const useCompanyProfile = () => useQuery({ queryKey: qk.companyProfile, queryFn: () => getApi().companyProfile.get() });
export const useCourses = () => useQuery({ queryKey: qk.courses, queryFn: () => getApi().courses.list() });
export const useCertificates = () => useQuery({ queryKey: qk.certificates, queryFn: () => getApi().certificates.list() });

/** Завершение курса выдачей сертификата: курсы и список сертификатов обновляются после подтверждения адаптером. */
export function useCompleteCourse() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ courseId, name, score }: { courseId: string; name: string; score: number }) =>
      getApi().courses.complete(courseId, { name, score }),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: qk.courses });
      qc.invalidateQueries({ queryKey: qk.certificates });
    }
  });
}

/** Создание курса (этап 6): запись появляется в списке после подтверждения адаптером. */
export function useCreateCourse() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (course: Course) => getApi().courses.create(course),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.courses })
  });
}

/** Сохранение описания компании в «Хранилище». */
export function useSaveCompanyProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: Partial<CompanyProfile>) => getApi().companyProfile.update(patch),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.companyProfile })
  });
}

/** Отметка шага онбординга: оптимистичное обновление с откатом при ошибке. */
export function useToggleOnboarding() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, done }: { id: string; done: boolean }) => getApi().onboarding.update(id, { done }),
    onMutate: async ({ id, done }) => {
      await qc.cancelQueries({ queryKey: qk.onboarding });
      const prev = qc.getQueryData<OnboardingStep[]>(qk.onboarding);
      qc.setQueryData<OnboardingStep[]>(qk.onboarding, (steps) => steps?.map((s) => (s.id === id ? { ...s, done } : s)));
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(qk.onboarding, ctx.prev);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: qk.onboarding })
  });
}

/** Изменение сотрудника (инструкция, пауза): оптимистичное обновление с откатом при ошибке; id не меняется. */
export function useUpdateAgent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<Agent> }) => getApi().agents.update(id, patch),
    onMutate: async ({ id, patch }) => {
      await qc.cancelQueries({ queryKey: qk.agents });
      const prev = qc.getQueryData<Agent[]>(qk.agents);
      qc.setQueryData<Agent[]>(qk.agents, (list) => list?.map((a) => (a.id === id ? { ...a, ...patch, id: a.id } : a)));
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(qk.agents, ctx.prev);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: qk.agents })
  });
}

/** Создание сотрудника в мастере: запись появляется в списке после подтверждения адаптером. */
export function useCreateAgent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (agent: Agent) => getApi().agents.create(agent),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.agents })
  });
}

/** Изменение диалога (режим ИИ/менеджер, новое сообщение): оптимистичное обновление с откатом при ошибке. */
export function useUpdateConversation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<Conversation> }) => getApi().conversations.update(id, patch),
    onMutate: async ({ id, patch }) => {
      await qc.cancelQueries({ queryKey: qk.conversations });
      const prev = qc.getQueryData<Conversation[]>(qk.conversations);
      qc.setQueryData<Conversation[]>(qk.conversations, (list) => list?.map((c) => (c.id === id ? { ...c, ...patch, id: c.id } : c)));
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(qk.conversations, ctx.prev);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: qk.conversations })
  });
}

/** Создание лида в CRM: запись появляется в списке после подтверждения адаптером. */
export function useCreateLead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (lead: Lead) => getApi().leads.create(lead),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.leads })
  });
}

/** Импорт лидов из файла: пакетное создание, список обновляется после подтверждения адаптером. */
export function useCreateLeads() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (leads: Lead[]) => getApi().leads.createMany(leads),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.leads })
  });
}

/** Перемещение лида на стадию (канбан, инспектор): оптимистичное обновление с откатом при ошибке. */
export function useMoveLeadStage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<Lead> }) => getApi().leads.update(id, patch),
    onMutate: async ({ id, patch }) => {
      await qc.cancelQueries({ queryKey: qk.leads });
      const prev = qc.getQueryData<Lead[]>(qk.leads);
      qc.setQueryData<Lead[]>(qk.leads, (list) => list?.map((l) => (l.id === id ? { ...l, ...patch, id: l.id } : l)));
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(qk.leads, ctx.prev);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: qk.leads })
  });
}

/** Удаление лида (после подтверждения): список обновляется после подтверждения адаптером. */
export function useDeleteLead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => getApi().leads.remove(id),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.leads })
  });
}

/** Создание документа: запись появляется в очереди после подтверждения адаптером. */
export function useCreateDocument() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (doc: Document) => getApi().documents.create(doc),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.documents })
  });
}

/** Согласование документа (одобрить/отклонить): оптимистичное обновление с откатом при ошибке. */
export function useUpdateDocument() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<Document> }) => getApi().documents.update(id, patch),
    onMutate: async ({ id, patch }) => {
      await qc.cancelQueries({ queryKey: qk.documents });
      const prev = qc.getQueryData<Document[]>(qk.documents);
      qc.setQueryData<Document[]>(qk.documents, (list) => list?.map((d) => (d.id === id ? { ...d, ...patch, id: d.id } : d)));
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(qk.documents, ctx.prev);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: qk.documents })
  });
}

/** Удаление документа: список обновляется после подтверждения адаптером. */
export function useDeleteDocument() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => getApi().documents.remove(id),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.documents })
  });
}

/** Создание задачи: запись появляется в списке после подтверждения адаптером. */
export function useCreateTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (task: Task) => getApi().tasks.create(task),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.tasks })
  });
}

/** Готово/вернуть в работу: оптимистичное обновление с откатом при ошибке. */
export function useToggleTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, done }: { id: string; done: boolean }) => getApi().tasks.update(id, { done }),
    onMutate: async ({ id, done }) => {
      await qc.cancelQueries({ queryKey: qk.tasks });
      const prev = qc.getQueryData<Task[]>(qk.tasks);
      qc.setQueryData<Task[]>(qk.tasks, (list) => list?.map((t) => (t.id === id ? { ...t, done } : t)));
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(qk.tasks, ctx.prev);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: qk.tasks })
  });
}

/** Правка задачи (приоритет перетаскиванием на доске): оптимистичное обновление с откатом. */
export function useUpdateTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<Task> }) => getApi().tasks.update(id, patch),
    onMutate: async ({ id, patch }) => {
      await qc.cancelQueries({ queryKey: qk.tasks });
      const prev = qc.getQueryData<Task[]>(qk.tasks);
      qc.setQueryData<Task[]>(qk.tasks, (list) => list?.map((t) => (t.id === id ? { ...t, ...patch, id: t.id } : t)));
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(qk.tasks, ctx.prev);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: qk.tasks })
  });
}

/** Удаление задачи: список обновляется после подтверждения адаптером. */
export function useDeleteTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => getApi().tasks.remove(id),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.tasks })
  });
}

/** Данные верхней панели: «в сети / всего» агентов и число непрочитанных уведомлений (undefined, пока грузится). */
export function useShellStats() {
  const agents = useAgents();
  const notifications = useNotifications();
  return {
    agentsOnline: agents.data?.filter((a) => a.status === "online").length,
    agentsTotal: agents.data?.length,
    unread: notifications.data?.filter((n) => !n.read).length
  };
}

/** Экспорт снимка данных (JSON-строка) — «Настройки → Данные». Файл собирает вызывающий компонент. */
export function useExportData() {
  return useMutation({ mutationFn: () => getApi().data.exportJSON() });
}

/** Импорт снимка: после подтверждения адаптером обновляются все запросы (данные заменены целиком). */
export function useImportData() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (text: string) => getApi().data.importJSON(text),
    onSettled: () => qc.invalidateQueries()
  });
}

/** Полная очистка данных (этап 31): чистый старт; все запросы обновляются после подтверждения адаптером. */
export function useResetData() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => getApi().data.reset(),
    onSettled: () => qc.invalidateQueries()
  });
}

/** Демо-режим (этап 31): явная загрузка демонстрационных данных; все запросы обновляются после подтверждения. */
export function useLoadDemoData() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => getApi().data.loadDemo(),
    onSettled: () => qc.invalidateQueries()
  });
}

/* ------------------------------------------------------------ Интеграции (этап 8) */

/**
 * Внешние интеграции ходят не через интерфейс Api, а напрямую в серверные маршруты
 * /api/integrations/*: ключи живут только на сервере (.data/secrets.json), в браузер
 * отдаётся маска, поэтому localStorage-адаптеру здесь делать нечего.
 */

/** Строка GET /api/integrations/credentials: секрет отдаётся маской, несекретное поле — текстом. */
export interface MaskedCredentials {
  integrationId: string;
  updatedAt: number | null;
  fields: { key: string; label: string; secret: boolean; hint: string | null; masked: string | null; plain: string | null }[];
}

/** JSON-запрос с разворачиванием {message} ошибки в Error (как ApiError в rest-адаптере). */
async function integrationFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { headers: { "content-type": "application/json" }, ...init });
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const message = (body as { message?: string } | null)?.message;
    throw new Error(message ?? `Запрос к ${url} не удался (HTTP ${res.status})`);
  }
  return body as T;
}

/** Журнал прогонов интеграций: новые сверху (успех/ошибка, HTTP-статус, время, задержка)
    плюс честные статусы карточек из того же журнала — statuses[id] (блок «честность интерфейса»).
    R6 (блок A): channels — состояния четырёх каналов сайдбара (ИИ, Telegram, Почта, CRM),
    рассчитанные сервером в getChannelStatuses(). Опциональные параметры наблюдателя — для
    хука useNavIndicators (обновление раз в 30 с и при возврате фокуса на вкладку). */
export const useIntegrationRuns = (options?: { refetchInterval?: number; refetchOnWindowFocus?: boolean; enabled?: boolean }) =>
  useQuery({
    queryKey: qk.integrationRuns,
    queryFn: () =>
      integrationFetch<{ runs: IntegrationRun[]; statuses: Record<string, IntegrationStatus>; channels: Record<string, IntegrationStatus> }>(
        "/api/integrations/runs"
      ),
    ...options
  });

/** «Проверить связь» / «Синхронизировать»: реальный вызов адаптера на сервере, журнал обновляется. */
export function useIntegrationAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ integrationId, action }: { integrationId: string; action: "check" | "sync" }) =>
      integrationFetch<{ run: IntegrationRun }>(`/api/integrations/${action}`, { method: "POST", body: JSON.stringify({ integrationId }) }),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.integrationRuns })
  });
}

/** Маскированные ключи интеграции; null-integrationId — запрос отключён (диалог закрыт). */
export const useCredentials = (integrationId: string | null) =>
  useQuery({
    queryKey: ["credentials", integrationId],
    queryFn: () => integrationFetch<MaskedCredentials>(`/api/integrations/credentials?integrationId=${encodeURIComponent(integrationId ?? "")}`),
    enabled: integrationId !== null
  });

/** Сохранение ключей из диалога; маска обновляется после подтверждения сервера. */
export function useSaveCredentials() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ integrationId, fields }: { integrationId: string; fields: Record<string, string> }) =>
      integrationFetch<{ ok: boolean; updatedAt: number | null }>("/api/integrations/credentials", {
        method: "PUT",
        body: JSON.stringify({ integrationId, fields })
      }),
    onSettled: (_d, _e, vars) => qc.invalidateQueries({ queryKey: ["credentials", vars.integrationId] })
  });
}

/** Состояние тумблера «Автосинхронизация» (этап 14); null-integrationId — запрос отключён. */
export const useAutoSync = (integrationId: string | null) =>
  useQuery({
    queryKey: ["autosync", integrationId],
    queryFn: () =>
      integrationFetch<{ integrationId: string; enabled: boolean }>(
        `/api/integrations/auto-sync?integrationId=${encodeURIComponent(integrationId ?? "")}`
      ),
    enabled: integrationId !== null
  });

/** Переключение «Автосинхронизации» из карточки интеграции; состояние живёт в secrets.json. */
export function useSetAutoSync() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ integrationId, enabled }: { integrationId: string; enabled: boolean }) =>
      integrationFetch<{ ok: boolean; enabled: boolean }>("/api/integrations/auto-sync", {
        method: "POST",
        body: JSON.stringify({ integrationId, enabled })
      }),
    onSettled: (_d, _e, vars) => qc.invalidateQueries({ queryKey: ["autosync", vars.integrationId] })
  });
}

/** Начало входа через amoCRM (этап 11): сервер возвращает адрес страницы авторизации для window.open. */
export function useAmocrmAuthorize() {
  return useMutation({
    mutationFn: () => integrationFetch<{ authorizeUrl: string }>("/api/integrations/amocrm/authorize", { method: "POST" })
  });
}

/* ------------------------------------------------------------ Уведомления (этап 20) */

export interface NotificationsState {
  configured: boolean;
  smtp: { host: string; port: number; secure: boolean; user: string; pass: string; from: string; to: string } | null;
  toggles: Record<string, boolean>;
  lastError: { message: string; at: number } | null;
  /** Волна 4 (Шаг 17): SMTP-дайджест для администраторов (режим, последняя отправка, итог). */
  digest: { mode: "off" | "daily" | "weekly"; lastSentAt: number | null; lastResult: string | null };
}

/** Состояние уведомлений: настроен ли SMTP (пароль — маской), тумблеры, последняя ошибка отправки. */
export const useNotifySettings = () =>
  useQuery({ queryKey: ["notifySettings"], queryFn: () => integrationFetch<NotificationsState>("/api/notifications") });

/** Переключение тумблера события; состояние живёт в secrets.json и переживает перезагрузку. */
export function useSetNotifyToggle() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ key, enabled }: { key: string; enabled: boolean }) =>
      integrationFetch<{ ok: boolean; toggles: Record<string, boolean> }>("/api/notifications", {
        method: "PUT",
        body: JSON.stringify({ toggles: { [key]: enabled } })
      }),
    onSettled: () => qc.invalidateQueries({ queryKey: ["notifySettings"] })
  });
}

/** Сохранение SMTP-ключей (админ): пустой pass — «оставить сохранённый пароль». */
export function useSaveSmtp() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (cfg: { host: string; port: number; secure: boolean; user: string; pass: string; from: string; to: string }) =>
      integrationFetch<{ ok: boolean; configured: boolean }>("/api/notifications/smtp", { method: "PUT", body: JSON.stringify(cfg) }),
    onSettled: () => qc.invalidateQueries({ queryKey: ["notifySettings"] })
  });
}

/** Тестовая отправка (админ): честный результат — сбой соединения не выглядит сбоем приложения. */
export const useTestNotification = () =>
  useMutation({ mutationFn: () => integrationFetch<{ ok: boolean; message: string }>("/api/notifications/test", { method: "POST" }) });

/** Режим SMTP-дайджеста для администраторов (Волна 4, Шаг 17): off/daily/weekly. */
export function useSetDigestMode() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (mode: "off" | "daily" | "weekly") =>
      integrationFetch<{ ok: boolean }>("/api/notifications", { method: "PUT", body: JSON.stringify({ digest: { mode } }) }),
    onSettled: () => qc.invalidateQueries({ queryKey: ["notifySettings"] })
  });
}

/** Отправить дайджест сейчас (админ): честный {ok, message}; итог также в lastResult блока. */
export function useSendDigestNow() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (period: "daily" | "weekly") =>
      integrationFetch<{ ok: boolean; message: string }>("/api/notifications/digest", { method: "POST", body: JSON.stringify({ period }) }),
    onSettled: () => qc.invalidateQueries({ queryKey: ["notifySettings"] })
  });
}

/* ------------------------------------------------------------ Вход и пользователи (этап 18) */

/** Состояние входа (открытый маршрут /api/auth/status): mode «open» — API открыт (демо/e2e),
 *  «setup» — авторизация не настроена в production (fail-closed, этап 2): гейт показывает
 *  форму первого администратора; «pin» — миграция с PIN-установки, «users» — вход по логину/паролю;
 *  user — текущий вход. R4A: setupCodeRequired — создание первого администратора требует
 *  одноразовый код установки. */
export interface AuthStatus {
  mode: "open" | "setup" | "pin" | "users";
  unlocked: boolean;
  user: { login: string; role: "admin" | "manager" | "viewer"; email?: string | null; timezone?: string | null } | null;
  setupCodeRequired?: boolean;
}

/** Учётная запись без хэшей — так пользователь приходит с сервера. */
export interface PublicUser {
  id: string;
  login: string;
  role: "admin" | "manager" | "viewer";
  createdAt: number;
}

/** Ошибка «Требуется вход…» — сигнал, что сессии нет/истекла и нужен экран входа. */
export const isAuthError = (e: unknown): boolean => e instanceof Error && e.message.startsWith("Требуется вход");

/** JSON-запрос к /api/auth/*: same-origin fetch несёт куку сессии автоматически. */
async function authFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { headers: { "content-type": "application/json" }, ...init });
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const b = body as { message?: string; totpRequired?: boolean } | null;
    // totpRequired (этап 29): 401 «нужен код 2FA» — флаг пробрасывается на экран входа
    const err = new Error(b?.message ?? `Запрос к ${url} не удался (HTTP ${res.status})`) as Error & { totpRequired?: boolean };
    if (b?.totpRequired) err.totpRequired = true;
    throw err;
  }
  return body as T;
}

/** Состояние входа; опрашивается при старте — экран входа закрывает приложение. */
export const useAuthStatus = () => useQuery({ queryKey: qk.authStatus, queryFn: () => authFetch<AuthStatus>("/api/auth/status") });

/** Вход по логину и паролю (или по PIN в режиме миграции): 200 — кука сессии установлена. */
export function useLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ login, password, pin, code }: { login?: string; password?: string; pin?: string; code?: string }) =>
      authFetch<{ ok: boolean }>("/api/auth/login", { method: "POST", body: JSON.stringify({ login, password, pin, code }) }),
    onSuccess: () => void qc.invalidateQueries() // весь кэш: данные перечитываются уже под сессией
  });
}

/** Создание первого администратора (только пока пользователей нет; при миграции нужен старый PIN,
 *  R4A: на свежей установке — одноразовый код установки). */
export function useBootstrapAdmin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ login, password, password2, pin, setupCode }: { login: string; password: string; password2: string; pin?: string; setupCode?: string }) =>
      authFetch<{ ok: boolean }>("/api/auth/bootstrap", { method: "POST", body: JSON.stringify({ login, password, password2, pin, setupCode }) }),
    onSuccess: () => void qc.invalidateQueries()
  });
}

/** Список учётных записей (админ); в открытом режиме — пустой список. */
export const useUsers = () => useQuery({ queryKey: qk.users, queryFn: () => authFetch<{ users: PublicUser[] }>("/api/auth/users") });

/** Создание пользователя (админ). */
export function useCreateUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ login, password, password2, role }: { login: string; password: string; password2: string; role: string }) =>
      authFetch<PublicUser>("/api/auth/users", { method: "POST", body: JSON.stringify({ login, password, password2, role }) }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: qk.users })
  });
}

/** Смена роли и/или пароля пользователя (админ). */
export function usePatchUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...patch }: { id: string; role?: string; password?: string; password2?: string }) =>
      authFetch<PublicUser>(`/api/auth/users/${id}`, { method: "PATCH", body: JSON.stringify(patch) }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: qk.users })
  });
}

/** Удаление пользователя (админ); нельзя себя и последнего администратора. */
export function useDeleteUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => authFetch<{ ok: boolean }>(`/api/auth/users/${id}`, { method: "DELETE" }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: qk.users })
  });
}

/** Заблокировать: сессия удаляется на сервере, приложение закрывается экраном входа. */
export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => authFetch<{ ok: boolean }>("/api/auth/logout", { method: "POST" }),
    onSuccess: () => void qc.invalidateQueries()
  });
}

/* ------------------------------------------------------------ Почта (этап 21) */

/** Учётная запись почты, как её отдаёт сервер: пароль заменён маской passMask. */
export interface MailAccountView {
  id: string;
  name: string;
  imapHost: string;
  imapPort: number;
  imapSecure: boolean;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  user: string;
  from: string;
  folders: string[];
  passMask: string;
}

export interface MailAccountsState {
  accounts: MailAccountView[];
  pollIntervalSec: number;
  lastError: Record<string, { message: string; at: number }>;
}

export interface MailTestResult {
  ok: boolean;
  imap: { ok: boolean; message: string };
  smtp: { ok: boolean; message: string };
}

export interface MailPollResultView {
  accounts: number;
  fetched: number;
  leadsCreated: number;
  errors: Record<string, string>;
}

/** Входящие письма коллекции EMAILS (создание — только на сервере, клиент читает и правит статус/лида). */
export const useEmails = (options?: QueryObserverOptions) =>
  useQuery({ queryKey: qk.emails, queryFn: () => getApi().emails.list(), ...options });

export const useMailAccounts = () =>
  useQuery({ queryKey: ["mailAccounts"], queryFn: () => integrationFetch<MailAccountsState>("/api/mail/accounts") });

export function useCreateMailAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (account: Record<string, unknown>) =>
      integrationFetch<{ ok: boolean; account: MailAccountView }>("/api/mail/accounts", { method: "POST", body: JSON.stringify(account) }),
    onSettled: () => qc.invalidateQueries({ queryKey: ["mailAccounts"] })
  });
}

export function useUpdateMailAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Record<string, unknown> }) =>
      integrationFetch<{ ok: boolean; account: MailAccountView }>(`/api/mail/accounts/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(patch) }),
    onSettled: () => qc.invalidateQueries({ queryKey: ["mailAccounts"] })
  });
}

export function useDeleteMailAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      integrationFetch<{ ok: boolean }>(`/api/mail/accounts/${encodeURIComponent(id)}`, { method: "DELETE" }),
    onSettled: () => qc.invalidateQueries({ queryKey: ["mailAccounts"] })
  });
}

/** «Проверить соединение»: IMAP-вход + контрольное SMTP-письмо; сбои возвращаются в результате. */
export function useTestMailAccount() {
  return useMutation({
    mutationFn: (id: string) =>
      integrationFetch<MailTestResult>(`/api/mail/accounts/${encodeURIComponent(id)}/test`, { method: "POST" })
  });
}

export function useSaveMailSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: { pollIntervalSec: number }) =>
      integrationFetch<{ ok: boolean; pollIntervalSec: number }>("/api/mail/settings", { method: "PUT", body: JSON.stringify(patch) }),
    onSettled: () => void qc.invalidateQueries({ queryKey: ["mailAccounts"] })
  });
}

/** «Проверить почту сейчас»: тот же тик, что у планировщика, с немедленным результатом. */
export function useMailPoll() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => integrationFetch<MailPollResultView>("/api/mail/poll", { method: "POST" }),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: qk.emails });
      void qc.invalidateQueries({ queryKey: qk.leads });
    }
  });
}

export type MailAiAction = "summary" | "classify" | "draft";
export interface MailAiView {
  action: MailAiAction;
  text: string;
  source: "llm" | "scripted";
  note: string;
}

export function useMailAi() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action, tone }: { id: string; action: MailAiAction; tone?: string }) =>
      integrationFetch<MailAiView>(`/api/mail/${encodeURIComponent(id)}/ai`, { method: "POST", body: JSON.stringify({ action, ...(tone ? { tone } : {}) }) }),
    onSettled: (_data, _err, vars) => {
      if (vars.action === "classify") void qc.invalidateQueries({ queryKey: qk.emails });
    }
  });
}

/** Правка письма (статус, привязка лида) — через общий REST коллекции EMAILS. */
export function useUpdateEmail() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Record<string, unknown> }) =>
      getApi().emails.update(id, patch),
    onSettled: () => void qc.invalidateQueries({ queryKey: qk.emails })
  });
}

export function useMailReply() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, text }: { id: string; text: string }) =>
      integrationFetch<{ ok: boolean; to: string }>(`/api/mail/${encodeURIComponent(id)}/reply`, { method: "POST", body: JSON.stringify({ text }) }),
    onSettled: () => void qc.invalidateQueries({ queryKey: qk.emails })
  });
}

/* ------------------------------------------------------------ Telegram (этап 22) */

/** Бот Telegram, как его отдаёт сервер: токен и секрет вебхука заменены масками. */
export interface TgBotView {
  id: string;
  name: string;
  botUsername?: string;
  tokenMask: string;
  /** Волна 4 (Шаг 14): webhook-транспорт — адрес установлен через setWebhook; поле есть — опросник бот не опрашивает. */
  webhookUrl?: string;
  webhookSecretMask?: string;
  webhookSetAt?: number;
}

export interface TgBotsState {
  bots: TgBotView[];
  pollIntervalSec: number;
  transport: "long-polling" | "webhook";
  aiFlags: { summary: boolean; classify: boolean; draft: boolean };
  lastError: Record<string, { message: string; at: number }>;
}

export interface TgTestResult {
  ok: boolean;
  bot: { name: string; username: string | null; id: number } | null;
  message: string;
}

export interface TgPollResultView {
  bots: number;
  fetched: number;
  leadsCreated: number;
  errors: Record<string, string>;
}

/** Входящие сообщения Telegram коллекции TG_MESSAGES (создание — только на сервере, клиент читает и правит статус/лида). */
export const useTgMessages = (options?: QueryObserverOptions) =>
  useQuery({ queryKey: qk.tgMessages, queryFn: () => getApi().tgMessages.list(), ...options });

export const useTgBots = () =>
  useQuery({ queryKey: ["tgBots"], queryFn: () => integrationFetch<TgBotsState>("/api/telegram/bots") });

export function useCreateTgBot() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (bot: Record<string, unknown>) =>
      integrationFetch<{ ok: boolean; bot: TgBotView }>("/api/telegram/bots", { method: "POST", body: JSON.stringify(bot) }),
    onSettled: () => qc.invalidateQueries({ queryKey: ["tgBots"] })
  });
}

export function useUpdateTgBot() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Record<string, unknown> }) =>
      integrationFetch<{ ok: boolean; bot: TgBotView }>(`/api/telegram/bots/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(patch) }),
    onSettled: () => qc.invalidateQueries({ queryKey: ["tgBots"] })
  });
}

export function useDeleteTgBot() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      integrationFetch<{ ok: boolean }>(`/api/telegram/bots/${encodeURIComponent(id)}`, { method: "DELETE" }),
    onSettled: () => qc.invalidateQueries({ queryKey: ["tgBots"] })
  });
}

/** «Проверить соединение»: getMe бота; сбой возвращается в результате (честный итог). */
export function useTestTgBot() {
  return useMutation({
    mutationFn: (id: string) =>
      integrationFetch<TgTestResult>(`/api/telegram/bots/${encodeURIComponent(id)}/test`, { method: "POST" })
  });
}

/** Волна 4 (Шаг 14): установка/снятие webhook бота (setWebhook/deleteWebhook Bot API). */
export function useTgWebhook() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action, url }: { id: string; action: "set" | "delete"; url?: string }) =>
      integrationFetch<{ ok: boolean; mode: "webhook" | "long-polling"; hookPath?: string; bot: TgBotView }>(
        `/api/telegram/bots/${encodeURIComponent(id)}/webhook`,
        { method: "POST", body: JSON.stringify({ action, ...(url ? { url } : {}) }) }
      ),
    onSettled: () => void qc.invalidateQueries({ queryKey: ["tgBots"] })
  });
}

export function useSaveTgSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: { pollIntervalSec?: number; aiFlags?: { summary: boolean; classify: boolean; draft: boolean } }) =>
      integrationFetch<{ ok: boolean }>("/api/telegram/settings", { method: "PUT", body: JSON.stringify(patch) }),
    onSettled: () => void qc.invalidateQueries({ queryKey: ["tgBots"] })
  });
}

/** «Проверить Telegram сейчас»: тот же тик, что у планировщика, с немедленным результатом. */
export function useTgPoll() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => integrationFetch<TgPollResultView>("/api/telegram/poll", { method: "POST" }),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: qk.tgMessages });
      void qc.invalidateQueries({ queryKey: qk.leads });
    }
  });
}

export type TgAiAction = "summary" | "classify" | "draft";
export interface TgAiView {
  action: TgAiAction;
  text: string;
  source: "llm" | "scripted";
  note: string;
}

export function useTgAi() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action, tone }: { id: string; action: TgAiAction; tone?: string }) =>
      integrationFetch<TgAiView>(`/api/telegram/${encodeURIComponent(id)}/ai`, { method: "POST", body: JSON.stringify({ action, ...(tone ? { tone } : {}) }) }),
    onSettled: (_data, _err, vars) => {
      if (vars.action === "classify") void qc.invalidateQueries({ queryKey: qk.tgMessages });
    }
  });
}

/** Правка Telegram-сообщения (статус, привязка лида) — через общий REST коллекции TG_MESSAGES. */
export function useUpdateTgMessage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Record<string, unknown> }) =>
      getApi().tgMessages.update(id, patch),
    onSettled: () => void qc.invalidateQueries({ queryKey: qk.tgMessages })
  });
}

export function useTgReply() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, text, approve }: { id: string; text?: string; approve?: boolean }) =>
      integrationFetch<{ ok: boolean; to: string }>(`/api/telegram/${encodeURIComponent(id)}/reply`, { method: "POST", body: JSON.stringify({ ...(approve ? { approve: true } : { text }) }) }),
    onSettled: () => void qc.invalidateQueries({ queryKey: qk.tgMessages })
  });
}

/** Волна 2 (Шаг 6): исходящая отправка ответа в мессенджер из «Диалогов» (менеджер или ИИ;
 *  approve — одобрение черновика ИИ). Лента conversations обновляется после каждого вызова. */
export function useMessengerReply() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: { text?: string; source?: "human" | "ai"; approve?: boolean } }) =>
      integrationFetch<{
        ok: boolean;
        sent: boolean;
        heldForApproval?: boolean;
        detail: string | null;
        conversation: import("@/lib/schemas").Conversation;
      }>(`/api/messenger/conversations/${encodeURIComponent(id)}/reply`, { method: "POST", body: JSON.stringify(body) }),
    onSettled: () => void qc.invalidateQueries({ queryKey: qk.conversations })
  });
}

/* ------------------------------------------------------------ Шина событий (этап 23) */

/** Код события шины, как его отдаёт GET /api/events. */
export type EventCodeView = "lead.created" | "handoff.requested" | "email.received" | "telegram.received" | "task.due" | "ai.reply.ready" | "agent.error" | "sync.finished";

/** Запись колокольчика, как её отдаёт GET /api/events (roles отфильтрованы ролью сессии). */
export interface EventNotificationView {
  id: string;
  text: string;
  time: string | null;
  type: string | null;
  read: boolean;
}

/** Состояние центра уведомлений и подписок шины (этап 23). */
export interface EventsCenterState {
  role: "admin" | "manager" | "viewer";
  notifications: EventNotificationView[];
  unread: number;
  codes: Array<{ code: EventCodeView; title: string; minRole: "admin" | "manager" | "viewer"; bell: boolean; webhook: boolean }>;
  webhooks: { enabled: boolean; urls: string[]; secretMasked: string | null; lastError: { message: string; at: number } | null };
}

/** Колокольчик + подписки шины: список событий по роли сессии и тумблеры доставки. */
export const useEventsCenter = () =>
  useQuery({ queryKey: ["eventsCenter"], queryFn: () => integrationFetch<EventsCenterState>("/api/events") });

/** Отметить все видимые записи прочитанными (любая роль). */
export function useMarkAllEventsRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => integrationFetch<{ ok: boolean }>("/api/events", { method: "PUT", body: JSON.stringify({ action: "mark-all-read" }) }),
    onSettled: () => void qc.invalidateQueries({ queryKey: ["eventsCenter"] })
  });
}

/** Тумблер доставки события (bell/webhook) — менеджер и выше. */
export function useSetEventToggle() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ code, channels }: { code: EventCodeView; channels: { bell?: boolean; webhook?: boolean } }) =>
      integrationFetch<{ ok: boolean }>("/api/events", { method: "PUT", body: JSON.stringify({ code, channels }) }),
    onSettled: () => void qc.invalidateQueries({ queryKey: ["eventsCenter"] })
  });
}

/** Webhook-приёмники (до 3 URL) и секрет HMAC-подписи — только админ (Волна 6, Шаг 22). */
export function useSaveWebhooks() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { enabled: boolean; urls: string[]; secret?: string; clearSecret?: boolean }) =>
      integrationFetch<{ ok: boolean; webhooks: { enabled: boolean; urls: string[]; secretMasked?: string | null } }>("/api/events", { method: "PUT", body: JSON.stringify({ webhooks: payload }) }),
    onSettled: () => void qc.invalidateQueries({ queryKey: ["eventsCenter"] })
  });
}

/* ------------------------------------------------------------ Календарь CalDAV (этап 24) */

/** Аккаунт CalDAV, как его отдаёт GET /api/calendar/accounts (пароль — только маска). */
export interface CalDavAccountView {
  id: string;
  name: string;
  url: string;
  user: string;
  passMask: string;
  autoSync: boolean;
}

export interface CalendarSettingsState {
  accounts: CalDavAccountView[];
  lastSync: Record<string, { pushed: number; pulled: number; updated: number; skipped: number; at: number }>;
  lastError: Record<string, { message: string; at: number }>;
}

/** CalDAV-аккаунты и итоги/ошибки синхронизации (Настройки → Календарь). */
export const useCalendarAccounts = () =>
  useQuery({ queryKey: ["calendarAccounts"], queryFn: () => integrationFetch<CalendarSettingsState>("/api/calendar/accounts") });

/** Добавить CalDAV-аккаунт (админ); пароль уходит на сервер и больше не возвращается. */
export function useAddCalendarAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { name: string; url: string; user: string; pass: string; autoSync: boolean }) =>
      integrationFetch<{ ok: boolean; account: CalDavAccountView }>("/api/calendar/accounts", { method: "POST", body: JSON.stringify(payload) }),
    onSettled: () => void qc.invalidateQueries({ queryKey: ["calendarAccounts"] })
  });
}

/** Править CalDAV-аккаунт (админ; пустой pass = оставить сохранённый). */
export function useUpdateCalendarAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Record<string, unknown> }) =>
      integrationFetch<{ ok: boolean }>(`/api/calendar/accounts/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(patch) }),
    onSettled: () => void qc.invalidateQueries({ queryKey: ["calendarAccounts"] })
  });
}

/** Удалить CalDAV-аккаунт (админ). */
export function useDeleteCalendarAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id }: { id: string }) =>
      integrationFetch<null>(`/api/calendar/accounts/${encodeURIComponent(id)}`, { method: "DELETE" }),
    onSettled: () => void qc.invalidateQueries({ queryKey: ["calendarAccounts"] })
  });
}

/** Проверить связь (probe=true) или запустить синхронизацию аккаунта (админ). */
export function useCalendarSync() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, probe }: { id: string; probe: boolean }) =>
      integrationFetch<{ ok: boolean; message?: string; pushed?: number; pulled?: number; updated?: number; skipped?: number }>("/api/calendar/sync", { method: "POST", body: JSON.stringify({ id, probe }) }),
    onSettled: () => void qc.invalidateQueries({ queryKey: ["calendarAccounts"] })
  });
}

/* ------------------------------------------------------------ Отчёты (этап 25) */

/** Состояние периодических отчётов (Аналитика → «Отчёт на email»). */
export const useReportsSettings = () =>
  useQuery({ queryKey: ["reports"], queryFn: () => integrationFetch<{ intervalHours: number; lastSentAt: number | null; lastError: { message: string; at: number } | null }>("/api/reports/settings") });

/* ------------------------------------------------------------ CSAT (Волна 3, Шаг 9) */

export interface CsatStatsResponse {
  requests: number;
  rated: number;
  avgScore: number | null;
  positivePercent: number | null;
  groups: Array<{ label: string; requests: number; rated: number; avgScore: number | null; positivePercent: number | null }>;
}

/** Статистика «Качество обслуживания (CSAT)» (Аналитика → карточка «CSAT»). */
export const useCsatStats = () =>
  useQuery({ queryKey: ["csat-stats"], queryFn: () => integrationFetch<CsatStatsResponse>("/api/analytics/csat") });

/** «Эффективность ИИ» (Аналитика, Волна 4, Шаг 16): FRT, передачи человеку, конверсия в запись, CSAT. */
export const useAiAnalytics = (days: AiPeriodDays) =>
  useQuery({
    queryKey: ["ai-analytics", days],
    queryFn: () => integrationFetch<AiEffectiveness>(`/api/analytics/ai?days=${days === 0 ? "all" : days}`)
  });

/** Записи журнала аудита действий (Настройки → Безопасность; только admin, только чтение).
 *  Волна 4 (Шаг 17): фильтры диапазона дат (с/по) и постраничная выдача (page/pageSize). */
export function useAuditLog(params: { action: string; actor: string; from: string; to: string; page: number; pageSize: number }) {
  const qs = new URLSearchParams({
    action: params.action,
    actor: params.actor,
    ...(params.from ? { from: params.from } : {}),
    ...(params.to ? { to: params.to } : {}),
    page: String(params.page),
    pageSize: String(params.pageSize)
  });
  return useQuery({
    queryKey: ["audit-log", params.action, params.actor, params.from, params.to, params.page, params.pageSize],
    queryFn: () =>
      integrationFetch<{
        entries: Array<{ id: string; ts: number; actorUserId: string | null; actorLogin: string | null; actorName: string | null; action: string; targetType: string; targetId: string | null; summary: string; ip: string | null }>;
        total: number;
        page: number;
        pageSize: number;
        actions: Array<{ id: string; title: string }>;
      }>(`/api/audit-log?${qs.toString()}`)
  });
}

/** Повторный запрос оценки CSAT (Волна 4, Шаг 17): честные {ok, message}; 409/429 — текст ошибки. */
export function useResendCsat() {
  return useMutation({
    mutationFn: (input: { source: "chat"; conversationId: string } | { source: "telegram"; tgMessageId: string }) =>
      integrationFetch<{ ok: boolean; message: string }>("/api/csat/resend", { method: "POST", body: JSON.stringify(input) })
  });
}

/** Волна 5 (Шаг 19): ручная «Отправить в CRM» из карточки диалога/лида (manager+). */
export function useCrmSync() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { conversationId?: string; leadId?: string }) =>
      integrationFetch<{ ok: boolean; created: boolean; externalId?: string; externalUrl?: string; detail: string }>("/api/crm/sync", {
        method: "POST",
        body: JSON.stringify(input)
      }),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: qk.conversations });
      void qc.invalidateQueries({ queryKey: qk.leads });
    }
  });
}

/** Внутренняя заметка к диалогу (Волна 4, Шаг 17): @упоминания коллег → адресные уведомления. */
export function useAddConversationNote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; text: string }) =>
      integrationFetch<{ ok: boolean; note: { id: string; text: string; authorLogin: string; at: number; mentions: string[] }; mentioned: string[]; skipped: string[] }>(
        `/api/conversations/${encodeURIComponent(input.id)}/notes`,
        { method: "POST", body: JSON.stringify({ text: input.text }) }
      ),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: qk.conversations });
      void qc.invalidateQueries({ queryKey: qk.notifications });
    }
  });
}

/** Задать интервал периодической отправки (0 — выключено). */
export function useSetReportInterval() {  const qc = useQueryClient();
  return useMutation({
    mutationFn: (intervalHours: number) => integrationFetch<{ ok: boolean }>("/api/reports/settings", { method: "PUT", body: JSON.stringify({ intervalHours }) }),
    onSettled: () => void qc.invalidateQueries({ queryKey: ["reports"] })
  });
}

/** «Отправить сейчас» (админ): честный {ok, message}, ошибка остаётся в lastError блока. */
export function useSendReportNow() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => integrationFetch<{ ok: boolean; message: string }>("/api/reports/settings", { method: "POST" }),
    onSettled: () => void qc.invalidateQueries({ queryKey: ["reports"] })
  });
}

/* ---------------------------------------------------------- AI-саммари документов (этап 26) */

/**
 * «Сделать AI-саммари» (этап 26): POST /api/ai/doc-summary {docId} — сервер извлекает текст
 * вложения (текстовые файлы; бинарные — честная пометка «текст не извлечён»), вызывает LLM
 * (scope "doc"; без провайдера — scripted-fallback «демо-ответ») и пишет summary/summarySource
 * в документ; саммари индексируется поиском. Ответ: {ok, summary, source, note}.
 */
export function useDocSummary() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (docId: string) =>
      integrationFetch<{ ok: boolean; summary: string | null; source: string; note: string }>("/api/ai/doc-summary", { method: "POST", body: JSON.stringify({ docId }) }),
    onSettled: () => void qc.invalidateQueries({ queryKey: qk.documents })
  });
}

/* -------------------------------------------------------------- автоматизации (этап 27) */

/** Правила «триггер → условие → действие» (этап 27); журнал срабатываний — в записи правила. */
export function useWorkflows() {
  return useQuery({ queryKey: qk.workflows, queryFn: () => getApi().workflows.list() });
}

/** Создание правила (конструктор вкладки «Автоматизации»). */
export function useCreateWorkflow() {
  const qc = useQueryClient();
  return useMutation({
    // Форма не знает про id/runs — дополняем здесь: id wf-<uuid>, журнал пустой
    mutationFn: (draft: Omit<WorkflowRule, "id" | "runs" | "lastRunAt">) =>
      getApi().workflows.create({ ...draft, id: `wf-${crypto.randomUUID().slice(0, 8)}`, runs: [] } as WorkflowRule),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.workflows })
  });
}

/** Переключение/правка правила (enabled и поля). */
export function useUpdateWorkflow() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<WorkflowRule> }) => getApi().workflows.update(id, patch),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.workflows })
  });
}

/** Удаление правила. */
export function useDeleteWorkflow() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => getApi().workflows.remove(id),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.workflows })
  });
}

/* -------------------------------------------------------------- биллинг (этап 31) */

/** Состояние реквизитов (только маска — номер карты не покидает сервер). */
export interface BillingSettings {
  configured: boolean;
  cardMask: string;
  cardHolder: string;
  publicBaseUrl: string;
  updatedAt: number | null;
}

export function useBillingSettings() {
  return useQuery({ queryKey: qk.billingSettings, queryFn: () => integrationFetch<BillingSettings>("/api/billing/settings") });
}

/** Сохранение реквизитов (админ): номер проверяется алгоритмом Луна на сервере. */
export function useSaveBillingSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { cardNumber: string; cardHolder?: string; publicBaseUrl?: string }) =>
      integrationFetch<{ ok: true; cardMask: string; updatedAt: number }>("/api/billing/settings", { method: "PUT", body: JSON.stringify(body) }),
    onSettled: () => void qc.invalidateQueries({ queryKey: qk.billingSettings })
  });
}

/** Список счетов (новые сверху). */
export function useInvoices() {
  return useQuery({ queryKey: qk.invoices, queryFn: () => getApi().invoices.list() });
}

/** Выставить счёт: маршрут /api/billing/invoices (менеджер и выше) — номер и история ставит сервер. */
export function useCreateInvoice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { amountRub: number; purpose: string; leadId?: string }) =>
      integrationFetch<unknown>("/api/billing/invoices", { method: "POST", body: JSON.stringify(body) }),
    onSettled: () => void qc.invalidateQueries({ queryKey: qk.invoices })
  });
}

/** Подтвердить оплату или отменить счёт (менеджер и выше). */
export function useUpdateInvoice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: "paid" | "cancelled" }) =>
      integrationFetch<unknown>(`/api/billing/invoices/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ status }) }),
    onSettled: () => void qc.invalidateQueries({ queryKey: qk.invoices })
  });
}

/* --------------------------------------- онлайн-оплата ЮKassa (Волна 4, Шаг 15) */

/** Подключение онлайн-оплаты: только маски — secretKey не покидает сервер. */
export interface BillingPaymentsView {
  configured: boolean;
  enabled: boolean;
  provider: "yookassa" | null;
  shopId: string;
  secretKeyMask: string;
  webhookPath: string;
  lastError: { at: number; message: string } | null;
}

export function useBillingPayments() {
  return useQuery({ queryKey: qk.billingPayments, queryFn: () => integrationFetch<BillingPaymentsView>("/api/billing/payments") });
}

/** Сохранение/выключение-включение реквизитов ЮKassa (админ); ответ — свежее состояние с масками. */
export function useSaveBillingPayments() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { shopId?: string; secretKey?: string; enabled?: boolean }) =>
      integrationFetch<{ ok: true } & BillingPaymentsView>("/api/billing/payments", { method: "PUT", body: JSON.stringify(body) }),
    onSuccess: (res) => qc.setQueryData(qk.billingPayments, res)
  });
}

/** «Проверить связь»: настоящий запрос GET /v3/payments?limit=1 — без побочных эффектов. */
export function useTestBillingPayments() {
  return useMutation({
    mutationFn: () => integrationFetch<{ ok: boolean; shopId: string; message: string }>("/api/billing/payments/test", { method: "POST" })
  });
}

/* --------------------------------------------------- профиль учётной записи (Шаг 15) */

/** Сохранение своего профиля: email, часовой пояс и смена пароля (текущий подтверждается). */
export function useSaveProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { email?: string; timezone?: string; currentPassword?: string; newPassword?: string; newPassword2?: string }) =>
      authFetch<{ login: string; role: string; email: string | null; timezone: string | null; passwordChanged: boolean; profileChanged: boolean }>("/api/auth/profile", { method: "PATCH", body: JSON.stringify(body) }),
    onSettled: () => void qc.invalidateQueries({ queryKey: qk.authStatus })
  });
}

/** Ручной прогон правила (POST /api/workflows/test-run): действие на демо/переданном контексте. */
export function useTestWorkflow() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ruleId: string) => integrationFetch<{ ok: boolean; result: string }>("/api/workflows/test-run", { method: "POST", body: JSON.stringify({ ruleId }) }),
    onSettled: () => void qc.invalidateQueries({ queryKey: qk.workflows })
  });
}

/* -------------------------------------------------------------- открытый API (этап 28) */

/** API-ключ в UI: без хэша, с префиксом и владельцем. */
export interface ApiKeyView {
  id: string;
  name: string;
  prefix: string;
  ownerLogin: string;
  ownerRole: "admin" | "manager" | "viewer";
  createdAt: number;
  lastUsedAt?: number;
  enabled: boolean;
}

/** Запись аудита вызова /api/v1. */
export interface ApiAuditEntry {
  time: number;
  keyPrefix: string;
  route: string;
  method: string;
  status: number;
}

/** Список API-ключей (admin). */
export function useApiKeys() {
  return useQuery({
    queryKey: ["apiKeys"],
    queryFn: () => integrationFetch<{ items: ApiKeyView[] }>("/api/api-keys")
  });
}

/** Создание ключа: полный секрет приходит ровно один раз (хранится только sha256-хэш). */
export function useCreateApiKey() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (name: string) =>
      integrationFetch<{ ok: boolean; secret: string }>("/api/api-keys", { method: "POST", body: JSON.stringify({ name }) }),
    onSettled: () => void qc.invalidateQueries({ queryKey: ["apiKeys"] })
  });
}

/** Включение/выключение ключа. */
export function useToggleApiKey() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) =>
      integrationFetch<{ ok: boolean }>(`/api/api-keys/${id}`, { method: "PATCH", body: JSON.stringify({ enabled }) }),
    onSettled: () => void qc.invalidateQueries({ queryKey: ["apiKeys"] })
  });
}

/** Удаление ключа (хэш стирается, ключ перестаёт работать сразу). */
export function useDeleteApiKey() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => integrationFetch<{ ok: boolean }>(`/api/api-keys/${id}`, { method: "DELETE" }),
    onSettled: () => void qc.invalidateQueries({ queryKey: ["apiKeys"] })
  });
}

/** Журнал аудита вызовов /api/v1 (admin). */
export function useApiAudit() {
  return useQuery({
    queryKey: ["apiAudit"],
    queryFn: () => integrationFetch<{ items: ApiAuditEntry[] }>("/api/api-keys/audit"),
    refetchInterval: 15_000
  });
}

/* --------------------------------------------------- вебхуки и выгрузка (этап 34) */

/** Входящий вебхук (этап 34) — безопасный вид: без секрета, только маска. */
export interface HookView {
  id: string;
  name: string;
  enabled?: boolean;
  createdAt: number;
  lastReceivedAt?: number;
  lastStatus?: number;
  lastError?: { message: string; at: number } | null;
  secretMasked: string;
}

export interface OutboundView {
  configured: boolean;
  url?: string;
  secretMasked?: string | null;
  intervalHours: 0 | 24 | 168;
  lastSentAt?: number | null;
  lastCount?: number | null;
  lastError?: { message: string; at: number } | null;
}

/** Список входящих вебхуков (секреты масками; полный показывается один раз при создании). */
export function useInboundHooks() {
  return useQuery({ queryKey: ["inboundHooks"], queryFn: () => integrationFetch<{ hooks: HookView[] }>("/api/hooks") });
}

/** Создание вебхука: полный секрет в ответе ровно один раз. */
export function useCreateHook() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => integrationFetch<HookView & { secret: string }>("/api/hooks", { method: "POST", body: JSON.stringify({ name }) }),
    onSettled: () => void qc.invalidateQueries({ queryKey: ["inboundHooks"] })
  });
}

/** Переименование и тумблер «включён». */
export function useUpdateHook() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, name, enabled }: { id: string; name?: string; enabled?: boolean }) =>
      integrationFetch<HookView>(`/api/hooks/${id}`, { method: "PATCH", body: JSON.stringify({ ...(name !== undefined ? { name } : {}), ...(enabled !== undefined ? { enabled } : {}) }) }),
    onSettled: () => void qc.invalidateQueries({ queryKey: ["inboundHooks"] })
  });
}

export function useDeleteHook() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => integrationFetch<{ ok: boolean }>(`/api/hooks/${id}`, { method: "DELETE" }),
    onSettled: () => void qc.invalidateQueries({ queryKey: ["inboundHooks"] })
  });
}

/** Состояние выгрузки лидов наружу. */
export function useOutboundExport() {
  return useQuery({ queryKey: ["outbound"], queryFn: () => integrationFetch<OutboundView>("/api/outbound") });
}

/** Сохранить приёмник (URL, секрет, интервал). */
export function useSaveOutbound() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: { url?: string; secret?: string; intervalHours?: 0 | 24 | 168; clearSecret?: boolean }) =>
      integrationFetch<{ ok: boolean }>("/api/outbound", { method: "PUT", body: JSON.stringify(patch) }),
    onSettled: () => void qc.invalidateQueries({ queryKey: ["outbound"] })
  });
}

/** Выгрузить сейчас. */
export function useSendOutbound() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => integrationFetch<{ ok: boolean; message: string }>("/api/outbound", { method: "POST", body: JSON.stringify({ action: "send" }) }),
    onSettled: () => void qc.invalidateQueries({ queryKey: ["outbound"] })
  });
}

/* --------------------------------------------------- голос и мультимодальность (этап 30) */

/** Распознать голос (STT): аудио в base64 → текст; провайдер — z.ai, без него честная ошибка. */
export function useTranscribe() {
  return useMutation({
    mutationFn: ({ audioBase64, mime }: { audioBase64: string; mime?: string }) =>
      integrationFetch<{ ok: boolean; text: string }>("/api/ai/transcribe", { method: "POST", body: JSON.stringify({ audioBase64, mime }) }),
  });
}

/* --------------------------------------------------- безопасность и эксплуатация (этап 29) */

/** Живая сессия пользователя: момент входа; текущая — помечена. */
export interface SessionView {
  createdAt: number;
  current: boolean;
}

/** Список своих живых сессий (этап 29). */
export function useSessions() {
  return useQuery({
    queryKey: ["sessions"],
    queryFn: () => integrationFetch<{ items: SessionView[]; current: number | null }>("/api/auth/sessions")
  });
}

/** Выйти со всех устройств: по умолчанию — кроме текущей; all — включая её. */
export function useKillSessions() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (all: boolean) =>
      integrationFetch<{ ok: boolean; killed: number }>("/api/auth/sessions", { method: "DELETE", body: JSON.stringify({ all }) }),
    onSettled: () => void qc.invalidateQueries({ queryKey: ["sessions"] })
  });
}

/** Статус 2FA своей учётной записи (GET /api/auth/totp); R4A: hasBackupCodes — есть непогашенные резервные коды. */
export function useTotpStatus() {
  return useQuery({
    queryKey: ["totpStatus"],
    queryFn: () => integrationFetch<{ enabled: boolean; hasSecret?: boolean; hasBackupCodes?: boolean }>("/api/auth/totp")
  });
}

/** 2FA: setup → {secret, otpauthUrl}; enable → {enabled, codes} (R4A: резервные коды, показываются
 *  один раз); disable → {enabled}; regenerate {password} → {enabled, codes} (R4A: перевыпуск). */
export function useTotpAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (args: { action: "setup" | "enable" | "disable" | "regenerate"; code?: string; password?: string }) =>
      integrationFetch<{ ok: boolean; secret?: string; otpauthUrl?: string; enabled?: boolean; codes?: string[] }>("/api/auth/totp", {
        method: "POST",
        body: JSON.stringify(args)
      }),
    onSettled: () => void qc.invalidateQueries({ queryKey: ["totpStatus"] })
  });
}

/** Копия снимка и список копий (этап 29). */
export interface BackupView {
  file: string;
  time: number;
  sizeBytes: number;
}

export function useBackups() {
  return useQuery({
    queryKey: ["backups"],
    queryFn: () =>
      integrationFetch<{ items: BackupView[]; intervalMs: number; keep: number; lastBackupTime: number; lastError?: string }>("/api/backups")
  });
}

export function useCreateBackup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => integrationFetch<{ ok: boolean; file: string }>("/api/backups", { method: "POST" }),
    onSettled: () => void qc.invalidateQueries({ queryKey: ["backups"] })
  });
}

export function useRestoreBackup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (file: string) => integrationFetch<{ ok: boolean }>("/api/backups/restore", { method: "POST", body: JSON.stringify({ file }) }),
    onSettled: () => {
      // Восстановление подменило снимок — инвалидируем все известные коллекции
      for (const key of Object.values(qk)) void qc.invalidateQueries({ queryKey: key });
      void qc.invalidateQueries({ queryKey: ["backups"] });
    }
  });
}

/* ----------------------- ИИ-провайдер (R5, пункт 1.4) ----------------------- */

/** Статус ИИ-провайдера: настроен ли, провайдер, модель и маска ключа (ключ не возвращается). */
export function useAiStatus() {
  return useQuery({
    queryKey: qk.aiConfig,
    queryFn: () =>
      integrationFetch<{
        configured: boolean;
        provider: string | null;
        model: string | null;
        baseUrl: string | null;
        apiKeyMask: string | null;
        /** Промпт 2.1: шлюз воркспейса (профили с масками ключей, fallback, лимиты). */
        gateway: AiGatewayView | null;
        /** Расход за текущие сутки (квоты воркспейса). */
        usageToday: { date: string; requests: number; promptTokens: number; completionTokens: number; totalTokens: number };
      }>("/api/ai/status")
  });
}

/** Сохранение конфигурации ИИ-провайдера (admin): пустой apiKey — оставить прежний ключ. */
export function useSaveAiConfig() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { provider: "zai" | "openai"; baseUrl?: string; model?: string; apiKey?: string }) =>
      integrationFetch<{ configured: boolean; provider: string; model: string | null; apiKeyMask: string | null }>("/api/ai/config", {
        method: "PUT",
        body: JSON.stringify(body)
      }),
    onSettled: () => void qc.invalidateQueries({ queryKey: qk.aiConfig })
  });
}

/** Представление профиля шлюза в браузере (ключ — только маской). */
export interface AiGatewayProfileView {
  id: string;
  name: string;
  protocol: "openai-compatible" | "anthropic" | "yandex-gpt" | "zai";
  baseUrl: string | null;
  model: string | null;
  jurisdiction: "ru" | "cn" | "us-eu" | "local";
  apiKeyMask: string | null;
  piiScrubbing: boolean;
  piiScrubbingExplicit: boolean | null;
  /** Волна 3 (Шаг 12): тумблер «Поддержка изображений (Vision)» на профиле провайдера. */
  visionSupport: boolean;
  yandexFolderId: string | null;
}

/** Представление шлюза воркспейса в браузере (Промпт 2.1). */
export interface AiGatewayView {
  providers: AiGatewayProfileView[];
  primaryId: string | null;
  fallbackId: string | null;
  timeoutMs: number;
  maxRequestsPerDay: number;
  maxTokensPerDay: number;
}

/** Сохранение шлюза воркспейса (admin): пустой apiKey профиля — оставить прежний ключ. */
export function useSaveAiGateway() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (gateway: {
      providers: Array<Partial<AiGatewayProfileView> & { name: string; protocol: AiGatewayProfileView["protocol"] } & ({ apiKey?: string } | { apiKey?: string })>;
      primaryId?: string;
      fallbackId?: string;
      timeoutMs?: number;
      maxRequestsPerDay?: number;
      maxTokensPerDay?: number;
    }) =>
      integrationFetch<{ configured: boolean; gateway: AiGatewayView | null }>("/api/ai/config", {
        method: "PUT",
        body: JSON.stringify({ gateway })
      }),
    onSettled: () => void qc.invalidateQueries({ queryKey: qk.aiConfig })
  });
}

/** Запись трассировки вызовов ИИ (admin, Промпт 2.1): метаданные вызовов без текстов сообщений. */
export interface AiTraceView {
  id: string;
  ts: number;
  agentId: string | null;
  conversationId: string | null;
  provider: string | null;
  model: string | null;
  fallback: boolean;
  sourceIds: string[];
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  latencyMs: number;
  status: "success" | "error" | "quota_exceeded";
  error?: string;
}

export function useAiTraces() {
  return useQuery({
    queryKey: ["ai-traces"] as const,
    queryFn: () =>
      integrationFetch<{ traces: AiTraceView[]; usageToday: { date: string; requests: number; promptTokens: number; completionTokens: number; totalTokens: number }; limits: { maxRequestsPerDay: number; maxTokensPerDay: number } }>(
        "/api/ai/traces"
      )
  });
}

/** «Проверить связь»: реальный минимальный вызов LLM на сервере, без перезапуска приложения. */
export function useAiCheck() {
  return useMutation({
    mutationFn: () => integrationFetch<{ ok: boolean; provider?: string; model?: string | null; detail?: string; message?: string }>("/api/ai/check", { method: "POST" })
  });
}

/** «Скачать полную копию» (admin, R5 пункт 1.5): свежая копия файлом (снимок + зашифрованный
    secrets.json); ответ бинарный — fetch + Blob + ссылка download, а не authFetch(JSON). */
export function useDownloadFullCopy() {
  return useMutation({
    mutationFn: async (): Promise<string> => {
      const res = await fetch("/api/backups/download", { headers: { "content-type": "application/json" } });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { message?: string } | null;
        throw new Error(body?.message ?? `Запрос не удался (HTTP ${res.status})`);
      }
      const name = res.headers.get("content-disposition")?.match(/filename="([^"]+)"/)?.[1] ?? "aiws-full-copy.json";
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      return name;
    }
  });
}
