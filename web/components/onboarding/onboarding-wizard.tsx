"use client";

import { useEffect, useRef, useState } from "react";
import { Copy, Send, Sparkles } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog";
import { AGENT_TEMPLATES } from "@/lib/agent-templates";
import { requestAiReply } from "@/lib/ai-client";
import { useAgents, useAiStatus, useAuthStatus, useOnboarding, useToggleOnboarding } from "@/lib/api/hooks";
import { useRoutingRules, type RoutingBlockView } from "@/lib/api/routing-hooks";
import { buildAgentFromWizard } from "@/lib/selectors/agents";
import { ROLE_LABELS } from "@/lib/selectors/agents";
import { buildChannelRoutingRule, LLM_PRESETS, llmPresetById, splitKnowledgeTheses, widgetEmbedSnippet, type WizardChannel } from "@/lib/onboarding-wizard";
import type { Agent } from "@/lib/schemas";
import { cn } from "@/lib/utils";

/**
 * Мастер первого запуска (Волна 6, Шаг 22): пошаговый визард из 4 шагов с прогресс-баром,
 * «Пропустить» и «Назад» на каждом шаге. Открывается кнопкой «Мастер настройки» на «Обзоре»
 * и в «Справке», а также автоматически, когда администратор входит в пустой воркспейс
 * (сотрудников 0 и флаг done в localStorage не стоит — автопоказ раз на браузер).
 *   Шаг 1 «Мозг»: пресет LLM (OpenAI, OpenRouter, YandexGPT, GigaChat, локальный Ollama) +
 *   API-ключ + «Проверить связь» (PUT /api/ai/config шлюзом → POST /api/ai/check).
 *   Шаг 2 «Сотрудник и знания»: готовый ролевой шаблон (lib/agent-templates.ts) + один файл
 *   прайса/регламента (PDF/TXT ≤1 МБ) или вставленный текст → POST /api/onboarding/knowledge.
 *   Шаг 3 «Канал»: веб-виджет (PUT /api/widget/config, код вставки), Telegram-бот
 *   (POST /api/telegram/bots) или ВКонтакте (PUT /api/vk/config) + автосоздание правила
 *   маршрутизации «весь канал → сотрудник» (PUT /api/routing/rules).
 *   Шаг 4 «Живой тест»: мини-чат с созданным сотрудником (requestAiReply scope "test") —
 *   ответ с цитированием источника; «Завершить настройку» гасит шаги онбординга.
 * Честность: без сети/ключей шаги дают понятную ошибку и всегда можно пропустить.
 */

/** Ключ localStorage: автопоказ мастера выполняется один раз на браузер. */
const WIZARD_DONE_KEY = "aiws-onboarding-wizard-done";

const FIELD = "h-9 w-full rounded-sm border border-input bg-card px-2.5 text-sm focus-visible:outline-2 focus-visible:outline-ring";
const AREA = "w-full rounded-sm border border-input bg-card p-2.5 text-[13px] focus-visible:outline-2 focus-visible:outline-ring";

const STEP_TITLES = ["Мозг (LLM-провайдер)", "Первый AI-сотрудник и знания", "Подключение канала", "Живой тест (песочница)"] as const;

/** Публичный вход: кнопка «Мастер настройки» + визард; autoOpen — автопоказ в пустом воркспейсе. */
export function OnboardingWizardLauncher({ autoOpen = false, testId = "wizard-open" }: { autoOpen?: boolean; testId?: string }) {
  const [open, setOpen] = useState(false);
  const auth = useAuthStatus();
  const agents = useAgents();
  const triedRef = useRef(false);

  // Автопоказ: администратор (или открытый демо-режим) в пустом воркспейсе, раз на браузер.
  useEffect(() => {
    if (!autoOpen || triedRef.current || open) return;
    if (auth.isPending || agents.isPending) return;
    triedRef.current = true;
    const roleOk = auth.data?.mode === "open" || auth.data?.user?.role === "admin";
    let done = false;
    try {
      done = localStorage.getItem(WIZARD_DONE_KEY) === "1";
    } catch {
      done = false;
    }
    // Автопоказ только на УСПЕШНО загруженном пустом списке: ошибка сети/сервера — не «пустой воркспейс».
    if (roleOk && !done && agents.isSuccess && (agents.data?.length ?? 0) === 0) setOpen(true);
  }, [autoOpen, auth.isPending, auth.data, agents.isPending, agents.isSuccess, agents.data, open]);

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)} data-testid={testId}>
        <Sparkles className="size-4" aria-hidden />
        Мастер настройки
      </Button>
      <OnboardingWizard
        open={open}
        onClose={() => setOpen(false)}
        agents={agents.data ?? []}
        agentsReady={!agents.isPending && !agents.isError}
      />
    </>
  );
}

