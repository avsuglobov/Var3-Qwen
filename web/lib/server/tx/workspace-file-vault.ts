import { randomUUID } from "node:crypto";
import { readWorkspaceSecretForReference } from "../secrets";
import type { MailAccount, TelegramBot } from "@/lib/integrations/types";
import type { ProviderKind, ResolvedIntegrationSecret, SecretHandle } from "./integration-secret-resolver";
import type { ConsumableIntegrationVaultHandleProvider } from "./postgres-integration-secret-repository";

interface StoredHandle {
  provider: ProviderKind;
  tenantId: string;
  workspaceId: string;
  bindingId: string;
  bindingGeneration: number;
  keyVersion: number;
  audience: string;
  expiresAt: number;
  assertCurrent: () => Promise<void>;
  secret: MailAccount | TelegramBot;
}

/**
 * Concrete adapter over the existing AES-256-GCM encrypted per-Workspace secrets files.
 * Secret-reference IDs/key versions are metadata in that encrypted file; credentials are
 * read only into this process, kept for at most 30 seconds, and exposed only inside a
 * one-shot provider callback. Handles are process-local and cannot be replayed elsewhere.
 * The DB assertion callback is retained with each handle and re-run immediately before use.
 */
export class WorkspaceFileIntegrationVaultHandleProvider implements ConsumableIntegrationVaultHandleProvider {
  private readonly handles = new Map<string,StoredHandle>();
  private readonly ttlMs = 30_000;

  async issueHandle(input: {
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
  }): Promise<SecretHandle> {
    this.pruneExpired();
    await input.assertCurrent();
    // The secret-reference metadata must name the same account key as the TC binding.
    const secret = readWorkspaceSecretForReference(
      input.sourceWorkspaceId,input.secretReferenceId,input.provider,input.keyVersion,input.accountKey
    );
    const value = randomUUID();
    const expiresAt = Date.now()+this.ttlMs;
    this.handles.set(value,{
      provider:input.provider,
      tenantId:input.tenantId,
      workspaceId:input.workspaceId,
      bindingId:input.bindingId,
      bindingGeneration:input.bindingGeneration,
      keyVersion:input.keyVersion,
      audience:input.audience,
      expiresAt,
      assertCurrent:input.assertCurrent,
      secret
    });
    return {
      value,
      expiresAt:new Date(expiresAt).toISOString(),
      keyVersion:input.keyVersion,
      bindingGeneration:input.bindingGeneration,
      audience:input.audience
    };
  }

  async withImapAccount<T>(
    handle: ResolvedIntegrationSecret,
    action: (account: MailAccount) => Promise<T>
  ): Promise<T> {
    return this.withSecret("imap",handle,action);
  }

  async withTelegramBot<T>(
    handle: ResolvedIntegrationSecret,
    action: (bot: TelegramBot) => Promise<T>
  ): Promise<T> {
    return this.withSecret("telegram",handle,action);
  }

  /** Number of live opaque handles; no credential or reference data is exposed. */
  get activeHandleCount(): number {
    this.pruneExpired();
    return this.handles.size;
  }

  /** For tests and controlled process shutdown; it never exposes stored credential values. */
  revokeAllHandles(): void {
    this.handles.clear();
  }

  private async withSecret<T,TSecret extends MailAccount | TelegramBot>(
    provider: ProviderKind,
    handle: ResolvedIntegrationSecret,
    action: (secret: TSecret) => Promise<T>
  ): Promise<T> {
    this.pruneExpired();
    const entry = this.handles.get(handle.handle);
    if (!entry || entry.provider !== provider ||
        entry.bindingId !== handle.bindingId ||
        entry.bindingGeneration !== handle.bindingGeneration ||
        entry.keyVersion !== handle.keyVersion ||
        entry.audience !== handle.audience ||
        entry.expiresAt !== Date.parse(handle.expiresAt) ||
        entry.expiresAt <= Date.now()) {
      this.handles.delete(handle.handle);
      throw new Error("Vault handle is absent, expired, mismatched or already consumed");
    }
    // Consume before executing the action: concurrent/re-entrant calls cannot reuse it.
    this.handles.delete(handle.handle);
    await entry.assertCurrent();
    return action(entry.secret as TSecret);
  }

  private pruneExpired(): void {
    const now = Date.now();
    for (const [id,entry] of this.handles) {
      if (entry.expiresAt <= now) this.handles.delete(id);
    }
  }
}

let singleton: WorkspaceFileIntegrationVaultHandleProvider | null = null;

/** One process-local handle store; issue and consume must happen in the same server process. */
export function getWorkspaceFileIntegrationVaultHandleProvider(): WorkspaceFileIntegrationVaultHandleProvider {
  singleton ??= new WorkspaceFileIntegrationVaultHandleProvider();
  return singleton;
}
