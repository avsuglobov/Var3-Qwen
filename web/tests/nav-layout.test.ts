import { describe, expect, it } from "vitest";
import {
  defaultNavLayout,
  navCacheKey,
  navLayoutFromGroups,
  navLayoutSchema,
  readNavCache,
  resolveNav,
  syncNavOnFocus,
  syncNavOnMount,
  writeNavCache,
  type NavLayout,
  type NavSyncIo
} from "@/lib/nav-layout";
import { NAV_GROUPS } from "@/lib/nav";

/**
 * Чистые функции раскладки бокового меню (раунд 3): resolveNav (порядок, неизвестные id,
 * дубли, новые пункты, пустые названия, null, немутация NAV_GROUPS) и логика синхронизации
 * с сервером (перенос локальной на пустой сервер, серверная побеждает, ошибка сети
 * сохраняет локальную копию, неизвестная версия схемы — значения по умолчанию).
 */

const layoutOf = (groups: { id: string; label?: string; items: { id: string; label?: string }[] }[]): NavLayout =>
  ({ version: 1, groups: groups.map((g) => ({ id: g.id, label: g.label ?? g.id, items: g.items.map((i) => ({ id: i.id, label: i.label ?? i.id })) })) }) as NavLayout;

describe("resolveNav", () => {
  it("порядок групп и пунктов сохраняется", () => {
    const groups = resolveNav(layoutOf([{ id: "more", items: [{ id: "supply" }, { id: "training" }] }, { id: "main", items: [{ id: "crm" }, { id: "overview" }] }]));
    expect(groups.map((g) => g.id)).toEqual(["more", "main"]);
    const more = groups.find((g) => g.id === "more")!;
    expect(more.items.map((i) => i.id)).toEqual(["supply", "training", "integrations", "settings"]); // новые пункты — в конец группы
    const main = groups.find((g) => g.id === "main")!;
    expect(main.items.map((i) => i.id)).toEqual(["crm", "overview", "dialogs", "tasks", "agents", "storage", "analytics"]);
  });

  it("неизвестный id отбрасывается (и у групп, и у пунктов)", () => {
    const groups = resolveNav(layoutOf([{ id: "nope", items: [{ id: "overview" }] }, { id: "main", items: [{ id: "ghost" }, { id: "tasks" }] }]));
    expect(groups.map((g) => g.id)).not.toContain("nope");
    const main = groups.find((g) => g.id === "main")!;
    expect(main.items.map((i) => i.id)).toEqual(["tasks", "overview", "dialogs", "crm", "agents", "storage", "analytics"]); // ghost отброшен, остальные — в конец
  });

  it("дубль убирается — остаётся первое вхождение", () => {
    const groups = resolveNav(layoutOf([{ id: "main", items: [{ id: "crm" }, { id: "overview" }, { id: "crm" }] }]));
    const main = groups.find((g) => g.id === "main")!;
    expect(main.items.map((i) => i.id)).toEqual(["crm", "overview", "dialogs", "tasks", "agents", "storage", "analytics"]);
    // crm не появился и в других группах
    expect(groups.flatMap((g) => g.items.map((i) => i.id)).filter((id) => id === "crm")).toHaveLength(1);
  });

  it("новый пункт попадает в конец своей группы по умолчанию; его название — по умолчанию", () => {
    const layout = layoutOf([{ id: "more", items: [{ id: "supply" }] }]);
    (layout.groups[0]!.items[0] as { label: string }).label = "Закупки";
    const groups = resolveNav(layout);
    const more = groups.find((g) => g.id === "more")!;
    expect(more.items.map((i) => i.id)).toEqual(["supply", "training", "integrations", "settings"]); // остальные появились в конце
    expect(more.items[0]!.label).toBe("Закупки");
    expect(more.items[1]!.label).toBe("Обучение");
  });

  it("пустое название даёт название по умолчанию", () => {
    const layout = layoutOf([{ id: "main", label: "  ", items: [{ id: "overview", label: "   " }] }]);
    const groups = resolveNav(layout);
    expect(groups.find((g) => g.id === "main")!.label).toBe("Разделы");
    expect(groups.find((g) => g.id === "main")!.items[0]!.label).toBe("Обзор");
  });

  it("layout = null даёт раскладку по умолчанию", () => {
    const groups = resolveNav(null);
    expect(groups.map((g) => g.id)).toEqual(NAV_GROUPS.map((g) => g.id));
  });

  it("исходный NAV_GROUPS не мутируется", () => {
    const before = JSON.stringify(NAV_GROUPS.map((g) => ({ id: g.id, label: g.label, items: g.items.map((i) => ({ id: i.id, label: i.label })) })));
    const layout = layoutOf([{ id: "main", label: "Изменено", items: [{ id: "overview", label: "Главная" }] }]);
    resolveNav(layout);
    const after = JSON.stringify(NAV_GROUPS.map((g) => ({ id: g.id, label: g.label, items: g.items.map((i) => ({ id: i.id, label: i.label })) })));
    expect(after).toBe(before);
    expect(NAV_GROUPS.find((g) => g.id === "main")!.label).toBe("Разделы");
  });

  it("navLayoutFromGroups ↔ resolveNav: раскладка по умолчанию совпадает с NAV_GROUPS", () => {
    const layout = navLayoutFromGroups(NAV_GROUPS);
    expect(navLayoutSchema.safeParse(layout).success).toBe(true);
    const groups = resolveNav(layout);
    expect(groups.map((g) => g.id)).toEqual(NAV_GROUPS.map((g) => g.id));
    expect(defaultNavLayout().groups).toEqual(layout.groups);
  });
});

