"use client";

import { Check, Copy, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/state";
import { Switch } from "@/components/ui/switch";
import { useApiAudit, useApiKeys, useCreateApiKey, useDeleteApiKey, useToggleApiKey, type ApiAuditEntry } from "@/lib/api/hooks";
import { V1_RATE_LIMIT } from "@/lib/selectors/system";
import { userRoleLabel } from "@/lib/constants";

const FIELD = "h-9 w-full rounded-sm border border-input bg-card px-2.5 text-sm focus-visible:outline-2 focus-visible:outline-ring";

/**
 * Вкладка «Открытый API» (этап 28): управление API-ключами внешних систем и журнал аудита
 * вызовов /api/v1. Ключ хранится на сервере только как sha256-хэш — полный секрет показывается
 * один раз при создании (скопировать и сохранить); в списке видны префиксы. Права вызова =
 * роли владельца (viewer — чтение, manager+ — создание). Лимит V1_RATE_LIMIT запросов/мин
 * (окно 60 сек, счётчик в памяти процесса). Исходящие вебхуки — вкладка «Уведомления» (этапы 23–26).
 */

function fmtTime(ms?: number): string {
  if (!ms) return "—";
  return new Date(ms).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

const STATUS_LABEL: Record<number, string> = { 0: "…", 401: "401 нет ключа", 403: "403 отказ", 429: "429 лимит", 500: "500" };

export function ApiSettingsTab() {
  const keysQ = useApiKeys();
  const auditQ = useApiAudit();
  const create = useCreateApiKey();
  const toggle = useToggleApiKey();
  const remove = useDeleteApiKey();
  const [name, setName] = useState("");
  const [created, setCreated] = useState<string | null>(null); // одноразовый секрет
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showAudit, setShowAudit] = useState(false);

  if (keysQ.isLoading) return <div className="space-y-2"><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-4/5" /></div>;
  if (keysQ.isError) return <ErrorState message={"Ключи не загрузились: " + keysQ.error.message} onRetry={() => void keysQ.refetch()} />;

  const keys = keysQ.data?.items ?? [];
  const audit = auditQ.data?.items ?? [];

  return (
    <div className="space-y-3">
      <div>
        <p className="text-sm font-medium">Открытый API v1</p>
        <p className="text-xs text-muted-foreground">
          Внешние системы вызывают GET/POST /api/v1/leads, /api/v1/tasks и GET /api/v1/notifications с заголовком X-API-Key (или Authorization: Bearer).
          Права ключа = роли владельца: наблюдатель — только чтение. Лимит — {V1_RATE_LIMIT} запросов в минуту на ключ (счётчик в памяти сервера, сбрасывается при рестарте).
          Исходящие вебхуки настраиваются во вкладке «Уведомления» (до 3 URL, тумблер по событиям).
        </p>
      </div>

      {created ? (
        <div className="rounded-sm border border-accent bg-accent-soft p-3 space-y-2" data-testid="apikey-created">
          <p className="text-[13px] font-medium">Ключ создан — скопируйте его сейчас: он показывается один раз и нигде не хранится.</p>
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 overflow-x-auto rounded-sm bg-card px-2 py-1.5 text-[12px]" data-testid="apikey-secret">{created}</code>
            <Button
              variant="secondary"
              size="sm"
              onClick={async () => {
                try { await navigator.clipboard.writeText(created); setCopied(true); } catch { setCopied(false); }
              }}
              data-testid="apikey-copy"
            >
              {copied ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
              {copied ? "Скопировано" : "Скопировать"}
            </Button>
          </div>
          <Button variant="ghost" size="sm" onClick={() => { setCreated(null); setCopied(false); }} data-testid="apikey-created-done">Готово</Button>
        </div>
      ) : null}
      {error ? (
        <p role="alert" aria-live="polite" className="text-[12.5px] text-muted-foreground" data-testid="apikey-error">{error}</p>
      ) : null}

      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const trimmed = name.trim();
          if (!trimmed) return;
          create.mutate(trimmed, {
            onSuccess: (d) => { setCreated(d.secret); setName(""); setError(null); },
            onError: (e) => setError(e.message)
          });
        }}
        data-testid="apikey-form"
      >
        <div className="min-w-[220px] flex-1 space-y-1">
          <label htmlFor="apikey-name" className="text-[13px] font-medium text-muted-foreground">Имя ключа</label>
          <input id="apikey-name" className={FIELD} value={name} onChange={(e) => setName(e.target.value)} placeholder="Например: Интеграция 1С" data-testid="apikey-name" />
        </div>
        <Button type="submit" disabled={!name.trim() || create.isPending} data-testid="apikey-create">
          <Plus className="size-3.5" aria-hidden />
          Создать ключ
        </Button>
      </form>

      {keys.length === 0 ? (
        <p className="rounded-sm border border-input px-3 py-4 text-sm text-muted-foreground" data-testid="apikey-empty">Ключей пока нет — внешние системы пока не могут вызывать API.</p>
      ) : (
        <ul className="space-y-2" data-testid="apikey-list">
          {keys.map((k) => (
            <li key={k.id} className="flex flex-wrap items-center gap-2 rounded-sm border border-input p-3" data-testid="apikey-row" data-key-id={k.id} data-enabled={k.enabled ? "on" : "off"}>
              <Switch
                checked={k.enabled}
                label={k.enabled ? "Отключить ключ" : "Включить ключ"}
                testId="apikey-enabled"
                onCheckedChange={(v) => toggle.mutate({ id: k.id, enabled: v }, { onError: (e) => setError(e.message) })}
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{k.name}</span>
                <span className="block text-xs text-muted-foreground">
                  <span className="font-data">{k.prefix}…</span> · владелец {k.ownerLogin} ({userRoleLabel(k.ownerRole)}) · создан {fmtTime(k.createdAt)} · использован {fmtTime(k.lastUsedAt)}
                </span>
              </span>
              <Badge variant="outline" className={k.enabled ? "text-status" : "text-muted-foreground"}>
                <span className={k.enabled ? "size-1.5 rounded-full bg-status" : "size-1.5 rounded-full bg-muted-foreground"} aria-hidden />
                {k.enabled ? "Включён" : "Выключен"}
              </Badge>
              <Button
                variant="ghost"
                size="sm"
                aria-label={"Удалить ключ «" + k.name + "»"}
                onClick={() => remove.mutate(k.id, { onError: (e) => setError(e.message) })}
                data-testid="apikey-delete"
              >
                <Trash2 className="size-3.5" aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}

      <div>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setShowAudit((v) => {
              if (!v) void auditQ.refetch(); // свежий журнал при каждом раскрытии
              return !v;
            });
          }}
          aria-expanded={showAudit}
          data-testid="api-audit-toggle"
        >
          Журнал аудита{audit.length > 0 ? ` (${audit.length})` : ""}
        </Button>
        {showAudit ? (
          auditQ.isLoading ? <Skeleton className="h-8 w-full" /> : (
            <div className="mt-1 rounded-sm border border-input p-3" data-testid="api-audit">
              {audit.length === 0 ? (
                <p className="text-xs text-muted-foreground">Вызовов /api/v1 ещё не было.</p>
              ) : (
                <ul className="space-y-1">
                  {audit.slice(0, 10).map((a: ApiAuditEntry, i) => (
                    <li key={i} className="text-xs text-muted-foreground">
                      <span className="font-data mr-1.5 text-foreground">{fmtTime(a.time)}</span>
                      <span className="font-data mr-1.5">{a.keyPrefix}</span>
                      {a.method} {a.route} — {STATUS_LABEL[a.status] ?? String(a.status)}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )
        ) : null}
      </div>
    </div>
  );
}
