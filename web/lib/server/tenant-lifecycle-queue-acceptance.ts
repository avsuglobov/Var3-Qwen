/**
 * Executable acceptance model for the R8-R4..R8-R10 Tenant Lifecycle Outbox
 * qualification rules. This module deliberately does not implement a delivery
 * worker; it validates authoritative event/lease observations used by tests.
 */

export type QueueState =
  | "queued_unleased"
  | "leased"
  | "in_flight"
  | "delayed"
  | "blocked"
  | "terminal";

export interface SourceLineage {
  sourceEpoch: string;
  sourceEventId: string;
}

export interface LeaseObservation {
  leaseId: string;
  ownerWorkerId: string;
  expiresAtMs: number;
  ownerLive: boolean;
  withinPolicy: boolean;
  progressValid: boolean;
  reclaimable: boolean;
}

export interface EventObservation {
  /** Stable logical identity across CDC replay, retries, snapshots and failover. */
  logicalEventId: string;
  /** Immutable payload identity; changes require a new logical event. */
  immutablePayloadHash: string;
  /** Monotonic version of this event's authoritative state. */
  version: number;
  lineage: SourceLineage;
  state: QueueState;
  eligibleWorkerIds: readonly string[];
  lease?: LeaseObservation;
}

export interface WorkerObservation {
  workerId: string;
  ready: boolean;
}

export class QueueEvidenceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "QueueEvidenceError";
  }
}

function sourceKey(lineage: SourceLineage): string {
  if (!lineage.sourceEpoch || !lineage.sourceEventId) {
    throw new QueueEvidenceError("Source lineage is incomplete");
  }
  return JSON.stringify([lineage.sourceEpoch, lineage.sourceEventId]);
}

/**
 * Deduplicate by stable logical identity, not by (source_epoch,event_id).
 * Source lineage is retained as a collision check, never as the logical key.
 * Missing identity, conflicting lineage or equal-version disagreement is
 * INCONCLUSIVE evidence and therefore throws instead of under-counting.
 */
export function canonicalizeEvents(observations: readonly EventObservation[]): EventObservation[] {
  const byLogicalId = new Map<string, EventObservation>();
  const bySource = new Map<string, string>();

  for (const event of observations) {
    if (!event.logicalEventId || !event.immutablePayloadHash || !Number.isSafeInteger(event.version) || event.version < 1) {
      throw new QueueEvidenceError("Logical event identity, immutable hash and positive version are required");
    }
    const source = sourceKey(event.lineage);
    const priorLogicalId = bySource.get(source);
    if (priorLogicalId && priorLogicalId !== event.logicalEventId) {
      throw new QueueEvidenceError("One source lineage maps to multiple logical event identities");
    }
    bySource.set(source, event.logicalEventId);

    const prior = byLogicalId.get(event.logicalEventId);
    if (!prior) {
      byLogicalId.set(event.logicalEventId, event);
      continue;
    }
    if (prior.immutablePayloadHash !== event.immutablePayloadHash) {
      throw new QueueEvidenceError("Logical event identity has conflicting immutable payloads");
    }
    if (event.version > prior.version) {
      byLogicalId.set(event.logicalEventId, event);
    } else if (event.version === prior.version &&
      (event.state !== prior.state || event.immutablePayloadHash !== prior.immutablePayloadHash)) {
      throw new QueueEvidenceError("Equal logical event versions disagree");
    }
  }

  return [...byLogicalId.values()];
}

export interface QueueCounts {
  qNonterminal: number;
  qQueuedUnleased: number;
  qClaimable: number;
  maximumMatching: number;
  claimableByWorker: ReadonlyMap<string, number>;
}

function isClaimable(event: EventObservation, workerId: string, nowMs: number): boolean {
  if (!event.eligibleWorkerIds.includes(workerId)) return false;
  if (event.state === "queued_unleased") return true;
  return event.state === "leased" &&
    Boolean(event.lease) &&
    event.lease!.reclaimable &&
    nowMs >= event.lease!.expiresAtMs;
}

function maximumMatchingSize(
  workerIds: readonly string[],
  events: readonly EventObservation[],
  nowMs: number
): number {
  const eventOwner = new Map<string, string>();

  const visit = (workerId: string, seen: Set<string>): boolean => {
    for (const event of events) {
      if (!isClaimable(event, workerId, nowMs) || seen.has(event.logicalEventId)) continue;
      seen.add(event.logicalEventId);
      const previousOwner = eventOwner.get(event.logicalEventId);
      if (!previousOwner || visit(previousOwner, seen)) {
        eventOwner.set(event.logicalEventId, workerId);
        return true;
      }
    }
    return false;
  };

  let matched = 0;
  for (const workerId of workerIds) {
    if (visit(workerId, new Set<string>())) matched += 1;
  }
  return matched;
}

