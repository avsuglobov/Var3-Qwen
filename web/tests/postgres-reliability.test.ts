import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPostgresDriverSingleton } from "@/lib/server/storage/postgres";
import { runWithWorkspace } from "@/lib/server/workspaces/context";

/* Этап 2 — надёжность записи PostgreSQL (write-behind): ретраи временных ошибок с
   классификацией, writeHealth-телеметрия, flush() с честной ошибкой о несохранённых
   операциях, close() дожидается очереди. Реальные отказы — закрытый TCP-порт (не моки pg).
   ВАЖНО: ретраи и flush НЕ делают запись долговечной до COMMIT — это честное ограничение
   write-behind, полное устранение вынесено в Часть II (Durable Storage). */

const envRetry = { AIWS_PG_WRITE_RETRIES: "1", AIWS_PG_WRITE_RETRY_DELAY_MS: "10" };

/* П-1 (fix): URL живого PostgreSQL захвачен ПРИ ЗАГРУЗКЕ МОДУЛЯ — до любых beforeEach/
   afterEach. Раньше live-блок перечитывал process.env в момент выполнения, но afterEach
   предыдущих юнит-кейсов уже удалял DATABASE_URL/TEST_DATABASE_URL → livePgUrl() возвращал
   null, suite самовыключался и засчитывался как passed (в том числе в CI с живым PostgreSQL 16).
   Паттерн как в postgres-tenancy.test.ts: захват на загрузке + TCP-проверка + describe.skipIf. */
const LIVE_URL = process.env.TEST_DATABASE_URL ?? "";
/* AIWS_PG_LIVE_REQUIRED=1 (CI): живая БД обязательна — при недоступности шаг ПАДАЕТ,
   зелёный CI при фактическом пропуске live-suite невозможен. Локально без флага —
   честный видимый пропуск (skipped), как в postgres-tenancy. */
const liveRequired = process.env.AIWS_PG_LIVE_REQUIRED === "1";

let pgUrl: string | null = null;
let closedPort = 0;
let server: net.Server | null = null;

beforeEach(() => {
  // Сброс синглтона драйвера между кейсами (тот же приём, что postgres-tenancy).
  delete (globalThis as unknown as { __aiwsPgDriver?: unknown }).__aiwsPgDriver;
  process.env.AIWS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "aiws-pg-rel-"));
  Object.assign(process.env, envRetry);
});

afterEach(() => {
  server?.close();
  server = null;
  fs.rmSync(process.env.AIWS_DATA_DIR ?? ".", { recursive: true, force: true });
  delete process.env.AIWS_DATA_DIR;
  for (const k of ["AIWS_PG_WRITE_RETRIES", "AIWS_PG_WRITE_RETRY_DELAY_MS", "AIWS_DB_DRIVER", "DATABASE_URL", "TEST_DATABASE_URL"]) {
    delete process.env[k];
  }
  pgUrl = null;
  closedPort = 0;
});

/** Свободный порт, который затем «закрывается» — реальный ECONNREFUSED для pg-пула. */
const reserveClosedPort = async (): Promise<number> => {
  const srv = net.createServer();
  await new Promise<void>((resolve) => srv.listen(0, "127.0.0.1", resolve));
  const port = (srv.address() as net.AddressInfo).port;
  await new Promise<void>((resolve) => srv.close(() => resolve()));
  return port;
};

/** Живой PostgreSQL из окружения (TEST_DATABASE_URL/DATABASE_URL), захваченный при загрузке
 *  модуля (П-1): TCP-проверка доступности; false — переменной нет или сервер не поднят. */
const livePgReady = async (url: string): Promise<boolean> => {
  if (!url) return false;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  return await new Promise((resolve) => {
    const sock = net.connect(Number(parsed.port || 5432), parsed.hostname, () => {
      sock.destroy();
      resolve(true);
    });
    sock.on("error", () => resolve(false));
    sock.setTimeout(1500, () => {
      sock.destroy();
      resolve(false);
    });
  });
};

const liveReady = await livePgReady(LIVE_URL);

