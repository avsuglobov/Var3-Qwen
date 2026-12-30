import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";

describe("AI Visual Audit Python regression suite", () => {
  it("passes inventory, archive-safety, comparison and opt-in guards", () => {
    const result = spawnSync("python3", ["tests/visual-audit.test.py"], {
      cwd: process.cwd(),
      encoding: "utf8",
      timeout: 30000
    });
    if (result.stdout) process.stdout.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);
    expect(result.error?.message ?? "").toBe("");
    expect(result.status).toBe(0);
  });
});
