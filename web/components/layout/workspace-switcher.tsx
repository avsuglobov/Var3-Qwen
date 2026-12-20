"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * Переключатель Workspace внутри выбранного Tenant. На переходном этапе использует legacy API.
 * Данные — GET /api/workspaces (membership пользователя + активный workspace сессии);
 * переключение — POST /api/workspaces/switch { workspaceId }, после которого страница
 * перезагружается: все REST-запросы нового экрана уходят в данные выбранного арендатора
 * (guardApi ставит контекст workspace из сессии). default остаётся legacy-режимом совместимости,
 * а не клиентской компанией. Создание пока использует legacy-проверку admin.
 */
interface WorkspaceRow {
  id: string;
  name: string;
}

export function WorkspaceSwitcher({ collapsed = false }: { collapsed?: boolean }) {
  const [rows, setRows] = useState<WorkspaceRow[]>([]);
  const [active, setActive] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [canCreate, setCanCreate] = useState(false);

  const load = useCallback(async (): Promise<void> => {
    try {
      const res = await fetch("/api/workspaces", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { workspaces?: WorkspaceRow[]; activeWorkspaceId?: string };
      setRows(data.workspaces ?? []);
      setActive(data.activeWorkspaceId ?? "");
    } catch {
      /* переключатель не критичен: сеть моргнула — оставляем прошлые значения */
    }
  }, []);

  useEffect(() => {
    void load();
    fetch("/api/auth/status", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { user?: { role?: string }; open?: boolean } | null) => setCanCreate(d?.user?.role === "admin"))
      .catch(() => setCanCreate(false));
  }, [load]);

  const switchTo = async (workspaceId: string): Promise<void> => {
    if (busy || workspaceId === active) return;
    setBusy(true);
    try {
      const res = await fetch("/api/workspaces/switch", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ workspaceId })
      });
      if (res.ok) window.location.reload();
    } finally {
      setBusy(false);
    }
  };

  const create = async (): Promise<void> => {
    const name = window.prompt("Название рабочего пространства");
    if (!name || !name.trim()) return;
    setBusy(true);
    try {
      const res = await fetch("/api/workspaces", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: name.trim() })
      });
      if (res.ok) {
        await load();
      } else {
        const data = (await res.json().catch(() => null)) as { message?: string } | null;
        window.alert(data?.message ?? "Не удалось создать рабочее пространство");
      }
    } finally {
      setBusy(false);
    }
  };

  if (collapsed) return null;

  return (
    <div className="px-3 pt-3" data-testid="nav-workspaces">
      <label className="flex flex-col gap-1 text-[11px] font-medium text-muted-foreground">
          <span>Рабочее пространство · Workspace</span>
          <select
            className="h-8 w-full rounded-chip border border-border bg-background px-2 text-[13px]"
            value={active}
            disabled={busy}
            onChange={(e) => void switchTo(e.target.value)}
            aria-label="Активное рабочее пространство"
            data-testid="nav-workspaces-select"
          >
            <option value="">Legacy-режим (default)</option>
            {rows.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
      </label>
      {canCreate ? (
        <button
          type="button"
          className="mt-1.5 inline-flex h-7 items-center text-[12px] text-primary hover:underline disabled:opacity-50"
          onClick={() => void create()}
          disabled={busy}
          data-testid="nav-workspaces-create"
        >
          + Создать пространство
        </button>
      ) : null}
    </div>
  );
}
