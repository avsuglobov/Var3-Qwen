"use client";

import { useCallback, useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogHeader
} from "@/components/ui/dialog";
import {
  resolveWorkspaceSelection,
  type WorkspaceRow
} from "@/lib/workspace-selection";

type WorkspaceLifecycleContext = {
  kind:
    | "legacy_default"
    | "tenant_pending_approval"
    | "tenant_active_no_workspace"
    | "workspace_selection_required"
    | "workspace_selected"
    | "tenant_unavailable"
    | "tenant_context_ambiguous";
  tenantStatus: "pending" | "active" | "suspended" | "closed" | null;
  tenantRole: "tenant_admin" | "member" | null;
  capabilities: {
    canProvisionFirstWorkspace: boolean;
    canCreateWorkspace: boolean;
  };
};

type WorkspacePayload = {
  workspaces?: WorkspaceRow[];
  activeWorkspaceId?: string | null;
  defaultWorkspaceId?: string;
  context?: WorkspaceLifecycleContext;
};

type LoadState = "loading" | "ready" | "error";

function responseMessage(data: unknown, fallback: string): string {
  if (data && typeof data === "object" && "message" in data && typeof data.message === "string") {
    return data.message;
  }
  return fallback;
}

/**
 * Workspace state and first-Workspace capability come only from the authenticated
 * server projection. The first-Workspace mutation repeats Tenant Admin authorization.
 */
