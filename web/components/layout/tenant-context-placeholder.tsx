"use client";

import { Building2 } from "lucide-react";

/**
 * Transitional Tenant context header for Stage G.1a.
 * Presentational only: no Tenant API or fabricated customer identity is used.
 * Stage G.1b will replace this unavailable state with server-authorized Tenant data.
 */
export function TenantContextPlaceholder({ collapsed = false }: { collapsed?: boolean }) {
  if (collapsed) return null;

  return (
    <section className="mx-3 mt-3 rounded-md border border-border bg-card px-3 py-2.5" data-testid="nav-tenant-context">
      <div className="flex min-w-0 items-center gap-2">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
          <Building2 className="size-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Клиентская компания · Tenant</p>
          <p className="truncate text-xs font-medium text-foreground">Контекст компании</p>
        </div>
      </div>
      <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
        Выбор компании появится после подключения Tenant API.
      </p>
    </section>
  );
}
