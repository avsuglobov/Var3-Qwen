import { readCredentials, writeCredentials } from "@/lib/server/secrets";
import type { BillingBlock } from "@/lib/integrations/types";
import type { Invoice } from "@/lib/schemas";

/**
 * Серверный слой биллинга-заглушки (этап 31): реквизиты карты владельца в secrets.json
 * (вне снимка и экспорта), маскирование для UI, проверка номера алгоритмом Луна,
 * сквозная нумерация счетов INV-0001. Полный биллинг — внешний сервис (решение этапа 7,
 * ROADMAP 31+); заглушка честно помечена в интерфейсе: оплата — ручной перевод.
 */

/** Цифры номера без пробелов и прочих разделителей. */
export function digitsOnly(raw: string): string {
  return (raw ?? "").replace(/\D/g, "");
}

/** Алгоритм Луна: true — номер карты корректен (длина 13–19 цифр проверяется схемой). */
export function luhnOk(digits: string): boolean {
  if (!/^\d{13,19}$/.test(digits)) return false;
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let d = digits.charCodeAt(i) - 48;
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return sum % 10 === 0;
}

/** Маска для UI: «•••• 1234» — достаточно для карточки в Настройках. */
export function maskCard(digits: string): string {
  return `•••• ${digits.slice(-4)}`;
}

/** Группировка номера по 4 для страницы оплаты: «1234 5678 9012 3456». */
export function formatCard(digits: string): string {
  return digits.replace(/(\d{4})(?=\d)/g, "$1 ");
}

/** Блок биллинга из secrets.json; блока нет — реквизиты не настроены. */
export function readBillingBlock(): BillingBlock | null {
  return readCredentials().billing ?? null;
}

/** Сохранение блока биллинга (обновляя updatedAt). */
export function writeBillingBlock(block: Omit<BillingBlock, "updatedAt">): BillingBlock {
  const full: BillingBlock = { ...block, updatedAt: Date.now() };
  writeCredentials({ ...readCredentials(), billing: full });
  return full;
}

/** Сквозной номер счёта: следующий после максимального INV-NNNN в коллекции. */
export function nextInvoiceNumber(invoices: Invoice[]): string {
  let max = 0;
  for (const inv of invoices) {
    const m = /^INV-(\d+)$/.exec(inv.number ?? "");
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `INV-${String(max + 1).padStart(4, "0")}`;
}

/** Запись в историю счёта (новая сверху, максимум 20 — движок ограничивает схемой). */
export function historyEntry(now: string, actor: "owner" | "client", text: string): Invoice["history"][number] {
  return { t: now, actor, text: text.slice(0, 300) };
}
