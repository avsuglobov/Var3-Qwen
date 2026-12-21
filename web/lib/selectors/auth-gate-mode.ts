export type AuthStatusMode = "open" | "setup" | "pin" | "users";
export type AuthGateMode = AuthStatusMode | "login" | "loading" | "error";

export interface AuthGateStatusSnapshot {
  isPending: boolean;
  isSuccess: boolean;
  isError: boolean;
  data?: { mode?: AuthStatusMode; unlocked?: boolean } | null;
  forced: boolean;
}

/**
 * Fail-closed UI gate: never render protected application content until the
 * auth status request has completed successfully and confirmed an open mode
 * or an unlocked session.
 */
export function resolveAuthGateMode(status: AuthGateStatusSnapshot): AuthGateMode {
  if (status.isPending || (!status.isSuccess && !status.isError)) return "loading";
  if (status.isError || !status.data?.mode) return "error";
  if (status.data.mode === "open") return "open";
  if (status.forced || !status.data.unlocked) {
    if (status.data.mode === "pin") return "pin";
    if (status.data.mode === "setup") return "setup";
    return "login";
  }
  return "open";
}
