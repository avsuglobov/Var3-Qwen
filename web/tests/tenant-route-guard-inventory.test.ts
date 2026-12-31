import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import * as ts from "typescript";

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

const boundaryCalls = new Set([
  "guardPlatformOperatorApi", "guardStrictPlatformOperatorApi", "guardSystemApi", "guardTenantApi", "guardApi",
  "guardSessionApi", "withV1", "withTenantWorkspace", "withRequiredTenantWorkspace", "publicRouteWorkspace", "resolveMappedTenantWorkspace",
  "resolveRuntimeTenantRequestContext", "listRuntimeTenantWorkspaces", "publicRouteTenantIdentity", "resolveMappedTenantIdentity"
]);

function exportedHttpHandlers(file: string, source: string): Array<{ method: string; node: ts.Node }> {
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const methods: Array<{ method: string; node: ts.Node }> = [];
  for (const statement of ast.statements) {
    const exported = ts.canHaveModifiers(statement) &&
      (ts.getModifiers(statement)?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword) ?? false);
    if (!exported) continue;
    if (ts.isFunctionDeclaration(statement) && statement.name && /^[A-Z]+$/.test(statement.name.text)) {
      methods.push({ method: statement.name.text, node: statement });
    }
    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (ts.isIdentifier(declaration.name) && /^[A-Z]+$/.test(declaration.name.text) && declaration.initializer) {
          methods.push({ method: declaration.name.text, node: declaration.initializer });
        }
      }
    }
  }
  return methods;
}

function containsBoundaryCall(node: ts.Node, ast: ts.SourceFile): boolean {
  const helpers = new Map<string, ts.Node>();
  for (const statement of ast.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name) helpers.set(statement.name.text, statement);
    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (ts.isIdentifier(declaration.name) && declaration.initializer) helpers.set(declaration.name.text, declaration.initializer);
      }
    }
  }
  let found = false;
  const visited = new Set<ts.Node>();
  const visit = (current: ts.Node) => {
    if (ts.isCallExpression(current)) {
      const expression = current.expression;
      const name = ts.isIdentifier(expression) ? expression.text
        : ts.isPropertyAccessExpression(expression) ? expression.name.text : "";
      if (boundaryCalls.has(name)) found = true;
      else if (ts.isIdentifier(expression)) {
        const helper = helpers.get(name);
        if (helper && !visited.has(helper)) {
          visited.add(helper);
          visit(helper);
        }
      }
    }
    if (!found) ts.forEachChild(current, visit);
  };
  visit(node);
  return found;
}

