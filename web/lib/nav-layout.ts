import { NAV_GROUPS, type NavGroup } from "@/lib/nav";
import { z } from "zod";

/**
 * Раскладка бокового меню (раунд 3): пользовательский порядок групп и пунктов и их названия.
 * Маршруты (id) не меняются, активный пункт определяется по id; неизвестные id отбрасываются,
 * названия по умолчанию берутся из lib/nav.ts. Хранение: сервер — на пользователя (источник
 * истины), localStorage — кэш и запасной вариант (ключ nav-layout:v1:<userId|default>).
 * Форматирование и запросы — на клиенте (lib/hooks/use-nav-layout.ts); здесь — модель,
 * zod-схема (одна для клиента и сервера) и чистые функции.
 */

export const NAV_LAYOUT_VERSION = 1;
export const NAV_CACHE_PREFIX = "nav-layout:v1:";

export const navLayoutSchema = z.object({
  version: z.literal(NAV_LAYOUT_VERSION),
  groups: z
    .array(
      z.object({
        id: z.string().min(1).max(60),
        label: z.string().max(60),
        items: z.array(z.object({ id: z.string().min(1).max(60), label: z.string().max(120) })).max(40)
      })
    )
    .max(20)
});

export type NavLayout = z.infer<typeof navLayoutSchema>;
export type NavLayoutGroup = NavLayout["groups"][number];

/** Раскладка по умолчанию: текущие порядок и названия из lib/nav.ts. */
export function defaultNavLayout(): NavLayout {
  return {
    version: NAV_LAYOUT_VERSION,
    groups: NAV_GROUPS.map((g) => ({ id: g.id, label: g.label, items: g.items.map((i) => ({ id: i.id, label: i.label })) }))
  };
}

/**
 * Применяет пользовательскую раскладку к справочнику навигации:
 * порядок групп и пунктов сохраняется; неизвестные id отбрасываются; дубли убирается
 * (остаётся первое вхождение); пункты, которых нет в раскладке, попадают в конец своей
 * группы; группы без раскладки — в конец списка; пустое название даёт название по умолчанию;
 * layout = null даёт раскладку по умолчанию. NAV_GROUPS не мутируется.
 */
export function resolveNav(layout: NavLayout | null): readonly NavGroup[] {
  if (!layout) return NAV_GROUPS;
  const itemDefs = new Map(NAV_GROUPS.flatMap((g) => g.items).map((i) => [i.id, i]));
  const groupDefs = new Map(NAV_GROUPS.map((g) => [g.id, g]));
  const usedGroups = new Set<string>();
  const usedItems = new Set<string>();
  const out: NavGroup[] = [];

  for (const g of layout.groups) {
    const def = groupDefs.get(g.id);
    if (!def || usedGroups.has(g.id)) continue; // неизвестная или повторная группа — отбрасывается
    usedGroups.add(g.id);
    const items = [];
    for (const raw of g.items) {
      if (usedItems.has(raw.id)) continue; // дубль убирается
      const item = itemDefs.get(raw.id);
      if (!item) continue; // неизвестный пункт — отбрасывается
      usedItems.add(raw.id);
      items.push({ ...item, label: raw.label.trim() || item.label });
    }
    // новые пункты этой группы (появились после сохранения раскладки) — в конец группы
    for (const item of def.items) {
      if (usedItems.has(item.id)) continue;
      usedItems.add(item.id);
      items.push(item);
    }
    out.push({ id: def.id, label: g.label.trim() || def.label, items });
  }
  // группы, которых нет в раскладке, — в конце, в порядке по умолчанию
  for (const def of NAV_GROUPS) {
    if (usedGroups.has(def.id)) continue;
    out.push(def);
  }
  return out;
}

/** Обратное преобразование (сохранение): resolved-группы → раскладка. */
export function navLayoutFromGroups(groups: readonly NavGroup[]): NavLayout {
  return {
    version: NAV_LAYOUT_VERSION,
    groups: groups.map((g) => ({ id: g.id, label: g.label, items: g.items.map((i) => ({ id: i.id, label: i.label })) }))
  };
}

