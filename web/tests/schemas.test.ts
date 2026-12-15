import { describe, expect, it } from "vitest";
import { CHANNELS } from "@/lib/mock-data/reference";
import { SEED_DATA } from "@/lib/mock-data/seed";
import { CHANNEL_IDS, COMPANY_PROFILE_SCHEMA, COLLECTION_NAMES, ID_RE, MAX_ATTACHMENT_BYTES, MAX_ATTACHMENT_DATA, MAX_MESSAGE_ATTACHMENTS, agentSchema, attachmentSchema, certificateSchema, courseSchema, leadSchema, messageSchema, parseCollection } from "@/lib/schemas";

describe("демо-данные ↔ прототип", () => {
  /* Волна 1, Шаг 0: download/data.js (прототип) удалён из репозитория — сравнение сида с
   * прототипом и генератор seed из него больше недоступны. seed.ts — единственный источник
   * демо-данных; соответствие схемам проверяет блок «схемы принимают весь демо-набор» ниже,
   * а согласованность справочников — тест «каналы справочника».
   * Волна 1 (Шаг 1): KNOWLEDGE_SOURCES получили content-тезисы, AGENTS — knowledgeScope/
   * knowledgeSourceIds; проверяем их согласованность в сиде явно. */

  it("сид: knowledgeScope/knowledgeSourceIds у агентов валидны, content у источников — непустые строки", () => {
    for (const a of SEED_DATA.AGENTS) {
      expect(["all", "selected"]).toContain(a.knowledgeScope);
      expect(Array.isArray(a.knowledgeSourceIds)).toBe(true);
      for (const id of a.knowledgeSourceIds) expect(SEED_DATA.KNOWLEDGE_SOURCES.some((s) => s.id === id), `агент ${a.id} → источник ${id}`).toBe(true);
    }
    for (const s of SEED_DATA.KNOWLEDGE_SOURCES) {
      if (!Array.isArray(s.content)) continue;
      expect(s.content.length, `источник ${s.id}`).toBeGreaterThan(0);
      for (const t of s.content) expect(t.trim().length, `источник ${s.id}`).toBeGreaterThan(0);
    }
  });
  it("каналы справочника = допустимые id каналов в схемах", () => {
    expect(Object.keys(CHANNELS).sort()).toEqual([...CHANNEL_IDS].sort());
  });
});

describe("названия сотрудников: приставка «AI-» вместо «ИИ-» (требование этапа 3)", () => {
  it("в сидах нет «ИИ-», ссылки на сотрудников начинаются с «AI-»", () => {
    expect(JSON.stringify(SEED_DATA)).not.toContain("ИИ-");
    const assignees = [...SEED_DATA.TASKS.map((t) => t.assignee), ...SEED_DATA.CALENDAR_EVENTS.map((e) => e.assignee)];
    for (const a of assignees) {
      if (a && /РОП|Продажи|Снабжение/.test(a)) expect(a.startsWith("AI-"), a).toBe(true);
    }
  });
  it("шаг онбординга и уведомление используют «AI-»", () => {
    expect(SEED_DATA.ONBOARDING.find((s) => s.id === "agent")?.name).toBe("AI-сотрудник");
    expect(SEED_DATA.NOTIFICATIONS.some((n) => n.text.startsWith("AI-Снабжение"))).toBe(true);
    expect(SEED_DATA.TASKS.some((t) => t.title.includes("«AI-Продажи»"))).toBe(true);
  });
});

describe("схемы принимают весь демо-набор (паритет с валидаторами db.js)", () => {
  for (const name of COLLECTION_NAMES) {
    it(`${name}: ни одна демо-запись не отбрасывается`, () => {
      const r = parseCollection(name, SEED_DATA[name]);
      expect(r).not.toBeNull();
      expect(r?.dropped).toBe(0);
      expect(r?.items).toHaveLength(SEED_DATA[name].length);
    });
  }
  it("COMPANY_PROFILE: одиночная запись валидна схемой (объект, без id)", () => {
    expect(COMPANY_PROFILE_SCHEMA.safeParse(SEED_DATA.COMPANY_PROFILE).success).toBe(true);
  });
});

describe("безопасный id (id попадает в атрибуты и URL)", () => {
  it("допустимы латиница, цифры, _ и -, длина 1–40", () => {
    for (const ok of ["LD-1042", "ag-new-3", "a", "x".repeat(40), "A_b-9"]) expect(ID_RE.test(ok), ok).toBe(true);
    for (const bad of ["", "x".repeat(41), "a b", "id\"><b>", "кириллица", "a/b", "a'b", "<x>"]) expect(ID_RE.test(bad), bad).toBe(false);
  });
});

