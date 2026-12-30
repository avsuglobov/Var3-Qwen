import net from "node:net";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { beforeEach, describe, expect, it } from "vitest";
import { STORAGE_KEY } from "@/lib/api/local-adapter";
import { blobId } from "@/lib/server/storage";
import { createPostgresDriverSingleton } from "@/lib/server/storage/postgres";
import { runWithWorkspace } from "@/lib/server/workspaces/context";

/* P0-1 (разрешённый hotfix): запись пользовательской настройки `aiws-pref:*` через
   driver.setItem запускала gcBlobs(ws, refs) с ПУСТЫМ списком ссылок (конверт настроек
   не содержит CONVERSATIONS/EMAILS/TG_MESSAGES) и удаляла ВСЕ вложения workspace.
   Сценарий теста повторяет маршрут /api/user-prefs/[key] → prefs.writePref →
   driver.setItem(`aiws-pref:<user>:<key>`): сохранить снимок с вложением → убедиться,
   что blob есть в PostgreSQL → записать настройку → blob обязан остаться → имитация
   перезапуска (закрытый пул, сброшенный синглтон, загрузка из БД) → вложение читается
   и содержимое не повреждено. Отдельная ветка проверяет, что GC НЕ сломан: обновление
   снимка без вложения по-прежнему удаляет неиспользуемый blob.

   Гигиена тестовой БД (безопасная очистка):
   1) workspace уникален для каждого запуска (`gc-prefs-<randomUUID>`) — повторные и
      параллельные прогоны не конфликтуют, чужие данные (в т.ч. workspace с фиксированным
      id) тест не удаляет никогда;
   2) очистка двухэтапная и гарантированная (try/finally):
      Этап A — прекращение активности: закрываются ВСЕ созданные тестом драйверы через
      предусмотренное API close() (drain очереди + pool.end()); ошибка close() хотя бы
      одного драйвера делает результат «unsafe» и ПОЛНОСТЬЮ останавливает очистку —
      Этап B (удаление workspace) не выполняется вовсе, потому что активность такого
      драйвера не доказано прекращена (возможны отложенные записи уже после DELETE);
      Этап B — независимая очистка: отдельное pg-соединение (НЕ драйвер, НЕ синглтон)
      выполняет DELETE FROM workspaces WHERE id = $1 (CASCADE) — только UUID текущего
      запуска, — затем верифицирует отсутствие workspace и его строк в workspace_kv,
      blobs и прочих FK-таблицах; cleanup-клиент закрывается в finally. Пока все
      драйверы не закрыты, DELETE не выполняется — close() мог бы долить отложенные
      записи поверх удаления;
   3) ошибки очистки не глотаются молча: при успешном теле теста они становятся ошибкой
      теста, при падении тела — логируются рядом с основной ошибкой; unsafe-результат
      (не удалось корректно закрыть драйвер) завершает тест явной ошибкой с указанием
      возможных остатков.

   Паттерн live-БД как в postgres-reliability/postgres-tenancy: URL захватывается при
   загрузке модуля, доступность — TCP-проверкой, без живого PostgreSQL suite честно
   пропускается (skipIf), mock-тест за реальную интеграцию не выдаётся. */

type PgDriver = ReturnType<typeof createPostgresDriverSingleton>;

const LIVE_URL = process.env.TEST_DATABASE_URL ?? "";

function livePgReady(url: string): Promise<boolean> {
  if (!url) return Promise.resolve(false);
  return new Promise((resolve) => {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      resolve(false);
      return;
    }
    const sock = net.connect(Number(parsed.port || 5432), parsed.hostname, () => {
      sock.destroy();
      resolve(true);
    });
    sock.on("error", () => resolve(false));
    sock.setTimeout(2000, () => {
      sock.destroy();
      resolve(false);
    });
  });
}

const liveReady = await livePgReady(LIVE_URL);
if (!liveReady && process.env.AIWS_PG_LIVE_REQUIRED === "1") {
  throw new Error("AIWS_PG_LIVE_REQUIRED=1, but the disposable PostgreSQL suite database is unavailable");
}
if (!liveReady) {
  console.warn(
    "[postgres-blob-gc] живой PostgreSQL недоступен (TEST_DATABASE_URL/DATABASE_URL) — suite пропущен и виден как skipped; юнит-мок реальную интеграцию не заменяет"
  );
}

/* ---------------------------------------------------------------- очистка тестовых артефактов */

