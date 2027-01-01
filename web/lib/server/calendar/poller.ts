import { syncAllAccounts } from "@/lib/server/calendar/sync";
import { readCalendarBlock } from "@/lib/server/secrets";
import { runTickAcrossWorkspaces } from "@/lib/server/workspaces";
import { assertTenantSideEffectAllowed } from "@/lib/server/tenant-side-effect-fence";
import { workspaceContext } from "@/lib/server/workspaces/context";
import { claimWorkspaceInterval } from "@/lib/server/workspace-poller-state";

/**
 * Фоновый планировщик CalDAV-синхронизации (этап 24): тик раз в минуту, внутри тика синк
 * выполняется не чаще чем раз в syncIntervalSec блока calendar (интервал меняется без
 * пересоздания таймера). Аккаунты с autoSync=false пропускаются (syncAllAccounts).
 * Старт — из instrumentation.ts; идемпотентность через globalThis (dev-HMR не создаёт
 * второй таймер), таймер не держит процесс.
 */

const globalCal = globalThis as unknown as { __aiwsCalendarTimer?: NodeJS.Timeout; __aiwsCalendarLastByWorkspace?: Map<string, number> };

/** Запускает планировщик; повторные вызовы второй таймер не создают. */
export function startCalendarPoller(): void {
  if (globalCal.__aiwsCalendarTimer) return;
  const timer = setInterval(() => {
    void runTickAcrossWorkspaces(tickSafe);
  }, 60_000);
  timer.unref?.();
  globalCal.__aiwsCalendarTimer = timer;
}

/** Тик: интервал из блока (минимум 5 минут); ошибка не роняет планировщик. */
async function tickSafe(): Promise<void> {
  try {
    const block = readCalendarBlock();
    if (!block || block.accounts.length === 0) return;
    const intervalMs = Math.max(block.syncIntervalSec, 300) * 1000;
    const now = Date.now();
    const workspaceId = workspaceContext()?.workspaceId ?? "default";
    const lastRuns = globalCal.__aiwsCalendarLastByWorkspace ??= new Map<string, number>();
    if (!claimWorkspaceInterval(lastRuns, workspaceId, now, intervalMs)) return;
    await assertTenantSideEffectAllowed();
    await syncAllAccounts();
  } catch (e) {
    const message = e instanceof Error ? e.message : "неизвестная ошибка";
    console.warn(`[calendar] тик синка не выполнен: ${message.slice(0, 200)}`);
  }
}