describe("parseCollection: битые данные из недоверенного источника", () => {
  const lead = SEED_DATA.LEADS[0]!;
  it("не массив → null (коллекция заменяется демо-данными)", () => {
    for (const v of ["oops", null, undefined, 42, {}]) expect(parseCollection("LEADS", v)).toBeNull();
  });
  it("пустой массив допустим (пользователь удалил всё)", () => {
    expect(parseCollection("LEADS", [])).toEqual({ items: [], dropped: 0 });
  });
  it("битые записи отбрасываются, валидные остаются; счётчик dropped", () => {
    const r = parseCollection("LEADS", [lead, { id: "TK-99" }, null, 7, { ...lead, id: "x\"><b id=\"pwn\">" }, { ...lead, id: "LD-2", channel: "zzz" }]);
    expect(r?.items.map((l) => l.id)).toEqual([lead.id]);
    expect(r?.dropped).toBe(5);
  });
  it("дубли id отбрасываются (остаётся первая запись)", () => {
    const r = parseCollection("LEADS", [lead, { ...lead, name: "Другое" }]);
    expect(r?.items).toHaveLength(1);
    expect(r?.items[0]?.name).toBe(lead.name);
  });
  it("во входе были записи, но ни одна не валидна → null", () => {
    expect(parseCollection("LEADS", [{ id: "x" }, 1])).toBeNull();
  });
  it("лишние поля отбрасываются, ts у события сохраняется", () => {
    const r = leadSchema.parse({ ...lead, extra: "x", events: [{ t: "10:00", ts: 5, actor: "human", text: "ok" }] });
    expect("extra" in r).toBe(false);
    expect(r.events[0]?.ts).toBe(5);
  });
});

describe("правила полей (из db.js)", () => {
  const agent = SEED_DATA.AGENTS[0]!;
  it("агент: неизвестная роль, статус, канал и длинная инструкция отклоняются", () => {
    expect(agentSchema.safeParse({ ...agent, role: "hacker" }).success).toBe(false);
    expect(agentSchema.safeParse({ ...agent, status: "hacked" }).success).toBe(false);
    expect(agentSchema.safeParse({ ...agent, channels: ["telegram", "zzz"] }).success).toBe(false);
    expect(agentSchema.safeParse({ ...agent, instruction: "x".repeat(5001) }).success).toBe(false);
    expect(agentSchema.safeParse({ ...agent, monogram: "TOOLONGX" }).success).toBe(false);
    expect(agentSchema.safeParse({ ...agent, funnelId: null }).success).toBe(true);
  });
  it("курс и сертификат: прогресс и оценка в диапазоне 0..1", () => {
    const course = SEED_DATA.COURSES[0]!;
    expect(courseSchema.safeParse({ ...course, progress: 1.01 }).success).toBe(false);
    expect(courseSchema.safeParse({ ...course, progress: -0.1 }).success).toBe(false);
    expect(courseSchema.safeParse({ ...course, lessons: 201 }).success).toBe(false);
    const cert = SEED_DATA.CERTIFICATES[0]!;
    expect(certificateSchema.safeParse({ ...cert, score: 1.2 }).success).toBe(false);
    expect(certificateSchema.safeParse({ ...cert, score: 0.8 }).success).toBe(true);
  });
  it("документ: сумма не выдумывается — допускается null/отсутствие", () => {
    expect(SEED_DATA.DOCUMENTS.every((d) => d.amount == null)).toBe(true);
  });
});

describe("вложения сообщений (этап 6)", () => {
  const base = { from: "human", text: "привет", time: "12:00" };
  const att = (patch: Record<string, unknown> = {}): Record<string, unknown> => ({ name: "файл.txt", size: 10, mime: "text/plain", data: "aGk=", ...patch });
  it("сообщение без вложений валидно, как раньше; с вложениями — тоже", () => {
    expect(messageSchema.safeParse(base).success).toBe(true);
    expect(messageSchema.safeParse({ ...base, attachments: [att()] }).success).toBe(true);
    expect(messageSchema.safeParse({ ...base, attachments: null }).success).toBe(true);
    expect(messageSchema.safeParse({ ...base, attachments: [] }).success).toBe(true);
  });
  it("не больше трёх файлов на сообщение", () => {
    const many = Array.from({ length: MAX_MESSAGE_ATTACHMENTS + 1 }, () => att());
    expect(messageSchema.safeParse({ ...base, attachments: many }).success).toBe(false);
    expect(messageSchema.safeParse({ ...base, attachments: many.slice(0, MAX_MESSAGE_ATTACHMENTS) }).success).toBe(true);
  });
  it("файл больше 1 МБ отклоняется; граница ровно в 1 МБ проходит", () => {
    expect(attachmentSchema.safeParse(att({ size: MAX_ATTACHMENT_BYTES })).success).toBe(true);
    expect(attachmentSchema.safeParse(att({ size: MAX_ATTACHMENT_BYTES + 1 })).success).toBe(false);
    expect(attachmentSchema.safeParse(att({ size: 0 })).success).toBe(false);
  });
  it("base64-поле ограничено (снимок не раздувается), пустое имя отклоняется", () => {
    expect(attachmentSchema.safeParse(att({ data: "x".repeat(MAX_ATTACHMENT_DATA) })).success).toBe(true);
    expect(attachmentSchema.safeParse(att({ data: "x".repeat(MAX_ATTACHMENT_DATA + 1) })).success).toBe(false);
    expect(attachmentSchema.safeParse(att({ name: "" })).success).toBe(false);
  });
  it("сообщение с вложениями и длинным текстом (>10000) по-прежнему отклоняется", () => {
    expect(messageSchema.safeParse({ ...base, text: "x".repeat(10001), attachments: [att()] }).success).toBe(false);
  });
});
