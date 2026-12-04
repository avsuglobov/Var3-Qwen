import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { ru } from "@/lib/i18n/ru";
import { BETA_LABEL, BETA_NOTE } from "@/lib/wip";

/** Общий заголовок страницы: h1 28px, описание muted-foreground, действия справа (actionsBelow — строкой ниже, как в разделах с переключателями вида) и одна плашка «Демо» вместо плашек на каждой карточке. Бейдж «Бета» (R5, пункт 3) — источник lib/wip.ts. */
export function PageHeader({ title, description, actions, demo = false, beta = false, actionsBelow = false }: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  demo?: boolean;
  beta?: boolean;
  actionsBelow?: boolean;
}) {
  const heading = (
    <div className="min-w-0">
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <h1 className="text-[28px] leading-tight">{title}</h1>
        {demo && <Badge>{ru.placeholder.demo}</Badge>}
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
