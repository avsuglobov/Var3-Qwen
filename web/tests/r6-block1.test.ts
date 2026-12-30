import { describe, expect, it } from "vitest";
import {
  CHANNEL_STATUS_KEYS,
  ONBOARDING_STEP_ROUTES,
  buildNavIndicators,
  canReadIntegrationRuns,
  countDialogsNeedHuman,
  countDialogsNew,
  countDialogsUnanswered,
  countDocsPending,
  countTasksOverdue,
  filterIndicatorsForRole,
  formatNavCount,
  mapChannelStatus,
  sectionAllowedForRole,
  setupProgress
} from "@/lib/selectors/nav-indicators";
import { buildUnifiedInbox } from "@/lib/selectors/unified-inbox";
import type { Conversation, Document, Email, OnboardingStep, Task, TgMessage } from "@/lib/schemas";
import type { IntegrationStatus } from "@/lib/integrations/types";

/**
 * R6, блок A: данные для индикаторов навигации. Проверяются правила честности:
 * скрытие нулей и «99+» (formatNavCount), статусы «Новое» по всем каналам, «Требуют человека»
 * (эскалации/«Менеджер отвечает», не обработанные), «Без ответа» (по возможностям каждого
 * источника), очередь согласования, просрочки, прогресс настройки, фильтрация по роли
 * и маппинг состояний каналов (ok/error/stale/idle/unknown).
 */

/* ------------------------------------------------------------ фикстуры */

function chat(patch: Partial<Conversation> & { id: string }): Conversation {
  return {
    contactName: `Клиент ${patch.id}`,
    channel: "telegram",
    agentId: "a1",
    mode: "ai",
    status: null,
    lastPreview: "превью",
    lastTime: null,
    messages: [],
    context: { who: "кто", channel: "канал", history: "история", nextStep: "шаг", files: 0 },
    ...patch
  };
}

function msg(from: "client" | "ai" | "human", text = "текст"): Conversation["messages"][number] {
  return { from, text, time: null, date: null, note: null, attachments: null };
}

function email(patch: Partial<Email> & { id: string }): Email {
  return {
    accountId: "acc1",
    folder: "INBOX",
    uid: 1,
    from: "client@test",
    to: "we@test",
    date: 1_700_000_000_000,
    status: "Новое",
    attachments: [],
    ...patch
  };
}

function tgMsg(patch: Partial<TgMessage> & { id: string }): TgMessage {
  return {
    botId: "bot1",
    chatId: "100",
    chatType: "private",
    messageId: "1",
    from: "Клиент",
    date: 1_700_000_000_000,
    status: "Новое",
    attachments: [],
    ...patch
  };
}

function doc(status: Document["status"]): Document {
  return { id: `D-${status}-${Math.random().toString(36).slice(2, 7)}`, type: "invoice", number: "1", client: "Клиент", status, approver: "Менеджер" };
}

function task(patch: Partial<Task> & { id: string }): Task {
  return { title: "Задача", done: false, priority: "med", due: null, assignee: null, tag: null, ...patch };
}

function status(state: IntegrationStatus["state"], patch: Partial<IntegrationStatus> = {}): IntegrationStatus {
  return { state, lastRunAt: null, lastOkAt: null, lastError: null, freshMs: 24 * 60 * 60 * 1000, hasKeys: true, ...patch };
}

/* ------------------------------------------------------------ «Диалоги» */

