"use client";

import { useEffect, useState } from "react";
import { Users } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { LocalTunnelHint } from "@/components/system/local-tunnel-hint";
import { Skeleton } from "@/components/ui/skeleton";

/** Статус канала ВКонтакте (GET /api/vk/config; локальный тип — общий хук не расширяется). */
interface VkConfigView {
  vk: {
    groupId: string;
    apiVersion: string;
    accessTokenMask: string;
    confirmationCodeMask: string;
    secretKeyMask: string;
    webhookUrl: string;
    lastError: string | null;
    lastOkAt: number | null;
  } | null;
}

const useVkConfig = () =>
  useQuery({
    queryKey: ["vk-config"],
    queryFn: async (): Promise<VkConfigView> => {
      const res = await fetch("/api/vk/config", { headers: { "content-type": "application/json" } });
      if (!res.ok) throw new Error("Не удалось получить статус канала ВКонтакте");
      return (await res.json()) as VkConfigView;
    }
  });

/**
 * Волна 5 (Шаг 20): карточка «ВКонтакте (Сообщество)» в Интеграциях (только admin).
 * Нативное подключение Callback API сообщества: ID сообщества, токен сообщества, строка
 * подтверждения, секретный ключ, версия API (5.199). Карточка показывает URL вебхука
 * /api/webhooks/vk/<workspaceId> для вставки в настройки Callback API сообщества; секреты
 * хранятся в зашифрованных secrets-ws и в браузер уходят только масками (пустое поле —
 * прежнее значение сохраняется). «Проверить подключение» — POST /api/vk/test (groups.getById,
 * таймаут 10 с). Сохранение — PUT /api/vk/config с записью в журнал аудита.
 */

const FIELD = "h-9 w-full rounded-sm border border-input bg-card px-2.5 text-sm focus-visible:outline-2 focus-visible:outline-ring";

