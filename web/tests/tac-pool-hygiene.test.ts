import { describe, expect, it, vi } from "vitest";
import { releaseTacClient } from "@/lib/server/tac/pool-hygiene";

describe("TAC PostgreSQL pool hygiene", () => {
  it("clears the backend context before returning a client", async () => {
    const order: string[] = [];
    const client = {
      query: vi.fn(async (sql: string) => { order.push(sql); }),
      release: vi.fn(() => { order.push("release"); })
    };
    await releaseTacClient(client);
    expect(order).toEqual(["SELECT app.fn_actor_session_clear()", "release"]);
    expect(client.release).toHaveBeenCalledWith();
  });

  it("discards a client when context cleanup cannot be confirmed", async () => {
    const client = {
      query: vi.fn(async () => { throw new Error("connection lost"); }),
      release: vi.fn()
    };
    await releaseTacClient(client);
    expect(client.release).toHaveBeenCalledWith(
      expect.objectContaining({ message: "TAC session cleanup failed; backend discarded" })
    );
  });
});
