"use client";

import { cn } from "@/lib/utils";

/**
 * Переключатель (role=switch) — как .switch прототипа: клик мышью, пробел и Enter
 * работают (обработчик onKeyDown с preventDefault), aria-checked синхронна.
 * disabled — честное состояние «функции ещё нет»: тумблер виден, но переключить нельзя.
 */
export function Switch({ checked, onCheckedChange, label, testId, disabled = false }: {
  checked: boolean;
  onCheckedChange: (next: boolean) => void;
  label: string;
  testId?: string;
  /** Блокирует переключение (и клавиатурой тоже); состояние тумблера при этом не меняется. */
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      aria-disabled={disabled || undefined}
      disabled={disabled}
      onClick={() => { if (!disabled) onCheckedChange(!checked); }}
      onKeyDown={(e) => { if (disabled) return; if (e.key === " " || e.key === "Enter") { e.preventDefault(); onCheckedChange(!checked); } }}
      className={cn(
        "inline-flex h-[var(--control-touch-target)] w-[var(--control-touch-target)] shrink-0 items-center justify-center rounded-full transition-opacity",
        disabled && "cursor-not-allowed opacity-50"
      )}
      data-testid={testId}
    >
      <span className={cn("inline-flex h-6 w-11 items-center rounded-full border transition-colors", checked ? "border-foreground bg-foreground" : "border-border bg-muted")}>
        <span className={cn("mx-0.5 size-5 rounded-full bg-card transition-transform", checked && "translate-x-5")} aria-hidden />
      </span>
    </button>
  );
}
