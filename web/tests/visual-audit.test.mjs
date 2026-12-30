import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";

describe("AI Visual Audit Python regression suite", () => {
  it("passes inventory, archive-safety, comparison and opt-in guards", () => {
    const install = spawnSync("python3", ["-m", "pip", "install", "--disable-pip-version-check", "--quiet", "pillow", "numpy"], {
      cwd: process.cwd(), encoding: "utf8", timeout: 120000
    });
    if (install.stderr) process.stderr.write(install.stderr);
    expect(install.error?.message ?? "").toBe("");
    expect(install.status).toBe(0);
    const result = spawnSync("python3", ["tests/visual-audit.test.py"], {
      cwd: process.cwd(), encoding: "utf8", timeout: 30000
    });
    if (result.stdout) process.stdout.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);
    expect(result.error?.message ?? "").toBe("");
    expect(result.status).toBe(0);
  }, 150_000);
});