describe("ошибки записи и телеметрия (закрытый TCP-порт — реальный отказ)", () => {
  it("ошибка записи обнаруживается: flush() бросает честную ошибку, writeHealth показывает failed", async () => {
    closedPort = await reserveClosedPort();
    pgUrl = `postgresql://aiws:secret@127.0.0.1:${closedPort}/aiws`;
    const driver = createPostgresDriverSingleton(pgUrl);
    runWithWorkspace("default", () => driver.setItem("aiws-db-v2", JSON.stringify({ ok: true })));
    // flush честно бросает (init недоступной БД или перечень несохранённых операций).
    await expect(driver.flush()).rejects.toThrow();
    // Фоновый drain фиксирует несохранившиеся операции в телеметрии (после ретраев).
    await vi.waitFor(() => expect(driver.writeHealth().failed).toBeGreaterThan(0), { timeout: 5000, interval: 50 });
    const health = driver.writeHealth();
    expect(health.pending).toBe(0); // очередь разряжена (пусть и с ошибками)
    expect(health.lastFailedLabel).toContain("kv default/aiws-db-v2");
    expect(health.retries).toBeGreaterThan(0); // разрыв соединения — временная ошибка, был повтор
    await expect(driver.flush()).rejects.toThrow(); // последующий пустой drain не должен забывать потерянную запись
    expect(driver.writeHealth().failed).toBeGreaterThan(0);
    expect(JSON.stringify(health)).not.toContain("secret"); // телеметрия без секретов
  }, 15000);

  it("ошибки конфигурации/данных НЕ ретраятся бессмысленно (классификация)", async () => {
    const { isRetryableWriteError } = await import("@/lib/server/storage/postgres");
    // Временные: разрыв соединения и коды PostgreSQL соединений/deadlock/serialization.
    expect(isRetryableWriteError({ message: "connect ECONNREFUSED 127.0.0.1:5432" })).toBe(true);
    expect(isRetryableWriteError({ code: "40001", message: "could not serialize access" })).toBe(true);
    expect(isRetryableWriteError({ code: "40P01", message: "deadlock detected" })).toBe(true);
    expect(isRetryableWriteError({ code: "57P03", message: "could not connect" })).toBe(true);
    // PostgreSQL 55000 is retryable only for the explicit ALLOW_CONNECTIONS outage;
    // other object_not_in_prerequisite_state errors remain non-retryable.
    expect(isRetryableWriteError({
      code: "55000",
      message: 'database "aiws_test" is not currently accepting connections'
    })).toBe(true);
    expect(isRetryableWriteError({ code: "55000", message: "object is in an invalid state" })).toBe(false);
    // НЕ временные: ограничения, некорректные данные, конфигурация — повторов нет.
    expect(isRetryableWriteError({ code: "23505", message: "duplicate key value" })).toBe(false);
    expect(isRetryableWriteError({ code: "23503", message: "foreign key violation" })).toBe(false);
    expect(isRetryableWriteError({ code: "22P02", message: "invalid text representation" })).toBe(false);
    expect(isRetryableWriteError({ code: "42P01", message: "relation does not exist" })).toBe(false);
    expect(isRetryableWriteError({ code: "3D000", message: "database does not exist" })).toBe(false);
    expect(isRetryableWriteError(null)).toBe(false);
  });

  it("при исчерпании ретраев операция честно попадает в failed (AIWS_PG_WRITE_RETRIES=0 — повторов нет)", async () => {
    closedPort = await reserveClosedPort();
    pgUrl = `postgresql://aiws:secret@127.0.0.1:${closedPort}/aiws`;
    delete (globalThis as unknown as { __aiwsPgDriver?: unknown }).__aiwsPgDriver;
    process.env.AIWS_PG_WRITE_RETRIES = "0";
    const driverNoRetry = createPostgresDriverSingleton(pgUrl);
    runWithWorkspace("default", () => driverNoRetry.setItem("k", JSON.stringify(1)));
    await expect(driverNoRetry.flush()).rejects.toThrow();
    await vi.waitFor(() => expect(driverNoRetry.writeHealth().failed).toBeGreaterThan(0), { timeout: 5000, interval: 50 });
    const health = driverNoRetry.writeHealth();
    expect(health.retries).toBe(0); // ретраи выключены — повторов нет
  }, 15000);

  it("close() дожидается очереди и закрывает пул — повторный close безопасен", async () => {
    closedPort = await reserveClosedPort();
    pgUrl = `postgresql://aiws:secret@127.0.0.1:${closedPort}/aiws`;
    const driver = createPostgresDriverSingleton(pgUrl);
    runWithWorkspace("default", () => driver.setItem("aiws-db-v2", JSON.stringify({ v: 1 })));
    await driver.close(); // дожидается drain (с ошибками на закрытом порту), затем pool.end()
    await expect(driver.flush()).rejects.toThrow(); // пул закрыт — операции не «успешны молча»
  }, 15000);

  it("конкурентные записи одного ключа: зеркало хранит последнюю запись, очередь сохраняет порядок", async () => {
    closedPort = await reserveClosedPort();
    pgUrl = `postgresql://aiws:secret@127.0.0.1:${closedPort}/aiws`;
    const driver = createPostgresDriverSingleton(pgUrl);
    runWithWorkspace("default", () => {
      driver.setItem("aiws-db-v2", JSON.stringify({ v: 1 }));
      driver.setItem("aiws-db-v2", JSON.stringify({ v: 2 }));
      driver.setItem("aiws-db-v2", JSON.stringify({ v: 3 }));
    });
    expect(driver.getItem("aiws-db-v2")).toBe(JSON.stringify({ v: 3 })); // last-writer-wins в зеркале
    await expect(driver.flush()).rejects.toThrow(); // порт закрыт — честный отказ, не «молчаливый успех»
    await vi.waitFor(() => expect(driver.writeHealth().failed).toBeGreaterThan(0), { timeout: 5000, interval: 50 });
    expect(driver.writeHealth().pending).toBe(0);
  }, 15000);
});

