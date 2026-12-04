import { APP_NAME, APP_TAGLINE_SHORT } from "@/lib/config";
import { cn } from "@/lib/utils";

/**
 * Бренд сайдбара (R6, блок B): логотип 34 px со скруглением 8 px (в обеих темах — скругление
 * фиксированное, не токен темы: у «Fincher Monitor» радиусы 2–4 px относятся к поверхностям,
 * а не к монограмме), название и подпись «Платформа AI-сотрудников» обычным регистром в обеих
 * темах (без капса и разрядки — это не section-label), одна строка с truncate.
 */
export function Brand({ collapsed = false }: { collapsed?: boolean }) {
  return (
    <div className={cn("flex h-[var(--topbar-h)] shrink-0 items-center gap-3 border-b border-border px-4", collapsed && "justify-center px-0")}>
      <div className="font-data flex size-[34px] shrink-0 items-center justify-center rounded-[8px] bg-primary text-[13px] font-semibold text-primary-foreground" aria-hidden>
        AI
      </div>
      <div className={cn("min-w-0 leading-tight", collapsed && "sr-only")}>
        <div className="font-heading truncate text-[15px] font-semibold">{APP_NAME}</div>
        <div className="truncate text-xs text-muted-foreground">{APP_TAGLINE_SHORT}</div>
      </div>
    </div>
  );
}
