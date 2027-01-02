import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { MailAccount, TelegramBot } from "@/lib/integrations/types";
import {
  writeWorkspaceCredentialsForVault,
  writeWorkspaceSecretReferenceBinding
} from "@/lib/server/secrets";
import { WorkspaceFileIntegrationVaultHandleProvider } from "@/lib/server/tx/workspace-file-vault";
import type { ResolvedIntegrationSecret } from "@/lib/server/tx/integration-secret-resolver";

const workspaceId = "workspace-vault-test";
const tenantId = "11111111-1111-4111-8111-111111111111";
const tcWorkspaceId = "22222222-2222-4222-8222-222222222222";
const bindingId = "33333333-3333-4333-8333-333333333333";
const mailRef = "44444444-4444-4444-8444-444444444444";
const telegramRef = "55555555-5555-4555-8555-555555555555";

const mailAccount: MailAccount = {
  id:"mail-sales",name:"Sales mailbox",
  imapHost:"imap.example.test",imapPort:993,imapSecure:true,
  smtpHost:"smtp.example.test",smtpPort:465,smtpSecure:true,
  user:"sales@example.test",pass:"mail-password-never-returned",
  from:"sales@example.test",folders:["INBOX"]
};
const telegramBot: TelegramBot = {
  id:"bot-sales",name:"Sales bot",token:"1234567890:telegram-token-never-returned"
};

let dataDir = "";
let previousEnv: Record<string,string|undefined> = {};

function resolved(handle: {
  value:string;expiresAt:string;keyVersion:number;bindingGeneration:number;audience:string;
}): ResolvedIntegrationSecret {
  return {
    bindingId,bindingGeneration:handle.bindingGeneration,
    handle:handle.value,expiresAt:handle.expiresAt,
    keyVersion:handle.keyVersion,audience:handle.audience
  };
}

beforeEach(() => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(),"aiws-workspace-vault-"));
  for (const key of ["AIWS_DATA_DIR","AIWS_MASTER_KEY","AIWS_REQUIRE_MASTER_KEY"]) {
    previousEnv[key] = process.env[key];
  }
  process.env.AIWS_DATA_DIR = dataDir;
  process.env.AIWS_MASTER_KEY = Buffer.alloc(32,0x42).toString("base64");
  process.env.AIWS_REQUIRE_MASTER_KEY = "1";
  writeWorkspaceCredentialsForVault(workspaceId,{
    version:1,credentials:{},
    mail:{accounts:[mailAccount],pollIntervalSec:120},
    telegram:{bots:[telegramBot],pollIntervalSec:10,transport:"long-polling"}
  });
  writeWorkspaceSecretReferenceBinding({
    workspaceId,provider:"imap",accountId:mailAccount.id,
    secretReferenceId:mailRef,keyVersion:1
  });
  writeWorkspaceSecretReferenceBinding({
    workspaceId,provider:"telegram",accountId:telegramBot.id,
    secretReferenceId:telegramRef,keyVersion:1
  });
});

