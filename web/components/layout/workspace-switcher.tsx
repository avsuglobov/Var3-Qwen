"use client";

import { useCallback, useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";

interface WorkspaceRow {
  id: string;
  name: string;
}

export function workspaceSwitchErrorMessage(message?: string): string {
  return message?.trim() || "Не удалось переключить компанию. Попробуйте ещё раз.";
}

export function WorkspaceSwitcher({ collapsed = false }: { collapsed?: boolean }) {
  const [rows, setRows] = useState<WorkspaceRow[]>([]);
  const [active, setActive] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [canCreate, setCanCreate] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);

  const load = useCallback(async (): Promise<void> => {
    try {
      const res = await fetch("/api/workspaces", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { workspaces?: WorkspaceRow[]; activeWorkspaceId?: string };
      setRows(data.workspaces ?? []);
      setActive(data.activeWorkspaceId ?? "");
    } catch {
      /* Сохраняем последние успешно загруженные значения при временной ошибке сети. */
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
    setSwitchError(null);
    try {
      const res = await fetch("/api/workspaces/switch", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ workspaceId })
      });
      if (res.ok) {
        window.location.reload();
        return;
      }
      const data = (await res.json().catch(() => null)) as { message?: string } | null;
      setSwitchError(workspaceSwitchErrorMessage(data?.message));
    } catch {
      setSwitchError(workspaceSwitchErrorMessage());
    } finally {
      setBusy(false);
    }
  };

  const create = async (): Promise<void> => {
    const name = window.prompt("Название новой компании (workspace)");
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
        window.alert(data?.message ?? "Не удалось создать workspace");
      }
    } finally {
      setBusy(false);
    }
  };

  if (collapsed && rows.length === 0) return null;

  return (
    <div className={cn("px-3 pt-3", collapsed && "px-2")} data-testid="nav-workspaces">
      {!collapsed ? (
        <label className="flex flex-col gap-1 text-[11px] font-medium text-muted-foreground">
          <span>Компания</span>
          <select
            className="h-8 w-full rounded-chip border border-border bg-background px-2 text-[13px]"
            value={active}
            disabled={busy}
            onChange={(e) => void switchTo(e.target.value)}
            aria-label="Активная компания (workspace)"
            data-testid="nav-workspaces-select"
          >
            <option value="">Компания по умолчанию</option>
            {rows.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </select>
        </label>
      ) : (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="flex h-8 w-full items-center justify-center rounded-chip border border-border text-xs disabled:opacity-50"
              disabled={busy}
              aria-label="Выбрать компанию"
              title="Выбрать компанию"
              data-testid="nav-workspaces-collapsed-trigger"
            >
              ⇄
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="right" align="end">
            <DropdownMenuLabel>Компания</DropdownMenuLabel>
            <DropdownMenuItem onSelect={() => void switchTo("")}>Компания по умолчанию</DropdownMenuItem>
            <DropdownMenuRadioGroup value={active} onValueChange={(value) => void switchTo(value)}>
              {rows.map((w) => (
                <DropdownMenuRadioItem key={w.id} value={w.id}>{w.name}</DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {switchError ? (
        <p role="alert" className="mt-2 text-xs text-destructive" data-testid="nav-workspaces-error">{switchError}</p>
      ) : null}
      {canCreate && !collapsed ? (
        <button
          type="button"
          className="mt-1.5 inline-flex h-7 items-center text-[12px] text-primary hover:underline disabled:opacity-50"
          onClick={() => void create()}
          disabled={busy}
          data-testid="nav-workspaces-create"
        >
          + Создать компанию
        </button>
      ) : null}
    </div>
  );
}
