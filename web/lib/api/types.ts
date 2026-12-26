import type { ActivityPoint, ChainTemplate, Channel, CollectionName, CompanyProfile, Funnel, Integration, ItemOf, KnowledgeSource, Lead, QuizQuestion, Stage, SupplyOffer, SupplyRequest } from "@/lib/schemas";

/**
 * Public HTTP API error codes. Domain decision codes (for example subscription_inactive)
 * are deliberately not included: they are typed business results, not transport errors.
 */
export type ApiErrorCode =
  | "validation" | "validation_error"
  | "authentication_required" | "unauthorized" | "session_expired"
  | "not_found" | "tenant_not_found" | "incident_not_found"
  | "duplicate" | "conflict" | "first_workspace_conflict" | "incident_event_conflict"
  | "incident_key_conflict" | "tenant_not_pending" | "tenant_registration_conflict"
  | "forbidden" | "active_tenant_admin_required" | "tenant_context_required"
  | "platform_operator_required" | "tenant_admin_required"
  | "invalid_import" | "rate_limit"
  | "unavailable" | "session_unavailable" | "platform_authorization_unconfigured"
  | "platform_authorization_unavailable" | "internal_error";

/** Ошибка слоя данных: код + сообщение на русском (показывается пользователю в состоянии «ошибка»). */
export class ApiError extends Error {
  readonly code: ApiErrorCode;
  /** Машиночитаемая причина для клиента (Промпт 2.2): например "ai_not_configured". */
  readonly detail?: string;
  /** Retry-After parsed from the HTTP response, in milliseconds; never triggers an automatic retry. */
  readonly retryAfterMs?: number;
  constructor(code: ApiErrorCode, message: string, detail?: string, retryAfterMs?: number) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.detail = detail;
    this.retryAfterMs = retryAfterMs;
  }
}

/** Репозиторий коллекции. Реализации: REST-маршруты `app/api/*` (этап 4, основной) и localStorage (офлайн-вариант и тесты) — интерфейс общий.
 *  COMPANY_PROFILE — одиночная запись (объект), доступна через `api.companyProfile`, а не репозиторий. */
export interface Repository<K extends Exclude<CollectionName, "COMPANY_PROFILE">> {
  list(): Promise<ItemOf<K>[]>;
  get(id: string): Promise<ItemOf<K> | undefined>;
  create(item: ItemOf<K>): Promise<ItemOf<K>>;
  update(id: string, patch: Partial<ItemOf<K>>): Promise<ItemOf<K>>;
  remove(id: string): Promise<void>;
}

export interface ImportResult {
  imported: CollectionName[];
  /** Сколько записей пропущено как некорректные. */
  dropped: number;
}

/** Репозиторий лидов: дополнительно пакетное создание (импорт файла — одна запись в хранилище вместо сотен). */
export interface LeadRepository extends Repository<"LEADS"> {
  createMany(items: Lead[]): Promise<Lead[]>;
}

/** Репозиторий курсов: дополнительно завершение курса выдачей сертификата (db.js completeCourse). */
export interface CourseRepository extends Repository<"COURSES"> {
  complete(courseId: string, info: { name: string; score: number }): Promise<ItemOf<"CERTIFICATES">>;
}

/** Демо-тесты курсов: вопросы по курсам и проходной балл (data.js QUIZZES/QUIZ_PASS). */
export interface QuizBundle {
  pass: number;
  quizzes: Record<string, QuizQuestion[]>;
}

export interface Api {
  leads: LeadRepository;
  conversations: Repository<"CONVERSATIONS">;
  documents: Repository<"DOCUMENTS">;
  onboarding: Repository<"ONBOARDING">;
  tasks: Repository<"TASKS">;
  calendarEvents: Repository<"CALENDAR_EVENTS">;
  notifications: Repository<"NOTIFICATIONS">;
  agents: Repository<"AGENTS">;
  courses: CourseRepository;
  certificates: Repository<"CERTIFICATES">;
  /** Входящие письма почтовых каналов (этап 21): создание — только на сервере (загрузчик IMAP), клиенту доступен список и правка статуса/лида. */
  emails: Repository<"EMAILS">;
  /** Правила автоматизаций «триггер → условие → действие» (этап 27); журнал срабатываний — в записи правила. */
  workflows: Repository<"WORKFLOWS">;
  /** Счета биллинга (этап 31): та же репозиторная механика поверх снимка. */
  invoices: Repository<"INVOICES">;
  /** Входящие сообщения Telegram-канала (этап 22): создание — только на сервере (загрузчик Bot API), клиенту доступен список и правка статуса/лида. */
  tgMessages: Repository<"TG_MESSAGES">;
  companyProfile: {
    get(): Promise<CompanyProfile>;
    update(patch: Partial<CompanyProfile>): Promise<CompanyProfile>;
  };
  reference: {
    channels(): Promise<Channel[]>;
    stages(): Promise<Stage[]>;
    funnels(): Promise<Funnel[]>;
    activity(): Promise<ActivityPoint[]>;
    quizzes(): Promise<QuizBundle>;
    knowledgeSources(): Promise<KnowledgeSource[]>;
    chainTemplates(): Promise<ChainTemplate[]>;
    supplyRequests(): Promise<SupplyRequest[]>;
    supplyOffers(): Promise<SupplyOffer[]>;
    integrations(): Promise<Integration[]>;
  };
  data: {
    /** Снимок в формате прототипа (`version: 1` + коллекции): файлы обмениваются между версиями. */
    exportJSON(): Promise<string>;
    importJSON(text: string): Promise<ImportResult>;
    /** Полная очистка (этап 31): чистый старт с пустыми разделами. */
    reset(): Promise<void>;
    /** Демо-режим (этап 31): явная загрузка демонстрационных данных (флаг demoMode в профиле компании). */
    loadDemo(): Promise<void>;
  };
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}
