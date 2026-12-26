import { afterEach, describe, expect, it } from "vitest";
import { assertDisposableEnvironment } from "../scripts/ui-audit-fixture.mjs";

const original = {
  ownerApproved: process.env.AIWS_TEST_FIXTURE_OWNER_APPROVED,
  enabled: process.env.AIWS_TEST_FIXTURE_ENABLED,
  driver: process.env.AIWS_DB_DRIVER,
  database: process.env.DATABASE_URL
};
afterEach(() => {
  for (const [key, value] of [
    ["AIWS_TEST_FIXTURE_OWNER_APPROVED", original.ownerApproved],
    ["AIWS_TEST_FIXTURE_ENABLED", original.enabled],
    ["AIWS_DB_DRIVER", original.driver],
    ["DATABASE_URL", original.database]
  ]) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("disposable UI audit fixture safety gate", () => {
  it("requires explicit owner approval before creating synthetic identities", () => {
    delete process.env.AIWS_TEST_FIXTURE_OWNER_APPROVED;
    process.env.AIWS_TEST_FIXTURE_ENABLED = "1";
    process.env.AIWS_DB_DRIVER = "postgres";
    process.env.DATABASE_URL = "postgresql://test:test@localhost:5432/aiws_audit";
    expect(() => assertDisposableEnvironment("http://localhost:3000"))
      .toThrow("Owner approval for synthetic UI audit identities is required");
  });

  it("requires explicit fixture opt-in", () => {
    process.env.AIWS_TEST_FIXTURE_OWNER_APPROVED = "1";
    delete process.env.AIWS_TEST_FIXTURE_ENABLED;
    process.env.AIWS_DB_DRIVER = "postgres";
    process.env.DATABASE_URL = "postgresql://test:test@localhost:5432/aiws_audit";
    expect(() => assertDisposableEnvironment("http://localhost:3000"))
      .toThrow("AIWS_TEST_FIXTURE_ENABLED=1");
  });

  it("rejects remote databases even when explicitly enabled", () => {
    process.env.AIWS_TEST_FIXTURE_OWNER_APPROVED = "1";
    process.env.AIWS_TEST_FIXTURE_ENABLED = "1";
    process.env.AIWS_DB_DRIVER = "postgres";
    process.env.DATABASE_URL = "postgresql://test:test@db.example.com:5432/aiws_audit";
    expect(() => assertDisposableEnvironment("http://localhost:3000"))
      .toThrow("Refusing fixture outside local disposable database");
  });

  it("rejects databases other than the disposable audit database", () => {
    process.env.AIWS_TEST_FIXTURE_OWNER_APPROVED = "1";
    process.env.AIWS_TEST_FIXTURE_ENABLED = "1";
    process.env.AIWS_DB_DRIVER = "postgres";
    process.env.DATABASE_URL = "postgresql://test:test@localhost:5432/production";
    expect(() => assertDisposableEnvironment("http://localhost:3000"))
      .toThrow("Refusing fixture outside local disposable database");
  });

  it("rejects a non-local application host", () => {
    process.env.AIWS_TEST_FIXTURE_OWNER_APPROVED = "1";
    process.env.AIWS_TEST_FIXTURE_ENABLED = "1";
    process.env.AIWS_DB_DRIVER = "postgres";
    process.env.DATABASE_URL = "postgresql://test:test@localhost:5432/aiws_audit";
    expect(() => assertDisposableEnvironment("https://example.com"))
      .toThrow("Refusing UI fixture against a non-local application host");
  });

  it("accepts only explicit local disposable configuration", () => {
    process.env.AIWS_TEST_FIXTURE_OWNER_APPROVED = "1";
    process.env.AIWS_TEST_FIXTURE_ENABLED = "1";
    process.env.AIWS_DB_DRIVER = "postgres";
    process.env.DATABASE_URL = "postgresql://test:test@localhost:5432/aiws_audit";
    expect(() => assertDisposableEnvironment("http://localhost:3000")).not.toThrow();
  });
});
