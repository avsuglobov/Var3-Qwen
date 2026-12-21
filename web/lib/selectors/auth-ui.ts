import type { AuthStatus } from "@/lib/api/hooks";

/**
 * UI write actions are available only after access state is resolved.
 * The explicit "open" mode is the application's intentional no-login mode.
 */
export function isAuthReadOnly(state: {
  isPending: boolean;
  isError: boolean;
  data: AuthStatus | undefined;
}): boolean {
  if (state.isPending || state.isError || !state.data) return true;
  if (state.data.mode === "open") return false;
  return state.data.user?.role !== "admin" && state.data.user?.role !== "manager";
}
