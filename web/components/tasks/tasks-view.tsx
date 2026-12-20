"use client";

import { Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { CreateTaskDialog } from "@/components/tasks/create-task-dialog";
import { TaskBoard } from "@/components/tasks/task-board";
import { TaskList } from "@/components/tasks/task-list";
import { Button } from "@/components/ui/button";

import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/state";
import { useAuthStatus, useDeleteTask, useToggleTask, useTasks, useUpdateTask } from "@/lib/api/hooks";
import { TASK_FILTERS, TASK_VIEWS, filterTasks, taskEmptyState, taskStats, todayISO, type TaskFilter, type TaskView } from "@/lib/selectors/tasks";
import { cn } from "@/lib/utils";
import type { Task } from "@/lib/schemas";

/**
 * Раздел «Задачи» (этап 3, группа 6): KPI (Всего/Активные/Выполнено/Просрочено), список
 * и доска приоритетов на dnd-kit, создание задачи — поведение tasks() прототипа.
 * Честность роли (этап 10): у наблюдателя раздел в режиме чтения — «Новая задача»,
 * чек-тогглы, удаление и перетаскивание скрыты/отключены с пояснением (сервер всё равно
 * отвечает 403 на запись — интерфейс не показывает заведомо отказанные действия).
 */
export function TasksView() {
  const tasksQ = useTasks();
  const toggle = useToggleTask();
  const update = useUpdateTask();
  const remove = useDeleteTask();
  const auth = useAuthStatus();
  const readOnly = auth.isPending || auth.isError || !auth.data || (auth.data.mode !== "open" && (!auth.data.user?.role || auth.data.user.role === "viewer"));

  const [view, setView] = useState<TaskView>("list");
  const [filter, setFilter] = useState<TaskFilter>("all");
  const [createOpen, setCreateOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; kind: "status" | "alert" }>({ text: "", kind: "status" });

  // R6, блок B: кнопка «Создать» сайдбара — /tasks?create=task открывает существующую модалку «Новая задача».
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("create") === "task") setCreateOpen(true);
  }, []);

  const onFeedback = (text: string, kind: "status" | "alert" = "status"): void => setFeedback({ text, kind });
  const clearFeedback = (): void => setFeedback({ text: "", kind: "status" });

  const loading = tasksQ.isPending;
  const error = tasksQ.isError ? tasksQ.error : null;
  const tasks = tasksQ.data ?? [];
  const today = todayISO();
  const stats = taskStats(tasks, today);
  const visible = filterTasks(tasks, filter);

  const onToggle = (task: Task): void => {
    clearFeedback();
    toggle.mutate(
      { id: task.id, done: !task.done },
      {
        onSuccess: () => onFeedback(task.done ? "Задача возвращена в работу" : "Задача выполнена"),
        onError: (e) => onFeedback(e.message, "alert")
      }
    );
  };

  const onDelete = (task: Task): void => {
    clearFeedback();
    remove.mutate(task.id, {
      onSuccess: () => onFeedback("Задача удалена"),
      onError: (e) => onFeedback(e.message, "alert")
    });
  };

  const onMove = (taskId: string, toPriority: Task["priority"]): void => {
    clearFeedback();
    update.mutate(
      { id: taskId, patch: { priority: toPriority } },
      {
        onSuccess: () => onFeedback("Приоритет изменён"),
        onError: (e) => onFeedback(e.message, "alert")
      }
    );
  };

  if (loading) {
    return (
      <div className="min-w-0 space-y-6">
        <Header view={view} filter={filter} canWrite={!readOnly} onViewChange={() => undefined} onFilterChange={() => undefined} onCreate={() => undefined} />
        <div className="grid min-w-0 grid-cols-2 gap-4 lg:grid-cols-4" aria-busy="true" aria-label="Загрузка задач">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
      </div>
    );
  }
  if (error) {
    return (
      <div className="min-w-0 space-y-6">
        <Header view={view} filter={filter} canWrite={!readOnly} onViewChange={() => undefined} onFilterChange={() => undefined} onCreate={() => undefined} />
        <ErrorState message={error.message} onRetry={() => void tasksQ.refetch()} />
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-6">
      <Header view={view} filter={filter} canWrite={!readOnly} onViewChange={setView} onFilterChange={setFilter} onCreate={() => { clearFeedback(); setCreateOpen(true); }} />

      {readOnly ? (
        <p className="text-[13px] text-muted-foreground" data-testid="tasks-readonly-hint" role={auth.isError || !auth.data ? "alert" : "status"}>
          {auth.isError || !auth.data ? "Не удалось определить права. Задачи временно доступны только для чтения." : auth.isPending ? "Проверяем права доступа. Действия записи временно скрыты." : "Роль «Наблюдатель» — только чтение: отметка выполнения, приоритет и создание задач недоступны."}
        </p>
      ) : null}

      {feedback.text ? (
        <p role={feedback.kind} aria-live="polite" className="text-[13px]" data-testid="tasks-feedback">
          {feedback.text}
        </p>
      ) : null}

      <div className="grid min-w-0 grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Всего" value={stats.total} testId="tasks-kpi-total" />
        <Kpi label="Активные" value={stats.active} testId="tasks-kpi-active" />
        <Kpi label="Выполнено" value={stats.done} testId="tasks-kpi-done" />
        <Kpi label="Просрочено" value={stats.overdue} testId="tasks-kpi-overdue" critical={stats.overdue > 0} />
      </div>

      {view === "board" ? (visible.length === 0 ? (
        <EmptyState {...taskEmptyState(tasks.length, filter, readOnly)} />
      ) : (
        <TaskBoard tasks={visible} onMove={onMove} onToggle={onToggle} readOnly={readOnly} />
      )) : (
        <TaskList tasks={visible} totalCount={tasks.length} filter={filter} today={today} onToggle={onToggle} onDelete={onDelete} readOnly={readOnly} />
      )}

      {readOnly ? null : (
        <CreateTaskDialog
          open={createOpen}
          onOpenChange={setCreateOpen}
          tasks={tasks}
          onCreated={() => onFeedback("Задача создана")}
        />
      )}
    </div>
  );
}

