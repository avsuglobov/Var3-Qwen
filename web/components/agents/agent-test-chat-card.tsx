"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { fetchAiStatus, requestAiReply, type AiStatus } from "@/lib/ai-client";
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
 */
export function AgentTestChatCard({ agentId }: { agentId: string }) {
  const [messages, setMessages] = useState<ChatMessage[]>([{ from: "agent", text: GREETING }]);
  const [input, setInput] = useState("");
  const [aiStatus, setAiStatus] = useState<AiStatus | null>(null);
  const listRef = useRef<HTMLUListElement>(null);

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
    if (!text) return;
    setInput("");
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
      });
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
      <ul ref={listRef} className="flex max-h-72 min-w-0 flex-col gap-2 overflow-y-auto rounded-card border border-border p-3" data-testid="agent-test-chat" aria-label="Тест-чат с сотрудником">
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
          </li>
        ))}
      </ul>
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
        <Button type="submit" variant="default" size="sm">
          <Send aria-hidden />
          Отправить
        </Button>
      </form>
    </div>
  );
}
