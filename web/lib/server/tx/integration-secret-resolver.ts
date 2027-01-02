/**
 * Fail-closed policy core for the TC integration secret control-plane resolver.
 *
 * The repository implementation MUST be backed by the narrow audited control-plane
 * operation described in docs/txcore/TC-INTEGRATION-SECRET-RESOLVER-AND-MULTI-ACCOUNT-CONTRACT.md.
 * It must not SELECT secret_references under aiws_app RLS. Vault handles are opaque,
 * short-lived, Workspace/audience-bound and never contain credential plaintext.
 * Vault errors are audited as denials; audit write failure always fails the resolve.
 * Every account lookup is exact and uncached, so sibling bindings cannot share handles.
 */
import { createHash } from "node:crypto";

export type ProviderKind = "imap" | "telegram";

export interface VerifiedIntegrationScope {
  tenantId: string;
  workspaceId: string;
  /** Source W-3 identity tuple from the authenticated server-side Workspace context. */
  sourceTenantId: string;
  sourceWorkspaceId: string;
  generationEpoch: number;
  actorId: string;
  principal: "worker" | "webhook";
  tacKeyId: string;
}

export interface IntegrationBindingDescriptor {
  tenantId: string;
  workspaceId: string;
  provider: ProviderKind;
  accountKey: string;
  integrationId: string;
  bindingId: string;
  bindingGeneration: number;
  integrationStatus: "enabled" | "disabled" | "revoked";
  bindingStatus: "enabled" | "disabled" | "revoked";
  catalogActive: boolean;
  versionActive: boolean;
  secretReferenceId: string | null;
  secretKeyVersion: number | null;
}

export interface SecretHandle {
  value: string;
  expiresAt: string;
  keyVersion: number;
  bindingGeneration: number;
  audience: string;
}

export interface IntegrationSecretResolverRepository {
  /** Revalidates W-3 mapping epoch and exact Workspace binding in trusted control plane. */
  resolveBinding(input: {
    scope: VerifiedIntegrationScope;
    provider: ProviderKind;
    accountKey: string;
  }): Promise<IntegrationBindingDescriptor | null>;
  /** Trusted vault bridge; never returns external_ref or credential plaintext. */
  issueHandle(input: {
    scope: VerifiedIntegrationScope;
    binding: IntegrationBindingDescriptor;
    audience: string;
  }): Promise<SecretHandle>;
  /** Durable audit. Failure must prevent returning the handle. */
  audit(input: {
    scope: VerifiedIntegrationScope;
    provider: ProviderKind;
    accountKeyHash: string;
    bindingId: string | null;
    secretReferenceId: string | null;
    keyVersion: number | null;
    decision: "issued" | "denied";
    reason: string;
  }): Promise<void>;
}

export interface ResolvedIntegrationSecret {
  bindingId: string;
  bindingGeneration: number;
  handle: string;
  expiresAt: string;
  keyVersion: number;
  audience: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ACCOUNT_KEY_RE = /^[A-Za-z0-9][A-Za-z0-9._:@/-]{0,299}$/;

function hashAccountKey(value: string): string {
  // Stable one-way audit correlation. Do not log the provider account identity.
  return createHash("sha256").update(value,"utf8").digest("hex");
}

function validateScope(scope: VerifiedIntegrationScope): void {
  if (!scope || !UUID_RE.test(scope.tenantId) || !UUID_RE.test(scope.workspaceId) ||
      !UUID_RE.test(scope.sourceTenantId) || !/^[A-Za-z0-9-]{1,64}$/.test(scope.sourceWorkspaceId) ||
      !UUID_RE.test(scope.actorId) || !Number.isSafeInteger(scope.generationEpoch) ||
      scope.generationEpoch < 1 || typeof scope.tacKeyId !== "string" || !scope.tacKeyId ||
      (scope.principal !== "worker" && scope.principal !== "webhook")) {
    throw new Error("A verified Workspace-scoped W-3 service identity is required");
  }
}

function deny(): never {
  // Deliberately generic to callers; detailed reason is recorded in the audit event.
  throw new Error("Integration secret resolution denied");
}

export async function resolveIntegrationSecretHandle(
  repository: IntegrationSecretResolverRepository,
  input: {
    scope: VerifiedIntegrationScope;
    provider: ProviderKind;
    accountKey: string;
    audience: string;
  }
): Promise<ResolvedIntegrationSecret> {
  validateScope(input.scope);
  if (!ACCOUNT_KEY_RE.test(input.accountKey) || !input.audience.trim() || input.audience.length > 200) {
    throw new Error("Invalid integration secret resolution request");
  }
  if (input.provider === "imap" && input.scope.principal !== "worker") {
    throw new Error("IMAP secret resolution requires a worker principal");
  }

  const accountKeyHash = hashAccountKey(input.accountKey);
  let binding: IntegrationBindingDescriptor | null = null;
  let decisionReason = "binding_not_found";
  let auditAttempted = false;
  try {
    decisionReason = "database_resolution_failed";
    binding = await repository.resolveBinding({
      scope: input.scope, provider: input.provider, accountKey: input.accountKey
    });
    if (!binding) {
      decisionReason = "binding_not_found";
      deny();
    }
    if (binding.tenantId !== input.scope.tenantId || binding.workspaceId !== input.scope.workspaceId ||
        binding.provider !== input.provider || binding.accountKey !== input.accountKey ||
        !UUID_RE.test(binding.integrationId) || !UUID_RE.test(binding.bindingId)) {
      decisionReason = "scope_or_account_mismatch";
      deny();
    }
    if (binding.integrationStatus !== "enabled" || binding.bindingStatus !== "enabled" ||
        !binding.catalogActive || !binding.versionActive) {
      decisionReason = "integration_or_binding_inactive";
      deny();
    }
    if (!binding.secretReferenceId || !UUID_RE.test(binding.secretReferenceId) || !Number.isSafeInteger(binding.secretKeyVersion) ||
        (binding.secretKeyVersion ?? 0) < 1 || !Number.isSafeInteger(binding.bindingGeneration) ||
        binding.bindingGeneration < 1) {
      decisionReason = "secret_reference_missing_or_invalid";
      deny();
    }

    decisionReason = "vault_resolution_failed";
    const handle = await repository.issueHandle({
      scope: input.scope, binding, audience: input.audience
    });
    const expires = Date.parse(handle.expiresAt);
    if (!handle.value || handle.keyVersion !== binding.secretKeyVersion ||
        handle.bindingGeneration !== binding.bindingGeneration || handle.audience !== input.audience ||
        !Number.isFinite(expires) || expires <= Date.now()) {
      decisionReason = "stale_or_invalid_handle";
      deny();
    }
    auditAttempted = true;
    await repository.audit({
      scope: input.scope, provider: input.provider, accountKeyHash,
      bindingId: binding.bindingId, secretReferenceId: binding.secretReferenceId,
      keyVersion: handle.keyVersion, decision: "issued", reason: "active_binding"
    });
    return {
      bindingId: binding.bindingId,
      bindingGeneration: binding.bindingGeneration,
      handle: handle.value,
      expiresAt: handle.expiresAt,
      keyVersion: handle.keyVersion,
      audience: handle.audience
    };
  } catch (error) {
    if (!auditAttempted) {
      auditAttempted = true;
      await repository.audit({
        scope: input.scope, provider: input.provider, accountKeyHash,
        bindingId: binding?.bindingId ?? null,
        secretReferenceId: binding?.secretReferenceId ?? null,
        keyVersion: binding?.secretKeyVersion ?? null,
        decision: "denied", reason: decisionReason
      });
    }
    throw error;
  }
}
