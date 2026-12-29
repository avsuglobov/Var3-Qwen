import { createHmac, randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assertPgSafeHarness } from "@/lib/server/storage/pg-safe-harness";
import {
  getTacKeyMetadata,
  getTacKeyringMetadata,
  loadTacKeyring,
  loadTacKeyringFromEnvironment,
  signTacPayload
} from "@/lib/server/tac/keys";

const SECRET_A = randomBytes(32).toString("hex");
const SECRET_B = randomBytes(48).toString("hex");
const KEY_A = "tac-202612-test-1";
const KEY_B = "tac-202612-test-2";

let dir = "";
let file = "";

function writeKeyring(records: unknown, mode = 0o600): void {
  fs.writeFileSync(file, JSON.stringify(records), { mode });
  fs.chmodSync(file, mode);
}

function record(key_id: string, secret: string, max_ttl_seconds = 120) {
  return { key_id, secret, max_ttl_seconds };
}

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "aiws-tac-keyring-"));
  fs.chmodSync(dir, 0o700);
  file = path.join(dir, "tac.keyring.json");
  delete process.env.AIWS_TAC_KEYRING_PATH;
  delete process.env.AIWS_TAC_ENV;
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
  delete process.env.AIWS_TAC_KEYRING_PATH;
  delete process.env.AIWS_TAC_ENV;
});

describe("W-2.1.1c TAC keyring loader", () => {
  it("loads one key into process memory and exposes metadata without secret material", () => {
    writeKeyring([record(KEY_A, SECRET_A)]);
    const metadata = loadTacKeyring(file, "test");
    expect(metadata).toEqual([{ keyId: KEY_A, maxTtlSeconds: 120 }]);
    expect(JSON.stringify(metadata)).not.toContain(SECRET_A);
    expect(getTacKeyringMetadata()).toEqual(metadata);
    expect(getTacKeyMetadata(KEY_A)).toEqual({ keyId: KEY_A, maxTtlSeconds: 120 });
    expect(signTacPayload(KEY_A, "key-access-check")).toBe(
      createHmac("sha256", Buffer.from(SECRET_A, "hex")).update("key-access-check").digest("hex")
    );
  });

  it("rejects a missing keyring and clears previously loaded key material", () => {
    writeKeyring([record(KEY_A, SECRET_A)]);
    loadTacKeyring(file, "test");
    expect(() => loadTacKeyring(path.join(dir, "missing.json"), "test")).toThrow(/fail-closed/);
    expect(getTacKeyringMetadata()).toEqual([]);
    expect(() => getTacKeyMetadata(KEY_A)).toThrow(/unavailable/);
  });

  it("rejects malformed JSON without leaking file contents or key material", () => {
    fs.writeFileSync(file, `{"secret":"${SECRET_A}"`, { mode: 0o600 });
    expect(() => loadTacKeyring(file, "test")).toThrow(/fail-closed/);
    try {
      loadTacKeyring(file, "test");
    } catch (error) {
      expect(String(error)).not.toContain(SECRET_A);
      expect(String(error)).not.toContain(file);
    }
  });

  it("rejects unsafe permissions, wrong owner and non-regular files", () => {
    writeKeyring([record(KEY_A, SECRET_A)], 0o644);
    expect(() => loadTacKeyring(file, "test")).toThrow(/permissions/);

    fs.chmodSync(file, 0o600);
    const realUid = process.getuid?.() ?? 0;
    const uidSpy = vi.spyOn(process, "getuid").mockReturnValue(realUid + 1);
    try {
      expect(() => loadTacKeyring(file, "test")).toThrow(/ownership or permissions/);
    } finally {
      uidSpy.mockRestore();
    }

    fs.unlinkSync(file);
    fs.mkdirSync(file, { mode: 0o700 });
    expect(() => loadTacKeyring(file, "test")).toThrow(/regular file|fail-closed/);
  });

  it("rejects symlinks and files with more than one hard link", () => {
    const target = path.join(dir, "target.json");
    fs.writeFileSync(target, JSON.stringify([record(KEY_A, SECRET_A)]), { mode: 0o600 });
    fs.symlinkSync(target, file);
    expect(() => loadTacKeyring(file, "test")).toThrow(/regular file|fail-closed/);

    fs.unlinkSync(file);
    fs.linkSync(target, file);
    expect(() => loadTacKeyring(file, "test")).toThrow(/regular file|fail-closed/);
  });

  it("rejects key IDs from another environment and invalid month values", () => {
    writeKeyring([record("tac-202612-dev-1", SECRET_A)]);
    expect(() => loadTacKeyring(file, "test")).toThrow(/environment mismatch/);
    writeKeyring([record("tac-202613-test-1", SECRET_A)]);
    expect(() => loadTacKeyring(file, "test")).toThrow(/invalid key identifier/);
  });

  it("rejects duplicate IDs, more than two records and malformed record shapes", () => {
    writeKeyring([record(KEY_A, SECRET_A), record(KEY_A, SECRET_B)]);
    expect(() => loadTacKeyring(file, "test")).toThrow(/duplicate key identifier/);
    writeKeyring([record(KEY_A, SECRET_A), record(KEY_B, SECRET_B), record("tac-202612-test-3", SECRET_A)]);
    expect(() => loadTacKeyring(file, "test")).toThrow(/one or two/);
    writeKeyring([{ ...record(KEY_A, SECRET_A), extra: true }]);
    expect(() => loadTacKeyring(file, "test")).toThrow(/shape is invalid/);
  });

  it("rejects short, oversized, malformed and non-hex key material", () => {
    for (const secret of ["ab".repeat(31), "ab".repeat(513), "gg".repeat(32), "a".repeat(63)]) {
      writeKeyring([record(KEY_A, secret)]);
      expect(() => loadTacKeyring(file, "test")).toThrow(/key material/);
    }
  });

  it("rejects TTL outside the SQL contract and non-integer TTL values", () => {
    for (const ttl of [4, 301, 120.5, "120", null]) {
      writeKeyring([record(KEY_A, SECRET_A, ttl as unknown as number)]);
      expect(() => loadTacKeyring(file, "test")).toThrow(/TTL is invalid/);
    }
  });

  it("supports two independently usable keys during the rotation window", () => {
    writeKeyring([record(KEY_A, SECRET_A), record(KEY_B, SECRET_B, 90)]);
    const metadata = loadTacKeyring(file, "test");
    expect(metadata).toHaveLength(2);
    expect(getTacKeyMetadata(KEY_A)).toEqual({ keyId: KEY_A, maxTtlSeconds: 120 });
    expect(getTacKeyMetadata(KEY_B)).toEqual({ keyId: KEY_B, maxTtlSeconds: 90 });
  });

  it("signs payload with HMAC-SHA256 and does not expose key material in the result", () => {
    writeKeyring([record(KEY_A, SECRET_A)]);
    loadTacKeyring(file, "test");
    const payload = "tac-payload-test";
    const expected = createHmac("sha256", Buffer.from(SECRET_A, "hex")).update(payload).digest("hex");
    const signature = signTacPayload(KEY_A, payload);
    expect(signature).toBe(expected);
    expect(signature).not.toContain(SECRET_A);
  });

  it("fails closed when startup configuration is absent or invalid", () => {
    expect(() => loadTacKeyringFromEnvironment()).toThrow(/fail-closed/);
    process.env.AIWS_TAC_KEYRING_PATH = file;
    process.env.AIWS_TAC_ENV = "test";
    writeKeyring([record(KEY_A, SECRET_A)]);
    expect(loadTacKeyringFromEnvironment()).toHaveLength(1);
    process.env.AIWS_TAC_ENV = "production";
    expect(() => loadTacKeyringFromEnvironment()).toThrow(/environment mismatch/);
    expect(getTacKeyringMetadata()).toEqual([]);
  });

  it("rejects oversized files before parsing", () => {
    fs.writeFileSync(file, Buffer.alloc(64 * 1024 + 1, 0x41), { mode: 0o600 });
    expect(() => loadTacKeyring(file, "test")).toThrow(/size is invalid/);
  });
});


