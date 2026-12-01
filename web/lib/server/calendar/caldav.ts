/**
 * Минимальный CalDAV-клиент (этап 24) — по прецеденту SMTP/IMAP этапов 20–21: без зависимостей,
 * fetch-инъекция для юнит-тестов (реальная сеть не трогается). Протокол: PROPFIND (depth 0 —
 * проверка связи, 207 Multi-Status), REPORT calendar-query (pull: полный VCALENDAR внутри
 * <calendar-data> каждого ответа), PUT (push: один VEVENT на URL календаря). Basic auth.
 * Ответы сервера и тело PUT — только UTF-8 (RFC 4791); парсер вынимает VEVENT-блоки и
 * DTSTART/DTEND в формах DATE / DATE-TIME / с Z / floating; TZID, RRULE и вложенные
 * исключения честно не поддерживаются (событие без распознанной даты пропускается).
 * Время событий интерпретируется детерминированно, по компонентам UTC: Z-форма сохраняет
 * настенные время и дату как записаны (обратно в локальную таймзону не конвертируется) —
 * иначе поведение синка и напоминаний зависело бы от таймзоны сервера и round-trip
 * push→pull переставал быть идемпотентным (совпадающее событие считалось обновлением).
 */

export interface CaldavConfig {
  url: string;
  user: string;
  pass: string;
}

export interface CaldavEvent {
  uid: string;
  summary: string;
  /** DTSTART в ISO-подобной форме, которую понимает конвертер: {date: "YYYY-MM-DD", time: "HH:MM"|"", allDay}. */
  date: string;
  time: string | null;
  description: string | null;
}

const FETCH_TIMEOUT_MS = 15_000;

/** Базовый заголовок Basic auth и общие заголовки CalDAV. */
function authHeaders(cfg: CaldavConfig): Record<string, string> {
  const basic = Buffer.from(`${cfg.user}:${cfg.pass}`).toString("base64");
  return { authorization: `Basic ${basic}`, "content-type": "application/xml; charset=utf-8" };
}

/** Единая формулировка сетевой ошибки: «fetch failed» превращается в понятное сообщение (Настройки показывают). */
function netErrorMessage(method: string, e: unknown): string {
  const cause = e instanceof Error && e.cause instanceof Error ? ` (${String((e.cause as { code?: string }).code ?? e.cause.message).slice(0, 40)})` : "";
  return `${method}: сервер календаря недоступен — ${e instanceof Error ? e.message.slice(0, 80) : "сеть"}${cause}`;
}

async function doFetch(cfg: CaldavConfig, method: string, body: string | null, fetchImpl?: typeof fetch): Promise<Response> {
  const doIt = fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await doIt(cfg.url, {
      method,
      headers: { ...authHeaders(cfg), ...(method === "PUT" ? { "content-type": "text/calendar; charset=utf-8" } : {}) },
      body,
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
    });
  } catch (e) {
    throw new Error(netErrorMessage(method, e));
  }
  if (!res.ok && res.status !== 207) {
    const reason = res.status >= 500 ? "сервер календаря недоступен" : "отказ сервера календаря";
    throw new Error(`${method}: ${reason} (HTTP ${res.status})`);
  }
  return res;
}

/** PROPFIND depth 0: сервер живой, коллекция существует (207 ожидаем, 200 тоже приемлем). */
export async function caldavProbe(cfg: CaldavConfig, fetchImpl?: typeof fetch): Promise<void> {
  const body = `<?xml version="1.0" encoding="utf-8"?>\n<d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/></d:prop></d:propfind>`;
  const res = await doFetch(cfg, "PROPFIND", body, fetchImpl);
  if (res.status !== 207 && res.status !== 200) throw new Error(`PROPFIND: отказ сервера календаря (HTTP ${res.status})`);
}

const REPORT_BODY = `<?xml version="1.0" encoding="utf-8"?>
<c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">
  <d:prop><c:calendar-data/><d:getetag/></d:prop>
  <c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT"/></c:comp-filter></c:filter>
</c:calendar-query>`;

/** Развернуть сложенные строки RFC 5545 (продолжение — пробел/табуляция в начале следующей строки). */
function unfold(text: string): string[] {
  return text.replace(/\r\n/g, "\n").replace(/\n[ \t]/g, " ").split("\n").filter((l) => l.length > 0);
}

function xmlUnescape(s: string): string {
  return s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
}

function fieldOf(lines: string[], name: string): string | null {
  const line = lines.find((l) => new RegExp(`^${name}(?:;[^:]*)?:`, "i").test(l));
  if (!line) return null;
  return line.slice(line.indexOf(":") + 1).trim();
}

