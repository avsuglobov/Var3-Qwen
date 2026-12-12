"use client";

import { Check, Copy, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/state";
import { Switch } from "@/components/ui/switch";
import { useCreateHook, useDeleteHook, useInboundHooks, useOutboundExport, useSaveOutbound, useSendOutbound, useUpdateHook, type HookView } from "@/lib/api/hooks";

const FIELD = "h-9 w-full rounded-sm border border-input bg-card px-2.5 text-sm focus-visible:outline-2 focus-visible:outline-ring";

function fmtTime(ms?: number | null): string {
  if (!ms) return "—";
  return new Date(ms).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

const LAST_STATUS: Record<number, string> = { 200: "200 ок", 400: "400 не JSON", 401: "401 секрет", 409: "409 выключен", 413: "413 велико" };

/**
 * Вкладка «Вебхуки» (этап 34): входящие вебхуки сторонних систем (POST /api/hook/<id> с
 * секретом → событие hook.received в шину этапа 23 → правила автоматизаций этапа 27) и
 * выгрузка лидов наружу на свой webhook-приёмник (URL задаёт пользователь, POST JSON с
 * заголовком X-Export-Secret, расписание 0/24/168 ч). Секреты хранятся в secrets.json, в
 * браузер уходят масками; полный секрет показывается один раз при создании (прецедент
 * API-ключей этапа 28). Файловые выгрузки CSV/XLSX — в «Аналитике» (этап 25), без изменений.
 */
export function HooksSettingsTab() {
  return (
    <div className="space-y-6">
      <InboundSection />
      <OutboundSection />
    </div>
  );
}

/* ------------------------------------------------------------ Входящие вебхуки */

function InboundSection() {
  const hooksQ = useInboundHooks();
  const create = useCreateHook();
  const update = useUpdateHook();
  const remove = useDeleteHook();
  const [name, setName] = useState("");
  const [created, setCreated] = useState<(HookView & { secret: string }) | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (hooksQ.isLoading) return <div className="space-y-2"><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-4/5" /></div>;
  if (hooksQ.isError) return <ErrorState message={"Вебхуки не загрузились: " + hooksQ.error.message} onRetry={() => void hooksQ.refetch()} />;

  const hooks = hooksQ.data?.hooks ?? [];
  const submit = (): void => {
    const n = name.trim();
    if (!n) return;
    setError(null);
    create.mutate(n, {
      onSuccess: (h) => {
        setCreated(h);
        setCopied(false);
        setName("");
      },
      onError: (e: Error) => setError(e.message)
    });
  };
  const curl = (h: HookView & { secret: string }): string =>
    `curl -X POST ${typeof window !== "undefined" ? window.location.origin : ""}/api/hook/${h.id} -H "content-type: application/json" -H "X-Webhook-Secret: ${h.secret}" -d '{"name":"Клиент из формы","from":"Лендинг","phone":"+7 900 000-00-00"}'`;

  return (
    <Card>
      <CardContent>
        <p className="text-sm font-medium">Входящие вебхуки</p>
        <p className="mt-1 text-xs text-muted-foreground">
          Внешняя система шлёт POST /api/hook/&lt;id&gt; с секретом в заголовке X-Webhook-Secret (или Authorization: Bearer) — приложение
          публикует событие «Вебхук получен» в колокольчик и правила «Автоматизаций» (триггер «Входящий вебхук», поля условий:
          «Вебхук (имя)», «Тело вебхука (JSON)» и скалярные поля тела — name, from, phone…). Тело — JSON до 256 КБ.
        </p>

        {created ? (
          <div className="mt-3 rounded-sm border border-accent bg-accent-soft p-3 space-y-2" data-testid="hook-created">
            <p className="text-[13px] font-medium">Вебхук «{created.name}» создан — скопируйте секрет сейчас: он показывается один раз.</p>
            <div className="flex items-center gap-2">
              <code className="min-w-0 flex-1 overflow-x-auto rounded-sm bg-card px-2 py-1.5 text-[12px]" data-testid="hook-secret">{created.secret}</code>
              <Button variant="secondary" size="sm" onClick={async () => { try { await navigator.clipboard.writeText(created.secret); setCopied(true); } catch { setCopied(false); } }} data-testid="hook-secret-copy">
                {copied ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
                {copied ? "Скопировано" : "Скопировать"}
              </Button>
            </div>
            <p className="text-[12px] text-muted-foreground">Endpoint: POST /api/hook/{created.id}</p>
            <code className="block overflow-x-auto whitespace-pre rounded-sm bg-card px-2 py-1.5 text-[11.5px]" data-testid="hook-curl">{curl(created)}</code>
            <Button variant="ghost" size="sm" onClick={() => setCreated(null)} data-testid="hook-created-done">Готово</Button>
          </div>
        ) : null}

        <div className="mt-3 flex flex-wrap items-center gap-2" data-testid="hooks-create">
          <input value={name} onChange={(e) => { setName(e.target.value); if (error) setError(null); }} onKeyDown={(e) => { if (e.key === "Enter") submit(); }} placeholder="Название («Заявки с лендинга»)" aria-label="Название вебхука" className={FIELD + " min-w-0 flex-1 sm:max-w-xs"} data-testid="hooks-name" />
          <Button size="sm" onClick={submit} data-testid="hooks-create-btn">
            <Plus className="size-4" aria-hidden />
            Создать
          </Button>
        </div>
        {error ? <p role="alert" className="mt-1.5 text-[12px] text-destructive" data-testid="hooks-error">{error}</p> : null}

        <ul className="mt-3 space-y-2" data-testid="hooks-list">
          {hooks.map((h) => (
            <li key={h.id} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 rounded-sm border border-border px-3 py-2" data-testid="hooks-row" data-hook={h.id}>
              <span className="min-w-0 flex-1 truncate text-sm">{h.name}</span>
              <code className="font-data text-[11.5px] text-muted-foreground">{h.secretMasked}</code>
              {h.enabled === false ? <Badge variant="outline" className="text-xs">Выключен</Badge> : <Badge variant="outline" className="text-xs"><span className="size-1.5 rounded-full bg-status" aria-hidden />Включён</Badge>}
              <span className="text-[12px] text-muted-foreground" data-testid="hooks-row-status">
                {h.lastReceivedAt ? `последний: ${fmtTime(h.lastReceivedAt)}, ${LAST_STATUS[h.lastStatus ?? 0] ?? h.lastStatus}` : "запросов ещё не было"}
              </span>
              {h.lastError ? <span className="w-full text-[12px] text-destructive" role="alert">{h.lastError.message}</span> : null}
              <Switch checked={h.enabled !== false} label={h.enabled === false ? `Включить «${h.name}»` : `Выключить «${h.name}»`} onCheckedChange={(v) => update.mutate({ id: h.id, enabled: v })} testId="hooks-row-toggle" />
              <Button variant="ghost" size="sm" aria-label={`Удалить «${h.name}»`} data-testid="hooks-row-delete" onClick={() => remove.mutate(h.id)}>
                <Trash2 className="size-4" aria-hidden />
              </Button>
            </li>
          ))}
          {hooks.length === 0 ? <li className="py-2 text-[13px] text-muted-foreground">Вебхуков ещё нет — создайте первый и передайте секрет внешней системе.</li> : null}
        </ul>
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------ Выгрузка лидов наружу */

function OutboundSection() {
  const outQ = useOutboundExport();
  const save = useSaveOutbound();
  const send = useSendOutbound();
  const [url, setUrl] = useState<string | null>(null);
  const [secret, setSecret] = useState("");
  const [feedback, setFeedback] = useState<{ text: string; kind: "status" | "alert" }>({ text: "", kind: "status" });

  if (outQ.isLoading) return <div className="space-y-2"><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-2/3" /></div>;
  if (outQ.isError) return <ErrorState message={"Настройки выгрузки не загрузились: " + outQ.error.message} onRetry={() => void outQ.refetch()} />;

  const out = outQ.data;
  const urlValue = url ?? out?.url ?? "";

  const saveBlock = (patch: { url?: string; secret?: string; intervalHours?: 0 | 24 | 168; clearSecret?: boolean }): void => {
    save.mutate(patch, {
      onSuccess: () => setFeedback({ text: patch.intervalHours === undefined ? "Сохранено" : patch.intervalHours === 0 ? "Периодическая выгрузка выключена" : patch.intervalHours === 24 ? "Выгрузка будет выполняться раз в 24 часа" : "Выгрузка будет выполняться раз в 7 дней", kind: "status" }),
      onError: (e: Error) => setFeedback({ text: e.message, kind: "alert" })
    });
  };

  return (
    <Card>
      <CardContent>
        <p className="text-sm font-medium">Выгрузка лидов наружу</p>
        <p className="mt-1 text-xs text-muted-foreground">
          Приложение шлёт POST JSON {'{sentAt, count, leads:[…]}'} на ваш приёмник с заголовком X-Export-Secret (если задан) —
          расписание 0/24/168 ч (тикер раз в час, по образцу отчётов на email). Файловые выгрузки CSV/XLSX остаются в «Аналитике».
          Волна 6 (Шаг 22): секрет задан — тело дополнительно подписывается HMAC-SHA256, заголовки X-AIWS-Timestamp и
          X-AIWS-Signature «sha256=&lt;hex&gt;» от строки «время_в_мс.тело»; приёмник сверяет подпись и свежесть timestamp.
          Секрет хранится на сервере и в браузер не возвращается — только маска; символы — латиница/знаки (уходит HTTP-заголовком).
        </p>

        <div className="mt-3 grid min-w-0 gap-2 sm:grid-cols-[1fr_auto]" data-testid="outbound-url-row">
          <input value={urlValue} onChange={(e) => setUrl(e.target.value)} placeholder="https://ваш-сервис.example/hook/aiws-leads" aria-label="URL приёмника" className={FIELD + " min-w-0"} data-testid="outbound-url" />
          <Button size="sm" variant="secondary" data-testid="outbound-url-save" onClick={() => saveBlock({ url: urlValue })}>Сохранить URL</Button>
        </div>

        <div className="mt-2 grid min-w-0 gap-2 sm:grid-cols-[1fr_auto]" data-testid="outbound-secret-row">
          <input value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={out?.secretMasked ? `Секрет (${out.secretMasked}) — введите новый или оставьте пустым` : "Секрет (необязательно)"} aria-label="Секрет выгрузки" className={FIELD + " min-w-0"} data-testid="outbound-secret" />
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" data-testid="outbound-secret-save" onClick={() => { saveBlock({ secret }); setSecret(""); }}>Сохранить секрет</Button>
            {out?.secretMasked ? <Button size="sm" variant="ghost" data-testid="outbound-secret-clear" onClick={() => saveBlock({ clearSecret: true })}>Убрать</Button> : null}
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2" data-testid="outbound-controls">
          {[0, 24, 168].map((h) => (
            <Button key={h} size="sm" variant={(out?.intervalHours ?? 0) === h ? "default" : "secondary"} aria-pressed={(out?.intervalHours ?? 0) === h} data-testid={`outbound-interval-${h}`} onClick={() => saveBlock({ intervalHours: h as 0 | 24 | 168 })}>
              {h === 0 ? "Выкл" : h === 24 ? "Ежедневно" : "Еженедельно"}
            </Button>
          ))}
          <Button size="sm" variant="secondary" data-testid="outbound-send" onClick={() => send.mutate(undefined, { onSuccess: (d) => setFeedback({ text: d.message, kind: d.ok ? "status" : "alert" }), onError: (e: Error) => setFeedback({ text: e.message, kind: "alert" }) })}>
            Отправить сейчас
          </Button>
        </div>

        <p className="mt-2 text-[12px] text-muted-foreground" data-testid="outbound-state">
          {(out?.intervalHours ?? 0) === 0
            ? "Периодическая выгрузка выключена — доступна кнопкой «Отправить сейчас»."
            : `Выгрузка выполняется раз в ${(out?.intervalHours ?? 0) === 24 ? "24 часа" : "7 дней"}.`}
          {out?.lastSentAt ? ` Последняя выгрузка: ${fmtTime(out.lastSentAt)}, лидов: ${out.lastCount ?? 0}.` : " Выгрузок ещё не было."}
        </p>
        {out?.lastError ? (
          <p role="alert" className="mt-1 text-[12px] text-destructive" data-testid="outbound-lasterror">{out.lastError.message}</p>
        ) : null}
        {feedback.text ? (
          <p role={feedback.kind === "alert" ? "alert" : "status"} aria-live="polite" className={"mt-1 text-[12px] " + (feedback.kind === "alert" ? "text-destructive" : "text-muted-foreground")} data-testid="outbound-feedback">
            {feedback.text}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
