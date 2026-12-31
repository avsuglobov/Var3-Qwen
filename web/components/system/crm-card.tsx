"use client";

import { useEffect, useState } from "react";
import { Building2 } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { APP_NAME } from "@/lib/config";

/** Статус CRM-шлюза воркспейса (GET /api/crm/config; локальный тип — общий хук не расширяется). */
interface CrmConfigView {
  crm: {
    provider: "bitrix24" | "amocrm";
    triggerMode: "on_lead_or_booking" | "on_conversation_close" | "manual";
    webhookUrlMask: string | null;
    webhookUrlSet: boolean;
    domain: string | null;
    accessTokenMask: string | null;
    accessTokenSet: boolean;
    pipelineId: string | null;
    statusId: string | null;
    lastError: string | null;
    lastOkAt: number | null;
  } | null;
}

/** Читает блок CRM из /api/crm/config (прямым fetch — как у SttCard, свой подзапрос). */
const useCrmConfig = () =>
  useQuery({
    queryKey: ["crm-config"],
    queryFn: async (): Promise<CrmConfigView> => {
      const res = await fetch("/api/crm/config", { headers: { "content-type": "application/json" } });
      if (!res.ok) throw new Error("Не удалось получить статус CRM");
      return (await res.json()) as CrmConfigView;
    }
  });

/**
 * Волна 5 (Шаг 19): карточка «CRM (AmoCRM / Bitrix24)» в Интеграциях (только admin).
 * Провайдеры: bitrix24 — входящий вебхук REST (crm.contact.add / crm.deal.add /
 * crm.timeline.comment.add; токен внутри URL, без модерации маркетплейса); amocrm — домен
 * портала + долгосрочный токен доступа (или токен OAuth-интеграции int-amocrm) и API v4
 * (leads/complex + notes). Режим срабатывания: по записи/контакту (bookSlot), по закрытию
 * диалога или только вручную (кнопка «Отправить в CRM» у менеджеров). Сохранение —
 * PUT /api/crm/config (секреты в зашифрованных secrets-ws, в браузер только маски,
 * событие аудита); «Проверить подключение» — POST /api/crm/test (таймаут 8 с, честный итог).
 */

const FIELD = "h-9 w-full rounded-sm border border-input bg-card px-2.5 text-sm focus-visible:outline-2 focus-visible:outline-ring";

type Provider = "bitrix24" | "amocrm";
type TriggerMode = "on_lead_or_booking" | "on_conversation_close" | "manual";

const PROVIDER_LABELS: Record<Provider, string> = {
  bitrix24: "Bitrix24 (входящий вебхук)",
  amocrm: "AmoCRM (токен доступа)"
};

const TRIGGER_LABELS: Record<TriggerMode, string> = {
  on_lead_or_booking: "По записи на встречу / фиксации контакта (bookSlot)",
  on_conversation_close: "По закрытию диалога («Обработано»)",
  manual: "Только вручную (кнопка «Отправить в CRM»)"
};