/** DTSTART/DTEND → {date, time}: UTC (Z), floating, YYYYMMDD (весь день, 09:00 нет — время null). Компоненты берутся как записаны (UTC-настенные), без конвертации в таймзону сервера — поведение не зависит от TZ. */
export function parseIcsDateTime(value: string): { date: string; time: string | null } | null {
  const v = value.replace(/^VALUE=DATE[^:]*:/i, "").trim();
  let m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(v);
  if (m) {
    const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6])));
    if (isNaN(dt.getTime())) return null;
    return { date: `${m[1]}-${m[2]}-${m[3]}`, time: `${m[4]}:${m[5]}` };
  }
  m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})$/.exec(v);
  if (m) {
    const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6]));
    if (isNaN(dt.getTime()) || dt.getDate() !== Number(m[3])) return null;
    return { date: `${m[1]}-${m[2]}-${m[3]}`, time: `${m[4]}:${m[5]}` };
  }
  m = /^(\d{4})(\d{2})(\d{2})$/.exec(v);
  if (m) {
    const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    if (isNaN(dt.getTime()) || dt.getDate() !== Number(m[3])) return null;
    return { date: `${m[1]}-${m[2]}-${m[3]}`, time: null };
  }
  return null; // TZID-формы и прочее — честный пропуск
}

/** Разбор текста VCALENDAR/многочасти ответа: все VEVENT-блоки с UID и распознанной датой. */
export function parseIcsEvents(text: string): CaldavEvent[] {
  const out: CaldavEvent[] = [];
  const blocks = text.split(/BEGIN:VEVENT/i).slice(1);
  for (const raw of blocks) {
    const block = raw.split(/END:VEVENT/i)[0];
    const lines = unfold(block);
    const uid = fieldOf(lines, "UID");
    const startRaw = fieldOf(lines, "DTSTART");
    if (!uid || !startRaw) continue;
    const start = parseIcsDateTime(startRaw);
    if (!start) continue;
    out.push({
      uid: uid.trim(),
      summary: (fieldOf(lines, "SUMMARY") ?? "").replace(/\\n/g, " ").replace(/\\([,;\\])/g, "$1").trim(),
      date: start.date,
      time: start.time,
      description: fieldOf(lines, "DESCRIPTION")
    });
  }
  return out;
}

/** REPORT calendar-query: вынуть все calendar-data из 207-ответа и разобрать VEVENT. */
export async function caldavPull(cfg: CaldavConfig, fetchImpl?: typeof fetch): Promise<CaldavEvent[]> {
  const res = await doFetch(cfg, "REPORT", REPORT_BODY, fetchImpl);
  const xml = await res.text();
  const datas = [...xml.matchAll(/<(?:[a-zA-Z0-9_-]+:)?calendar-data[^>]*>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?calendar-data>/g)];
  const out: CaldavEvent[] = [];
  for (const d of datas) out.push(...parseIcsEvents(xmlUnescape(d[1])));
  return out;
}

/** VEVENT нашего события для PUT (UTC, RFC 5545; UID — aiws-<id>@aiworkspace). */
export function buildVEvent(uid: string, summary: string, date: string, time: string | null, description: string | null, now: Date = new Date()): string {
  const stamp = (d: Date): string => d.getUTCFullYear() + String(d.getUTCMonth() + 1).padStart(2, "0") + String(d.getUTCDate()).padStart(2, "0") + "T" + String(d.getUTCHours()).padStart(2, "0") + String(d.getUTCMinutes()).padStart(2, "0") + String(d.getUTCSeconds()).padStart(2, "0") + "Z";
  const [y, mo, d] = date.split("-").map(Number);
  const [hh, mm] = (time ?? "09:00").split(":").map(Number);
  // настенные компоненты события трактуются как UTC (симметрично parseIcsDateTime):
  // push→pull round-trip восстанавливает исходные строку даты и время в любой таймзоне
  const local = new Date(Date.UTC(y, mo - 1, d, hh, mm, 0));
  const end = new Date(local.getTime() + 60 * 60 * 1000);
  const iso = (dt: Date): string => dt.getUTCFullYear() + String(dt.getUTCMonth() + 1).padStart(2, "0") + String(dt.getUTCDate()).padStart(2, "0") + "T" + String(dt.getUTCHours()).padStart(2, "0") + String(dt.getUTCMinutes()).padStart(2, "0") + "00Z";
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//ai-workspace//CalDAV//RU", "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT", `UID:${uid}`, "DTSTAMP:" + stamp(now), "DTSTART:" + iso(local), "DTEND:" + iso(end),
    "SUMMARY:" + summary.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n"),
    ...(description ? ["DESCRIPTION:" + description.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n")] : []),
    "END:VEVENT", "END:VCALENDAR", ""
  ].join("\r\n");
}

/** PUT одного VEVENT (201/204 — успех). URL коллекции + / + uid + .ics. */
export async function caldavPut(cfg: CaldavConfig, uid: string, vevent: string, fetchImpl?: typeof fetch): Promise<void> {
  const cfg2: CaldavConfig = { ...cfg, url: cfg.url.replace(/\/?$/, "/") };
  const doIt = fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await doIt(cfg2.url + `${uid}.ics`, {
      method: "PUT",
      headers: { ...authHeaders(cfg2), "content-type": "text/calendar; charset=utf-8" },
      body: vevent,
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
    });
  } catch (e) {
    throw new Error(netErrorMessage("PUT", e));
  }
  if (res.status !== 201 && res.status !== 204) {
    const reason = res.status >= 500 ? "сервер календаря недоступен" : "отказ сервера календаря";
    throw new Error(`PUT: ${reason} (HTTP ${res.status})`);
  }
}
