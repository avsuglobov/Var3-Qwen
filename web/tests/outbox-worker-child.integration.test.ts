import { describe, expect, it } from "vitest";
import { runOutboxWorkerBatch } from "@/lib/server/outbox";

describe.skipIf(process.env.AIWS_OUTBOX_CHILD_PROCESS !== "1")("outbox worker child process", () => {
  it("claims and delivers one durable row in a fresh Node process", async () => {
    const crashAfterSend = process.env.AIWS_OUTBOX_CRASH_AFTER_SEND === "1";
    const result = await runOutboxWorkerBatch({
      limit: 1,
      ...(crashAfterSend ? {
        afterSendBeforeAck: async () => {
          // Simulate SIGKILL-equivalent loss after the HTTP receiver accepted the body
          // but before the PostgreSQL delivered acknowledgement is committed.
          process.exit(91);
        }
      } : {})
    });
    expect(result.claimed).toBe(1);
    expect(result.delivered).toBe(1);
  });
});