function Kpi({ label, value, testId, critical }: { label: string; value: number; testId: string; critical?: boolean }) {
  return (
    // Без карточки (правка приёмки п.4): число прямо на фоне, как у KPI «Обзора».
    <div className="flex min-w-0 flex-col">
      <div className="section-label inline-flex items-center gap-1.5">
        {label}
        {critical ? <span className="size-1.5 rounded-full bg-critical" aria-hidden /> : null}
      </div>
      <div className="font-heading mt-2 text-[30px] font-medium leading-none lg:text-[40px]" data-testid={testId}>
        {value}
      </div>
    </div>
  );
}

/** Шапка раздела: заголовок, «Список/Доска», фильтры и «Новая задача» (pageHead прототипа). */
function Header({
  view,
  filter,
  canWrite,
  onViewChange,
  onFilterChange,
  onCreate
}: {
  view: TaskView;
  filter: TaskFilter;
  /** Запись разрешена (не наблюдатель) — «Новая задача» видна; у наблюдателя кнопки нет. */
  canWrite: boolean;
  onViewChange: (v: TaskView) => void;
  onFilterChange: (f: TaskFilter) => void;
  onCreate: () => void;
}) {
  return (
    // Правка приёмки (п.2): шапка раздела одна — на странице; здесь только тулбар действий.
    <div className="flex min-w-0 flex-wrap items-center gap-2">
        {canWrite ? (
          <Button onClick={onCreate} data-testid="tasks-create-btn">
            <Plus aria-hidden />
            Новая задача
          </Button>
        ) : null}
        <Segmented
          group="Вид раздела"
          active={view}
          items={TASK_VIEWS}
          onChange={(v) => onViewChange(v as TaskView)}
          testId="tasks-view"
        />
        <Segmented
          group="Фильтр задач"
          active={filter}
          items={TASK_FILTERS}
          onChange={(f) => onFilterChange(f as TaskFilter)}
          testId="tasks-filter"
        />
    </div>
  );
}

function Segmented({ group, active, items, onChange, testId }: {
  group: string;
  active: string;
  items: readonly { id: string; label: string }[];
  onChange: (id: string) => void;
  testId: string;
}) {
  return (
    <div className="inline-flex items-center gap-0.5 rounded-chip border border-border bg-card p-0.5" role="group" aria-label={group}>
      {items.map((it) => (
        <button
          key={it.id}
          type="button"
          aria-pressed={active === it.id}
          onClick={() => onChange(it.id)}
          className={cn("inline-flex h-7 items-center rounded-chip px-2.5 text-xs font-medium", active === it.id ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground")}
          data-testid={testId}
          data-value={it.id}
        >
          {it.label}
        </button>
      ))}
    </div>
  );
}
