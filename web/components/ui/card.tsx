import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Поверхность (G8 — «чистота поверхностей»): карточка и секция БЕЗ рамки и тени —
 * глубина задаётся ступенью фона (bg-card на canvas / bg-muted для soft). Рамки
 * разрешены только интерактивным элементам (input/select/textarea/button),
 * [role="dialog"], [role="menu"], [role="listbox"] и .segmented.
 */
export function Card({ className, soft = false, ...props }: React.HTMLAttributes<HTMLDivElement> & { soft?: boolean }) {
  return <div className={cn("min-w-0 rounded-card text-foreground", soft ? "bg-muted" : "bg-card", className)} {...props} />;
}

export function CardHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex items-center gap-3 px-[var(--space-card-mobile)] pt-4 sm:px-[var(--space-card-x)] sm:pt-[var(--space-card-top)]", className)} {...props} />;
}

export function CardTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return <h2 className={cn("text-[length:var(--text-card-title)] font-medium leading-tight", className)} {...props} />;
}

export function CardContent({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("px-[var(--space-card-mobile)] pb-4 pt-[var(--space-card-content-top)] sm:px-[var(--space-card-x)] sm:pb-[var(--space-card-bottom)]", className)} {...props} />;
}