/* ================================================================ Каркас визарда */

interface ChatMsg {
  from: "client" | "agent";
  text: string;
  meta?: string;
}

export function OnboardingWizard({ open, onClose, agents, agentsReady }: { open: boolean; onClose: () => void; agents: Agent[]; agentsReady: boolean }) {
  const [step, setStep] = useState(1);
  const [createdId, setCreatedId] = useState<string | null>(null);

  // Сброс прогресса при переоткрытии: мастер всегда начинается с шага 1,
  // но уже созданный сотрудник остаётся (повторный прогон — добавление знаний).
  useEffect(() => {
    if (open) setStep(1);
  }, [open]);

  // Перезагрузка страницы сбрасывает локальное состояние: если в воркспейсе ровно один
  // сотрудник (типичный сценарий «создали на шаге 2, перезашли»), мастер считает его своим —
  // знания шага 2 и тест шага 4 привяжутся к нему, дубль сотрудника не создаётся.
  useEffect(() => {
    if (open && !createdId && agents.length === 1) setCreatedId(agents[0].id);
  }, [open, createdId, agents]);

  const finish = (): void => {
    try {
      localStorage.setItem(WIZARD_DONE_KEY, "1");
    } catch {
      /* приватный режим — автопоказ просто повторится */
    }
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) finish(); }}>
      <DialogContent className="max-w-2xl" data-testid="onboarding-wizard">
        <DialogHeader
          title="Мастер первого запуска"
          description={`Шаг ${step} из 4 — ${STEP_TITLES[step - 1]}`}
        />
        {/* Прогресс-бар: заполнение = доля пройденных шагов; сегменты кликабельны (вернуться). */}
        <div className="shrink-0 px-4 pb-1 sm:px-6" data-testid="wizard-progress">
          <div className="flex items-center gap-1.5" role="group" aria-label={`Прогресс настройки: шаг ${step} из 4`}>
            {[1, 2, 3, 4].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setStep(n)}
                aria-label={`Шаг ${n}: ${STEP_TITLES[n - 1]}${n < step ? " (пройден, вернуться)" : ""}`}
                className="relative h-8 flex-1 rounded-full transition-colors before:absolute before:inset-x-0 before:top-1/2 before:h-1.5 before:-translate-y-1/2 before:rounded-full before:transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                data-testid={`wizard-step-dot-${n}`}
                aria-current={n === step ? "step" : undefined}
              >
                <span
                  aria-hidden
                  className={cn(
                    "absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full transition-colors",
                    n < step ? "bg-primary" : n === step ? "bg-primary/60" : "bg-muted"
                  )}
                />
              </button>
            ))}
          </div>
          <div className="mt-1.5 flex justify-between text-[11px] text-muted-foreground">
            {STEP_TITLES.map((t, i) => (
              <span key={t} className={cn(i + 1 === step && "font-medium text-foreground")}>{t}</span>
            ))}
          </div>
        </div>
        <DialogBody>
          {step === 1 ? <StepBrain /> : null}
          {step === 2 ? <StepAgent createdId={createdId} setCreatedId={setCreatedId} agents={agents} agentsReady={agentsReady} /> : null}
          {step === 3 ? <StepChannel agentId={createdId} /> : null}
          {step === 4 ? <StepTest agentId={createdId} /> : null}
        </DialogBody>
        <DialogFooter className="flex-wrap items-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => setStep((s) => Math.max(1, s - 1))} disabled={step === 1} data-testid="wizard-back">
            Назад
          </Button>
          <span className="min-w-0 flex-1" />
          <Button variant="secondary" size="sm" onClick={() => setStep((s) => Math.min(4, s + 1))} disabled={step === 4} data-testid="wizard-skip">
            Пропустить шаг
          </Button>
          {step < 4 ? (
            <Button variant="default" size="sm" onClick={() => setStep((s) => Math.min(4, s + 1))} data-testid="wizard-next">
              Далее
            </Button>
          ) : (
            <FinishButton agentId={createdId} onFinished={finish} />
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Кнопка «Завершить настройку»: гасит шаги онбординга (agent/instruct/kb-test/channels) и закрывает мастер. */
function FinishButton({ agentId, onFinished }: { agentId: string | null; onFinished: () => void }) {
  const toggle = useToggleOnboarding();
  const steps = useOnboarding();
  return (
    <Button
      variant="default"
      size="sm"
      onClick={() => {
        for (const s of steps.data ?? []) {
          if (!s.done && ["agent", "instruct", "kb-test", "channels"].includes(s.id)) toggle.mutate({ id: s.id, done: true });
        }
        onFinished();
      }}
      data-testid="wizard-finish"
    >
      Завершить настройку{agentId ? "" : " (пропустив шаги)"}
    </Button>
  );
}

/* ================================================================ Шаг 1: Мозг */

function StepBrain() {
  const aiStatus = useAiStatus();
  const qc = useQueryClient();
  const [presetId, setPresetId] = useState<string>("openai");
  const [apiKey, setApiKey] = useState("");
  const [baseUrl, setBaseUrl] = useState(LLM_PRESETS[0].baseUrl);
  const [model, setModel] = useState(LLM_PRESETS[0].model);
  const [state, setState] = useState<{ kind: "idle" | "checking" | "ok" | "fail"; text: string }>({ kind: "idle", text: "" });

  const pick = (id: string): void => {
    setPresetId(id);
    const p = llmPresetById(id);
    if (p) {
      setBaseUrl(p.baseUrl);
      setModel(p.model);
    }
    setState({ kind: "idle", text: "" });
  };

  const check = async (): Promise<void> => {
    const preset = llmPresetById(presetId);
    setState({ kind: "checking", text: "Сохраняю конфигурацию и проверяю связь…" });
    try {
      if (!apiKey.trim() && preset?.needsKey) {
        setState({ kind: "fail", text: "Введите API-ключ провайдера — без ключа связь не проверить (или пропустите шаг)." });
        return;
      }
      // Шлюз воркспейса: существующие профили сохраняются, пресет добавляется/обновляется и становится основным.
      const gateway = aiStatus.data?.gateway ?? null;
      const existing = (gateway?.providers ?? []).filter((p) => p.name !== preset?.label);
      const providers = [
        ...existing.map((p) => ({ id: p.id, name: p.name, protocol: p.protocol, baseUrl: p.baseUrl ?? undefined, model: p.model ?? undefined, jurisdiction: p.jurisdiction, apiKey: undefined })),
        // Явный id пресета: сервер принимает его и primaryId указывает именно на новый профиль.
        { id: "wizard-llm", name: preset?.label ?? "Провайдер", protocol: preset?.protocol ?? "openai-compatible", baseUrl, model, jurisdiction: preset?.jurisdiction, ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}) }
      ];
      const put = await fetch("/api/ai/config", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ gateway: { providers, primaryId: "wizard-llm" } })
      });
      const putBody = (await put.json().catch(() => null)) as { code?: string; message?: string } | null;
      if (!put.ok) {
        setState({ kind: "fail", text: putBody?.message ?? "Конфигурация не сохранена — проверьте поля" });
        return;
      }
      const res = await fetch("/api/ai/check", { method: "POST", headers: { "content-type": "application/json" } });
      const body = (await res.json().catch(() => null)) as { ok?: boolean; message?: string; detail?: string; provider?: string; model?: string } | null;
      if (body?.ok) {
        setState({ kind: "ok", text: `Связь есть: ${body.provider ?? "провайдер"}${body.model ? `, модель ${body.model}` : ""}. ${body.detail ?? ""}` });
        void qc.invalidateQueries({ queryKey: ["aiConfig"] });
      } else {
        setState({ kind: "fail", text: body?.message ?? body?.detail ?? "Проверка не прошла — проверьте ключ и адрес" });
      }
    } catch (e) {
      setState({ kind: "fail", text: e instanceof Error ? e.message : "Неизвестная ошибка проверки" });
    }
  };

  return (
    <div className="space-y-3 py-3" data-testid="wizard-step-1">
      <p className="text-[13px] text-muted-foreground">
        Выберите LLM-провайдера — «мозг» AI-сотрудников. Ключ сохраняется в зашифрованных секретах воркспейса и в браузере
        виден только маской. Можно пропустить и настроить позже в «Настройках → API».
      </p>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Пресет LLM-провайдера">
        {LLM_PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            role="radio"
            aria-checked={presetId === p.id}
            onClick={() => pick(p.id)}
            className={cn(
              "rounded-chip border px-2.5 py-1.5 text-[13px]",
              presetId === p.id ? "border-primary bg-accent-soft font-medium" : "border-border bg-card"
            )}
            data-testid={`wizard-llm-${p.id}`}
          >
            {p.label}
          </button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground" data-testid="wizard-llm-note">{llmPresetById(presetId)?.note}</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="grid gap-1 text-[13px] text-muted-foreground">
          API-ключ {llmPresetById(presetId)?.needsKey ? "" : "(не требуется)"}
          <input
            type="password"
            autoComplete="new-password"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder="Вставьте ключ провайдера"
            aria-label="API-ключ провайдера"
            className={FIELD}
            data-testid="wizard-llm-key"
          />
        </label>
        <label className="grid gap-1 text-[13px] text-muted-foreground">
          Модель
          <input type="text" value={model} onChange={(e) => setModel(e.target.value)} aria-label="Модель" className={FIELD} data-testid="wizard-llm-model" />
        </label>
        <label className="grid gap-1 text-[13px] text-muted-foreground sm:col-span-2">
          Base URL
          <input type="text" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} aria-label="Base URL провайдера" className={FIELD} data-testid="wizard-llm-url" />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="secondary" onClick={() => void check()} disabled={state.kind === "checking"} data-testid="wizard-llm-check">
          {state.kind === "checking" ? "Проверяю…" : "Проверить связь"}
        </Button>
      </div>
      {state.text ? (
        <p role={state.kind === "fail" ? "alert" : "status"} className={cn("text-xs", state.kind === "fail" ? "text-destructive" : "text-muted-foreground")} data-testid="wizard-llm-result" aria-live="polite">
          {state.text}
        </p>
      ) : null}
    </div>
  );
}

