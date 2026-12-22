"use client";

import { useEffect, useState } from "react";
import { Store } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { LocalTunnelHint } from "@/components/system/local-tunnel-hint";
import { Skeleton } from "@/components/ui/skeleton";

/** Статус канала Авито (GET /api/avito/config; локальный тип — общий хук не расширяется). */
interface AvitoConfigView {
  avito: {
    clientId: string;
    userId: string | null;
    webhookEnabled: boolean;
    clientSecretMask: string;
    webhookUrl: string;
    lastError: string | null;
    lastOkAt: number | null;
  } | null;
}

const useAvitoConfig = () =>
  useQuery({
    queryKey: ["avito-config"],
    queryFn: async (): Promise<AvitoConfigView> => {
      const res = await fetch("/api/avito/config", { headers: { "content-type": "application/json" } });
      if (!res.ok) throw new Error("Не удалось получить статус канала Авито");
      return (await res.json()) as AvitoConfigView;
    }
  });

/**
 * Волна 5 (Шаг 21): карточка «Авито (Мессенджер)» в Интеграциях (только admin).
 * Нативное подключение Avito API: clientId/clientSecret (OAuth2 client_credentials, токен
 * кэшируется в секретах воркспейса с обновлением за 5 минут до expires_in), userId профиля
 * (может быть получен автоматически через GET /core/v1/accounts/self). Карточка показывает
 * URL вебхука /api/webhooks/avito/<workspaceId>; «Проверить подключение и подписать вебхук»
 * — POST /api/avito/test (токен → accounts/self → POST /messenger/v3/webhook, флаг
 * webhookEnabled). clientSecret хранится в зашифрованных secrets-ws, в браузер — только
 * маска (пустое поле — прежнее значение сохраняется). Сохранение — PUT /api/avito/config
 * с записью в журнал аудита. Сообщения клиентов (текст, фото, голосовые с распознаванием
 * речи в пределах лимитов 120 с / 5 МБ) попадают в «Диалоги» с автолидом и маршрутизацией
 * на AI-сотрудника (правила канала «Авито» с уточнением userId); контекст объявления
 * (заголовок/цена/URL) передаётся в промпт; CSAT после закрытия диалога — текстовой
 * ссылкой на страницу оценки. Дедуп по ID сообщения — идемпотентность вебхука.
 */

const FIELD = "h-9 w-full rounded-sm border border-input bg-card px-2.5 text-sm focus-visible:outline-2 focus-visible:outline-ring";

