import { randomBytes } from "node:crypto";
import { readCredentials, writeCredentials } from "@/lib/server/secrets";
import type { BillingBlock } from "@/lib/integrations/types";
import type { Invoice } from "@/lib/schemas";
import { currentWorkspaceOrDefault, publicRouteTenantIdentity, registerPublicRoute } from "@/lib/server/workspaces";
import { runWithWorkspace, workspaceContext } from "@/lib/server/workspaces/context";

/**
 * Серверный слой биллинга-заглушки (этап 31): реквизиты карты владельца в secrets.json
 * (вне снимка и экспорта), маскирование для UI, проверка номера алгоритмом Луна,
 * сквозная нумерация счетов INV-0001. Полный биллинг — внешний сервис (решение этапа 7,
 * ROADMAP 31+); заглушка честно помечена в интерфейсе: оплата — ручной перевод.
 * R4B (пункт 1.4): публичная ссылка оплаты строится по токену счёта (32 байта base64url),
 * а не по внутреннему id — перебор/подбор старых идентификаторов на /pay не работает.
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

/**
 * Способы оплаты публичной страницы /pay/<токен> (pure — без серверных вызовов):
 * - requisites: перевод по карте (номер настроен);
 * - online: кнопка провайдера (ЮKassa включена);
 * - awaitingSetup: счёт sent/claimed без карты и провайдера — честное пояснение вместо
 *   пустой страницы. Оплаченные/отменённые счета показывают только статус.
 */
export function payPageMethods(input: { status: string; digits: string; onlineReady: boolean }): {
  requisites: boolean;
  online: boolean;
  awaitingSetup: boolean;
} {
  const awaiting = input.status === "sent" || input.status === "claimed";
  const hasCard = digitsOnly(input.digits).length > 0;
  return {
    requisites: awaiting && hasCard,
    online: awaiting && input.onlineReady,
    awaitingSetup: awaiting && !hasCard && !input.onlineReady
  };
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

/* ------------------------------------------------------------ токены оплаты (R4B, пункт 1.4) */

/** Формат токена оплаты: 32 байта base64url — ровно 43 символа [A-Za-z0-9_-]. */
export const PAY_TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

/**
 * Токен публичной ссылки оплаты счёта. Ленивая миграция: у счёта, созданного до R4B (или
 * выставленного без показа ссылки), токена нет — он генерируется (randomBytes 32 → base64url),
 * сохраняется в записи счёта и возвращается. Повторные вызовы отдают тот же токен.
 * null — счёта с таким id нет.
 */
export async function payTokenOf(invoiceId: string): Promise<string | null> {
  const { getServerStore } = await import("@/lib/server/store");
  const store = getServerStore();
  const invoice = (await store.api.invoices.get(invoiceId)) ?? null;
  if (!invoice) return null;
  if (invoice.payToken && PAY_TOKEN_RE.test(invoice.payToken)) {
    // Промпт 1.1: отображение токен → workspace пишется и для уже существующего токена
    // (ленивая миграция токенов, выпущенных до мультитенантности).
    await registerPublicRoute("pay", invoice.payToken, currentWorkspaceOrDefault());
    return invoice.payToken;
  }
  const token = randomBytes(32).toString("base64url");
  await store.api.invoices.update(invoiceId, { payToken: token });
  await registerPublicRoute("pay", token, currentWorkspaceOrDefault());
  return token;
}

/**
 * Счёт по токену публичной ссылки: совпадение по invoice.payToken. Любой неверный или старый
 * идентификатор (включая внутренний id счёта) — null: на странице /pay это единое сообщение
 * «Счёт не найден» без различения причин.
 *
 * Промпт 1.1: workspace счёта разрешается по отображению токен → workspaceId (пишется при
 * выдаче ссылки); поиск ведётся только в одобренном Tenant Workspace. Нет отображения —
 * ресурс недоступен (fail-closed), default-режим не используется.
 */
export async function invoiceByPayToken(token: string): Promise<Invoice | null> {
  if (!PAY_TOKEN_RE.test(token)) return null;
  const { getServerStore } = await import("@/lib/server/store");
  const identity = await publicRouteTenantIdentity("pay", token);
  if (!identity) return null;
  const current = workspaceContext();
  if (current?.tenantId && (current.tenantId !== identity.tenantId || current.workspaceId !== identity.workspaceId)) return null;
  const lookup = async (): Promise<Invoice | null> => {
    const invoices = await getServerStore().api.invoices.list();
    return invoices.find((inv) => inv.payToken === token) ?? null;
  };
  return runWithWorkspace(identity.workspaceId, lookup, {
    userId: null, role: null, tenantId: identity.tenantId, actorType: "public_route_anonymous"
  });
}