/* ================================================================ Шаг 2: Сотрудник и знания */

function StepAgent({ createdId, setCreatedId, agents, agentsReady }: { createdId: string | null; setCreatedId: (id: string) => void; agents: Agent[]; agentsReady: boolean }) {
  const qc = useQueryClient();
  const [templateId, setTemplateId] = useState<string>(AGENT_TEMPLATES[0].id);
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<{ kind: "idle" | "ok" | "fail"; text: string }>({ kind: "idle", text: "" });
  const theses = text.trim() ? splitKnowledgeTheses(text) : [];

  const template = AGENT_TEMPLATES.find((t) => t.id === templateId) ?? AGENT_TEMPLATES[0];

  const create = async (): Promise<void> => {
    setBusy(true);
    setState({ kind: "idle", text: "" });
    try {
      let agentId = createdId;
      if (!agentId) {
        // Создание сотрудника из шаблона: та же сборка, что в мастере «Сотрудников» (buildAgentFromWizard).
        const agent = buildAgentFromWizard(
          { name: template.name, role: template.role, instruction: template.instruction, knowledge: [], channels: [], ...(template.booking ? { booking: true } : {}) },
          agents
        );
        const res = await fetch("/api/collections/agents", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(agent)
        });
        const body = (await res.json().catch(() => null)) as { id?: string; message?: string } | null;
        if (!res.ok || !body?.id) {
          setState({ kind: "fail", text: body?.message ?? "Сотрудник не создан — проверьте данные" });
          return;
        }
        agentId = body.id;
        setCreatedId(agentId);
        void qc.invalidateQueries({ queryKey: ["agents"] });
      }
      // Знания: один файл (PDF/TXT ≤1 МБ) или вставленный текст → тезисы в agent.knowledge.
      if (file || text.trim()) {
        const form = new FormData();
        form.set("agentId", agentId);
        if (file) form.set("file", file);
        if (text.trim()) form.set("text", text.trim());
        const res = await fetch("/api/onboarding/knowledge", { method: "POST", body: form });
        const body = (await res.json().catch(() => null)) as { added?: number; truncated?: number; count?: number; message?: string } | null;
        if (!res.ok) {
          setState({ kind: "fail", text: body?.message ?? "Знания не загрузились" });
          return;
        }
        setState({
          kind: "ok",
          text: `Сотрудник «${template.name}» создан; тезисов знаний добавлено: ${body?.added ?? 0} (всего ${body?.count ?? 0})${body?.truncated ? `, не влезло ${body.truncated} — лимит 100 на сотрудника` : ""}.`
        });
      } else {
        setState({ kind: "ok", text: `Сотрудник «${template.name}» создан. Загрузите прайс/регламент файлом или вставьте текст — шаг можно и пропустить.` });
      }
    } catch (e) {
      setState({ kind: "fail", text: e instanceof Error ? e.message : "Неизвестная ошибка" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3 py-3" data-testid="wizard-step-2">
      <p className="text-[13px] text-muted-foreground">
        Выберите готовый ролевой шаблон — он подставит инструкцию и безопасный режим согласования. Затем загрузите один файл
        прайса/регламента (PDF/TXT до 1 МБ) или вставьте текст — база знаний привяжется к этому сотруднику.
      </p>
      <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Ролевой шаблон сотрудника">
        {AGENT_TEMPLATES.map((t) => (
          <button
            key={t.id}
            type="button"
            role="radio"
            aria-checked={templateId === t.id}
            onClick={() => setTemplateId(t.id)}
            className={cn(
              "rounded-sm border p-2.5 text-left",
              templateId === t.id ? "border-primary bg-accent-soft" : "border-border bg-card"
            )}
            data-testid={`wizard-template-${t.id}`}
          >
            <span className="block text-[13px] font-medium">{t.name}</span>
            <span className="block text-xs text-muted-foreground">{ROLE_LABELS[t.role]} · {t.description}</span>
          </button>
        ))}
      </div>
      <label className="grid gap-1 text-[13px] text-muted-foreground">
        Файл прайса/регламента (PDF или текст, до 1 МБ)
        <input
          type="file"
          accept=".pdf,.txt,.md,.csv,application/pdf,text/plain"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          aria-label="Файл прайса или регламента"
          className="text-[13px] text-muted-foreground file:mr-2 file:rounded-sm file:border file:border-input file:bg-card file:px-2 file:py-1 file:text-[13px]"
          data-testid="wizard-knowledge-file"
        />
      </label>
      <label className="grid gap-1 text-[13px] text-muted-foreground">
        Или вставьте текст знаний ({theses.length > 0 ? `тезисов: ${theses.length}` : "необязательно"})
        <textarea
          rows={5}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={"Копия прайса или регламента…\nНапример:\n«Консультация — 2 000 ₽\nЛаминирование — 3 500 ₽»"}
          aria-label="Текст знаний"
          className={AREA}
          data-testid="wizard-knowledge-text"
        />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={() => void create()} disabled={busy || !agentsReady} data-testid="wizard-agent-create">
          {busy ? "Сохраняю…" : createdId ? "Загрузить знания в созданного сотрудника" : "Создать сотрудника и загрузить знания"}
        </Button>
        {createdId ? <span className="text-xs text-muted-foreground">Сотрудник создан (id {createdId})</span> : null}
      </div>
      {state.text ? (
        <p role={state.kind === "fail" ? "alert" : "status"} className={cn("text-xs", state.kind === "fail" ? "text-destructive" : "text-muted-foreground")} data-testid="wizard-agent-result" aria-live="polite">
          {state.text}
        </p>
      ) : null}
    </div>
  );
}

/* ================================================================ Шаг 3: Канал */

const CHANNEL_OPTIONS: Array<{ id: WizardChannel; label: string; note: string }> = [
  { id: "widget", label: "Веб-виджет для сайта", note: "Готовый код вставки — чат появляется на вашем сайте." },
  { id: "telegram", label: "Telegram-бот", note: "Токен из @BotFather; локально работает long polling." },
  { id: "vk", label: "ВКонтакте (сообщество)", note: "Callback API сообщества: токен, строка подтверждения, секрет." }
];

function StepChannel({ agentId }: { agentId: string | null }) {
  const qc = useQueryClient();
  const routing = useRoutingRules();
  const [channel, setChannel] = useState<WizardChannel>("widget");
  // widget
  const [widgetToken, setWidgetToken] = useState<string | null>(null);
  // telegram
  const [botName, setBotName] = useState("Бот первого запуска");
  const [botToken, setBotToken] = useState("");
  // vk
  const [vkGroupId, setVkGroupId] = useState("");
  const [vkToken, setVkToken] = useState("");
  const [vkConfirm, setVkConfirm] = useState("");
  const [vkSecret, setVkSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<{ kind: "idle" | "ok" | "fail"; text: string }>({ kind: "idle", text: "" });

  /** Автоправило «весь канал → сотрудник»: аккуратно дописывается к существующим правилам. */
  const addRouting = async (id: WizardChannel, extra: { botId?: string; accountId?: string }): Promise<string | null> => {
    if (!agentId) return null;
    const block: RoutingBlockView = routing.data ?? { rules: [] };
    const rule = buildChannelRoutingRule(id, agentId, extra, block.rules.map((r) => r.id));
    const next: RoutingBlockView = { rules: [...block.rules, rule], ...(block.defaultAgentId ? {} : { defaultAgentId: agentId }) };
    const res = await fetch("/api/routing/rules", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(next)
    });
    const body = (await res.json().catch(() => null)) as { message?: string } | null;
    if (!res.ok) throw new Error(body?.message ?? "Правило маршрутизации не создано");
    void qc.invalidateQueries({ queryKey: ["routing-rules"] });
    return rule.id;
  };

  const connect = async (): Promise<void> => {
    setBusy(true);
    setState({ kind: "idle", text: "" });
    try {
      if (channel === "widget") {
        // Токен уже создан раньше (демо-данные, повторный прогон) — не пересоздаём: ссылки не ломаются.
        const existing = await fetch("/api/widget/config", { headers: { "content-type": "application/json" } });
        const existingBody = (await existing.json().catch(() => null)) as { token?: string | null } | null;
        let token = existingBody?.token ?? null;
        if (!token) {
          const res = await fetch("/api/widget/config", {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ generateToken: true, enabled: true })
          });
          const body = (await res.json().catch(() => null)) as { token?: string; message?: string } | null;
          if (!res.ok || !body?.token) throw new Error(body?.message ?? "Токен виджета не создан");
          token = body.token;
        }
        setWidgetToken(token);
        const ruleId = await addRouting("widget", {});
        setState({
          kind: "ok",
          text: `Виджет подключён: /widget/${token.slice(0, 8)}…${ruleId ? `, правило маршрутизации «${ruleId}» ведёт входящие на сотрудника` : " (сотрудника нет — правило не создано, вернитесь к шагу 2)"}. Код вставки ниже.`
        });
        void qc.invalidateQueries({ queryKey: ["widgetConfig"] });
      } else if (channel === "telegram") {
        if (!botToken.trim()) throw new Error("Введите токен бота из @BotFather");
        const res = await fetch("/api/telegram/bots", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ name: botName.trim() || "Бот", token: botToken.trim() })
        });
        const body = (await res.json().catch(() => null)) as { id?: string; message?: string } | null;
        if (!res.ok || !body?.id) throw new Error(body?.message ?? "Бот не создан");
        const ruleId = await addRouting("telegram", { botId: body.id });
        setState({
          kind: "ok",
          text: `Бот добавлен${ruleId ? `, правило маршрутизации «${ruleId}» ведёт его сообщения на сотрудника` : " (сотрудника нет — правило не создано, вернитесь к шагу 2)"}. Локально бот работает через long polling, боевой webhook — в «Настройках → Telegram».`
        });
        void qc.invalidateQueries({ queryKey: ["tgBots"] });
      } else {
        if (!vkGroupId.trim() || !vkToken.trim() || !vkConfirm.trim() || !vkSecret.trim()) {
          throw new Error("Для ВКонтакте заполните все четыре поля: ID сообщества, токен, строка подтверждения, секретный ключ");
        }
        const res = await fetch("/api/vk/config", {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ vk: { groupId: vkGroupId.trim(), accessToken: vkToken.trim(), confirmationCode: vkConfirm.trim(), secretKey: vkSecret.trim() } })
        });
        const body = (await res.json().catch(() => null)) as { message?: string } | null;
        if (!res.ok) throw new Error(body?.message ?? "Настройки ВКонтакте не сохранены");
        const ruleId = await addRouting("vk", { accountId: vkGroupId.trim() });
        setState({
          kind: "ok",
          text: `ВКонтакте сохранён${ruleId ? `, правило маршрутизации «${ruleId}» ведёт сообщения сообщества на сотрудника` : " (сотрудника нет — правило не создано, вернитесь к шагу 2)"}. Вставьте URL вебхука (карточка «ВКонтакте» в Интеграциях) в настройки Callback API сообщества.`
        });
      }
    } catch (e) {
      setState({ kind: "fail", text: e instanceof Error ? e.message : "Неизвестная ошибка" });
    } finally {
      setBusy(false);
    }
  };

  const snippet = widgetToken ? widgetEmbedSnippet(typeof window !== "undefined" ? window.location.origin : "", widgetToken) : null;
  const copySnippet = async (): Promise<void> => {
    if (!snippet) return;
    try {
      await navigator.clipboard.writeText(snippet);
      setState({ kind: "ok", text: "Код вставки скопирован в буфер обмена." });
    } catch {
      setState({ kind: "fail", text: "Браузер не дал доступ к буферу — скопируйте код вручную." });
    }
  };

  return (
    <div className="space-y-3 py-3" data-testid="wizard-step-3">
      <p className="text-[13px] text-muted-foreground">
        Выберите основной канал — куда клиенты пишут сотруднику{agentId ? "" : " (сотрудника с шага 2 нет: канал подключится без правила маршрутизации)"}.
      </p>
      <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Канал подключения">
        {CHANNEL_OPTIONS.map((c) => (
          <button
            key={c.id}
            type="button"
            role="radio"
            aria-checked={channel === c.id}
            onClick={() => { setChannel(c.id); setState({ kind: "idle", text: "" }); }}
            className={cn(
              "rounded-sm border p-2.5 text-left",
              channel === c.id ? "border-primary bg-accent-soft" : "border-border bg-card"
            )}
            data-testid={`wizard-channel-${c.id}`}
          >
            <span className="block text-[13px] font-medium">{c.label}</span>
            <span className="block text-xs text-muted-foreground">{c.note}</span>
          </button>
        ))}
      </div>
      {channel === "widget" ? (
        <p className="text-xs text-muted-foreground">
          Нажмите «Подключить канал» — токен создан, правило маршрутизации появится автоматически, а код вставки можно скопировать на сайт.
        </p>
      ) : null}
      {channel === "telegram" ? (
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="grid gap-1 text-[13px] text-muted-foreground">
            Название бота
            <input type="text" value={botName} onChange={(e) => setBotName(e.target.value)} aria-label="Название бота" className={FIELD} data-testid="wizard-tg-name" />
          </label>
          <label className="grid gap-1 text-[13px] text-muted-foreground">
            Токен из @BotFather
            <input type="password" autoComplete="new-password" value={botToken} onChange={(e) => setBotToken(e.target.value)} aria-label="Токен Telegram-бота" className={FIELD} data-testid="wizard-tg-token" />
          </label>
        </div>
      ) : null}
      {channel === "vk" ? (
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="grid gap-1 text-[13px] text-muted-foreground">
            ID сообщества (без минуса)
            <input type="text" value={vkGroupId} onChange={(e) => setVkGroupId(e.target.value)} aria-label="ID сообщества ВКонтакте" className={FIELD} data-testid="wizard-vk-group" />
          </label>
          <label className="grid gap-1 text-[13px] text-muted-foreground">
            Токен сообщества (scopes: messages, manage)
            <input type="password" autoComplete="new-password" value={vkToken} onChange={(e) => setVkToken(e.target.value)} aria-label="Токен сообщества ВКонтакте" className={FIELD} data-testid="wizard-vk-token" />
          </label>
          <label className="grid gap-1 text-[13px] text-muted-foreground">
            Строка подтверждения
            <input type="password" autoComplete="new-password" value={vkConfirm} onChange={(e) => setVkConfirm(e.target.value)} aria-label="Строка подтверждения VK" className={FIELD} data-testid="wizard-vk-confirm" />
          </label>
          <label className="grid gap-1 text-[13px] text-muted-foreground">
            Секретный ключ Callback API
            <input type="password" autoComplete="new-password" value={vkSecret} onChange={(e) => setVkSecret(e.target.value)} aria-label="Секретный ключ VK" className={FIELD} data-testid="wizard-vk-secret" />
          </label>
        </div>
      ) : null}
      <Button size="sm" onClick={() => void connect()} disabled={busy} data-testid="wizard-channel-connect">
        {busy ? "Подключаю…" : "Подключить канал"}
      </Button>
      {state.text ? (
        <p role={state.kind === "fail" ? "alert" : "status"} className={cn("text-xs", state.kind === "fail" ? "text-destructive" : "text-muted-foreground")} data-testid="wizard-channel-result" aria-live="polite">
          {state.text}
        </p>
      ) : null}
      {snippet ? (
        <div className="space-y-1.5 rounded-sm border border-border bg-muted/40 p-2.5" data-testid="wizard-widget-snippet-box">
          <p className="text-xs font-medium">Код вставки на сайт:</p>
          <code className="block overflow-x-auto whitespace-pre rounded-sm bg-card px-2 py-1.5 text-[11.5px]" data-testid="wizard-widget-snippet">{snippet}</code>
          <Button size="sm" variant="secondary" onClick={() => void copySnippet()} data-testid="wizard-widget-copy">
            <Copy className="size-3.5" aria-hidden />
            Скопировать код
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/* ================================================================ Шаг 4: Живой тест */

function StepTest({ agentId }: { agentId: string | null }) {
  const [messages, setMessages] = useState<ChatMsg[]>([
    { from: "agent", text: agentId ? "Песочница готова. Напишите вопрос клиента — сотрудник ответит по загруженным знаниям." : "Сначала создайте сотрудника на шаге 2 (или пропустите — тест можно пройти позже во вкладке «Тест» карточки сотрудника)." }
  ]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    listRef.current?.lastElementChild?.scrollIntoView({ block: "nearest" });
  }, [messages]);

  const send = (): void => {
    const text = input.trim();
    if (!text || busy) return;
    if (!agentId) {
      setMessages((prev) => [...prev, { from: "client", text }, { from: "agent", text: "Сотрудник ещё не создан — вернитесь к шагу 2 и создайте его, затем спросите снова." }]);
      setInput("");
      return;
    }
    setInput("");
    setBusy(true);
    setMessages((prev) => [...prev, { from: "client", text }, { from: "agent", text: "…" }]);
    requestAiReply({ scope: "test", agentId, message: text })
      .then((r) => {
        setMessages((prev) => {
          const copy = [...prev];
          const last = copy.length - 1;
          if (copy[last]?.from === "agent") copy[last] = { from: "agent", text: r.text, meta: r.note };
          return copy;
        });
      })
      .catch((e: Error) => {
        setMessages((prev) => {
          const copy = [...prev];
          const last = copy.length - 1;
          if (copy[last]?.from === "agent") copy[last] = { from: "agent", text: e.message, meta: "честная ошибка — без выдуманных ответов" };
          return copy;
        });
      })
      .finally(() => setBusy(false));
  };

  return (
    <div className="space-y-3 py-3" data-testid="wizard-step-4">
      <p className="text-[13px] text-muted-foreground">
        Мини-чат с созданным сотрудником: спросите по загруженному прайсу/регламенту — ответ придёт с указанием источника
        («источник: «…»»). Без настроенного LLM ответ будет честной ошибкой — это нормально, вернитесь к шагу 1.
      </p>
      <ul ref={listRef} className="flex max-h-60 min-w-0 flex-col gap-2 overflow-y-auto rounded-card border border-border p-3" data-testid="wizard-test-chat" aria-label="Тестовый чат песочницы">
        {messages.map((m, i) => (
          <li key={i} className={cn("max-w-[85%] rounded-card px-3 py-2 text-[13px]", m.from === "client" ? "self-end bg-accent-soft" : "self-start bg-muted")}>
            <span className="section-label mb-0.5 block">{m.from === "client" ? "Клиент" : "Сотрудник"}</span>
            {m.text}
            {m.meta ? <span className="mt-1 block text-xs text-muted-foreground" data-testid="wizard-test-note">{m.meta}</span> : null}
          </li>
        ))}
      </ul>
      <form className="flex min-w-0 gap-2" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Сообщение от клиента…"
          aria-label="Тестовое сообщение"
          className="h-9 min-w-0 flex-1 rounded-sm border border-input bg-card px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring"
          data-testid="wizard-test-input"
        />
        <Button type="submit" variant="default" size="sm" disabled={busy} data-testid="wizard-test-send">
          <Send aria-hidden />
          Отправить
        </Button>
      </form>
    </div>
  );
}
