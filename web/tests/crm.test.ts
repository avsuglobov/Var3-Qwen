import { describe, expect, it } from "vitest";
import { SEED_DATA } from "@/lib/mock-data/seed";
import { FUNNELS, INTEGRATIONS, STAGES } from "@/lib/mock-data/reference";
import {
  ACTOR_META,
  CRM_SORTS,
  buildLead,
  conversationForLead,
  crmSyncLabel,
  crmSyncRows,
  crmSyncTone,
  crmTableEmptyMessage,
  createdLeadEvent,
  filterByStage,
  funnelLeads,
  funnelStages,
  isCritical,
  journalEvents,
  moveStagePatch,
  nextLeadId,
  nextSort,
  sortTableLeads
} from "@/lib/selectors/crm";

describe("селекторы «CRM»: журнал смены", () => {
  const leads = SEED_DATA.LEADS;
  it("journalEvents собирает события лида воронки с ссылкой на лид", () => {
    const rows = journalEvents(leads, "fn-sales");
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(row.leadId).toMatch(/^LD-/);
    expect(rows.every((r) => funnelLeads(leads, "fn-sales").some((l) => l.id === r.leadId))).toBe(true);
  });
  it("новые события (с ts) выше демо-событий; внутри группы — по времени по убыванию", () => {
    const demo = [
      { id: "LD-1", funnelId: "f", stageId: "new", events: [{ t: "10:00", actor: "ai", text: "демо утро" }, { t: "09:00", actor: "ai", text: "демо раньше" }] },
      { id: "LD-2", funnelId: "f", stageId: "new", events: [{ t: "12:00", ts: 1700000000000, actor: "human", text: "новое" }] }
    ] as unknown as Parameters<typeof journalEvents>[0];
    const rows = journalEvents(demo, "f");
    expect(rows.map((r) => r.text)).toEqual(["новое", "демо утро", "демо раньше"]);
  });
  it("авторы журнала: ИИ / Менеджер", () => {
    expect(ACTOR_META.ai).toBe("ИИ");
    expect(ACTOR_META.human).toBe("Менеджер");
  });
});

describe("канбан: стадии и критичность", () => {
  it("funnelStages отдаёт стадии воронки в порядке order", () => {
    const stages = funnelStages(FUNNELS[0], STAGES);
    expect(stages.map((s) => s.id)).toEqual(["new", "work", "qual", "deal"]);
    expect(stages.map((s) => s.order)).toEqual([...stages.map((s) => s.order)].sort((a, b) => a - b));
  });
  it("isCritical: заметка с «Эскалация» помечает карточку (демо-лид Е)", () => {
    expect(isCritical("Эскалация")).toBe(true);
    expect(isCritical("Вопрос по возврату")).toBe(false);
    expect(isCritical(null)).toBe(false);
    const escalated = SEED_DATA.LEADS.find((l) => isCritical(l.note));
    expect(escalated?.id).toBe("LD-1035");
  });
});

describe("таблица: фильтр и сортировки", () => {
  const fLeads = funnelLeads(SEED_DATA.LEADS, "fn-sales");
  it("пустое состояние различает пустую воронку и пустой фильтр", () => {
    expect(crmTableEmptyMessage(0, "all")).toBe("В этой воронке пока нет лидов. Создайте лид кнопкой «Создать лид».");
    expect(crmTableEmptyMessage(4, "work")).toBe("На выбранной стадии пока нет лидов. Выберите другую стадию или нажмите «Все».");
    expect(crmTableEmptyMessage(4, "all")).toBe("Лидов для отображения нет.");
  });
  it("filterByStage: «all» и по стадии", () => {
    expect(filterByStage(fLeads, "all").length).toBe(fLeads.length);
    expect(filterByStage(fLeads, "new").every((l) => l.stageId === "new")).toBe(true);
  });
  it("сортировка ID — числовой порядок (LD-1037 перед LD-1042)", () => {
    const ids = sortTableLeads(fLeads, "id").map((l) => l.id);
    expect(ids.indexOf("LD-1037")).toBeLessThan(ids.indexOf("LD-1042"));
  });
  it("сортировка Имя — по ru-локали, Активность — по убыванию", () => {
    expect(sortTableLeads(fLeads, "name").map((l) => l.name)).toEqual([...fLeads.map((l) => l.name)].sort((a, b) => a.localeCompare(b, "ru")));
    const act = sortTableLeads(fLeads, "activity").map((l) => l.lastActivity ?? "");
    expect(act).toEqual([...act].sort((a, b) => b.localeCompare(a, "ru")));
  });
  it("вход сортировки не мутируется; цикл кнопки: ID → Имя → Активность → ID", () => {
    const before = [...fLeads];
    sortTableLeads(fLeads, "name");
    expect(fLeads).toEqual(before);
    expect(nextSort("id")).toBe("name");
    expect(nextSort("name")).toBe("activity");
    expect(nextSort("activity")).toBe("id");
    expect(CRM_SORTS.map((s) => s.label)).toEqual(["ID", "Имя", "Активность"]);
  });
});

