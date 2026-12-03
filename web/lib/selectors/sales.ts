import type { Agent, Conversation, Lead } from "@/lib/schemas";
import { STAGES } from "@/lib/mock-data/reference";

/**
 * Расширение аналитики (этап 25): воронка продаж по стадиям канбана (порядок из
 * STAGES reference), конверсии по переходам между соседними стадиями (по текущему
 * положению лидов — событие перехода в истории хранится, но для сводки берётся
 * фактическая позиция; честная пометка в UI) и активность менеджеров — по каналам-
 * агентам, которые ведут диалоги (роль человека в сообщении есть — from: "human", —
 * а имени конкретного менеджера в данных нет: активность считается по агентам,
 * человеческие ответы помечаются отдельно; это честная формулировка этапа 25).
 * Все значения пересчитываются из данных приложения, без демо-констант.
 */

export interface FunnelStep {
  stageId: string;
  /** Русское название стадии. */
  name: string;
  /** Лидов на стадии сейчас. */
  count: number;
  /** Суммарная стоимость лидов стадии (null — ни у одного лида стоимость не задана). */
  value: number | null;
}

/** Воронка: count по стадиям в порядке STAGES; неизвестные стадии в сводку не входят. */
export function salesFunnel(leads: readonly Lead[]): FunnelStep[] {
  return STAGES.map((s) => {
    const onStage = leads.filter((l) => l.stageId === s.id);
    const values = onStage.map((l) => l.value).filter((v): v is number => typeof v === "number" && Number.isFinite(v));
    return {
      stageId: s.id,
      name: s.name,
      count: onStage.length,
      value: values.length === 0 ? null : Math.round(values.reduce((a, b) => a + b, 0))
    };
  });
}

export interface ConversionRow {
  /** «Новые → В работе». */
  label: string;
  /** Доля лидов, дошедших хотя бы до следующей стадии, в процентах («67%»); ноль лидов — «—». */
  rate: string;
  /** Та же доля числом (округлённая); ноль лидов — null — для честного процента с выборкой. */
  percent: number | null;
  /** Размер выборки конверсии — сколько лидов вошло в расчёт (все лиды воронки). */
  sample: number;
}

/**
 * Конверсии по соседним стадиям: на каждой паре (i, i+1) — доля лидов, чья позиция
 * в воронке i+1 или дальше. Это текущее положение (не «когда-либо проходили»):
 * лид, откатившийся назад, считается на своей текущей стадии — честная упрощённая
 * метрика без истории переходов.
 */
export function salesConversions(leads: readonly Lead[]): ConversionRow[] {
  const order = STAGES.map((s) => s.id);
  const depthOf = (l: Lead): number => order.indexOf(l.stageId);
  const rows: ConversionRow[] = [];
  for (let i = 0; i < order.length - 1; i++) {
    const reached = leads.filter((l) => depthOf(l) > i).length;
    const percent = leads.length === 0 ? null : Math.round((reached / leads.length) * 100);
    rows.push({
      label: `${STAGES[i].name} → ${STAGES[i + 1].name}`,
      rate: leads.length === 0 ? "—" : `${percent}%`,
      // Честный процент с выборкой (блок «честность интерфейса»): рядом показывается объём.
      percent,
      sample: leads.length
    });
  }
  return rows;
}

export interface ManagerActivityRow {
  /** Имя агента-канала («AI-Продажи»). */
  agent: string;
  /** Роль агента («sales» → «Продажи»). */
  role: string;
  /** Активных диалогов агента (все в списке — режим значения не имеет). */
  dialogs: number;
  /** Ответов человека в его диалогах (from: "human" — передача менеджеру). */
  humanReplies: number;
  /** Лидов в его воронках. */
  leads: number;
}

const ROLE_RU: Record<string, string> = { sales: "Продажи", support: "Поддержка", supply: "Снабжение", hr: "HR", rop: "РОП" };

/**
 * Активность менеджеров по агентам: имя менеджера в сообщениях не хранится (from —
 * ai/client/human), поэтому строка = агент-канал; «ответов человека» — объём,
 * обработанный сотрудниками в диалогах агента. Сортировка — по убыванию диалогов.
 */
export function managerActivity(leads: readonly Lead[], conversations: readonly Conversation[], agents: readonly Agent[]): ManagerActivityRow[] {
  return agents
    .map((a) => {
      const dialogs = conversations.filter((c) => c.agentId === a.id);
      return {
        agent: a.name,
        role: ROLE_RU[a.role] ?? a.role,
        dialogs: dialogs.length,
        humanReplies: dialogs.reduce((acc, c) => acc + c.messages.filter((m) => m.from === "human").length, 0),
        leads: leads.filter((l) => l.agentId === a.id).length
      };
    })
    .sort((x, y) => y.dialogs - x.dialogs || y.leads - x.leads);
}

/** Тон полосы воронки: «Сделка» — акцент, «Квалификация» — статус, «В работе» — нейтральный, «Новые» — приглушённый. */
export function funnelBarTone(stageId: string): "accent" | "status" | "muted" | "critical" {
  if (stageId === "deal") return "accent";
  if (stageId === "qual") return "status";
  if (stageId === "work") return "critical";
  return "muted";
}
