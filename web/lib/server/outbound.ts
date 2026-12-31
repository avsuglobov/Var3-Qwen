import { randomUUID } from "node:crypto";
import type { Lead } from "@/lib/schemas";
import { readOutboundBlock, saveOutboundResult } from "@/lib/server/hooks";
import { getServerStore } from "@/lib/server/store";
import { runTickAcrossWorkspaces } from "@/lib/server/workspaces";
import { webhookSignatureHeaders } from "@/lib/server/webhook-sign";
import { assertTenantSideEffectAllowed } from "@/lib/server/tenant-side-effect-fence";
import { enqueueOutboxDelivery, getLastDeliveredExportAt, getOutboxDeliveryStatus, runOutboxWorkerBatch } from "@/lib/server/outbox";
import { workspaceContext } from "@/lib/server/workspaces/context";

/**
 * Выгрузка лидов наружу (этап 34): generic webhook-приёмник — URL и секрет задаёт
 * пользователь (Настройки → Вебхуки). POST JSON {sentAt, count, leads:[…]} с заголовком
 * X-Export-Secret; Волна 6, Шаг 22: при заданном секрете тело дополнительно подписывается
 * HMAC-SHA256 — заголовки X-AIWS-Timestamp / X-AIWS-Signature от строки
 * `${timestamp}.${rawBody}` (lib/server/webhook-sign.ts), приёмник может проверить
 * подлинность и свежесть. Файловые выгрузки CSV/XLSX (этап 25) остаются как есть. Формат
 * приёмника не навязывается приложением — это честный транспорт: получатель свои поля
 * разберёт сам. Расписание — часовой тикер по образцу отчётов этапа 25 (intervalHours
 * 0 — только вручную). Без настроенного приёмника — честная ошибка, выгрузка не «тихо
 * пропадает».
 */

const globalOut = globalThis as unknown as { __aiwsOutboundTimer?: NodeJS.Timeout };

const HOUR_MS = 3_600_000;
/** Таймаут выгрузки (медленный приёмник не подвешивает тикер). */
const OUTBOUND_TIMEOUT_MS = 10_000;

/** Тело выгрузки: лиды целиком (те же поля, что в CSV/XLSX этапа 25 и API v1 этапа 28). */
export function buildExportPayload(leads: readonly Lead[], sentAt = new Date()): { exportId: string; sentAt: string; count: number; leads: Lead[] } {
  return { exportId: randomUUID(), sentAt: sentAt.toISOString(), count: leads.length, leads: [...leads] };
}

/** POST выгрузки в приёмник; возвращает число отправленных лидов или бросает понятную ошибку.
 *  Волна 6 (Шаг 22): заданный secret — HMAC-подпись тела (X-AIWS-Timestamp/X-AIWS-Signature). */
export async function postOutboundExport(url: string, secret: string | undefined, payload: unknown, fetchImpl: typeof fetch = fetch): Promise<number> {
  if (getServerStore().driver.name === "postgres") {
    if (workspaceContext()?.tenantId) await assertTenantSideEffectAllowed();
    throw new Error("PostgreSQL export delivery must use the durable outbox");
  }
  if (workspaceContext()?.tenantId) {
    await assertTenantSideEffectAllowed();
    throw new Error("Tenant export delivery requires PostgreSQL durable outbox");
  }
  const exportId =
    payload && typeof payload === "object" && typeof (payload as { exportId?: unknown }).exportId === "string"
      ? String((payload as { exportId: string }).exportId)
      : randomUUID();
  const deliveryPayload = payload && typeof payload === "object"
    ? { ...(payload as Record<string, unknown>), exportId }
    : { exportId, data: payload };
  const rawBody = JSON.stringify(deliveryPayload);
  const signature = webhookSignatureHeaders(secret, rawBody);
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    // Revalidate immediately before each external attempt; retries never outlive Tenant access.
    await assertTenantSideEffectAllowed();
    let res: Response;
    try {
      res = await fetchImpl(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "Idempotency-Key": exportId,
          "X-AIWS-Event-Id": exportId,
          ...(secret ? { "x-export-secret": secret } : {}),
          ...signature
        },
        body: rawBody,
        signal: AbortSignal.timeout(OUTBOUND_TIMEOUT_MS)
      });
    } catch (error) {
      lastError = error;
      if (attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 100));
        continue;
      }
      throw error;
    }
    if (res.ok) return (deliveryPayload as { count?: number }).count ?? 0;
    const retryable = res.status === 408 || res.status === 425 || res.status === 429 || res.status >= 500;
    lastError = new Error(`Приёмник ответил ${res.status}`);
    if (attempt === 0 && retryable) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      continue;
    }
    throw lastError;
  }
  throw lastError instanceof Error ? lastError : new Error("export delivery failed");
}

