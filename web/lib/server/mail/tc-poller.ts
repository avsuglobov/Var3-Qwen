import { MAX_MAIL_BODY } from "@/lib/schemas";
import type { MailAccount } from "@/lib/integrations/types";
import { readMailBlock, writeMailBlock } from "@/lib/server/secrets";
import { getServerStore } from "@/lib/server/store";
import { resolveRouting } from "@/lib/server/routing";
import { emailFetchIncoming } from "@/lib/server/mail/channel";
import { getTransactionPool } from "@/lib/server/tx/pool";
import {
  executeAdvanceIntegrationAccountCursorCommand,
  executeInboundMailCommand
} from "@/lib/server/tx/commands/inbound";
import {
  readIntegrationAccountCursor,
  withCurrentWorkerIntegrationAccount
} from "@/lib/server/tx/postgres-integration-secret-repository";
import { imapAccountCursorKind } from "@/lib/server/tx/integration-account-cursor";
import type { MailPollResult } from "@/lib/server/mail/ingest";

function senderAddress(value: string): string {
  const match = /<([^>]+)>/.exec(value);
  return (match ? match[1] : value).trim().toLowerCase();
}

/**
 * TC-native IMAP poller. It is intentionally opt-in and does not fall back to
 * legacy persistence. Message bytes and their app.blobs links are committed in
 * the same TX-2 as the Inbox, domain projection, audit, Outbox and cursor.
 */
export async function mailPollTickTc(
  deps: { socketFactory?: Parameters<typeof emailFetchIncoming>[3] } = {}
): Promise<MailPollResult> {
  const block = readMailBlock();
  const result: MailPollResult = {
    accounts: block?.accounts.length ?? 0, fetched: 0, leadsCreated: 0, errors: {}
  };
  if (!block || block.accounts.length === 0) return result;

  const pool = await getTransactionPool();
  const store = getServerStore().api;
  const [funnels, agents] = await Promise.all([
    store.reference.funnels(), store.agents.list()
  ]);
  const funnelId = funnels.find((item) => item.id === "fn-sales")?.id ?? funnels[0]?.id;
  const stageId = funnels.find((item) => item.id === funnelId)?.stages[0];
  if (!funnelId || !stageId || agents.length === 0) {
    throw new Error("TC IMAP poller requires an existing funnel, stage and source agent");
  }

  const lastError = { ...block.lastError };
  const lastOkAt = { ...block.lastOkAt };
  const now = Date.now();

  for (const account of block.accounts) {
    let accountError: string | null = null;
    for (const folder of account.folders) {
      try {
        await withCurrentWorkerIntegrationAccount(
          "imap", account.id, "imap-poller",
          async (credential, scope, grant) => {
            const mailAccount = credential as MailAccount;
            const cursorKind = imapAccountCursorKind(folder);
            const cursor = await readIntegrationAccountCursor(scope, "imap", account.id, cursorKind);
            const incoming = await emailFetchIncoming(
              mailAccount, folder, cursor?.cursorOrder ?? null, deps.socketFactory,
              cursor?.cursorEpoch ?? null
            );
            if (!incoming.cursorEpoch) {
              throw new Error("IMAP server omitted UIDVALIDITY; TC cursor cannot be advanced safely");
            }
            if (!cursor || incoming.cursorReset) {
              const initialized = await executeAdvanceIntegrationAccountCursorCommand(
                pool, grant, grant.tacKeyId, {
                  provider: "imap", accountId: account.id, cursorKind,
                  cursorEpoch: incoming.cursorEpoch, cursorOrder: incoming.cursor ?? 0,
                  cursorValue: {
                    folder, uidValidity: incoming.cursorEpoch, uid: incoming.cursor ?? 0
                  },
                  resetEpoch: incoming.cursorReset
                }
              );
              if (initialized.kind !== "committed" && initialized.kind !== "replay") {
                throw new Error("TC IMAP cursor initialization did not commit");
              }
              return;
            }

            for (const message of incoming.messages) {
              const uid = Number(message.meta.uid);
              if (!Number.isSafeInteger(uid) || uid < 1) throw new Error("IMAP message has an invalid UID");
              const fromAddress = senderAddress(message.from);
              const ownAddress = block.accounts.some((item) =>
                item.user.toLowerCase() === fromAddress || item.from.toLowerCase() === fromAddress
              );
              const messageId = message.externalId?.trim() || `uid:${incoming.cursorEpoch}:${folder}:${uid}`;
              const cursorValue = {
                folder, uidValidity: incoming.cursorEpoch, uid, messageId
              };
              if (ownAddress) {
                const skipped = await executeAdvanceIntegrationAccountCursorCommand(
                  pool, grant, grant.tacKeyId, {
                    provider: "imap", accountId: account.id, cursorKind,
                    cursorEpoch: incoming.cursorEpoch, cursorOrder: uid, cursorValue
                  }
                );
                if (skipped.kind !== "committed" && skipped.kind !== "replay") {
                  throw new Error("TC IMAP own-address cursor advance did not commit");
                }
                continue;
              }

              const routed = resolveRouting({
                channel: "email",
                text: `${message.subject ?? ""}\n${message.text ?? ""}`,
                meta: { accountId: account.id, fromAddress }
              }, agents);
              if (!routed.agentId) throw new Error("TC IMAP message has no resolvable source agent");
              const body = (message.text ?? "").trim();
              const command = await executeInboundMailCommand(pool, grant, grant.tacKeyId, {
                accountId: account.id,
                folder,
                uidValidity: incoming.cursorEpoch,
                uid,
                messageId,
                fromAddress,
                fromName: message.fromName,
                toAddress: String(message.meta.to ?? ""),
                subject: message.subject,
                body: body.length > MAX_MAIL_BODY ? body.slice(0, MAX_MAIL_BODY) : body || null,
                receivedAt: new Date(message.date).toISOString(),
                ...(message.attachments.length ? { attachments: message.attachments.map((item) => {
                  const size = item.size ?? item.bytes.length;
                  if (!Number.isSafeInteger(size) || size < 1) throw new Error("IMAP attachment has no valid size metadata");
                  return { name: item.filename, size, mime: item.contentType, ...(item.bytes.length ? { bytes: item.bytes } : {}) };
                }) } : {}),
                legacyProjection: {
                  sourceAgentId: routed.agentId,
                  stageId,
                  funnelId,
                  contactName: message.fromName?.trim() || fromAddress
                }
              });
              if (command.kind === "committed") {
                if (!command.result.duplicate) result.fetched += 1;
                if (command.result.leadCreated) result.leadsCreated += 1;
              } else if (command.kind !== "replay") {
                throw new Error("TC IMAP inbound command did not commit: " + command.kind);
              }
            }
          }
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : "unknown error";
        accountError = `${folder}: ${message.slice(0, 200)}`;
        console.warn(`[mail-tc] ${account.user}/${folder}: ${message.slice(0, 200)}`);
      }
    }
    if (accountError) {
      result.errors[account.user] = accountError;
      lastError[account.id] = { message: accountError, at: now };
    } else {
      delete lastError[account.id];
      lastOkAt[account.id] = now;
    }
  }

  // Persist health metadata only. TC cursor state is never mirrored into the legacy secrets file.
  writeMailBlock({ ...block, lastError, lastOkAt });
  return result;
}
