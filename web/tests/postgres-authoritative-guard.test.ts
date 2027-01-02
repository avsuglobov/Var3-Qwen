import { afterEach, expect, it } from "vitest";
import { createPostgresDriverSingleton } from "@/lib/server/storage/postgres";

afterEach(() => {
  delete process.env.AIWS_PG_MULTI_PROCESS;
  delete (globalThis as unknown as { __aiwsPgDriver?: unknown }).__aiwsPgDriver;
});

it("fails closed when multi-process mode is requested while legacy sync snapshot storage is active", () => {
  process.env.AIWS_PG_MULTI_PROCESS = "1";
  expect(() => createPostgresDriverSingleton("postgresql://unused:unused@127.0.0.1:1/unused"))
    .toThrow("multi-process PostgreSQL is blocked");
});