/** Ключ кэша: nav-layout:v1:<userId>; без пользователя (нет сессии или режим без входа) — nav-layout:v1:default и работа только локально. */
export function navCacheKey(userId: string | null): string {
  return NAV_CACHE_PREFIX + (userId ?? "default");
}

/** Читает кэш; неизвестная версия схемы или битый JSON → null (используется раскладка по умолчанию, без ошибок). */
export function readNavCache(userId: string | null, storage: Pick<Storage, "getItem"> = globalThis.localStorage): NavLayout | null {
  try {
    const raw = storage?.getItem(navCacheKey(userId));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    const ok = navLayoutSchema.safeParse(parsed);
    return ok.success ? ok.data : null;
  } catch {
    return null;
  }
}

export function writeNavCache(userId: string | null, layout: NavLayout | null, storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> = globalThis.localStorage): void {
  try {
    const key = navCacheKey(userId);
    if (!layout) storage?.removeItem(key);
    else storage?.setItem(key, JSON.stringify(layout));
  } catch {
    /* приватный режим или переполнение квоты — раскладка живёт только в памяти */
  }
}

/* ------------------------------------------------------------------ синхронизация с сервером */

export interface NavPrefEnvelope {
  /** null — на сервере раскладки нет (значения по умолчанию). */
  value: NavLayout | null;
  updatedAt: string | null;
}

/** Ввод-вывод синхронизации: подменяется в тестах (fetch/localStorage живут в браузере). */
export interface NavSyncIo {
  get(userId: string): Promise<NavPrefEnvelope>;
  put(userId: string, layout: NavLayout): Promise<{ updatedAt: string }>;
  remove(userId: string): Promise<void>;
  readCache(userId: string | null): NavLayout | null;
  writeCache(userId: string | null, layout: NavLayout | null): void;
}

export interface NavMountSync {
  /** null — использовать раскладку по умолчанию. */
  layout: NavLayout | null;
  serverUpdatedAt: string | null;
  /** true — сервер недоступен/ошибся; локальная копия сохранена и будет отправлена при следующем изменении. */
  serverError: boolean;
}

/**
 * Синхронизация при монтировании: кэш уже применён вызывающим (мгновенный рендер); сервер
 * запрашивается здесь. Если на сервере есть раскладка (известной версии) — она побеждает и
 * обновляет кэш; если на сервере пусто, а локально есть — локальная уходит на сервер
 * (однократный перенос). Ошибка сети — локальная копия остаётся, serverError = true.
 */
export async function syncNavOnMount(io: NavSyncIo, userId: string, cached: NavLayout | null): Promise<NavMountSync> {
  try {
    const server = await io.get(userId);
    if (server.value) {
      io.writeCache(userId, server.value);
      return { layout: server.value, serverUpdatedAt: server.updatedAt, serverError: false };
    }
    if (cached) {
      const put = await io.put(userId, cached);
      return { layout: cached, serverUpdatedAt: put.updatedAt, serverError: false };
    }
    return { layout: null, serverUpdatedAt: server.updatedAt, serverError: false };
  } catch {
    return { layout: cached, serverUpdatedAt: null, serverError: true };
  }
}

/**
 * Перечитывание при возврате фокуса на вкладку (visibilitychange): серверная раскладка
 * применяется, только если она новее (updated_at) и режим редактирования выключен.
 */
export async function syncNavOnFocus(io: NavSyncIo, userId: string, knownUpdatedAt: string | null, editing: boolean): Promise<NavLayout | null> {
  if (editing) return null;
  try {
    const server = await io.get(userId);
    if (!server.value || server.updatedAt === knownUpdatedAt) return null;
    io.writeCache(userId, server.value);
    return server.value;
  } catch {
    return null; // тихо: при следующем возврате фокуса повторится
  }
}
