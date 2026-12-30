"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { getApi } from "@/lib/api";
import { qk, useAuthStatus, useIntegrationRuns } from "@/lib/api/hooks";
import { buildNavIndicators, canReadIntegrationRuns, type NavIndicators } from "@/lib/selectors/nav-indicators";
import type { UserRole } from "@/lib/constants";

/**
 * Хук индикаторов навигации (R6, блок A): данные для счётчиков и пилюль «Состояния» сайдбара.
 * Обновление — раз в 30 с (refetchInterval), при возврате фокуса на вкладку (refetchOnWindowFocus
 * — глобальный дефолт проекта выключен, здесь включается точечно) и после мутаций: все мутации
 * проекта инвалидируют свои ключи запросов (qk.*) в onSettled, а хук подписан на те же ключи —
 * данные обновляются без отдельной логики.
 *
 * Роль: открытый режим (демо/e2e, user null) считается «admin». До успешного разрешения
 * /api/auth/status журнал интеграций не запрашивается; для viewer запрос выключен, поскольку
 * API намеренно закрывает журнал (403).
 *
 * Слой данных существующий (lib/api + react-query), новых зависимостей нет.
 */
export function useNavIndicators(): NavIndicators {
  const auth = useAuthStatus();
  const role: UserRole = auth.data?.user?.role ?? (auth.data?.mode === "open" ? "admin" : "viewer");
  const canReadRuns = auth.isSuccess && canReadIntegrationRuns(auth.data?.user?.role, auth.data?.mode);

  // Существующие ключи qk.* — мутации проекта уже инвалидируют их в onSettled.
  const chats = useQuery({ queryKey: qk.conversations, queryFn: () => getApi().conversations.list(), refetchInterval: 30_000, refetchOnWindowFocus: true });
  const emails = useQuery({ queryKey: qk.emails, queryFn: () => getApi().emails.list(), refetchInterval: 30_000, refetchOnWindowFocus: true });
  const telegram = useQuery({ queryKey: qk.tgMessages, queryFn: () => getApi().tgMessages.list(), refetchInterval: 30_000, refetchOnWindowFocus: true });
  const documents = useQuery({ queryKey: qk.documents, queryFn: () => getApi().documents.list(), refetchInterval: 30_000, refetchOnWindowFocus: true });
  const tasks = useQuery({ queryKey: qk.tasks, queryFn: () => getApi().tasks.list(), refetchInterval: 30_000, refetchOnWindowFocus: true });
  const onboarding = useQuery({ queryKey: qk.onboarding, queryFn: () => getApi().onboarding.list(), refetchInterval: 30_000, refetchOnWindowFocus: true });
  const runs = useIntegrationRuns({ enabled: canReadRuns, refetchInterval: 30_000, refetchOnWindowFocus: true });

  return useMemo(
    () =>
      buildNavIndicators({
        role,
        chats: chats.data,
        emails: emails.data,
        telegram: telegram.data,
        documents: documents.data,
        tasks: tasks.data,
        onboarding: onboarding.data,
        channelStatuses: runs.data?.channels
      }),
    [role, chats.data, emails.data, telegram.data, documents.data, tasks.data, onboarding.data, runs.data]
  );
}
