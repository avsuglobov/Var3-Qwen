"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { AlertCircle, ChevronLeft, ChevronRight, RefreshCw, Search, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogCancel,
  DialogContent,
  DialogFooter,
  DialogHeader
} from "@/components/ui/dialog";

type PendingTenant = {
  id: string;
  name: string;
  status: "pending";
  createdAt: string;
  /** PostgreSQL BIGINT is intentionally represented as a decimal string. */
  generationEpoch: string;
};

type PendingTenantPage = {
  items: PendingTenant[];
  nextCursor: string | null;
  hasMore: boolean;
};

type RequestError = {
  kind: "unauthenticated" | "forbidden" | "validation" | "rate_limit" | "unavailable" | "unknown";
  message: string;
};

function errorMessage(data: unknown, fallback: string): string {
  if (data && typeof data === "object" && "message" in data && typeof data.message === "string") {
    return data.message;
  }
  return fallback;
}

function requestError(status: number, data: unknown): RequestError {
  const fallback = errorMessage(data, "Не удалось выполнить запрос. Попробуйте обновить список.");
  if (status === 401) return { kind: "unauthenticated", message: "Сессия не подтверждена. Войдите повторно." };
  if (status === 403) return { kind: "forbidden", message: "Для просмотра очереди требуется отдельное право Platform Operator." };
  if (status === 400) return { kind: "validation", message: fallback };
  if (status === 429) return { kind: "rate_limit", message: "Сервер ограничил частоту запросов. Повторите действие вручную позже." };
  if (status >= 500) return { kind: "unavailable", message: "Сервис очереди временно недоступен. Повторите запрос позже." };
  return { kind: "unknown", message: fallback };
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Дата не указана";
  return new Intl.DateTimeFormat("ru-RU", {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(date);
}

export function PendingTenantsView() {
  const [page, setPage] = useState<PendingTenantPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [requestErrorState, setRequestErrorState] = useState<RequestError | null>(null);
  const [searchInput, setSearchInput] = useState("");
  const [activeQuery, setActiveQuery] = useState("");
  const [cursorHistory, setCursorHistory] = useState<Array<string | null>>([null]);
  const [pageIndex, setPageIndex] = useState(0);
  const [selectedTenant, setSelectedTenant] = useState<PendingTenant | null>(null);
  const [activating, setActivating] = useState(false);
  const [activationError, setActivationError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const requestSequence = useRef(0);

  const loadPage = useCallback(async (cursor: string | null, query: string, index: number): Promise<boolean> => {
    const sequence = ++requestSequence.current;
    setLoading(true);
    setRequestErrorState(null);
    try {
      const params = new URLSearchParams({ limit: "20" });
      if (query) params.set("q", query);
      if (cursor) params.set("after", cursor);
      const response = await fetch(`/api/platform/tenants/pending?${params.toString()}`, {
        method: "GET",
        cache: "no-store",
        credentials: "same-origin"
      });
      const data: unknown = await response.json().catch(() => null);
      if (sequence !== requestSequence.current) return false;
      if (!response.ok) {
        setRequestErrorState(requestError(response.status, data));
        if (response.status === 401 || response.status === 403) setPage(null);
        return false;
      }
      if (!data || typeof data !== "object" || !("items" in data) ||
          !Array.isArray(data.items) || !("nextCursor" in data) ||
          !(typeof data.nextCursor === "string" || data.nextCursor === null) ||
          !("hasMore" in data) || typeof data.hasMore !== "boolean") {
        setRequestErrorState({ kind: "unknown", message: "Сервер вернул ответ очереди в неизвестном формате." });
        return false;
      }
      const items = data.items.filter((item): item is PendingTenant =>
        Boolean(item) && typeof item === "object" &&
        "id" in item && typeof item.id === "string" &&
        "name" in item && typeof item.name === "string" &&
        "status" in item && item.status === "pending" &&
        "createdAt" in item && typeof item.createdAt === "string" &&
        "generationEpoch" in item && typeof item.generationEpoch === "string"
      );
      if (items.length !== data.items.length) {
        setRequestErrorState({ kind: "unknown", message: "Сервер вернул запись с неподдерживаемой структурой. Список не показан." });
        return false;
      }
      setPage({ items, nextCursor: data.nextCursor, hasMore: data.hasMore });
      setPageIndex(index);
      return true;
    } catch {
      if (sequence === requestSequence.current) {
        setRequestErrorState({ kind: "unavailable", message: "Не удалось связаться с сервером. Проверьте подключение и повторите запрос." });
      }
      return false;
    } finally {
      if (sequence === requestSequence.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPage(null, "", 0);
  }, [loadPage]);

  const resetAndLoad = async (query: string): Promise<boolean> => {
    setPage(null);
    setCursorHistory([null]);
    setPageIndex(0);
    setNotice(null);
    return loadPage(null, query, 0);
  };

  const submitSearch = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const query = searchInput.trim().slice(0, 100);
    setActiveQuery(query);
    void resetAndLoad(query);
  };

  const goNext = (): void => {
    if (!page?.hasMore || !page.nextCursor || loading) return;
    const nextIndex = pageIndex + 1;
    const nextHistory = [...cursorHistory.slice(0, nextIndex), page.nextCursor];
    setCursorHistory(nextHistory);
    void loadPage(page.nextCursor, activeQuery, nextIndex);
  };

  const goPrevious = (): void => {
    if (pageIndex <= 0 || loading) return;
    const previousIndex = pageIndex - 1;
    void loadPage(cursorHistory[previousIndex] ?? null, activeQuery, previousIndex);
  };

  const refresh = (): void => {
    void resetAndLoad(activeQuery);
  };

  const activateSelected = async (): Promise<void> => {
    if (!selectedTenant || activating) return;
    const tenant = selectedTenant;
    setActivating(true);
    setActivationError(null);
    setRequestErrorState(null);
    try {
      const response = await fetch(`/api/platform/tenants/${encodeURIComponent(tenant.id)}/activate`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "same-origin",
        body: "{}"
      });
      const data: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        if (response.status === 409) {
          setSelectedTenant(null);
          const refreshed = await resetAndLoad(activeQuery);
          setNotice(refreshed
            ? "Статус заявки изменился до подтверждения. Очередь обновлена."
            : "Статус заявки изменился до подтверждения, но очередь не удалось обновить. Нажмите «Обновить».");
          return;
        }
        const failure = requestError(response.status, data);
        if (failure.kind === "unauthenticated" || failure.kind === "forbidden") {
          setSelectedTenant(null);
          setRequestErrorState(failure);
        } else {
          setActivationError(failure.message);
        }
        return;
      }
      if (!data || typeof data !== "object" || !("ok" in data) || data.ok !== true ||
          !("tenant" in data) || !data.tenant || typeof data.tenant !== "object" ||
          !("status" in data.tenant) || data.tenant.status !== "active") {
        setActivationError("Ответ сервера не подтвердил активацию. Обновите очередь и проверьте актуальный статус заявки.");
        return;
      }
      setSelectedTenant(null);
      const refreshed = await resetAndLoad(activeQuery);
      setNotice(refreshed
        ? `Сервер подтвердил активацию организации «${tenant.name}». Очередь обновлена.`
        : `Сервер подтвердил активацию организации «${tenant.name}», но обновить очередь не удалось. Нажмите «Обновить».`);
    } catch {
      setActivationError("Не удалось получить подтверждение сервера. Перед повторным действием обновите очередь и проверьте актуальный статус заявки.");
    } finally {
      setActivating(false);
    }
  };

  const accessDenied = requestErrorState?.kind === "unauthenticated" || requestErrorState?.kind === "forbidden";

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-8" data-testid="platform-pending-tenants">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Платформа</p>
          <h1 className="mt-1 font-heading text-2xl font-medium tracking-tight sm:text-3xl">Заявки организаций</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
            Очередь организаций, ожидающих подтверждения платформой. Доступ определяется серверной ролью Platform Operator.
          </p>
        </div>
        <Button type="button" variant="secondary" className="min-h-11 self-start" onClick={refresh} disabled={loading || activating}>
          <RefreshCw className={loading ? "size-4 animate-spin" : "size-4"} aria-hidden />
          Обновить
        </Button>
      </div>

      {accessDenied ? (
        <section className="mt-6 rounded-card border border-border bg-card p-5" role="alert" data-testid="platform-access-denied">
          <ShieldAlert className="size-6 text-muted-foreground" aria-hidden />
          <h2 className="mt-3 text-base font-semibold">Нет доступа к очереди</h2>
          <p className="mt-1 text-sm text-muted-foreground">{requestErrorState.message}</p>
        </section>
      ) : (
        <>
          <form onSubmit={submitSearch} className="mt-6 flex flex-col gap-2 sm:flex-row" role="search">
            <label htmlFor="pending-tenant-search" className="sr-only">Поиск организации по названию</label>
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <input
                id="pending-tenant-search"
                type="search"
                value={searchInput}
                maxLength={100}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Поиск по названию организации"
                className="min-h-11 w-full rounded-sm border border-border bg-background pl-9 pr-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                disabled={loading || activating}
              />
            </div>
            <Button type="submit" className="min-h-11" disabled={loading || activating}>
              Найти
            </Button>
          </form>

          {requestErrorState ? (
            <div className="mt-4 flex items-start gap-2 rounded-sm border border-border bg-muted p-3 text-sm" role="alert" data-testid="pending-tenants-error">
              <AlertCircle className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
              <p>{requestErrorState.message}</p>
            </div>
          ) : null}
          {notice ? <p className="mt-4 text-sm text-muted-foreground" role="status">{notice}</p> : null}

          <section className="mt-5 overflow-hidden rounded-card border border-border bg-card" aria-label="Ожидающие организации">
            {loading && !page ? (
              <div className="p-6 text-sm text-muted-foreground" role="status" aria-busy="true">Загружаем очередь…</div>
            ) : page && page.items.length === 0 && !loading ? (
              <div className="p-8 text-center" data-testid="pending-tenants-empty">
                <h2 className="text-base font-semibold">Ожидающих заявок нет</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {activeQuery ? "По вашему запросу организации не найдены." : "Новые заявки появятся здесь после регистрации организаций."}
                </p>
              </div>
            ) : page ? (
              <>
                <div className="hidden grid-cols-[minmax(0,1fr)_minmax(9rem,auto)_auto] gap-4 border-b border-border bg-muted/40 px-4 py-3 text-xs font-medium text-muted-foreground sm:grid sm:px-5">
                  <span>Организация</span>
                  <span>Заявка создана</span>
                  <span className="text-right">Действие</span>
                </div>
                <ul className="divide-y divide-border" aria-live="polite">
                  {page.items.map((tenant) => (
                    <li key={tenant.id} className="flex flex-col gap-3 px-4 py-4 sm:grid sm:grid-cols-[minmax(0,1fr)_minmax(9rem,auto)_auto] sm:items-center sm:gap-4 sm:px-5">
                      <div className="min-w-0">
                        <p className="break-words text-sm font-medium">{tenant.name}</p>
                        <p className="mt-1 text-xs text-muted-foreground">Ожидает подтверждения</p>
                      </div>
                      <time dateTime={tenant.createdAt} className="text-xs text-muted-foreground">{formatDate(tenant.createdAt)}</time>
                      <Button type="button" className="min-h-11 w-full sm:w-auto" aria-label={`Рассмотреть заявку: ${tenant.name}`} onClick={() => { setSelectedTenant(tenant); setActivationError(null); }}>
                        Рассмотреть
                      </Button>
                    </li>
                  ))}
                </ul>
              </>
            ) : !loading && requestErrorState ? (
              <div className="p-6 text-sm text-muted-foreground">Данные очереди пока не загружены.</div>
            ) : null}
          </section>

          {page ? (
            <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-muted-foreground">
                Страница {pageIndex + 1} · {page.items.length} {page.items.length === 1 ? "организация" : "организаций"}
              </p>
              <div className="flex items-center gap-2">
                <Button type="button" variant="secondary" className="min-h-11" onClick={goPrevious} disabled={pageIndex === 0 || loading || activating}>
                  <ChevronLeft className="size-4" aria-hidden />
                  Назад
                </Button>
                <Button type="button" variant="secondary" className="min-h-11" onClick={goNext} disabled={!page.hasMore || !page.nextCursor || loading || activating}>
                  Далее
                  <ChevronRight className="size-4" aria-hidden />
                </Button>
              </div>
            </div>
          ) : null}
        </>
      )}

      <Dialog open={selectedTenant !== null} onOpenChange={(open) => { if (!open && !activating) { setSelectedTenant(null); setActivationError(null); } }}>
        <DialogContent>
          <DialogHeader
            title="Подтвердить организацию?"
            description="Активация меняет статус Tenant. Перед подтверждением убедитесь, что заявка рассмотрена по установленной процедуре."
          />
          <DialogBody>
            {selectedTenant ? (
              <div className="rounded-sm border border-border bg-muted p-3">
                <p className="text-sm font-medium break-words">{selectedTenant.name}</p>
                <p className="mt-1 text-xs text-muted-foreground">Текущий статус: ожидает подтверждения</p>
              </div>
            ) : null}
            {activationError ? <p className="mt-3 text-sm text-critical-text" role="alert">{activationError}</p> : null}
          </DialogBody>
          <DialogFooter>
            <DialogCancel>Отмена</DialogCancel>
            <Button type="button" className="min-h-11" onClick={() => void activateSelected()} disabled={!selectedTenant || activating}>
              {activating ? "Подтверждаем…" : "Подтвердить активацию"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  );
}
