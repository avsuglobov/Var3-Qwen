"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useAuthStatus } from "@/lib/api/hooks";
import {
  navLayoutSchema,
  readNavCache,
  resolveNav,
  syncNavOnFocus,
  syncNavOnMount,
  writeNavCache,
  type NavLayout,
  type NavPrefEnvelope,
  type NavSyncIo
} from "@/lib/nav-layout";
import { useUi } from "@/lib/stores/ui-store";
import type { NavGroup } from "@/lib/nav";

/**
 * Раскладка бокового меню на клиенте (раунд 3): провайдер монтируется один раз в Shell,
 * сайдбар (десктоп и мобильная шторка) и командная палитра читают готовые группы.
 * Сервер — источник истины, localStorage — кэш: при монтировании мгновенно применяется
 * кэш, затем запрашивается сервер; пусто на сервере + есть локально — однократный перенос;
 * запись — сразу в состояние и кэш, на сервер с debounce 500 мс, принудительно по «Готово»
 * и при уходе со страницы (fetch keepalive). Ошибка сети — локальная копия остаётся,
 * ненавязчивое сообщение и повтор при следующем изменении и по событию online.
 * Возврат фокуса на вкладку — перечитать сервер (последняя запись побеждает), во время
 * редактирования ничего не перезаписывать. Без пользователя (нет сессии или режим без
 * входа) — ключ nav-layout:v1:default и работа только локально.
 */

const PREF_URL = "/api/user-prefs/nav-layout";

function io(): NavSyncIo {
  const request = async (init: RequestInit): Promise<{ status: number; json: unknown }> => {
    const res = await fetch(PREF_URL, { headers: { "content-type": "application/json" }, ...init });
    let json: unknown = null;
    try {
      json = await res.json();
    } catch {
      /* пустое или некорректное тело — разберём по статусу */
    }
    return { status: res.status, json };
  };
  return {
    async get() {
      const { status, json } = await request({ method: "GET" });
      if (status === 401 || status === 404) return { value: null, updatedAt: null }; // нет сессии/ключа — локальный режим
      if (status !== 200) throw new Error(`GET ${PREF_URL} → ${status}`);
      const env = json as NavPrefEnvelope;
      if (!env?.value) return { value: null, updatedAt: env?.updatedAt ?? null };
      const ok = navLayoutSchema.safeParse(env.value);
      return ok.success ? { value: ok.data, updatedAt: env.updatedAt } : { value: null, updatedAt: env.updatedAt };
    },
    async put(_userId, layout) {
      const { status, json } = await request({ method: "PUT", body: JSON.stringify(layout) });
      if (status !== 200) throw new Error(`PUT ${PREF_URL} → ${status}`);
      return { updatedAt: (json as { updatedAt: string }).updatedAt };
    },
    async remove() {
      const { status } = await request({ method: "DELETE" });
      if (status !== 200) throw new Error(`DELETE ${PREF_URL} → ${status}`);
    },
    readCache: (userId) => readNavCache(userId),
    writeCache: (userId, layout) => writeNavCache(userId, layout)
  };
}

interface NavLayoutApi {
  /** Разрешённые группы (null-раскладка = значения по умолчанию). */
  groups: readonly NavGroup[];
  /** Готовность синхронизации (кэш/сервер прочитаны) — до неё рендерится дефолт. */
  ready: boolean;
  /** Не удалось сохранить на сервере — локальная копия сохранена. */
  syncError: boolean;
  /** Применить раскладку (запись в состояние, кэш и на сервер с debounce 500 мс). */
  update: (next: NavLayout) => void;
  /** «Сбросить»: удалить серверную запись и кэш — по умолчанию на всех устройствах. */
  reset: () => Promise<void>;
  /** «Готово» / уход со страницы: немедленная отправка отложенной записи. */
  flush: () => void;
}

const NavLayoutContext = createContext<NavLayoutApi | null>(null);