export function AvitoCard() {
  const status = useAvitoConfig();
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [userId, setUserId] = useState("");
  const [masks, setMasks] = useState<{ secret: string }>({ secret: "" });
  const [webhookUrl, setWebhookUrl] = useState("");
  const [webhookEnabled, setWebhookEnabled] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    const avito = status.data?.avito;
    if (avito) {
      setClientId(avito.clientId);
      setUserId(avito.userId ?? "");
      setMasks({ secret: avito.clientSecretMask });
      setWebhookUrl(avito.webhookUrl);
      setWebhookEnabled(avito.webhookEnabled);
    }
  }, [status.data]);

  const save = async (): Promise<void> => {
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch("/api/avito/config", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          avito: {
            ...(clientId.trim() ? { clientId: clientId.trim() } : {}),
            ...(clientSecret.trim() ? { clientSecret: clientSecret.trim() } : {}),
            ...(userId.trim() ? { userId: userId.trim() } : {})
          }
        })
      });
      const body = (await res.json().catch(() => null)) as { avito?: { clientSecretMask: string; webhookUrl: string }; message?: string } | null;
      if (!res.ok) throw new Error(body?.message ?? "Не удалось сохранить настройки Авито");
      setMasks({ secret: body?.avito?.clientSecretMask ?? "" });
      setWebhookUrl(body?.avito?.webhookUrl ?? "");
      setClientSecret("");
      setFeedback("Настройки Авито сохранены — теперь «Проверить подключение и подписать вебхук».");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Неизвестная ошибка");
    } finally {
      setSaving(false);
    }
  };

  const test = async (): Promise<void> => {
    setTesting(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch("/api/avito/test", { method: "POST" });
      const body = (await res.json().catch(() => null)) as { ok: boolean; detail: string; userId?: string } | null;
      if (body?.ok) {
        setFeedback(body.detail);
        if (body.userId) setUserId(body.userId);
        setWebhookEnabled(true);
      } else setError(body?.detail ?? "Проверка не удалась");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Неизвестная ошибка");
    } finally {
      setTesting(false);
    }
  };

  const copyWebhook = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(webhookUrl);
      setFeedback("URL вебхука скопирован в буфер обмена.");
    } catch {
      setError("Браузер не дал доступ к буферу обмена — скопируйте URL вручную.");
    }
  };

  return (
    <Card data-testid="avito-card">
      <CardContent className="space-y-3">
        <div className="flex items-center gap-2">
          <Store className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <h3 className="section-label">Авито (Мессенджер)</h3>
          {masks.secret ? (
            <span className="text-xs text-muted-foreground" data-testid="avito-secret-mask">
              clientSecret: {masks.secret}
            </span>
          ) : null}
          {webhookEnabled ? <span className="text-xs text-status" data-testid="avito-webhook-enabled">вебхук подписан</span> : null}
        </div>
        <p className="text-xs text-muted-foreground">
          Нативное подключение Avito Messenger API v3: сообщения клиентов (текст, фото, голосовые с распознаванием речи в
          пределах лимитов 120 с / 5 МБ) попадают в «Диалоги» с автолидом и маршрутизацией на AI-сотрудника (правила канала
          «Авито» с уточнением userId, режим ответа — по правилу «Ответ клиенту»). При первом сообщении чата подтягивается
          контекст объявления (заголовок, цена, URL) — AI отвечает по существу товара. Токен OAuth2 (client_credentials)
          кэшируется и обновляется за 5 минут до истечения. CSAT после закрытия диалога — текстовой ссылкой на страницу
          оценки (inline-кнопок у Авито нет). Дедуп по ID сообщения — ретраи не создают дублей; на каждое событие Avito
          получает мгновенный ответ «ok», обработка идёт в фоне.
        </p>
        {status.isPending ? (
          <Skeleton className="h-10 w-full" />
        ) : (
          <>
            <div className="flex max-w-xl items-center gap-2 rounded-sm border border-border bg-muted/40 px-2.5 py-1.5" data-testid="avito-webhook-url">
              <code className="min-w-0 flex-1 truncate text-[12px]" title={webhookUrl}>
                {webhookUrl || "Сохраните настройки — URL вебхука появится здесь"}
              </code>
              {webhookUrl ? (
                <Button variant="secondary" size="sm" onClick={() => void copyWebhook()} data-testid="avito-copy-webhook">
                  Копировать
                </Button>
              ) : null}
            </div>
            {/* Волна 6 (Шаг 22): приложение открыто с localhost — внешние вебхуки не достучатся. */}
            <LocalTunnelHint testId="avito-tunnel-hint" />
            <div className="grid max-w-xl gap-3 sm:grid-cols-2">
              <label className="grid gap-1 text-[13px] text-muted-foreground">
                Client ID (обязателен)
                <input
                  type="text"
                  value={clientId}
                  onChange={(e) => setClientId(e.target.value)}
                  placeholder="Client ID из профиля «Работа с API»"
                  aria-label="Client ID Авито"
                  data-testid="avito-client-id"
                  className={FIELD}
                />
              </label>
              <label className="grid gap-1 text-[13px] text-muted-foreground">
                userId профиля {userId ? `(определён: ${userId})` : "(обязателен или будет получен автоматически)"}
                <input
                  type="text"
                  value={userId}
                  onChange={(e) => setUserId(e.target.value)}
                  placeholder="ID профиля продавца Авито"
                  aria-label="userId профиля Авито"
                  data-testid="avito-user-id"
                  className={FIELD}
                />
              </label>
            </div>
            <label className="grid max-w-xl gap-1 text-[13px] text-muted-foreground">
              Client Secret {masks.secret ? `(задан — ${masks.secret}; введите новый, чтобы заменить)` : "(обязателен)"}
              <input
                type="password"
                value={clientSecret}
                onChange={(e) => setClientSecret(e.target.value)}
                placeholder="Client Secret приложения Авито"
                aria-label="Client Secret Авито"
                data-testid="avito-client-secret"
                className={FIELD}
              />
            </label>
            <div className="flex min-w-0 flex-wrap gap-2">
              <Button size="sm" onClick={() => void save()} disabled={saving || (!clientId.trim() && !masks.secret) || (!clientSecret.trim() && !masks.secret)} data-testid="avito-save" className="min-w-0 max-w-full whitespace-normal text-left">
                {saving ? "Сохраняю…" : "Сохранить Авито"}
              </Button>
              <Button size="sm" variant="secondary" onClick={() => void test()} disabled={testing || (!masks.secret && !clientSecret.trim())} data-testid="avito-test" className="min-w-0 max-w-full whitespace-normal text-left">
                {testing ? "Проверяю…" : "Проверить подключение и подписать вебхук"}
              </Button>
            </div>
            {feedback ? (
              <p role="status" className="text-xs text-muted-foreground" data-testid="avito-feedback" aria-live="polite">
                {feedback}
              </p>
            ) : null}
            {error ? (
              <p role="alert" className="text-xs text-destructive" data-testid="avito-error">
                {error}
              </p>
            ) : null}
          </>
        )}
      </CardContent>
    </Card>
  );
}
