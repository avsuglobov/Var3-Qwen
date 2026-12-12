import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { BETA_LABEL, BETA_NOTE } from "@/lib/wip";

/** Общий заголовок страницы: h1 28px, описание muted-foreground, действия справа (actionsBelow — строкой ниже, как в разделах с переключателями вида). Плашки «Демо» на страницах больше нет (правка приёмки 2.8: признак демо-режима — в личном меню аватара, sidebar-bottom). Бейдж «Бета» (R5, пункт 3) — источник lib/wip.ts. */
export function PageHeader({ title, description, actions, beta = false, actionsBelow = false }: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  beta?: boolean;
  actionsBelow?: boolean;
}) {
  const heading = (
    <div className="min-w-0">
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <h1 className="text-[30px] leading-tight lg:text-[40px]">{title}</h1>
        {beta && (
          <span title={BETA_NOTE} data-testid="page-beta">
            <Badge>{BETA_LABEL}</Badge>
          </span>
        )}
      </div>
      {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
    </div>
  );
  if (actionsBelow) {
    return (
      <header className="min-w-0">
        {heading}
        {actions && <div className="mt-4 flex min-w-0 flex-wrap items-center gap-2">{actions}</div>}
      </header>
    );
  }
  return (
    <header className="flex min-w-0 flex-wrap items-start justify-between gap-4">
      {heading}
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
