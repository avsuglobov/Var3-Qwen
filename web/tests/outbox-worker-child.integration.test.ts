import { describe, expect, it } from "vitest";
import { getOutboxDeliveryStatus, startOutboxWorker } from "@/lib/server/outbox";
import { runWithWorkspace } from "@/lib/server/workspaces/context";

describe.skipIf(process.env.AIWS_OUTBOX_CHILD_PROCESS !== "1")("outbox worker child process", () => {
  it("recovers a durable row using the startup poller in a fresh Node process", async () => {
    const workspaceId = process.env.AIWS_OUTBOX_WORKSPACE!;
    const tenantId = process.env.AIWS_OUTBOX_TENANT!;
    const deliveryId = process.env.AIWS_OUTBOX_DELIVERY!;
    if (!workspaceId || !tenantId || !deliveryId) throw new Error("child process delivery identity is incomplete");
    const crashAfterSend = process.env.AIWS_OUTBOX_CRASH_AFTER_SEND === "1";
    await runWithWorkspace(workspaceId, async () => {
      startOutboxWorker({
        ...(crashAfterSend ? {
          afterSendBeforeAck: async () => {
            // Simulate process death after receiver acceptance but before PostgreSQL ACK.
            process.exit(91);
          }
        } : {})
      });
      for (let attempt = 0; attempt < 400; attempt += 1) {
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
