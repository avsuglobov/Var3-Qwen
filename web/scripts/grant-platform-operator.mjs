#!/usr/bin/env node
import pg from "pg";
import { randomUUID } from "node:crypto";

const { Pool } = pg;
const REQUIRED_CONFIRMATION = "GRANT PLATFORM OPERATOR";

function readArgs(argv) {
  const values = {};
  for (let i = 0; i < argv.length; i += 1) {
    const item = argv[i];
    if (!item.startsWith("--")) throw new Error(`Unexpected argument: ${item}`);
    const key = item.slice(2);
    if (key === "help") {
      values.help = true;
      continue;
    }
    if (key === "confirm-production") {
      values[key] = true;
      continue;
    }
    const value = argv[i + 1];
    if (!value || value.startsWith("--")) throw new Error(`Missing value for --${key}`);
    if (values[key] !== undefined) throw new Error(`Duplicate argument: --${key}`);
    values[key] = value;
    i += 1;
  }
  return values;
}

function required(values, key) {
  const value = String(values[key] ?? "").trim();
  if (!value || value.length > 500) throw new Error(`--${key} is required (max 500 chars)`);
  return value;
}

async function main() {
  const args = readArgs(process.argv.slice(2));
  if (args.help) {
    process.stdout.write(
      "Post-Deploy Platform Operator grant\n" +
      "Required: DATABASE_URL, AIWS_PLATFORM_OPERATOR_GRANT_CONFIRM='GRANT PLATFORM OPERATOR',\n" +
      "--target-user ID --approved-by ID --executed-by ID --approval-ref REF --reason TEXT\n" +
      "--expected-database NAME --confirm-production\n"
    );
    return;
  }
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
  if (process.env.AIWS_PLATFORM_OPERATOR_GRANT_CONFIRM !== REQUIRED_CONFIRMATION) {
    throw new Error("Explicit confirmation env is missing; set AIWS_PLATFORM_OPERATOR_GRANT_CONFIRM='GRANT PLATFORM OPERATOR'");
  }
  if (args["confirm-production"] !== true) throw new Error("Pass --confirm-production to acknowledge a production grant operation");

  const targetUserId = required(args, "target-user");
  const approvedBy = required(args, "approved-by");
  const executedBy = required(args, "executed-by");
  const approvalRef = required(args, "approval-ref");
  const reason = required(args, "reason");
  const expectedDatabase = required(args, "expected-database");
  if (approvedBy === targetUserId) throw new Error("The recipient cannot approve their own Platform Operator grant");
  if (executedBy === targetUserId) throw new Error("The recipient cannot execute their own Platform Operator grant");
  if (approvedBy === executedBy) throw new Error("Approval and execution must be performed by distinct people");

  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1, application_name: "aiws-platform-operator-grant" });
  const client = await pool.connect();
  let inTransaction = false;
  try {
    const identity = await client.query(
      "SELECT current_database() AS database_name, current_user AS database_user, inet_server_addr()::text AS server_address"
    );
    const db = identity.rows[0];
    if (db.database_name !== expectedDatabase) {
      throw new Error(`Database mismatch: connected to ${db.database_name}, expected ${expectedDatabase}`);
    }
    process.stdout.write(`Target database: ${db.database_name}; server: ${db.server_address ?? "local socket"}; DB role: ${db.database_user}\n`);

    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT pg_advisory_xact_lock(hashtext('aiws.platform_operator.grant.v1'))");

    const people = await client.query(
      "SELECT id, status FROM users WHERE id = ANY($1::text[])",
      [[targetUserId, approvedBy, executedBy]]
    );
    const activeIds = new Set(people.rows.filter((row) => row.status === "active").map((row) => String(row.id)));
    for (const [label, id] of [["target user", targetUserId], ["approver", approvedBy], ["executor", executedBy]]) {
      if (!activeIds.has(id)) throw new Error(`The ${label} must be an existing active account: ${id}`);
    }

    const inserted = await client.query(
      `INSERT INTO saas_platform_operator_grants (user_id, status, granted_by)
       VALUES ($1, 'active', $2)
       ON CONFLICT (user_id) DO NOTHING
       RETURNING user_id, granted_at`,
      [targetUserId, approvedBy]
    );
    if (inserted.rowCount !== 1) {
      throw new Error("A grant record already exists for this user; inspect its status and audit history. This tool never reactivates or overwrites an existing grant.");
    }

    await client.query(
      `INSERT INTO saas_control_plane_audit
         (id, actor_user_id, tenant_id, workspace_id, action, target_type, target_id, outcome, metadata)
       VALUES ($4, $1, NULL, NULL, 'platform_operator.grant', 'platform_operator_grant', $2, 'success', $3::jsonb)`,
      [executedBy, targetUserId, JSON.stringify({
        approvedBy,
        executedBy,
        approvalRef,
        reason,
        databaseName: db.database_name,
        grantedAt: inserted.rows[0].granted_at
      }), randomUUID()]
    );

    await client.query("COMMIT");
    inTransaction = false;
    process.stdout.write(`Granted Platform Operator to ${targetUserId}. Audit action: platform_operator.grant; approval reference: ${approvalRef}\n`);
  } catch (error) {
    if (inTransaction) {
      try { await client.query("ROLLBACK"); } catch { /* preserve original failure */ }
    }
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((error) => {
  process.stderr.write(`Platform Operator grant failed: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
