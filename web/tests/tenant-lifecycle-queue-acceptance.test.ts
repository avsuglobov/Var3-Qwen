import { describe, expect, it } from "vitest";
import {
  canonicalizeEvents,
  classifyWorkerActiveTime,
  measureQueue,
  QueueEvidenceError,
  type EventObservation,
  type WorkerObservation
} from "@/lib/server/tenant-lifecycle-queue-acceptance";

const workers: WorkerObservation[] = [
  { workerId: "w1", ready: true },
  { workerId: "w2", ready: true }
];

function event(overrides: Partial<EventObservation> = {}): EventObservation {
  return {
    logicalEventId: "logical-1",
    immutablePayloadHash: "sha256:payload-1",
    version: 1,
    lineage: { sourceEpoch: "epoch-1", sourceEventId: "event-1" },
    state: "queued_unleased",
    eligibleWorkerIds: ["w1", "w2"],
    ...overrides
  };
}

describe("Tenant Lifecycle Outbox queue acceptance model (R8-R10)", () => {
  it("F-01: keeps QUEUED-UNLEASED separate from cohort claimability", () => {
    const unavailable = event({ eligibleWorkerIds: ["other-worker"] });
    const measured = measureQueue([unavailable], workers, 100);
    expect(measured.qNonterminal).toBe(1);
    expect(measured.qQueuedUnleased).toBe(1);
    expect(measured.qClaimable).toBe(0);
    expect(measured.maximumMatching).toBe(0);
  });

  it("does not inflate maximum matching when the same worker is observed more than once", () => {
    const events = [
      event({ logicalEventId: "e1", lineage: { sourceEpoch: "e", sourceEventId: "1" }, eligibleWorkerIds: ["w1"] }),
      event({ logicalEventId: "e2", lineage: { sourceEpoch: "e", sourceEventId: "2" }, eligibleWorkerIds: ["w1"] })
    ];
    const measured = measureQueue(events, [
      { workerId: "w1", ready: true },
      { workerId: "w1", ready: true }
    ], 100);
    expect(measured.qClaimable).toBe(2);
    expect(measured.maximumMatching).toBe(1);
    expect(measured.claimableByWorker.size).toBe(1);
  });

  it("rejects contradictory readiness observations for one worker identity", () => {
    expect(() => measureQueue([event()], [
      { workerId: "w1", ready: true },
      { workerId: "w1", ready: false }
    ], 100)).toThrow(QueueEvidenceError);
  });

  it("F-01: counts the distinct claimable union and maximum worker-event matching", () => {
    const measured = measureQueue([
      event({ logicalEventId: "e1", lineage: { sourceEpoch: "e1", sourceEventId: "1" } }),
      event({ logicalEventId: "e2", lineage: { sourceEpoch: "e1", sourceEventId: "2" }, eligibleWorkerIds: ["w1"] })
    ], workers, 100);
    expect(measured.qQueuedUnleased).toBe(2);
    expect(measured.qClaimable).toBe(2);
    expect(measured.maximumMatching).toBe(2);
  });

  it("F-02: advances active time only when a ready worker has a claimable event", () => {
    expect(classifyWorkerActiveTime({
      worker: workers[0],
      events: [event()],
      nowMs: 100
    })).toBe("ADVANCE");
  });

  it("F-02: pauses only for a genuinely empty shared queue or proven valid lease exhaustion", () => {
    expect(classifyWorkerActiveTime({ worker: workers[0], events: [], nowMs: 100 }))
      .toBe("PAUSE_EMPTY_SHARED_QUEUE");

    const leased = event({
      state: "leased",
      lease: {
        leaseId: "lease-1",
        ownerWorkerId: "w2",
        expiresAtMs: 200,
        ownerLive: true,
        withinPolicy: true,
        progressValid: true,
        reclaimable: false
      }
    });
    expect(classifyWorkerActiveTime({ worker: workers[0], events: [leased], nowMs: 100 }))
      .toBe("PAUSE_LAWFUL_LEASE_EXHAUSTION");
  });

  it("F-02: does not pause for policy/scope exclusion, dead owners or expired reclaimable leases", () => {
    expect(classifyWorkerActiveTime({
      worker: workers[0],
      events: [event({ eligibleWorkerIds: ["w2"] })],
      nowMs: 100
    })).toBe("POLICY_OR_SCOPE_EXCLUSION");

    const deadLease = event({
      state: "leased",
      lease: {
        leaseId: "lease-dead",
        ownerWorkerId: "w2",
        expiresAtMs: 200,
        ownerLive: false,
        withinPolicy: true,
        progressValid: false,
        reclaimable: false
      }
    });
    expect(classifyWorkerActiveTime({ worker: workers[0], events: [deadLease], nowMs: 100 }))
      .toBe("INVALID_OR_STALE_LEASE");

    const expired = event({
      state: "leased",
      lease: {
        leaseId: "lease-expired",
        ownerWorkerId: "w2",
        expiresAtMs: 50,
        ownerLive: true,
        withinPolicy: true,
        progressValid: true,
        reclaimable: true
      }
    });
    expect(classifyWorkerActiveTime({ worker: workers[0], events: [expired], nowMs: 100 }))
      .toBe("ADVANCE");
  });

  it("F-03: deduplicates replayed source records by stable logical identity across epochs", () => {
    const original = event();
    const replay = event({
      version: 2,
      lineage: { sourceEpoch: "epoch-after-failover", sourceEventId: "event-1-replayed" },
      state: "leased"
    });
    expect(canonicalizeEvents([original, replay])).toHaveLength(1);
    expect(measureQueue([original, replay], workers, 100).qNonterminal).toBe(1);
  });

  it("F-03: treats missing or conflicting lineage as inconclusive evidence", () => {
    expect(() => canonicalizeEvents([event({
      logicalEventId: "",
    })])).toThrow(QueueEvidenceError);

    expect(() => canonicalizeEvents([
      event(),
      event({
        logicalEventId: "different-logical-event",
        lineage: { sourceEpoch: "epoch-1", sourceEventId: "event-1" }
      })
    ])).toThrow(QueueEvidenceError);
  });

  it("F-03: rejects a logical identity reused for a different immutable event", () => {
    expect(() => canonicalizeEvents([
      event(),
      event({
        version: 2,
        immutablePayloadHash: "sha256:different-payload",
        lineage: { sourceEpoch: "epoch-2", sourceEventId: "event-2" }
      })
    ])).toThrow(QueueEvidenceError);
  });
});
