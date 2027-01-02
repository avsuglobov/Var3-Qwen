import { telegramPollTick } from "@/lib/server/telegram/ingest";
import { telegramPollTickTc } from "@/lib/server/telegram/tc-poller";
import { readTelegramBlock } from "@/lib/server/secrets";
import { runTickAcrossWorkspaces } from "@/lib/server/workspaces";
import { assertTenantSideEffectAllowed } from "@/lib/server/tenant-side-effect-fence";
import { workspaceContext } from "@/lib/server/workspaces/context";
import { claimWorkspaceInterval } from "@/lib/server/workspace-poller-state";

/**
 * Планировщик фонового опроса Telegram (этап 22): тот же паттерн, что auto-sync этапа 13 и
 * почтовый опрос этапа 21 — in-process setInterval из instrumentation.ts, идемпотентность
 * через globalThis (dev-HMR не создаёт второй таймер), таймер не держит процесс. Интервал —
 * pollIntervalSec блока telegram (5–600 с, дефолт 10 с — решение этапа 22); сетка 5 с,
 * интервал читается на каждом тике — смена в Настройках применяется без перезапуска.
 * Транспорт: long polling (getUpdates, короткие тики без timeout-удержания соединения);
 * webhook заявлен в конфигурации как задел и честно не опрашивается (тело тика это
 * фиксирует в результате). Ограничение «1 инстанс» — как у авто-синка.
 */

const globalTg = globalThis as unknown as { __aiwsTgTimer?: NodeJS.Timeout; __aiwsTgLastRunByWorkspace?: Map<string, number> };
const GRID_MS = 5_000;

/** Запускает планировщик; повторные вызовы второй таймер не создают. */
export function startTelegramPoller(): void {
  if (globalTg.__aiwsTgTimer) return;
  const timer = setInterval(() => {
    void runTickAcrossWorkspaces(telegramPollTickSafe);
  }, GRID_MS);
  timer.unref?.();
  globalTg.__aiwsTgTimer = timer;
}

/** Один тик планировщика: интервал из блока telegram проверяется на каждом тике (сетка 5 с). */
export async function telegramPollTickSafe(): Promise<void> {
  try {
    const block = readTelegramBlock();
    if (!block || block.bots.length === 0) return;
    const intervalSec = Math.max(5, block.pollIntervalSec || 10);
    const now = Date.now();
    const workspaceId = workspaceContext()?.workspaceId ?? "default";
    const lastRuns = globalTg.__aiwsTgLastRunByWorkspace ??= new Map<string, number>();
    if (!claimWorkspaceInterval(lastRuns, workspaceId, now, intervalSec * 1000)) return;
    await assertTenantSideEffectAllowed();
    if (process.env.AIWS_TXCORE_TELEGRAM_POLLER_ENABLED === "true") {
      if (process.env.AIWS_TXCORE_RUNTIME_ENABLED !== "true") {
        throw new Error("TC Telegram poller requires the explicit Transaction Core runtime gate");
      }
      await telegramPollTickTc();
    } else {
      await telegramPollTick();
    }
  } catch (e) {
    console.warn(`[telegram] тик опроса не выполнен: ${e instanceof Error ? e.message.slice(0, 200) : "неизвестная ошибка"}`);
  }
}
