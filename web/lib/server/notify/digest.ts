import { readNotificationsBlock, writeNotificationsBlock, readAuthBlock } from "@/lib/server/secrets";
import { smtpSend, type SocketFactory, type SmtpMail } from "@/lib/server/notify/smtp";
import { getServerStore } from "@/lib/server/store";
import { runTickAcrossWorkspaces } from "@/lib/server/workspaces";
import { listCsatRequests } from "@/lib/server/csat";
import type { CsatRequest } from "@/lib/integrations/types";
import type { Conversation, Lead, TgMessage } from "@/lib/schemas";

/**
 * SMTP-дайджест для администраторов (Волна 4, Шаг 17): регулярная сводка за день или неделю
 * — новые лиды, закрытые диалоги, эскалации людям, сообщения Telegram и средняя оценка CSAT.
 * Режим — digest-блок настроек уведомлений (off/daily/weekly, «Настройки → Уведомления»);
 * получатели — email учётных записей с ролью admin (профиль учётной записи, Шаг 15).
 * Письмо уходит через SMTP-транспорт этапа 20 (тот же ящик, что у уведомлений); планировщик —
 * полчасовой тик (instrumentation.ts), отправка не чаще одного раза в период. Без настроенного
 * SMTP или без email у админов — честный lastResult, дайджест «тихо не пропадает».
 *
 * Честные источники периодов: лиды — метки ts событий (демо-события без ts не считаются),
 * диалоги — дата последнего сообщения («YYYY-MM-DD»), Telegram — дата сообщения, CSAT —
 * ratedAt/createdAt заявки. Записи без меток времени честно не попадают в период.
 */

const globalDigest = globalThis as unknown as { __aiwsDigestTimer?: NodeJS.Timeout };

/** Период дайджеста: сутки или неделя (7 дней) назад от момента отправки. */
export type DigestPeriod = "daily" | "weekly";

const PERIOD_MS: Record<DigestPeriod, number> = { daily: 86_400_000, weekly: 7 * 86_400_000 };

export interface DigestInput {
  newLeads: number;
  closedDialogs: number;
  escalations: number;
  telegramMessages: number;
  csatAvg: number | null;
  csatCount: number;
}

/** Средний балл CSAT за период; оценок нет — null (честная пустота, не 0). */
export function csatAverageSince(requests: readonly CsatRequest[], from: number, now = Date.now()): { avg: number | null; count: number } {
  const rated = requests.filter((r) => r.score !== undefined && (r.ratedAt ?? r.createdAt) >= from && (r.ratedAt ?? r.createdAt) <= now);
  if (rated.length === 0) return { avg: null, count: 0 };
  return { avg: rated.reduce((sum, r) => sum + (r.score ?? 0), 0) / rated.length, count: rated.length };
}

/** Данные сводки из хранилища воркспейса за период [now - период, now]. */
export async function collectDigestInput(period: DigestPeriod, now = Date.now()): Promise<DigestInput> {
  const store = getServerStore();
  const [leads, conversations, notifications, tgMessages] = await Promise.all([
    store.api.leads.list() as Promise<Lead[]>,
    store.api.conversations.list() as Promise<Conversation[]>,
    store.api.notifications.list(),
    store.api.tgMessages.list() as Promise<TgMessage[]>
  ]);
  const from = now - PERIOD_MS[period];
  const fromDay = new Date(from).toISOString().slice(0, 10);
  const csat = csatAverageSince(listCsatRequests(), from, now);
  // Новые лиды: первая метка времени событий лида попала в период (демо-события без ts — мимо).
  const newLeads = leads.filter((l) => {
    const tss = l.events.map((e) => e.ts).filter((t): t is number => typeof t === "number");
    return tss.length > 0 && Math.min(...tss) >= from;
  }).length;
  // Закрытые диалоги: статус «Обработано» и дата последнего сообщения с датой — в периоде.
  const closedDialogs = conversations.filter((c) => {
    if (c.status !== "Обработано") return false;
    const dates = c.messages.map((m) => m.date).filter((d): d is string => Boolean(d));
    return dates.length > 0 && dates[dates.length - 1] >= fromDay;
  }).length;
  // Эскалации людям: записи шины handoff.requested с разборной меткой времени (ISO этапа 23).
  const escalations = notifications.filter((n) => {
    if (n.type !== "handoff.requested") return false;
    const t = Date.parse(n.time ?? "");
    return Number.isFinite(t) && t >= from;
  }).length;
  const telegramMessages = tgMessages.filter((m) => typeof m.date === "number" && m.date >= from).length;
  return { newLeads, closedDialogs, escalations, telegramMessages, csatAvg: csat.avg, csatCount: csat.count };
}

