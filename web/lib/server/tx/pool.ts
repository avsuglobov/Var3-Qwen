import { getServerStore } from "@/lib/server/store";
import type { TxClient, TxPool, CommandSpec } from "./tm";
import { executeCommand } from "./tm";
import { assertTransactionContext, type TransactionContext } from "./context";

interface PostgresTxDriver {
  name: string;
  whenReady(): Promise<void>;
  connect(): Promise<TxClient>;
}

/**
 * Return the application's existing PostgreSQL pool, never a second pool or a
 * request-selected connection string. The gate remains off until TC-0101..0108
 * and the matching TAC key records have been installed and independently accepted.
 */
export async function getTransactionPool(): Promise<TxPool> {
  if (process.env.AIWS_TXCORE_RUNTIME_ENABLED !== "true") {
    throw new Error("Transaction Core runtime is disabled (fail-closed)");
  }

  const driver = getServerStore().driver as unknown as Partial<PostgresTxDriver>;
  if (driver.name !== "postgres" || typeof driver.connect !== "function" ||
      typeof driver.whenReady !== "function") {
    throw new Error("Transaction Core requires the application's PostgreSQL storage pool");
  }

  await driver.whenReady();
  const client = await driver.connect();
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
    }
    }
  } finally {
    // No TAC context was established on this probe connection.
    client.release();
  }

  return { connect: () => driver.connect!() };
}

/** Execute a command only with the server-carried context type; request-body identity is never accepted here. */
export async function executeServerCommand<P, R>(
  spec: Omit<CommandSpec<P, R>, "context"> & { context: TransactionContext }
) {
  assertTransactionContext(spec.context);
  return executeCommand(await getTransactionPool(), spec);
}
