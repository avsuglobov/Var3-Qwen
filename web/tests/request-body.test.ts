import { describe, expect, it } from "vitest";
import { readBoundedRequestText } from "@/lib/server/request-body";

function requestWithStream(stream: ReadableStream<Uint8Array>): Request {
  return new Request("http://localhost/webhook", {
    method: "POST",
    body: stream,
    duplex: "half"
  } as RequestInit);
}

describe("readBoundedRequestText", () => {
  it("counts UTF-8 bytes rather than JavaScript characters", async () => {
    const request = new Request("http://localhost/webhook", {
      method: "POST",
      body: "é"
    });
    expect(await readBoundedRequestText(request, 2)).toEqual({ ok: true, text: "é" });
    const tooSmall = new Request("http://localhost/webhook", {
      method: "POST",
      body: "é"
    });
    expect(await readBoundedRequestText(tooSmall, 1)).toEqual({ ok: false, reason: "too_large" });
  });

  it("cancels a chunked body as soon as the byte ceiling is crossed", async () => {
    let cancelled = false;
    let chunksPulled = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        // Keep the source open after the over-limit chunk so cancel() is observable.
        // Closing in start() would make the stream already closed before the reader
        // crosses the ceiling, in which case the underlying cancel hook cannot run.
        if (chunksPulled < 3) {
          chunksPulled += 1;
          controller.enqueue(new Uint8Array(4));
        }
      },
      cancel() { cancelled = true; }
    });
    const result = await readBoundedRequestText(requestWithStream(stream), 8);
    expect(result).toEqual({ ok: false, reason: "too_large" });
    expect(cancelled).toBe(true);
  });

  it("rejects malformed UTF-8 instead of silently replacing invalid bytes", async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array([0xff, 0xfe]));
        controller.close();
      }
    });
    expect(await readBoundedRequestText(requestWithStream(stream), 8))
      .toEqual({ ok: false, reason: "invalid_utf8" });
  });

  it("rejects an oversized declared Content-Length before reading the stream", async () => {
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) { controller.enqueue(new Uint8Array(8)); }
    });
    const request = new Request("http://localhost/webhook", {
      method: "POST",
      headers: { "content-length": "9" },
      body: stream,
      duplex: "half"
    } as RequestInit);
    expect(await readBoundedRequestText(request, 8)).toEqual({ ok: false, reason: "too_large" });
  });
});
