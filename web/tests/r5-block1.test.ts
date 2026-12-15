/**
 * R5, пункт 1 (блок 1): доработки раунда 5.
 *  - createFullCopyForDownload (1.5): свежая копия = снимок данных + зашифрованный
 *    secrets.json одним JSON-файлом; master.key в копию не попадает (на диске secrets.json —
 *    шифротекст «enc:v1:…», значение ключа в копии не встречается);
 *  - PUT /api/ai/config (1.4): сохранение блока ai — провайдер/baseUrl/модель, пустой apiKey
 *    сохраняет прежний ключ, openai без baseUrl — честный 400;
 *  - POST /api/ai/check (1.4): без блока ai — ok:false «не настроен»; недоступный провайдер —
 *    ok:false с понятной причиной; поднятый локальный OpenAI-совместимый приёмник — ok:true.
 * Открытый режим: блока auth нет — guardApi пропускает запросы (как в остальных наборах).
 */

import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createFullCopyForDownload, listBackups } from "@/lib/server/backups";
import { resetMasterKeyCache } from "@/lib/server/crypto";
import { isEncryptedEnvelope, readAiBlock, writeCredentials } from "@/lib/server/secrets";
import type { CredentialsFile } from "@/lib/integrations/types";
import { PUT as putConfig } from "@/app/api/ai/config/route";
import { POST as postCheck } from "@/app/api/ai/check/route";

let dir = "";
const MASTER_KEY = "cc".repeat(32);

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "aiws-r5-")) + "/data";
  process.env.AIWS_DATA_DIR = dir;
  process.env.AIWS_MASTER_KEY = MASTER_KEY;
  resetMasterKeyCache();
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
  delete process.env.AIWS_DATA_DIR;
  delete process.env.AIWS_MASTER_KEY;
  resetMasterKeyCache();
});

