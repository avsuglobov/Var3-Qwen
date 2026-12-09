import type { DbSnapshot } from "@/lib/schemas";
import { attachmentTextOf } from "@/lib/server/ai/doc-text";
export type { DbSnapshot };

/**
 * Полнотекстовый поиск (этап 26): сбор поисковых документов из снимка и два бэкенда —
 * SQLite FTS5 (дефолт, таблица search_fts в базе драйвера) и память (файловый драйвер —
 * линейный скан, контракт тот же). Индексация: диалоги (контакт + тексты сообщений),
 * лиды (имя + заметка + события + контакты), задачи, письма (от/кому/тема/текст),
 * документы (номер + клиент + согласующий + позиции) и вложения — имена файлов
 * вложений сообщений и загруженные файлы документов с их AI-саммари (этап 26).
 *
 * Русский язык: FTS5 tokenizer unicode61 (порт-стеммера для русского в поставке нет —
 * честное ограничение), запрос строится префиксными токенами («тариф*») — «тарифы»
 * находит «тарифа». Памятный бэкенд — подстрока без регистра.
 */

export type SearchType = "dialog" | "lead" | "task" | "mail" | "document" | "attachment";

export interface SearchDoc {
  /** Уникальный ключ строки индекса: `${type}:${refId}[:${part}]`. */
  key: string;
  type: SearchType;
  /** Сущность-владелец (id диалога/лида/задачи/письма/документа). */
  refId: string;
  /** Заголовок результата (контакт, название задачи, тема письма…). */
  title: string;
  /** Индексируемый текст. */
  body: string;
  /** Маршрут раздела для перехода из палитры. */
  section: string;
  /** Подпись типа в результатах («Диалог», «Задача»…). */
  typeLabel: string;
}

export interface SearchHit {
  type: SearchType;
  refId: string;
  title: string;
  /** Сниппет с маркерами совпадений «[[…]]» — фронт подсвечивает. */
  snippet: string;
  section: string;
  typeLabel: string;
}

export interface SearchBackend {
  readonly kind: "sqlite-fts" | "memory" | "postgres-tsv";
  /** Полная замена индекса (объём демо-данных мал — перестройка дешевле diff'а). */
  replaceAll(docs: readonly SearchDoc[]): void;
  /**
   * Поиск: каждый токен должен совпасть (префиксно для FTS/Postgres, подстрокой для памяти).
   * Postgres-бэкенд отвечает асинхронно (tsquery 'russian' + GIN по базе) — вызывающий код
   * обязан учесть Promise (маршрут /api/search делает await); file/sqlite возвращают массив синхронно.
   */
  query(q: string, opts: { type?: SearchType; limit: number }): SearchHit[] | Promise<SearchHit[]>;
}

export const TYPE_LABELS: Record<SearchType, string> = {
  dialog: "Диалог",
  lead: "Лид",
  task: "Задача",
  mail: "Письмо",
  document: "Документ",
  attachment: "Вложение"
};

/** Маршруты секций (nav этапа 2/3); письма живут во вкладке «Почта» раздела «Диалоги». */
export const SECTION_BY_TYPE: Record<SearchType, string> = {
  dialog: "/dialogs",
  lead: "/crm",
  task: "/tasks",
  mail: "/dialogs/mail",
  document: "/docs",
  attachment: "/dialogs"
};

/** Хранилище снимка: коллекция строк или null. */
function rows(snapshot: DbSnapshot, key: string): readonly Record<string, unknown>[] {
  const v = (snapshot as unknown as Record<string, unknown>)[key];
  return Array.isArray(v) ? (v as Record<string, unknown>[]) : [];
}