export function VkCard() {
  const status = useVkConfig();
  const [groupId, setGroupId] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [confirmationCode, setConfirmationCode] = useState("");
  const [secretKey, setSecretKey] = useState("");
  const [apiVersion, setApiVersion] = useState("5.199");
  const [masks, setMasks] = useState<{ token: string; confirmation: string; secret: string }>({ token: "", confirmation: "", secret: "" });
  const [webhookUrl, setWebhookUrl] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    const vk = status.data?.vk;
    if (vk) {
      setGroupId(vk.groupId);
      setApiVersion(vk.apiVersion);
      setMasks({ token: vk.accessTokenMask, confirmation: vk.confirmationCodeMask, secret: vk.secretKeyMask });
      setWebhookUrl(vk.webhookUrl);
    }
  }, [status.data]);

  const save = async (): Promise<void> => {
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch("/api/vk/config", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          vk: {
            ...(groupId.trim() ? { groupId: groupId.trim() } : {}),
            ...(accessToken.trim() ? { accessToken: accessToken.trim() } : {}),
            ...(confirmationCode.trim() ? { confirmationCode: confirmationCode.trim() } : {}),
            ...(secretKey.trim() ? { secretKey: secretKey.trim() } : {}),
            ...(apiVersion.trim() ? { apiVersion: apiVersion.trim() } : {})
          }
        })
      });
      const body = (await res.json().catch(() => null)) as { vk?: { accessTokenMask: string; confirmationCodeMask: string; secretKeyMask: string; webhookUrl: string }; message?: string } | null;
      if (!res.ok) throw new Error(body?.message ?? "Не удалось сохранить настройки ВКонтакте");
      setMasks({ token: body?.vk?.accessTokenMask ?? "", confirmation: body?.vk?.confirmationCodeMask ?? "", secret: body?.vk?.secretKeyMask ?? "" });
      setWebhookUrl(body?.vk?.webhookUrl ?? "");
      setAccessToken("");
      setConfirmationCode("");
      setSecretKey("");
      setFeedback("Настройки ВКонтакте сохранены — вставьте URL вебхука в настройки Callback API сообщества.");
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
      const res = await fetch("/api/vk/test", { method: "POST" });
      const body = (await res.json().catch(() => null)) as { ok: boolean; detail: string } | null;
      if (body?.ok) setFeedback(body.detail);
      else setError(body?.detail ?? "Проверка не удалась");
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
    <Card data-testid="vk-card">
      <CardContent className="space-y-3">
        <div className="flex items-center gap-2">
          <Users className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <h3 className="section-label">ВКонтакте (Сообщество)</h3>
          {masks.token ? (
            <span className="text-xs text-muted-foreground" data-testid="vk-token-mask">
              токен: {masks.token}
            </span>
          ) : null}
        </div>
        <p className="text-xs text-muted-foreground">
          Нативное подключение Callback API сообщества: сообщения клиентов (text, фото, документы, голосовые с
          распознаванием речи в пределах лимитов 120 с / 5 МБ) попадают в «Диалоги» с автолидом и маршрутизацией на
          AI-сотрудника (правила канала «ВКонтакте», режим ответа — по правилу «Ответ клиенту»). CSAT после закрытия
          диалога — inline-клавиатурой с callback-кнопками 1–5. Дедуп по «group_id:event_id» защищает от повторных
          ретраев; на каждое событие VK получает мгновенный ответ «ok», обработка идёт в фоне.
        </p>
        {status.isPending ? (
          <Skeleton className="h-10 w-full" />
        ) : (
          <>
            <div className="flex max-w-xl items-center gap-2 rounded-sm border border-border bg-muted/40 px-2.5 py-1.5" data-testid="vk-webhook-url">
              <code className="min-w-0 flex-1 truncate text-[12px]" title={webhookUrl}>
                {webhookUrl || "Сохраните настройки — URL вебхука появится здесь"}
              </code>
              {webhookUrl ? (
                <Button variant="secondary" size="sm" onClick={() => void copyWebhook()} data-testid="vk-copy-webhook">
                  Копировать
                </Button>
              ) : null}
            </div>
            {/* Волна 6 (Шаг 22): приложение открыто с localhost — внешние вебхуки не достучатся. */}
            <LocalTunnelHint testId="vk-tunnel-hint" />
            <div className="grid max-w-xl gap-3 sm:grid-cols-2">
              <label className="grid gap-1 text-[13px] text-muted-foreground">
                ID сообщества (обязателен)
                <input
                  type="text"
                  value={groupId}
                  onChange={(e) => setGroupId(e.target.value)}
                  placeholder="например, 210345678 (без минуса)"
                  aria-label="ID сообщества ВКонтакте"
                  data-testid="vk-group-id"
                  className={FIELD}
                />
              </label>
              <label className="grid gap-1 text-[13px] text-muted-foreground">
                Версия API
                <input
                  type="text"
                  value={apiVersion}
                  onChange={(e) => setApiVersion(e.target.value)}
                  placeholder="5.199"
                  aria-label="Версия VK API"
                  data-testid="vk-api-version"
                  className={FIELD}
                />
              </label>
            </div>
            <label className="grid max-w-xl gap-1 text-[13px] text-muted-foreground">
              Токен доступа сообщества {masks.token ? `(задан — ${masks.token}; введите новый, чтобы заменить)` : "(обязателен; scopes: messages, manage)"}
              <input
                type="password"
                value={accessToken}
                onChange={(e) => setAccessToken(e.target.value)}
                placeholder="Токен сообщества из настроек «Работа с API»"
                aria-label="Токен доступа сообщества ВКонтакте"
                data-testid="vk-access-token"
                className={FIELD}
              />
            </label>
            <div className="grid max-w-xl gap-3 sm:grid-cols-2">
              <label className="grid gap-1 text-[13px] text-muted-foreground">
                Строка подтверждения {masks.confirmation ? `(задана — ${masks.confirmation})` : "(обязательна)"}
                <input
                  type="password"
                  value={confirmationCode}
                  onChange={(e) => setConfirmationCode(e.target.value)}
                  placeholder="Из настроек Callback API сообщества"
                  aria-label="Строка подтверждения сервера"
                  data-testid="vk-confirmation-code"
                  className={FIELD}
                />
              </label>
              <label className="grid gap-1 text-[13px] text-muted-foreground">
                Секретный ключ {masks.secret ? `(задан — ${masks.secret}; введите новый, чтобы заменить)` : "(обязателен)"}
                <input
                  type="password"
                  value={secretKey}
                  onChange={(e) => setSecretKey(e.target.value)}
                  placeholder="Секретный ключ Callback API"
                  aria-label="Секретный ключ Callback API"
                  data-testid="vk-secret-key"
                  className={FIELD}
                />
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => void save()} disabled={saving || (!groupId.trim() && !masks.token) || (!accessToken.trim() && !masks.token) || (!confirmationCode.trim() && !masks.confirmation) || (!secretKey.trim() && !masks.secret)} data-testid="vk-save">
                {saving ? "Сохраняю…" : "Сохранить ВКонтакте"}
              </Button>
              <Button size="sm" variant="secondary" onClick={() => void test()} disabled={testing || !masks.token} data-testid="vk-test">
                {testing ? "Проверяю…" : "Проверить подключение"}
              </Button>
            </div>
            {feedback ? (
              <p role="status" className="text-xs text-muted-foreground" data-testid="vk-feedback" aria-live="polite">
                {feedback}
              </p>
            ) : null}
            {error ? (
              <p role="alert" className="text-xs text-critical-text" data-testid="vk-error">
                {error}
              </p>
            ) : null}
          </>
        )}
      </CardContent>
    </Card>
  );
}
