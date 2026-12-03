import { nowStamp } from "@/lib/clock";
import { CHAIN_TEMPLATES, CHANNELS, FUNNELS, INTEGRATIONS, QUIZZES, QUIZ_PASS, STAGES } from "@/lib/mock-data/reference";
import { SEED_DATA } from "@/lib/mock-data/seed";
import { certificateSchema, COLLECTION_NAMES, COLLECTION_SCHEMAS, companyProfileSchema, parseCollection, type Certificate, type CollectionName, type CompanyProfile, type DbSnapshot, type ItemOf } from "@/lib/schemas";
import { ApiError, type Api, type ImportResult, type Repository, type StorageLike } from "@/lib/api/types";

/** Ключ и формат совпадают с прототипом (`aiws-db-v2`, `version: 1`): данные переносятся экспортом/импортом JSON. */
export const STORAGE_KEY = "aiws-db-v2";
export const SNAPSHOT_VERSION = 1;
/** Флаг имитации сбоя сервиса: `localStorage["aiws-mock-fail"] = "1"` → все запросы падают (для проверки состояния «ошибка»). */
export const FAIL_FLAG_KEY = "aiws-mock-fail";
/** Переопределение задержки имитации сети, мс: `localStorage["aiws-mock-latency"] = "1200"` (для проверки состояния «загрузка»). */
export const LATENCY_KEY = "aiws-mock-latency";

export function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), removeItem: (k) => void map.delete(k) };
}

export interface LocalApiOptions {
  /** Хранилище; если недоступно или выбрасывает исключения (приватный режим) — работаем в памяти. */
  storage?: StorageLike | null;
  /** Начальный снимок для пустого хранилища и «Сброса» (юнит-тесты передают демо-фикстуры; сервер — чистый старт). */
  seed?: DbSnapshot;
  /** Имитация сетевой задержки, мс. */
  latencyMs?: number;
}

const clone = <T>(v: T): T => structuredClone(v);
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const sleep = (ms: number): Promise<void> => (ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve());

/** Профиль чистого старта (этап 31): пустые поля, демо-режим выключен. */
const EMPTY_PROFILE: CompanyProfile = { name: "", about: "", audience: "" };

/** Снимок чистого старта: все коллекции пусты — разделы наполняет пользователь (или демо-режим). */
function emptySnapshot(): DbSnapshot {
  const db = { COMPANY_PROFILE: { ...EMPTY_PROFILE } } as unknown as DbSnapshot;
  for (const name of COLLECTION_NAMES) (db as unknown as Record<string, unknown>)[name] = [];
  return db;
}

const WEEKDAY_SHORT = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"] as const;

