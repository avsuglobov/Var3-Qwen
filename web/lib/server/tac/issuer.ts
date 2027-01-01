import { canonicalTacPayload, createTacNonce, type TacClaims, type TacScope } from "./canonical";
import { getTacKeyMetadata, signTacPayload } from "./keys";

export interface VerifiedTacContext {
  /** These values must come from the already-authenticated server session and approved mapping. */
  actorId: string;
  tenantId: string;
  workspaceId: string | null;
  scope: TacScope;
  /** DB-resolved identity class; omitted only for the legacy user path. */
  principal?: "user" | "worker" | "webhook";
  /** Worker/webhook grants are cryptographically bound to this dedicated key ID. */
  tacKeyId?: string;
}

export interface TacAssertion extends TacClaims {
  signature: string;
}

/**
 * Calculates a signed TAC expiry with a 5-second clock-skew margin. PostgreSQL
 * validates the expiry against its own now(); flooring without a margin can exceed
 * max_ttl_seconds when the database clock is fractionally behind the app clock.
 */
export function tacExpiryAt(ttlSeconds: number, maxTtlSeconds: number, now = new Date()): Date {
  if (!Number.isSafeInteger(ttlSeconds) || ttlSeconds < 5 || ttlSeconds > 120 || ttlSeconds > maxTtlSeconds) {
    throw new Error("TAC TTL is outside the permitted range");
  }
  return new Date(Math.floor((now.getTime() + ttlSeconds * 1000 - 5000) / 1000) * 1000);
}

/**
 * Issues a single-use, short-lived assertion for one database transaction.
 * This module does not authenticate users or resolve tenant mappings; callers must
 * pass a context obtained from the server-side authorization boundary.
 */
export function issueTacAssertion(context: VerifiedTacContext, keyId: string, ttlSeconds = 120, now = new Date()): TacAssertion {
  const key = getTacKeyMetadata(keyId);
  const claims: TacClaims = {
    keyId,
    nonce: createTacNonce(),
    until: tacExpiryAt(ttlSeconds, key.maxTtlSeconds, now),
    actorId: context.actorId,
    tenantId: context.tenantId,
    workspaceId: context.workspaceId,
    scope: context.scope
  };
  const signature = signTacPayload(keyId, canonicalTacPayload(claims));
  return Object.freeze({ ...claims, signature });
}

/** Issue a TAC only for a server-held, Tenant+Workspace-scoped service grant. */
export function issueWorkerTacAssertion(context: VerifiedTacContext, keyId: string, ttlSeconds = 120, now = new Date()): TacAssertion {
  if ((context.principal !== "worker" && context.principal !== "webhook") || context.scope !== "workspace" || !context.workspaceId || context.tacKeyId !== keyId) {
    throw new Error("A trusted worker/webhook principal with an exact Workspace grant is required");
  }
  return issueTacAssertion(context, keyId, ttlSeconds, now);
}
