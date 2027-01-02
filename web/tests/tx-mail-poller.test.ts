import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  readMailBlock: vi.fn(),
  writeMailBlock: vi.fn(),
  getServerStore: vi.fn(),
  resolveRouting: vi.fn(),
  emailFetchIncoming: vi.fn(),
  getTransactionPool: vi.fn(),
  readIntegrationAccountCursor: vi.fn(),
  withCurrentWorkerIntegrationAccount: vi.fn(),
  executeAdvanceIntegrationAccountCursorCommand: vi.fn(),
  executeInboundMailCommand: vi.fn()
}));

vi.mock("@/lib/server/secrets", () => ({
  readMailBlock: mocks.readMailBlock,
  writeMailBlock: mocks.writeMailBlock
}));
vi.mock("@/lib/server/store", () => ({ getServerStore: mocks.getServerStore }));
vi.mock("@/lib/server/routing", () => ({ resolveRouting: mocks.resolveRouting }));
vi.mock("@/lib/server/mail/channel", () => ({ emailFetchIncoming: mocks.emailFetchIncoming }));
vi.mock("@/lib/server/tx/pool", () => ({ getTransactionPool: mocks.getTransactionPool }));
vi.mock("@/lib/server/tx/postgres-integration-secret-repository", () => ({
  readIntegrationAccountCursor: mocks.readIntegrationAccountCursor,
  withCurrentWorkerIntegrationAccount: mocks.withCurrentWorkerIntegrationAccount
}));
vi.mock("@/lib/server/tx/commands/inbound", () => ({
  executeAdvanceIntegrationAccountCursorCommand: mocks.executeAdvanceIntegrationAccountCursorCommand,
  executeInboundMailCommand: mocks.executeInboundMailCommand
}));

import { mailPollTickTc } from "@/lib/server/mail/tc-poller";

const account = {
  id: "mail-sales", name: "Sales", user: "sales@example.test", from: "sales@example.test",
  folders: ["INBOX"], imapHost: "imap.example.test", imapPort: 993, imapSecure: true,
  smtpHost: "smtp.example.test", smtpPort: 465, smtpSecure: true,
  pass: "must-not-be-read-by-poller"
};
const credential = { ...account };
const scope = {
  tenantId: "11111111-1111-4111-8111-111111111111",
  workspaceId: "22222222-2222-4222-8222-222222222222",
  sourceTenantId: "11111111-1111-4111-8111-111111111111",
  sourceWorkspaceId: "workspace-a", generationEpoch: 1,
  actorId: "33333333-3333-4333-8333-333333333333", principal: "worker" as const,
  tacKeyId: "tac-202701-test-2002"
};
const grant = {
  principalId: scope.actorId, tenantId: scope.tenantId, workspaceId: scope.workspaceId,
  principalType: "worker" as const, tacKeyId: scope.tacKeyId,
  sourceTenantId: scope.sourceTenantId, sourceWorkspaceId: scope.sourceWorkspaceId,
  sourceGenerationEpoch: 1
};
const message = {
  externalId: "<m-1@example.test>", from: "customer@example.test", fromName: "Customer",
  subject: "Hello", date: Date.parse("2027-01-02T10:00:00.000Z"), text: "Need help",
  attachments: [], meta: { uid: 10, to: "sales@example.test" }
};

function block() {
  return { accounts: [account], pollIntervalSec: 120, lastError: {}, lastOkAt: {} };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.readMailBlock.mockReturnValue(block());
  mocks.writeMailBlock.mockImplementation(() => undefined);
  mocks.getServerStore.mockReturnValue({
    api: {
      reference: { funnels: vi.fn(async () => [{ id: "fn-sales", stages: ["new"] }]) },
      agents: { list: vi.fn(async () => [{ id: "agent-sales" }]) }
    }
  });
  mocks.resolveRouting.mockReturnValue({ agentId: "agent-sales" });
  mocks.getTransactionPool.mockResolvedValue({});
  mocks.withCurrentWorkerIntegrationAccount.mockImplementation(async (
    _provider: string, _accountKey: string, _audience: string,
    action: (credential: unknown, scope: unknown, grant: unknown) => Promise<unknown>
  ) => action(credential, scope, grant));
  mocks.executeAdvanceIntegrationAccountCursorCommand.mockResolvedValue({ kind: "committed" });
  mocks.executeInboundMailCommand.mockResolvedValue({
    kind: "committed", result: { duplicate: false, leadCreated: true }
  });
});

