import type { CsatRequest } from "@/lib/integrations/types";
import type { Agent } from "@/lib/schemas";

/**
 * Чистые функции блока «Качество обслуживания (CSAT)» раздела «Аналитика» (Волна 3, Шаг 9).
 * Считается по заявкам оценки закрытых диалогов воркспейса (блок csat секретов):
 *  — средний балл: среднее арифметическое оценок 1..5 (одна десятичная);
 *  — доля положительных: score >= 4 (👍 = 5 — положительно, 👎 = 1 — отрицательно);
 *  — разбивка по каждому AI-сотруднику (снимок agentName на момент закрытия) и отдельной
 *    строкой «Менеджеры» — диалоги, где отвечал человек (handledByHuman) и ИИ-сотрудник
 *    не назначен правилами маршрутизации. Без оценок — честный null вместо выдуманных нулей.
 */

/** Положительная оценка: 4 или 5 звёзд (👍). */
export function csatIsPositive(score: number): boolean {
  return score >= 4;
}

export interface CsatGroupRow {
  /** Название группы: имя AI-сотрудника или «Менеджеры». */
  label: string;
  /** Заявок на оценку создано (закрытых диалогов). */
  requests: number;
  /** Оценок получено. */
  rated: number;
  /** Средний балл (1 десятичная) или null — оценок нет. */
  avgScore: number | null;
  /** Доля положительных оценок, % (целое) или null — оценок нет. */
  positivePercent: number | null;
}

export interface CsatStats {
  /** Заявок создано (диалогов закрыто с запросом оценки). */
  requests: number;
  /** Оценок получено. */
  rated: number;
  /** Средний балл по воркспейсу или null. */
  avgScore: number | null;
  /** Доля положительных оценок, % или null. */
  positivePercent: number | null;
  /** Разбивка по AI-сотрудникам и менеджерам (сортировка: по числу оценок, затем по алфавиту). */
  groups: CsatGroupRow[];
}

/** Средний балл группы оценок (одна десятичная); пусто — null. */
function avgOf(scores: readonly number[]): number | null {
  if (scores.length === 0) return null;
  return Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10;
}

/** Доля положительных (score >= 4), % целым; пусто — null. */
function positivePercentOf(scores: readonly number[]): number | null {
  if (scores.length === 0) return null;
  return Math.round((scores.filter(csatIsPositive).length / scores.length) * 100);
}

/** Строка разбивки из подмножества заявок. */
function groupOf(label: string, rows: readonly CsatRequest[]): CsatGroupRow {
  const scores = rows.filter((r) => r.score !== undefined).map((r) => r.score as number);
  return {
    label,
    requests: rows.length,
    rated: scores.length,
    avgScore: avgOf(scores),
    positivePercent: positivePercentOf(scores)
  };
}

/**
 * Статистика CSAT по заявкам воркспейса: итоговые KPI + разбивка. Группы: строка на каждого
 * AI-сотрудника (имя из снимка заявки, fallback — имя сотрудника из справочника, затем
 * «Без сотрудника») + строка «Менеджеры» (диалоги, где человек отвечал вручную) — только
 * непустые группы. agents нужны для подстановки актуального имени, если снимка нет.
 */
export function csatStats(requests: readonly CsatRequest[], agents: readonly Agent[] = []): CsatStats {
  const scores = requests.filter((r) => r.score !== undefined).map((r) => r.score as number);
  const byLabel = new Map<string, CsatRequest[]>();
  for (const r of requests) {
    const label = r.agentName ?? agents.find((a) => a.id === r.agentId)?.name ?? (r.handledByHuman ? "Менеджеры" : "Без сотрудника");
    const list = byLabel.get(label) ?? [];
    list.push(r);
    byLabel.set(label, list);
  }
  // Диалоги, где человек отвечал без назначенного сотрудника, уже сгруппированы выше
  // под строкой «Менеджеры» (label = «Менеджеры» при handledByHuman без agentName/agentId).
  const groups = [...byLabel.entries()]
    .map(([label, rows]) => groupOf(label, rows))
    .sort((a, b) => b.rated - a.rated || b.requests - a.requests || a.label.localeCompare(b.label, "ru"));
  return {
    requests: requests.length,
    rated: scores.length,
    avgScore: avgOf(scores),
    positivePercent: positivePercentOf(scores),
    groups
  };
}
