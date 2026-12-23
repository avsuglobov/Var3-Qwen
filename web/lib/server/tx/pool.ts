import { Pool } from "pg";
import type { CommandSpec, TxClient, TxPool } from "./tm";
import { executeCommand } from "./tm";
import { assertTransactionContext, resolveTransactionContextFromRequest } from "./context";

let txPool: Pool | null = null;

/**
 * The legacy W-3 store and TC runtime intentionally use separate PostgreSQL
 * pools/roles. W-3 resolves the authenticated session and membership first;
 * TC commands run through a dedicated least-privilege aiws_app LOGIN pool.
 * No migration or credential provisioning is performed by this module.
 */
function getDedicatedTransactionPool(): Pool {
  const connectionString = process.env.AIWS_TXCORE_DATABASE_URL;
  if (!connectionString) {
    throw new Error("AIWS_TXCORE_DATABASE_URL is required for the dedicated Transaction Core pool");
  }
  if (!txPool) {
    txPool = new Pool({
      connectionString,
      max: 8,
      connectionTimeoutMillis: 5000,
      idleTimeoutMillis: 30000,
      application_name: "aiws-txcore-runtime"
    });
    txPool.on("error", (error) => {
      // Do not log DSNs, query parameters, or database payloads.
      console.error("[txcore:pool] idle client error", (error as { code?: string }).code ?? "unknown");
    });
  }
  return txPool;
}

/**
 * Use the dedicated app_login pool. Runtime remains disabled until the owner
 * configures the app role DSN and enables the explicit runtime gate.
 */
export async function getTransactionPool(): Promise<TxPool> {
  if (process.env.AIWS_TXCORE_RUNTIME_ENABLED !== "true") {
    throw new Error("Transaction Core runtime is disabled (fail-closed)");
  }

  const pool = getDedicatedTransactionPool();
  const client = await pool.connect();
  try {
    const result = await client.query(
      "SELECT to_regprocedure('app.fn_actor_establish(text,text,timestamptz,uuid,uuid,uuid,text,text)') AS establish_fn, " +
      "to_regprocedure('app.fn_actor_session_clear()') AS clear_fn, " +
      "to_regclass('app.operations') AS operations_table, " +
      "to_regclass('app.operation_receipts') AS receipts_table, " +
      "to_regclass('app.audit_events') AS audit_table, " +
      "to_regclass('app.transactional_outbox') AS outbox_table, " +
      "session_user AS session_user, " +
      "EXISTS (SELECT 1 FROM pg_roles r WHERE r.rolname = session_user AND NOT r.rolsuper AND NOT r.rolbypassrls) AS safe_login, " +
      "pg_has_role(session_user, 'aiws_app', 'member') AS is_app_member"
    );
    const row = result.rows[0] ?? {};
    if (Object.values(row).some((value) => value === null || value === undefined)) {
      throw new Error("Transaction Core schema is incomplete; runtime remains unavailable");
    }
    if (row.safe_login !== true || row.is_app_member !== true || row.session_user === "postgres") {
      throw new Error("Transaction Core pool must use a non-privileged LOGIN member of aiws_app; runtime remains unavailable");
    }
  } finally {
    client.release();
  }

  return {
    connect: async (): Promise<TxClient> => {
      const client = await pool.connect();
      return {
        query: async (sql, values) => {
          const result = await client.query(sql, values as never[]);
          return { rows: result.rows as Record<string, unknown>[], rowCount: result.rowCount };
        },
        release: (error?: Error) => client.release(error)
      };
    }
  };
}

/** Resolve identity from W-3.1 first, then execute via the dedicated TC app pool. */
export async function executeServerCommand<P, R>(
  req: Request,
  spec: Omit<CommandSpec<P, R>, "context">
) {
  const context = await resolveTransactionContextFromRequest(req);
  assertTransactionContext(context);
  return executeCommand(await getTransactionPool(), { ...spec, context });
}

/** Process shutdown hook; does not execute any database operation. */
export async function closeTransactionPool(): Promise<void> {
  const current = txPool;
  txPool = null;
  if (current) await current.end();
}
