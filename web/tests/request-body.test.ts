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
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(4));
        controller.enqueue(new Uint8Array(4));
        controller.enqueue(new Uint8Array(4));
        controller.close();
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
