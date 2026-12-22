import { afterEach, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const script = path.resolve(process.cwd(), "scripts/tenant-mapping-analyzer.mjs");
let dirs: string[] = [];
function run(workspaces: unknown[], analysisAsOf = "2026-12-21T00:00:00.000Z") {
  const dir = mkdtempSync(path.join(tmpdir(), "tenant-map-"));
  dirs.push(dir);
  const input = path.join(dir, "input.json");
  const output = path.join(dir, "out");
  writeFileSync(input, JSON.stringify({ analysisAsOf, workspaces }));
  const stdout = execFileSync(process.execPath, [script, input, output], { encoding: "utf8" });
  const read = (name: string) => readFileSync(path.join(output, name.endsWith(".csv") ? name : name + ".csv"), "utf8").replace(/^\uFEFF/, "");
  return { stdout: JSON.parse(stdout), mapping: read("tenant_mapping_proposal.csv"), review: read("pending_review.csv"),
    evidence: read("identity_evidence.csv"), summary: read("migration_summary.csv"), defaults: read("default_workspace_analysis.csv") };
}
afterEach(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); dirs = []; });

const ws = (id: string, extra: Record<string, unknown> = {}) => ({ id, name: id, members: [], billing: [], ssoProviderKeys: [], ...extra });

describe("tenant mapping analyzer", () => {
  it("keeps multi-signal relationships pending owner confirmation and never groups automatically", () => {
    const out = run([
      ws("w1", { billing: [{ taxId: "TAX-SECRET", payerKey: "PAYER-SECRET" }] }),
      ws("w2", { billing: [{ taxId: "TAX-SECRET", payerKey: "PAYER-SECRET" }] })
    ]);
    expect(out.mapping).not.toContain("GROUP_PROPOSED");
    expect(out.mapping).toContain("PENDING_REVIEW");
    expect(out.review).toContain("MULTI_SIGNAL_OWNER_REVIEW");
    expect(out.mapping).toContain("NOT_APPROVED");
    expect(out.mapping).not.toContain("TAX-SECRET");
    expect(out.mapping).not.toContain("PAYER-SECRET");
  });

  it("never groups on multiple correlated signals without an owner-confirmed mapping", () => {
    const owner = (id: string) => ({ identityKey: id, role: "admin", email: id + "@corp.example" });
    const out = run([
      ws("w1", { billing: [{ taxId: "TAX-SAME", payerKey: "PAYER-SAME" }], members: [owner("a"), owner("b")] }),
      ws("w2", { billing: [{ taxId: "TAX-SAME", payerKey: "PAYER-SAME" }], members: [owner("a"), owner("b")] })
    ]);
    expect(out.mapping).not.toContain("GROUP_PROPOSED");
    expect(out.mapping).toContain("PENDING_REVIEW");
    expect(out.mapping).toContain("NOT_APPROVED");
    expect(out.stdout.status).toBe("PROPOSAL_ONLY");
  });

  it("keeps a shared payer alone in review, not a group", () => {
    const out = run([ws("w1", { billing: [{ payerKey: "payer" }] }), ws("w2", { billing: [{ payerKey: "payer" }] })]);
    expect(out.mapping).not.toContain("GROUP_PROPOSED");
    expect(out.mapping).toContain("PENDING_REVIEW");
    expect(out.review).toContain("SINGLE_SIGNAL");
  });

  it("does not merge on a single shared Owner identity", () => {
    const member = { identityKey: "same-owner", role: "admin", email: "owner@private.example" };
    const out = run([ws("w1", { members: [member] }), ws("w2", { members: [member] })]);
    expect(out.mapping).not.toContain("GROUP_PROPOSED");
  });

  it("does not use public domains or shared SSO as ownership proof", () => {
    const owner = (email: string) => ({ identityKey: email, role: "admin", email });
    const out = run([
      ws("w1", { members: [owner("a@gmail.com")], ssoProviderKeys: ["idp-secret"] }),
      ws("w2", { members: [owner("b@gmail.com")], ssoProviderKeys: ["idp-secret"] })
    ]);
    expect(out.mapping).not.toContain("GROUP_PROPOSED");
    expect(out.review).toContain("SHARED_IDP_ONLY");
    expect(out.mapping).not.toContain("gmail.com");
    expect(out.review).not.toContain("idp-secret");
  });

  it("never merges different legal entities even when payer and domain match", () => {
    const members = (id: string) => [{ identityKey: id, role: "admin", email: id + "@corp.example" }];
    const out = run([
      ws("w1", { billing: [{ taxId: "TAX-A", payerKey: "same" }], members: members("a") }),
      ws("w2", { billing: [{ taxId: "TAX-B", payerKey: "same" }], members: members("b") })
    ]);
    expect(out.mapping).not.toContain("GROUP_PROPOSED");
    expect(out.mapping).toContain("PENDING_REVIEW");
    expect(out.review).toContain("HARD_CONFLICT");
    expect(out.mapping).not.toContain("TAX-A");
    expect(out.mapping).not.toContain("TAX-B");
  });

  it("does not count a shared contractor identity as membership evidence", () => {
    const contractor = { identityKey: "agency", role: "admin", isContractor: true };
    const out = run([ws("w1", { members: [contractor] }), ws("w2", { members: [contractor] })]);
    expect(out.mapping).not.toContain("GROUP_PROPOSED");
  });

  it("reports default workspace for review without record-level movement", () => {
    const out = run([ws("default", { isDefault: true, activity: { activeUsers: 2, recordCounts: { leads: 10 } } })]);
    expect(out.defaults).toContain("PENDING_REVIEW");
    expect(out.defaults).toContain("NONE — ownership-based owner review");
    expect(out.defaults).not.toContain(">=10");
    expect(out.defaults).not.toContain(">=1 succeeded payment");
    expect(out.defaults).not.toContain(">=2 active users");
    expect(out.mapping).toContain("DEFAULT_REVIEW");
  });

  it("rejects duplicate workspace identifiers", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "tenant-map-"));
    dirs.push(dir);
    const input = path.join(dir, "input.json");
    writeFileSync(input, JSON.stringify({ workspaces: [ws("same"), ws("same")] }));
    expect(() => execFileSync(process.execPath, [script, input, path.join(dir, "out")])).toThrow();
  });

  it("writes deterministic proposals and protects CSV formula cells", () => {
    const input = [ws("=HYPERLINK", { name: "=1+1" })];
    const a = run(input);
    const b = run(input);
    expect(a.mapping).toBe(b.mapping);
    expect(a.mapping).toContain("'=HYPERLINK");
    expect(a.mapping).not.toContain("=1+1");
    expect(a.stdout.input_sha256).toBe(b.stdout.input_sha256);
  });
});