/** Таблицы схемы с FK workspace_id → workspaces ON DELETE CASCADE (pg-migrations.ts);
   messages удаляется каскадом через составной FK на conversations — проверяется отдельно. */
const CHILD_TABLES = ["workspace_members", "conversations", "messages", "leads", "events", "blobs", "workspace_kv", "search_docs"] as const;

/** Минимальный интерфейс cleanup-соединения: достаточно pg.Client, допускает подмену
   в сценариях проверки ошибок (временный файл сценариев). */
export interface CleanupClient {
  connect(): Promise<unknown>;
  query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[]; rowCount: number | null }>;
  end(): Promise<unknown>;
}

export interface CleanupArtifacts {
  /** Все драйверы, созданные тестом (регистрация ДО whenReady). */
  drivers: PgDriver[];
  /** Драйверы, закрытые самим сценарием (имитация перезапуска) — повторно не закрываются. */
  closedByTest: Set<PgDriver>;
}

export interface CleanupResult {
  /** Ошибки закрытия драйверов (Этап A): непустой список ⇒ unsafe. */
  closeErrors: unknown[];
  /** Ошибки независимой очистки (Этап B): DELETE, верификация, закрытие cleanup-клиента. */
  cleanupErrors: unknown[];
  /** Выполнен ли DELETE FROM workspaces (без учёта результата верификации). */
  deleted: boolean;
  /** Активность хотя бы одного драйвера не доказано прекращена — удаление было небезопасным. */
  unsafe: boolean;
}

/* Этап A + Этап B. Экспортирован для проверки сценариев ошибок (временный test-файл);
   в репозитории используется только этим suite. */
export async function cleanupTestWorkspace(
  WS: string,
  artifacts: CleanupArtifacts,
  url: string,
  makeClient: () => CleanupClient = () => new Client({ connectionString: url })
): Promise<CleanupResult> {
  const closeErrors: unknown[] = [];

  /* Этап A. Прекращение активности тестовых драйверов: предусмотренное API close()
     (drain очереди персистентности с ретраями → pool.end). Закрытие каждого драйвера
     выполняется независимо: ошибка одного не мешает закрыть остальные. Драйвер,
     закрытый сценарием, повторно не закрывается. Пока все попытки закрытия не
     завершились, workspace НЕ удаляется. */
  for (const d of [...artifacts.drivers]) {
    if (artifacts.closedByTest.has(d)) continue;
    try {
      await d.close();
    } catch (e) {
      closeErrors.push(e instanceof Error ? new Error(`close драйвера завершился ошибкой: ${e.message}`) : e);
    }
  }
  artifacts.drivers.length = 0;
  // Закрытый драйвер не должен остаться в глобальном кэше синглтона процесса.
  const globalPg = globalThis as unknown as { __aiwsPgDriver?: unknown };
  if (closeErrors.length === 0 && globalPg.__aiwsPgDriver !== undefined) {
    // кэш может ссылаться только на драйвер этого теста (beforeEach сбрасывает его);
    // удаляем, чтобы закрытый экземпляр не был переиспользован следующим кейсом
    delete globalPg.__aiwsPgDriver;
  }

  /* Критическое условие: ошибка закрытия хотя бы одного драйвера НЕ доказывает
     прекращение его активности — он способен выполнить отложенные записи уже ПОСЛЕ
     удаления workspace и создать строки поверх пустых ссылок. Безопасность данных
     важнее автоматической уборки тестовых артефактов: Этап B не начинается вообще —
     cleanup-клиент не создаётся, DELETE FROM workspaces и запросы верификации не
     выполняются. Остаток workspace этого запуска остаётся в БД намеренно: его id
     и причина выводятся в отчёт для ручной проверки и удаления. */
  if (closeErrors.length > 0) {
    console.error(
      `[postgres-blob-gc] cleanup прерван (unsafe): активность драйвера не доказано прекращена, workspace ${WS} НЕ удалён — ручная проверка и удаление после подтверждения отсутствия активных writers`
    );
    return { closeErrors, cleanupErrors: [], deleted: false, unsafe: true };
  }

  /* Этап B. Независимая очистка: отдельное pg-соединение (не драйвер, не синглтон)
     удаляет ТОЛЬКО workspace текущего запуска и верифицирует отсутствие следов;
     соединение закрывается в finally даже при ошибке запроса. */
  const cleanupErrors: unknown[] = [];
  let deleted = false;
  let client: CleanupClient | undefined;
  try {
    client = makeClient();
    await client.connect();
    await client.query("DELETE FROM workspaces WHERE id = $1", [WS]);
    deleted = true;
    const wsLeft = await client.query("SELECT count(*)::int AS n FROM workspaces WHERE id = $1", [WS]);
    if (Number(wsLeft.rows[0]?.n ?? -1) !== 0) {
      cleanupErrors.push(new Error(`workspace ${WS} существует после DELETE (строк: ${String(wsLeft.rows[0]?.n)})`));
    }
    for (const table of CHILD_TABLES) {
      const r = await client.query(`SELECT count(*)::int AS n FROM ${table} WHERE workspace_id = $1`, [WS]);
      const n = Number(r.rows[0]?.n ?? -1);
      if (n !== 0) {
        cleanupErrors.push(new Error(`в ${table} остались строки workspace ${WS}: ${n}`));
      }
    }
  } catch (e) {
    cleanupErrors.push(e);
  } finally {
    if (client) {
      try {
        await client.end();
      } catch (e) {
        cleanupErrors.push(e instanceof Error ? new Error(`закрытие cleanup-соединения завершилось ошибкой: ${e.message}`) : e);
      }
    }
  }

  return { closeErrors, cleanupErrors, deleted, unsafe: closeErrors.length > 0 };
}