describe("R6 блок A: счётчики «Диалогов»", () => {
  const items = buildUnifiedInbox({
    chats: [
      chat({ id: "c1", status: "Новое" }),
      chat({ id: "c2", status: null, mode: "human" }), // поле status отсутствует — «Новое»; эскалация человеку
      chat({ id: "c3", status: "Обработано" }),
      chat({ id: "c4", status: "В работе", mode: "reading" })
    ],
    emails: [email({ id: "e1", status: "Новое" }), email({ id: "e2", status: "Обработано" })],
    telegram: [tgMsg({ id: "t1", status: "Новое", responder: "human" }), tgMsg({ id: "t2", status: "В работе" })]
  });

  it("dialogs.new: «Новое» по всем каналам; у чата без поля status — «Новое»", () => {
    // чаты c1 «Новое» и c2 (без поля — «Новое»), письмо e1, Telegram t1
    expect(countDialogsNew(items)).toBe(4);
  });

  it("dialogs.needHuman: «Менеджер отвечает» (чаты mode human, письма/Telegram responder human), не обработанные", () => {
    expect(countDialogsNeedHuman(items)).toBe(2);
  });

  it("dialogs.needHuman: «ИИ в режиме чтения» и обработанные не считаются", () => {
    const only = buildUnifiedInbox({
      chats: [chat({ id: "r1", mode: "reading", status: "Новое" }), chat({ id: "r2", mode: "human", status: "Обработано" })]
    });
    expect(countDialogsNeedHuman(only)).toBe(0);
  });

  it("dialogs.unanswered: чат — последнее сообщение от клиента и не «Обработано»", () => {
    expect(
      countDialogsUnanswered({
        chats: [
          chat({ id: "u1", messages: [msg("client"), msg("ai"), msg("client")] }), // без ответа
          chat({ id: "u2", messages: [msg("client"), msg("ai")] }), // ответ есть
          chat({ id: "u3", status: "Обработано", messages: [msg("client")] }), // оператор закрыл
          chat({ id: "u4", messages: [] }) // пустой тред
        ]
      })
    ).toBe(1);
  });

  it("dialogs.unanswered: письма и Telegram — честно только «Новое» («В работе» не утверждаем ни того, ни другого)", () => {
    expect(
      countDialogsUnanswered({
        emails: [email({ id: "x1", status: "Новое" }), email({ id: "x2", status: "В работе" }), email({ id: "x3", status: "Обработано" })],
        telegram: [tgMsg({ id: "x4", status: "Новое" })]
      })
    ).toBe(2);
  });

  it("сборка buildNavIndicators: счётчики считаются из сырых массивов источников", () => {
    const built = buildNavIndicators({
      role: "admin",
      chats: [chat({ id: "b1", mode: "human", messages: [msg("client")] })],
      emails: [email({ id: "b2" })],
      telegram: []
    });
    expect(built.dialogs).toEqual({ new: 2, needHuman: 1, unanswered: 2 });
  });

  it("счётчик нулевой отдаётся числом 0 — решение «спрятать» за интерфейсом (formatNavCount)", () => {
    expect(countDialogsNeedHuman(buildUnifiedInbox({ chats: [chat({ id: "z1", mode: "ai" })] }))).toBe(0);
  });
});

/* ------------------------------------------------------------ скрытие нулей и «99+» */

describe("R6 блок A: formatNavCount (скрытие нулей, «99+»)", () => {
  it("null/undefined/0 — не показывать; до 99 — число; больше 99 — «99+»", () => {
    expect(formatNavCount(null)).toBeNull();
    expect(formatNavCount(undefined)).toBeNull();
    expect(formatNavCount(0)).toBeNull();
    expect(formatNavCount(1)).toBe("1");
    expect(formatNavCount(99)).toBe("99");
    expect(formatNavCount(100)).toBe("99+");
    expect(formatNavCount(214)).toBe("99+");
  });
});

/* ------------------------------------------------------------ «Документы» и «Задачи» */

describe("R6 блок A: очередь согласования и просрочки", () => {
  it("docs.pending: только статус «На согласовании» (pending)", () => {
    expect(countDocsPending([doc("pending"), doc("approved"), doc("pending"), doc("rejected")])).toBe(2);
    expect(countDocsPending([])).toBe(0);
  });

  it("tasks.overdue: невыполненные со сроком раньше сегодняшнего; «сегодня» и выполненные не считаются", () => {
    expect(countTasksOverdue([task({ id: "t1", due: "2026-01-01" }), task({ id: "t2", due: "2026-01-01", done: true }), task({ id: "t3", due: "2026-01-02" }), task({ id: "t4" })], "2026-01-02")).toBe(1);
  });
});

/* ------------------------------------------------------------ состояния каналов */

