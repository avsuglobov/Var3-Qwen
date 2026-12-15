import { nowStamp } from "@/lib/clock";
import type { Conversation } from "@/lib/schemas";
import type { ConversationMode } from "@/lib/types";

/**
 * Чистые функции раздела «Диалоги» (этап 3, группа 2). Поведение перенесено из прототипа
 * (`../download/sections.js`, `db.js`): режимы диалога, подписи авторов, патч отправки сообщения.
 */

export type ChatMessage = Conversation["messages"][number];

/**
 * Режим диалога. Информация не передаётся только цветом: чип всегда с текстом,
 * точка есть у «ИИ отвечает» и «ИИ в режиме чтения», у «Менеджер отвечает» — заливка.
 */
export const MODE_META: Record<ConversationMode, { label: string; dotClass: string | null; chipClass: string }> = {
  ai: { label: "ИИ отвечает", dotClass: "bg-primary", chipClass: "border border-border bg-card text-foreground" },
  human: { label: "Менеджер отвечает", dotClass: null, chipClass: "border border-border bg-muted text-foreground" },
  reading: { label: "ИИ в режиме чтения", dotClass: "bg-muted-foreground", chipClass: "border border-border bg-card text-muted-foreground" }
};

/** Подпись автора сообщения (как .meta в прототипе): Клиент / ИИ / Менеджер. */
export const ACTOR_META: Record<ChatMessage["from"], string> = { client: "Клиент", ai: "ИИ", human: "Менеджер" };

/** Статус ведения диалога в панели контекста: как в прототипе — «С ИИ» только в режиме ai. */
export function contextStatus(mode: ConversationMode): string {
  return mode === "ai" ? "С ИИ" : "С менеджером";
}

/**
 * Патч диалога при отправке сообщения (поведение db.addMessage прототипа): сообщение дописывается
 * в конец, обновляются превью и время; переданный режим применяется, только если он передан
 * (компонент сам решает: ответ менеджера уходит в «ИИ в режиме чтения», как pushHumanMsg).
 * Вход не мутируется.
 */
export function addMessagePatch(conv: Conversation, msg: ChatMessage, mode?: ConversationMode): Partial<Conversation> {
  return {
    messages: [...conv.messages, msg],
    lastPreview: messagePreview(msg) || conv.lastPreview,
    lastTime: msg.time ?? conv.lastTime,
    ...(mode ? { mode } : {})
  };
}

/**
 * Превью сообщения в списке диалогов: текст; у сообщения без текста, но с вложениями (этап 6) —
 * «📎 имена файлов», чтобы список не показывал пустую строку.
 */
export function messagePreview(msg: ChatMessage): string {
  if (msg.text) return msg.text;
  const names = msg.attachments?.map((a) => a.name).join(", ") ?? "";
  return names ? "📎 " + names : "";
}

/** Человекочитаемый размер вложения: байты, КБ и МБ с одним знаком после запятой (ru-формат). */
export function fmtBytes(size: number): string {
  if (size < 1024) return `${size} Б`;
  if (size < 1024 * 1024) {
    const kb = size / 1024;
    return `${(Number.isInteger(kb) ? String(kb) : kb.toFixed(1).replace(".", ","))} КБ`;
  }
  const mb = size / (1024 * 1024);
  return `${mb.toFixed(1).replace(".", ",").replace(",0", "")} МБ`;
}

/** Метка времени сообщения (ISO, lib/clock): хранится как есть, в местное время ПК форматируется при отображении (formatLocalHM). */
export function nowTime(): string {
  return nowStamp();
}