/** Финализация: собрать основную ошибку теста и ошибки очистки в одно честное решение.
   Возвращает ошибку для throw или undefined, если всё чисто. */
export function finalizeCleanup(testError: unknown, WS: string, result: CleanupResult): unknown {
  const problems: string[] = [];
  const describe = (e: unknown): string => (e instanceof Error ? e.message : String(e));
  for (const e of result.closeErrors) problems.push(`закрытие драйвера: ${describe(e)}`);
  for (const e of result.cleanupErrors) problems.push(`очистка: ${describe(e)}`);
  if (result.unsafe) {
    problems.push(`активность драйвера не доказано прекращена — данные workspace ${WS} (workspace_kv, blobs) могли остаться в БД`);
  }
  if (testError !== undefined) {
    if (problems.length > 0) {
      // Не маскируем основную ошибку теста, но и не скрываем сбой очистки молча.
      console.error(`[postgres-blob-gc] проблемы очистки workspace ${WS} (основная ошибка теста ниже): ${problems.join("; ")}`);
    }
    return testError;
  }
  if (problems.length > 0) {
    return new Error(`очистка workspace ${WS} небезопасна/ошибочна: ${problems.join("; ")}`);
  }
  return undefined;
}

/* ------------------------------------------------------------------ сценарий P0-1 */