describe("TC-native IMAP poller", () => {
  it("initializes a durable cursor on the first poll without importing mailbox history", async () => {
    mocks.readIntegrationAccountCursor.mockResolvedValue(null);
    mocks.emailFetchIncoming.mockResolvedValue({
      messages: [], cursor: 42, cursorEpoch: "77", cursorReset: false
    });

    const result = await mailPollTickTc();

    expect(result).toMatchObject({ accounts: 1, fetched: 0, leadsCreated: 0, errors: {} });
    expect(mocks.executeAdvanceIntegrationAccountCursorCommand).toHaveBeenCalledWith(
      {}, grant, grant.tacKeyId, expect.objectContaining({
        provider: "imap", accountId: "mail-sales", cursorEpoch: "77",
        cursorOrder: 42, resetEpoch: false
      })
    );
    expect(mocks.executeInboundMailCommand).not.toHaveBeenCalled();
  });

  it("commits text mail through TC and carries the current UIDVALIDITY into the command", async () => {
    mocks.readIntegrationAccountCursor.mockResolvedValue({
      cursorEpoch: "77", cursorOrder: 9, cursorValue: { uid: 9 }
    });
    mocks.emailFetchIncoming.mockResolvedValue({
      messages: [message], cursor: 10, cursorEpoch: "77", cursorReset: false
    });

    const result = await mailPollTickTc();

    expect(result).toMatchObject({ fetched: 1, leadsCreated: 1, errors: {} });
    expect(mocks.executeInboundMailCommand).toHaveBeenCalledWith(
      {}, grant, grant.tacKeyId, expect.objectContaining({
        accountId: "mail-sales", folder: "INBOX", uidValidity: "77", uid: 10,
        messageId: "<m-1@example.test>", fromAddress: "customer@example.test",
        legacyProjection: expect.objectContaining({ sourceAgentId: "agent-sales", stageId: "new", funnelId: "fn-sales" })
      })
    );
  });

  it("passes IMAP attachment bytes to atomic TC blob persistence", async () => {
    mocks.readIntegrationAccountCursor.mockResolvedValue({
      cursorEpoch: "77", cursorOrder: 9, cursorValue: { uid: 9 }
    });
    mocks.emailFetchIncoming.mockResolvedValue({
      messages: [{ ...message, attachments: [{ filename: "quote.pdf", contentType: "application/pdf", bytes: Buffer.from("pdf") }] }],
      cursor: 10, cursorEpoch: "77", cursorReset: false
    });

    const result = await mailPollTickTc();

    expect(result.errors).toEqual({});
    expect(mocks.executeInboundMailCommand).toHaveBeenCalledWith(
      {}, grant, grant.tacKeyId, expect.objectContaining({
        attachments: [expect.objectContaining({ name: "quote.pdf", size: 3, bytes: Buffer.from("pdf") })]
      })
    );
    expect(mocks.executeAdvanceIntegrationAccountCursorCommand).not.toHaveBeenCalled();
  });


  it("does not advance the cursor when an attachment has no usable size", async () => {
    mocks.readIntegrationAccountCursor.mockResolvedValue({
      cursorEpoch: "77", cursorOrder: 9, cursorValue: { uid: 9 }
    });
    mocks.emailFetchIncoming.mockResolvedValue({
      messages: [{ ...message, attachments: [{ filename: "unknown.bin", contentType: null, bytes: Buffer.alloc(0) }] }],
      cursor: 10, cursorEpoch: "77", cursorReset: false
    });

    const result = await mailPollTickTc();

    expect(result.errors["sales@example.test"]).toContain("no valid size metadata");
    expect(mocks.executeInboundMailCommand).not.toHaveBeenCalled();
    expect(mocks.executeAdvanceIntegrationAccountCursorCommand).not.toHaveBeenCalled();
  });

  it("resets the TC cursor only after the IMAP adapter reports a UIDVALIDITY change", async () => {
    mocks.readIntegrationAccountCursor.mockResolvedValue({
      cursorEpoch: "77", cursorOrder: 100, cursorValue: { uid: 100 }
    });
    mocks.emailFetchIncoming.mockResolvedValue({
      messages: [], cursor: 4, cursorEpoch: "88", cursorReset: true
    });

    await mailPollTickTc();

    expect(mocks.executeAdvanceIntegrationAccountCursorCommand).toHaveBeenCalledWith(
      {}, grant, grant.tacKeyId, expect.objectContaining({
        cursorEpoch: "88", cursorOrder: 4, resetEpoch: true
      })
    );
  });

  it("skips the account's own address while advancing its provider cursor", async () => {
    mocks.readIntegrationAccountCursor.mockResolvedValue({
      cursorEpoch: "77", cursorOrder: 9, cursorValue: { uid: 9 }
    });
    mocks.emailFetchIncoming.mockResolvedValue({
      messages: [{ ...message, from: "sales@example.test" }],
      cursor: 10, cursorEpoch: "77", cursorReset: false
    });

    const result = await mailPollTickTc();

    expect(result.fetched).toBe(0);
    expect(mocks.executeInboundMailCommand).not.toHaveBeenCalled();
    expect(mocks.executeAdvanceIntegrationAccountCursorCommand).toHaveBeenCalledWith(
      {}, grant, grant.tacKeyId, expect.objectContaining({ cursorOrder: 10 })
    );
  });
});
