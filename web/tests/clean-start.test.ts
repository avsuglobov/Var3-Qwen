/* clean-start.test.ts — этап 31 «Чистый старт»: пустая база по умолчанию, демо-режим по явному
   запросу (loadDemo с флагом demoMode и датами сообщений), активность из реальных диалогов,
   проставление дат новым сообщениям. */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createLocalApi, createMemoryStorage } from "@/lib/api/local-adapter";
import { SEED_DATA } from "@/lib/mock-data/seed";
import { getServerStore } from "@/lib/server/store";

describe("чистый старт (этап 31)", () => {
  it("пустое хранилище → все коллекции пусты, профиль пустой, демо-режим выключен", async () => {
    const api = createLocalApi({ storage: createMemoryStorage() });
    expect(await api.leads.list()).toEqual([]);
    expect(await api.conversations.list()).toEqual([]);
    expect(await api.agents.list()).toEqual([]);
    expect(await api.reference.knowledgeSources()).toEqual([]);
    expect(await api.reference.supplyRequests()).toEqual([]);
    expect(await api.companyProfile.get()).toEqual({ name: "", about: "", audience: "" });
  });

  it("loadDemo → демо-фикстуры, флаг demoMode в профиле, сообщениям проставлены даты последней недели", async () => {
    const api = createLocalApi({ storage: createMemoryStorage() });
    await api.data.loadDemo();
    // метки времени демо-данных пересчитываются от текущего момента (раунд 3) — сравниваем без «t» и «time»
    const stripTimes = (ls: typeof SEED_DATA.LEADS) => ls.map((l) => ({ ...l, events: l.events.map((e) => ({ ...e, t: expect.any(String) })), lastActivity: expect.any(String) }));
    expect(await api.leads.list()).toEqual(stripTimes(SEED_DATA.LEADS));
    expect(await api.reference.supplyOffers()).toEqual(SEED_DATA.SUPPLY_OFFERS);
    const profile = await api.companyProfile.get();
    expect(profile.demoMode).toBe(true);
    expect(profile.name).toBe("Наша компания");
    const today = new Date();
    const days = new Set((await api.conversations.list()).flatMap((c) => c.messages.map((m) => m.date ?? "")));
    expect(days.size).toBeGreaterThan(1); // даты распределены по неделе
    for (const d of days) {
      const diff = Math.round((today.getTime() - new Date(d + "T12:00:00").getTime()) / 86_400_000);
      expect(diff).toBeGreaterThanOrEqual(0);
      expect(diff).toBeLessThanOrEqual(7);
    }
  });

  it("reset → снова чистый старт (демо-данные не возвращаются автоматически)", async () => {
    const api = createLocalApi({ storage: createMemoryStorage() });
    await api.data.loadDemo();
    await api.data.reset();
    expect(await api.leads.list()).toEqual([]);
    expect((await api.companyProfile.get()).demoMode).toBeFalsy();
  });

  it("активность за неделю считается из дат сообщений диалогов, а не статичного справочника", async () => {
    const api = createLocalApi({ storage: createMemoryStorage() });
    const week = await api.reference.activity();
    expect(week).toHaveLength(7);
    expect(week.every((p) => p.ai === 0 && p.human === 0)).toBe(true);
    await api.data.loadDemo();
    const demoWeek = await api.reference.activity();
    expect(demoWeek.reduce((s, p) => s + p.ai + p.human, 0)).toBeGreaterThan(0);
    // подписи — дни недели последних 7 дат по возрастанию
    const short = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];
    const labels: string[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      labels.push(short[d.getDay()]);
    }
    expect(demoWeek.map((p) => p.day)).toEqual(labels);
  });

  it("новым сообщениям диалога без даты проставляется сегодня (update и create)", async () => {
    const api = createLocalApi({ storage: createMemoryStorage(), seed: SEED_DATA });
    const conv = (await api.conversations.list())[0];
    const before = conv.messages.length;
    await api.conversations.update(conv.id, { messages: [...conv.messages, { from: "client", text: "Привет", time: "10:00" }] });
    const after = (await api.conversations.get(conv.id))!;
    expect(after.messages).toHaveLength(before + 1);
    expect(after.messages.at(-1)!.date).toEqual(new Date().toISOString().slice(0, 10));
    const created = await api.conversations.create({ ...conv, id: "CV-9001", messages: [{ from: "client", text: "Первое сообщение", time: "09:00" }] });
    expect(created.messages[0]!.date).toEqual(new Date().toISOString().slice(0, 10));
  });

  it("серверное хранилище при первом запуске пустое (демо — только loadDemo)", async () => {
    process.env.AIWS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "aiws-clean-"));
    process.env.AIWS_DB_DRIVER = "file";
    delete (globalThis as unknown as { __aiwsServerStore?: unknown }).__aiwsServerStore;
    const store = getServerStore();
    expect(await store.api.leads.list()).toEqual([]);
    expect((await store.api.companyProfile.get()).demoMode).toBeFalsy();
    await store.api.data.loadDemo();
    expect((await store.api.leads.list()).length).toBe(SEED_DATA.LEADS.length);
    await store.api.data.reset();
    expect(await store.api.leads.list()).toEqual([]);
  });
});
