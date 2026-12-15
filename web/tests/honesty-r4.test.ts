import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adapterOf } from "@/lib/integrations/adapters";
import type { IntegrationRun } from "@/lib/integrations/types";
import { INTEGRATIONS } from "@/lib/mock-data/reference";
import { LOW_SAMPLE_HINT, MIN_SAMPLE, pluralRu } from "@/components/analytics/percent-with-sample";
import { analyticsKpis, dialogReview } from "@/lib/selectors/analytics";
import { integrationRunStateText, integrationRunStateTone } from "@/lib/selectors/system";
import { salesConversions } from "@/lib/selectors/sales";
import type { Conversation, Lead } from "@/lib/schemas";
import { getIntegrationStatus, getIntegrationStatuses, STATUS_FRESH_MS } from "@/lib/server/integrations";
import { appendRun } from "@/lib/server/runs";
import { saveCredentials } from "@/lib/server/secrets";

/* Блок «честность интерфейса» (R4): статус интеграции из истории прогонов (а не по наличию
   ключей), пометка available у карточек без адаптера, честный процент с размером выборки.
   Сеть не трогается — статусы считаются на фикстурах прогонов, ключи подставляются флагом. */

const HOUR = 60 * 60 * 1000;

/** Фикстура прогона: минимальный валидный IntegrationRun. */
const run = (patch: Partial<IntegrationRun>): IntegrationRun => ({
  id: `run-${Math.random().toString(36).slice(2, 8)}`,
  integrationId: "int-api",
  action: "sync",
  ok: true,
  detail: "HTTP 200, ответ 10 Б",
  status: 200,
  latencyMs: 42,
  at: Date.now(),
  trigger: "manual",
  ...patch
});

let dataDir: string;
beforeEach(() => {
  dataDir = mkdtempSync(path.join(os.tmpdir(), "aiws-honesty-"));
  process.env.AIWS_DATA_DIR = dataDir;
});
afterEach(() => {
  rmSync(dataDir, { recursive: true, force: true });
  delete process.env.AIWS_DATA_DIR;
});

describe("честный статус интеграции из журнала прогонов (getIntegrationStatus)", () => {
  const now = 1_700_000_000_000;

  it("нет прогонов — «Не запускалась» (idle), времени и ошибки нет", () => {
    const s = getIntegrationStatus("int-api", { runs: [], now, hasKeys: true });
    expect(s.state).toBe("idle");
    expect(s.lastRunAt).toBeNull();
    expect(s.lastOkAt).toBeNull();
    expect(s.lastError).toBeNull();
    // R5, пункт 2: hasKeys в статусе — idle различает «Не настроено» и «Ключи введены, связь не проверялась»
    expect(s.hasKeys).toBe(true);
    expect(integrationRunStateText(s.state, s.hasKeys)).toBe("Ключи введены, связь не проверялась");
  });

  it("нет ключей — idle c hasKeys:false («Не настроено»), даже если в журнале что-то осталось", () => {
    const s = getIntegrationStatus("int-api", { runs: [run({ at: now - HOUR })], now, hasKeys: false });
    expect(s.state).toBe("idle");
    expect(s.lastRunAt).toBeNull();
    expect(s.hasKeys).toBe(false);
    expect(integrationRunStateText(s.state, s.hasKeys)).toBe("Не настроено");
  });

  it("integrationRunStateText: hasKeys не передан — прежнее «Не запускалась» (совместимость)", () => {
    expect(integrationRunStateText("idle")).toBe("Не запускалась");
    expect(integrationRunStateText("ok")).toBe("Работает");
    expect(integrationRunStateText("error")).toBe("Ошибка");
    expect(integrationRunStateText("stale")).toBe("Давно не запускалась");
  });

  it("последний прогон успешный и свежий (≤ 24 ч) — «Работает» (ok), время прогона показывается", () => {
    const s = getIntegrationStatus("int-api", { runs: [run({ at: now - 2 * HOUR })], now, hasKeys: true });
    expect(s.state).toBe("ok");
    expect(s.lastRunAt).toBe(now - 2 * HOUR);
    expect(s.lastOkAt).toBe(now - 2 * HOUR);
    expect(s.lastError).toBeNull();
  });

  it("успех старше порога — «Давно не запускалась» (stale), а не «Работает»", () => {
    const stale = getIntegrationStatus("int-api", { runs: [run({ at: now - STATUS_FRESH_MS - HOUR })], now, hasKeys: true });
    expect(stale.state).toBe("stale");
    expect(stale.lastOkAt).toBe(now - STATUS_FRESH_MS - HOUR);
  });

  it("последний прогон с ошибкой — «Ошибка» (error) с текстом ошибки; последний успех остаётся виден", () => {
    const okAt = now - 3 * 24 * HOUR;
    const failAt = now - HOUR;
    const s = getIntegrationStatus("int-api", {
      runs: [run({ at: failAt, ok: false, detail: "Внешний сервис ответил HTTP 500" }), run({ at: okAt })],
      now,
      hasKeys: true
    });
    expect(s.state).toBe("error");
    expect(s.lastError?.message).toBe("Внешний сервис ответил HTTP 500");
    expect(s.lastError?.at).toBe(failAt);
    expect(s.lastOkAt).toBe(okAt);
  });

  it("прогоны чужих интеграций не смешиваются: статус считается только по своим записям", () => {
    const s = getIntegrationStatus("int-api", {
      runs: [run({ integrationId: "int-amocrm", at: now - HOUR, ok: false, detail: "чужая ошибка" }), run({ integrationId: "int-amocrm", at: now - 2 * HOUR })],
      now,
      hasKeys: true
    });
    expect(s.state).toBe("idle");
  });

  it("порядок записей не важен: статус берёт самые новые по времени (как appendRun пишет сверху)", () => {
    const s = getIntegrationStatus("int-api", {
      runs: [run({ at: now - 5 * HOUR, ok: false, detail: "старая ошибка" }), run({ at: now - HOUR })],
      now,
      hasKeys: true
    });
    expect(s.state).toBe("ok");
    expect(s.lastError?.message).toBe("старая ошибка");
  });

  it("текст статуса и тон точки согласованы (не только цветом)", () => {
    expect(integrationRunStateText("idle")).toBe("Не запускалась");
    expect(integrationRunStateText("ok")).toBe("Работает");
    expect(integrationRunStateText("stale")).toBe("Давно не запускалась");
    expect(integrationRunStateText("error")).toBe("Ошибка");
    expect(integrationRunStateTone("ok")).toBe("status");
    expect(integrationRunStateTone("error")).toBe("critical");
    expect(integrationRunStateTone("idle")).toBe("muted");
    expect(integrationRunStateTone("stale")).toBe("muted");
  });

  it("маршрут /api/integrations/runs отдаёт статусы всех карточек справочника из реального журнала", () => {
    // Ключи сохраняются, как это делает диалог «Ключи»: без них статус честно «Не запускалась».
    saveCredentials("int-api", { url: "https://example.test/hook" });
    appendRun(run({ integrationId: "int-api", at: Date.now() }));
    const statuses = getIntegrationStatuses();
    for (const it of INTEGRATIONS) {
      expect(statuses[it.id], `статус ${it.id}`).toBeDefined();
    }
    expect(statuses["int-api"].state).toBe("ok");
    expect(statuses["int-tg"].state).toBe("idle");
  });
});

