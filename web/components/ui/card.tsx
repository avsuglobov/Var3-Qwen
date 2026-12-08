import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Поверхность. Два вида (правка приёмки п.4): обычная карточка — белая с тонкой рамкой;
 * soft — «мягкая заливка» без рамки (bg-muted) для блоков разделов и карточек сущностей
 * («Аналитика», «База знаний», «Снабжение», «Обучение», «AI-сотрудники»).
 */
export function Card({ className, soft = false, ...props }: React.HTMLAttributes<HTMLDivElement> & { soft?: boolean }) {
  return <div className={cn("min-w-0 rounded-card text-foreground", soft ? "bg-muted" : "border border-border bg-card", className)} {...props} />;
}

export function CardHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex items-center gap-3 px-5 pt-5", className)} {...props} />;
}

export function CardTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return <h2 className={cn("text-[15px] font-medium leading-tight", className)} {...props} />;
}

export function CardContent({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("px-5 pb-5 pt-4", className)} {...props} />;
}
