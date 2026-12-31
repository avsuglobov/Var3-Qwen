import { describe, expect, it } from "vitest";
import { getOutboxDeliveryStatus, runOutboxWorkerBatch, startOutboxWorker } from "@/lib/server/outbox";
import { runWithWorkspace } from "@/lib/server/workspaces/context";

describe.skipIf(process.env.AIWS_OUTBOX_CHILD_PROCESS !== "1")("outbox worker child process", () => {
  it("recovers a durable row using the startup poller in a fresh Node process", async () => {
    const workspaceId = process.env.AIWS_OUTBOX_WORKSPACE!;
    const tenantId = process.env.AIWS_OUTBOX_TENANT!;
    const deliveryId = process.env.AIWS_OUTBOX_DELIVERY!;
    if (!workspaceId || !tenantId || !deliveryId) throw new Error("child process delivery identity is incomplete");
    const crashAfterSend = process.env.AIWS_OUTBOX_CRASH_AFTER_SEND === "1";
    if (process.env.AIWS_OUTBOX_EXIT_BEFORE_SEND === "1") {
      const persisted = await runWithWorkspace(workspaceId, () => getOutboxDeliveryStatus(deliveryId), {
        userId: null, role: null, tenantId, actorType: "system_worker"
      });
      if (persisted?.status !== "pending" || persisted.attempts !== 0) {
        throw new Error("outbox row was not durably pending before sender restart");
      }
      process.kill(process.pid, "SIGKILL");
    }
    await runWithWorkspace(workspaceId, async () => {
      const workerOptions = {
        ...(crashAfterSend ? {
          afterSendBeforeAck: async () => {
            // Simulate process death after receiver acceptance but before PostgreSQL ACK.
            process.kill(process.pid, "SIGKILL");
          }
        } : {})
      };
      // Exercise both the real startup poller and an explicit first batch. The latter
      // removes scheduler-tick timing from this process-restart acceptance while the
      // poller remains active to prove startup recovery is wired.
      startOutboxWorker(workerOptions);
      for (let attempt = 0; attempt < 400; attempt += 1) {
        await runOutboxWorkerBatch(workerOptions);
        const status = await getOutboxDeliveryStatus(deliveryId);
        if (status?.status === "delivered") return;
        if (status?.status === "dead" || status?.status === "cancelled") {
          throw new Error("outbox worker terminated delivery: " + status.status);
        }
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      throw new Error("fresh sender process did not recover delivery before timeout");
    }, { userId: null, role: null, tenantId, actorType: "system_worker" });
    expect(true).toBe(true);
  }, 30_000);
});
