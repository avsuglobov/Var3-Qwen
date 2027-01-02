import { randomUUID } from "node:crypto";
import { issueWorkerTacAssertion } from "../tac/issuer";
import { releaseTacClient } from "../tac/pool-hygiene";
import { workerTransactionContextFromTrustedGrant, trustedWorkerGrantForW3Workspace, type TrustedWorkerGrant } from "./context";
import { workspaceContext } from "../workspaces/context";
import { resolveIntegrationSecretHandle } from "./integration-secret-resolver";
import { getWorkspaceFileIntegrationVaultHandleProvider } from "./workspace-file-vault";
import { getTransactionPool } from "./pool";
import { executeReadTransaction } from "./tm";
import { executeCommand } from "./tm";
import type { MailAccount, TelegramBot } from "@/lib/integrations/types";
import type {
  IntegrationBindingDescriptor,
  IntegrationSecretResolverRepository,
  ProviderKind,
  ResolvedIntegrationSecret,
  SecretHandle,
  VerifiedIntegrationScope
} from "./integration-secret-resolver";

export interface IntegrationVaultHandleProvider {
  /**
   * Resolve a reference UUID inside the trusted vault and issue an opaque,
   * short-lived handle bound to Workspace, provider, audience and generation.
   * The adapter must reject retired references/generations and must never
   * return credential plaintext to this process.
   */
  issueHandle(input: {
    sourceWorkspaceId: string;
    accountKey: string;
    assertCurrent: () => Promise<void>;
    secretReferenceId: string;
    tenantId: string;
    workspaceId: string;
    bindingId: string;
    bindingGeneration: number;
    keyVersion: number;
    provider: ProviderKind;
    audience: string;
  }): Promise<SecretHandle>;
}

export interface ConsumableIntegrationVaultHandleProvider extends IntegrationVaultHandleProvider {
  withImapAccount<T>(
    handle: ResolvedIntegrationSecret,
    action: (account: MailAccount) => Promise<T>
  ): Promise<T>;
  withTelegramBot<T>(
    handle: ResolvedIntegrationSecret,
    action: (bot: TelegramBot) => Promise<T>
  ): Promise<T>;
}

function trustedContext(scope: VerifiedIntegrationScope) {
  return workerTransactionContextFromTrustedGrant({
    principalId: scope.actorId,
    tenantId: scope.tenantId,
    workspaceId: scope.workspaceId,
    sourceTenantId: scope.sourceTenantId,
    sourceWorkspaceId: scope.sourceWorkspaceId,
    sourceGenerationEpoch: scope.generationEpoch,
    principalType: scope.principal,
    tacKeyId: scope.tacKeyId
  });
}

async function resolveDbBinding(
  scope: VerifiedIntegrationScope,
  provider: ProviderKind,
  accountKey: string
): Promise<IntegrationBindingDescriptor | null> {
  const pool = await getTransactionPool();
  const client = await pool.connect();
  const context = trustedContext(scope);
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL statement_timeout = '2s'");
    const assertion = issueWorkerTacAssertion(context, scope.tacKeyId);
    await client.query(
      "SELECT app.fn_actor_establish($1,$2,$3,$4,$5,$6,$7,$8)",
      [assertion.keyId,assertion.nonce,assertion.until,assertion.actorId,
       assertion.tenantId,assertion.workspaceId,assertion.scope,assertion.signature]
    );
    const result = await client.query(
      "SELECT binding_id,tenant_integration_id,provider,account_key,binding_generation,secret_reference_id,key_version " +
      "FROM app.fn_resolve_integration_account($1,$2,$3,$4,$5)",
      [scope.sourceTenantId,scope.sourceWorkspaceId,scope.generationEpoch,provider,accountKey]
    );
    await client.query("COMMIT");
    const row = result.rows[0];
    if (!row) return null;
    return {
      tenantId: scope.tenantId,
      workspaceId: scope.workspaceId,
      provider: String(row.provider) as ProviderKind,
      accountKey: String(row.account_key),
      integrationId: String(row.tenant_integration_id),
      bindingId: String(row.binding_id),
      bindingGeneration: Number(row.binding_generation),
      integrationStatus: "enabled",
      bindingStatus: "enabled",
      catalogActive: true,
      versionActive: true,
      secretReferenceId: String(row.secret_reference_id),
      secretKeyVersion: Number(row.key_version)
    };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    const code = (error as { code?: string })?.code;
    // The database deliberately collapses missing, cross-scope, stale and
    // revoked bindings to a permission denial; do not reveal which condition.
    if (code === "42501") return null;
    throw error;
  } finally {
    await releaseTacClient(client);
  }
}

