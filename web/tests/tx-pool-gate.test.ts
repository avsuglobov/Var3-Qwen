import { afterEach, describe, expect, it } from "vitest";
import { getTransactionPool } from "@/lib/server/tx/pool";

const previousEnabled = process.env.AIWS_TXCORE_RUNTIME_ENABLED;
const previousDsn = process.env.AIWS_TXCORE_DATABASE_URL;

afterEach(() => {
  if (previousEnabled === undefined) delete process.env.AIWS_TXCORE_RUNTIME_ENABLED;
  else process.env.AIWS_TXCORE_RUNTIME_ENABLED = previousEnabled;
  if (previousDsn === undefined) delete process.env.AIWS_TXCORE_DATABASE_URL;
  else process.env.AIWS_TXCORE_DATABASE_URL = previousDsn;
});

describe("dedicated Transaction Core pool gate", () => {
  it("does not construct or connect a pool while runtime is disabled", async () => {
    process.env.AIWS_TXCORE_RUNTIME_ENABLED = "false";
    delete process.env.AIWS_TXCORE_DATABASE_URL;
    await expect(getTransactionPool()).rejects.toThrow("runtime is disabled");
  });

  it("fails closed when the dedicated app-role DSN is missing", async () => {
    process.env.AIWS_TXCORE_RUNTIME_ENABLED = "true";
    delete process.env.AIWS_TXCORE_DATABASE_URL;
    await expect(getTransactionPool()).rejects.toThrow("AIWS_TXCORE_DATABASE_URL is required");
  });
});
