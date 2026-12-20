"use client";

import { Check, User, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/state";
import { PRIORITY_META, isOverdue, type TaskFilter } from "@/lib/selectors/tasks";
import { cn } from "@/lib/utils";
import type { Task } from "@/lib/schemas";

/**
 * Вид «Список» и «Доска» раздела «Задачи» (этап 3, группа 6) — порт tasks() прототипа:
 * строки с чек-тогглом, бейдж приоритета, исполнитель, «Просрочено · дата» точкой+текстом;
 * доска — три колонки приоритетов на dnd-kit (мышь и тач, клавиатурный сенсор dnd-kit).
 */
export function TaskList({
  tasks,
  totalCount,
  filter,
  today,
  onToggle,
  onDelete,
  readOnly = false
}: {
  tasks: readonly Task[];
  totalCount: number;
  filter: TaskFilter;
  today: string;
  onToggle: (task: Task) => void;
  onDelete: (task: Task) => void;
  /** Наблюдатель — только чтение: чек-тоггл и удаление скрыты (этап 10, честность роли). */
  readOnly?: boolean;
}) {
  return (
    <Card>
      <CardContent>
        <div className="min-w-0" data-testid="tasks-list">
          {tasks.length === 0 ? (
            <EmptyState title={totalCount === 0 ? "Задач пока нет" : "Нет задач по выбранному фильтру"} hint={totalCount === 0 ? "Создайте первую задачу кнопкой «Новая задача»." : filter === "done" ? "Выполненных задач пока нет. Выберите «Все» или «Активные»." : "Все задачи выполнены. Выберите «Все» или «Выполненные»."} />
          ) : (
            tasks.map((t) => <TaskRow key={t.id} task={t} today={today} onToggle={onToggle} onDelete={onDelete} readOnly={readOnly} />)
          )}
        </div>
        {filter === "done" && tasks.length > 0 && !readOnly ? (
          <p className="mt-3 text-xs text-muted-foreground">Выполненные задачи можно вернуть кнопкой-чекбоксом.</p>
        ) : null}
      </CardContent>
    </Card>
  );
}

function TaskRow({ task, today, onToggle, onDelete, readOnly }: { task: Task; today: string; onToggle: (task: Task) => void; onDelete: (task: Task) => void; readOnly: boolean }) {
  const pri = PRIORITY_META[task.priority];
  const overdue = isOverdue(task, today);
  return (
    <div className={cn("flex min-w-0 flex-wrap items-start gap-3 border-b border-border py-3 first:pt-0 last:border-b-0 last:pb-0")} data-testid="tasks-row" data-task={task.id}>
      {readOnly ? null : <TaskCheck task={task} onToggle={onToggle} />}
      <div className="min-w-0 flex-1">
        <div className={cn("text-sm font-medium", task.done && "text-muted-foreground line-through")} data-testid="tasks-row-title">
          {task.title}
        </div>
        <div className="mt-1 flex min-w-0 flex-wrap items-center gap-2">
          <Badge variant="outline" className="text-xs">
            {task.tag}
          </Badge>
          <Badge variant="outline" className="text-xs">
            {/* П.6 этапа 12: точки приоритетов нейтральные — красным остаются только
                «Просрочено» и дата просрочки */}
            <span className="size-1.5 rounded-full bg-muted-foreground" aria-hidden />
            {pri.label}
          </Badge>
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <User className="size-3" aria-hidden />
            {task.assignee}
          </span>
          {overdue ? (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-critical dark:text-foreground" data-testid="tasks-overdue">
              <span className="size-1.5 rounded-full bg-critical" aria-hidden />
              Просрочено · {task.due}
            </span>
          ) : task.due ? (
            <span className="text-xs text-muted-foreground">{task.due}</span>
          ) : (
            <span className="text-xs text-muted-foreground">—</span>
          )}
        </div>
      </div>
      {readOnly ? null : (
        <Button variant="ghost" size="sm" onClick={() => onDelete(task)} aria-label={"Удалить " + task.title} title="Удалить" data-testid="tasks-delete" data-task={task.id}>
          <X className="size-3.5" aria-hidden />
        </Button>
      )}
    </div>
  );
}

/** Чек-тоггл «Готово» (как task-check прототипа): иконка галочки только у выполненных. */
export function TaskCheck({ task, onToggle }: { task: Task; onToggle: (task: Task) => void }) {
  return (
    <button
      type="button"
      onClick={() => onToggle(task)}
      aria-label={task.done ? "Вернуть в работу" : "Готово"}
      aria-pressed={task.done}
      className={cn(
        /* Этап 3: 24×24 (было 20×20) — цель нажатия ≥24px (axe target-size). */
        "mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full border",
        /* П.6 этапа 12: отметка выполненной нейтральная (акцент — только основная кнопка) */
        task.done ? "border-muted-foreground bg-muted-foreground text-background" : "border-border text-transparent hover:border-muted-foreground"
      )}
      data-testid="tasks-toggle"
      data-task={task.id}
    >
      <Check className="size-3.5" aria-hidden />
    </button>
  );
}
