import { canonicalTacPayload, createTacNonce, type TacClaims, type TacScope } from "./canonical";
import { getTacKeyMetadata, signTacPayload } from "./keys";

export interface VerifiedTacContext {
  /** These values must come from the already-authenticated server session and approved mapping. */
  actorId: string;
  tenantId: string;
  workspaceId: string | null;
  scope: TacScope;
}

export interface TacAssertion extends TacClaims {
  signature: string;
}

/**
 * Issues a single-use, short-lived assertion for one database transaction.
 * This module does not authenticate users or resolve tenant mappings; callers must
 * pass a context obtained from the server-side authorization boundary.
 */
export function issueTacAssertion(context: VerifiedTacContext, keyId: string, ttlSeconds = 120, now = new Date()): TacAssertion {
  const key = getTacKeyMetadata(keyId);
  if (!Number.isSafeInteger(ttlSeconds) || ttlSeconds < 5 || ttlSeconds > 120 || ttlSeconds > key.maxTtlSeconds) {
    throw new Error("TAC TTL is outside the permitted range");
  }
  const claims: TacClaims = {
    keyId,
    nonce: createTacNonce(),
    // Leave a small clock-skew margin between the Node issuer and PostgreSQL now().
    // The database enforces max_ttl_seconds against its own clock; flooring alone
    // can exceed that bound when the DB clock is fractionally behind the app clock.
    until: new Date(Math.floor((now.getTime() + ttlSeconds * 1000 - 5000) / 1000) * 1000),
    actorId: context.actorId,
    tenantId: context.tenantId,
    workspaceId: context.workspaceId,
    scope: context.scope
  };
  const signature = signTacPayload(keyId, canonicalTacPayload(claims));
  return Object.freeze({ ...claims, signature });
}
