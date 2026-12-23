import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const securitySql = readFileSync(
  new URL("../../infra/txcore/migrations/TC-0108-security-layer.sql", import.meta.url),
  "utf8"
);

describe("TAC TypeScript/PostgreSQL byte contract", () => {
  it("uses the same ordered canonical fields and floored epoch representation", () => {
    const canonical = securitySql.match(/v_canon :=([\s\S]*?);\s*v_mac :=/i)?.[1] ?? "";
    expect(canonical).toContain("p_key_id || '|' || p_nonce || '|'");
    expect(canonical).toContain("floor(extract(epoch FROM p_until))::bigint::text");
    expect(canonical).toContain("coalesce(p_actor::text, '-')");
    expect(canonical).toContain("coalesce(p_tenant::text, '-')");
    expect(canonical).toContain("coalesce(p_workspace::text, '-')");
    expect(canonical).toContain("p_scope");
    expect(securitySql).toContain("public.hmac(convert_to(v_canon, 'UTF8'), v_secret, 'sha256')");
  });

  it("enforces database-side expiry, single-use nonce and backend session cleanup", () => {
    expect(securitySql).toContain("extract(epoch FROM (p_until - now())) > v_ttl");
    expect(securitySql).toContain("INSERT INTO app.actor_context_nonces (nonce, key_id, expires_at)");
    expect(securitySql).toContain("context replay rejected (nonce reuse)");
    expect(securitySql).toContain("DELETE FROM app.actor_sessions WHERE backend_pid = pg_backend_pid()");
  });
});
