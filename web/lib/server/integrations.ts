import { randomUUID } from "node:crypto";
import { ApiError } from "@/lib/api/types";
import { adapterOf } from "@/lib/integrations/adapters";
import { importExternalLeads } from "@/lib/integrations/import-map";
import type { IntegrationAction, IntegrationRun, IntegrationRunOutcome, IntegrationRunState, IntegrationStatus, RunTrigger, SyncResult } from "@/lib/integrations/types";
import { INTEGRATIONS } from "@/lib/mock-data/reference";
import { appendRun, readRuns } from "@/lib/server/runs";
import { credentialsOf, saveCredentials, saveSyncCursor, syncCursorOf } from "@/lib/server/secrets";
import { emitEvent } from "@/lib/server/events/bus";
import { getServerStore } from "@/lib/server/store";
import { assertTenantSideEffectAllowed } from "@/lib/server/tenant-side-effect-fence";

/**
 * Исполнитель прогонов интеграций (этапы 8–10): проверка ключей, реальный вызов адаптера,
 * запись в журнал. Этап 9: если синхронизация принесла выборку лидов — она маппится и
 * записывается в снимок (апсерт по детерминированному id ext-<источник>-<внешний id>),
 * а в детали прогона появляются счётчики «импортировано N (новых M, обновлено K)».
 * Этап 10: если адаптер обновил OAuth-токены (rotate) — новые ключи сохраняются в
 * .data/secrets.json тем же атомарным механизмом, в детали добавляется пометка.
 * Этап 12: синхронизация инкрементальная — курсор последнего успешного полного прогона
 * хранится в secrets.json и передаётся адаптеру; полный прогон сдвигает курсор, обрезанный
 * потолком (truncated) — нет, следующий прогон продолжит выгрузку с прежнего места.
 * Ошибка конфигурации (нет обязательных ключей) — 400 клиенту; сетевая ошибка внешнего
 * сервиса или ошибка записи — это валидный результат прогона (ok:false) в журнале и UI.
 * fetchImpl — секам для unit-тестов; в продакшене используется глобальный fetch.
 * Этап 13: параллельные прогоны одной интеграции блокируются — ручной прогон при занятой
 * интеграции отвечает 409 duplicate, тик авто-синхронизации занятую интеграцию пропускает.
 * Этап 14: у прогона есть trigger — ручная кнопка «manual», тик планировщика «auto»
 * (в журнале и UI показывается припиской «(авто)»); старые записи без поля остаются валидны.
 */

/** Слаг источника для id лидов: int-amocrm → amocrm, int-demo → demo. */
function sourceSlug(integrationId: string): string {
  return integrationId.replace(/^int-/, "").slice(0, 20);
}

/** Подпись источника в note/событиях: имя карточки справочника, для int-demo — «Демо-источник». */
function sourceLabel(integrationId: string): string {
  return INTEGRATIONS.find((it) => it.id === integrationId)?.name ?? "Демо-источник";
}

/** Этап 13: замки прогонов по интеграции; в globalThis — dev-HMR пересоздаёт модуль, замок общий. */
const globalLocks = globalThis as unknown as { __aiwsRunLocks?: Set<string> };
const runLocks: Set<string> = (globalLocks.__aiwsRunLocks ??= new Set());

/** true — прогон этой интеграции сейчас выполняется (ручной или автоматический). */
export function isRunInFlight(integrationId: string): boolean {
  return runLocks.has(integrationId);
}

/** Занимает замок интеграции; false — прогон уже выполняется (пока держится, новый не стартует). */
export function acquireRunLock(integrationId: string): boolean {
  if (runLocks.has(integrationId)) return false;
  runLocks.add(integrationId);
  return true;
}

/** Освобождает замок после завершения прогона (вызывается в finally). */
export function releaseRunLock(integrationId: string): void {
  runLocks.delete(integrationId);
}

