"use client";

import { Plus, Play, Trash2, ChevronDown, ChevronUp } from "lucide-react";
import { useState } from "react";
import { formatLocalHM } from "@/lib/clock";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/state";
import { Switch } from "@/components/ui/switch";
import { useCreateWorkflow, useDeleteWorkflow, useTestWorkflow, useUpdateWorkflow, useWorkflows } from "@/lib/api/hooks";
import {
  WORKFLOW_ACTION_LABELS,
  WORKFLOW_CONDITION_FIELD_LABELS,
  WORKFLOW_CONDITION_OP_LABELS,
  WORKFLOW_TRIGGER_LABELS,
  scheduleCapableActions
} from "@/lib/selectors/workflows";
import { WORKFLOW_INTERVAL_MAX, WORKFLOW_INTERVAL_MIN, type WorkflowActionType, type WorkflowConditionField, type WorkflowConditionOp, type WorkflowRule, type WorkflowTrigger } from "@/lib/schemas";

const FIELD = "h-9 w-full rounded-sm border border-input bg-card px-2.5 text-sm focus-visible:outline-2 focus-visible:outline-ring";

/**
 * Вкладка «Автоматизации» (этап 27): конструктор правил «триггер → условие → действие» поверх
 * шины событий этапа 23. Список правил с переключателем (enabled), ручным прогоном (POST
 * /api/workflows/test-run — действие на демо-контексте) и журналом последних срабатываний
 * (runs, до 5, новые сверху); форма создания — имя, триггер (события шины или «По расписанию»
 * с интервалом от 5 минут), условие (поле/оператор/значение) и действие.
 * Правила — обычная коллекция WORKFLOWS (REST collections/workflows), лимит 50.
 */

/** Подпись правила одной строкой: триггер (с интервалом) → условие → действие. */
function ruleSummary(r: WorkflowRule): string {
  const trigger = r.trigger === "schedule" ? `${WORKFLOW_TRIGGER_LABELS.schedule} (каждые ${r.intervalMinutes ?? 60} мин)` : WORKFLOW_TRIGGER_LABELS[r.trigger];
  const cond = !r.condition || r.condition.field === "none" ? null : `${WORKFLOW_CONDITION_FIELD_LABELS[r.condition.field]} ${WORKFLOW_CONDITION_OP_LABELS[r.condition.op]}${r.condition.op === "exists" || r.condition.op === "empty" ? "" : ` «${r.condition.value ?? ""}»`}`;
  return `${trigger} → ${cond ? cond : "без условия"} → ${WORKFLOW_ACTION_LABELS[r.action]}`;
}