/* ------------------------------------------------------------------ синхронизация */

const memoryIo = (server: { value: NavLayout | null; updatedAt: string | null }, opts?: { failGet?: boolean; failPut?: boolean }): NavSyncIo & { puts: NavLayout[]; cache: Map<string, NavLayout | null> } => {
  const cache = new Map<string, NavLayout | null>();
  const io = {
    puts: [] as NavLayout[],
    cache,
    async get() {
      if (opts?.failGet) throw new Error("сеть недоступна");
      return server;
    },
    async put(_uid: string, layout: NavLayout) {
      if (opts?.failPut) throw new Error("сеть недоступна");
      io.puts.push(layout);
      return { updatedAt: "2026-12-02T00:00:00Z" };
    },
    async remove() {},
    readCache: (uid: string | null) => cache.get(navCacheKey(uid)) ?? null,
    writeCache: (uid: string | null, layout: NavLayout | null) => void cache.set(navCacheKey(uid), layout)
  };
  return io as ReturnType<typeof memoryIo> & NavSyncIo;
};

describe("синхронизация с сервером", () => {
  const local = defaultNavLayout();

  it("локальная раскладка уходит на сервер, если там пусто (однократный перенос)", async () => {
    const io = memoryIo({ value: null, updatedAt: null });
    const res = await syncNavOnMount(io, "u1", local);
    expect(io.puts).toHaveLength(1);
    expect(io.puts[0]).toEqual(local);
    expect(res.layout).toEqual(local);
    expect(res.serverError).toBe(false);
  });

  it("серверная побеждает локальную, если есть обе; кэш обновляется", async () => {
    const serverLayout = layoutOf([{ id: "work", items: [{ id: "calendar" }] }]);
    const io = memoryIo({ value: serverLayout, updatedAt: "2026-12-02T09:00:00Z" });
    const res = await syncNavOnMount(io, "u1", local);
    expect(io.puts).toHaveLength(0);
    expect(res.layout).toEqual(serverLayout);
    expect(res.serverUpdatedAt).toBe("2026-12-02T09:00:00Z");
    expect(io.readCache("u1")).toEqual(serverLayout);
  });

  it("при ошибке сети локальная копия сохраняется, serverError = true", async () => {
    const io = memoryIo({ value: null, updatedAt: null }, { failGet: true });
    const res = await syncNavOnMount(io, "u1", local);
    expect(res.layout).toEqual(local);
    expect(res.serverError).toBe(true);
    expect(io.puts).toHaveLength(0);
  });

  it("на сервере пусто и локально пусто — раскладка по умолчанию без запросов записи", async () => {
    const io = memoryIo({ value: null, updatedAt: null });
    const res = await syncNavOnMount(io, "u1", null);
    expect(res.layout).toBeNull();
    expect(io.puts).toHaveLength(0);
    expect(res.serverError).toBe(false);
  });

  it("неизвестная версия схемы даёт значения по умолчанию (кэш и серверное значение отбрасываются)", () => {
    expect(navLayoutSchema.safeParse({ version: 2, groups: [] }).success).toBe(false);
    const storage = {
      store: new Map<string, string>(),
      getItem: (k: string) => storage.store.get(k) ?? null,
      setItem: (k: string, v: string) => void storage.store.set(k, v),
      removeItem: (k: string) => void storage.store.delete(k)
    };
    writeNavCache("u1", { version: 2, groups: [] } as unknown as NavLayout, storage);
    expect(readNavCache("u1", storage)).toBeNull(); // битая версия → null → дефолт, без ошибок
    writeNavCache("u1", defaultNavLayout(), storage);
    expect(readNavCache("u1", storage)).toEqual(defaultNavLayout());
    writeNavCache("u1", null, storage);
    expect(readNavCache("u1", storage)).toBeNull();
  });

  it("возврат фокуса: серверное новее — применяется и пишется в кэш; во время редактирования — нет", async () => {
    const serverLayout = layoutOf([{ id: "system", items: [{ id: "settings" }] }]);
    const io = memoryIo({ value: serverLayout, updatedAt: "2026-12-02T10:00:00Z" });
    const next = await syncNavOnFocus(io, "u1", "2026-12-02T09:00:00Z", false);
    expect(next).toEqual(serverLayout);
    expect(io.readCache("u1")).toEqual(serverLayout);
    // та же updated_at — ничего не менять; редактирование — не перечитывать
    expect(await syncNavOnFocus(io, "u1", "2026-12-02T10:00:00Z", false)).toBeNull();
    expect(await syncNavOnFocus(io, "u1", null, true)).toBeNull();
  });

  it("ключ кэша зависит от пользователя; без пользователя — default", () => {
    expect(navCacheKey("vasya")).toBe("nav-layout:v1:vasya");
    expect(navCacheKey(null)).toBe("nav-layout:v1:default");
  });
});