describe("создание лида (buildLead)", () => {
  it("следующий id — max номера + 1 с ведущими нулями (сид: LD-1043)", () => {
    expect(nextLeadId(SEED_DATA.LEADS)).toBe("LD-1043");
    expect(nextLeadId([{ id: "LD-0007" } as never])).toBe("LD-0008");
  });
  it("лид создаётся в стадии «new» с событием «Лид создан вручную», пустое имя → «Новый лид»", () => {
    const lead = buildLead({ name: "  ", channel: "site", funnelId: "fn-sales", agentId: "ag-sales", note: " " }, SEED_DATA.LEADS, "14:05");
    expect(lead.id).toBe("LD-1043");
    expect(lead.name).toBe("Новый лид");
    expect(lead.stageId).toBe("new");
    expect(lead.lastActivity).toBe("14:05");
    expect(lead.note).toBe("");
    expect(lead.events).toEqual([{ t: "14:05", ts: expect.any(Number), actor: "human", text: "Лид создан вручную" }]);
  });
  it("createdLeadEvent — UTC ЧЧ:ММ и actor human", () => {
    const e = createdLeadEvent("09:30");
    expect(e.t).toBe("09:30");
    expect(e.actor).toBe("human");
  });
});

describe("перемещение лида (moveStagePatch)", () => {
  const lead = SEED_DATA.LEADS[0];
  it("меняет стадию, добавляет событие и обновляет активность", () => {
    const patch = moveStagePatch(lead, "work", STAGES, "15:10");
    expect(patch?.stageId).toBe("work");
    expect(patch?.lastActivity).toBe("15:10");
    expect(patch?.events?.at(-1)?.text).toBe("Перемещён в стадию «В работе»");
    expect(patch?.events?.at(-1)?.t).toBe("15:10");
    expect(patch?.events?.length).toBe(lead.events.length + 1);
  });
  it("та же стадия — изменения нет (null), вход не мутируется", () => {
    expect(moveStagePatch(lead, lead.stageId, STAGES)).toBeNull();
    expect(lead.events.length).toBe(SEED_DATA.LEADS[0].events.length);
  });
});

describe("связи с диалогами и демо-данные", () => {
  it("диалог лида ищется по имени контакта (как в прототипе)", () => {
    const lead = SEED_DATA.LEADS[0];
    const conv = conversationForLead(lead, SEED_DATA.CONVERSATIONS);
    expect(conv?.id).toBe(SEED_DATA.CONVERSATIONS.find((c) => c.contactName === lead.name)?.id);
  });
  it("лиды есть в fn-sales и fn-support, стадии всех воронок существуют в справочнике", () => {
    expect(funnelLeads(SEED_DATA.LEADS, "fn-sales").length).toBeGreaterThan(0);
    expect(funnelLeads(SEED_DATA.LEADS, "fn-support").length).toBeGreaterThan(0);
    for (const f of FUNNELS) {
      for (const s of f.stages) expect(STAGES.some((st) => st.id === s), `${f.id}:${s}`).toBe(true);
    }
  });
});