export function WorkspaceSwitcher({ collapsed = false }: { collapsed?: boolean }) {
  const [rows, setRows] = useState<WorkspaceRow[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [lifecycle, setLifecycle] = useState<WorkspaceLifecycleContext | null>(null);
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectionOpen, setSelectionOpen] = useState(false);
  const [createMode, setCreateMode] = useState<"first" | "additional" | null>(null);
  const [workspaceName, setWorkspaceName] = useState("");

  const load = useCallback(async (): Promise<void> => {
    setLoadState("loading");
    setError(null);
    try {
      const res = await fetch("/api/workspaces", { cache: "no-store" });
      const data = (await res.json().catch(() => null)) as WorkspacePayload | null;
      if (!res.ok) {
        setLoadState("error");
        setError(responseMessage(data, "Не удалось загрузить список Workspace."));
        return;
      }
      const nextRows = Array.isArray(data?.workspaces) ? data.workspaces : [];
      const nextActive = typeof data?.activeWorkspaceId === "string" ? data.activeWorkspaceId : null;
      const selection = resolveWorkspaceSelection(nextRows, nextActive);
      setRows(nextRows);
      setActive(nextActive);
      setLifecycle(data?.context ?? null);
      setLoadState("ready");
      if (selection.kind === "stale") {
        setError("Текущий Workspace больше не входит в список доступных. Обновите список или обратитесь к администратору.");
      }
    } catch {
      setLoadState("error");
      setError("Не удалось связаться с сервером. Проверьте подключение и повторите попытку.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const switchTo = async (workspaceId: string): Promise<void> => {
    if (busy || !workspaceId || workspaceId === active) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/workspaces/switch", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ workspaceId })
      });
      const data = (await res.json().catch(() => null)) as { message?: string } | null;
      if (!res.ok) {
        setError(responseMessage(data, "Не удалось переключить Workspace."));
        return;
      }
      // The session is the source of truth for every subsequent request.
      // Reload only after the server confirms the new active Workspace.
      window.location.reload();
    } catch {
      setError("Не удалось связаться с сервером. Workspace не был переключён.");
    } finally {
      setBusy(false);
    }
  };

  const createWorkspace = async (): Promise<void> => {
    const name = workspaceName.trim();
    const isFirst = createMode === "first";
    if (busy || !name || !createMode) return;
    if (isFirst && !lifecycle?.capabilities.canProvisionFirstWorkspace) return;
    if (!isFirst && !lifecycle?.capabilities.canCreateWorkspace) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(isFirst ? "/api/tenants/first-workspace" : "/api/workspaces", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name })
      });
      const data = (await res.json().catch(() => null)) as { message?: string } | null;
      if (!res.ok) {
        setError(responseMessage(data, isFirst ? "Не удалось создать первое рабочее пространство. Обновите состояние и повторите попытку." : "Не удалось создать Workspace. Обновите состояние и повторите попытку."));
        return;
      }
      // First-Workspace provisioning switches the session; additional Workspace creation preserves it.
      setCreateMode(null);
      window.location.reload();
    } catch {
      setError("Не удалось связаться с сервером. Первое рабочее пространство не было создано.");
    } finally {
      setBusy(false);
    }
  };

  const selection = resolveWorkspaceSelection(rows, active);
  const canProvisionFirstWorkspace = lifecycle?.kind === "tenant_active_no_workspace" &&
    lifecycle.capabilities.canProvisionFirstWorkspace;
  const canCreateAdditionalWorkspace = lifecycle?.kind === "workspace_selected" &&
    lifecycle.capabilities.canCreateWorkspace;
  const knownLifecycleKinds = ["legacy_default", "tenant_pending_approval", "tenant_active_no_workspace", "workspace_selection_required", "workspace_selected", "tenant_unavailable", "tenant_context_ambiguous"];
  const lifecycleUnknown = lifecycle !== null && !knownLifecycleKinds.includes(lifecycle.kind);
  const legacyDefault = lifecycle?.kind === "legacy_default" || (!lifecycle && rows.length === 0);

  if (collapsed && loadState === "ready" && rows.length === 0 && legacyDefault) return null;

  return (
    <div className={cn("px-3 pt-3", collapsed && "px-2")} data-testid="nav-workspaces">
      {!collapsed ? (
        <div className="flex flex-col gap-1">
          <label htmlFor="nav-workspaces-select" className="text-xs font-medium text-muted-foreground">
            Компания
          </label>
          {loadState === "loading" ? (
            <div className="h-9 min-h-11 rounded-chip border border-border bg-muted px-2 py-2 text-xs text-muted-foreground" aria-busy="true">
              Загружаем Workspace…
            </div>
          ) : loadState === "error" ? (
            <div className="rounded-sm border border-border bg-muted p-2 text-xs text-muted-foreground" role="status">
              Список Workspace недоступен.
              <button type="button" className="ml-1 min-h-11 underline underline-offset-2" onClick={() => void load()}>
                Повторить
              </button>
            </div>
          ) : lifecycle?.kind === "tenant_pending_approval" ? (
            <div className="min-h-11 rounded-chip border border-border bg-muted px-2 py-2 text-xs text-muted-foreground" role="status" data-testid="tenant-pending-approval">
              Заявка организации ожидает подтверждения платформой.
            </div>
          ) : lifecycle?.kind === "tenant_active_no_workspace" ? (
            <div className="rounded-sm border border-border bg-muted p-2 text-xs text-muted-foreground" data-testid="tenant-no-workspace">
              <p>Организация активирована, но рабочее пространство ещё не создано.</p>
              {canProvisionFirstWorkspace ? (
                <Button type="button" className="mt-2 min-h-11" disabled={busy} onClick={() => setCreateMode("first")}>
                  Создать первое рабочее пространство
                </Button>
              ) : (
                <p className="mt-2">Создать его может администратор организации.</p>
              )}
            </div>
          ) : lifecycle?.kind === "tenant_context_ambiguous" || lifecycle?.kind === "tenant_unavailable" ? (
            <div className="min-h-11 rounded-chip border border-border bg-muted px-2 py-2 text-xs text-muted-foreground" role="alert" data-testid="tenant-context-unavailable">
              Не удалось однозначно определить доступное рабочее пространство. Обратитесь к администратору.
            </div>
          ) : lifecycleUnknown ? (
            <div className="min-h-11 rounded-chip border border-border bg-muted px-2 py-2 text-xs text-muted-foreground" role="alert" data-testid="tenant-context-unknown">
              Получено неизвестное состояние организации. Действия временно недоступны; обратитесь к администратору.
            </div>
          ) : legacyDefault ? (
            <div className="min-h-11 rounded-chip border border-border bg-muted px-2 py-2 text-xs text-muted-foreground" data-testid="workspace-legacy-default">
              Компания по умолчанию
              <span className="ml-1 text-xs">(режим совместимости)</span>
            </div>
          ) : (
            <select
              id="nav-workspaces-select"
              className="min-h-11 w-full rounded-chip border border-border bg-background px-2 text-[13px]"
              value={active ?? ""}
              disabled={busy}
              onChange={(e) => void switchTo(e.target.value)}
              aria-label="Активная компания (Workspace)"
              aria-describedby={selection.kind === "needs-selection" ? "workspace-selection-hint" : undefined}
              data-testid="nav-workspaces-select"
            >
              <option value="" disabled>Выберите Workspace</option>
              {rows.map((w) => (
                <option key={w.id} value={w.id}>{w.name}</option>
              ))}
            </select>
          )}
          {canCreateAdditionalWorkspace ? (
            <Button type="button" variant="secondary" className="h-11 min-h-11" disabled={busy} onClick={() => setCreateMode("additional")}>
              Добавить Workspace
            </Button>
          ) : null}
          {selection.kind === "needs-selection" && loadState === "ready" && lifecycle?.kind !== "tenant_unavailable" && lifecycle?.kind !== "tenant_context_ambiguous" ? (
            <p id="workspace-selection-hint" className="text-xs text-muted-foreground" role="status" data-testid="workspace-selection-required">
              Выберите Workspace, чтобы открыть данные организации.
            </p>
          ) : null}
        </div>
      ) : (
        <button
          type="button"
          className="flex min-h-11 w-full items-center justify-center rounded-chip border border-border text-xs disabled:opacity-50"
          onClick={() => canProvisionFirstWorkspace ? setCreateMode("first") : canCreateAdditionalWorkspace ? setCreateMode("additional") : setSelectionOpen(true)}
          disabled={loadState !== "ready" || busy || lifecycleUnknown || (rows.length === 0 && !canProvisionFirstWorkspace)}
          aria-label={canProvisionFirstWorkspace ? "Создать первое рабочее пространство" : canCreateAdditionalWorkspace ? "Добавить Workspace" : "Выбрать Workspace"}
          title={canProvisionFirstWorkspace ? "Создать первое рабочее пространство" : canCreateAdditionalWorkspace ? "Добавить Workspace" : "Выбрать Workspace"}
        >
          ⇄
        </button>
      )}

      {error ? (
        <p className="mt-2 text-xs text-critical-text" role="alert" data-testid="workspace-switch-error">
          {error}
        </p>
      ) : null}

      <Dialog open={selectionOpen} onOpenChange={setSelectionOpen}>
        <DialogContent>
          <DialogHeader title="Выбрать Workspace" description="Выберите рабочее пространство, с которым продолжите работу." />
          <DialogBody>
            <div className="grid gap-2">
              {rows.map((w) => (
                <Button
                  key={w.id}
                  type="button"
                  variant="secondary"
                  className="min-h-11 justify-start"
                  disabled={busy || w.id === active}
                  onClick={() => { setSelectionOpen(false); void switchTo(w.id); }}
                >
                  {w.name}
                  {w.id === active ? " · активен" : ""}
                </Button>
              ))}
            </div>
          </DialogBody>
        </DialogContent>
      </Dialog>

      <Dialog open={createMode !== null} onOpenChange={(open) => { if (!open && !busy) setCreateMode(null); }}>
        <DialogContent>
          <DialogHeader
            title={createMode === "first" ? "Создать первое рабочее пространство" : "Добавить Workspace"}
            description={createMode === "first" ? "Название будет сохранено в организации. После создания это пространство станет активным." : "Новое рабочее пространство будет добавлено в организацию. Текущий Workspace останется активным."}
          />
          <DialogBody>
            <label htmlFor="first-workspace-name" className="mb-1 block text-sm font-medium">
              Название Workspace
            </label>
            <input
              id="first-workspace-name"
              autoFocus
              maxLength={100}
              value={workspaceName}
              onChange={(event) => setWorkspaceName(event.target.value)}
              className="min-h-11 w-full rounded-chip border border-border bg-background px-3 text-sm"
              placeholder="Например, Основное"
              disabled={busy}
            />
            <Button
              type="button"
              className="mt-3 min-h-11 w-full"
              disabled={busy || workspaceName.trim().length === 0}
              onClick={() => void createWorkspace()}
            >
              {busy ? "Создаём…" : createMode === "first" ? "Создать первое Workspace" : "Добавить Workspace"}
            </Button>
          </DialogBody>
        </DialogContent>
      </Dialog>
    </div>
  );
}
