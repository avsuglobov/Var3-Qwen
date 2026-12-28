import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { credentialsFileSchema } from "@/lib/integrations/types";
import { readAuthBlock } from "@/lib/server/secrets";
import { POST as loginRoute } from "@/app/api/auth/login/route";

const now = Date.now();
const passSalt = "0123456789abcdef";
const userA = {
  id: "fixture-user-a",
  login: "fixture-a",
  passHash: "a".repeat(64),
  passSalt,
  role: "admin" as const,
  createdAt: now
};
const userB = {
  id: "fixture-user-b",
  login: "fixture-b",
  passHash: "b".repeat(64),
  passSalt,
  role: "admin" as const,
  createdAt: now
};
const apiKey = {
  id: "fixture-key-a",
  name: "Synthetic Tenant A key",
  userId: userA.id,
  keyHash: "c".repeat(64),
  prefix: "aiws_test",
  createdAt: now,
  enabled: true,
  workspaceId: "fixture-workspace-a"
};
const fixture = {
  version: 1 as const,
  credentials: {},
  auth: {
    users: [userA, userB],
    sessions: [],
    fails: [],
    apiKeys: [apiKey],
    audit: []
  }
};

let dataDir: string | undefined;
let previousDataDir: string | undefined;

afterEach(() => {
  if (dataDir) rmSync(dataDir, { recursive: true, force: true });
  dataDir = undefined;
  if (previousDataDir === undefined) delete process.env.AIWS_DATA_DIR;
  else process.env.AIWS_DATA_DIR = previousDataDir;
  previousDataDir = undefined;
});

describe("CredentialsFile auth envelope", () => {
  it("accepts the versioned envelope and rejects legacy flat auth fields", () => {
    expect(credentialsFileSchema.safeParse(fixture).success).toBe(true);
    expect(credentialsFileSchema.safeParse({
      users: [userA, userB],
      sessions: [],
      fails: [],
      apiKeys: [apiKey],
      audit: []
    }).success).toBe(false);
  });


  it("rejects the historical flat fixture through the real login route with a deterministic 400 body", async () => {
    previousDataDir = process.env.AIWS_DATA_DIR;
    dataDir = mkdtempSync(path.join(os.tmpdir(), "aiws-credentials-flat-rejected-"));
    process.env.AIWS_DATA_DIR = dataDir;
    const flatFixture = {
      users: [userA, userB],
      sessions: [],
      fails: [],
      apiKeys: [apiKey],
      audit: []
    };
    writeFileSync(path.join(dataDir, "secrets.json"), JSON.stringify(flatFixture), { mode: 0o600 });

    const response = await loginRoute(new Request("http://localhost/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ login: userA.login, password: "SyntheticPassword123" })
    }));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      code: "validation",
      message: "Вход ещё не настроен — создайте первого администратора"
    });
  });

  it("exposes both synthetic users and API keys through the production readAuthBlock path", () => {
    previousDataDir = process.env.AIWS_DATA_DIR;
    dataDir = mkdtempSync(path.join(os.tmpdir(), "aiws-credentials-envelope-"));
    process.env.AIWS_DATA_DIR = dataDir;
    writeFileSync(path.join(dataDir, "secrets.json"), JSON.stringify(fixture), { mode: 0o600 });

    const auth = readAuthBlock();
    expect(auth?.users.map((user) => user.id)).toEqual([userA.id, userB.id]);
    expect(auth?.apiKeys.map((key) => key.id)).toEqual([apiKey.id]);
  });
});
