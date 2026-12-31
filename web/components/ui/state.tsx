import { AlertTriangle, ShieldAlert } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type EmptyStateVariant = "empty" | "no-results" | "section-empty" | "error" | "forbidden";

/**
 * Единый контракт состояний данных: отсутствие данных, пустой раздел, отсутствие результатов,
 * ошибка загрузки и запрет доступа остаются разными сценариями и не маскируют друг друга.
 */
export function EmptyState({
  title,
  hint,
  variant = "empty",
  details,
  action,
  className,
  testId
}: {
  title: string;
  hint: string;
  variant?: EmptyStateVariant;
  details?: ReactNode;
  action?: ReactNode;
  className?: string;
  testId?: string;
}) {
  const isError = variant === "error";
  const isForbidden = variant === "forbidden";

  if (isForbidden) {
    return (
      <section
        role="status"
        data-testid={testId}
        data-state-variant={variant}
        className={cn("flex min-h-[60vh] min-w-0 w-full flex-col items-center justify-center px-4 py-10", className)}
      >
        <div className="flex w-full max-w-[640px] flex-col items-center gap-3 text-center" data-testid="empty-state-content">
          <div className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground" aria-hidden data-testid="empty-state-icon">
            <ShieldAlert className="size-6" />
          </div>
          <h1 className="font-heading text-2xl font-semibold leading-tight">{title}</h1>
          <p className="text-sm text-muted-foreground">{hint}</p>
          {details ? <div className="max-w-[640px] text-sm text-muted-foreground">{details}</div> : null}
          {action ? <div className="mt-1">{action}</div> : null}
        </div>
      </section>
    );
  }

  return (
    <div
      role={isError ? "alert" : undefined}
      data-testid={testId}
      data-state-variant={variant}
      className={cn(
        isError ? "flex flex-col items-start gap-3 p-5" : "flex flex-col items-start gap-1 py-2 text-sm",
        className
      )}
    >
      {isError ? (
        <div className="flex items-center gap-2">
          <AlertTriangle className="size-5 text-critical-text" aria-hidden />
          <span className="text-sm font-medium">{title}</span>
        </div>
      ) : (
        <div className="font-medium">{title}</div>
      )}
      <p className="text-muted-foreground">{hint}</p>
      {details ? <div className="text-muted-foreground">{details}</div> : null}
      {action ? <div>{action}</div> : null}
    </div>
  );
}

/** Ошибка загрузки использует тот же контракт состояния, но остаётся role=alert. */
export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <EmptyState
      variant="error"
      title="Не удалось загрузить данные"
      hint={message}
      action={<Button size="sm" className="h-11 min-h-11" onClick={onRetry}>Повторить</Button>}
    />
  );
}
