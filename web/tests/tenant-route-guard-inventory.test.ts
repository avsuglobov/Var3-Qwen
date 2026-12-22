import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const apiRoot = path.resolve(process.cwd(), "app/api");

function walk(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
}

function sourceOf(file: string): string {
  return readFileSync(file, "utf8");
}

describe("W-3.1 API route guard inventory", () => {
  const files = walk(apiRoot).filter((file) => file.endsWith("route.ts"));

  it("classifies every API route into an explicit authorization boundary", () => {
    const unclassified = files.filter((file) => {
      const relative = path.relative(apiRoot, file).split(path.sep).join("/");
      const source = sourceOf(file);
      if (/^auth\/(bootstrap|login)\/route\.ts$/.test(relative) || relative === "health/route.ts") return false;
      if (relative === "auth/status/route.ts" || relative === "auth/logout/route.ts") return !/sessionContextOf\s*\(/.test(source);
      if (relative === "webhooks/avito/[workspaceId]/route.ts") return !/status:\s*404/.test(source);
      const recognized = [
        /guardPlatformOperatorApi\s*\(/,
        /guardSystemApi\s*\(/,
        /guardTenantApi\s*\(/,
        /guardApi\s*\(/,
        /guardSessionApi\s*\(/,
        /withV1\s*\(/,
        /publicRouteWorkspace\s*\(/,
        /resolveMappedTenantWorkspace\s*\(/,
        /resolveRuntimeTenantRequestContext\s*\(/,
        /listRuntimeTenantWorkspaces\s*\(/
      ].some((pattern) => pattern.test(source));
      return !recognized;
    });
    expect(files).toHaveLength(120);
    expect(unclassified.map((file) => path.relative(apiRoot, file).split(path.sep).join("/"))).toEqual([]);
  });

  it("requires both public booking methods to resolve an approved Tenant mapping", () => {
    const source = sourceOf(path.join(apiRoot, "book/[slug]/route.ts"));
    expect(source.match(/resolveMappedTenantWorkspace\(workspace\.id\)/g)).toHaveLength(2);
    expect(source).toContain('if (!workspace || slug === "default") return slugNotFound();');
  });

  it("keeps the legacy Avito path disabled and Workspace creation unavailable", () => {
    const avito = sourceOf(path.join(apiRoot, "webhooks/avito/[workspaceId]/route.ts"));
    expect(avito).toContain("status: 404");
    const workspaces = sourceOf(path.join(apiRoot, "workspaces/route.ts"));
    expect(workspaces).toContain("tenant_provisioning_unavailable");
    expect(workspaces).toContain("}, { status: 409 });");
  });
});