const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** Тексты сообщений диалога: по одному документу на диалог (контакт + все тексты). */
function dialogDocs(snapshot: DbSnapshot, blobText?: BlobText): SearchDoc[] {
  const out: SearchDoc[] = [];
  for (const c of rows(snapshot, "CONVERSATIONS")) {
    const messages = Array.isArray(c.messages) ? c.messages : [];
    const texts = messages.map((m) => str((m as Record<string, unknown>).text)).filter(Boolean).join("\n");
    out.push({
      key: `dialog:${str(c.id)}`,
      type: "dialog",
      refId: str(c.id),
      title: str(c.contactName) || str(c.id),
      body: [str(c.contactName), texts, str((c.context as Record<string, unknown> | undefined)?.nextStep)].filter(Boolean).join("\n"),
      section: SECTION_BY_TYPE.dialog,
      typeLabel: TYPE_LABELS.dialog
    });
    // Индексация вложений (этап 26): имена файлов — отдельными строками; содержимое текстовых
    // вложений — через blobText (драйвер отдаёт байты), бинарные — честно только имя.
    for (const m of messages) {
      const atts = (m as Record<string, unknown>).attachments;
      if (!Array.isArray(atts)) continue;
      for (const a of atts as Record<string, unknown>[]) {
        const name = str(a.name);
        if (!name) continue;
        const data = str(a.data);
        const text = data.startsWith("blob:")
          ? blobText && blobText(data.slice(5), name, str(a.mime) || undefined)
          : attachmentTextOf(name, str(a.mime) || undefined, Buffer.from(data, "base64"));
        out.push({
          key: `attachment:${str(c.id)}:${name}`,
          type: "attachment",
          refId: str(c.id),
          title: name,
          body: `${name} ${str(c.contactName)}${text ? `\n${text}` : ""}`,
          section: SECTION_BY_TYPE.attachment,
          typeLabel: TYPE_LABELS.attachment
        });
      }
    }
  }
  return out;
}

function leadDocs(snapshot: DbSnapshot): SearchDoc[] {
  return rows(snapshot, "LEADS").map((l) => {
    const events = Array.isArray(l.events) ? l.events : [];
    return {
      key: `lead:${str(l.id)}`,
      type: "lead" as const,
      refId: str(l.id),
      title: str(l.name) || str(l.id),
      body: [str(l.name), str(l.note), str(l.email), str(l.phone), str(l.telegramUsername), ...events.map((e) => str((e as Record<string, unknown>).text))].filter(Boolean).join("\n"),
      section: SECTION_BY_TYPE.lead,
      typeLabel: TYPE_LABELS.lead
    };
  });
}

function taskDocs(snapshot: DbSnapshot): SearchDoc[] {
  return rows(snapshot, "TASKS").map((t) => ({
    key: `task:${str(t.id)}`,
    type: "task" as const,
    refId: str(t.id),
    title: str(t.title) || str(t.id),
    body: [str(t.title), str(t.assignee), str(t.tag)].filter(Boolean).join("\n"),
    section: SECTION_BY_TYPE.task,
    typeLabel: TYPE_LABELS.task
  }));
}

function mailDocs(snapshot: DbSnapshot): SearchDoc[] {
  return rows(snapshot, "EMAILS").map((e) => ({
    key: `mail:${str(e.id)}`,
    type: "mail" as const,
    refId: str(e.id),
    title: str(e.subject) || str(e.from),
    body: [str(e.subject), str(e.from), str(e.to), str(e.body)].filter(Boolean).join("\n"),
    section: SECTION_BY_TYPE.mail,
    typeLabel: TYPE_LABELS.mail
  }));
}

/** Документы: печатные реквизиты + загруженный файл (этап 26) и его AI-саммари. */
function documentDocs(snapshot: DbSnapshot, blobText?: BlobText): SearchDoc[] {
  return rows(snapshot, "DOCUMENTS").map((d) => {
    const items = Array.isArray(d.items) ? d.items : [];
    const att = d.attachment as Record<string, unknown> | undefined;
    const attData = str(att?.data);
    // Вложения документов в снимке хранятся base64 (extractBlobs выносит в blob только диалоги/письма/TG);
    // blob:-ссылка тоже поддержана — текст извлекается единым attachmentTextOf (бинарные — null, честно).
    const attText = attData.startsWith("blob:")
      ? blobText && blobText(attData.slice(5), str(att?.name), str(att?.mime) || undefined)
      : attachmentTextOf(str(att?.name), str(att?.mime) || undefined, Buffer.from(attData, "base64"));
    return {
      key: `document:${str(d.id)}`,
      type: "document" as const,
      refId: str(d.id),
      title: `${str(d.number)} — ${str(d.client)}`,
      body: [str(d.number), str(d.client), str(d.approver), str(d.summary), ...items.map((i) => str((i as Record<string, unknown>).name)), str(att?.name), attText].filter(Boolean).join("\n"),
      section: SECTION_BY_TYPE.document,
      typeLabel: TYPE_LABELS.document
    };
  });
}