const publicBoundaryExceptions: Record<string, string> = {
  "auth/bootstrap/route.ts": "One-time setup/bootstrap credential boundary; no existing Tenant session.",
  "auth/login/route.ts": "Credential verification endpoint; no existing Tenant session.",
  "auth/status/route.ts": "Read-only public authentication status; does not expose Tenant data.",
  "auth/logout/route.ts": "Session invalidation endpoint; operates only on the presented session.",
  "health/route.ts": "Read-only health endpoint; no Tenant data.",
  "webhooks/avito/[workspaceId]/route.ts": "Legacy endpoint is permanently disabled and returns 404."
};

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
        /guardStrictPlatformOperatorApi\s*\(/,
        /guardSystemApi\s*\(/,
        /guardTenantApi\s*\(/,
        /guardApi\s*\(/,
        /guardSessionApi\s*\(/,
        /withV1\s*\(/,
        /withTenantWorkspace\s*\(/,
        /withRequiredTenantWorkspace\s*\(/,
        /publicRouteWorkspace\s*\(/,
        /resolveMappedTenantWorkspace\s*\(/,
        /resolveRuntimeTenantRequestContext\s*\(/,
        /listRuntimeTenantWorkspaces\s*\(/,
        /publicRouteTenantIdentity\s*\(/,
        /resolveMappedTenantIdentity\s*\(/
      ].some((pattern) => pattern.test(source));
      return !recognized;
    });
    // One additive authenticated Tenant/Workspace lifecycle route was added.
    expect(files).toHaveLength(127);
    expect(unclassified.map((file) => path.relative(apiRoot, file).split(path.sep).join("/"))).toEqual([]);
  });

  it("requires strict Platform Operator grants for incident authoring and updates", () => {
    const create = sourceOf(path.join(apiRoot, "platform/support/incidents/route.ts"));
    const update = sourceOf(path.join(apiRoot, "platform/support/incidents/[incidentId]/route.ts"));
    expect(create).toContain("guardStrictPlatformOperatorApi(req)");
    expect(update).toContain("guardStrictPlatformOperatorApi(req)");
    expect(create).toContain("sessionContextOf(req)");
    expect(update).toContain("sessionContextOf(req)");
  });

  it("checks the authorization boundary inside every exported HTTP method", () => {
    const missing: string[] = [];
    for (const file of files) {
      const relative = path.relative(apiRoot, file).split(path.sep).join("/");
      const source = sourceOf(file);
      for (const { method, node } of exportedHttpHandlers(file, source)) {
        if (publicBoundaryExceptions[relative]) continue;
        const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
        if (!containsBoundaryCall(node, ast)) missing.push(relative + " :: " + method);
      }
    }
    expect(missing).toEqual([]);
  });

  it("documents every intentionally public or disabled route exception", () => {
    for (const [relative, rationale] of Object.entries(publicBoundaryExceptions)) {
      expect(rationale.trim().length).toBeGreaterThan(20);
      expect(files.some((file) => path.relative(apiRoot, file).split(path.sep).join("/") === relative)).toBe(true);
    }
  });

  it("requires both public booking methods to resolve an approved Tenant identity", () => {
    const source = sourceOf(path.join(apiRoot, "book/[slug]/route.ts"));
    expect(source.match(/resolveMappedTenantIdentity\(workspace\.id\)/g)).toHaveLength(2);
    expect(source).toContain('if (!workspace || slug === "default") return slugNotFound();');
  });

  it("requires session-only identity for Greenfield Tenant registration and documents the API contract", () => {
    const registration = sourceOf(path.join(apiRoot, "tenants/register/route.ts"));
    expect(registration).toContain("guardSessionApi(req)");
    expect(registration).toContain("sessionContextOf(req)");
    expect(registration).toContain("registerGreenfieldTenant({");
    expect(registration).toContain("actorUserId: actor.user.id");
    expect(registration).not.toContain("body.actorUserId");
    expect(registration).not.toContain("createTenantWithAdmin(");
    expect(registration).toContain("created.replayed ? 200 : 202");
  });

  it("requires strict Platform Operator authorization for Tenant activation", () => {
    const activation = sourceOf(path.join(apiRoot, "platform/tenants/[tenantId]/activate/route.ts"));
    expect(activation).toContain("guardStrictPlatformOperatorApi(req)");
    expect(activation).toContain("sessionContextOf(req)");
    expect(activation).toContain("activatePendingTenant({");
    expect(activation).toContain("actorUserId: actor.user.id");
    expect(activation).not.toContain("body.actorUserId");

    const auth = sourceOf(path.resolve(process.cwd(), "lib/server/auth.ts"));
    const guard = auth.slice(auth.indexOf("export async function guardStrictPlatformOperatorApi"), auth.indexOf("/**", auth.indexOf("export async function guardStrictPlatformOperatorApi") + 20));
    expect(guard).toContain('readAuthBlock() === null');
    expect(guard).toContain('status: 503');
    expect(guard).toContain("hasRuntimePlatformOperatorGrant");
    expect(guard).not.toContain("openModeAllowed()");
    expect(guard).not.toContain("guardSystemApi");
  });

  it("documents Tenant activation as a separate additive API contract", () => {
    const contract = readFileSync(path.resolve(process.cwd(), "../docs/waves/w-4-saas-product-foundation/TENANT_APPROVAL_ACTIVATION_API_CONTRACT_V1.md"), "utf8");
    expect(contract).toContain("POST /api/platform/tenants/{tenantId}/activate");
    expect(contract).toContain("generation_epoch");
    expect(contract).toContain("saas_control_plane_audit");
    expect(contract).toContain("Open/demo mode is not accepted");
  });

  it("keeps the legacy Avito path disabled and requires atomic Tenant-scoped Workspace provisioning", () => {
    const avito = sourceOf(path.join(apiRoot, "webhooks/avito/[workspaceId]/route.ts"));
    expect(avito).toContain("status: 404");

    const workspaces = sourceOf(path.join(apiRoot, "workspaces/route.ts"));
    expect(workspaces).toContain('guardTenantApi(req, "admin")');
    expect(workspaces).toContain("provisionTenantWorkspace({");
    expect(workspaces).toContain("tenantId");
    expect(workspaces).toContain("{ status: 201 }");
    expect(workspaces).not.toContain("tenant_provisioning_unavailable");
  });
});
