import { getTransactionPool } from "./pool";
import {
  resolveTransactionContextFromRequest,
  trustedWorkerGrantForW3Workspace
} from "./context";
import {
  executeInboundMailCommand,
  executeInboundTelegramCommand,
  type InboundMailEvent,
  type InboundTelegramEvent
} from "./commands/inbound";
import {
  readInboundWorkspace,
  readLegacyInboundWorkspaceForRequest,
  type InboundWorkspaceReadModel,
  type LegacyInboundWorkspaceReadModel
} from "./read-inbound";
import type { CommandResult } from "./tm";
import type { InboundDomainResult } from "./commands/inbound";
import {
  resolveIntegrationSecretHandle,
  type ProviderKind,
  type ResolvedIntegrationSecret
} from "./integration-secret-resolver";
import {
  createPostgresIntegrationSecretResolverRepository,
  type IntegrationVaultHandleProvider
} from "./postgres-integration-secret-repository";

export interface W3WorkspaceExecutionScope {
  /** W-3 identifiers obtained from the authenticated server-side workspace context. */
  tenantId: string;
  workspaceId: string;
  generationEpoch: number;
}

function assertScope(scope: W3WorkspaceExecutionScope): void {
  if (!scope || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(scope.tenantId) ||
      !/^[A-Za-z0-9-]{1,64}$/.test(scope.workspaceId) ||
      scope.workspaceId === "default" || scope.workspaceId === "default-workspace" ||
      !Number.isSafeInteger(scope.generationEpoch) || scope.generationEpoch < 1) {
    throw new Error("A concrete, current W-3 Tenant/Workspace generation is required");
  }
}

/**
 * Server-side execution facade shared by IMAP and Telegram consumers.
 * The W-3 scope is resolved by the caller from trusted control-plane state;
 * TC Tenant/Workspace IDs and service principal IDs are never accepted here.
 */
export async function executeWorkspaceInboundMail(
  scope: W3WorkspaceExecutionScope,
  event: InboundMailEvent
): Promise<CommandResult<InboundDomainResult>> {
  assertScope(scope);
  const grant = await trustedWorkerGrantForW3Workspace(
    scope.tenantId, scope.workspaceId, scope.generationEpoch, "worker"
  );
  return executeInboundMailCommand(
    await getTransactionPool(), grant, grant.tacKeyId, event
  );
}

/** Webhook transport uses its own dedicated webhook principal and TAC key namespace. */
export async function executeWorkspaceInboundTelegramWebhook(
  scope: W3WorkspaceExecutionScope,
  event: InboundTelegramEvent
): Promise<CommandResult<InboundDomainResult>> {
  assertScope(scope);
  const grant = await trustedWorkerGrantForW3Workspace(
    scope.tenantId, scope.workspaceId, scope.generationEpoch, "webhook"
  );
  return executeInboundTelegramCommand(
    await getTransactionPool(), grant, grant.tacKeyId, event
  );
}

/** Telegram long-polling worker has a worker grant, separate from the webhook grant. */
export async function executeWorkspaceInboundTelegramPoll(
  scope: W3WorkspaceExecutionScope,
  event: InboundTelegramEvent
): Promise<CommandResult<InboundDomainResult>> {
  assertScope(scope);
  const grant = await trustedWorkerGrantForW3Workspace(
    scope.tenantId, scope.workspaceId, scope.generationEpoch, "worker"
  );
  return executeInboundTelegramCommand(
    await getTransactionPool(), grant, grant.tacKeyId, event
  );
}

/**
 * User-facing TC read entrypoint. Authentication and W-3.1 membership are
 * revalidated before the TC RLS read; callers must not fall back to the
 * snapshot Store when this fails.
 */
export async function readWorkspaceInboundForRequest(
  req: Request,
  keyId: string,
  limit = 100
): Promise<InboundWorkspaceReadModel> {
  const context = await resolveTransactionContextFromRequest(req);
  return readInboundWorkspace(context, keyId, limit);
}


/**
 * Compatibility DTO read path for APIs that still speak the canonical legacy
 * Lead/Conversation contract. It is intentionally strict and will fail until
 * every TC row has a complete, versioned projection; callers must not fall
 * back to snapshot collections on a TC error.
 */
export async function readWorkspaceLegacyProjectionsForRequest(
  req: Request,
  keyId: string,
  limit = 100
): Promise<LegacyInboundWorkspaceReadModel> {
  return readLegacyInboundWorkspaceForRequest(req,keyId,limit);
}


/**
 * Resolve an account through the exact W-3 crosswalk, W5 DB binding function and
 * injected trusted vault. The returned value is an opaque handle only; provider
 * credentials never enter the poller or general domain event.
 */
export async function resolveWorkspaceIntegrationSecret(
  scope: W3WorkspaceExecutionScope,
  provider: ProviderKind,
  accountKey: string,
  audience: string,
  principal: "worker" | "webhook",
  vault: IntegrationVaultHandleProvider
): Promise<ResolvedIntegrationSecret> {
  assertScope(scope);
  const grant = await trustedWorkerGrantForW3Workspace(
    scope.tenantId,scope.workspaceId,scope.generationEpoch,principal
  );
  if (!grant.sourceTenantId || !grant.sourceWorkspaceId ||
      !Number.isSafeInteger(grant.sourceGenerationEpoch)) {
    throw new Error("Trusted W-3 grant did not retain its source identity generation");
  }
  const verifiedScope = {
    tenantId:grant.tenantId,
    workspaceId:grant.workspaceId,
    sourceTenantId:grant.sourceTenantId,
    sourceWorkspaceId:grant.sourceWorkspaceId,
    generationEpoch:grant.sourceGenerationEpoch!,
    actorId:grant.principalId,
    principal:grant.principalType,
    tacKeyId:grant.tacKeyId
  } as const;
  const repository = createPostgresIntegrationSecretResolverRepository(verifiedScope,vault);
  return resolveIntegrationSecretHandle(repository,{
    scope:verifiedScope,provider,accountKey,audience
  });
}
