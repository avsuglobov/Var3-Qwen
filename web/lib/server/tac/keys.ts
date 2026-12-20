import { createHmac } from "node:crypto";
import { constants, openSync, closeSync, fstatSync, lstatSync, readFileSync } from "node:fs";
import path from "node:path";

const MAX_KEYRING_BYTES = 64 * 1024;
const MIN_SECRET_BYTES = 32;
const MAX_SECRET_BYTES = 512;
const MIN_TTL_SECONDS = 5;
const MAX_TTL_SECONDS = 300;
const KEY_ID_RE = /^tac-(20\\d{4})-(dev|test|staging|production)-(\\d{1,4})$/;
const ALLOWED_ENVS = new Set(["dev", "test", "staging", "production"]);

export type TacEnvironment = "dev" | "test" | "staging" | "production";
export interface TacKeyMetadata {
  keyId: string;
  maxTtlSeconds: number;
}
interface TacKey {
  secret: Buffer;
  maxTtlSeconds: number;
}
interface KeyringRecord {
  key_id: string;
  secret: string;
  max_ttl_seconds: number;
}

let keyring = new Map<string, TacKey>();

function fail(reason: string): never {
  // Error text is deliberately limited to policy reasons; never include file content or secret data.
  throw new Error(`TAC keyring rejected: ${reason} (fail-closed)`);
}

function validateKeyId(value: unknown, expectedEnv: TacEnvironment): string {
  if (typeof value !== "string" || value.length > 64) fail("invalid key identifier");
  const match = KEY_ID_RE.exec(value);
  if (!match || Number(match[1].slice(4)) < 1 || Number(match[1].slice(4)) > 12) {
    fail("invalid key identifier");
  }
  if (match[2] !== expectedEnv) fail("keyring environment mismatch");
  return value;
}

function clearKeyring(): void {
  for (const entry of keyring.values()) entry.secret.fill(0);
  keyring.clear();
}

/**
 * Load the complete deployment keyring atomically into process memory.
 * The file must be a regular, single-link, owner-only 0600 file owned by this process.
 */
export function loadTacKeyring(filePath: string, expectedEnv: TacEnvironment): readonly TacKeyMetadata[] {
  clearKeyring();

  if (!ALLOWED_ENVS.has(expectedEnv)) fail("runtime environment is not configured");
  if (!path.isAbsolute(filePath)) fail("keyring path must be absolute");
  if (typeof constants.O_NOFOLLOW !== "number") fail("platform cannot enforce no-follow file access");

  let fd: number | undefined;
  let raw: Buffer | undefined;
  const next = new Map<string, TacKey>();
  try {
    const before = (awaitlessLstat(filePath));
    if (!before.isFile() || before.nlink !== 1) fail("keyring must be a regular file");
    if ((before.mode & 0o7777) !== 0o600 || before.uid !== process.getuid?.()) {
      fail("keyring ownership or permissions are unsafe");
    }
    if (before.size <= 0 || before.size > MAX_KEYRING_BYTES) fail("keyring size is invalid");

    fd = openSync(filePath, constants.O_RDONLY | constants.O_NOFOLLOW);
    const opened = fstatSync(fd);
    if (!opened.isFile() || opened.dev !== before.dev || opened.ino !== before.ino ||
        opened.nlink !== 1 || opened.uid !== process.getuid?.() ||
        (opened.mode & 0o7777) !== 0o600 || opened.size !== before.size) {
      fail("keyring changed during secure open");
    }
    raw = readFileSync(fd);
    if (raw.length !== opened.size || raw.length > MAX_KEYRING_BYTES) fail("keyring size changed while reading");

    const parsed: unknown = JSON.parse(raw.toString("utf8"));
    if (!Array.isArray(parsed) || parsed.length === 0 || parsed.length > 2) {
      fail("keyring must contain one or two rotation keys");
    }
    for (const item of parsed as unknown[]) {
      if (!item || typeof item !== "object" || Array.isArray(item)) fail("keyring record is invalid");
      const record = item as Record<string, unknown>;
      const keys = Object.keys(record).sort();
      if (keys.length !== 3 || keys[0] !== "key_id" || keys[1] !== "max_ttl_seconds" || keys[2] !== "secret") {
        fail("keyring record shape is invalid");
      }
      const keyId = validateKeyId(record.key_id, expectedEnv);
      if (next.has(keyId)) fail("duplicate key identifier");
      const secretHex = record.secret;
      if (typeof secretHex !== "string" || !/^(?:[0-9a-fA-F]{2})+$/.test(secretHex)) {
        fail("key material encoding is invalid");
      }
      const secretLength = secretHex.length / 2;
      if (secretLength < MIN_SECRET_BYTES || secretLength > MAX_SECRET_BYTES) fail("key material length is invalid");
      const ttl = record.max_ttl_seconds;
      if (!Number.isSafeInteger(ttl) || (ttl as number) < MIN_TTL_SECONDS || (ttl as number) > MAX_TTL_SECONDS) {
        fail("key TTL is invalid");
      }
      next.set(keyId, { secret: Buffer.from(secretHex, "hex"), maxTtlSeconds: ttl as number });
    }

    keyring = next;
    return Object.freeze([...keyring.entries()].map(([keyId, value]) =>
      Object.freeze({ keyId, maxTtlSeconds: value.maxTtlSeconds })
    ));
  } catch (error) {
    for (const entry of next.values()) entry.secret.fill(0);
    clearKeyring();
    if (error instanceof Error && error.message.startsWith("TAC keyring rejected:")) throw error;
    fail("file is missing, unreadable, or malformed");
  } finally {
    raw?.fill(0);
    if (fd !== undefined) closeSync(fd);
  }
}

// Kept separate so lstat failures are normalized without leaking path or OS details.
function awaitlessLstat(filePath: string) {
  // requireSync is intentionally avoided; import is static and the filesystem call is synchronous at startup.
  return lstatSync(filePath);
}

import { lstatSync } from "node:fs";

/** Returns a defensive copy; callers cannot mutate the process-owned key material. */
export function getTacKey(keyId: string): { secret: Buffer; maxTtlSeconds: number } {
  const entry = keyring.get(keyId);
  if (!entry) throw new Error("TAC signing key is unavailable (fail-closed)");
  return { secret: Buffer.from(entry.secret), maxTtlSeconds: entry.maxTtlSeconds };
}

/** The only supported cryptographic use of a TAC key in this wave: HMAC-SHA256. */
export function signTacPayload(keyId: string, payload: string | Buffer): string {
  const key = getTacKey(keyId);
  try {
    return createHmac("sha256", key.secret).update(payload).digest("hex");
  } finally {
    key.secret.fill(0);
  }
}

export function getTacKeyringMetadata(): readonly TacKeyMetadata[] {
  return Object.freeze([...keyring.entries()].map(([keyId, value]) =>
    Object.freeze({ keyId, maxTtlSeconds: value.maxTtlSeconds })
  ));
}

/** Startup entry point: both path and environment are non-secret process configuration. */
export function loadTacKeyringFromEnvironment(): readonly TacKeyMetadata[] {
  const filePath = process.env.AIWS_TAC_KEYRING_PATH;
  const expectedEnv = process.env.AIWS_TAC_ENV;
  if (!filePath || !expectedEnv || !ALLOWED_ENVS.has(expectedEnv)) {
    clearKeyring();
    fail("AIWS_TAC_KEYRING_PATH and AIWS_TAC_ENV must be configured");
  }
  return loadTacKeyring(filePath, expectedEnv as TacEnvironment);
}
