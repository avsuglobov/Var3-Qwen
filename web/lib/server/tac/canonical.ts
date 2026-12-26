import { randomBytes } from "node:crypto";

export type TacScope = "tenant" | "workspace";

export interface TacClaims {
  keyId: string;
  nonce: string;
  until: Date;
  actorId: string;
  tenantId: string;
  workspaceId: string | null;
  scope: TacScope;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Canonical byte contract shared with app.fn_actor_establish in TC-0108. */
export function canonicalTacPayload(claims: TacClaims): string {
  if (!claims.keyId || claims.keyId.includes("|") || !/^[0-9a-f]{32}$/i.test(claims.nonce)) {
    throw new Error("Invalid TAC key identifier or nonce");
  }
  if (!UUID_RE.test(claims.actorId) || !UUID_RE.test(claims.tenantId) ||
      (claims.workspaceId !== null && !UUID_RE.test(claims.workspaceId))) {
    throw new Error("Invalid TAC identity");
  }
  if ((claims.scope === "tenant" && claims.workspaceId !== null) ||
      (claims.scope === "workspace" && claims.workspaceId === null)) {
    throw new Error("Invalid TAC scope");
  }
  const epoch = Math.floor(claims.until.getTime() / 1000);
  if (!Number.isSafeInteger(epoch) || epoch <= 0) throw new Error("Invalid TAC expiry");
  return [
    claims.keyId, claims.nonce, String(epoch), claims.actorId.toLowerCase(),
    claims.tenantId.toLowerCase(), claims.workspaceId?.toLowerCase() ?? "-", claims.scope
  ].join("|");
}

export function createTacNonce(): string {
  return randomBytes(16).toString("hex");
}
