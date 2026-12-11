import { randomUUID } from "node:crypto";
import { ApiError } from "@/lib/api/types";
import type { PaymentsBlock } from "@/lib/integrations/types";
import { readCredentials, writeCredentials } from "@/lib/server/secrets";

/**
 * Онлайн-оплата счетов через ЮKassa (Волна 4, Шаг 15): создание платежа с редиректом на
 * подтверждение (карты и СБП), повторный запрос платежа для честной проверки вебхука
 * (уведомления ЮKassa не подписаны — доверяем только состоянию из API, полученному тем же
 * магазином), маскирование секретов для UI.
 *
 * Реквизиты (shopId, secretKey) живут в блоке payments файла секретов воркспейса
 * .data/secrets-ws/<workspaceId>.json — файл шифруется целиком AES-256-GCM (secrets.ts),
 * блок не попадает в снимок данных, экспорт и клиент. fetchImpl инъектируется в юнит-тестах
 * — сеть не используется.
 */

const API_BASE = "https://api.yookassa.ru/v3";

/** Блок онлайн-оплаты воркспейса; блока нет — провайдер не подключён. */
export function readPaymentsBlock(): PaymentsBlock | null {
  return readCredentials().payments ?? null;
}

/** Сохранение блока онлайн-оплаты (обновляя updatedAt); lastError сбрасывается при записи. */
export function writePaymentsBlock(block: Omit<PaymentsBlock, "updatedAt" | "lastError">): PaymentsBlock {
  const full: PaymentsBlock = { ...block, updatedAt: Date.now() };
  writeCredentials({ ...readCredentials(), payments: full });
  return full;
}

/** Ошибка провайдера сохраняется в блоке (показывается в «Счетах клиентам») — без секретов. */
export function recordPaymentsError(message: string): void {
  const block = readPaymentsBlock();
  if (!block) return;
  writeCredentials({ ...readCredentials(), payments: { ...block, lastError: { at: Date.now(), message: message.slice(0, 300) } } });
}

/** Маска секретного ключа для UI: «••••xxxx» — сам ключ не покидает сервер. */
export function maskSecret(value: string): string {
  return value.length <= 8 ? "••••" : `••••${value.slice(-4)}`;
}

/** Включён ли приём онлайн-платежей: блок есть, не выключен явно. */
export function paymentsEnabled(): boolean {
  const block = readPaymentsBlock();
  return block !== null && block.enabled !== false;
}

/** Авторизация Basic: shopId:secretKey (как требует API ЮKassa). */
function authHeader(block: PaymentsBlock): string {
  return `Basic ${Buffer.from(`${block.shopId}:${block.secretKey}`).toString("base64")}`;
}

/** Сумма в формате ЮKassa: «1250.00» — строка с копейками. */
export function yookassaAmount(amountRub: number): string {
  return `${Math.max(0, Math.round(amountRub * 100) / 100).toFixed(2)}`;
}

export interface YookassaPayment {
  id: string;
  status: string;
  paid: boolean;
  amount: { value: string; currency: string };
  metadata?: Record<string, string>;
  confirmation?: { type: string; confirmation_url?: string };
}

/** Честная ошибка обращения к API провайдера (без реквизитов в тексте). */
function apiError(status: number, body: string): ApiError {
  const description = (() => {
    try {
      const parsed = JSON.parse(body) as { description?: string };
      return typeof parsed.description === "string" ? parsed.description.slice(0, 200) : "";
    } catch {
      return body.slice(0, 120);
    }
  })();
  return new ApiError("unavailable", `ЮKassa (HTTP ${status}): ${description || "ошибка провайдера"}`);
}

/** Заголовки и тело платежа — общий код create и fetch-проверки. */
async function yookassaFetch(block: PaymentsBlock, url: string, init: RequestInit | undefined, fetchImpl?: typeof fetch): Promise<Response> {
  const doFetch = fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await doFetch(url, {
      ...init,
      headers: {
        "content-type": "application/json",
        authorization: authHeader(block),
        ...(init?.headers ?? {})
      }
    });
  } catch (e) {
    throw new ApiError("unavailable", `Сеть недоступна для API ЮKassa: ${e instanceof Error ? e.message.slice(0, 150) : "неизвестная ошибка"}`);
  }
  if (!res.ok) throw apiError(res.status, await res.text().catch(() => ""));
  return res;
}

export interface CreatePaymentInput {
  amountRub: number;
  /** Описание платежа для выписки клиента (номер счёта + назначение). */
  description: string;
  /** Куда вернуть клиента после подтверждения — страница /pay/<токен>. */
  returnUrl: string;
  /** Связка платежа со счётом: токен счёта и номер. */
  metadata: Record<string, string>;
}

/**
 * Создание платежа ЮKassa с редиректом на подтверждение: POST /v3/payments
 * (Idempotence-Key — случайный UUID, capture: true — автоподтверждение).
 * Возвращает { id, confirmationUrl, status, paid }.
 */
export async function yookassaCreatePayment(block: PaymentsBlock, input: CreatePaymentInput, fetchImpl?: typeof fetch): Promise<YookassaPayment> {
  const res = await yookassaFetch(
    block,
    `${API_BASE}/payments`,
    {
      method: "POST",
      headers: { "Idempotence-Key": randomUUID() },
      body: JSON.stringify({
        amount: { value: yookassaAmount(input.amountRub), currency: "RUB" },
        capture: true,
        description: input.description.slice(0, 128),
        confirmation: { type: "redirect", return_url: input.returnUrl },
        metadata: input.metadata
      })
    },
    fetchImpl
  );
  const payment = (await res.json()) as YookassaPayment;
  if (!payment?.id || typeof payment.id !== "string") {
    throw new ApiError("unavailable", "ЮKassa вернула ответ без id платежа");
  }
  return payment;
}

/**
 * Повторный запрос платежа: GET /v3/payments/<id>. Используется вебхуком для проверки
 * уведомления (тело вебхука не подписано — статус принимаем только от API) и «Проверкой связи».
 */
export async function yookassaFetchPayment(block: PaymentsBlock, paymentId: string, fetchImpl?: typeof fetch): Promise<YookassaPayment> {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(paymentId)) throw new ApiError("validation", "Некорректный идентификатор платежа");
  const res = await yookassaFetch(block, `${API_BASE}/payments/${encodeURIComponent(paymentId)}`, undefined, fetchImpl);
  return (await res.json()) as YookassaPayment;
}

/** Платёж действительно оплачен: статус succeeded и paid от API провайдера. */
export function yookassaSucceeded(payment: YookassaPayment): boolean {
  return payment.status === "succeeded" && payment.paid === true;
}

/**
 * GET /v3/payments?limit=1 — проверка связи без побочных эффектов: запрос не создаёт
 * платежей, только подтверждает, что реквизиты принимаются API ЮKassa.
 */
export async function yookassaListPayments(block: PaymentsBlock, fetchImpl?: typeof fetch): Promise<YookassaPayment[]> {
  const res = await yookassaFetch(block, `${API_BASE}/payments?limit=1`, undefined, fetchImpl);
  const parsed = (await res.json()) as { items?: YookassaPayment[] };
  return Array.isArray(parsed.items) ? parsed.items : [];
}