export async function runIntegration(integrationId: string, action: IntegrationAction, fetchImpl: typeof fetch = fetch, trigger: RunTrigger = "manual"): Promise<IntegrationRun> {
  if (!acquireRunLock(integrationId)) {
    throw new ApiError("duplicate", "Для этой интеграции уже выполняется прогон — дождитесь его завершения");
  }
  try {
    const adapter = adapterOf(integrationId);
    if (!adapter) throw new ApiError("not_found", `Для интеграции ${integrationId} адаптер пока не реализован`);
    const saved = credentialsOf(integrationId);
    const creds = saved?.fields ?? {};
    const missing = adapter.fields.filter((f) => (f.required ?? true) && !(creds[f.key] ?? "").trim()).map((f) => f.label);
    if (missing.length > 0) {
      throw new ApiError("validation", `Не заполнены ключи (${missing.join(", ")}) — нажмите «Ключи» и заполните поля`);
    }
    // Этап 12: курсор инкремента — момент последнего успешного полного прогона (null — его ещё не было).
    const cursorAt = action === "sync" ? syncCursorOf(integrationId) : null;
    const started = Date.now();
    // Этап 20: количество новых лидов прогона — для события «Новый лид» (эскалация наружу).
    let importedNew = 0;
    let outcome: IntegrationRunOutcome | SyncResult;
    try {
      await assertTenantSideEffectAllowed();
      outcome = action === "check" ? await adapter.check(creds, fetchImpl) : await adapter.sync(creds, fetchImpl, cursorAt ?? undefined);
      // Этап 10: адаптер мог обновить OAuth-токены — сохраняем новые ключи рядом с остальными.
      if (outcome.ok && outcome.rotate) {
        saveCredentials(integrationId, { ...creds, ...outcome.rotate });
        outcome = { ...outcome, detail: `${outcome.detail}; токен доступа обновлён и сохранён` };
      }
      // Этап 9: синхронизация с выборкой лидов — апсерт в снимок через серверное хранилище.
      if (action === "sync" && outcome.ok && "leads" in outcome && outcome.leads) {
        const leads = outcome.leads;
        const api = getServerStore().api;
        const funnels = await api.reference.funnels();
        const funnel = funnels[0];
        if (!funnel) throw new Error("в справочнике нет воронок для размещения импортированных лидов");
        const counts = await importExternalLeads(api.leads, sourceSlug(integrationId), leads, {
          funnelId: funnel.id,
          stageId: funnel.stages[0],
          agentId: funnel.agentId,
          sourceLabel: sourceLabel(integrationId),
          now: Date.now()
        });
        // Этап 12: полный (необрезанный) прогон сдвигает курсор — следующий принесёт только обновления;
        // обрезанный потолком оставляет курсор на месте, следующий прогон продолжит выгрузку с прежнего места.
        const truncated = outcome.truncated === true;
        if (!truncated) saveSyncCursor(integrationId, started);
        const cursorNote = truncated
          ? "изменённых записей больше потолка прогона — курсор не сдвинут, повторите синхронизацию"
          : "курсор синхронизации обновлён";
        importedNew = counts.created;
        outcome = {
          ...outcome,
          detail: `${outcome.detail}; импортировано ${counts.created + counts.updated} (новых ${counts.created}, обновлено ${counts.updated}); ${cursorNote}`
        };
      }
    } catch (e) {
      outcome = { ok: false, detail: `Ошибка прогона: ${e instanceof Error ? e.message.slice(0, 200) : "неизвестная ошибка"}`, status: null };
    }
    const run: IntegrationRun = {
      id: randomUUID(),
      integrationId,
      action,
      ok: outcome.ok,
      detail: outcome.detail.slice(0, 500),
      status: outcome.status,
      latencyMs: Date.now() - started,
      at: started,
      trigger
    };
    appendRun(run);
    // Этап 20: уведомления о синхронизации — fire-and-forget, результат прогона не меняют.
    // Этап 23: события идут через шину (колокольчик + webhook); SMTP-доставка — маппинг кода
    // на события этапа 20, тумблеры «Уведомлений» остаются совместимыми. «Новый лид» — новые
    // лиды у любого прогона; «Итог синхронизации» и «Ошибка агента (КРИТИЧНО)» — только
    // авто-прогоны: ручной пользователь и так видит в журнале.
    if (action === "sync" && run.ok && importedNew > 0) {
      void emitEvent("lead.created", {
        text: `Новые лиды (${integrationId}): импортировано ${importedNew}. ${run.detail.slice(0, 300)}`,
        payload: { source: integrationId, count: importedNew },
        smtp: {
          subject: `Новые лиды: ${integrationId} — импортировано ${importedNew}`,
          lines: [`Интеграция ${integrationId}: ${run.detail.slice(0, 300)}.`, "Новые лиды размещены в первой стадии воронки — требуют разбора."]
        }
      });
    }
    if (trigger === "auto" && action === "sync") {
      if (run.ok) {
        void emitEvent("sync.finished", {
          text: `Авто-синхронизация ${integrationId} завершена. ${run.detail.slice(0, 300)}`,
          smtp: {
            subject: `Итог синхронизации: ${integrationId}`,
            lines: [run.detail.slice(0, 400)]
          }
        });
      } else {
        void emitEvent("agent.error", {
          text: `Сбой авто-синхронизации (${integrationId}). ${run.detail.slice(0, 300)}`,
          smtp: {
            subject: `Сбой авто-синхронизации: ${integrationId}`,
            lines: [`Интеграция ${integrationId}: ${run.detail.slice(0, 300)}.`, "Авто-синхронизация выполнена с ошибкой — проверьте журнал интеграций."]
          }
        });
      }
    }
    return run;
  } finally {
    releaseRunLock(integrationId);
  }
}