describe("R6 блок A: mapChannelStatus (ok | error | idle | unknown)", () => {
  it("статуса нет (журнал не загружен) — unknown, момент неизвестен", () => {
    expect(mapChannelStatus(undefined)).toEqual({ state: "unknown", reason: "Состояние пока не определено", lastCheckAt: null });
  });

  it("ok — «Связь OK» и время последнего успеха", () => {
    const item = mapChannelStatus(status("ok", { lastRunAt: 1000, lastOkAt: 900 }));
    expect(item.state).toBe("ok");
    expect(item.reason).toBe("Связь OK");
    expect(item.lastCheckAt).toBe(900);
  });

  it("error — краткая причина из последней ошибки", () => {
    const item = mapChannelStatus(status("error", { lastRunAt: 2000, lastError: { at: 2000, message: "HTTP 401: неверный токен" } }));
    expect(item.state).toBe("error");
    expect(item.reason).toBe("HTTP 401: неверный токен");
    expect(item.lastCheckAt).toBe(2000);
  });

  it("error без текста ошибки — честное слово состояния, не пустая строка", () => {
    expect(mapChannelStatus(status("error", { lastError: null })).reason).toBe("Ошибка");
  });

  it("stale — idle с честной причиной «Давно не запускалась» (связь не подтверждена свежей проверкой)", () => {
    const item = mapChannelStatus(status("stale", { lastRunAt: 3000, lastOkAt: 3000 }));
    expect(item.state).toBe("idle");
    expect(item.reason).toBe("Давно не запускалась");
    expect(item.lastCheckAt).toBe(3000);
  });

  it("idle: без ключей «Не настроено», с ключами «Ключи введены, связь не проверялась», без hasKeys — «Не запускалась»", () => {
    expect(mapChannelStatus(status("idle", { hasKeys: false })).reason).toBe("Не настроено");
    expect(mapChannelStatus(status("idle", { hasKeys: true })).reason).toBe("Ключи введены, связь не проверялась");
    const legacy: IntegrationStatus = { state: "idle", lastRunAt: null, lastOkAt: null, lastError: null, freshMs: 1000 };
    expect(mapChannelStatus(legacy).reason).toBe("Не запускалась");
  });
});

/* ------------------------------------------------------------ «Настройка: N из M» */

describe("R6 блок A: setupProgress (онбординг)", () => {
  const steps: OnboardingStep[] = [
    { id: "reg", name: "Регистрация", done: true },
    { id: "company", name: "Компания", done: true },
    { id: "kb-test", name: "База знаний / Тест", done: false },
    { id: "channels", name: "Каналы", done: false }
  ];

  it("выполнено N из M и первый невыполненный шаг с маршрутом", () => {
    expect(setupProgress(steps)).toEqual({ done: 2, total: 4, next: { name: "База знаний / Тест", route: "/storage" } });
  });

  it("все шаги выполнены — next: null (карточка скрывается при N = M)", () => {
    expect(setupProgress([{ id: "reg", name: "Регистрация", done: true }])).toEqual({ done: 1, total: 1, next: null });
  });

  it("шагов нет — null (карточка скрыта)", () => {
    expect(setupProgress([])).toBeNull();
  });

  it("шаг с неизвестным id — название есть, маршрут не выдумывается (null)", () => {
    expect(setupProgress([{ id: "custom", name: "Свой шаг", done: false }])).toEqual({ done: 0, total: 1, next: { name: "Свой шаг", route: null } });
  });

  it("карта маршрутов покрывает сид онбординга и ведёт на существующие разделы", () => {
    for (const route of Object.values(ONBOARDING_STEP_ROUTES)) {
      expect(route.startsWith("/"), route).toBe(true);
    }
    expect(ONBOARDING_STEP_ROUTES["channels"]).toBe("/integrations");
    expect(ONBOARDING_STEP_ROUTES["crm"]).toBe("/crm");
  });
});

/* ------------------------------------------------------------ роль */

describe("R6 блок A: фильтрация по роли", () => {
  it("у наблюдателя скрыты «Интеграции» и «Настройки», остальные разделы — на месте", () => {
    expect(sectionAllowedForRole("viewer", "integrations")).toBe(false);
    expect(sectionAllowedForRole("viewer", "settings")).toBe(false);
    expect(sectionAllowedForRole("viewer", "dialogs")).toBe(true);
    expect(sectionAllowedForRole("manager", "integrations")).toBe(true);
    expect(sectionAllowedForRole("admin", "settings")).toBe(true);
  });

  it("наблюдателю не отдаются состояния каналов (пилюли ведут в скрытые разделы настройки)", () => {
    const full = buildNavIndicators({
      role: "viewer",
      chats: [chat({ id: "v1" })],
      documents: [doc("pending")],
      tasks: [task({ id: "v2", due: "2020-01-01" })],
      onboarding: [{ id: "reg", name: "Регистрация", done: false }],
      channelStatuses: { ai: status("ok", { lastOkAt: 1 }), crm: status("error", { lastError: { at: 1, message: "x" } }) }
    });
    expect(full.status).toEqual({ ai: null, telegram: null, mail: null, crm: null });
    // счётчики доступны наблюдателю на чтение — считаются как всем
    expect(full.dialogs.new).toBe(1);
    expect(full.docs.pending).toBe(1);
    expect(full.tasks.overdue).toBe(1);
    expect(full.setup).toEqual({ done: 0, total: 1, next: { name: "Регистрация", route: "/settings" } });
  });

  it("filterIndicatorsForRole: не наблюдатель — данные без изменений (тот же объект)", () => {
    const built = buildNavIndicators({ role: "manager" });
    expect(filterIndicatorsForRole(built, "manager")).toBe(built);
    expect(filterIndicatorsForRole(built, "admin")).toBe(built);
  });
});

