import type { VerifiedTacContext } from "../tac/issuer";

/** Trusted identity carrier. Never construct this object from unvalidated request-body fields. */
export interface TransactionContext extends VerifiedTacContext {
  principal: "user";
}

export function assertTransactionContext(context: TransactionContext): void {
  if (!context.actorId || !context.tenantId || !context.workspaceId) {
    throw new Error("Complete Tenant and Workspace context is required");
  }
  if (context.scope !== "workspace") {
    throw new Error("Business commands require Workspace scope");
  }
}