/**
 * Production-facing repository adapter. DB resolution is performed only by
 * app.fn_resolve_integration_account under a freshly established service TAC.
 * No SELECT of secret_references or external_ref occurs under aiws_app.
 */
export function createPostgresIntegrationSecretResolverRepository(
  scope: VerifiedIntegrationScope,
  vault: IntegrationVaultHandleProvider
): IntegrationSecretResolverRepository {
  const context = trustedContext(scope);
  return {
    resolveBinding: ({ provider, accountKey }) =>
      resolveDbBinding(scope,provider,accountKey),

    async issueHandle({ binding, audience }) {
      // The vault receives this callback and MUST invoke it again immediately before
      // using a handle. It fences cross-process rotation/revocation races.
      const assertCurrent = async () => {
        const current = await resolveDbBinding(scope,binding.provider,binding.accountKey);
        if (!current || current.bindingId !== binding.bindingId ||
            current.bindingGeneration !== binding.bindingGeneration ||
            current.secretReferenceId !== binding.secretReferenceId ||
            current.secretKeyVersion !== binding.secretKeyVersion) {
          throw new Error("Integration binding changed, was revoked or rotated; vault handle denied");
        }
      };
      await assertCurrent();
      return vault.issueHandle({
        sourceWorkspaceId:scope.sourceWorkspaceId,
        accountKey:binding.accountKey,
        assertCurrent,
        secretReferenceId: binding.secretReferenceId!,
        tenantId: binding.tenantId,
        workspaceId: binding.workspaceId,
        bindingId: binding.bindingId,
        bindingGeneration: binding.bindingGeneration,
        keyVersion: binding.secretKeyVersion!,
        provider: binding.provider,
        audience
      });
    },

    async audit(event) {
      const pool = await getTransactionPool();
      const action = event.decision === "issued"
        ? "integration_account.secret_handle.issued"
        : "integration_account.secret_handle.denied";
      const result = await executeCommand(pool,{
        namespace:"integration.secret.resolve.audit",
        context,
        keyId:scope.tacKeyId,
        idempotencyKey:randomUUID(),
        payload:{
          provider:event.provider,
          accountKeyHash:event.accountKeyHash,
          bindingId:event.bindingId,
          secretReferenceId:event.secretReferenceId,
          keyVersion:event.keyVersion,
          decision:event.decision,
          reason:event.reason
        },
        execute:async(tx)=>{
          await tx.audit({
            action,
            entityType:"tenant_integration_account",
            ...(event.bindingId ? { entityId:event.bindingId } : {}),
            payload:{
              provider:event.provider,
              accountKeyHash:event.accountKeyHash,
              secretReferenceId:event.secretReferenceId,
              keyVersion:event.keyVersion,
              decision:event.decision,
              reason:event.reason
            }
          });
          return { audited:true };
        }
      });
      if (result.kind !== "committed" && result.kind !== "replay") {
        throw new Error("Integration secret resolution audit did not commit");
      }
    }
  };
}




/**
 * Resolve and consume one provider credential from the current scheduler Workspace.
 * The scheduler must have installed a freshly checked system_worker context carrying
 * the W-3 generation. Credentials are visible only inside the supplied callback.
 */