/** Дата в формате «YYYY-MM-DD» (локальная): пометка новых сообщений и ось графика активности. */
function todayISO(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * Активность за неделю (этап 31) — из реальных дат сообщений диалогов, а не статичного справочника:
 * последние 7 дней по возрастанию, ai — ответы ИИ, human — реплики клиента и менеджера.
 * Сообщения без даты (старые импорты) в график не попадают — честная пустая неделя.
 */
function activityFromConversations(db: DbSnapshot): { day: string; ai: number; human: number }[] {
  const counts = new Map<string, { ai: number; human: number }>();
  for (let i = 6; i >= 0; i--) counts.set(todayISO(-i), { ai: 0, human: 0 });
  for (const conv of db.CONVERSATIONS) {
    for (const m of conv.messages) {
      if (!m.date) continue;
      const c = counts.get(m.date);
      if (!c) continue;
      if (m.from === "ai") c.ai += 1; else c.human += 1;
    }
  }
  return [...counts.entries()].map(([date, c]) => ({ day: WEEKDAY_SHORT[new Date(date + "T12:00:00").getDay()], ai: c.ai, human: c.human }));
}

export function createLocalApi(options: LocalApiOptions = {}): Api {
  const storage = options.storage ?? createMemoryStorage();
  /** Этап 31 «Чистый старт»: по умолчанию — пустой снимок; демо-данные только вызовом loadDemo() (или seed в тестах). */
  const seed = options.seed ?? emptySnapshot();
  const latency = options.latencyMs ?? 0;
  let db: DbSnapshot | null = null;

  const read = (): string | null => { try { return storage.getItem(STORAGE_KEY); } catch { return null; } };
  const persist = (): void => {
    if (!db) return;
    try { storage.setItem(STORAGE_KEY, JSON.stringify({ version: SNAPSHOT_VERSION, ...db })); } catch { /* квота/запрет: работаем дальше в памяти */ }
  };

  /** Загрузка: пустое хранилище — начальный снимок (чистый старт), сохранённые коллекции накладываются поверх; битые записи отбрасываются (приложение не «кирпичится»). */
  function load(): DbSnapshot {
    if (db) return db;
    const snapshot = clone(seed);
    const raw = read();
    if (raw) {
      try {
        const parsed: unknown = JSON.parse(raw);
        if (isRecord(parsed) && parsed["version"] === SNAPSHOT_VERSION) {
          for (const name of COLLECTION_NAMES) {
            const r = parseCollection(name, parsed[name]);
            if (r) (snapshot as unknown as Record<string, unknown>)[name] = r.items;
          }
          // COMPANY_PROFILE — объект (не массив): та же валидация схемой, иначе остаётся начальный профиль
          const p = companyProfileSchema.safeParse(parsed["COMPANY_PROFILE"]);
          if (p.success) (snapshot as unknown as Record<string, unknown>)["COMPANY_PROFILE"] = p.data;
        }
      } catch { /* битый JSON → начальный снимок */ }
    }
    db = snapshot;
    persist();
    return db;
  }

  async function guard(): Promise<DbSnapshot> {
    let failing = false;
    let delay = latency;
    try {
      failing = storage.getItem(FAIL_FLAG_KEY) === "1";
      const override = Number(storage.getItem(LATENCY_KEY));
      if (Number.isFinite(override) && override > 0) delay = override;
    } catch { /* ignore */ }
    await sleep(delay);
    if (failing) throw new ApiError("unavailable", "Не удалось получить данные: сервис недоступен (имитация сбоя).");
    return load();
  }

  function repo<K extends Exclude<CollectionName, "COMPANY_PROFILE">>(name: K): Repository<K> {
    const schema = COLLECTION_SCHEMAS[name];
    const items = (): ItemOf<K>[] => (load() as unknown as Record<K, ItemOf<K>[]>)[name];
    const set = (next: ItemOf<K>[]): void => { (load() as unknown as Record<K, ItemOf<K>[]>)[name] = next; persist(); };
    return {
      async list() { await guard(); return clone(items()); },
      async get(id) { await guard(); const f = items().find((x) => x.id === id); return f ? clone(f) : undefined; },
      async create(item) {
        await guard();
        const r = schema.safeParse(item);
        if (!r.success) throw new ApiError("validation", `Некорректные данные: ${r.error.issues[0]?.path.join(".") || "запись"}`);
        const next = r.data as ItemOf<K>;
        if (items().some((x) => x.id === next.id)) throw new ApiError("duplicate", `Запись ${next.id} уже существует`);
        set([...items(), next]);
        return clone(next);
      },
      async update(id, patch) {
        await guard();
        const cur = items().find((x) => x.id === id);
        if (!cur) throw new ApiError("not_found", `Запись ${id} не найдена`);
        const r = schema.safeParse({ ...cur, ...patch, id: cur.id });
        if (!r.success) throw new ApiError("validation", `Некорректные данные: ${r.error.issues[0]?.path.join(".") || "запись"}`);
        const next = r.data as ItemOf<K>;
        set(items().map((x) => (x.id === id ? next : x)));
        return clone(next);
      },
      async remove(id) {
        await guard();
        if (!items().some((x) => x.id === id)) throw new ApiError("not_found", `Запись ${id} не найдена`);
        set(items().filter((x) => x.id !== id));
      }
    };
  }

  return {
    leads: {
      ...repo("LEADS"),
      /** Пакетное создание (импорт файла): валидация каждой записи, одна запись в хранилище вместо сотен. */
      async createMany(batch) {
        await guard();
        const schema = COLLECTION_SCHEMAS.LEADS;
        const out: ItemOf<"LEADS">[] = [];
        for (const item of batch) {
          const r = schema.safeParse(item);
          if (!r.success) throw new ApiError("validation", `Некорректные данные: ${r.error.issues[0]?.path.join(".") || "запись"}`);
          out.push(r.data as ItemOf<"LEADS">);
        }
        const store = load() as unknown as Record<"LEADS", ItemOf<"LEADS">[]>;
        store.LEADS = [...store.LEADS, ...out];
        persist();
        return clone(out);
      }
    },
    /** Диалоги (этап 31): новым сообщениям без даты проставляется сегодня — активность за неделю считается из реальных дат. */
    conversations: {
      ...repo("CONVERSATIONS"),
      async create(item: ItemOf<"CONVERSATIONS">) {
        const next = { ...item, messages: item.messages.map((m) => (m.date ? m : { ...m, date: todayISO() })) };
        return repo("CONVERSATIONS").create(next);
      },
      async update(id: string, patch: Partial<ItemOf<"CONVERSATIONS">>) {
        const cur = (load() as unknown as Record<"CONVERSATIONS", ItemOf<"CONVERSATIONS">[]>).CONVERSATIONS.find((x) => x.id === id);
        if (patch.messages && cur) {
          const prev = cur.messages.length;
          patch = { ...patch, messages: patch.messages.map((m, i) => (i >= prev && !m.date ? { ...m, date: todayISO() } : m)) };
        }
        return repo("CONVERSATIONS").update(id, patch);
      }
    },
    documents: repo("DOCUMENTS"),
    onboarding: repo("ONBOARDING"),
    tasks: repo("TASKS"),
    calendarEvents: repo("CALENDAR_EVENTS"),
    notifications: repo("NOTIFICATIONS"),
    agents: repo("AGENTS"),
    courses: {
      ...repo("COURSES"),
      /** Завершение курса после успешного теста: сертификат с оценкой, курс → «Завершён» (db.js completeCourse). */
      async complete(courseId, info) {
        await guard();
        const name = String(info?.name ?? "").trim().slice(0, 80);
        if (!name) throw new ApiError("validation", "Введите имя для сертификата");
        const db = load();
        const course = db.COURSES.find((c) => c.id === courseId);
        if (!course) throw new ApiError("not_found", `Курс ${courseId} не найден`);
        let max = 0;
        for (const c of db.CERTIFICATES) { const m = /^cert-(\d+)$/.exec(c.id); if (m) max = Math.max(max, Number(m[1])); }
        const cert = { id: `cert-${max + 1}`, name, course: course.title, date: new Date().toISOString().slice(0, 10), score: Math.min(1, Math.max(0, info.score)) };
        const r = certificateSchema.safeParse(cert);
        if (!r.success) throw new ApiError("validation", "Некорректные данные сертификата");
        db.COURSES = db.COURSES.map((c) => (c.id === courseId ? { ...c, progress: 1, status: "Завершён" } : c));
        db.CERTIFICATES = [...db.CERTIFICATES, r.data as Certificate];
        persist();
        return clone(r.data as Certificate);
      }
    },
    certificates: repo("CERTIFICATES"),
    emails: repo("EMAILS"),
    tgMessages: repo("TG_MESSAGES"),
    workflows: repo("WORKFLOWS"),
    invoices: repo("INVOICES"),
    companyProfile: {
      async get() { await guard(); return clone((load() as unknown as Record<"COMPANY_PROFILE", CompanyProfile>).COMPANY_PROFILE); },
      async update(patch) {
        await guard();
        const db = load() as unknown as Record<"COMPANY_PROFILE", CompanyProfile>;
        const next = companyProfileSchema.safeParse({ ...db.COMPANY_PROFILE, ...patch });
        if (!next.success) throw new ApiError("validation", "Некорректное описание компании");
        db.COMPANY_PROFILE = next.data;
        persist();
        return clone(next.data);
      }
    },
    reference: {
      async channels() { await guard(); return clone(Object.values(CHANNELS)); },
      async stages() { await guard(); return clone(STAGES); },
      async funnels() { await guard(); return clone(FUNNELS); },
      /** Активность за неделю (этап 31): из реальных дат сообщений диалогов, не из статичного справочника. */
      async activity() { await guard(); return activityFromConversations(load()); },
      async quizzes() { await guard(); return { pass: QUIZ_PASS, quizzes: clone(QUIZZES) }; },
      async knowledgeSources() { await guard(); return clone((load() as unknown as Record<"KNOWLEDGE_SOURCES", ItemOf<"KNOWLEDGE_SOURCES">[]>).KNOWLEDGE_SOURCES); },
      async chainTemplates() { await guard(); return clone(CHAIN_TEMPLATES); },
      async supplyRequests() { await guard(); return clone((load() as unknown as Record<"SUPPLY_REQUESTS", ItemOf<"SUPPLY_REQUESTS">[]>).SUPPLY_REQUESTS); },
      async supplyOffers() { await guard(); return clone((load() as unknown as Record<"SUPPLY_OFFERS", ItemOf<"SUPPLY_OFFERS">[]>).SUPPLY_OFFERS); },
      async integrations() { await guard(); return clone(INTEGRATIONS); }
    },
    data: {
      async exportJSON() { await guard(); return JSON.stringify({ version: SNAPSHOT_VERSION, ...load() }, null, 2); },
      async importJSON(text): Promise<ImportResult> {
        await guard();
        let parsed: unknown;
        try { parsed = JSON.parse(text); } catch { throw new ApiError("invalid_import", "Файл не является корректным снимком данных"); }
        if (!isRecord(parsed) || parsed["version"] !== SNAPSHOT_VERSION) throw new ApiError("invalid_import", "Неподдерживаемый формат файла");
        const next = load();
        const imported: CollectionName[] = [];
        let dropped = 0;
        for (const name of COLLECTION_NAMES) {
          if (parsed[name] === undefined) continue;
          const r = parseCollection(name, parsed[name]);
          if (!r) { dropped += Array.isArray(parsed[name]) ? (parsed[name] as unknown[]).length : 1; continue; }   // не массив считается одной пропущенной коллекцией (как в прототипе)
          (next as unknown as Record<string, unknown>)[name] = r.items;
          dropped += r.dropped;
          imported.push(name);
        }
        // COMPANY_PROFILE — объект (не массив): та же валидация схемой; в отчёте импорта не числится, но перезаписывается
        if (parsed["COMPANY_PROFILE"] !== undefined) {
          const p = companyProfileSchema.safeParse(parsed["COMPANY_PROFILE"]);
          if (p.success) (next as unknown as Record<string, unknown>)["COMPANY_PROFILE"] = p.data; else dropped += 1;
        }
        if (imported.length === 0) throw new ApiError("invalid_import", "Файл не содержит допустимых данных");
        persist();
        return { imported, dropped };
      },
      /** Полная очистка (этап 31): чистый старт без записей — демо-данные не возвращаются автоматически. */
      async reset() { await guard(); db = clone(seed); persist(); },
      /** Демо-режим (этап 31): явная загрузка демонстрационных данных с флагом demoMode и датами сообщений за последнюю неделю.
       *  Метки времени демо-данных (раунд 3) — ISO-метки относительно текущего момента: фиксированные строки сида
       *  («12:58», «5 мин назад») заменяются метками lib/clock, отображение форматирует их в местное время ПК. */
      async loadDemo() {
        await guard();
        const demo = clone(SEED_DATA);
        demo.COMPANY_PROFILE = { ...demo.COMPANY_PROFILE, demoMode: true };
        const stampAgo = (minutes: number): string => nowStamp(new Date(Date.now() - minutes * 60_000));
        // Журнал: события идут от старых к новым внутри лида; счётчик убывает от последнего лида к первому,
        // чтобы последнее событие первого лида сида (действие ИИ) было самым свежим в журнале
        const totalEvents = demo.LEADS.reduce((n, l) => n + l.events.length, 0);
        let ev = 0;
        for (let i = demo.LEADS.length - 1; i >= 0; i--) {
          const lead = demo.LEADS[i];
          for (let j = lead.events.length - 1; j >= 0; j--) {
            const e = lead.events[j];
            e.t = stampAgo(2 + (totalEvents - 1 - ev++) * 4);
          }
          lead.lastActivity = lead.events.at(-1)?.t ?? lead.lastActivity;
        }
        // Диалоги: сообщения от старых к новым, разговоры обходим с конца (последний диалог сида — самый старый)
        let mi = 0;
        const totalMessages = demo.CONVERSATIONS.reduce((n, c) => n + c.messages.length, 0);
        let msgIndex = 0;
        for (let i = demo.CONVERSATIONS.length - 1; i >= 0; i--) {
          const conv = demo.CONVERSATIONS[i];
          const convStart = totalMessages - msgIndex - conv.messages.length;
          conv.messages = conv.messages.map((m, k) => {
            const date = todayISO(-(mi++ % 7)); // даты — по сквозному индексу i % 7: все 7 дней недели получают записи (график полон)
            return { ...m, date, time: stampAgo(2 + (convStart + k) * 3) };
          });
          msgIndex += conv.messages.length;
          conv.lastTime = conv.messages.at(-1)?.time ?? conv.lastTime;
        }
        // Уведомления: смещения как в сида («5/12/30 мин», «1/2 ч назад»)
        const NOTIF_MIN = [5, 12, 30, 60, 120];
        demo.NOTIFICATIONS = demo.NOTIFICATIONS.map((n, i) => ({ ...n, time: stampAgo(NOTIF_MIN[i % NOTIF_MIN.length]) }));
        // Документы: время создания — шагами по 20 минут от свежего к старому
        demo.DOCUMENTS = demo.DOCUMENTS.map((d, i) => ({ ...d, created: stampAgo(150 + i * 20) }));
        db = demo;
        persist();
      }
    }
  };
}