describe("честная пометка available у карточек интеграций", () => {
  it("available совпадает с реестром адаптеров для каждой карточки", () => {
    for (const it of INTEGRATIONS) {
      expect(it.available, `available ${it.id}`).toBe(adapterOf(it.id) !== null);
    }
  });

  it("с адаптером — amoCRM, Bitrix24, REST API; без адаптера — Telegram, WhatsApp, Календари, Документы, Телефония", () => {
    const available = INTEGRATIONS.filter((it) => it.available).map((it) => it.id);
    const missing = INTEGRATIONS.filter((it) => !it.available).map((it) => it.id);
    expect(available).toEqual(["int-amocrm", "int-bitrix", "int-api"]);
    expect(missing).toEqual(["int-tg", "int-wa", "int-cal", "int-docs", "int-phone"]);
  });
});

describe("честный процент с размером выборки", () => {
  it("склонение pluralRu: 1 диалог, 2 диалога, 5 диалогов; 11–19 — родительный, 21 — снова именительный", () => {
    const forms: [string, string, string] = ["диалог", "диалога", "диалогов"];
    expect(pluralRu(1, forms)).toBe("1 диалог");
    expect(pluralRu(2, forms)).toBe("2 диалога");
    expect(pluralRu(4, forms)).toBe("4 диалога");
    expect(pluralRu(5, forms)).toBe("5 диалогов");
    expect(pluralRu(11, forms)).toBe("11 диалогов");
    expect(pluralRu(19, forms)).toBe("19 диалогов");
    expect(pluralRu(21, forms)).toBe("21 диалог");
    expect(pluralRu(0, forms)).toBe("0 диалогов");
    expect(pluralRu(100, forms)).toBe("100 диалогов");
  });

  it("порог «мало данных» — 10: подсказка про случайность показателя объясняет, почему процент приглушён", () => {
    expect(MIN_SAMPLE).toBe(10);
    expect(LOW_SAMPLE_HINT).toBe("Меньше 10 наблюдений — показатель может быть случайным");
  });

  it("KPI «Качество цепочки» несёт процент вместе с выборкой; без диалогов — null", () => {
    const msg = (from: "ai" | "client", text: string) => ({ from, text, time: "12:00" });
    const conv = (id: string, from: "ai" | "client", text: string): Conversation =>
      ({ id, contactName: id, channel: "site", agentId: "ag", mode: "ai", unread: 0, lastPreview: "", lastTime: "12:00", messages: [msg(from, text)], context: { who: "", channel: "", history: "", nextStep: "", files: 0 } }) as unknown as Conversation;
    const k = analyticsKpis(dialogReview([conv("cv-1", "ai", "Ответ")]), []);
    expect(k.quality).toBe("100%");
    expect(k.qualityPercent).toBe(100);
    expect(k.qualitySample).toBe(1); // 1 диалог — меньше 10, интерфейс покажет «мало данных»
    const empty = analyticsKpis(dialogReview([]), []);
    expect(empty.quality).toBe("—");
    expect(empty.qualityPercent).toBeNull();
    expect(empty.qualitySample).toBe(0);
  });

  it("конверсии несут процент вместе с выборкой (лиды воронки); без лидов — null", () => {
    const lead = (stageId: string): Lead => ({ id: `ld-${stageId}-${Math.random().toString(36).slice(2, 6)}`, name: "Лид", stageId, agentId: "ag", note: "" }) as unknown as Lead;
    const rows = salesConversions([lead("deal"), lead("deal"), lead("qual")]);
    expect(rows[0].percent).toBe(100);
    expect(rows[0].sample).toBe(3);
    expect(rows[0].rate).toBe("100%");
    const empty = salesConversions([]);
    expect(empty[0].percent).toBeNull();
    expect(empty[0].sample).toBe(0);
    expect(empty[0].rate).toBe("—");
  });
});
