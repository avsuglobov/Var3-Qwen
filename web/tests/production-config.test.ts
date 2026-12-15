import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { assertProductionConfig, databaseUrlPassword } from "@/lib/server/production-config";
import { GET as healthRoute } from "@/app/api/health/route";
import { read } from "@/tests/helpers";

/* Этап 2 (production defaults): production не должен запускаться с отсутствующим или
   общеизвестным паролем БД; compose и пример .env не содержат слабых дефолтов;
   ошибки проверки не раскрывают значения секретов. Обработчики/функции те же,
   что вызываются при `next start`. */

let prevNodeEnv: string | undefined;

beforeEach(() => {
  prevNodeEnv = process.env.NODE_ENV;
  delete process.env.DATABASE_URL;
  delete process.env.AIWS_DB_DRIVER;
});

afterEach(() => {
  delete process.env.DATABASE_URL;
  delete process.env.AIWS_DB_DRIVER;
  const envCast = process.env as unknown as Record<string, string | undefined>;
  if (prevNodeEnv === undefined) delete envCast.NODE_ENV;
  else envCast.NODE_ENV = prevNodeEnv;
});

const setProduction = (): void => {
  (process.env as unknown as { NODE_ENV: string }).NODE_ENV = "production";
};

describe("assertProductionConfig", () => {
  it("вне production (dev, юнит-тесты) проверок нет — локальная разработка не сломана", () => {
    delete process.env.DATABASE_URL;
    expect(() => assertProductionConfig()).not.toThrow();
  });

  it("production вне postgres-драйвера (sqlite/file) — проверок нет", () => {
    setProduction();
    process.env.AIWS_DB_DRIVER = "file";
    delete process.env.DATABASE_URL;
    expect(() => assertProductionConfig()).not.toThrow();
  });

  it("production + postgres без DATABASE_URL — запуск блокируется", () => {
    setProduction();
    process.env.AIWS_DB_DRIVER = "postgres";
    delete process.env.DATABASE_URL;
    expect(() => assertProductionConfig()).toThrow(/DATABASE_URL/);
  });

  it("битый DATABASE_URL — запуск блокируется без вывода значения", () => {
    setProduction();
    process.env.AIWS_DB_DRIVER = "postgres";
    process.env.DATABASE_URL = "http://[::1"; // незакрытый IPv6 — new URL() бросает
    expect(() => assertProductionConfig()).toThrow(/DATABASE_URL не парсится/);
  });

  it("пустой пароль или общеизвестный пароль (aiws/postgres/password/12345678) — блокировка", () => {
    setProduction();
    process.env.AIWS_DB_DRIVER = "postgres";
    for (const pwd of ["", "aiws", "postgres", "password", "12345678"]) {
      process.env.DATABASE_URL = `postgresql://aiws:${pwd}@db:5432/aiws`;
      expect(() => assertProductionConfig(), `пароль «${pwd}» должен блокировать запуск`).toThrow(/общеизвестным|не задан/);
    }
  });

  it("корректный сильный пароль — запуск разрешён", () => {
    setProduction();
    process.env.AIWS_DB_DRIVER = "postgres";
    process.env.DATABASE_URL = "postgresql://aiws:9f2c1e7a4b5d8c06@db:5432/aiws";
    expect(() => assertProductionConfig()).not.toThrow();
  });

  it("ошибки проверки НЕ раскрывают значение пароля", () => {
    setProduction();
    process.env.AIWS_DB_DRIVER = "postgres";
    process.env.DATABASE_URL = "postgresql://aiws:aiws@db:5432/aiws";
    try {
      assertProductionConfig();
      expect.unreachable("должен быть брошен Error");
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      expect(message).not.toContain("postgresql://");
      expect(message).not.toContain("aiws:aiws");
    }
  });
});

describe("databaseUrlPassword", () => {
  it("извлекает пароль из URL (включая URL-encoded), без URL — null", () => {
    expect(databaseUrlPassword("postgresql://aiws:p%40ss@db:5432/aiws")).toBe("p@ss");
    expect(databaseUrlPassword("postgresql://aiws@db:5432/aiws")).toBe("");
    expect(databaseUrlPassword("garbage")).toBeNull();
  });
});

describe("production-конфигурация без слабых дефолтов (статические проверки)", () => {
  it("docker-compose.prod.yml требует POSTGRES_PASSWORD (:? — без пароля compose не запустится)", () => {
    const compose = read("../docker-compose.prod.yml");
    expect(compose).toContain("${POSTGRES_PASSWORD:?"); // жёсткое требование вместо :-aiws
    expect(compose).not.toContain("POSTGRES_PASSWORD:-aiws"); // дефолтный пароль удалён
  });

  it(".env.production.example не содержит слабого пароля по умолчанию", () => {
    const env = read("../.env.production.example");
    expect(env).not.toMatch(/^POSTGRES_PASSWORD=.+/m); // пустая строка + инструкция, не «aiws»
    expect(env).toMatch(/^POSTGRES_PASSWORD=\s*$/m);
    expect(env).toContain("openssl rand -hex");
  });

  it("web/.env.example документирует новые переменные этапа 2", () => {
    const env = read(".env.example");
    expect(env).toContain("AIWS_ALLOW_MASTER_KEY_FILE");
    expect(env).toContain("AIWS_ALLOW_OPEN_MODE");
  });
});

describe("health-check: метаданные без секретов", () => {
  it("ответ не содержит значений переменных окружения и пароль БД", async () => {
    setProduction();
    process.env.AIWS_DB_DRIVER = "postgres";
    process.env.DATABASE_URL = "postgresql://aiws:9f2c1e7a4b5d8c06@db:5432/aiws";
    const res = await healthRoute();
    const raw = JSON.stringify((await res.json()) as unknown);
    expect(raw).not.toContain("9f2c1e7a4b5d8c06");
    expect(raw).not.toContain("postgresql://");
  });
});
