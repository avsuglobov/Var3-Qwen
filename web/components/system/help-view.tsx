"use client";

import { BookOpen, Mail, MessageCircle, Send } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { OnboardingWizardLauncher } from "@/components/onboarding/onboarding-wizard";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useAuthStatus, useIntegrationRuns, useIntegrations } from "@/lib/api/hooks";
import { requestAiReply } from "@/lib/ai-client";
import { adapterOf } from "@/lib/integrations/adapters";
import { HELP_INITIAL, HELP_WHO, integrationRunStateText, integrationRunStateTone } from "@/lib/selectors/system";
import { SETUP_FEATURES, WIP_FEATURES, type WipItem } from "@/lib/wip";
import { cn } from "@/lib/utils";
import { canReadIntegrationRuns } from "@/lib/selectors/nav-indicators";

interface ChatMsg {
  from: "ai" | "human";
  text: string;
  meta: string;
}

/**
 * Раздел «Справка» (этап 3, финальная группа; до блока 3.3 — «Помощь») — поведение help() прототипа: карточка
 * «Поддержка» (чипы каналов связи) и «Чат обучения». Email честно помечен «Подключается на бэкенде» — адрес не выдумывается.
 * Этап 32: карточка «Статус функций» — инвентарь «В разработке» из единого реестра
 * lib/wip.ts (две группы: «В разработке» и «Требует настройки»); бейдж чата поддержки
 * тоже читается из реестра.
 * Волна 1 (Шаг 3): чат обучения подключён к бэкенду — /api/ai/reply scope "boss"
 * (AI-РОП отвечает на вопросы руководителя о работе с приложением по настроенному провайдеру);
 * без провайдера — та же честная ошибка «в разработке», что и в других AI-точках.
 */
export function HelpView() {
  const [messages, setMessages] = useState<ChatMsg[]>([{ from: "ai", text: HELP_INITIAL, meta: HELP_WHO }]);
  const [value, setValue] = useState("");
  const [typing, setTyping] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const authQ = useAuthStatus();
  const canReadIntegrations = authQ.isSuccess && canReadIntegrationRuns(authQ.data?.user?.role, authQ.data?.mode);

  // Лента прокручена к последнему сообщению (как chat-scroll прототипа)
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, typing]);

  const send = (): void => {
    const text = value.trim();
    if (!text || typing) return;
    setMessages((prev) => [...prev, { from: "human", text, meta: "Вы" }]);
    setValue("");
    setTyping(true);
    // Минимальное время «печатает…» (400 мс): честная индикация работы, как bindChat прототипа.
    const minDelay = new Promise((resolve) => setTimeout(resolve, 400));
    Promise.all([requestAiReply({ scope: "boss", message: text }), minDelay])
      .then(([r]) => {
        setMessages((prev) => [...prev, { from: "ai", text: r.text, meta: r.note }]);
      })
      .catch((e: Error) => {
        // Честность: ошибка провайдера/контура показывается текстом, не выдуманным ответом.
        setMessages((prev) => [...prev, { from: "ai", text: e.message, meta: HELP_WHO }]);
      })
      .finally(() => setTyping(false));
  };

  return (
    <div className="min-w-0 space-y-6">
      {/* Волна 6 (Шаг 22): «Мастер настройки» — вход в визард первого запуска из «Справки». */}
      <PageHeader title="Справка" description="Поддержка и чат обучения" actions={<OnboardingWizardLauncher testId="help-wizard-open" />} />

      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-2">
        <Card>
          <CardContent>
            <h2 className="section-label mb-3">Поддержка</h2>
            <div className="space-y-3">
              {/* Волна 4 (Шаг 15): честный блок вместо бейджа «В разработке» — отдельного чата
                  поддержки нет, обращения идут через настроенные каналы; выдуманного email нет. */}
              <div className="space-y-2 rounded-sm bg-card p-3" data-testid="help-support-chat">
                <p className="flex items-center gap-1.5 text-[13px] font-medium">
                  <MessageCircle className="size-3.5" aria-hidden />
                  Поддержка — через ваши каналы
                </p>
                <p className="text-xs text-muted-foreground">
                  Отдельного чата поддержки нет и он не прячется: обращения клиентов принимают настроенные каналы — почта
                  (IMAP-канал в «Каналах и интеграциях») и Telegram-боты (в том числе боевая схема с вебхуком). Для команды здесь
                  же есть чат обучения с ИИ (справа); при сбое ИИ ответ честно уходит менеджеру через «Передачу менеджеру».
                </p>
              </div>
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-chip border border-border bg-card px-2.5 py-1 text-xs" data-testid="help-support-email">
                  <Mail className="size-3.5" aria-hidden />
                  Email
                </span>
                <span className="text-xs text-muted-foreground">Подключается на бэкенде</span>
              </div>
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-chip border border-border bg-card px-2.5 py-1 text-xs" data-testid="help-support-articles">
                  <BookOpen className="size-3.5" aria-hidden />
                  База статей
                </span>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent>
            <h2 className="section-label mb-3">Чат обучения</h2>
            <div className="flex flex-col overflow-hidden rounded-sm border border-border">
              <div ref={listRef} className="flex h-60 flex-col gap-2.5 overflow-y-auto p-3" data-testid="help-chat" aria-live="polite">
                {messages.map((m, i) => (
                  <div
                    key={i}
                    className={cn(
                      "max-w-[85%] rounded-chip px-3 py-2 text-[13px]",
                      m.from === "ai" ? "self-start border border-border bg-card" : "self-end bg-primary text-primary-foreground"
                    )}
                    data-testid={m.from === "ai" ? "help-msg-ai" : "help-msg-human"}
                  >
                    {m.text}
                    <div className={cn("mt-0.5 text-xs", m.from === "ai" ? "text-muted-foreground" : "text-primary-foreground/80")}>
                      {m.meta}
                    </div>
                  </div>
                ))}
                {typing ? (
                  <div className="self-start px-3 py-2 text-[12px] text-muted-foreground" data-testid="help-typing" role="status">
                    {HELP_WHO} печатает…
                  </div>
                ) : null}
              </div>
              <div className="flex items-center gap-2 border-t border-border p-2.5">
                <input
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); send(); } }}
                  placeholder="Ваш вопрос…"
                  aria-label="Сообщение в чат обучения"
                  className="h-9 min-w-0 flex-1 rounded-sm border border-input bg-card px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring"
                  data-testid="help-input"
                />
                <Button size="sm" onClick={send} aria-label="Отправить" data-testid="help-send">
                  <Send className="size-4" aria-hidden />
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent>
          <h2 className="section-label mb-3">Статус функций</h2>
          <p className="mb-4 text-xs text-muted-foreground">
            Честный инвентарь ограничений версии — единый реестр статусов функций: пометки в разделах приложения читаются из него же.
          </p>
          <div className="grid min-w-0 gap-5 lg:grid-cols-2" data-testid="help-status">
            <StatusGroup label="В разработке" items={WIP_FEATURES} testId="help-status-wip" />
            <StatusGroup label="Требует настройки" items={SETUP_FEATURES} testId="help-status-setup" />
          </div>
          {/* R5, пункт 2: живое состояние интеграций с адаптерами — тот же честный расчёт
              getIntegrationStatus по журналу прогонов, что и на карточках «Интеграций». */}
          {canReadIntegrations ? <IntegrationsLiveStatus /> : null}
        </CardContent>
      </Card>
    </div>
  );
}