/* ------------------------------------------------- Честный статус (блок «честность интерфейса») */

/** Свежий порог статуса «Работает»: последний успешный прогон моложе этого — интеграция «Работает». */
export const STATUS_FRESH_MS = 24 * 60 * 60 * 1000;

export interface IntegrationStatusOptions {
  /** Журнал прогонов (по умолчанию читается из файла); подставляется в тестах. */
  runs?: readonly IntegrationRun[];
  /** Текущий момент, мс с эпохи (по умолчанию Date.now()); фиксируется в тестах. */
  now?: number;
  /** Свежий порог «Работает», мс (по умолчанию STATUS_FRESH_MS — 24 ч). */
  freshMs?: number;
  /** Есть ли сохранённые ключи (по умолчанию — проверка secrets); подставляется в тестах. */
  hasKeys?: boolean;
}

/**
 * Честный статус интеграции из истории запусков (журнал runs), а не из наличия ключей:
 *  - «Не запускалась» (idle) — нет ключей или нет прогонов этой интеграции;
 *  - «Работает» (ok) — последний прогон успешный и свежий (моложе порога, 24 ч по умолчанию);
 *  - «Давно не запускалась» (stale) — последний прогон успешный, но старше порога;
 *  - «Ошибка» (error) — последний прогон завершился ошибкой; в статусе остаётся текст ошибки
 *    и время последнего успеха (если он был) — пользователь видит, что именно сломалось.
 * Прогоны берутся только по этой интеграции; порядок в журнале — новые сверху (appendRun).
 */
export function getIntegrationStatus(integrationId: string, options: IntegrationStatusOptions = {}): IntegrationStatus {
  const runs = (options.runs ?? readRuns()).filter((r) => r.integrationId === integrationId);
  const now = options.now ?? Date.now();
  const freshMs = options.freshMs ?? STATUS_FRESH_MS;
  const hasKeys = options.hasKeys ?? credentialsOf(integrationId) !== null;
  // R5, пункт 2: hasKeys в статусе — при «idle» клиент различает «Не настроено» (без ключей)
  // и «Ключи введены, связь не проверялась» (ключи есть, прогонов не было).
  const status: IntegrationStatus = { state: "idle", lastRunAt: null, lastOkAt: null, lastError: null, freshMs, hasKeys };
  if (!hasKeys || runs.length === 0) return status;
  const sorted = [...runs].sort((a, b) => b.at - a.at);
  const last = sorted[0];
  status.lastRunAt = last.at;
  const lastOk = sorted.find((r) => r.ok);
  status.lastOkAt = lastOk?.at ?? null;
  const lastFail = sorted.find((r) => !r.ok);
  if (lastFail) status.lastError = { at: lastFail.at, message: lastFail.detail };
  // Состояние определяет последний прогон: ошибка важнее возраста успеха — пользователь должен видеть сбой.
  const state: IntegrationRunState = !last.ok ? "error" : now - last.at <= freshMs ? "ok" : "stale";
  status.state = state;
  return status;
}

/** Статусы всех карточек справочника интеграций — для маршрута журнала прогонов (один ответ на страницу). */
export function getIntegrationStatuses(): Record<string, IntegrationStatus> {
  const out: Record<string, IntegrationStatus> = {};
  for (const it of INTEGRATIONS) out[it.id] = getIntegrationStatus(it.id);
  return out;
}
