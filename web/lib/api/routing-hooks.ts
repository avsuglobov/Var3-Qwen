"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

/**
 * Волна 1, Шаг 2: клиентские хуки правил маршрутизации входящих обращений на AI-сотрудников.
 * Вынесены в отдельный модуль (не в lib/api/hooks.ts): правила читаются/пишутся своим
 * маршрутом /api/routing/rules (блок в секретах воркспейса), а не через универсальный
 * REST-адаптер коллекций. Ключ react-query — ["routing-rules"], общий для чтения и мутаций.
 */

export const ROUTING_QUERY_KEY = ["routing-rules"] as const;

/** Правило маршрутизации, как его отдаёт GET /api/routing/rules (форма zod-схемы routingRuleSchema). */
export interface RoutingRuleView {
  id: string;
  // Волна 6 (Шаг 22): канал widget добавлен — мастер первого запуска ведёт виджет на сотрудника правилом.
  channel: "telegram" | "email" | "hook" | "widget" | "vk" | "avito";
  botId?: string | null;
  chatId?: string | null;
  accountId?: string | null;
  fromAddress?: string | null;
  hookId?: string | null;
  keywords: string[];
  agentId: string;
}

/** Блок маршрутизации воркспейса, как его отдаёт GET /api/routing/rules. */
export interface RoutingBlockView {
  rules: RoutingRuleView[];
  defaultAgentId?: string;
}

/** Правила маршрутизации входящих на AI-сотрудников (GET /api/routing/rules). */
export const useRoutingRules = () =>
  useQuery({
    queryKey: ROUTING_QUERY_KEY,
    queryFn: async (): Promise<RoutingBlockView> => {
      const res = await fetch("/api/routing/rules", { headers: { "content-type": "application/json" } });
      const body: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        const message = (body as { message?: string } | null)?.message;
        throw new Error(message ?? "Не удалось загрузить правила маршрутизации");
      }
      return body as RoutingBlockView;
    }
  });

/** Сохранение блока маршрутизации целиком (PUT /api/routing/rules, права администратора — на сервере). */
export function useUpdateRoutingRules() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (block: RoutingBlockView): Promise<RoutingBlockView> => {
      const res = await fetch("/api/routing/rules", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(block)
      });
      const body: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        const message = (body as { message?: string } | null)?.message;
        throw new Error(message ?? "Не удалось сохранить правила маршрутизации");
      }
      return body as RoutingBlockView;
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: ROUTING_QUERY_KEY })
  });
}
