"use client";

import { useEffect, useState } from "react";
import { MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/**
 * Волна 2 (Шаг 6): карточка «Мессенджеры (WhatsApp/VK/Max)» на «Интеграциях» — коннектор
 * провайдеров-агрегаторов (Wazzup24 / Green-API / Salebot): провайдер, API-ключ и ID канала
 * (в зашифрованных секретах воркспейса .data/secrets-ws/<workspaceId>.json, в браузере маски),
 * секрет вебхука (показывается один раз), адрес вебхука
 * /api/hook/messenger/<workspaceId>/<channelId>. Входящие попадают в «Диалоги» и CRM,
 * исходящие отправляются из окна диалога (lib/server/messenger.ts).
 */

interface MessengerChannelView {
  id?: string;
  name: string;
  provider: "wazzup24" | "green-api" | "salebot";
  apiKey: string;
  channelId: string;
  enabled: boolean;
  apiKeyMask?: string | null;
  channelIdMask?: string | null;
  lastError?: { message: string; at: number } | null;
  lastOkAt?: number | null;
}

interface MessengerConfigView {
  workspaceId: string;
  channels: Array<MessengerChannelView & { id: string }>;
}

const FIELD = "h-9 w-full rounded-sm border border-input bg-card px-2.5 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring";

const PROVIDER_LABELS: Record<MessengerChannelView["provider"], string> = {
  wazzup24: "Wazzup24",
  "green-api": "Green-API",
  salebot: "Salebot"
};

export function MessengerCard() {
  const [config, setConfig] = useState<MessengerConfigView | null>(null);
  const [channels, setChannels] = useState<MessengerChannelView[]>([]);
  const [draft, setDraft] = useState<MessengerChannelView>({ name: "", provider: "wazzup24", apiKey: "", channelId: "", enabled: true });
  const [secrets, setSecrets] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch("/api/messenger/config", { headers: { "content-type": "application/json" } })
      .then(async (res) => {
        if (!res.ok) throw new Error("Не удалось получить конфигурацию мессенджеров");
        return (await res.json()) as MessengerConfigView;
      })
      .then((c) => {
        setConfig(c);
        setChannels(c.channels.map((ch) => ({ ...ch, apiKey: "", channelId: "" })));
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Неизвестная ошибка"));
  }, []);

  const save = async (): Promise<void> => {
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const list = [...channels, ...(draft.name.trim() ? [draft] : [])];
      const res = await fetch("/api/messenger/config", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          channels: list.map((ch) => ({
            ...(ch.id ? { id: ch.id } : {}),
            name: ch.name.trim(),
            provider: ch.provider,
            ...(ch.apiKey.trim() ? { apiKey: ch.apiKey.trim() } : {}),
            ...(ch.channelId.trim() ? { channelId: ch.channelId.trim() } : {}),
            enabled: ch.enabled
          }))
        })
      });
      const body = (await res.json().catch(() => null)) as { channels?: Array<MessengerChannelView & { id: string }>; secrets?: Array<{ id: string; webhookSecret: string }>; message?: string } | null;
      if (!res.ok) throw new Error(body?.message ?? "Не удалось сохранить конфигурацию мессенджеров");
      setConfig((prev) => (prev ? { ...prev, channels: body?.channels ?? [] } : prev));
      setChannels((body?.channels ?? []).map((ch) => ({ ...ch, apiKey: "", channelId: "" })));
      if (body?.secrets?.length) {
        const shown = Object.fromEntries(body.secrets.map((s) => [s.id, s.webhookSecret]));
        setSecrets((prev) => ({ ...prev, ...shown }));
        setFeedback(`Каналы сохранены. Секрет вебхука показывается один раз: ${Object.values(shown)[0] ?? ""}`);
      } else {
        setFeedback("Каналы мессенджеров сохранены.");
      }
      setDraft({ name: "", provider: "wazzup24", apiKey: "", channelId: "", enabled: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Неизвестная ошибка");
    } finally {
      setSaving(false);
    }
  };

  const removeChannel = (id: string): void => {
    setChannels((cur) => cur.filter((c) => c.id !== id));
  };

  const webhookUrl = (id: string): string =>
    `${typeof window !== "undefined" ? window.location.origin : ""}/api/hook/messenger/${config?.workspaceId ?? "default"}/${id}`;

  return (
    <Card data-testid="messenger-card">
      <CardContent className="space-y-3">
        <div className="flex items-center gap-2">
          <MessageCircle className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <h3 className="section-label">Мессенджеры (WhatsApp / VK / Max)</h3>
        </div>
        <p className="text-xs text-muted-foreground">
          Единый адаптер провайдеров-агрегаторов: Wazzup24, Green-API или Salebot. Входящие сообщения приходят вебхуком в «Диалоги»
          (диалог и автолид с маршрутизацией на AI-сотрудника), ответы менеджера и одобренные ответы ИИ отправляются тем же провайдером.
          API-ключ и ID канала хранятся в зашифрованных секретах воркспейса; в браузере — только маски.
        </p>
        {!config ? (
          <Skeleton className="h-10 w-full" />
        ) : (
          <>
            {channels.map((ch, i) => (
              <div key={ch.id ?? i} className="space-y-1.5 rounded-card border border-border bg-elevated px-3 py-2.5" data-testid={`messenger-channel-${ch.id}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[13px] font-medium text-foreground">{ch.name}</span>
                  <span className="rounded-chip border border-border bg-card px-2 py-0.5 text-xs text-muted-foreground">{PROVIDER_LABELS[ch.provider]}</span>
                  {ch.apiKeyMask ? <span className="text-xs text-muted-foreground">ключ: {ch.apiKeyMask}</span> : null}
                  {ch.channelIdMask ? <span className="text-xs text-muted-foreground">ID: {ch.channelIdMask}</span> : null}
                  <label className="ml-auto inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                    <input
                      type="checkbox"
                      aria-label={`Канал ${ch.name} включён`}
                      checked={ch.enabled}
                      onChange={(e) => setChannels((cur) => cur.map((c, k) => (k === i ? { ...c, enabled: e.target.checked } : c)))}
                      className="size-4 accent-[var(--primary)]"
                    />
                    включён
                  </label>
                  <Button size="sm" variant="ghost" onClick={() => removeChannel(ch.id!)} data-testid={`messenger-remove-${ch.id}`} aria-label={`Удалить канал ${ch.name}`}>
                    Удалить
                  </Button>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  <span className="font-data">{webhookUrl(ch.id!)}</span>
                  {secrets[ch.id!] ? <span data-testid={`messenger-secret-${ch.id}`}>секрет: {secrets[ch.id!]}</span> : null}
                  {ch.lastError ? <span className="text-critical dark:text-foreground">ошибка: {ch.lastError.message.slice(0, 120)}</span> : null}
                  {ch.lastOkAt ? <span>последний успешный вебхук: {new Date(ch.lastOkAt).toLocaleString("ru-RU")}</span> : null}
                </div>
                <label className="block text-xs text-muted-foreground">
                  Новый API-ключ (пусто — оставить прежний)
                  <input
                    value={ch.apiKey}
                    onChange={(e) => setChannels((cur) => cur.map((c, k) => (k === i ? { ...c, apiKey: e.target.value } : c)))}
                    className={FIELD}
                    autoComplete="off"
                  />
                </label>
                <label className="block text-xs text-muted-foreground">
                  Новый ID канала/инстанса (пусто — оставить прежний)
                  <input
                    value={ch.channelId}
                    onChange={(e) => setChannels((cur) => cur.map((c, k) => (k === i ? { ...c, channelId: e.target.value } : c)))}
                    className={FIELD}
                    autoComplete="off"
                  />
                </label>
              </div>
            ))}
            <div className="space-y-2 rounded-card border border-border px-3 py-2.5" data-testid="messenger-draft">
              <p className="text-xs font-medium text-foreground">Добавить канал</p>
              <div className="flex min-w-0 flex-wrap gap-1.5" role="group" aria-label="Провайдер агрегатора">
                {(Object.keys(PROVIDER_LABELS) as Array<keyof typeof PROVIDER_LABELS>).map((p) => (
                  <button
                    key={p}
                    type="button"
                    aria-pressed={draft.provider === p}
                    data-testid={`messenger-provider-${p}`}
                    onClick={() => setDraft((cur) => ({ ...cur, provider: p }))}
                    className={cn(
                      "transition-ui inline-flex h-8 items-center rounded-chip border px-3 text-[13px] font-medium",
                      draft.provider === p ? "border-ring bg-accent-soft text-foreground" : "border-border bg-card text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {PROVIDER_LABELS[p]}
                  </button>
                ))}
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="block text-xs text-muted-foreground">
                  Название канала
                  <input value={draft.name} onChange={(e) => setDraft((cur) => ({ ...cur, name: e.target.value }))} maxLength={120} className={FIELD} data-testid="messenger-name" />
                </label>
                <label className="block text-xs text-muted-foreground">
                  API-ключ агрегатора
                  <input value={draft.apiKey} onChange={(e) => setDraft((cur) => ({ ...cur, apiKey: e.target.value }))} maxLength={300} className={FIELD} autoComplete="off" data-testid="messenger-api-key" />
                </label>
              </div>
              <label className="block text-xs text-muted-foreground">
                ID канала / инстанса (Wazzup24 channel id, Green-API instanceId, Salebot project id)
                <input value={draft.channelId} onChange={(e) => setDraft((cur) => ({ ...cur, channelId: e.target.value }))} maxLength={120} className={FIELD} autoComplete="off" data-testid="messenger-channel-id" />
              </label>
            </div>
            <Button size="sm" onClick={() => void save()} disabled={saving} data-testid="messenger-save">
              Сохранить каналы
            </Button>
          </>
        )}
        {feedback ? (
          <p className="text-xs text-status" role="status" data-testid="messenger-feedback">
            {feedback}
          </p>
        ) : null}
        {error ? (
          <p className="text-xs text-critical" role="alert" data-testid="messenger-error">
            {error}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