describe.skipIf(!liveReady)("GC blobs PostgreSQL: запись aiws-pref не удаляет вложения (P0-1)", () => {
  beforeEach(() => {
    // Сброс синглтона драйвера между кейсами (тот же приём, что postgres-reliability).
    delete (globalThis as unknown as { __aiwsPgDriver?: unknown }).__aiwsPgDriver;
  });

  it("настройка aiws-pref:* не выметает blobs; вложение цело после перезапуска драйвера; GC по-прежнему удаляет неиспользуемые blobs", async () => {
    // Уникальный workspace на этот запуск: повторные и параллельные прогоны не
    // пересекаются, данные фиксированных workspace теста не удаляются никогда.
    const WS = `gc-prefs-${randomUUID()}`;
    const globalPg = globalThis as unknown as { __aiwsPgDriver?: unknown };
    const drivers: PgDriver[] = []; // все драйверы, созданные этим тестом
    const closedByTest = new Set<PgDriver>(); // закрытые самим сценарием (имитация перезапуска)

    const newDriver = async (): Promise<PgDriver> => {
      const d = createPostgresDriverSingleton(LIVE_URL);
      drivers.push(d); // в реестр ДО whenReady: закроется в finally даже при сбое инициализации
      await d.whenReady();
      return d;
    };

    let testError: unknown;
    try {
      const driver = await newDriver();

      /* 1–2. Снимок workspace с вложением (формат aiws-db-v2, ключ именованного workspace
         с суффиксом `@@ws:` — так движок пишет снимок через withWorkspaceNamespace). */
      const content = Buffer.from("Содержимое вложения P0-1: должно пережить запись пользовательской настройки", "utf8");
      const snapshotKey = `${STORAGE_KEY}@@ws:${WS}`;
      const snapshotJson = JSON.stringify({
        version: 2,
        CONVERSATIONS: [
          {
            id: "CNV-GC-1",
            messages: [
              {
                from: "client",
                text: "сообщение с вложением",
                attachments: [{ name: "attachment.txt", size: content.length, mime: "text/plain", data: content.toString("base64") }]
              }
            ]
          }
        ]
      });
      runWithWorkspace(WS, () => driver.setItem(snapshotKey, snapshotJson));
      await driver.flush();

      /* 3. Blob существует: в зеркале драйвера и физически в таблице blobs PostgreSQL. */
      const id = blobId(content);
      expect(runWithWorkspace(WS, () => driver.getBlob(id))).not.toBeNull();
      const blobRow = await driver.query("SELECT id FROM blobs WHERE workspace_id = $1 AND id = $2", [WS, id]);
      expect(blobRow.rows).toHaveLength(1);

      /* 4. Запись пользовательской настройки — ровно как /api/user-prefs/[key] →
         prefs.writePref: driver.setItem(`aiws-pref:<user>:<key>`, конверт {value, updatedAt}). */
      runWithWorkspace(WS, () =>
        driver.setItem("aiws-pref:user-gc:nav-layout", JSON.stringify({ value: { collapsed: true }, updatedAt: new Date().toISOString() }))
      );
      await driver.flush();

      /* 5. Blob всё ещё существует — на старой реализации gcBlobs(ws, пустые refs) уже
         удалил его из зеркала и таблицы blobs, и эта проверка падала. */
      expect(runWithWorkspace(WS, () => driver.getBlob(id))).not.toBeNull();
      const blobRowAfterPref = await driver.query("SELECT id FROM blobs WHERE workspace_id = $1 AND id = $2", [WS, id]);
      expect(blobRowAfterPref.rows).toHaveLength(1);

      /* 6. Имитация перезапуска: пул закрыт (close() сам дожидается очереди), синглтон
         сброшен — состояние загружается из PostgreSQL заново (как в postgres-reliability). */
      await driver.close();
      closedByTest.add(driver);
      delete globalPg.__aiwsPgDriver;
      const driver2 = await newDriver();

      /* 7–8. Снимок читается, вложение доступно, содержимое не повреждено (blob: → base64). */
      const stored = runWithWorkspace(WS, () => driver2.getItem(snapshotKey)) as string;
      const parsed = JSON.parse(stored) as { CONVERSATIONS: { messages: { attachments: { data?: string }[] }[] }[] };
      const restored = parsed.CONVERSATIONS[0]!.messages[0]!.attachments[0]!.data ?? "";
      expect(Buffer.from(restored, "base64").equals(content)).toBe(true);
      // и сам blob физически на месте в новой инстанции
      expect(runWithWorkspace(WS, () => driver2.getBlob(id))).not.toBeNull();

      /* GC не сломан исправлением: обновление снимка БЕЗ вложения удаляет неиспользуемый blob
         (зеркало + DELETE из blobs) — регрессия логики сборки мусора исключена. */
      runWithWorkspace(
        WS,
        () =>
          driver2.setItem(
            snapshotKey,
            JSON.stringify({ version: 2, CONVERSATIONS: [{ id: "CNV-GC-1", messages: [{ from: "client", text: "вложение удалено", attachments: [] }] }] })
          )
      );
      await driver2.flush();
      expect(runWithWorkspace(WS, () => driver2.getBlob(id))).toBeNull();
      const blobRowAfterGc = await driver2.query("SELECT id FROM blobs WHERE workspace_id = $1 AND id = $2", [WS, id]);
      expect(blobRowAfterGc.rows).toHaveLength(0);

      // Ни данные, ни драйверы здесь не трогаем: делает finally (Этап A + Этап B).
    } catch (e) {
      testError = e;
    } finally {
      /* Двухэтапная очистка при любом исходе: сначала прекращается активность ВСЕХ
         драйверов теста (Этап A), и только затем отдельное соединение удаляет workspace
         (Этап B) — close() другого драйвера физически не может долить записи поверх
         удаления. Ошибки очистки поверх ошибки тела логируются, при чистом теле —
         становятся ошибкой теста. */
      const result = await cleanupTestWorkspace(WS, { drivers, closedByTest }, LIVE_URL);
      const finalError = finalizeCleanup(testError, WS, result);
      if (finalError !== undefined) {
        testError = finalError;
      }
    }
    if (testError !== undefined) throw testError;
  }, 30000);
});
