import { smtpSend, type SocketFactory, type SmtpMail } from "@/lib/server/notify/smtp";
import { salesConversions, salesFunnel, managerActivity } from "@/lib/selectors/sales";
import { analyticsKpis, dialogReview } from "@/lib/selectors/analytics";
import { readNotificationsBlock, readReportsBlock, writeReportsBlock } from "@/lib/server/secrets";
import { getServerStore } from "@/lib/server/store";
import { runTickAcrossWorkspaces } from "@/lib/server/workspaces";

/**
 * Периодические отчёты на email (этап 25): сводка «Аналитики» (воронка, конверсии,
 * активность менеджеров, KPI качества) текстом через SMTP-настройки этапа 20 (тот же
 * ящик и получатели, что у уведомлений). Интервал — reports block (0 — выключено,
 * 24 — ежедневно, 168 — еженедельно), часовой тик из instrumentation.ts. Без настроенного
 * SMTP — честный lastError «SMTP не настроен», отчёт не «тихо пропадает».
 */

const globalRep = globalThis as unknown as { __aiwsReportsTimer?: NodeJS.Timeout };

const HOUR_MS = 3_600_000;

/** Текст отчёта (для письма и для кнопки «Показать текст») — всё из данных приложения. */
export async function buildReportText(now = new Date()): Promise<string[]> {
  const store = getServerStore();
  const [leads, conversations, agents, tasks] = await Promise.all([
    store.api.leads.list(),
    store.api.conversations.list(),
    store.api.agents.list(),
    store.api.tasks.list()
  ]);
  const funnel = salesFunnel(leads);
  const conv = salesConversions(leads);
  const activity = managerActivity(leads, conversations, agents);
  const kpis = analyticsKpis(dialogReview(conversations), leads);
  const lines: string[] = [];
  lines.push(`Отчёт по продажам и работе команды — ${now.toISOString().slice(0, 10)}`);
  lines.push("");
  lines.push("Воронка продаж (лидов на стадии):");
  for (const s of funnel) lines.push(`  ${s.name}: ${s.count}${s.value !== null ? ` (стоимость ${s.value.toLocaleString("ru-RU")})` : ""}`);
  lines.push("");
  lines.push("Конверсии (по текущей позиции лидов в воронке):");
  for (const c of conv) lines.push(`  ${c.label}: ${c.rate}`);
  lines.push("");
  lines.push("Активность по агентам-каналам (диалогов / ответов человека / лидов):");
  for (const a of activity) lines.push(`  ${a.agent} (${a.role}): ${a.dialogs} / ${a.humanReplies} / ${a.leads}`);
  lines.push("");
  lines.push("Качество работы AI:");
  lines.push(`  Диалогов без нарушений скрипта: ${kpis.quality}, с нарушениями: ${kpis.violations}, эскалаций: ${kpis.escalations}`);
  const open = tasks.filter((t) => !t.done).length;
  lines.push(`  Открытых задач: ${open} из ${tasks.length}`);
  return lines;
}

/** Формирует и отправляет отчёт сейчас; возвращает признак успешной отправки. */
export async function sendReportNow(socketFactory?: SocketFactory, now = new Date()): Promise<{ ok: boolean; message: string }> {
  const block = readReportsBlock() ?? { intervalHours: 0 };
  const smtp = readNotificationsBlock()?.smtp;
  if (!smtp) {
    writeReportsBlock({ ...block, intervalHours: block.intervalHours ?? 0, lastError: { message: "SMTP не настроен — отчёт не отправлен (Настройки → Уведомления → SMTP)", at: Date.now() } });
    return { ok: false, message: "SMTP не настроен — отчёт не отправлен (Настройки → Уведомления → SMTP)" };
  }
  const mail: SmtpMail = { subject: `Отчёт ai-workspace — ${now.toISOString().slice(0, 10)}`, lines: await buildReportText(now) };
  try {
    await smtpSend(smtp, mail, socketFactory ?? undefined);
    writeReportsBlock({ ...block, intervalHours: block.intervalHours ?? 0, lastSentAt: Date.now(), lastError: undefined });
    return { ok: true, message: `Отчёт отправлен на ${smtp.to}` };
  } catch (e) {
    const message = e instanceof Error ? e.message : "неизвестная ошибка отправки";
    writeReportsBlock({ ...block, intervalHours: block.intervalHours ?? 0, lastError: { message: message.slice(0, 300), at: Date.now() } });
    return { ok: false, message: `Отчёт не отправлен: ${message.slice(0, 200)}` };
  }
}

/** Запускает часовой планировщик отчётов; повторные вызовы второй таймер не создают. */
export function startReportsChecker(): void {
  if (globalRep.__aiwsReportsTimer) return;
  const timer = setInterval(() => {
    void runTickAcrossWorkspaces(tickSafe);
  }, HOUR_MS);
  timer.unref?.();
  globalRep.__aiwsReportsTimer = timer;
}

/** Тик: intervalHours 0 — тишина; иначе отправка не чаще раз в intervalHours. */
async function tickSafe(): Promise<void> {
  try {
    const block = readReportsBlock();
    if (!block || block.intervalHours === 0) return;
    if (block.lastSentAt !== undefined && Date.now() - block.lastSentAt < block.intervalHours * HOUR_MS) return;
    await sendReportNow();
  } catch (e) {
    const message = e instanceof Error ? e.message : "неизвестная ошибка";
    console.warn(`[reports] тик отчёта не выполнен: ${message.slice(0, 200)}`);
  }
}
