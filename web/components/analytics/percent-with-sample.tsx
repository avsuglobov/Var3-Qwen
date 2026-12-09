"use client";

import { cn } from "@/lib/utils";

/**
 * Общий честный процент с размером выборки (блок «честность интерфейса»): рядом с каждым
 * процентом аналитики показывается объём выборки («100% · 3 диалога»), а при малой выборке
 * процент приглушается с пометкой «мало данных» — показатель может быть случайным.
 * Все проценты «Аналитики» и «Обзора» рендерятся через этот компонент — единый порог
 * и единое склонение, расползания формулировок нет.
 */

/** Порог «мало данных»: при выборке меньше этого числа процент показывается приглушённо. */
export const MIN_SAMPLE = 10;

/** Подсказка для малой выборки (title у процента + пометка «мало данных»). */
export const LOW_SAMPLE_HINT = "Меньше 10 наблюдений — показатель может быть случайным";

/**
 * Склонение русского существительного с числом: pluralRu(1, […]) → «1 диалог»,
 * pluralRu(2, […]) → «2 диалога», pluralRu(5, […]) → «5 диалогов».
 * Формы: [единственное, «2–4», «5–19 и прочие»]; работает и для 0, и для отрицательных.
 */
export function pluralRu(n: number, forms: readonly [string, string, string]): string {
  const abs = Math.abs(n) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return `${n} ${forms[2]}`;
  if (last === 1) return `${n} ${forms[0]}`;
  if (last > 1 && last < 5) return `${n} ${forms[1]}`;
  return `${n} ${forms[2]}`;
}

export function PercentWithSample({
  percent,
  sample,
  unit,
  className,
  testId
}: {
  /** Доля в процентах (уже округлённая); null — считать не по чему (выборка пуста). */
  percent: number | null;
  /** Размер выборки (число наблюдений за процентом). */
  sample: number;
  /** Формы единицы измерения для склонения: ["диалог", "диалога", "диалогов"]. */
  unit: readonly [string, string, string];
  /** Размер числа процента (например «text-2xl» у KPI или «text-lg font-semibold» у конверсий). */
  className?: string;
  /** data-testid корневого элемента (проверки e2e/юнит). */
  testId?: string;
}) {
  const low = sample < MIN_SAMPLE;
  const value = percent === null || sample === 0 ? "—" : `${Math.round(percent)}%`;
  return (
    <span
      className={cn("inline-flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5", low && "text-muted-foreground", className)}
      title={low ? LOW_SAMPLE_HINT : undefined}
      data-testid={testId}
      data-low={low ? "true" : undefined}
    >
      {/* Правка приёмки п.8: процент обычным шрифтом (моно — только ID); п.5 этапа 12:
          при малой выборке — одна короткая строка «мало данных: N диалогов» (без «·»
          и без длинного хвоста про случайность — полная формулировка осталась в title). */}
      <span>{value}</span>
      {low ? (
        <span className="text-xs text-muted-foreground" data-testid={testId ? `${testId}-low` : undefined}>
          мало данных: {pluralRu(sample, unit)}
        </span>
      ) : (
        <span className="text-xs text-muted-foreground">· {pluralRu(sample, unit)}</span>
      )}
    </span>
  );
}
