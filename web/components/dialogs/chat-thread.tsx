"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Bot, ChevronLeft, FileText, ImagePlus, Mic, Paperclip, Send, Square, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChannelGlyph } from "@/components/agents/channel-icon";
import { requestAiReply, type AiReplyResult } from "@/lib/ai-client";
import { useMessengerReply, useTranscribe, useUpdateConversation } from "@/lib/api/hooks";
import { formatLocalHM } from "@/lib/clock";
import { ACTOR_META, MODE_META, addMessagePatch, fmtBytes, nowTime } from "@/lib/selectors/dialogs";
import { MAX_ATTACHMENT_BYTES, MAX_MESSAGE_ATTACHMENTS, MESSENGER_CHANNELS, type Attachment, type Channel, type Conversation } from "@/lib/schemas";
import type { ChatMessage } from "@/lib/selectors/dialogs";
import { cn } from "@/lib/utils";

/** Содержимое файла в base64 (без префикса DataURL): снимок хранит вложения целиком (этап 6). */
async function readAsBase64(file: File): Promise<string> {
  const buf = new Uint8Array(await file.arrayBuffer());
  let bin = "";
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Файл в data-URL (для картинок в vision-запросе, этап 30). */
function dataUrlOf(a: Attachment): string {
  return `data:${a.mime || "image/png"};base64,${a.data}`;
}

/** Оформление сообщения по автору (правка приёмки 2.6: пузыри без рамок, как в макете). */
const MSG_CLASSES: Record<ChatMessage["from"], string> = {
  client: "bg-muted text-foreground",
  ai: "bg-card text-foreground",
  human: "bg-primary text-primary-foreground"
};

/** Волна 2 (Шаг 6): пометка черновика ИИ, ожидающего одобрения менеджера (совпадает с сервером). */
const MESSENGER_DRAFT_NOTE = "Черновик ИИ — ожидает одобрения менеджера";

/**
 * Переписка: шапка (имя клиента и подпись «Канал · Сотрудник» одной строкой — правка
 * приёмки), чип режима, лента сообщений, композер. Поведение прототипа:
 * в режиме «ИИ» поле отключено («Передать менеджеру»), ответ менеджера отправляется
 * и переводит диалог в «ИИ в режиме чтения», лента прокручена к последнему сообщению.
 */
export function ChatThread({ conv, channels, agentName, onBack, className, headerAction, readOnly = false }: {
  conv: Conversation;
  channels: readonly Channel[];
  agentName: string;
  onBack: () => void;
  className?: string;
  headerAction?: ReactNode;
  /** Наблюдатель — только чтение (этап 10): смена статуса и режима скрыты/отключены; поле ввода остаётся (сервер по-прежнему 403 — честный тост). */
  readOnly?: boolean;
}) {
  const update = useUpdateConversation();
  // Волна 2 (Шаг 6): диалоги мессенджеров (WhatsApp/VK/Max) отправляются адаптером агрегатора —
  // ответ менеджера и одобренный черновик ИИ уходят провайдеру, реплика дописывается сервером.
  const messengerReply = useMessengerReply();
  const isMessenger = (MESSENGER_CHANNELS as readonly string[]).includes(conv.channel);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  /** Этап 16: запрос ответа ИИ по инструкции сотрудника и базе знаний. */
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  // Волна 2 (Шаг 7): бронь ИИ, удержанная правилом «Онлайн-запись» (approve) — ожидает кнопки менеджера.
  const [bookingHold, setBookingHold] = useState<NonNullable<AiReplyResult["booking"]> | null>(null);
  const [bookingBusy, setBookingBusy] = useState(false);
  /** Выбранные вложения (этап 6): валидируются до отправки, уходят вместе с сообщением. */
  const [files, setFiles] = useState<Attachment[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  /** Этап 30: STT — запись голоса (MediaRecorder) или аудиофайл; текст попадает в поле ввода. */
  const transcribe = useTranscribe();
  const [recorder, setRecorder] = useState<MediaRecorder | null>(null);
  const [recording, setRecording] = useState(false);
  const [sttBusy, setSttBusy] = useState(false);
  const [sttError, setSttError] = useState<string | null>(null);
  const channel = channels.find((ch) => ch.id === conv.channel);
  const mode = MODE_META[conv.mode];
  const locked = conv.mode === "ai";

  // Лента всегда прокручена к последнему сообщению (data-autoscroll в прототипе)
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [conv.id, conv.messages.length]);

  const fail = () => setError("Не удалось отправить. Данные не сохранились — попробуйте ещё раз.");

  /**
   * Этап 16: «Ответ ИИ» — сервер собирает ответ по инструкции сотрудника, тезисам базы знаний
   * и последним сообщениям диалога. Без настроенного провайдера приходит честный демо-ответ
   * с пометкой «не LLM»; при сбое провайдера показывается ошибка, а не подменённый ответ.
   */
  const requestAi = () => {
    if (aiBusy) return;
    // Этап 30: последняя реплика клиента с текстом или изображениями — картинки уходят
    // vision-модели как data-URL; без текста реплика дополняется явной просьбой анализа.
    const lastClient = [...conv.messages].reverse().find((m) => m.from === "client" && (m.text || m.attachments?.some((a) => a.mime?.startsWith("image/") && a.data)));
    if (!lastClient) return;
    setAiBusy(true);
    setAiError(null);
    const images = (lastClient.attachments ?? []).filter((a) => a.mime?.startsWith("image/") && a.data).slice(0, 3).map(dataUrlOf);
    const message = lastClient.text || "Проанализируй изображение и опиши, что на нём";
    const history = conv.messages
      .filter((m) => m.text)
      .slice(-10)
      .map((m) => ({ role: m.from === "client" ? ("user" as const) : ("assistant" as const), content: m.text }));
    requestAiReply({ scope: "dialog", agentId: conv.agentId, message, history, ...(images.length ? { images } : {}) })
      .then((r) => {
        // Волна 2 (Шаг 7): бронь из директивы BookSlot — approve-режим держит её для одобрения менеджера.
        setBookingHold(r.booking && !r.booking.executed && !r.booking.error ? r.booking : null);
        // Волна 2 (Шаг 6): в диалоге мессенджера ответ ИИ уходит через адаптер агрегатора —
        // при правиле «Ответ клиенту: согласует» сервер сохранит его черновиком «ожидает одобрения».
        if (isMessenger) {
          return messengerReply
            .mutateAsync({ id: conv.id, body: { text: r.text, source: "ai" } })
            .then((reply) => {
              if (reply.heldForApproval) setAiError("Ответ ИИ сохранён черновиком — для отправки в мессенджер нужно одобрение менеджера.");
            })
            .catch((e: Error) => setAiError(e.message || "Не удалось отправить ответ в мессенджер."));
        }
        const msg: ChatMessage = { from: "ai", text: r.text, time: nowTime(), note: r.note };
        update.mutate(
          { id: conv.id, patch: addMessagePatch(conv, msg) },
          { onError: () => setAiError("Не удалось сохранить ответ ИИ — попробуйте ещё раз.") }
        );
      })
      .catch((e: Error) => setAiError(e.message || "Сервис ИИ недоступен — попробуйте ещё раз."))
      .finally(() => setAiBusy(false));
  };

  /** Выбор файлов: не больше трёх на сообщение, каждый до 1 МБ; при нарушении — ошибка, партия целиком отклоняется. */
  const pickFiles = async (list: FileList | null): Promise<void> => {
    if (!list || list.length === 0) return;
    setFileError(null);
    const incoming = Array.from(list);
    if (files.length + incoming.length > MAX_MESSAGE_ATTACHMENTS) {
      setFileError(`Не больше ${MAX_MESSAGE_ATTACHMENTS} файлов на сообщение`);
      return;
    }
    if (incoming.some((f) => f.size > MAX_ATTACHMENT_BYTES)) {
      setFileError("Файл больше 1 МБ — вложение не принято");
      return;
    }
    const audio = incoming.filter((f) => f.type.startsWith("audio/"));
    const rest = incoming.filter((f) => !f.type.startsWith("audio/"));
    if (audio.length > 0) {
      // Этап 30: аудиофайл — не вложение, а голосовое сообщение: распознаётся, текст в поле
      void transcribeAudio(audio[0]);
    }
    const accepted: Attachment[] = [];
    for (const f of rest) {
      accepted.push({ name: f.name, size: f.size, mime: f.type || undefined, data: await readAsBase64(f) });
    }
    setFiles((cur) => [...cur, ...accepted]);
  };

  /** STT: аудио в base64 → текст в поле ввода; ошибка — честное сообщение, текст не выдумывается. */
  const transcribeAudio = async (file: File): Promise<void> => {
    setSttBusy(true);
    setSttError(null);
    try {
      const base64 = await readAsBase64(file);
      const r = await transcribe.mutateAsync({ audioBase64: base64, mime: file.type || "audio/webm" });
      setValue((cur) => (cur.trim() ? cur.trim() + " " + r.text : r.text));
    } catch (e) {
      setSttError(e instanceof Error && e.message ? e.message : "Распознавание речи не удалось — попробуйте ещё раз");
    } finally {
      setSttBusy(false);
    }
  };

  /** Запись голоса с микрофона; в окружении без микрофона — честная ошибка. */
  const toggleRecording = async (): Promise<void> => {
    if (recording && recorder) {
      recorder.stop();
      return;
    }
    setSttError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      rec.ondataavailable = (ev) => chunks.push(ev.data);
      rec.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        setRecording(false);
        setRecorder(null);
        const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
        void transcribeAudio(new File([blob], "voice.webm", { type: blob.type }));
      };
      rec.start();
      setRecorder(rec);
      setRecording(true);
    } catch {
      setSttError("Микрофон недоступен — прикрепите аудиофайл или разрешите доступ к микрофону");
    }
  };

  const send = () => {
    const text = value.trim();
    if (!text && files.length === 0) return;
    setError(null);
    // Волна 2 (Шаг 6): диалог мессенджера — текст уходит провайдеру через адаптер агрегатора;
    // вложения адаптер не передаёт (честное предупреждение), лента обновляется сервером.
    if (isMessenger) {
      if (files.length > 0) {
        setError("Вложения через агрегатор мессенджеров не отправляются — уйдёт только текст без файлов.");
        return;
      }
      messengerReply
        .mutateAsync({ id: conv.id, body: { text, source: "human" } })
        .catch((e: Error) => setError(e.message || "Не удалось отправить сообщение в мессенджер."));
      setValue("");
      return;
    }
    const msg: ChatMessage = { from: "human", text, time: nowTime(), ...(files.length ? { attachments: files } : {}) };
    update.mutate(
      { id: conv.id, patch: addMessagePatch(conv, msg, "reading") },
      { onError: fail }
    );
    setValue("");
    setFiles([]);
    setFileError(null);
  };

  return (
    // Колонки без общей скруглённой рамки (правка приёмки): тред — плоская колонка,
    // линия-разделитель — левая граница панели контекста (xl:border-l).
    <div className={cn("flex min-w-0 flex-col overflow-hidden bg-card", className)} data-testid="chat-thread" data-conv-id={conv.id}>
      {/* Шапка — имя клиента и подпись «Канал · Сотрудник» одной строкой (правка приёмки,
          как в макете): назад (мобильный), затем имя и подпись в одном ряду (без монограммы
          — в макете её нет), чип режима, «Передать менеджеру»/«Вернуть ИИ», компактный
          статус. Блок имени — flex-auto (базовая ширина по содержимому, усечение только при
          реальной нехватке), поэтому имя не вытесняется в ноль кнопками справа; на узкой
          ширине кнопки режима — иконками, у подписи — ellipsis. */}
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-2 border-b border-border px-3 py-2.5">
        <Button variant="ghost" size="icon" className="lg:hidden" aria-label="К списку диалогов" title="К списку диалогов" onClick={onBack} data-testid="chat-back">
          <ChevronLeft aria-hidden />
        </Button>
        {/* Правка приёмки п.7: имя клиента и подпись «Канал · Сотрудник» — целиком, без
            усечения; при нехватке места на вторую строку переносятся статус и кнопки
            (правая группа flex-wrap), а не имя. */}
        <div className="flex min-w-0 flex-auto flex-wrap items-baseline gap-x-2">
          <span className="font-heading min-w-0 text-[20px] font-semibold leading-tight" data-testid="chat-contact-name">{conv.contactName}</span>
          <span className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground" data-testid="chat-contact-sub">
            {channel ? <ChannelGlyph name={channel.icon} /> : null}
            <span>{channel?.name ?? conv.channel} · {agentName}</span>
          </span>
        </div>
        {headerAction ? <div className="shrink-0" data-testid="chat-header-context-action">{headerAction}</div> : null}
        <span className={cn("inline-flex shrink-0 items-center gap-1.5 rounded-chip px-2.5 py-1 text-xs font-medium", mode.chipClass)} data-testid="chat-mode">
          {mode.dotClass ? <span className={cn("size-2 shrink-0 rounded-full", mode.dotClass)} aria-hidden /> : null}
          {mode.label}
        </span>
        {/* «Передать менеджеру» / «Вернуть ИИ» — в шапке переписки (правка приёмки 2.6, макет A7);
            из композера убраны. Тестовые id сохранены — проверки диалогов не меняют маршрут клика.
            На узких экранах и до 2xl — только иконки (подсказка и aria-label сохранены),
            шапка остаётся в одну строку. */}
        {!readOnly && locked ? (
          <Button
            variant="secondary"
            size="sm"
            className="shrink-0 px-2 2xl:px-3"
            data-testid="chat-takeover"
            title="Передать менеджеру"
            aria-label="Передать менеджеру"
            onClick={() => update.mutate({ id: conv.id, patch: { mode: "human" } }, { onError: fail })}
          >
            <Users aria-hidden />
            <span className="hidden 2xl:inline">Передать менеджеру</span>
          </Button>
        ) : null}
        {!readOnly && !locked ? (
          <Button variant="secondary" size="sm" className="shrink-0 px-2 2xl:px-3" data-testid="chat-giveback" title="Вернуть диалог ИИ" aria-label="Вернуть диалог ИИ" onClick={() => update.mutate({ id: conv.id, patch: { mode: "ai" } }, { onError: fail })}>
            <Bot aria-hidden />
            <span className="hidden 2xl:inline">Вернуть ИИ</span>
          </Button>
        ) : null}
        {/* П.7 этапа 12: выбор статуса обработки («Новое» и др.) переехал из шапки в панель
            «Кто обратился» (chat-context-card) — шапка больше не переносит его на вторую строку. */}
      </div>

      {/* Лента сообщений: тянется на всю высоту колонки (flex-1), минимум 360 px */}
      <div ref={listRef} role="log" aria-label="Сообщения диалога" aria-live="polite" aria-relevant="additions text" aria-atomic="false" className="min-h-[360px] min-w-0 flex-1 overflow-y-auto px-4 py-3" data-testid="chat-messages">
        <div className="flex flex-col gap-2.5">
          {conv.messages.map((m, i) => (
            <div
              key={i}
              data-testid="chat-msg"
              data-from={m.from}
              className={cn("max-w-[85%] self-start rounded-sm px-3 py-2 text-sm", MSG_CLASSES[m.from], m.from === "human" && "self-end text-right")}
            >
              <span className={cn("mb-1 block text-xs font-medium", m.from === "human" ? "text-primary-bg-fg" : "text-muted-foreground")}>
                {ACTOR_META[m.from]}
              </span>
              {m.text ? <div className="whitespace-pre-wrap break-words">{m.text}</div> : null}
              {m.attachments?.length ? (
                <div className={cn("mt-1.5 flex flex-col items-start gap-1", m.from === "human" && "items-end")}>
                  {m.attachments.map((a, k) =>
                    a.data && a.mime?.startsWith("image/") ? (
                      // eslint-disable-next-line @next/next/no-img-element -- data-URL изображения «Ответ ИИ» (этап 30): base64 в снимке, next/image data:-URL не оптимизирует
                      <img
                        key={k}
                        src={`data:${a.mime};base64,${a.data}`}
                        alt={`Изображение: ${a.name}`}
                        className="max-h-40 max-w-[240px] rounded-sm border border-border object-cover"
                        data-testid="chat-image"
                        data-name={a.name}
                      />
                    ) : a.data ? (
                      <a
                        key={k}
                        href={`data:${a.mime || "application/octet-stream"};base64,${a.data}`}
                        download={a.name}
                        title="Скачать вложение"
                        className={cn(
                          "inline-flex max-w-[240px] items-center gap-1.5 rounded-chip border px-2 py-1 text-xs underline-offset-2 hover:underline",
                          m.from === "human" ? "border-primary-foreground/40" : "border-border"
                        )}
                        data-testid="chat-attachment"
                        data-name={a.name}
                      >
                        <FileText className="size-3.5 shrink-0" aria-hidden />
                        <span className="min-w-0 truncate">{a.name}</span>
                        <span className="shrink-0 opacity-80"> · {fmtBytes(a.size)}</span>
                      </a>
                    ) : (
                      <span
                        key={k}
                        title="Содержимое файла не сохранено"
                        className={cn(
                          "inline-flex max-w-[240px] items-center gap-1.5 rounded-chip border px-2 py-1 text-xs",
                          m.from === "human" ? "border-primary-foreground/40" : "border-border"
                        )}
                        data-testid="chat-attachment"
                        data-name={a.name}
                      >
                        <FileText className="size-3.5 shrink-0" aria-hidden />
                        <span className="min-w-0 truncate">{a.name}</span>
                        <span className="shrink-0 opacity-80"> · {fmtBytes(a.size)}</span>
                      </span>
                    )
                  )}
                </div>
              ) : null}
              <div className={cn("mt-1 text-xs", m.from === "human" ? "text-primary-foreground/90" : "text-muted-foreground-strong")}>
                {ACTOR_META[m.from]}{m.time ? ` · ${formatLocalHM(m.time)}` : ""}
              </div>
              {m.note ? (
                <div className="mt-0.5 text-xs text-muted-foreground" data-testid="chat-msg-note">{m.note}</div>
              ) : null}
            </div>
          ))}
        </div>
      </div>

      {aiError ? (
        <p role="status" className="border-t border-border px-4 py-2 text-xs text-critical" data-testid="chat-ai-error" aria-live="polite">{aiError}</p>
      ) : null}

      {/* Волна 2 (Шаг 7): бронь из директивы BookSlot, удержанная правилом «Онлайн-запись» —
          менеджер подтверждает одним действием: событие в «Календаре» + лид в CRM. */}
      {bookingHold ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-border px-4 py-2">
          <Button
            size="sm"
            variant="secondary"
            data-testid="chat-booking-approve"
            disabled={bookingBusy}
            onClick={() => {
              setBookingBusy(true);
              fetch("/api/book/execute", {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ date: bookingHold.date, time: bookingHold.time, name: bookingHold.name, contact: bookingHold.contact, leadId: bookingHold.leadId, agentId: conv.agentId })
              })
                .then(async (res) => {
                  const body = (await res.json().catch(() => null)) as { message?: string } | null;
                  if (!res.ok) throw new Error(body?.message ?? "Не удалось создать запись");
                  setBookingHold(null);
                })
                .catch((e: Error) => setError(e.message || "Не удалось создать запись."))
                .finally(() => setBookingBusy(false));
            }}
          >
            <Bot aria-hidden />
            {bookingBusy ? "Создаём запись…" : `Записать клиента: ${bookingHold.date} ${bookingHold.time}`}
          </Button>
          <span className="text-xs text-muted-foreground">
            {bookingHold.name} · {bookingHold.contact} — правило «Онлайн-запись» требует одобрения
          </span>
        </div>
      ) : null}

      {/* Волна 2 (Шаг 6): черновик ИИ в диалоге мессенджера отправляется только после одобрения менеджера. */}
      {isMessenger && conv.messages.some((m) => m.note === MESSENGER_DRAFT_NOTE) ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-border px-4 py-2">
          <Button
            size="sm"
            variant="secondary"
            data-testid="chat-messenger-approve"
            disabled={messengerReply.isPending}
            onClick={() => messengerReply.mutate({ id: conv.id, body: { approve: true } }, { onError: (e: Error) => setError(e.message || "Не удалось одобрить черновик.") })}
          >
            <Send aria-hidden />
            Одобрить черновик и отправить в мессенджер
          </Button>
        </div>
      ) : null}

      {error ? (
        <p role="status" className="border-t border-border px-4 py-2 text-xs text-critical" aria-live="polite">{error}</p>
      ) : null}

      {/* Выбранные вложения: чипы с именем, размером и кнопкой «убрать» */}
      {files.length ? (
        <div className="flex flex-wrap gap-1.5 border-t border-border px-4 py-2" data-testid="chat-files">
          {files.map((f, i) => (
            <span
              key={`${f.name}-${i}`}
              className="inline-flex max-w-[260px] items-center gap-1.5 rounded-chip border border-border bg-muted px-2 py-1 text-xs"
              data-testid="chat-file-chip"
              data-name={f.name}
            >
              <FileText className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0 truncate">{f.name}</span>
              <span className="shrink-0 text-muted-foreground">{fmtBytes(f.size)}</span>
              <button
                type="button"
                className="shrink-0 rounded-sm p-0.5 text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                aria-label={`Убрать файл ${f.name}`}
                data-testid="chat-file-remove"
                onClick={() => { setFiles((cur) => cur.filter((_, k) => k !== i)); setFileError(null); }}
              >
                <X className="size-3.5" aria-hidden />
              </button>
            </span>
          ))}
        </div>
      ) : null}
      {sttError ? (
        <p role="alert" className="border-t border-border px-4 py-2 text-xs text-critical" data-testid="chat-stt-error" aria-live="polite">{sttError}</p>
      ) : null}
      {sttBusy ? (
        <p role="status" className="border-t border-border px-4 py-2 text-xs text-muted-foreground" data-testid="chat-stt-busy" aria-live="polite">Распознаю аудио…</p>
      ) : null}
      {fileError ? (
        <p role="alert" className="border-t border-border px-4 py-2 text-xs text-critical" data-testid="chat-file-error" aria-live="polite">{fileError}</p>
      ) : null}

      {/* Композер: в режиме «ИИ» поле отключено, «Ответ ИИ» остаётся здесь; «Передать
          менеджеру» / «Вернуть ИИ» — в шапке переписки (правка приёмки 2.6). Этап 1: flex-wrap —
          при узком контейнере кнопки переносятся на вторую строку, без переполнения треда. */}
      <div className="flex min-w-0 flex-wrap items-center gap-2 border-t border-border p-3">
        {!readOnly && locked ? (
          <Button
            variant="secondary"
            size="sm"
            data-testid="chat-ai-reply"
            title="Ответ ИИ по инструкции сотрудника и базе знаний"
            disabled={aiBusy || !conv.messages.some((m) => m.from === "client" && (m.text || m.attachments?.some((a) => a.mime?.startsWith("image/") && a.data)))}
            onClick={requestAi}
          >
            <Bot aria-hidden />
            {aiBusy ? "ИИ отвечает…" : "Ответ ИИ"}
          </Button>
        ) : null}
        <input
          data-testid="chat-input"
          className="h-9 min-w-[120px] flex-1 rounded-sm border border-input bg-card px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
          placeholder={locked ? "ИИ ведёт диалог…" : "Ответ менеджера…"}
          disabled={locked}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) send(); }}
        />
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="audio/*,image/*,application/pdf,.xlsx,.csv,.docx"
          className="sr-only"
          tabIndex={-1}
          aria-label="Прикрепить файл или голосовое сообщение"
          data-testid="chat-file-input"
          onChange={(e) => { void pickFiles(e.target.files); e.target.value = ""; }}
        />
        <Button
          variant="ghost"
          size="icon"
          disabled={locked}
          title={recording ? "Остановить запись и распознать" : sttBusy ? "Распознавание…" : "Записать голосовое сообщение"}
          aria-label={recording ? "Остановить запись" : "Записать голосовое сообщение"}
          data-testid="chat-mic"
          onClick={() => { void toggleRecording(); }}
        >
          {recording ? <Square aria-hidden className="text-critical" /> : <Mic aria-hidden />}
        </Button>
        <Button
          variant="ghost"
          size="icon"
          disabled={locked || sttBusy}
          title="Прикрепить файл, голосовое сообщение или изображение (до 1 МБ, до 3 на сообщение)"
          aria-label="Прикрепить файл"
          data-testid="chat-attach"
          onClick={() => fileInputRef.current?.click()}
        >
          {recording || sttBusy ? <ImagePlus aria-hidden /> : <Paperclip aria-hidden />}
        </Button>
        <Button variant="default" size="icon" data-testid="chat-send" aria-label="Отправить сообщение" disabled={locked} onClick={send}>
          <Send aria-hidden />
        </Button>
      </div>
    </div>
  );
}