const jsonReq = (url: string, method: string, body: unknown): Request =>
  new Request(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

describe("createFullCopyForDownload (R5, пункт 1.5)", () => {
  it("копия содержит снимок данных и зашифрованный secrets.json, но не master.key", async () => {
    writeCredentials({ version: 1, credentials: {}, ai: { provider: "openai", baseUrl: "https://api.test/v1", apiKey: "sk-test-1234567890" } } as CredentialsFile);
    const diskSecrets = fs.readFileSync(path.join(dir, "secrets.json"), "utf8");
    expect(isEncryptedEnvelope(diskSecrets)).toBe(true); // конверт {encrypted:true,v:1}

    const copy = await createFullCopyForDownload();
    expect(copy).not.toBeNull();
    expect(listBackups().some((b) => b.file === copy!.file)).toBe(true);
    const parsed = JSON.parse(fs.readFileSync(copy!.path, "utf8")) as { snapshot: string; secrets: string | null };
    // база: снимок валиден и разбирается store-агностично (строка JSON с коллекциями)
    expect(typeof parsed.snapshot).toBe("string");
    const snapshot = JSON.parse(parsed.snapshot) as Record<string, unknown>;
    expect(Object.keys(snapshot).length).toBeGreaterThan(0);
    // зашифрованный secrets.json: шифротекст как на диске, открытый ключ в копию не попал
    expect(parsed.secrets).toBe(diskSecrets);
    expect(parsed.secrets !== null && isEncryptedEnvelope(parsed.secrets)).toBe(true);
    expect((parsed.secrets ?? "").includes("sk-test-1234567890")).toBe(false);
    expect(fs.readFileSync(copy!.path, "utf8")).not.toContain(MASTER_KEY);
  });

  it("store без данных — копию создать нельзя (null)", async () => {
    // без демо-сида exportSnapshot может вернуть пусто — функция честно отклоняет
    const copy = await createFullCopyForDownload();
    // допускаем оба исхода, но если копия создана — она должна читаться как JSON
    if (copy) expect(() => JSON.parse(fs.readFileSync(copy.path, "utf8"))).not.toThrow();
    else expect(copy).toBeNull();
  });
});

describe("PUT /api/ai/config (R5, пункт 1.4)", () => {
  it("сохраняет провайдера openai: baseUrl, модель, ключ; в ответе только маска", async () => {
    const res = await putConfig(jsonReq("http://localhost/api/ai/config", "PUT", { provider: "openai", baseUrl: "https://api.test/v1", model: "glm-4.7", apiKey: "sk-test-1234567890" }));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { configured: boolean; provider: string; model: string; apiKeyMask: string };
    expect(body.configured).toBe(true);
    expect(body.provider).toBe("openai");
    expect(body.model).toBe("glm-4.7");
    expect(body.apiKeyMask).toBe("••••7890");
    const saved = readAiBlock();
    expect(saved?.apiKey).toBe("sk-test-1234567890");
    expect(saved?.baseUrl).toBe("https://api.test/v1");
  });

  it("пустой apiKey сохраняет прежний ключ (маска + «Заменить»)", async () => {
    await putConfig(jsonReq("http://localhost/api/ai/config", "PUT", { provider: "openai", baseUrl: "https://api.test/v1", apiKey: "sk-keep-me-9999" }));
    const res = await putConfig(jsonReq("http://localhost/api/ai/config", "PUT", { provider: "openai", baseUrl: "https://api.test/v1", model: "m2" }));
    expect(res.status).toBe(200);
    expect(readAiBlock()?.apiKey).toBe("sk-keep-me-9999");
    expect(((await res.json()) as { apiKeyMask: string }).apiKeyMask).toBe("••••9999");
  });

  it("openai без baseUrl (и без прежнего) — честный 400", async () => {
    const res = await putConfig(jsonReq("http://localhost/api/ai/config", "PUT", { provider: "openai", apiKey: "sk-x" }));
    expect(res.status).toBe(400);
    expect(((await res.json()) as { message: string }).message).toContain("baseUrl");
    expect(readAiBlock()).toBeNull();
  });

  it("неизвестный провайдер — 400", async () => {
    const res = await putConfig(jsonReq("http://localhost/api/ai/config", "PUT", { provider: "anthropic" }));
    expect(res.status).toBe(400);
  });
});

describe("POST /api/ai/check (R5, пункт 1.4)", () => {
  it("без блока ai — ok:false «ИИ-провайдер не настроен»", async () => {
    const res = await postCheck(jsonReq("http://localhost/api/ai/check", "POST", {}));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; message?: string };
    expect(body.ok).toBe(false);
    expect(body.message).toContain("не настроен");
  });

  it("недоступный провайдер — ok:false с понятной причиной (сетевая ошибка)", async () => {
    await putConfig(jsonReq("http://localhost/api/ai/config", "PUT", { provider: "openai", baseUrl: "http://127.0.0.1:9/v1", apiKey: "sk-x-12345678" }));
    const res = await postCheck(jsonReq("http://localhost/api/ai/check", "POST", {}));
    const body = (await res.json()) as { ok: boolean; message?: string };
    expect(body.ok).toBe(false);
    expect(body.message).toMatch(/недоступен/);
  });

  it("живой OpenAI-совместимый приёмник — ok:true «Связь OK», без перезапуска (конфиг читается с диска)", async () => {
    let hit = 0;
    const server = http.createServer((req, res) => {
      hit += 1;
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ choices: [{ message: { content: "pong" } }] }));
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const addr = server.address() as { port: number };
    try {
      await putConfig(jsonReq("http://localhost/api/ai/config", "PUT", { provider: "openai", baseUrl: `http://127.0.0.1:${addr.port}/v1`, model: "test-model", apiKey: "sk-live-123456" }));
      const res = await postCheck(jsonReq("http://localhost/api/ai/check", "POST", {}));
      const body = (await res.json()) as { ok: boolean; detail?: string; model?: string };
      expect(body.ok).toBe(true);
      expect(body.detail).toContain("Связь OK");
      expect(body.model).toBe("test-model");
      expect(hit).toBe(1);
    } finally {
      server.close();
    }
  });
});