/** Колбэк текста вложения: blob-ссылка («blob:<sha256>») + имя/mime из снимка — драйвер отдаёт байты, текст извлекает attachmentTextOf. */
export type BlobText = (blobId: string, name: string, mime: string | undefined) => string | null;

/** Сбор всех поисковых документов снимка; blobText — извлечение содержимого вложений (null — только имя).
 * Ключи уникализируются со склейкой тел: два вложения с одинаковым именем в одном диалоге дали бы
 * дубликат ключа (PRIMARY KEY search_fts) — INSERT уронил бы транзакцию перестройки FTS-индекса. */
export function collectDocs(snapshot: DbSnapshot, blobText?: BlobText): SearchDoc[] {
  const byKey = new Map<string, SearchDoc>();
  for (const d of [...dialogDocs(snapshot, blobText), ...leadDocs(snapshot), ...taskDocs(snapshot), ...mailDocs(snapshot), ...documentDocs(snapshot, blobText)]) {
    const prev = byKey.get(d.key);
    byKey.set(d.key, prev ? { ...prev, body: `${prev.body}\n${d.body}` } : d);
  }
  return [...byKey.values()];
}

/** Парсинг снимка из строки kv (битая строка → пусто — поиск просто пустой). */
export function parseDbSnapshot(text: string | null): DbSnapshot | null {
  if (!text) return null;
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) return parsed as DbSnapshot;
    return null;
  } catch {
    return null;
  }
}

/** Разбиение запроса на токены (буквы/цифры ≥2 символов — too-short отбрасываем). */
export function queryTokens(q: string): string[] {
  return (q.toLowerCase().match(/[a-zа-яё0-9]{2,}/g) ?? []).slice(0, 8);
}

/** Сниппет памяти: ±60 символов вокруг первого совпадения, маркеры [[ ]]. */
export function snippetAround(body: string, token: string): string {
  const i = body.toLowerCase().indexOf(token.toLowerCase());
  if (i === -1) return body.slice(0, 120);
  const from = Math.max(0, i - 60);
  const to = Math.min(body.length, i + token.length + 60);
  return `${from > 0 ? "…" : ""}${body.slice(from, i)}[[${body.slice(i, i + token.length)}]]${body.slice(i + token.length, to)}${to < body.length ? "…" : ""}`;
}

/** Памятный бэкенд: линейный скан по подстроке (файловый драйвер — контракт тот же). */
export function createMemoryBackend(): SearchBackend {
  let docs: readonly SearchDoc[] = [];
  return {
    kind: "memory",
    replaceAll(next) {
      docs = next;
    },
    query(q, opts) {
      const tokens = queryTokens(q);
      if (tokens.length === 0) return [];
      const hits: SearchHit[] = [];
      for (const d of docs) {
        if (opts.type && d.type !== opts.type) continue;
        const lower = d.body.toLowerCase();
        const matched = tokens.filter((t) => lower.includes(t));
        if (matched.length !== tokens.length) continue;
        hits.push({ type: d.type, refId: d.refId, title: d.title, snippet: snippetAround(d.body, tokens[0]), section: d.section, typeLabel: d.typeLabel });
        if (hits.length >= opts.limit) break;
      }
      return hits;
    }
  };
}

/* ------------------------------------------------------------ FTS5-бэкенд (этап 26) */