export function CrmCard() {
  const status = useCrmConfig();
  const [provider, setProvider] = useState<Provider>("bitrix24");
  const [triggerMode, setTriggerMode] = useState<TriggerMode>("on_lead_or_booking");
  const [webhookUrl, setWebhookUrl] = useState("");
  const [domain, setDomain] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [pipelineId, setPipelineId] = useState("");
  const [statusId, setStatusId] = useState("");
  const [masks, setMasks] = useState<{ webhook: string | null; token: string | null }>({ webhook: null, token: null });
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    const crm = status.data?.crm;
    if (crm) {
      setProvider(crm.provider);
      setTriggerMode(crm.triggerMode);
      setDomain(crm.domain ?? "");
      setPipelineId(crm.pipelineId ?? "");
      setStatusId(crm.statusId ?? "");
      setMasks({ webhook: crm.webhookUrlMask, token: crm.accessTokenMask });
    }
  }, [status.data]);

  const save = async (): Promise<void> => {
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch("/api/crm/config", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          crm: {
            provider,
            triggerMode,
            ...(provider === "bitrix24" && webhookUrl.trim() ? { webhookUrl: webhookUrl.trim() } : {}),
            ...(provider === "amocrm" && domain.trim() ? { domain: domain.trim() } : {}),
            ...(provider === "amocrm" && accessToken.trim() ? { accessToken: accessToken.trim() } : {}),
            ...(pipelineId.trim() ? { pipelineId: pipelineId.trim() } : {}),
            ...(statusId.trim() ? { statusId: statusId.trim() } : {})
          }
        })
      });
      const body = (await res.json().catch(() => null)) as { crm?: { webhookUrlMask: string | null; accessTokenMask: string | null }; message?: string } | null;
      if (!res.ok) throw new Error(body?.message ?? "Не удалось сохранить настройку CRM");
      setMasks({ webhook: body?.crm?.webhookUrlMask ?? null, token: body?.crm?.accessTokenMask ?? null });
      setWebhookUrl("");
      setAccessToken("");
      setFeedback("Конфигурация CRM сохранена — лиды и диалоги будут синхронизироваться по выбранному режиму.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Неизвестная ошибка");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (): Promise<void> => {
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch("/api/crm/config", { method: "DELETE" });
      const body = (await res.json().catch(() => null)) as { message?: string } | null;
      if (!res.ok) throw new Error(body?.message ?? "Не удалось удалить конфигурацию CRM");
      setMasks({ webhook: null, token: null });
      setWebhookUrl("");
      setAccessToken("");
      setDomain("");
      setPipelineId("");
      setStatusId("");
      setProvider("bitrix24");
      setTriggerMode("on_lead_or_booking");
      await status.refetch();
      setFeedback("Конфигурация CRM удалена из этого Workspace.");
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
      const res = await fetch("/api/crm/test", { method: "POST" });
      const body = (await res.json().catch(() => null)) as { ok: boolean; detail: string } | null;
      if (body?.ok) setFeedback(body.detail);
      else setError(body?.detail ?? "Проверка не удалась");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Неизвестная ошибка");
    } finally {
      setTesting(false);
    }
  };

  const providerButton = (id: Provider, label: string) => (
    <button
      type="button"
      aria-pressed={provider === id}
      data-testid={`crm-provider-${id}`}
      onClick={() => setProvider(id)}
      className={cn(
        "transition-ui inline-flex h-8 items-center rounded-chip border px-3 text-[13px] font-medium",
        provider === id ? "border-ring bg-accent-soft text-foreground" : "border-border bg-card text-muted-foreground hover:text-foreground"
      )}
    >
      {label}
    </button>
  );

  return (
    <Card data-testid="crm-card">
      <CardContent className="space-y-3">
        <div className="flex items-center gap-2">
          <Building2 className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <h3 className="section-label">CRM (AmoCRM / Bitrix24)</h3>
          {masks.webhook || masks.token ? (
            <span className="text-xs text-muted-foreground" data-testid="crm-key-mask">
              {masks.webhook ? `вебхук: ${masks.webhook}` : `токен: ${masks.token}`}
            </span>
          ) : null}
        </div>
        <p className="text-xs text-muted-foreground">
          Синхронизация лидов и диалогов с внешней CRM: контакт (имя + телефон/email), запись «Заявка из {APP_NAME} (&lt;Канал&gt;)» с тегом «{APP_NAME}» и примечанием (саммари диалога, слот записи и ссылка на диалог).
          Bitrix24 подключается входящим вебхуком (без модерации маркетплейса); amoCRM — долгосрочным токеном доступа
          или токеном OAuth-интеграции. Повторная отправка не создаёт дубль — добавляет примечание. Таймаут запросов —
          8 секунд; сбой CRM не влияет на ответ клиенту и виден в статусе синхронизации.
        </p>
        {status.isPending ? (
          <Skeleton className="h-10 w-full" />
        ) : (
          <>
            <div className="flex min-w-0 flex-wrap gap-1.5" role="group" aria-label="CRM-провайдер">
              {providerButton("bitrix24", PROVIDER_LABELS.bitrix24)}
              {providerButton("amocrm", PROVIDER_LABELS.amocrm)}
            </div>
            {provider === "bitrix24" ? (
              <label className="grid max-w-md gap-1 text-[13px] text-muted-foreground">
                URL входящего вебхука {masks.webhook ? `(задан — ${masks.webhook}; введите новый, чтобы заменить)` : "(обязателен)"}
                <input
                  type="password"
                  value={webhookUrl}
                  onChange={(e) => setWebhookUrl(e.target.value)}
                  placeholder="https://<ваш-домен>.bitrix24.ru/rest/<user>/<код>"
                  aria-label="URL входящего вебхука Bitrix24"
                  data-testid="crm-webhook-url"
                  className={FIELD}
                />
              </label>
            ) : (
              <>
                <label className="grid max-w-md gap-1 text-[13px] text-muted-foreground">
                  Домен портала (обязателен)
                  <input
                    type="text"
                    value={domain}
                    onChange={(e) => setDomain(e.target.value)}
                    placeholder="https://<subdomain>.amocrm.ru"
                    aria-label="Домен портала amoCRM"
                    data-testid="crm-domain"
                    className={FIELD}
                  />
                </label>
                <label className="grid max-w-md gap-1 text-[13px] text-muted-foreground">
                  Долгосрочный токен доступа {masks.token ? `(задан — ${masks.token}; введите новый, чтобы заменить)` : "(пусто — используется токен OAuth-интеграции amoCRM, если выполнен вход)"}
                  <input
                    type="password"
                    value={accessToken}
                    onChange={(e) => setAccessToken(e.target.value)}
                    placeholder="Долгосрочный токен (раздел «Интеграции» amoCRM)"
                    aria-label="Долгосрочный токен amoCRM"
                    data-testid="crm-access-token"
                    className={FIELD}
                  />
                </label>
              </>
            )}
            <div className="grid max-w-md gap-3 sm:grid-cols-2">
              <label className="grid gap-1 text-[13px] text-muted-foreground">
                ID воронки по умолчанию (необязательно)
                <input
                  type="text"
                  value={pipelineId}
                  onChange={(e) => setPipelineId(e.target.value)}
                  placeholder={provider === "bitrix24" ? "CATEGORY_ID сделки" : "pipeline_id лида"}
                  aria-label="ID воронки по умолчанию"
                  data-testid="crm-pipeline-id"
                  className={FIELD}
                />
              </label>
              <label className="grid gap-1 text-[13px] text-muted-foreground">
                ID стадии по умолчанию (необязательно)
                <input
                  type="text"
                  value={statusId}
                  onChange={(e) => setStatusId(e.target.value)}
                  placeholder={provider === "bitrix24" ? "STAGE_ID сделки" : "status_id лида"}
                  aria-label="ID стадии по умолчанию"
                  data-testid="crm-status-id"
                  className={FIELD}
                />
              </label>
            </div>
            <label className="grid max-w-md gap-1 text-[13px] text-muted-foreground">
              Режим срабатывания
              <select
                value={triggerMode}
                onChange={(e) => setTriggerMode(e.target.value as TriggerMode)}
                aria-label="Режим срабатывания CRM-синхронизации"
                data-testid="crm-trigger-mode"
                className={FIELD}
              >
                {(Object.keys(TRIGGER_LABELS) as TriggerMode[]).map((m) => (
                  <option key={m} value={m}>
                    {TRIGGER_LABELS[m]}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => void save()} disabled={saving || (provider === "bitrix24" && !webhookUrl.trim() && !masks.webhook) || (provider === "amocrm" && !domain.trim())} data-testid="crm-save">
                {saving ? "Сохраняю…" : "Сохранить CRM"}
              </Button>
              <Button size="sm" variant="secondary" onClick={() => void test()} disabled={testing} data-testid="crm-test">
                {testing ? "Проверяю…" : "Проверить подключение"}
              </Button>
              {masks.webhook || masks.token ? (
                <Button size="sm" variant="ghost" onClick={() => void remove()} disabled={saving} data-testid="crm-delete">
                  {saving ? "Удаляю…" : "Удалить конфигурацию"}
                </Button>
              ) : null}
            </div>
            {feedback ? (
              <p role="status" className="text-xs text-muted-foreground" data-testid="crm-feedback" aria-live="polite">
                {feedback}
              </p>
            ) : null}
            {error ? (
              <p role="alert" className="text-xs text-critical-text" data-testid="crm-error">
                {error}
              </p>
            ) : null}
          </>
        )}
      </CardContent>
    </Card>
  );
}