afterEach(() => {
  for (const [key,value] of Object.entries(previousEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  fs.rmSync(dataDir,{recursive:true,force:true});
});

describe("Workspace encrypted-file vault handles", () => {
  it("issues opaque one-shot IMAP and Telegram handles and fences each use against DB revocation", async () => {
    const vault = new WorkspaceFileIntegrationVaultHandleProvider();
    const assertCurrent = vi.fn(async () => undefined);
    const imapHandle = await vault.issueHandle({
      sourceWorkspaceId:workspaceId,accountKey:"mail-sales",assertCurrent,
      secretReferenceId:mailRef,tenantId,workspaceId:tcWorkspaceId,
      bindingId,bindingGeneration:1,keyVersion:1,provider:"imap",audience:"imap-worker"
    });
    expect(vault.activeHandleCount).toBe(1);
    expect(imapHandle.value).not.toContain(mailAccount.pass);
    expect(imapHandle.value).not.toContain(telegramBot.token);
    expect(await vault.withImapAccount(resolved(imapHandle),async (account) => account.user))
      .toBe(mailAccount.user);
    expect(assertCurrent).toHaveBeenCalledTimes(2);
    expect(vault.activeHandleCount).toBe(0);
    await expect(vault.withImapAccount(resolved(imapHandle),async () => "replayed"))
      .rejects.toThrow(/absent, expired, mismatched or already consumed/);

    const telegramAssertCurrent = vi.fn(async () => undefined);
    const botHandle = await vault.issueHandle({
      sourceWorkspaceId:workspaceId,accountKey:"bot-sales",assertCurrent:telegramAssertCurrent,
      secretReferenceId:telegramRef,tenantId,workspaceId:tcWorkspaceId,
      bindingId,bindingGeneration:1,keyVersion:1,provider:"telegram",audience:"telegram-poller"
    });
    expect(vault.activeHandleCount).toBe(1);
    expect(botHandle.value).not.toContain(telegramBot.token);
    expect(await vault.withTelegramBot(resolved(botHandle),async (bot) => bot.id))
      .toBe(telegramBot.id);
    expect(telegramAssertCurrent).toHaveBeenCalledTimes(2);
  });

  it("rejects cross-provider, wrong-version, rotated and absent Workspace references", async () => {
    const vault = new WorkspaceFileIntegrationVaultHandleProvider();
    const common = {
      sourceWorkspaceId:workspaceId,accountKey:"mail-sales",assertCurrent:async () => undefined,
      tenantId,workspaceId:tcWorkspaceId,bindingId,bindingGeneration:1,audience:"imap-worker"
    };
    await expect(vault.issueHandle({
      ...common,secretReferenceId:telegramRef,keyVersion:1,provider:"imap"
    })).rejects.toThrow(/absent, rotated or bound to another provider/);
    await expect(vault.issueHandle({
      ...common,secretReferenceId:mailRef,keyVersion:2,provider:"imap"
    })).rejects.toThrow(/absent, rotated or bound to another provider/);

    const rotatedRef = "66666666-6666-4666-8666-666666666666";
    writeWorkspaceSecretReferenceBinding({
      workspaceId,provider:"imap",accountId:mailAccount.id,
      secretReferenceId:rotatedRef,keyVersion:2
    });
    await expect(vault.issueHandle({
      ...common,secretReferenceId:mailRef,keyVersion:1,provider:"imap"
    })).rejects.toThrow(/absent, rotated or bound to another provider/);
    await expect(vault.issueHandle({
      ...common,sourceWorkspaceId:"workspace-other",secretReferenceId:rotatedRef,
      keyVersion:2,provider:"imap"
    })).rejects.toThrow(/absent, rotated or bound to another provider/);
  });

  it("rejects use after revocation, wrong audience and mismatched binding generation", async () => {
    const vault = new WorkspaceFileIntegrationVaultHandleProvider();
    const assertCurrent = vi.fn(async () => undefined);
    const handle = await vault.issueHandle({
      sourceWorkspaceId:workspaceId,accountKey:"mail-sales",assertCurrent,
      secretReferenceId:mailRef,tenantId,workspaceId:tcWorkspaceId,
      bindingId,bindingGeneration:3,keyVersion:1,provider:"imap",audience:"imap-worker"
    });
    const stale = {...resolved(handle),bindingGeneration:2};
    await expect(vault.withImapAccount(stale,async () => "must not run"))
      .rejects.toThrow(/absent, expired, mismatched or already consumed/);

    const revokedHandle = await vault.issueHandle({
      sourceWorkspaceId:workspaceId,accountKey:"mail-sales",assertCurrent:async () => undefined,
      secretReferenceId:mailRef,tenantId,workspaceId:tcWorkspaceId,
      bindingId,bindingGeneration:3,keyVersion:1,provider:"imap",audience:"imap-worker"
    });
    const revoked = new WorkspaceFileIntegrationVaultHandleProvider();
    // A provider handle cannot be transferred between instances/processes.
    await expect(revoked.withImapAccount(resolved(revokedHandle),async () => "must not run"))
      .rejects.toThrow(/absent, expired, mismatched or already consumed/);

    const useTimeRevocation = await vault.issueHandle({
      sourceWorkspaceId:workspaceId,accountKey:"mail-sales",
      assertCurrent:(() => { let calls=0; return async () => {
        calls += 1; if (calls > 1) throw new Error("binding revoked");
      }; })(),
      secretReferenceId:mailRef,tenantId,workspaceId:tcWorkspaceId,
      bindingId,bindingGeneration:3,keyVersion:1,provider:"imap",audience:"imap-worker"
    });
    await expect(vault.withImapAccount(resolved(useTimeRevocation),async () => "must not run"))
      .rejects.toThrow("binding revoked");

    const wrongAudience = await vault.issueHandle({
      sourceWorkspaceId:workspaceId,accountKey:"mail-sales",assertCurrent:async () => undefined,
      secretReferenceId:mailRef,tenantId,workspaceId:tcWorkspaceId,
      bindingId,bindingGeneration:3,keyVersion:1,provider:"imap",audience:"imap-worker"
    });
    await expect(vault.withImapAccount(
      {...resolved(wrongAudience),audience:"different-audience"},async () => "must not run"
    )).rejects.toThrow(/absent, expired, mismatched or already consumed/);
  });
});