/**
 * Выгрузка сейчас: без настроенного приёмника — честный отказ; итог (число лидов или
 * ошибка) пишется в блок outbound и показывается в «Настройках». fetchImpl — инъекция для тестов.
 */
export async function sendOutboundExport(fetchImpl: typeof fetch = fetch): Promise<{ ok: boolean; message: string }> {
  const block = readOutboundBlock();
  if (!block) {
    return { ok: false, message: "Приёмник не настроен — укажите URL в Настройках → Вебхуки" };
  }
  try {
    const leads = await getServerStore().api.leads.list();
    const payload = buildExportPayload(leads);
    if (getServerStore().driver.name === "postgres") {
      const queued = await enqueueOutboxDelivery({
        kind: "export",
        destination: block.url,
        secret: block.secret,
        payload,
        idempotencyKey: payload.exportId
      });
      // The durable row is committed before the fast-path worker is allowed to send it.
      // A startup poller may win the SKIP LOCKED claim concurrently; in that case this
      // request must wait for that owner (and for scheduled retry backoff) instead of
      // reporting success while the receiver has not seen the export yet.
      const deadline = Date.now() + OUTBOUND_TIMEOUT_MS + 2_500;
      let status = await getOutboxDeliveryStatus(queued.id);
      while (status && (status.status === "pending" || status.status === "processing") && Date.now() < deadline) {
        if (status.status === "pending") {
          const availableAt = Date.parse(status.availableAt);
          if (Number.isFinite(availableAt) && availableAt > Date.now()) {
            await new Promise((resolve) => setTimeout(resolve, Math.min(100, availableAt - Date.now())));
          } else {
            await runOutboxWorkerBatch({ fetchImpl });
          }
        } else {
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
        status = await getOutboxDeliveryStatus(queued.id);
      }
      if (status?.status === "delivered") {
        await assertTenantSideEffectAllowed();
        saveOutboundResult("success", Date.now(), payload.count);
        return { ok: true, message: `Выгружено лидов: ${payload.count}` };
      }
      if (status?.status === "pending" || status?.status === "processing") {
        return { ok: true, message: `Выгрузка сохранена в durable outbox и ожидает доставки (ID: ${queued.id})` };
      }
      return { ok: false, message: status?.lastError ?? "Выгрузка отменена проверкой Tenant lifecycle" };
    }
    const count = await postOutboundExport(block.url, block.secret, payload, fetchImpl);
    await assertTenantSideEffectAllowed();
    saveOutboundResult("success", Date.now(), count);
    return { ok: true, message: `Выгружено лидов: ${count}` };
  } catch (e) {
    const message = e instanceof Error ? e.message : "неизвестная ошибка сети";
    try {
      await assertTenantSideEffectAllowed();
      saveOutboundResult("error", message);
    } catch {
      // Do not write delivery status after Tenant suspension/revocation.
    }
    return { ok: false, message };
  }
}

/** Часовой тикер (образец отчётов этапа 25): intervalHours 0 — тишина; не чаще раз в интервал. */
export function startOutboundChecker(): void {
  if (globalOut.__aiwsOutboundTimer) return;
  const timer = setInterval(() => {
    void runTickAcrossWorkspaces(tickSafe);
  }, HOUR_MS);
  timer.unref?.();
  globalOut.__aiwsOutboundTimer = timer;
}

async function tickSafe(): Promise<void> {
  try {
    const block = readOutboundBlock();
    if (!block || block.intervalHours === 0) return;
    let lastSentAt = block.lastSentAt ?? 0;
    if (getServerStore().driver.name === "postgres") {
      const durableLastSentAt = await getLastDeliveredExportAt();
      if (durableLastSentAt !== null) lastSentAt = Math.max(lastSentAt, durableLastSentAt);
    }
    if (lastSentAt > 0 && Date.now() - lastSentAt < block.intervalHours * HOUR_MS) return;
    await sendOutboundExport();
  } catch (e) {
    const message = e instanceof Error ? e.message : "неизвестная ошибка";
    console.warn(`[outbound] тик выгрузки не выполнен: ${message.slice(0, 200)}`);
  }
}
