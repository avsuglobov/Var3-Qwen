"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";

/**
 * Волна 1, Шаг 3 — обучающий цикл (Correction Loop): клиентские хуки POST /api/ai/teach —
 * «Обучить на этом ответе»: менеджер исправляет ответ AI-сотрудника, вопрос и исправленный
 * ответ сохраняются тезисом «Вопрос: … Ответ: …» в agent.knowledge (FAQ-карточка). После
 * сохранения появляется подсказка перепроверить ответ в тест-чате сотрудника (вкладка «Тест»).
 * Вынесено в отдельный модуль (как routing-hooks.ts): у обучения свой маршрут, не коллекция.
 */

export const AGENTS_QUERY_KEY = ["agents"] as const;

export interface TeachResult {
  ok: boolean;
  /** Добавленный тезис («Вопрос: … Ответ: …»). */
  entry: string;
  /** Число тезисов знаний сотрудника после сохранения. */
  count: number;
  /** true — такой тезис уже был (дубликат не добавлялся). */
  duplicate: boolean;
}

/** Обучение сотрудника на исправленном ответе (POST /api/ai/teach). */
export function useTeachAgent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { agentId: string; question: string; answer: string }): Promise<TeachResult> => {
      const res = await fetch("/api/ai/teach", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(input)
      });
      const body: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        const message = (body as { message?: string } | null)?.message;
        throw new Error(message ?? "Не удалось сохранить знание сотрудника");
      }
      return body as TeachResult;
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: AGENTS_QUERY_KEY })
  });
}