function canonicalReadyWorkerIds(workers: readonly WorkerObservation[]): string[] {
  const readiness = new Map<string, boolean>();
  for (const worker of workers) {
    const workerId = worker.workerId.trim();
    if (!workerId) throw new QueueEvidenceError("Worker identity is required");
    const prior = readiness.get(workerId);
    if (prior !== undefined && prior !== worker.ready) {
      throw new QueueEvidenceError("Duplicate worker observations disagree on readiness");
    }
    readiness.set(workerId, worker.ready);
  }
  return [...readiness.entries()].filter(([, ready]) => ready).map(([workerId]) => workerId);
}

/**
 * Q_queued_unleased is a neutral durable-state count. Q_claimable is a
 * distinct logical-event union derived from actual worker eligibility and
 * authoritative lease/reclaimability, and is never aliased to that state count.
 */
export function measureQueue(
  observations: readonly EventObservation[],
  workers: readonly WorkerObservation[],
  nowMs: number
): QueueCounts {
  if (!Number.isFinite(nowMs)) throw new QueueEvidenceError("Queue observation time must be finite");
  const events = canonicalizeEvents(observations);
  const nonterminal = events.filter((event) => event.state !== "terminal");
  const readyWorkers = canonicalReadyWorkerIds(workers);
  const claimableEvents = nonterminal.filter((event) =>
    readyWorkers.some((workerId) => isClaimable(event, workerId, nowMs))
  );
  const claimableByWorker = new Map<string, number>();
  for (const workerId of readyWorkers) {
    claimableByWorker.set(workerId, nonterminal.filter((event) => isClaimable(event, workerId, nowMs)).length);
  }

  return {
    qNonterminal: nonterminal.length,
    qQueuedUnleased: nonterminal.filter((event) => event.state === "queued_unleased").length,
    qClaimable: claimableEvents.length,
    maximumMatching: maximumMatchingSize(readyWorkers, nonterminal, nowMs),
    claimableByWorker
  };
}

export type ActiveTimeDisposition =
  | "ADVANCE"
  | "PAUSE_EMPTY_SHARED_QUEUE"
  | "PAUSE_LAWFUL_LEASE_EXHAUSTION"
  | "NOT_READY"
  | "POLICY_OR_SCOPE_EXCLUSION"
  | "NONCLAIMABLE_BACKLOG"
  | "INVALID_OR_STALE_LEASE";

export function classifyWorkerActiveTime(input: {
  worker: WorkerObservation;
  events: readonly EventObservation[];
  nowMs: number;
}): ActiveTimeDisposition {
  const { worker, nowMs } = input;
  if (!worker.workerId.trim()) throw new QueueEvidenceError("Worker identity is required");
  if (!Number.isFinite(nowMs)) throw new QueueEvidenceError("Queue observation time must be finite");
  const events = canonicalizeEvents(input.events).filter((event) => event.state !== "terminal");

  if (!worker.ready) return "NOT_READY";
  const claimable = events.some((event) => isClaimable(event, worker.workerId, nowMs));
  if (claimable) return "ADVANCE";
  if (events.length === 0) return "PAUSE_EMPTY_SHARED_QUEUE";

  const otherwiseEligible = events.filter((event) => event.eligibleWorkerIds.includes(worker.workerId));
  if (otherwiseEligible.length === 0) return "POLICY_OR_SCOPE_EXCLUSION";

  const allBlockedByValidLeases = otherwiseEligible.every((event) => {
    if (event.state !== "leased" || !event.lease) return false;
    const lease = event.lease;
    if (nowMs >= lease.expiresAtMs && lease.reclaimable) return false;
    return nowMs < lease.expiresAtMs &&
      lease.ownerLive &&
      lease.withinPolicy &&
      lease.progressValid &&
      Boolean(lease.leaseId && lease.ownerWorkerId);
  });
  if (allBlockedByValidLeases) return "PAUSE_LAWFUL_LEASE_EXHAUSTION";

  const hasInvalidLease = otherwiseEligible.some((event) =>
    event.state === "leased" &&
    (!event.lease ||
      (nowMs >= event.lease.expiresAtMs && !event.lease.reclaimable) ||
      !event.lease.ownerLive ||
      !event.lease.withinPolicy ||
      !event.lease.progressValid)
  );
  if (hasInvalidLease) return "INVALID_OR_STALE_LEASE";
  return "NONCLAIMABLE_BACKLOG";
}
