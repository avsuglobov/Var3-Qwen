export interface TacReleasableClient {
  query(sql: string, values?: unknown[]): Promise<unknown>;
  release(error?: Error): void;
}

/**
 * Return a backend to pg.Pool only after clearing its connection-bound TAC session.
 * If cleanup cannot be confirmed, destroy the backend instead of returning it to the pool.
 */
export async function releaseTacClient(client: TacReleasableClient): Promise<void> {
  try {
    await client.query("SELECT app.fn_actor_session_clear()");
    client.release();
  } catch {
    client.release(new Error("TAC session cleanup failed; backend discarded"));
  }
}