/** Группа инвентаря: заголовок + список пунктов реестра (раздел · функция · пояснение). */
function StatusGroup({ label, items, testId }: { label: string; items: readonly WipItem[]; testId: string }) {
  return (
    <section className="min-w-0" aria-labelledby={testId} data-testid={testId}>
      <h3 id={testId} className="mb-2 text-sm font-medium">{label}</h3>
      <ul className="space-y-2.5">
        {items.map((item) => (
          <li key={item.id} className="min-w-0" data-testid={`help-status-${item.id}`}>
            <p className="text-[13px] font-medium">
              {item.title}
              <span className="ml-2 text-xs font-normal text-muted-foreground">· {item.area}</span>
            </p>
            <p className="text-xs text-muted-foreground">{item.note}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Живое состояние интеграций с адаптерами (R5, пункт 2): в «Статусе функций» виден тот же
 * честный статус из журнала прогонов (getIntegrationStatus — 24 ч порог «Работает», последняя
 * ошибка), что и на карточках «Интеграций». Не реестр wip.ts (он про ограничения версии),
 * а операционное состояние: ошибки показываются текстом, не только точкой.
 */
function IntegrationsLiveStatus() {
  const integrationsQ = useIntegrations();
  const runsQ = useIntegrationRuns();
  const items = (integrationsQ.data ?? [])
    .filter((it) => adapterOf(it.id) !== null)
    .map((it) => ({ id: it.id, name: it.name, status: runsQ.data?.statuses?.[it.id] ?? null }));
  if (items.length === 0) return null;
  return (
    <section className="mt-5 min-w-0 border-t border-border pt-4" aria-labelledby="help-status-integrations" data-testid="help-status-integrations">
      <h3 id="help-status-integrations" className="mb-2 text-sm font-medium">Состояние интеграций</h3>
      <p className="mb-2.5 text-xs text-muted-foreground">
        Операционное состояние интеграций с адаптерами — из журнала прогонов, как на карточках «Интеграций»:
        «Работает» — успешный прогон за последние 24 ч, «Давно не запускалась» — успех старше,
        «Не настроено» — ключей нет, «Ключи введены, связь не проверялась» — ключи есть, прогонов не было.
      </p>
      <ul className="space-y-2">
        {items.map(({ id, name, status }) => (
          <li key={id} className="min-w-0" data-testid={`help-int-status-${id}`}>
            <p className="flex min-w-0 flex-wrap items-center gap-1.5 text-[13px]">
              <span
                className={cn(
                  "size-1.5 shrink-0 rounded-full",
                  integrationRunStateTone(status?.state ?? "idle") === "status" ? "bg-status" : integrationRunStateTone(status?.state ?? "idle") === "critical" ? "bg-critical" : "bg-muted-foreground"
                )}
                aria-hidden
              />
              <span className="font-medium">{name}</span>
              <span className="text-muted-foreground">· {integrationRunStateText(status?.state ?? "idle", status?.hasKeys)}</span>
              {status?.lastError ? (
                <span className="inline-flex min-w-0 items-center gap-1 text-xs" data-testid={`help-int-error-${id}`}>
                  <span className="size-1.5 shrink-0 rounded-full bg-critical" aria-hidden />
                  <span className="min-w-0 truncate text-foreground">последняя ошибка: {status.lastError.message}</span>
                </span>
              ) : null}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
