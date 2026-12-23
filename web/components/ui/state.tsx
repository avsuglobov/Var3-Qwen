import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Состояние «ошибка»: понятный текст и кнопка «Повторить». Критичный цвет — только у иконки, текст обычный. */
export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 p-5">
      <div className="flex items-center gap-2">
        <AlertTriangle className="size-5 text-critical-text" aria-hidden />
        <span className="text-sm font-medium">Не удалось загрузить данные</span>
      </div>
      <p className="text-sm text-muted-foreground">{message}</p>
      <Button size="sm" onClick={onRetry}>
        Повторить
      </Button>
    </div>
  );
}

/** Состояние «пусто»: что это значит и что делать дальше. */
export function EmptyState({ title, hint }: { title: string; hint: string }) {
  return (
    /* Правка приёмки п.8: без иконки; горизонтальный отступ — как у заголовка секции
       (даётся CardContent, здесь только вертикальный). */
    <div className="flex flex-col items-start gap-1 py-2 text-sm">
      <div className="font-medium">{title}</div>
      <p className="text-muted-foreground">{hint}</p>
    </div>
  );
}
