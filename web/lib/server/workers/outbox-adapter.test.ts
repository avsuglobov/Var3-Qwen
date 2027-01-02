import { describe, expect, it, vi } from "vitest";
import {
  deliverWithTimeout,
  OutboxDeliveryTimeoutError,
  type OutboxAdapterEvent
} from "./outbox-adapter";

const event: OutboxAdapterEvent = {
  id: "00000000-0000-4000-8000-000000000001",
  eventType: "contact.created",
  payload: { contactId: "contact-1" },
  idempotencyKey: "00000000-0000-4000-8000-000000000001"
};

describe("Outbox adapter delivery contract", () => {
  it("passes the stable event idempotency key and resolves successful delivery", async () => {
    const adapter = vi.fn(async (receivedEvent: OutboxAdapterEvent, receivedSignal: AbortSignal) => {
      expect(receivedEvent).toEqual(event);
      expect(receivedSignal).toBeInstanceOf(AbortSignal);
    });
    await expect(deliverWithTimeout(adapter, event, undefined, 1_000)).resolves.toBeUndefined();
    expect(adapter).toHaveBeenCalledOnce();
    expect(adapter.mock.calls[0][0].idempotencyKey).toBe(event.id);
    expect(adapter.mock.calls[0][1]).toBeInstanceOf(AbortSignal);
  });

  it("aborts a timed-out adapter and rejects with a typed timeout", async () => {
    let receivedSignal: AbortSignal | undefined;
    const adapter = vi.fn((receivedEvent: OutboxAdapterEvent, signal: AbortSignal) => {
      expect(receivedEvent).toEqual(event);
      receivedSignal = signal;
      return new Promise<void>(() => undefined);
    });
    await expect(deliverWithTimeout(adapter, event, undefined, 100))
      .rejects.toBeInstanceOf(OutboxDeliveryTimeoutError);
    expect(receivedSignal?.aborted).toBe(true);
  });

  it("forwards worker shutdown to an active adapter and rejects promptly", async () => {
    const parent = new AbortController();
    let receivedSignal: AbortSignal | undefined;
    const adapter = vi.fn((receivedEvent: OutboxAdapterEvent, signal: AbortSignal) => {
      void receivedEvent;
      receivedSignal = signal;
      return new Promise<void>(() => undefined);
    });
    const delivery = deliverWithTimeout(adapter, event, parent.signal, 5_000);
    await Promise.resolve();
    parent.abort(new Error("shutdown"));
    await expect(delivery).rejects.toThrow("shutdown");
    expect(receivedSignal?.aborted).toBe(true);
  });

  it("rejects an already-aborted worker signal without invoking the adapter", async () => {
    const parent = new AbortController();
    parent.abort(new Error("already stopping"));
    const adapter = vi.fn(async () => undefined);
    await expect(deliverWithTimeout(adapter, event, parent.signal, 1_000))
      .rejects.toThrow("already stopping");
    expect(adapter).not.toHaveBeenCalled();
  });

  it("rejects invalid deadlines before invoking an adapter", () => {
    const adapter = vi.fn(async () => undefined);
    expect(() => deliverWithTimeout(adapter, event, undefined, 99))
      .toThrow("100..300000");
    expect(adapter).not.toHaveBeenCalled();
  });
});