describe("синхронизация с внешними CRM (этап 6; R5: статусы из журнала прогонов)", () => {
  const ref = [
    { id: "int-amocrm", name: "amoCRM", connected: true },
    { id: "int-bitrix", name: "Bitrix24", connected: true }
  ];
  it("crmSyncRows: внешние CRM из справочника в его порядке, остальное не попадает", () => {
    expect(crmSyncRows([...ref, { id: "int-tg", name: "Telegram", connected: true }])).toEqual([
      { id: "int-amocrm", name: "amoCRM", connected: true, state: null, hasKeys: null },
      { id: "int-bitrix", name: "Bitrix24", connected: true, state: null, hasKeys: null }
    ]);
    expect(crmSyncRows([{ id: "int-tg", name: "Telegram", connected: true }])).toEqual([]);
    expect(crmSyncRows([])).toEqual([]);
  });
  it("crmSyncRows: состояние подхватывается из статусов журнала (statuses[id])", () => {
    const statuses = {
      "int-amocrm": { state: "ok" as const, lastRunAt: 1, lastOkAt: 1, lastError: null, freshMs: 86_400_000 },
      "int-bitrix": { state: "error" as const, lastRunAt: 2, lastOkAt: null, lastError: { at: 2, message: "HTTP 500" }, freshMs: 86_400_000 }
    };
    const rows = crmSyncRows(ref, statuses);
    expect(rows[0]?.state).toBe("ok");
    expect(rows[1]?.state).toBe("error");
    expect(crmSyncLabel(rows)).toBe("Синхр. amoCRM: ОК · Bitrix24: Ошибка");
    // нет записи в журнале — hasKeys неизвестен: честное «не запускалась»
    expect(crmSyncLabel(crmSyncRows(ref, {}))).toBe("Синхр. amoCRM: не запускалась · Bitrix24: не запускалась");
  });
  it("crmSyncRows: idle с причиной по ключам — «не настроено»/«не проверялась» (R5, пункт 2)", () => {
    const statuses = {
      "int-amocrm": { state: "idle" as const, lastRunAt: null, lastOkAt: null, lastError: null, freshMs: 86_400_000, hasKeys: false },
      "int-bitrix": { state: "idle" as const, lastRunAt: null, lastOkAt: null, lastError: null, freshMs: 86_400_000, hasKeys: true }
    };
    const rows = crmSyncRows(ref, statuses);
    expect(crmSyncLabel(rows)).toBe("Синхр. amoCRM: не настроено · Bitrix24: не проверялась");
    expect(rows[0]?.hasKeys).toBe(false);
    expect(rows[1]?.hasKeys).toBe(true);
  });
  it("crmSyncLabel: журнал не загружен (state null) — прежнее поведение по справочнику", () => {
    expect(crmSyncLabel(crmSyncRows(ref))).toBe("Синхр. amoCRM: ОК · Bitrix24: ОК");
    expect(crmSyncLabel(crmSyncRows([{ id: "int-amocrm", name: "amoCRM", connected: false }, ref[1]]))).toBe("Синхр. amoCRM: нет связи · Bitrix24: ОК");
    expect(crmSyncLabel(crmSyncRows([]))).toBe("Синхр. с CRM: нет подключения");
  });
  it("crmSyncLabel: состояния журнала мапятся в короткие тексты бейджа", () => {
    const row = (state: "ok" | "error" | "stale" | "idle" | null, connected = true, hasKeys: boolean | null = null) => ({ id: "int-amocrm", name: "amoCRM", connected, state, hasKeys });
    expect(crmSyncLabel([row("ok")])).toBe("Синхр. amoCRM: ОК");
    expect(crmSyncLabel([row("error")])).toBe("Синхр. amoCRM: Ошибка");
    expect(crmSyncLabel([row("stale")])).toBe("Синхр. amoCRM: давно");
    expect(crmSyncLabel([row("idle")])).toBe("Синхр. amoCRM: не запускалась");
    expect(crmSyncLabel([row("idle", true, false)])).toBe("Синхр. amoCRM: не настроено");
    expect(crmSyncLabel([row("idle", true, true)])).toBe("Синхр. amoCRM: не проверялась");
    expect(crmSyncLabel([row(null, false)])).toBe("Синхр. amoCRM: нет связи");
  });
  it("crmSyncTone: все «ОК» — зелёная, любая «Ошибка» — красная, «давно»/«не запускалась» — серая (не ошибка)", () => {
    const row = (state: "ok" | "error" | "stale" | "idle" | null, connected = true) => ({ id: "int-amocrm", name: "amoCRM", connected, state, hasKeys: null });
    const bitrix = (state: "ok" | "error" | "stale" | "idle" | null, connected = true) => ({ id: "int-bitrix", name: "Bitrix24", connected, state, hasKeys: null });
    expect(crmSyncTone([row("ok"), bitrix("ok")])).toBe("status");
    expect(crmSyncTone([row("ok"), bitrix("error")])).toBe("critical");
    expect(crmSyncTone([row("ok"), bitrix("stale")])).toBe("muted");
    expect(crmSyncTone([row("idle")])).toBe("muted");
    expect(crmSyncTone([row(null)])).toBe("muted"); // журнал не загружен — не зелёная
    expect(crmSyncTone([])).toBe("muted");
  });
  it("демо-сид: обе внешние CRM подключены; без журнала бейдж честно рисует справочник", () => {
    const rows = crmSyncRows(INTEGRATIONS);
    expect(rows.length).toBe(2);
    expect(crmSyncLabel(rows)).toBe("Синхр. amoCRM: ОК · Bitrix24: ОК");
  });
});