/** Схема поисковой таблицы: unindexed-колонки метаданных + FTS по title/body; внешнее содержимое не используется. */
export function ftsSchema(): string {
  return 'CREATE TABLE IF NOT EXISTS search_fts (key TEXT PRIMARY KEY, type TEXT, ref_id TEXT, section TEXT, type_label TEXT, title TEXT, body TEXT);' +
    "CREATE VIRTUAL TABLE IF NOT EXISTS search_fts_v USING fts5(title, body, tokenize='unicode61', content='search_fts', content_rowid='rowid');" +
    "CREATE TRIGGER IF NOT EXISTS search_fts_ai AFTER INSERT ON search_fts BEGIN INSERT INTO search_fts_v(rowid, title, body) VALUES (new.rowid, new.title, new.body); END;" +
    "CREATE TRIGGER IF NOT EXISTS search_fts_ad AFTER DELETE ON search_fts BEGIN INSERT INTO search_fts_v(search_fts_v, rowid, title, body) VALUES ('delete', old.rowid, old.title, old.body); END;" +
    "CREATE TRIGGER IF NOT EXISTS search_fts_au AFTER UPDATE ON search_fts BEGIN INSERT INTO search_fts_v(search_fts_v, rowid, title, body) VALUES ('delete', old.rowid, old.title, old.body); INSERT INTO search_fts_v(rowid, title, body) VALUES (new.rowid, new.title, new.body); END;";
}

/**
 * FTS5-бэкенд: replaceAll — транзакция DELETE+INSERT (объём демо-данных мал, полная
 * перестройка дешевле диффа и исключает рассинхрон); query — MatchQuery с префиксными
 * токенами, сниппет snippet(search_fts_v) с маркерами [[ ]].
 */
export function createFtsBackend(db: unknown): SearchBackend {
  const d = db as { prepare: <A extends unknown[], R>(sql: string) => { run(...a: A): unknown; get(...a: A): R | undefined; all(...a: A): R[] }; transaction: <T>(fn: () => T) => () => T; exec: (sql: string) => void };
  const clearStmt = d.prepare("DELETE FROM search_fts");
  const insStmt = d.prepare("INSERT INTO search_fts (key, type, ref_id, section, type_label, title, body) VALUES (?, ?, ?, ?, ?, ?, ?)");
  const countStmt = d.prepare<[], { n: number }>("SELECT COUNT(*) AS n FROM search_fts");
  return {
    kind: "sqlite-fts",
    replaceAll(docs) {
      d.transaction(() => {
        clearStmt.run();
        for (const doc of docs) insStmt.run(doc.key, doc.type, doc.refId, doc.section, doc.typeLabel, doc.title, doc.body);
      })();
    },
    query(q, opts) {
      const tokens = queryTokens(q);
      if (tokens.length === 0) return [];
      // Префиксный поиск: «тариф*» находит «тарифа/тарифы»; кавычки/операторы FTS вырезаются токенайзером.
      const match = tokens.map((t) => `"${t}"*`).join(" ");
      const where = opts.type ? "AND search_fts.type = ?" : "";
      const params = opts.type ? [match, opts.type] : [match];
      const sql =
        `SELECT search_fts.type AS type, search_fts.ref_id AS refId, search_fts.title AS title,` +
        ` snippet(search_fts_v, -1, '[[', ']]', '…', 12) AS snippet,` +
        ` search_fts.section AS section, search_fts.type_label AS typeLabel` +
        ` FROM search_fts JOIN search_fts_v ON search_fts_v.rowid = search_fts.rowid` +
        ` WHERE search_fts_v MATCH ? ${where}` +
        ` ORDER BY bm25(search_fts_v) LIMIT ?`;
      const rows = (d.prepare(sql).all(...params, opts.limit) ?? []) as unknown as SearchHit[];
      return rows.filter((r) => typeof r.refId === "string");
    },
    // @ts-expect-error — доп. поле для диагностики (число строк индекса) не входит в интерфейс
    count: () => countStmt.get()!.n
  };
}