/* ------------------------------------------------------------ сборка */

describe("R6 блок A: buildNavIndicators (честность отсутствия данных)", () => {
  it("данные не загружены (undefined) — счётчики и состояния не отдаются (null), а не нули", () => {
    const empty = buildNavIndicators({ role: "admin" });
    expect(empty.dialogs).toEqual({ new: null, needHuman: null, unanswered: null });
    expect(empty.docs.pending).toBeNull();
    expect(empty.tasks.overdue).toBeNull();
    expect(empty.status).toEqual({ ai: null, telegram: null, mail: null, crm: null });
    expect(empty.setup).toBeNull();
  });

  it("данные загружены и пусты — честные нули (интерфейс скроет их сам)", () => {
    const zero = buildNavIndicators({ role: "admin", chats: [], emails: [], telegram: [], documents: [], tasks: [], onboarding: [] });
    expect(zero.dialogs).toEqual({ new: 0, needHuman: 0, unanswered: 0 });
    expect(zero.docs.pending).toBe(0);
    expect(zero.tasks.overdue).toBe(0);
    expect(zero.setup).toBeNull(); // шагов нет — карточка настройки скрыта
  });

  it("состояния каналов маппятся из channels /api/integrations/runs; отсутствующий ключ — unknown", () => {
    const built = buildNavIndicators({
      role: "admin",
      channelStatuses: {
        ai: status("ok", { lastOkAt: 5, lastRunAt: 5 }),
        telegram: status("idle", { hasKeys: false }),
        mail: status("error", { lastError: { at: 7, message: "IMAP LOGIN failed" }, lastRunAt: 7 }),
        crm: status("stale", { lastRunAt: 9 })
      }
    });
    expect(built.status.ai).toEqual({ state: "ok", reason: "Связь OK", lastCheckAt: 5 });
    expect(built.status.telegram).toEqual({ state: "idle", reason: "Не настроено", lastCheckAt: null });
    expect(built.status.mail).toEqual({ state: "error", reason: "IMAP LOGIN failed", lastCheckAt: 7 });
    expect(built.status.crm).toEqual({ state: "idle", reason: "Давно не запускалась", lastCheckAt: 9 });
  });

  it("ключи каналов фиксированы: ai, telegram, mail, crm", () => {
    expect([...CHANNEL_STATUS_KEYS]).toEqual(["ai", "telegram", "mail", "crm"]);
  });

  it("эскалации не удваиваются: «Требуют человека» — один счётчик на все каналы", () => {
    const built = buildNavIndicators({
      role: "admin",
      chats: [chat({ id: "m1", mode: "human" }), chat({ id: "m2", mode: "human", status: "Обработано" })],
      emails: [email({ id: "m3", responder: "human" })],
      telegram: [tgMsg({ id: "m4", responder: "human", status: "Обработано" })]
    });
    expect(built.dialogs.needHuman).toBe(2);
  });
});


describe("R6: integration run journal role gate", () => {
  it("allows open demo, admin and manager; denies viewer and unresolved auth", () => {
    expect(canReadIntegrationRuns(undefined, undefined)).toBe(false);
    expect(canReadIntegrationRuns("viewer", "users")).toBe(false);
    expect(canReadIntegrationRuns("manager", "users")).toBe(true);
    expect(canReadIntegrationRuns("admin", "users")).toBe(true);
    expect(canReadIntegrationRuns(undefined, "open")).toBe(true);
  });
});