describe("W-2.1.1c PostgreSQL HMAC byte-parity", () => {
  const databaseUrl = process.env.TEST_DATABASE_URL ?? "";
  if (process.env.AIWS_PG_LIVE_REQUIRED === "1" && !databaseUrl) {
    throw new Error("AIWS_PG_LIVE_REQUIRED=1, but TEST_DATABASE_URL is missing");
  }

  it.skipIf(!databaseUrl)("matches PostgreSQL pgcrypto for the fn_actor_establish canonical UTF-8 payload", async () => {
    const { Pool } = await import("pg");
    const pool = new Pool({ connectionString: databaseUrl, max: 1 });
    try {
      await assertPgSafeHarness(pool, databaseUrl, "tac-keys", "runtime");
      const extension = await pool.query("SELECT 1 FROM pg_extension WHERE extname = 'pgcrypto'");
      expect(extension.rowCount).toBe(1);
      writeKeyring([record(KEY_A, SECRET_A)]);
      loadTacKeyring(file, "test");

      // Keep this field order and epoch flooring byte-for-byte aligned with
      // app.fn_actor_establish in TC-0108-security-layer.sql.
      const keyId = KEY_A;
      const nonce = "w2-1-1c-parity-nonce-0001";
      const expiresEpoch = 1797782400;
      const actor = "11111111-1111-4111-8111-111111111111";
      const tenant = "22222222-2222-4222-8222-222222222222";
      const workspace = "33333333-3333-4333-8333-333333333333";
      const scope = "workspace";
      const canonical = [
        keyId,
        nonce,
        String(Math.floor(expiresEpoch)),
        actor,
        tenant,
        workspace,
        scope
      ].join("|");

      const nodeSignature = signTacPayload(KEY_A, canonical);
      const sql = await pool.query<{ signature: string }>(
        "SELECT encode(public.hmac(convert_to($1, 'UTF8'), decode($2, 'hex'), 'sha256'), 'hex') AS signature",
        [canonical, SECRET_A]
      );
      expect(sql.rows[0]?.signature).toBe(nodeSignature);
    } finally {
      await pool.end();
    }
  });
});