export function NavLayoutProvider({ children }: { children: ReactNode }) {
  const auth = useAuthStatus();
  const navEditing = useUi((s) => s.navEditing);
  const [layout, setLayout] = useState<NavLayout | null>(null);
  const [ready, setReady] = useState(false);
  const [syncError, setSyncError] = useState(false);

  const layoutRef = useRef<NavLayout | null>(null);
  const userIdRef = useRef<string | null>(null);
  const updatedAtRef = useRef<string | null>(null);
  const dirtyRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const editingRef = useRef(false);
  const initedForRef = useRef<string | null | undefined>(undefined);
  editingRef.current = navEditing;
  layoutRef.current = layout;

  const setBoth = (next: NavLayout | null): void => {
    layoutRef.current = next;
    setLayout(next);
  };

  const saveNow = useCallback(async (uid: string | null): Promise<void> => {
    if (!uid || !layoutRef.current) return;
    try {
      const { updatedAt } = await io().put(uid, layoutRef.current);
      updatedAtRef.current = updatedAt;
      dirtyRef.current = false;
      setSyncError(false);
    } catch {
      setSyncError(true); // локальная копия уже в кэше; повтор — при следующем изменении и по online
    }
  }, []);

  // монтирование / смена пользователя: мгновенно кэш, затем сервер
  useEffect(() => {
    if (auth.isLoading) return;
    const uid = auth.data?.user?.login ?? null;
    if (initedForRef.current === uid) return;
    initedForRef.current = uid;
    userIdRef.current = uid;
    if (timerRef.current) clearTimeout(timerRef.current);
    const cached = readNavCache(uid);
    if (cached) setBoth(cached);
    setReady(true);
    if (!uid) {
      setSyncError(false); // режим без входа — только локально, ошибок сервера нет
      return;
    }
    void (async () => {
      const res = await syncNavOnMount(io(), uid, cached);
      updatedAtRef.current = res.serverUpdatedAt;
      setSyncError(res.serverError);
      if (res.layout) setBoth(res.layout);
    })();
  }, [auth.data, auth.isLoading]);

  // запись: состояние и кэш сразу, на сервер — debounce 500 мс
  const update = useCallback(
    (next: NavLayout) => {
      const uid = userIdRef.current;
      writeNavCache(uid, next);
      setBoth(next);
      dirtyRef.current = true;
      if (!uid) return; // локальный режим: сервер не трогаем
      setSyncError(false);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => void saveNow(uid), 500);
    },
    [saveNow]
  );

  const flush = useCallback((): void => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    void saveNow(userIdRef.current);
  }, [saveNow]);

  const reset = useCallback(async (): Promise<void> => {
    const uid = userIdRef.current;
    if (timerRef.current) clearTimeout(timerRef.current);
    writeNavCache(uid, null);
    updatedAtRef.current = null;
    dirtyRef.current = false;
    setBoth(null);
    if (!uid) return;
    try {
      await io().remove(uid);
      setSyncError(false);
    } catch {
      setSyncError(true);
    }
  }, []);

  // уход со страницы: принудительная отправка (fetch keepalive), «Готово» вызывает flush()
  useEffect(() => {
    const onHide = (): void => {
      const uid = userIdRef.current;
      if (!uid || !dirtyRef.current || !layoutRef.current) return;
      void fetch(PREF_URL, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(layoutRef.current), keepalive: true }).catch(() => undefined);
      dirtyRef.current = false;
    };
    const onOnline = (): void => {
      if (dirtyRef.current) void saveNow(userIdRef.current);
    };
    const onVisible = (): void => {
      if (document.visibilityState !== "visible") return;
      const uid = userIdRef.current;
      if (!uid) return;
      void syncNavOnFocus(io(), uid, updatedAtRef.current, editingRef.current).then((next) => {
        if (next) setBoth(next);
      });
    };
    window.addEventListener("pagehide", onHide);
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("pagehide", onHide);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [saveNow]);

  const api: NavLayoutApi = { groups: resolveNav(layout), ready, syncError, update, reset, flush };
  return <NavLayoutContext.Provider value={api}>{children}</NavLayoutContext.Provider>;
}

/** Доступ к раскладке из сайдбара, палитры и кнопок редактирования. */
export function useNavLayout(): NavLayoutApi {
  const ctx = useContext(NavLayoutContext);
  if (!ctx) throw new Error("useNavLayout вызван вне NavLayoutProvider");
  return ctx;
}