async function withCurrentServiceIntegrationAccount<T>(
  principalType: "worker" | "webhook",
  provider: ProviderKind,
  accountKey: string,
  audience: string,
  action: (credential: MailAccount | TelegramBot, scope: VerifiedIntegrationScope, grant: TrustedWorkerGrant) => Promise<T>
): Promise<T> {
  const active = workspaceContext();
  const expectedActor = principalType === "worker" ? "system_worker" : "public_route_anonymous";
  if (!active || active.actorType !== expectedActor || !active.tenantId ||
      !Number.isSafeInteger(active.scopeGenerationEpoch) || (active.scopeGenerationEpoch ?? 0) < 1 ||
      active.workspaceId === "default") {
    throw new Error("A freshly authorized Tenant Workspace " + principalType + " context is required");
  }
  const grant = await trustedWorkerGrantForW3Workspace(
    active.tenantId,active.workspaceId,active.scopeGenerationEpoch!,principalType
  );
  const scope: VerifiedIntegrationScope = {
    tenantId:grant.tenantId,
    workspaceId:grant.workspaceId,
    sourceTenantId:grant.sourceTenantId!,
    sourceWorkspaceId:grant.sourceWorkspaceId!,
    generationEpoch:grant.sourceGenerationEpoch!,
    actorId:grant.principalId,
    principal:principalType,
    tacKeyId:grant.tacKeyId
  };
  const vault = getWorkspaceFileIntegrationVaultHandleProvider();
  const repository = createPostgresIntegrationSecretResolverRepository(scope,vault);
  const resolved = await resolveIntegrationSecretHandle(repository,{scope,provider,accountKey,audience});
  return provider === "imap"
    ? vault.withImapAccount(resolved,(account) => action(account,scope,grant))
    : vault.withTelegramBot(resolved,(bot) => action(bot,scope,grant));
}

/** Poller entrypoint: service context and dedicated worker TAC only. */
export function withCurrentWorkerIntegrationAccount<T>(
  provider: ProviderKind,
  accountKey: string,
  audience: string,
  action: (credential: MailAccount | TelegramBot, scope: VerifiedIntegrationScope, grant: TrustedWorkerGrant) => Promise<T>
): Promise<T> {
  return withCurrentServiceIntegrationAccount("worker",provider,accountKey,audience,action);
}

/** Public Telegram webhook entrypoint: public-route scope and dedicated webhook TAC only. */
export function withCurrentWebhookIntegrationAccount<T>(
  provider: ProviderKind,
  accountKey: string,
  audience: string,
  action: (credential: MailAccount | TelegramBot, scope: VerifiedIntegrationScope, grant: TrustedWorkerGrant) => Promise<T>
): Promise<T> {
  if (provider !== "telegram") throw new Error("Webhook credential access is limited to Telegram");
  return withCurrentServiceIntegrationAccount("webhook",provider,accountKey,audience,action);
}

export interface IntegrationAccountCursor {
  cursorEpoch: string;
  cursorOrder: number;
  cursorValue: Record<string,unknown>;
}

/** Resolve the active account binding, then read its cursor under the same Workspace TAC/RLS. */
export async function readIntegrationAccountCursor(
  scope: VerifiedIntegrationScope,
  provider: ProviderKind,
  accountKey: string,
  cursorKind: string
): Promise<IntegrationAccountCursor | null> {
  const validKind = provider === "imap"
    ? /^imap:[0-9a-f]{64}$/.test(cursorKind)
    : cursorKind === "telegram:updates";
  if (!validKind) throw new Error("Invalid integration account cursor kind");
  const binding = await resolveDbBinding(scope,provider,accountKey);
  if (!binding) return null;
  const pool = await getTransactionPool();
  return executeReadTransaction(pool,trustedContext(scope),scope.tacKeyId,async (client) => {
    const result = await client.query(
      `SELECT cursor_epoch,cursor_order,cursor_value
         FROM app.integration_account_cursors
        WHERE binding_id=$1 AND cursor_kind=$2
        LIMIT 1`,
      [binding.bindingId,cursorKind]
    );
    const row = result.rows[0];
    if (!row) return null;
    const cursorOrder = Number(row.cursor_order);
    if (!Number.isSafeInteger(cursorOrder) || cursorOrder < 0 ||
        typeof row.cursor_epoch !== "string" ||
        !row.cursor_value || typeof row.cursor_value !== "object" || Array.isArray(row.cursor_value)) {
      throw new Error("Stored integration account cursor is invalid");
    }
    return {
      cursorEpoch:row.cursor_epoch,
      cursorOrder,
      cursorValue:row.cursor_value as Record<string,unknown>
    };
  });
}
