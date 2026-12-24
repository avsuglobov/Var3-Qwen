"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, GraduationCap, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { fetchAiStatus, requestAiReply, type AiStatus } from "@/lib/ai-client";
import { useTeachAgent } from "@/lib/api/teach-hooks";
import { cn } from "@/lib/utils";

interface ChatMessage {
  from: "client" | "agent";
  text: string;
  /** Пометка источника (этап 16): «модель: …» или причина ошибки. */
  note?: string;
}

const GREETING = "Готов к проверке. Напишите реплику клиента — ответит настроенный AI-сотрудник.";

/**
 * Вкладка «Тест»: чат с сотрудником. Ответ даёт серверный маршрут /api/ai/reply настоящим
 * провайдером; без настроенного провайдера (этап 31 «Чистый старт») — честная ошибка
 * «в разработке», демо-подмены ответов нет.
 * Волна 1 (Шаг 3) — обучающий цикл: под каждым ответом сотрудника кнопка «Обучить» — вопрос
 * клиента и исправленный ответ сохраняются тезисом «Вопрос: … Ответ: …» в базу знаний
 * сотрудника (POST /api/ai/teach); сразу после сохранения здесь же можно пере-спросить —
 * новый ответ строится уже с учётом добавленного знания.
 */
export function AgentTestChatCard({ agentId }: { agentId: string }) {
  const [messages, setMessages] = useState<ChatMessage[]>([{ from: "agent", text: GREETING }]);
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const sendingRef = useRef(false);
  const [aiStatus, setAiStatus] = useState<AiStatus | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  /** Индекс сообщения сотрудника, на котором открыт обучающий цикл (null — закрыт). */
  const [teachFor, setTeachFor] = useState<number | null>(null);
  const [teachQuestion, setTeachQuestion] = useState("");
  const [teachAnswer, setTeachAnswer] = useState("");
  const [teachFeedback, setTeachFeedback] = useState<string | null>(null);
  const teach = useTeachAgent();

  useEffect(() => {
    fetchAiStatus()
      .then(setAiStatus)
      .catch(() => setAiStatus({ configured: false, provider: null, model: null, apiKeyMask: null }));
  }, []);

  // Последнее сообщение всегда видно
  useEffect(() => {
    listRef.current?.lastElementChild?.scrollIntoView({ block: "nearest" });
  }, [messages]);

  const send = () => {
    const text = input.trim();
    if (!text || sendingRef.current) return;
    sendingRef.current = true;
    setIsSending(true);
    setInput("");
    setTeachFor(null);
    setTeachFeedback(null);
    setMessages((prev) => [...prev, { from: "client", text }, { from: "agent", text: "…" }]);
    requestAiReply({ scope: "test", agentId, message: text })
      .then((r) => {
        setMessages((prev) => {
          const copy = [...prev];
          const last = copy.length - 1;
          if (copy[last]?.from === "agent") copy[last] = { ...copy[last], text: r.text, note: r.note };
          return copy;
        });
      })
      .catch((e: Error) => {
        // Этап 31: без провайдера — честное «в разработке»; при сбое вызова — его причина.
        setMessages((prev) => {
          const copy = [...prev];
          const last = copy.length - 1;
          if (copy[last]?.from === "agent") copy[last] = { ...copy[last], text: e.message };
          return copy;
        });
      })
      .finally(() => {
        sendingRef.current = false;
        setIsSending(false);
      });
  };

  /** Открыть форму обучения на ответе сотрудника: вопрос — последняя реплика клиента перед ним. */
  const openTeach = (index: number): void => {
    const agentText = messages[index]?.text ?? "";
    let question = "";
    for (let i = index - 1; i >= 0; i -= 1) {
      if (messages[i]?.from === "client") {
        question = messages[i]!.text;
        break;
      }
    }
    setTeachFor(index);
    setTeachQuestion(question);
    setTeachAnswer(agentText);
    setTeachFeedback(null);
  };

  const submitTeach = (): void => {
    if (!teachQuestion.trim() || !teachAnswer.trim() || teachFor === null) return;
    teach.mutate(
      { agentId, question: teachQuestion.trim(), answer: teachAnswer.trim() },
      {
        onSuccess: (res) => {
          setTeachFeedback(
            res.duplicate
              ? "Такой тезис уже есть в базе знаний сотрудника."
              : `Знание сохранено (тезис ${res.count}): спросите то же самое ещё раз — ответ учтёт правку.`
          );
          setTeachFor(null);
        },
        onError: (e) => setTeachFeedback(e.message)
      }
    );
  };

  return (
    <div className="space-y-3">
      {aiStatus?.configured ? (
        <p className="text-xs text-muted-foreground" data-testid="test-chat-ai-note">
          Ответы через LLM ({aiStatus.model ? `модель ${aiStatus.model}` : aiStatus.provider}); ключ провайдера задаётся в Настройках → API и в браузере виден только маской.
        </p>
      ) : (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground" data-testid="test-chat-ai-note">
          <AlertTriangle className="size-3.5 shrink-0 text-critical" aria-hidden />
          Ответы ИИ — в разработке: подключите LLM-провайдера (Настройки → API).
        </p>
      )}
      <ul ref={listRef} className="flex max-h-72 min-w-0 flex-col gap-2 overflow-y-auto rounded-card border border-border p-3" data-testid="agent-test-chat" aria-label="Тест-чат с сотрудником" aria-busy={isSending}>
        {messages.map((m, i) => (
          <li
            key={i}
            className={cn(
              "max-w-[85%] rounded-card px-3 py-2 text-[13px]",
              m.from === "client" ? "self-end bg-accent-soft" : "self-start bg-muted"
            )}
          >
            <span className="section-label mb-0.5 block">{m.from === "client" ? "Клиент" : "Сотрудник"}</span>
            {m.text}
            {m.note ? (
              <span className="mt-1 block text-xs text-muted-foreground" data-testid="test-chat-note">
                {m.note}
              </span>
            ) : null}
            {m.from === "agent" && i > 0 ? (
              <span className="mt-1.5 block">
                <Button variant="secondary" size="sm" onClick={() => openTeach(i)} aria-expanded={teachFor === i} data-testid="test-chat-teach">
                  <GraduationCap aria-hidden />
                  Обучить
                </Button>
              </span>
            ) : null}
            {teachFor === i ? (
              <form
                className="mt-2 space-y-2 rounded-sm border border-border bg-card p-2.5 text-left"
                data-testid="test-chat-teach-form"
                onSubmit={(e) => { e.preventDefault(); submitTeach(); }}
              >
                <label className="grid gap-1 text-xs text-muted-foreground">
                  Вопрос клиента (переформулируйте, если нужно)
                  <textarea
                    value={teachQuestion}
                    onChange={(e) => setTeachQuestion(e.target.value)}
                    rows={2}
                    aria-label="Вопрос клиента для знания"
                    data-testid="test-chat-teach-question"
                    className="w-full rounded-sm border border-input bg-card p-2 text-[13px] focus-visible:outline-2 focus-visible:outline-ring"
                  />
                </label>
                <label className="grid gap-1 text-xs text-muted-foreground">
                  Исправленный ответ сотрудника
                  <textarea
                    value={teachAnswer}
                    onChange={(e) => setTeachAnswer(e.target.value)}
                    rows={3}
                    aria-label="Исправленный ответ сотрудника"
                    data-testid="test-chat-teach-answer"
                    className="w-full rounded-sm border border-input bg-card p-2 text-[13px] focus-visible:outline-2 focus-visible:outline-ring"
                  />
                </label>
                <div className="flex items-center gap-2">
                  <Button type="submit" size="sm" disabled={teach.isPending} data-testid="test-chat-teach-save">
                    {teach.isPending ? "Сохраняю…" : "Сохранить знание"}
                  </Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setTeachFor(null)}>
                    Отмена
                  </Button>
                </div>
              </form>
            ) : null}
          </li>
        ))}
      </ul>
      {teachFeedback ? (
        <p className="text-xs text-muted-foreground" role="status" data-testid="test-chat-teach-feedback">
          {teachFeedback}
        </p>
      ) : null}
      <form
        className="flex min-w-0 gap-2"
        onSubmit={(e) => { e.preventDefault(); send(); }}
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Сообщение от клиента…"
          aria-label="Сообщение от клиента"
          data-testid="test-input"
          className="h-9 min-w-0 flex-1 rounded-sm border border-input bg-card px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring"
        />
        <Button type="submit" variant="default" size="sm" disabled={isSending || !input.trim()} aria-busy={isSending}>
          <Send aria-hidden />
          {isSending ? "Отправляем…" : "Отправить"}
        </Button>
      </form>
    </div>
  );
}