export function WorkflowsSettingsTab() {
  const workflowsQ = useWorkflows();
  const create = useCreateWorkflow();
  const update = useUpdateWorkflow();
  const remove = useDeleteWorkflow();
  const test = useTestWorkflow();
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [openRuns, setOpenRuns] = useState<string | null>(null);

  if (workflowsQ.isLoading) return <div className="space-y-2"><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-4/5" /></div>;
  if (workflowsQ.isError) return <ErrorState message={"Правила не загрузились: " + workflowsQ.error.message} onRetry={() => void workflowsQ.refetch()} />;

  const rules = workflowsQ.data ?? [];

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium">Правила «триггер → условие → действие»</p>
          <p className="text-xs text-muted-foreground">События платформы и расписание (тик каждую минуту, интервал от {WORKFLOW_INTERVAL_MIN} минут). Действия пишут в хранилище напрямую и не порождают новых событий — цепочки не зацикливаются.</p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => setCreating((v) => !v)} data-testid="wf-new">
          <Plus className="size-3.5" aria-hidden />
          Правило
        </Button>
      </div>
      {feedback ? (
        <p role="status" aria-live="polite" className="text-[12.5px] text-muted-foreground" data-testid="wf-feedback">
          {feedback}
        </p>
      ) : null}
      {error ? (
        <p role="alert" aria-live="polite" className="text-[12.5px] text-muted-foreground" data-testid="wf-error">
          {error}
        </p>
      ) : null}

      {creating ? (
        <WorkflowForm
          onCancel={() => setCreating(false)}
          onSubmit={(draft) => {
            create.mutate(draft, {
              onSuccess: (r) => {
                setCreating(false);
                setError(null);
                setFeedback(`Правило «${r.name}» создано`);
              },
              onError: (e) => setError(e.message)
            });
          }}
        />
      ) : null}

      {rules.length === 0 ? (
        <p className="rounded-sm border border-input px-3 py-4 text-sm text-muted-foreground" data-testid="wf-empty">
          Правил пока нет — добавьте первое.
        </p>
      ) : (
        <ul className="space-y-2" data-testid="wf-list">
          {rules.map((r) => (
            <li key={r.id} className="rounded-sm border border-input p-3" data-testid="wf-rule" data-rule={r.id} data-enabled={r.enabled ? "on" : "off"}>
              <div className="flex flex-wrap items-center gap-2">
                <Switch
                  checked={r.enabled}
                  label={r.enabled ? "Выключить правило" : "Включить правило"}
                  testId="wf-enabled"
                  onCheckedChange={(v) =>
                    update.mutate({ id: r.id, patch: { enabled: v } }, {
                      onError: (e) => setError(e.message)
                    })
                  }
                />
                <span className="min-w-0 flex-1">
                  <span className="block whitespace-normal break-words text-sm font-medium">{r.name}</span>
                  <span className="block whitespace-normal break-words text-xs text-muted-foreground">{ruleSummary(r)}</span>
                </span>
                <Badge variant="outline" className={r.enabled ? "text-status" : "text-muted-foreground"}>
                  <span className={r.enabled ? "size-1.5 rounded-full bg-status" : "size-1.5 rounded-full bg-muted-foreground"} aria-hidden />
                  {r.enabled ? "Включено" : "Выключено"}
                </Badge>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={test.isPending && test.variables === r.id}
                  title="Прогнать действие на демо-контексте"
                  onClick={() =>
                    test.mutate(r.id, {
                      onSuccess: (d) => setFeedback(`«${r.name}»: ${d.result}`),
                      onError: (e) => setError(e.message)
                    })
                  }
                  data-testid="wf-test"
                >
                  <Play className="size-3.5" aria-hidden />
                  Прогон
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setOpenRuns((v) => (v === r.id ? null : r.id))}
                  aria-expanded={openRuns === r.id}
                  title="Журнал срабатываний"
                  data-testid="wf-runs-toggle"
                >
                  {openRuns === r.id ? <ChevronUp className="size-3.5" aria-hidden /> : <ChevronDown className="size-3.5" aria-hidden />}
                  Журнал{r.runs.length > 0 ? ` (${r.runs.length})` : ""}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={"Удалить правило «" + r.name + "»"}
                  onClick={() => {
                    remove.mutate(r.id, { onError: (e) => setError(e.message) });
                  }}
                  data-testid="wf-delete"
                >
                  <Trash2 className="size-3.5" aria-hidden />
                </Button>
              </div>
              {openRuns === r.id ? (
                <div className="mt-2 border-t border-border pt-2" data-testid="wf-runs" data-rule={r.id}>
                  {r.runs.length === 0 ? (
                    <p className="text-xs text-muted-foreground">Ещё не срабатывало.</p>
                  ) : (
                    <ul className="space-y-1">
                      {r.runs.map((run, i) => (
                        <li key={i} className="text-xs text-muted-foreground">
                          <span className="num mr-1.5 text-foreground">{formatLocalHM(run.time)}</span>
                          {run.summary}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Форма создания правила: имя, триггер (+интервал), условие, действие (+параметр). */
function WorkflowForm({ onSubmit, onCancel }: {
  onSubmit: (draft: Omit<WorkflowRule, "id" | "runs" | "lastRunAt">) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState("");
  const [trigger, setTrigger] = useState<WorkflowTrigger>("email.received");
  const [intervalMinutes, setIntervalMinutes] = useState(60);
  const [condField, setCondField] = useState<WorkflowConditionField>("knownSender");
  const [condOp, setCondOp] = useState<WorkflowConditionOp>("equals");
  const [condValue, setCondValue] = useState("");
  const [action, setAction] = useState<WorkflowActionType>("createLead");
  const [actionParam, setActionParam] = useState("email");

  const actions = trigger === "schedule" ? scheduleCapableActions() : (Object.keys(WORKFLOW_ACTION_LABELS) as WorkflowActionType[]);
  const safeAction = actions.includes(action) ? action : actions[0];

  return (
    <form
      className="space-y-3 rounded-sm border border-input p-3"
      onSubmit={(e) => {
        e.preventDefault();
        const trimmed = name.trim();
        if (!trimmed) return;
        onSubmit({
          name: trimmed,
          enabled: true,
          trigger,
          intervalMinutes: trigger === "schedule" ? Math.min(Math.max(intervalMinutes, WORKFLOW_INTERVAL_MIN), WORKFLOW_INTERVAL_MAX) : undefined,
          condition: condField === "none" ? null : { field: condField, op: condOp, value: condOp === "exists" || condOp === "empty" ? undefined : condValue.trim() || undefined },
          action: safeAction,
          actionParam: safeAction === "createLead" ? actionParam.trim() || undefined : safeAction === "createTask" ? actionParam.trim() || undefined : undefined
        });
      }}
      data-testid="wf-form"
    >
      <div className="space-y-1.5">
        <label htmlFor="wf-name" className="text-[13px] font-medium text-muted-foreground">Название</label>
        <input id="wf-name" className={FIELD} value={name} onChange={(e) => setName(e.target.value)} placeholder="Например: Письмо от неизвестного — создать лида" data-testid="wf-form-name" />
      </div>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="wf-trigger" className="text-[13px] font-medium text-muted-foreground">Триггер</label>
          <select id="wf-trigger" className={FIELD} value={trigger} onChange={(e) => setTrigger(e.target.value as WorkflowTrigger)} data-testid="wf-form-trigger">
            {(Object.keys(WORKFLOW_TRIGGER_LABELS) as WorkflowTrigger[]).map((t) => (
              <option key={t} value={t}>{WORKFLOW_TRIGGER_LABELS[t]}</option>
            ))}
          </select>
        </div>
        {trigger === "schedule" ? (
          <div className="space-y-1.5">
            <label htmlFor="wf-interval" className="text-[13px] font-medium text-muted-foreground">Интервал, минут (от {WORKFLOW_INTERVAL_MIN})</label>
            <input id="wf-interval" type="number" min={WORKFLOW_INTERVAL_MIN} max={WORKFLOW_INTERVAL_MAX} className={FIELD} value={intervalMinutes} onChange={(e) => setIntervalMinutes(Number(e.target.value))} data-testid="wf-form-interval" />
          </div>
        ) : null}
      </div>
      <div className="grid min-w-0 gap-3 sm:grid-cols-3">
        <div className="space-y-1.5">
          <label htmlFor="wf-cond-field" className="text-[13px] font-medium text-muted-foreground">Условие: поле</label>
          <select id="wf-cond-field" className={FIELD} value={condField} onChange={(e) => setCondField(e.target.value as WorkflowConditionField)} data-testid="wf-form-cond-field">
            {(Object.keys(WORKFLOW_CONDITION_FIELD_LABELS) as WorkflowConditionField[]).map((f) => (
              <option key={f} value={f}>{WORKFLOW_CONDITION_FIELD_LABELS[f]}</option>
            ))}
          </select>
        </div>
        {condField !== "none" ? (
          <>
            <div className="space-y-1.5">
              <label htmlFor="wf-cond-op" className="text-[13px] font-medium text-muted-foreground">Оператор</label>
              <select id="wf-cond-op" className={FIELD} value={condOp} onChange={(e) => setCondOp(e.target.value as WorkflowConditionOp)} data-testid="wf-form-cond-op">
                {(Object.keys(WORKFLOW_CONDITION_OP_LABELS) as WorkflowConditionOp[]).map((o) => (
                  <option key={o} value={o}>{WORKFLOW_CONDITION_OP_LABELS[o]}</option>
                ))}
              </select>
            </div>
            {condOp !== "exists" && condOp !== "empty" ? (
              <div className="space-y-1.5">
                <label htmlFor="wf-cond-value" className="text-[13px] font-medium text-muted-foreground">Значение</label>
                <input id="wf-cond-value" className={FIELD} value={condValue} onChange={(e) => setCondValue(e.target.value)} data-testid="wf-form-cond-value" />
              </div>
            ) : null}
          </>
        ) : null}
      </div>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="wf-action" className="text-[13px] font-medium text-muted-foreground">Действие</label>
          <select id="wf-action" className={FIELD} value={safeAction} onChange={(e) => setAction(e.target.value as WorkflowActionType)} data-testid="wf-form-action">
            {actions.map((a) => (
              <option key={a} value={a}>{WORKFLOW_ACTION_LABELS[a]}</option>
            ))}
          </select>
        </div>
        {safeAction !== "notifyManager" ? (
          <div className="space-y-1.5">
            <label htmlFor="wf-param" className="text-[13px] font-medium text-muted-foreground">
              {safeAction === "createLead" ? "Канал лида (email, telegram, phone…)" : "Исполнитель задачи"}
            </label>
            <input id="wf-param" className={FIELD} value={actionParam} onChange={(e) => setActionParam(e.target.value)} data-testid="wf-form-param" />
          </div>
        ) : null}
      </div>
      <div className="flex items-center justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel} data-testid="wf-form-cancel">Отмена</Button>
        <Button type="submit" disabled={!name.trim()} data-testid="wf-form-save">Создать</Button>
      </div>
    </form>
  );
}