/* Live-suite (П-1): доступность решается на загрузке модуля по LIVE_URL — afterEach
   юнит-кейсов больше не может самовыключить live-проверки. Пропуск виден как skipped
   (а не «passed» с console.warn), при AIWS_PG_LIVE_REQUIRED=1 недоступность — ошибка. */
if (!liveReady && liveRequired) {
  describe("успешная запись (только с живым PostgreSQL)", () => {
    it("живой PostgreSQL обязателен (AIWS_PG_LIVE_REQUIRED=1) — CI падает вместо пропуска", () => {
      throw new Error(
        LIVE_URL
          ? "Живой PostgreSQL недоступен: TEST_DATABASE_URL/DATABASE_URL заданы, но сервер не отвечает — live-suite обязателен (AIWS_PG_LIVE_REQUIRED=1), пропуск недопустим"
          : "Живой PostgreSQL не настроен: TEST_DATABASE_URL/DATABASE_URL не заданы — live-suite обязателен (AIWS_PG_LIVE_REQUIRED=1), пропуск недопустим"
      );
    });
  });
} else if (!liveReady) {
  console.warn(
    "[postgres-reliability] живой PostgreSQL недоступен (TEST_DATABASE_URL/DATABASE_URL) — live-suite пропущен и виден как skipped; юнит-тесты НЕ заменяют integration на реальной БД"
  );
}

describe.skipIf(!liveReady)("успешная запись (только с живым PostgreSQL)", () => {
  it("запись сохраняется и читается после перезапуска драйвера; writeHealth без ошибок", async () => {
    process.env.AIWS_DB_DRIVER = "postgres";
    process.env.DATABASE_URL = LIVE_URL;
    const driver = createPostgresDriverSingleton(LIVE_URL);
    await driver.whenReady();
    runWithWorkspace("default", () => driver.setItem("aiws-pg-rel-check", JSON.stringify({ at: Date.now(), value: "persisted" })));
    await driver.flush();
    expect(driver.writeHealth().failed).toBe(0);
    expect(driver.writeHealth().pending).toBe(0);
    // Имитация перезапуска процесса: пул закрыт, синглтон сброшен, состояние читается из БД заново.
    await driver.close();
    delete (globalThis as unknown as { __aiwsPgDriver?: unknown }).__aiwsPgDriver;
    const driver2 = createPostgresDriverSingleton(LIVE_URL);
    await driver2.whenReady();
    expect(driver2.getItem("aiws-pg-rel-check")).toContain("persisted");
    runWithWorkspace("default", () => driver2.removeItem("aiws-pg-rel-check"));
    await driver2.flush();
    await driver2.close();
  }, 30000);
});