/** Строки письма дайджеста (для письма и для «Отправить сейчас») — только реальные числа. */
export function buildDigestLines(input: DigestInput, period: DigestPeriod, now = new Date()): string[] {
  const label = period === "daily" ? "за сутки" : "за неделю";
  return [
    `Дайджест ai-workspace ${label} — ${now.toISOString().slice(0, 10)}`,
    "",
    `Новые лиды CRM: ${input.newLeads}`,
    `Диалогов закрыто («Обработано»): ${input.closedDialogs}`,
    `Передач человеку (эскалаций): ${input.escalations}`,
    `Сообщений Telegram: ${input.telegramMessages}`,
    input.csatAvg !== null ? `Средняя оценка CSAT: ${input.csatAvg.toFixed(2)} из 5 (оценок: ${input.csatCount})` : "Оценок CSAT за период нет"
  ];
}

/**
 * Пора ли отправлять дайджест (чистая функция): режим off — нет; daily — сегодня ещё не
 * отправлялся и локальный час ≥ 9; weekly — не отправлялся 7 дней и час ≥ 9. now — для тестов.
 */
export function digestDue(digest: { mode: string; lastSentAt?: number } | undefined, now = new Date()): boolean {
  const mode = digest?.mode;
  if (mode !== "daily" && mode !== "weekly") return false;
  if (now.getHours() < 9) return false;
  const last = digest?.lastSentAt;
  if (mode === "daily") return !(last !== undefined && new Date(last).toDateString() === now.toDateString());
  return !(last !== undefined && now.getTime() - last < PERIOD_MS.weekly);
}

/** Email адресатов — учётные записи с ролью admin, у которых заполнен email профиля. */
function adminRecipients(): string[] {
  return (readAuthBlock()?.users ?? []).filter((u) => u.role === "admin" && (u.email ?? "").includes("@")).map((u) => u.email as string);
}

/** Формирует и отправляет дайджест сейчас; честный {ok, message} (для кнопки и планировщика). */
export async function sendDigest(period: DigestPeriod, socketFactory?: SocketFactory, now = new Date()): Promise<{ ok: boolean; message: string }> {
  const block = readNotificationsBlock();
  const smtp = block?.smtp;
  if (!smtp) {
    saveDigestResult("SMTP не настроен — дайджест не отправлен (Настройки → Уведомления)");
    return { ok: false, message: "SMTP не настроен — дайджест не отправлен (Настройки → Уведомления)" };
  }
  const recipients = adminRecipients();
  if (recipients.length === 0) {
    saveDigestResult("У администраторов не заполнен email в профиле — дайджест не отправлен");
    return { ok: false, message: "У администраторов не заполнен email в профиле — дайджест не отправлен" };
  }
  const input = await collectDigestInput(period, now.getTime());
  const mail: SmtpMail = { subject: `Дайджест ai-workspace ${period === "daily" ? "за сутки" : "за неделю"} — ${now.toISOString().slice(0, 10)}`, lines: buildDigestLines(input, period, now) };
  try {
    await smtpSend({ ...smtp, to: recipients.join(", ") }, mail, socketFactory);
    saveDigestResult(`Отправлен на ${recipients.join(", ")}`, Date.now());
    return { ok: true, message: `Дайджест отправлен на ${recipients.join(", ")}` };
  } catch (e) {
    const message = e instanceof Error ? e.message : "неизвестная ошибка отправки";
    saveDigestResult(`Ошибка отправки: ${message.slice(0, 200)}`);
    return { ok: false, message: `Дайджест не отправлен: ${message.slice(0, 200)}` };
  }
}

function saveDigestResult(result: string, sentAt?: number): void {
  const block = readNotificationsBlock();
  const digest = block?.digest;
  writeNotificationsBlock({ ...block, digest: { ...(digest ?? { mode: "off" }), ...(sentAt ? { lastSentAt: sentAt } : {}), lastResult: result.slice(0, 300) } });
}

/** Запускает полчасовой планировщик дайджеста; повторные вызовы второй таймер не создают. */
export function startDigestScheduler(): void {
  if (globalDigest.__aiwsDigestTimer) return;
  const timer = setInterval(() => {
    void runTickAcrossWorkspaces(tickSafe);
  }, 1_800_000);
  timer.unref?.();
  globalDigest.__aiwsDigestTimer = timer;
}

/** Тик: режим off — тишина; срок не наступил — тишина; иначе отправка по режиму блока. */
async function tickSafe(): Promise<void> {
  try {
    const digest = readNotificationsBlock()?.digest;
    if (!digestDue(digest)) return;
    await sendDigest(digest?.mode === "weekly" ? "weekly" : "daily");
  } catch (e) {
    console.warn(`[digest] тик дайджеста не выполнен: ${e instanceof Error ? e.message.slice(0, 200) : "неизвестная ошибка"}`);
  }
}
