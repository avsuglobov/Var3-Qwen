export interface OutboxAdapterEvent {
  id: string;
  eventType: string;
  payload: Record<string, unknown>;
  /** Stable receiver-side idempotency key. */
  idempotencyKey: string;
}

export type OutboxAdapter = (
  event: OutboxAdapterEvent,
  signal: AbortSignal
) => Promise<void>;

export class OutboxDeliveryTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`Outbox adapter exceeded its ${timeoutMs}ms delivery timeout`);
    this.name = "OutboxDeliveryTimeoutError";
  }
}

/**
 * Runs one adapter invocation with a bounded deadline and a signal composed
 * from the worker shutdown signal. A timeout aborts the adapter and rejects
 * promptly; adapters must still honor AbortSignal and deduplicate by key,
 * because an already-started remote side effect cannot be rolled back.
 */
export function deliverWithTimeout(
  adapter: OutboxAdapter,
  event: OutboxAdapterEvent,
  parentSignal: AbortSignal | undefined,
  timeoutMs: number
): Promise<void> {
  if (!Number.isInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 300_000) {
    throw new Error("Outbox delivery timeout must be 100..300000 ms");
  }

  const controller = new AbortController();
  return new Promise<void>((resolve, reject) => {
    let settled = false;
    const finish = (error?: unknown) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      parentSignal?.removeEventListener("abort", onParentAbort);
      if (error === undefined) resolve();
      else reject(error);
    };
    const onParentAbort = () => {
      const reason = parentSignal?.reason ?? new Error("Outbox worker shutdown");
      controller.abort(reason);
      finish(reason);
    };
    const timer = setTimeout(() => {
      const error = new OutboxDeliveryTimeoutError(timeoutMs);
      controller.abort(error);
      finish(error);
    }, timeoutMs);

    if (parentSignal?.aborted) {
      onParentAbort();
      return;
    }
    parentSignal?.addEventListener("abort", onParentAbort, { once: true });
    Promise.resolve()
      .then(() => adapter(event, controller.signal))
      .then(() => finish(), (error) => finish(error));
  });
}
